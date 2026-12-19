/**
 * @stoa/pay — Clearing run tests
 *
 * Tests: 10 mock intents across 3 rails, correct totals per agent/cap/rail,
 * Merkle root over receipts, count breakdown.
 */

import { describe, it, expect } from "vitest";
import { clearingRun } from "../src/clearing.js";
import type { PaymentIntent, Settlement, ClearingInput } from "../src/index.js";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function makeInput(
  opts: {
    agent?: string;
    cap?: string;
    rail?: PaymentIntent["settlement_rail"];
    amount?: number;
    state?: Settlement["state"];
    idemKey?: string;
  } = {}
): ClearingInput {
  const now = Math.floor(Date.now() / 1000);
  const idemKey = opts.idemKey ?? `idem-${Math.random().toString(36).slice(2)}`;
  const intent: PaymentIntent = {
    agent_did: opts.agent ?? "did:web:hive.vext.ai",
    cap_urn: opts.cap ?? "urn:stoa:cap:hubspot.contacts.create@2.3.1",
    amount_cents: opts.amount ?? 100,
    currency: "USD",
    settlement_rail: opts.rail ?? "prepaid",
    idem_key: idemKey,
    ts: now - 60,
    exp: now + 240,
  };
  const settlement: Settlement = {
    intent_id: idemKey,
    idem_key: idemKey,
    state: opts.state ?? "cleared",
    rail: opts.rail ?? "prepaid",
    updated_at: now,
    settled_amount_cents: opts.amount ?? 100,
  };
  return { intent, settlement };
}

// ---------------------------------------------------------------------------
// Basic clearing
// ---------------------------------------------------------------------------

