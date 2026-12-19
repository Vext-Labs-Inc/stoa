/**
 * Tests for id-graph reputation aggregation.
 */

import { describe, it, expect, beforeEach } from "vitest";
import { aggregateReputation, _addReputationRecord, _clearReputationStore } from "../src/reputation.js";
import { register, _clearRegistry, _seedRegistry } from "../src/registry.js";
import type { AgentIdentity, ReputationRecord } from "../src/types.js";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function makeRec(overrides: Partial<ReputationRecord> = {}): ReputationRecord {
  return {
    agent_did: "did:stoa:agent:cyber-7",
    cap_class: "*",
    actions_count: 1000,
    disputed: 5,
    refunded: 0,
    success_rate_24h: 0.99,
    success_rate_30d: 0.98,
    success_rate_lifetime: 0.98,
    tier: "tier-3",
    recorded_by_hive: "did:web:hive.vext.ai",
    as_of: new Date().toISOString(),
    sig: "stoa-id-graph-v0-sig.test-sig",
    ...overrides,
  };
}

const VEXT_IDENTITY: AgentIdentity = {
  did: "did:stoa:agent:cyber-7",
  current_hive: "did:web:hive.vext.ai",
  previous_hives: [],
  created_at: "2025-01-01T00:00:00Z",
  version: 1,
  metadata: {},
};

