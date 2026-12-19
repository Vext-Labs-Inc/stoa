/**
 * @stoa/shield — type definitions.
 *
 * Zod schemas for policies-as-code. Every agent capability invocation is
 * evaluated against the active policy before execution; the evaluation result
 * is signed by the runtime and stored as an immutable audit receipt.
 *
 * Spec reference: STOA.md §14 (Safety policies)
 */

import { z } from "zod";

// ---------------------------------------------------------------------------
// Expression AST (for `where:` clauses)
// ---------------------------------------------------------------------------

/**
 * Comparison operators supported in `where:` expressions.
 * Example: `budget.amount_cents > 100000`
 */
export const ComparisonOpSchema = z.enum(["gt", "lt", "eq", "neq", "gte", "lte"]);
export type ComparisonOp = z.infer<typeof ComparisonOpSchema>;

/**
 * String/list membership operators.
 * Example: `side_effect_class CONTAINS "external"`
 */
export const StringOpSchema = z.enum(["contains", "starts_with", "ends_with", "matches"]);
export type StringOp = z.infer<typeof StringOpSchema>;

/** Logical connectives for compound expressions. */
export const LogicalOpSchema = z.enum(["and", "or", "not"]);
export type LogicalOp = z.infer<typeof LogicalOpSchema>;

// Recursive AST nodes — Zod lazy schemas for recursion.
export type ExprNode =
  | { kind: "comparison"; left: string; op: ComparisonOp; right: string | number | boolean }
  | { kind: "string_op"; left: string; op: StringOp; right: string }
  | { kind: "logical"; op: "and" | "or"; children: ExprNode[] }
  | { kind: "not"; child: ExprNode }
  | { kind: "literal_bool"; value: boolean };

// A lazily-constructed runtime validator (avoids z.lazy circular ref issues).
export const ExprNodeSchema: z.ZodType<ExprNode> = z.lazy(() =>
  z.union([
    z.object({
      kind: z.literal("comparison"),
      left: z.string(),
      op: ComparisonOpSchema,
      right: z.union([z.string(), z.number(), z.boolean()]),
    }),
    z.object({
      kind: z.literal("string_op"),
      left: z.string(),
      op: StringOpSchema,
      right: z.string(),
    }),
    z.object({
      kind: z.literal("logical"),
      op: z.enum(["and", "or"]),
      children: z.array(ExprNodeSchema).min(2),
    }),
    z.object({
      kind: z.literal("not"),
      child: ExprNodeSchema,
    }),
    z.object({
      kind: z.literal("literal_bool"),
      value: z.boolean(),
    }),
  ])
);

// ---------------------------------------------------------------------------
// Rate limit spec
// ---------------------------------------------------------------------------

/**
 * Rate limit string in the form `<count>/<window>`.
 * Examples: `"100/hour"`, `"5/minute"`, `"1000/day"`
 */
export const RateLimitStringSchema = z.string().regex(/^\d+\/(minute|hour|day)$/);
export type RateLimitString = z.infer<typeof RateLimitStringSchema>;

export const RateLimitWindowSchema = z.enum(["minute", "hour", "day"]);
export type RateLimitWindow = z.infer<typeof RateLimitWindowSchema>;

/** Parsed rate limit spec. */
export const ParsedRateLimitSchema = z.object({
  count: z.number().int().positive(),
  window: RateLimitWindowSchema,
  window_ms: z.number().int().positive(),
});
export type ParsedRateLimit = z.infer<typeof ParsedRateLimitSchema>;

// ---------------------------------------------------------------------------
// Required action
// ---------------------------------------------------------------------------

/**
 * What must happen before the capability can proceed when a rule fires.
 *
 * - `human_confirmation` — a human must approve in real time.
 * - `2fa` — agent must present a fresh 2FA token.
 * - `cooling_off:<duration>` — must wait at least <duration> since last same-class action.
 *   Duration format: ISO-8601 duration string, e.g. `PT2H` = 2 hours.
 * - `2_hour_cooling_off_period` — shorthand alias for `cooling_off:PT2H`.
 */