describe("clearingRun", () => {
  it("returns a report with correct date and generated_at", async () => {
    const report = await clearingRun("2026-05-10", [makeInput()]);
    expect(report.date).toBe("2026-05-10");
    expect(report.generated_at).toBeGreaterThan(0);
  });

  it("handles an empty input set", async () => {
    const report = await clearingRun("2026-05-10", []);
    expect(report.receipts).toHaveLength(0);
    expect(report.counts.cleared).toBe(0);
    expect(report.merkle_root).toBeTruthy(); // "empty" hash
  });

  it("matches all 10 intents across 3 rails and emits a balanced report", async () => {
    const inputs: ClearingInput[] = [
      // 4 prepaid intents — agent A, cap alpha
      makeInput({ rail: "prepaid", agent: "did:web:hive.vext.ai", cap: "urn:stoa:cap:hubspot.contacts.create@2.3.1", amount: 3, idemKey: "p1" }),
      makeInput({ rail: "prepaid", agent: "did:web:hive.vext.ai", cap: "urn:stoa:cap:hubspot.contacts.create@2.3.1", amount: 3, idemKey: "p2" }),
      makeInput({ rail: "prepaid", agent: "did:web:hive.vext.ai", cap: "urn:stoa:cap:hubspot.contacts.create@2.3.1", amount: 3, idemKey: "p3" }),
      makeInput({ rail: "prepaid", agent: "did:web:hive.vext.ai", cap: "urn:stoa:cap:hubspot.contacts.create@2.3.1", amount: 3, idemKey: "p4" }),
      // 3 stripe intents — agent B, cap beta
      makeInput({ rail: "stripe", agent: "did:web:hive.acme.ai", cap: "urn:stoa:cap:calendar.schedule.create@1.0.0", amount: 100, idemKey: "s1" }),
      makeInput({ rail: "stripe", agent: "did:web:hive.acme.ai", cap: "urn:stoa:cap:calendar.schedule.create@1.0.0", amount: 100, idemKey: "s2" }),
      makeInput({ rail: "stripe", agent: "did:web:hive.acme.ai", cap: "urn:stoa:cap:calendar.schedule.create@1.0.0", amount: 100, idemKey: "s3" }),
      // 2 ach intents — agent A, cap beta
      makeInput({ rail: "ach", agent: "did:web:hive.vext.ai", cap: "urn:stoa:cap:calendar.schedule.create@1.0.0", amount: 500, idemKey: "a1" }),
      makeInput({ rail: "ach", agent: "did:web:hive.vext.ai", cap: "urn:stoa:cap:calendar.schedule.create@1.0.0", amount: 500, idemKey: "a2" }),
      // 1 refunded intent — should NOT appear in receipts or totals
      makeInput({ rail: "prepaid", state: "refunded", amount: 99, idemKey: "refunded1" }),
    ];

    const report = await clearingRun("2026-05-10", inputs);

    // 9 cleared, 1 refunded
    expect(report.counts.cleared).toBe(9);
    expect(report.counts.refunded).toBe(1);
    expect(report.counts.disputed).toBe(0);
    expect(report.counts.pending).toBe(0);

    // 9 receipts (no receipt for the refunded one)
    expect(report.receipts).toHaveLength(9);

    // Totals by rail
    expect(report.totals_by_rail["prepaid"]).toBe(12); // 4 × 3
    expect(report.totals_by_rail["stripe"]).toBe(300); // 3 × 100
    expect(report.totals_by_rail["ach"]).toBe(1000);   // 2 × 500

    // Totals by agent
    expect(report.totals_by_agent["did:web:hive.vext.ai"]).toBe(12 + 1000); // prepaid + ach
    expect(report.totals_by_agent["did:web:hive.acme.ai"]).toBe(300);

    // Totals by cap
    expect(report.totals_by_cap["urn:stoa:cap:hubspot.contacts.create@2.3.1"]).toBe(12);
    expect(report.totals_by_cap["urn:stoa:cap:calendar.schedule.create@1.0.0"]).toBe(300 + 1000);
  });

  it("emits a non-empty Merkle root", async () => {
    const inputs = [
      makeInput({ idemKey: "m1", amount: 50 }),
      makeInput({ idemKey: "m2", amount: 75 }),
    ];
    const report = await clearingRun("2026-05-10", inputs);
    expect(report.merkle_root).toMatch(/^[0-9a-f]{64}$/); // SHA-256 hex
  });

  it("attaches a merkle_leaf to each receipt", async () => {
    const inputs = [makeInput({ idemKey: "leaf-test" })];
    const report = await clearingRun("2026-05-10", inputs);
    const receipt = report.receipts[0];
    expect(receipt).toBeDefined();
    expect(receipt!.merkle_leaf).toBeDefined();
    expect(receipt!.merkle_leaf).toMatch(/^[0-9a-f]{64}$/);
  });

  it("Merkle root changes when receipts change", async () => {
    const r1 = await clearingRun("2026-05-10", [makeInput({ idemKey: "x1", amount: 100 })]);
    const r2 = await clearingRun("2026-05-10", [makeInput({ idemKey: "x2", amount: 200 })]);
    expect(r1.merkle_root).not.toBe(r2.merkle_root);
  });

  it("same inputs on different dates produce different Merkle roots", async () => {
    const inputs = [makeInput({ idemKey: "stable-idem", amount: 100 })];
    const r1 = await clearingRun("2026-05-10", inputs);
    const r2 = await clearingRun("2026-05-11", inputs);
    // Receipt IDs are date-salted so roots differ
    expect(r1.merkle_root).not.toBe(r2.merkle_root);
  });

  it("disputed intents are counted but not receipted", async () => {
    const inputs = [
      makeInput({ idemKey: "d1", state: "disputed" }),
      makeInput({ idemKey: "ok", state: "cleared" }),
    ];
    const report = await clearingRun("2026-05-10", inputs);
    expect(report.counts.disputed).toBe(1);
    expect(report.counts.cleared).toBe(1);
    expect(report.receipts).toHaveLength(1);
  });

  it("does not include foundation_sig when no signing key provided", async () => {
    const report = await clearingRun("2026-05-10", [makeInput()]);
    expect(report.foundation_sig).toBeUndefined();
  });
});
