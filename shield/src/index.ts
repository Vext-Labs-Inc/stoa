/**
 * @stoa/shield — public API surface
 *
 * Programmatic safety policies for Stoa capability calls.
 * Compliance teams write policies in YAML; agents auto-conform at runtime.
 * Every evaluation result is signed by the runtime — fully audit-trail-able.
 *
 * Spec reference: STOA.md §14 (Safety policies)
 *
 * @example
 * ```ts
 * import { parsePolicy, evaluate } from "@stoa/shield";
 * import { readFileSync } from "fs";
 *
 * const { policy } = parsePolicy(readFileSync("corporate-default.policy.yaml", "utf8"));
 *
 * const result = evaluate(policy, {
 *   cap_urn: "urn:stoa:cap:stripe.payments.charge@1.0.0",
 *   agent: { did: "did:web:hive.vext.ai", model_attestation_class: "self_attested" },
 *   budget: { amount_cents: 250000 },
 *   side_effect_class: "external",
 * });
 *
 * if (result.decision !== "allow") {
 *   throw new Error(`Capability blocked: ${result.explanation}`);
 * }
 * ```
 */

// Types — re-export all public types and schemas
export type {
  ComparisonOp,
  StringOp,
  LogicalOp,
  ExprNode,
  RateLimitString,
  RateLimitWindow,
  ParsedRateLimit,
  RequireAction,
  ModelAttestationClass,
  Rule,
  Policy,
  BudgetContextSchema,
  EvaluationContext,
  EvaluationDecision,
  EvaluationResult,
} from "./types.js";

export {
  ComparisonOpSchema,
  StringOpSchema,
  LogicalOpSchema,
  ExprNodeSchema,
  RateLimitStringSchema,
  RateLimitWindowSchema,
  ParsedRateLimitSchema,
  RequireActionSchema,
  ModelAttestationClassSchema,
  RuleSchema,
  PolicySchema,
  EvaluationContextSchema,
  EvaluationDecisionSchema,
  EvaluationResultSchema,
} from "./types.js";

// Parser
export type { ParseResult, LintWarning } from "./parse.js";
export { parsePolicy, parseExpression, lintPolicy } from "./parse.js";

// Evaluator
export { evaluate, defaultRateLimiter } from "./evaluate.js";

// Rate limiter
export { RateLimiter, parseRateLimit } from "./rate-limit.js";

// URN pattern matcher
export { matchUrnPattern, matchAnyPattern, parseCapUrn } from "./match.js";

// ---------------------------------------------------------------------------
// Package metadata
// ---------------------------------------------------------------------------

export const STOA_SHIELD_VERSION = "0.1.0";
export const SPEC_VERSION = "stoa-0.1";
