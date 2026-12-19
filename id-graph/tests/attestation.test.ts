/**
 * Tests for id-graph migration attestation: attestMigration, verifyMigration.
 */

import { describe, it, expect } from "vitest";
import { attestMigration, verifyMigration } from "../src/attestation.js";
import type { ReputationRecord, MigrationAttestation } from "../src/types.js";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const VALID_SNAPSHOT: ReputationRecord = {
  agent_did: "did:stoa:agent:cyber-7",
  cap_class: "*",
  actions_count: 18000,
  disputed: 42,
  refunded: 3,
  success_rate_24h: 0.998,
  success_rate_30d: 0.996,
  success_rate_lifetime: 0.994,
  tier: "tier-3",
  recorded_by_hive: "did:web:hive.vext.ai",
  as_of: "2026-05-09T23:59:00Z",
  sig: "stoa-id-graph-v0-sig.valid-snapshot-sig",
};

const MIGRATION_OPTS = {
  agent_did: "did:stoa:agent:cyber-7",
  from_hive: "did:web:hive.vext.ai",
  to_hive: "did:web:apps.openai.com",
  effective_at: "2026-05-10T12:00:00Z",
  prior_reputation_snapshot: VALID_SNAPSHOT,
  prior_actions_inherited: true,
  to_hive_signing_key: { kid: "openai-key-1", privateKey: null },
};

// ---------------------------------------------------------------------------
// attestMigration() tests
// ---------------------------------------------------------------------------

describe("attestMigration()", () => {
  it("returns a valid MigrationAttestation", async () => {
    const att = await attestMigration(MIGRATION_OPTS);

    expect(att.agent_did).toBe("did:stoa:agent:cyber-7");
    expect(att.from_hive).toBe("did:web:hive.vext.ai");
    expect(att.to_hive).toBe("did:web:apps.openai.com");
    expect(att.effective_at).toBe("2026-05-10T12:00:00Z");
    expect(att.prior_actions_inherited).toBe(true);
  });

  it("sets discount_factor to 0.9 for co-signed migration", async () => {
    const att = await attestMigration(MIGRATION_OPTS);
    expect(att.discount_factor).toBeCloseTo(0.9, 3);
  });

  it("sets discount_factor to 0.5 when no to_hive signing key", async () => {
    const att = await attestMigration({
      ...MIGRATION_OPTS,
      to_hive_signing_key: undefined,
    });
    expect(att.discount_factor).toBeCloseTo(0.5, 3);
  });

  it("sets discount_factor to 1.0 for foundation-reviewed migration", async () => {
    const att = await attestMigration({
      ...MIGRATION_OPTS,
      foundation_reviewed: true,
    });
    expect(att.discount_factor).toBeCloseTo(1.0, 3);
  });

  it("sets accepted_by_to_hive when signing key is provided", async () => {
    const att = await attestMigration(MIGRATION_OPTS);
    expect(att.accepted_by_to_hive).toBeTruthy();
    expect(att.accepted_by_to_hive.length).toBeGreaterThan(10);
  });

  it("leaves accepted_by_to_hive empty when no signing key", async () => {
    const att = await attestMigration({
      ...MIGRATION_OPTS,
      to_hive_signing_key: undefined,
    });
    expect(att.accepted_by_to_hive).toBe("");
  });

  it("preserves the prior_reputation_snapshot", async () => {
    const att = await attestMigration(MIGRATION_OPTS);
    expect(att.prior_reputation_snapshot.actions_count).toBe(18000);
    expect(att.prior_reputation_snapshot.success_rate_lifetime).toBeCloseTo(0.994, 3);
    expect(att.prior_reputation_snapshot.tier).toBe("tier-3");
  });
});

// ---------------------------------------------------------------------------
// verifyMigration() tests
// ---------------------------------------------------------------------------

describe("verifyMigration()", () => {
  it("returns valid=true for a well-formed co-signed attestation", async () => {
    const att = await attestMigration(MIGRATION_OPTS);
    const result = await verifyMigration(att);

    expect(result.valid).toBe(true);
    expect(result.from_hive_sig_valid).toBe(true);
    expect(result.to_hive_sig_valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it("reports the correct discount_factor", async () => {
    const att = await attestMigration(MIGRATION_OPTS);
    const result = await verifyMigration(att);
    expect(result.discount_factor).toBeCloseTo(0.9, 3);
  });

  it("returns valid=false when to_hive has not co-signed", async () => {
    const att = await attestMigration({
      ...MIGRATION_OPTS,
      to_hive_signing_key: undefined,
    });
    const result = await verifyMigration(att);

    expect(result.valid).toBe(false);
    expect(result.to_hive_sig_valid).toBe(false);
    expect(result.errors.some((e) => e.includes("to_hive"))).toBe(true);
  });

  it("detects a tampered from_hive signature", async () => {
    const att = await attestMigration(MIGRATION_OPTS);

    // Tamper with the snapshot signature
    const tampered: MigrationAttestation = {
      ...att,
      prior_reputation_snapshot: {
        ...att.prior_reputation_snapshot,
        sig: "TAMPERED-invalid-sig",
      },
    };

    const result = await verifyMigration(tampered);
    expect(result.from_hive_sig_valid).toBe(false);
    expect(result.valid).toBe(false);
  });

  it("returns errors array with description of each failure", async () => {
    const att = await attestMigration({
      ...MIGRATION_OPTS,
      to_hive_signing_key: undefined,
    });

    const result = await verifyMigration(att);
    expect(Array.isArray(result.errors)).toBe(true);
    expect(result.errors.length).toBeGreaterThan(0);
    expect(typeof result.errors[0]).toBe("string");
  });

  it("returns discount_factor=0.5 for unsigned attestation", async () => {
    const att = await attestMigration({
      ...MIGRATION_OPTS,
      to_hive_signing_key: undefined,
    });

    const result = await verifyMigration(att);
    expect(result.discount_factor).toBeCloseTo(0.5, 3);
  });
});
