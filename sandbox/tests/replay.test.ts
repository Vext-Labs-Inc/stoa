/**
 * Tests for sandbox replay().
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { replay, hashInputs } from "../src/replay.js";
import type { Snapshot } from "../src/types.js";
import calcomRaw from "../examples/calcom-2026-05-10.snapshot.json" assert { type: "json" };

// Cast the example — it's structurally valid but the hash values are illustrative
// (not derived from real canonical JSON of the input objects).
// We rebuild a working snapshot using real hashes below for testing purposes.

// ---------------------------------------------------------------------------
// Build a test snapshot with real input hashes
// ---------------------------------------------------------------------------

function makeSnapshot(): Snapshot {
  const inputs1 = { title: "Test Demo", duration_min: 30 };
  const inputs2 = { event_id: "evt_001", reason: "cancellation" };

  return {
    vendor_did: "did:web:cal.com",
    cap_urn_pattern: "urn:stoa:cap:cal.*",
    recorded_at: "2026-05-10",
    version: "1.0",
    signed_by: "did:web:cal.com",
    sig: "stoa-sandbox-unsigned.dGVzdA",
    recordings: [
      {
        cap_urn: "urn:stoa:cap:cal.events.create@1.0.0",
        inputs_hash: hashInputs(inputs1),
        inputs: inputs1,
        output: { event_id: "evt_001", status: "confirmed", title: "Test Demo" },
        cost_cents: 0,
        side_effects: [{ kind: "email.send", description: "Invite sent" }],
        tags: ["happy-path"],
        privacy_class: "public",
      },
      {
        cap_urn: "urn:stoa:cap:cal.events.cancel@1.0.0",
        inputs_hash: hashInputs(inputs2),
        inputs: inputs2,
        output: { event_id: "evt_001", status: "cancelled" },
        cost_cents: 0,
        side_effects: [],
        tags: ["happy-path"],
        privacy_class: "public",
      },
    ],
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("hashInputs()", () => {
  it("produces sha256-prefixed hex strings", () => {
    const hash = hashInputs({ foo: "bar" });
    expect(hash).toMatch(/^sha256:[0-9a-f]{64}$/);
  });

  it("is deterministic regardless of key order", () => {
    const h1 = hashInputs({ a: 1, b: 2 });
    const h2 = hashInputs({ b: 2, a: 1 });
    expect(h1).toBe(h2);
  });

  it("produces different hashes for different inputs", () => {
    const h1 = hashInputs({ event_id: "evt_001" });
    const h2 = hashInputs({ event_id: "evt_002" });
    expect(h1).not.toBe(h2);
  });
});

describe("replay()", () => {
  let snapshot: Snapshot;

  beforeEach(() => {
    snapshot = makeSnapshot();
  });

  it("matches a recording with the correct inputs", async () => {
    const plan = {
      plan_id: "plan_replay_001",
      steps: [
        {
          id: 1,
          cap: "urn:stoa:cap:cal.events.create@1.0.0",
          inputs: { title: "Test Demo", duration_min: 30 },
        },
      ],
    };

    const results = await replay(plan, snapshot);
    expect(results).toHaveLength(1);
    expect(results[0]?.matched).toBe(true);
    expect(results[0]?.mock_response?.["event_id"]).toBe("evt_001");
  });

  it("returns all matched recordings for a multi-step plan", async () => {
    const plan = {
      plan_id: "plan_replay_002",
      steps: [
        { id: 1, cap: "urn:stoa:cap:cal.events.create@1.0.0", inputs: { title: "Test Demo", duration_min: 30 } },
        { id: 2, cap: "urn:stoa:cap:cal.events.cancel@1.0.0", inputs: { event_id: "evt_001", reason: "cancellation" } },
      ],
    };

    const results = await replay(plan, snapshot);
    expect(results).toHaveLength(2);
    expect(results.every((r) => r.matched)).toBe(true);
  });

  it("returns miss with cap_not_in_snapshot for unknown caps", async () => {
    const plan = {
      plan_id: "plan_replay_003",
      steps: [
        { id: 1, cap: "urn:stoa:cap:hubspot.contacts.create@1.0.0", inputs: { email: "test@example.com" } },
      ],
    };

    const results = await replay(plan, snapshot);
    expect(results[0]?.matched).toBe(false);
    expect(results[0]?.miss_reason).toBe("cap_not_in_snapshot");
  });

  it("returns miss with inputs_hash_mismatch for wrong inputs", async () => {
    const plan = {
      plan_id: "plan_replay_004",
      steps: [
        {
          id: 1,
          cap: "urn:stoa:cap:cal.events.create@1.0.0",
          inputs: { title: "Different Title", duration_min: 60 },
        },
      ],
    };

    const results = await replay(plan, snapshot);
    expect(results[0]?.matched).toBe(false);
    expect(results[0]?.miss_reason).toBe("inputs_hash_mismatch");
  });

  it("makes no real network calls (fetch is not called)", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(
      new Error("fetch should not be called during sandbox replay")
    );

    const plan = {
      plan_id: "plan_replay_005",
      steps: [
        { id: 1, cap: "urn:stoa:cap:cal.events.create@1.0.0", inputs: { title: "Test Demo", duration_min: 30 } },
      ],
    };

    const results = await replay(plan, snapshot);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(results[0]?.matched).toBe(true);

    fetchSpy.mockRestore();
  });

  it("throws in strict mode on cap_not_in_snapshot", async () => {
    const plan = {
      plan_id: "plan_replay_006",
      steps: [
        { id: 1, cap: "urn:stoa:cap:unknown.cap@1.0.0", inputs: {} },
      ],
    };

    await expect(replay(plan, snapshot, { strict: true })).rejects.toThrow(
      "cap not in snapshot"
    );
  });

  it("returns the correct inputs_hash in the result", async () => {
    const inputs = { title: "Test Demo", duration_min: 30 };
    const plan = {
      plan_id: "plan_replay_007",
      steps: [{ id: 1, cap: "urn:stoa:cap:cal.events.create@1.0.0", inputs }],
    };

    const results = await replay(plan, snapshot);
    expect(results[0]?.inputs_hash).toBe(hashInputs(inputs));
  });

  it("applies cap_filter and skips non-matching steps", async () => {
    const plan = {
      plan_id: "plan_replay_008",
      steps: [
        { id: 1, cap: "urn:stoa:cap:cal.events.create@1.0.0", inputs: { title: "Test Demo", duration_min: 30 } },
        { id: 2, cap: "urn:stoa:cap:cal.events.cancel@1.0.0", inputs: { event_id: "evt_001", reason: "cancellation" } },
      ],
    };

    const results = await replay(plan, snapshot, {
      cap_filter: "urn:stoa:cap:cal.events.create",
    });
    expect(results).toHaveLength(1);
    expect(results[0]?.cap_urn).toBe("urn:stoa:cap:cal.events.create@1.0.0");
  });
});
