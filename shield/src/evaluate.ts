/**
 * @stoa/shield — Policy evaluator.
 *
 * `evaluate(policy, context, rateLimiter?)` is the main entry point.
 *
 * Evaluation order (mirrors OPA convention):
 * 1. Deny rules — if any match, decision is `deny` or `require_confirmation`.
 * 2. Require rules — if any are unmet (attestation class not satisfied), decision
 *    is `require_attestation`.
 * 3. Allow rules — if any rate limits fire, decision is `rate_limited`.
 * 4. Default — `allow`.
 *
 * The result is always an `EvaluationResult` with a signed_by_runtime placeholder
 * (actual signing happens in the runtime layer above this module).
 */

import type { Policy, Rule, EvaluationContext, EvaluationResult, ExprNode, ModelAttestationClass } from "./types.js";
import { matchAnyPattern, matchUrnPattern } from "./match.js";
import { RateLimiter } from "./rate-limit.js";

// ---------------------------------------------------------------------------
// Attestation class ordering
// ---------------------------------------------------------------------------

const ATTESTATION_CLASS_RANK: Record<ModelAttestationClass, number> = {
  TEE_rooted: 4,
  hardware_signed: 3,
  self_attested: 2,
  none: 1,
};

function attestationMeetsRequirement(
  provided: ModelAttestationClass | undefined,
  required: ModelAttestationClass
): boolean {
  const rank = ATTESTATION_CLASS_RANK[provided ?? "none"] ?? 0;
  return rank >= (ATTESTATION_CLASS_RANK[required] ?? 0);
}

// ---------------------------------------------------------------------------
// Expression evaluator
// ---------------------------------------------------------------------------

/** Flatten a nested object into dotted-path keys for expression evaluation. */
function flattenContext(obj: Record<string, unknown>, prefix = ""): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v !== null && typeof v === "object" && !Array.isArray(v)) {
      Object.assign(out, flattenContext(v as Record<string, unknown>, key));
    } else {
      out[key] = v;
    }
  }
  return out;
}

function buildFlatContext(ctx: EvaluationContext): Record<string, unknown> {
  const raw: Record<string, unknown> = {
    cap_urn: ctx.cap_urn,
    side_effect_class: ctx.side_effect_class ?? "",
    ts_ms: ctx.ts_ms ?? Date.now(),
    ...(ctx.budget ? { budget: ctx.budget } : {}),
    ...(ctx.privacy ? { privacy: ctx.privacy } : {}),
    ...(ctx.agent ? { agent: ctx.agent } : {}),
    ...(ctx.input ? { input: ctx.input } : {}),
  };
  return flattenContext(raw);
}

function resolveValue(path: string, flat: Record<string, unknown>): unknown {
  return flat[path] ?? undefined;
}

function evaluateExpr(node: ExprNode, flat: Record<string, unknown>): boolean {
  switch (node.kind) {
    case "literal_bool":
      return node.value;

    case "not":
      return !evaluateExpr(node.child, flat);

    case "logical":
      if (node.op === "and") return node.children.every((c) => evaluateExpr(c, flat));
      return node.children.some((c) => evaluateExpr(c, flat));

    case "comparison": {
      const lv = resolveValue(node.left, flat);
      const rv = node.right;
      const lNum = typeof lv === "number" ? lv : parseFloat(String(lv));
      const rNum = typeof rv === "number" ? rv : parseFloat(String(rv));
      switch (node.op) {
        case "gt": return lNum > rNum;
        case "lt": return lNum < rNum;
        case "gte": return lNum >= rNum;
        case "lte": return lNum <= rNum;
        case "eq": return lv == rv; // intentional loose equality
        case "neq": return lv != rv;
      }
      break;
    }

    case "string_op": {
      const lv = String(resolveValue(node.left, flat) ?? "").toLowerCase();
      const rv = node.right.toLowerCase();
      switch (node.op) {
        case "contains": return lv.includes(rv);
        case "starts_with": return lv.startsWith(rv);
        case "ends_with": return lv.endsWith(rv);
        case "matches": return new RegExp(rv).test(lv);
      }
      break;
    }
  }
  return false;
}

// ---------------------------------------------------------------------------
// Rule matching
// ---------------------------------------------------------------------------

function ruleAppliesTo(rule: Rule, urn: string): boolean {
  // If for_caps is present, check that list first (exact match).
  if (rule.for_caps && rule.for_caps.length > 0) {
    return rule.for_caps.includes(urn);
  }
  return matchUrnPattern(rule.cap_pattern, urn);
}

function conditionPasses(rule: Rule, flat: Record<string, unknown>): boolean {
  if (!rule.where_ast) return true; // No condition → always fires
  return evaluateExpr(rule.where_ast, flat);
}

