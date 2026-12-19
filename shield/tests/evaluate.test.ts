/**
 * @stoa/shield — Evaluator tests.
 *
 * Five scenarios:
 * 1. Simple allow — no rules fire.
 * 2. Simple deny — deny rule fires on amount.
 * 3. Require confirmation — deny with require: human_confirmation.
 * 4. Rate limited — allow rule rate exceeded.
 * 5. Attestation required — require rule fires, agent class insufficient.
 */

import { describe, it, expect, beforeEach } from "vitest";
import { parsePolicy, evaluate, RateLimiter } from "../src/index.js";
import type { EvaluationContext } from "../src/index.js";

// ---------------------------------------------------------------------------
// Shared policy fixture
// ---------------------------------------------------------------------------

const POLICY_YAML = `
policy: test-policy
version: 1.0.0

deny:
  - cap_pattern: "urn:stoa:cap:*.payments.charge@*"
    where: "budget.amount_cents > 100000"
    require: human_confirmation
    description: "Large payment requires confirmation."

  - cap_pattern: "urn:stoa:cap:*.*.delete@*"
    where: "side_effect_class CONTAINS \\"external\\""
    require: 2_hour_cooling_off_period
    description: "External deletes cooling-off."

allow:
  - cap_pattern: "urn:stoa:cap:vext.code.review@*"
    rate: "3/minute"
    description: "Code review — rate limited."

  - cap_pattern: "urn:stoa:cap:*.crm.read@*"
    description: "CRM reads freely allowed."

require:
  - cap_pattern: "urn:stoa:cap:*.financial.*@*"
    model_attestation_class: TEE_rooted
    description: "Financial caps need TEE."
`;

function getPolicy() {
  return parsePolicy(POLICY_YAML).policy;
}

// ---------------------------------------------------------------------------
// Scenario 1: Simple allow
// ---------------------------------------------------------------------------

describe("Scenario 1 — simple allow", () => {
  it("allows a CRM read with no conditions", () => {
    const policy = getPolicy();
    const ctx: EvaluationContext = {
      cap_urn: "urn:stoa:cap:hubspot.crm.read@1.0.0",
      agent: { did: "did:web:hive.vext.ai", model_attestation_class: "self_attested" },
    };
    const result = evaluate(policy, ctx);
    expect(result.decision).toBe("allow");
    expect(result.cap_urn).toBe(ctx.cap_urn);
    expect(result.policy_id).toBe("test-policy");
  });

  it("allows a small payment (under threshold)", () => {
    const policy = getPolicy();
    const ctx: EvaluationContext = {
      cap_urn: "urn:stoa:cap:stripe.payments.charge@1.0.0",
      budget: { amount_cents: 5000 },
      agent: { did: "did:web:hive.vext.ai" },
    };
    const result = evaluate(policy, ctx);
    expect(result.decision).toBe("allow");
  });
});

// ---------------------------------------------------------------------------
// Scenario 2: Simple deny
// ---------------------------------------------------------------------------

describe("Scenario 2 — simple deny (cooling-off)", () => {
  it("denies an external delete with cooling-off period", () => {
    const policy = getPolicy();
    const ctx: EvaluationContext = {
      cap_urn: "urn:stoa:cap:s3.files.delete@1.0.0",
      side_effect_class: "external",
      agent: { did: "did:web:hive.vext.ai" },
    };
    const result = evaluate(policy, ctx);
    expect(result.decision).toBe("deny");
    expect(result.triggered_rules.length).toBeGreaterThan(0);
    expect(result.explanation).toContain("deny");
  });

  it("allows a non-external delete (condition not met)", () => {
    const policy = getPolicy();
    const ctx: EvaluationContext = {
      cap_urn: "urn:stoa:cap:db.records.delete@1.0.0",
      side_effect_class: "internal",
      agent: { did: "did:web:hive.vext.ai" },
    };
    const result = evaluate(policy, ctx);
    expect(result.decision).toBe("allow");
  });
});

// ---------------------------------------------------------------------------
// Scenario 3: Require confirmation
// ---------------------------------------------------------------------------