export const RequireActionSchema = z.union([
  z.literal("human_confirmation"),
  z.literal("2fa"),
  z.literal("2_hour_cooling_off_period"),
  z.string().regex(/^cooling_off:(PT?\d+[HMS])+$/),
]);
export type RequireAction = z.infer<typeof RequireActionSchema>;

// ---------------------------------------------------------------------------
// Model attestation class
// ---------------------------------------------------------------------------

export const ModelAttestationClassSchema = z.enum([
  "TEE_rooted",
  "hardware_signed",
  "self_attested",
  "none",
]);
export type ModelAttestationClass = z.infer<typeof ModelAttestationClassSchema>;

// ---------------------------------------------------------------------------
// Rule
// ---------------------------------------------------------------------------

/**
 * A single policy rule. Used in `deny`, `allow`, and `require` sections.
 *
 * Fields are all optional except `cap_pattern` — a rule without a pattern
 * never fires. A rule can appear in `deny`, `allow`, or `require` sections;
 * the section it lives in determines its semantic.
 */
export const RuleSchema = z.object({
  /**
   * URN glob pattern for the capability this rule applies to.
   * Examples:
   *   `urn:stoa:cap:*.payments.charge@*`
   *   `urn:stoa:cap:vext.code.review@*`
   *   `urn:stoa:cap:*.*.delete@*`
   */
  cap_pattern: z.string().regex(/^urn:stoa:cap:/),

  /**
   * Optional condition expression as a raw string.
   * Parsed into an ExprNode AST by `parseExpression()`.
   * When absent, the rule always fires for matching caps.
   * Example: `"budget.amount_cents > 100000"`
   */
  where: z.string().optional(),

  /**
   * Parsed AST representation of `where`. Set by `parsePolicy()`.
   * Never present in the raw YAML; populated on parse.
   */
  where_ast: ExprNodeSchema.optional(),

  /**
   * Required action when this rule fires.
   * Only meaningful in `deny` and `require` sections.
   */
  require: RequireActionSchema.optional(),

  /**
   * Rate limit for `allow` rules. A cap that exceeds this rate is denied
   * with `decision: rate_limited`.
   * Example: `"100/hour"`
   */
  rate: RateLimitStringSchema.optional(),

  /**
   * Explicit cap URN list. Overrides `cap_pattern` when both present —
   * the rule fires if the invoked cap is in `for_caps`.
   */
  for_caps: z.array(z.string().regex(/^urn:stoa:cap:/)).optional(),

  /**
   * Minimum model attestation class required to invoke caps matching this rule.
   * Only meaningful in `require` sections.
   */
  model_attestation_class: ModelAttestationClassSchema.optional(),

  /** Human-readable description of why this rule exists. */
  description: z.string().optional(),
});

export type Rule = z.infer<typeof RuleSchema>;

// ---------------------------------------------------------------------------
// Policy
// ---------------------------------------------------------------------------

/**
 * A complete Stoa safety policy.
 *
 * Policies are written in YAML and loaded by compliance teams.
 * The runtime evaluates every capability invocation against the active policy
 * before dispatching. The evaluation result is signed by the runtime.
 */
export const PolicySchema = z.object({
  /**
   * Unique policy identifier. Used in audit logs and receipts.
   * Should be a slug: `corporate-default`, `healthcare-hipaa-v2`, etc.
   */
  id: z.string().optional(),

  /**
   * Alternative to `id` — the `policy:` field in the canonical YAML format.
   * One of `id` or `policy` must be present.
   */
  policy: z.string().optional(),

  /** Semantic version of this policy document. */
  version: z.string().regex(/^\d+\.\d+\.\d+$/).optional(),

  /** Human-readable description. */
  description: z.string().optional(),

  /**
   * Deny rules. Evaluated first. A matching deny rule blocks the capability
   * and may require a human confirmation or cooling-off period.
   */
  deny: z.array(RuleSchema).default([]),

  /**
   * Allow rules. Evaluated after deny. Used to explicitly permit caps
   * with optional rate limits.
   */
  allow: z.array(RuleSchema).default([]),

  /**
   * Require rules. Evaluated after allow. Enforce attestation classes
   * or other pre-conditions on cap families.
   */
  require: z.array(RuleSchema).default([]),

  /** DID of the entity that signed this policy. */
  signed_by: z.string().regex(/^did:/).optional(),

  /** Base64-encoded signature over the canonical policy JSON. */
  sig: z.string().optional(),

  /** ISO-8601 creation timestamp. */
  created_at: z.string().datetime().optional(),
});