// ---------------------------------------------------------------------------
// Main evaluator
// ---------------------------------------------------------------------------

/** Default shared rate limiter instance (in-process). */
export const defaultRateLimiter = new RateLimiter();

/**
 * Evaluate a capability invocation against a policy.
 *
 * @param policy — the parsed Policy document.
 * @param context — the EvaluationContext for this specific invocation.
 * @param rateLimiter — optional rate limiter instance (defaults to the shared in-process one).
 * @returns EvaluationResult — the decision, triggered rules, and explanation.
 */
export function evaluate(
  policy: Policy,
  context: EvaluationContext,
  rateLimiter: RateLimiter = defaultRateLimiter
): EvaluationResult {
  const flat = buildFlatContext(context);
  const policyId = policy.id ?? policy.policy ?? "unknown";
  const now = new Date().toISOString();

  // --- Phase 1: Deny rules ---
  for (const rule of policy.deny) {
    if (!ruleAppliesTo(rule, context.cap_urn)) continue;
    if (!conditionPasses(rule, flat)) continue;

    // Rule fires — determine sub-decision.
    if (rule.require === "human_confirmation") {
      return {
        decision: "require_confirmation",
        triggered_rules: [rule],
        explanation: buildExplanation("require_confirmation", rule, context),
        cap_urn: context.cap_urn,
        policy_id: policyId,
        evaluated_at: now,
      };
    }

    // Cooling-off or other require variants → deny with explanation.
    return {
      decision: "deny",
      triggered_rules: [rule],
      explanation: buildExplanation("deny", rule, context),
      cap_urn: context.cap_urn,
      policy_id: policyId,
      evaluated_at: now,
    };
  }

  // --- Phase 2: Require rules (attestation etc.) ---
  for (const rule of policy.require) {
    if (!ruleAppliesTo(rule, context.cap_urn)) continue;
    if (!conditionPasses(rule, flat)) continue;

    if (rule.model_attestation_class) {
      const agentClass = context.agent?.model_attestation_class;
      if (!attestationMeetsRequirement(agentClass, rule.model_attestation_class)) {
        return {
          decision: "require_attestation",
          triggered_rules: [rule],
          explanation: buildExplanation("require_attestation", rule, context),
          cap_urn: context.cap_urn,
          policy_id: policyId,
          evaluated_at: now,
        };
      }
    }
  }

  // --- Phase 3: Allow rules + rate limits ---
  const matchingAllowRules: Rule[] = [];

  for (const rule of policy.allow) {
    if (!ruleAppliesTo(rule, context.cap_urn)) continue;
    if (!conditionPasses(rule, flat)) continue;
    matchingAllowRules.push(rule);

    if (rule.rate) {
      const within = rateLimiter.check({
        cap_pattern: rule.cap_pattern,
        agent_did: context.agent?.did,
        rate: rule.rate,
      });
      if (!within) {
        return {
          decision: "rate_limited",
          triggered_rules: [rule],
          explanation: `Rate limit '${rule.rate}' exceeded for cap '${context.cap_urn}' (agent: ${context.agent?.did ?? "anonymous"}).`,
          cap_urn: context.cap_urn,
          policy_id: policyId,
          evaluated_at: now,
        };
      }
    }
  }

  // --- Phase 4: Default allow ---
  return {
    decision: "allow",
    triggered_rules: matchingAllowRules,
    explanation:
      matchingAllowRules.length > 0
        ? `Explicitly allowed by ${matchingAllowRules.length} rule(s) in policy '${policyId}'.`
        : `No deny or require rules fired for cap '${context.cap_urn}' — default allow.`,
    cap_urn: context.cap_urn,
    policy_id: policyId,
    evaluated_at: now,
  };
}

// ---------------------------------------------------------------------------
// Explanation builder
// ---------------------------------------------------------------------------

function buildExplanation(
  decision: string,
  rule: Rule,
  ctx: EvaluationContext
): string {
  const whereClause = rule.where ? ` where '${rule.where}' evaluated to true` : "";
  const requireNote = rule.require ? ` — requires: ${rule.require}` : "";

  switch (decision) {
    case "deny":
      return (
        `Capability '${ctx.cap_urn}' denied by rule on pattern '${rule.cap_pattern}'${whereClause}${requireNote}.`
      );
    case "require_confirmation":
      return (
        `Capability '${ctx.cap_urn}' requires human confirmation (rule: '${rule.cap_pattern}'${whereClause}).`
      );
    case "require_attestation": {
      const need = rule.model_attestation_class ?? "unknown";
      const have = ctx.agent?.model_attestation_class ?? "none";
      return (
        `Capability '${ctx.cap_urn}' requires model attestation class '${need}'; agent provides '${have}'.`
      );
    }
    default:
      return `Decision: ${decision} for cap '${ctx.cap_urn}'.`;
  }
}