describe("Scenario 3 — require_confirmation", () => {
  it("requires confirmation for a large payment", () => {
    const policy = getPolicy();
    const ctx: EvaluationContext = {
      cap_urn: "urn:stoa:cap:stripe.payments.charge@1.0.0",
      budget: { amount_cents: 150000 },
      agent: { did: "did:web:hive.vext.ai" },
    };
    const result = evaluate(policy, ctx);
    expect(result.decision).toBe("require_confirmation");
    expect(result.triggered_rules[0]?.cap_pattern).toContain("payments.charge");
    expect(result.explanation).toContain("human confirmation");
  });

  it("does NOT require confirmation when amount is exactly at threshold (not over)", () => {
    const policy = getPolicy();
    const ctx: EvaluationContext = {
      cap_urn: "urn:stoa:cap:stripe.payments.charge@1.0.0",
      budget: { amount_cents: 100000 }, // not strictly > 100000
      agent: { did: "did:web:hive.vext.ai" },
    };
    const result = evaluate(policy, ctx);
    // 100000 is NOT > 100000, so the deny rule condition is false → allow
    expect(result.decision).toBe("allow");
  });
});

// ---------------------------------------------------------------------------
// Scenario 4: Rate limited
// ---------------------------------------------------------------------------

describe("Scenario 4 — rate_limited", () => {
  it("rate-limits after the configured burst", () => {
    const policy = getPolicy();
    const rateLimiter = new RateLimiter(); // fresh limiter per test
    const ctx: EvaluationContext = {
      cap_urn: "urn:stoa:cap:vext.code.review@1.0.0",
      agent: { did: "did:web:hive.vext.ai" },
    };

    // Exhaust the 3/minute budget.
    let lastResult;
    for (let i = 0; i < 4; i++) {
      lastResult = evaluate(policy, ctx, rateLimiter);
    }

    expect(lastResult?.decision).toBe("rate_limited");
    expect(lastResult?.explanation).toContain("Rate limit");
  });

  it("allows within rate limit", () => {
    const policy = getPolicy();
    const rateLimiter = new RateLimiter();
    const ctx: EvaluationContext = {
      cap_urn: "urn:stoa:cap:vext.code.review@1.0.0",
      agent: { did: "did:web:hive.vext.ai" },
    };
    const result = evaluate(policy, ctx, rateLimiter);
    expect(result.decision).toBe("allow");
  });
});

// ---------------------------------------------------------------------------
// Scenario 5: Attestation required
// ---------------------------------------------------------------------------

describe("Scenario 5 — require_attestation", () => {
  it("blocks financial cap when attestation class is insufficient", () => {
    const policy = getPolicy();
    const ctx: EvaluationContext = {
      cap_urn: "urn:stoa:cap:plaid.financial.transfer@1.0.0",
      agent: {
        did: "did:web:hive.vext.ai",
        model_attestation_class: "self_attested", // needs TEE_rooted
      },
    };
    const result = evaluate(policy, ctx);
    expect(result.decision).toBe("require_attestation");
    expect(result.explanation).toContain("TEE_rooted");
    expect(result.explanation).toContain("self_attested");
  });

  it("allows financial cap when agent has TEE_rooted attestation", () => {
    const policy = getPolicy();
    const ctx: EvaluationContext = {
      cap_urn: "urn:stoa:cap:plaid.financial.transfer@1.0.0",
      agent: {
        did: "did:web:hive.vext.ai",
        model_attestation_class: "TEE_rooted",
      },
    };
    const result = evaluate(policy, ctx);
    expect(result.decision).toBe("allow");
  });

  it("blocks when agent has no attestation class at all", () => {
    const policy = getPolicy();
    const ctx: EvaluationContext = {
      cap_urn: "urn:stoa:cap:plaid.financial.transfer@1.0.0",
      agent: { did: "did:web:hive.vext.ai" },
    };
    const result = evaluate(policy, ctx);
    expect(result.decision).toBe("require_attestation");
  });
});