export type Policy = z.infer<typeof PolicySchema>;

// ---------------------------------------------------------------------------
// EvaluationContext
// ---------------------------------------------------------------------------

/**
 * Full context passed to the evaluator for a single capability invocation.
 * Mirrors the Stoa/1 request envelope fields the policy engine needs.
 */
export const BudgetContextSchema = z.object({
  /** Soft spending limit in cents for this invocation. */
  amount_cents: z.number().nonnegative().optional(),
  /** Hard ceiling in cents. */
  ceiling_cents: z.number().nonnegative().optional(),
  /** ISO-4217 currency code. */
  currency: z.string().length(3).optional(),
});

export const PrivacyContextSchema = z.object({
  /** Classification level of data the cap will touch. */
  data_class: z.enum(["public", "internal", "confidential", "phi", "pii"]).optional(),
  /** Geographic zone (e.g. "us-hipaa", "eu-gdpr"). */
  zone: z.string().optional(),
  /** Number of records the cap will affect. */
  record_count: z.number().int().nonnegative().optional(),
});

export const AgentContextSchema = z.object({
  /** Stable DID of the agent invoking the cap. */
  did: z.string().optional(),
  /** Reputation class of the agent's hive. */
  rep_class: z.string().optional(),
  /** Model attestation class of the agent. */
  model_attestation_class: ModelAttestationClassSchema.optional(),
  /** Whether the agent has presented a fresh 2FA token. */
  has_2fa: z.boolean().optional(),
});

export const EvaluationContextSchema = z.object({
  /** The capability URN being invoked. */
  cap_urn: z.string().regex(/^urn:stoa:cap:/),
  /** Agent making the invocation. */
  agent: AgentContextSchema.optional(),
  /** Budget attached to this invocation. */
  budget: BudgetContextSchema.optional(),
  /** Privacy context. */
  privacy: PrivacyContextSchema.optional(),
  /**
   * Side-effect class of this cap invocation.
   * Examples: "external", "internal", "read_only", "financial"
   */
  side_effect_class: z.string().optional(),
  /** Raw input payload (used for expression evaluation). */
  input: z.record(z.unknown()).optional(),
  /** Timestamp of the invocation (Unix ms). */
  ts_ms: z.number().int().positive().optional(),
});

export type EvaluationContext = z.infer<typeof EvaluationContextSchema>;

// ---------------------------------------------------------------------------
// EvaluationResult
// ---------------------------------------------------------------------------

export const EvaluationDecisionSchema = z.enum([
  "allow",
  "deny",
  "require_confirmation",
  "require_attestation",
  "rate_limited",
]);
export type EvaluationDecision = z.infer<typeof EvaluationDecisionSchema>;

/**
 * The result of evaluating a capability invocation against a policy.
 *
 * The runtime signs this result with its own key so the result is
 * audit-trail-able even if the policy document changes later.
 */
export const EvaluationResultSchema = z.object({
  /** Final access decision. */
  decision: EvaluationDecisionSchema,

  /** Rules that contributed to this decision. */
  triggered_rules: z.array(RuleSchema),

  /** Human-readable explanation of the decision. */
  explanation: z.string(),

  /**
   * DID of the runtime that produced this result.
   * The runtime signs the result so its provenance is verifiable.
   */
  signed_by_runtime: z.string().optional(),

  /** ISO-8601 timestamp of the evaluation. */
  evaluated_at: z.string().datetime().optional(),

  /** The cap URN that was evaluated. */
  cap_urn: z.string(),

  /** The policy ID that was applied. */
  policy_id: z.string(),
});

export type EvaluationResult = z.infer<typeof EvaluationResultSchema>;