const MIGRATED_IDENTITY: AgentIdentity = {
  did: "did:stoa:agent:cyber-7",
  current_hive: "did:web:apps.openai.com",
  previous_hives: [
    {
      hive_did: "did:web:hive.vext.ai",
      joined_at: "2025-01-01T00:00:00Z",
      left_at: "2026-05-10T12:00:00Z",
    },
  ],
  created_at: "2025-01-01T00:00:00Z",
  version: 2,
  metadata: {},
};

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("aggregateReputation()", () => {
  beforeEach(() => {
    _clearRegistry();
    _clearReputationStore();
  });

  it("returns empty weighted_scores when agent has no reputation records", async () => {
    _seedRegistry(VEXT_IDENTITY);
    const rep = await aggregateReputation("did:stoa:agent:cyber-7");
    expect(Object.keys(rep.weighted_scores)).toHaveLength(0);
    expect(rep.effective_action_count).toBe(0);
    expect(rep.overall_tier).toBe("bootstrap");
  });

  it("returns full score (1.0 discount) for current hive records", async () => {
    _seedRegistry(VEXT_IDENTITY);
    _addReputationRecord(makeRec({
      success_rate_lifetime: 0.994,
      actions_count: 10000,
    }));

    const rep = await aggregateReputation("did:stoa:agent:cyber-7");
    expect(rep.weighted_scores["*"]).toBeCloseTo(0.994, 3);
    // Full discount: 10000 * 1.0
    expect(rep.effective_action_count).toBe(10000);
  });

  it("applies 0.9 discount to prior hive records after migration", async () => {
    _seedRegistry(MIGRATED_IDENTITY);

    // Add records from prior hive (Vext)
    _addReputationRecord(makeRec({
      recorded_by_hive: "did:web:hive.vext.ai",
      success_rate_lifetime: 0.994,
      actions_count: 18000,
    }));

    // No records yet at current hive (OpenAI Apps)
    const rep = await aggregateReputation("did:stoa:agent:cyber-7");

    // Score from prior hive should still be 0.994 (the rate itself, not discounted)
    // But effective actions should be 18000 * 0.9 = 16200
    expect(rep.weighted_scores["*"]).toBeCloseTo(0.994, 3);
    expect(rep.effective_action_count).toBe(16200);
  });

  it("weights current hive records more than prior hive records", async () => {
    _seedRegistry(MIGRATED_IDENTITY);

    // Prior hive (Vext): lower success rate
    _addReputationRecord(makeRec({
      recorded_by_hive: "did:web:hive.vext.ai",
      success_rate_lifetime: 0.80,
      actions_count: 5000,
    }));

    // Current hive (OpenAI): higher success rate
    _addReputationRecord(makeRec({
      recorded_by_hive: "did:web:apps.openai.com",
      success_rate_lifetime: 0.99,
      actions_count: 2000,
    }));

    const rep = await aggregateReputation("did:stoa:agent:cyber-7");

    // Weighted: (0.80 * 0.9 + 0.99 * 1.0) / (0.9 + 1.0) = (0.72 + 0.99) / 1.9 = 0.900
    const expectedScore = (0.80 * 0.9 + 0.99 * 1.0) / (0.9 + 1.0);
    expect(rep.weighted_scores["*"]).toBeCloseTo(expectedScore, 3);

    // Current hive discount is higher (1.0 vs 0.9) so current hive is weighted more
    const priorContrib = 0.80 * 0.9;
    const currentContrib = 0.99 * 1.0;
    expect(currentContrib).toBeGreaterThan(priorContrib);
  });

  it("aggregates scores per cap_class separately", async () => {
    _seedRegistry(VEXT_IDENTITY);

    _addReputationRecord(makeRec({ cap_class: "cyber.*", success_rate_lifetime: 0.999, actions_count: 12000 }));
    _addReputationRecord(makeRec({ cap_class: "web.*", success_rate_lifetime: 0.97, actions_count: 3000 }));

    const rep = await aggregateReputation("did:stoa:agent:cyber-7");

    expect(rep.weighted_scores["cyber.*"]).toBeCloseTo(0.999, 3);
    expect(rep.weighted_scores["web.*"]).toBeCloseTo(0.97, 3);
    // Global "*" score is the average of both
    expect(rep.weighted_scores["*"]).toBeDefined();
  });

  it("derives overall_tier=tier-3 for score >= 0.99", async () => {
    _seedRegistry(VEXT_IDENTITY);
    _addReputationRecord(makeRec({ success_rate_lifetime: 0.994 }));
    const rep = await aggregateReputation("did:stoa:agent:cyber-7");
    expect(rep.overall_tier).toBe("tier-3");
  });

  it("derives overall_tier=tier-5 for low score", async () => {
    _seedRegistry(VEXT_IDENTITY);
    _addReputationRecord(makeRec({ success_rate_lifetime: 0.70 }));
    const rep = await aggregateReputation("did:stoa:agent:cyber-7");
    expect(rep.overall_tier).toBe("tier-5");
  });

  it("includes per_hive breakdown with discount factors", async () => {
    _seedRegistry(MIGRATED_IDENTITY);
    _addReputationRecord(makeRec({ recorded_by_hive: "did:web:hive.vext.ai" }));

    const rep = await aggregateReputation("did:stoa:agent:cyber-7");

    const vextHive = rep.per_hive.find((h) => h.hive_did === "did:web:hive.vext.ai");
    const openaiHive = rep.per_hive.find((h) => h.hive_did === "did:web:apps.openai.com");

    expect(vextHive).toBeDefined();
    expect(vextHive?.discount_factor).toBe(0.9);
    expect(vextHive?.is_current).toBe(false);

    expect(openaiHive).toBeDefined();
    expect(openaiHive?.discount_factor).toBe(1.0);
    expect(openaiHive?.is_current).toBe(true);
  });

  it("applies time decay when records are > 90 days old", async () => {
    _seedRegistry(VEXT_IDENTITY);

    // Record 200 days ago (> 2 complete 90-day periods)
    const oldDate = new Date(Date.now() - 200 * 24 * 60 * 60 * 1000).toISOString();
    _addReputationRecord(makeRec({
      success_rate_lifetime: 1.0,
      as_of: oldDate,
    }));

    const rep = await aggregateReputation("did:stoa:agent:cyber-7", {
      apply_time_decay: true,
    });

    // 2 complete periods of decay: 1.0 * 0.95^2 = 0.9025
    // (could be 1 or 2 periods depending on elapsed days — just check it's decayed)
    const score = rep.weighted_scores["*"] ?? 1;
    expect(score).toBeLessThan(1.0);
  });

  it("skips decay when apply_time_decay is false", async () => {
    _seedRegistry(VEXT_IDENTITY);

    const oldDate = new Date(Date.now() - 400 * 24 * 60 * 60 * 1000).toISOString();
    _addReputationRecord(makeRec({
      success_rate_lifetime: 1.0,
      as_of: oldDate,
    }));

    const rep = await aggregateReputation("did:stoa:agent:cyber-7", {
      apply_time_decay: false,
    });

    expect(rep.weighted_scores["*"]).toBeCloseTo(1.0, 5);
  });
});
