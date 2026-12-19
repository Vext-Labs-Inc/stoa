/**
 * Stoa Knowledge — type definitions.
 *
 * Zod schemas for knowledge artifacts, decision trees, and examples.
 * These types are published alongside capability manifests and consumed
 * by agents when deciding which capability to use and how to use it.
 *
 * Spec reference: STOA.md §11 (Knowledge artifacts)
 */

import { z } from "zod";

// ---------------------------------------------------------------------------
// Safety class
// ---------------------------------------------------------------------------

/**
 * Safety classification for a capability's side effects.
 *
 * "low"         — read-only or fully reversible (e.g. search, list)
 * "medium"      — writes that can be corrected within seconds (e.g. draft email)
 * "high"        — writes that take minutes/hours to correct (e.g. send email)
 * "irreversible" — cannot be undone (e.g. delete account, charge card)
 *
 * Agents SHOULD confirm with the user before calling "high" or "irreversible" caps
 * without explicit prior authorisation.
 */
export const SafetyClassSchema = z.enum(["low", "medium", "high", "irreversible"]);
export type SafetyClass = z.infer<typeof SafetyClassSchema>;

// ---------------------------------------------------------------------------
// Cost signal
// ---------------------------------------------------------------------------

/**
 * Typical cost range for a specific use case of this capability.
 * Helps agents avoid unexpectedly expensive calls.
 */
export const CostSignalSchema = z.object({
  /** Short label for the use case, e.g. "single_event", "batch_100_events" */
  use_case: z.string().min(1),
  /** Estimated minimum cost in USD cents. */
  min_cents: z.number().nonnegative(),
  /** Estimated maximum cost in USD cents. */
  max_cents: z.number().nonnegative(),
  /** Free-form note, e.g. "Calendly free tier: 0¢; Pro plan: 5¢/event" */
  note: z.string().optional(),
});

export type CostSignal = z.infer<typeof CostSignalSchema>;

// ---------------------------------------------------------------------------
// Error recovery hint
// ---------------------------------------------------------------------------

/**
 * Recovery hint for a specific error code returned by the capability.
 * Agents use these instead of generic retry logic.
 */
export const ErrorRecoverySchema = z.object({
  /**
   * The error code from the capability's spec (e.g. "SLOT_CONFLICT",
   * "AUTH_EXPIRED", "QUOTA_EXCEEDED").
   */
  error_code: z.string().min(1),

  /** Human-readable description of what caused this error. */
  description: z.string().min(1),

  /**
   * Ordered list of recovery steps the agent should try.
   * Each step is a free-form instruction, e.g.:
   *   "Call cal.events.find_slot with a wider time_range before retrying."
   */
  recovery_steps: z.array(z.string().min(1)).min(1),

  /**
   * If set, the agent should call this capability instead when this error
   * occurs. URN format: "urn:stoa:cap:<domain>.<resource>.<action>@<semver>"
   */
  fallback_cap: z
    .string()
    .regex(/^urn:stoa:cap:/)
    .optional(),

  /** Whether the agent should surface this error to the user. */
  surface_to_user: z.boolean().default(false),
});

export type ErrorRecovery = z.infer<typeof ErrorRecoverySchema>;

// ---------------------------------------------------------------------------
// Example
// ---------------------------------------------------------------------------

/**
 * A single input/output example for a capability.
 * Agents pattern-match on these before constructing unfamiliar requests.
 */
export const ExampleSchema = z.object({
  /** Short unique name for this example, e.g. "30min_demo_call". */
  name: z.string().min(1).max(128),

  /** A typical input object for this capability. */
  input: z.record(z.unknown()),

  /**
   * The shape of the expected output. Does not need to be a real response —
   * just enough structure to show the agent what fields to expect.
   */
  expected_output_shape: z.record(z.unknown()),

  /**
   * Optional explanation of what makes this example interesting or tricky.
   */
  notes: z.string().optional(),

  /**
   * Classifying tags. Canonical values: "common", "edge-case", "error", "batch".
   * Custom tags are allowed.
   */
  tags: z.array(z.string()).default([]),
});

export type Example = z.infer<typeof ExampleSchema>;

// ---------------------------------------------------------------------------
// Decision tree node
// ---------------------------------------------------------------------------

/**
 * A branch in a decision tree node.
 * `condition` is a human-readable predicate the agent evaluates against its
 * current context. `next` is either:
 *   - The id of the next node to visit.
 *   - A terminal decision string: "use" | "skip" | "ask_user" | "use:<cap_urn>"
 */
export const DecisionBranchSchema = z.object({
  /** Condition the agent evaluates, e.g. "user has provided a timezone". */
  condition: z.string().min(1),

  /**
   * Next node id, or a terminal decision.
   * Terminal values:
   *   "use"               — use this capability
   *   "skip"              — do not use this capability
   *   "ask_user"          — ask the user before proceeding
   *   "use:<cap_urn>"     — use a different capability instead
   */
  next: z.string().min(1),
});

export type DecisionBranch = z.infer<typeof DecisionBranchSchema>;

/**
 * A single node in a decision tree.
 */
export const DecisionNodeSchema = z.object({
  /** Unique ID within this tree, e.g. "root", "check_auth", "check_slot". */
  id: z.string().min(1),

  /** The question the agent asks itself at this node. */
  question: z.string().min(1),

  /**
   * Ordered list of branches. The agent evaluates conditions top-to-bottom
   * and follows the first branch whose condition is true.
   * The last branch SHOULD have condition "otherwise" as the fallback.
   */
  branches: z.array(DecisionBranchSchema).min(1),
});

export type DecisionNode = z.infer<typeof DecisionNodeSchema>;

/**
 * A complete decision tree.
 */
export const DecisionTreeSchema = z.object({
  /** Capability this tree applies to. */
  cap_urn: z.string().regex(/^urn:stoa:cap:/),

  /** Version of the decision tree (independent of the cap version). */
  version: z.string().default("1.0"),

  /**
   * Entry point node id. The agent starts traversal here.
   * Typically "root".
   */
  entry_node: z.string().default("root"),

  /** All nodes in the tree, keyed by id. */
  nodes: z.array(DecisionNodeSchema).min(1),
});

export type DecisionTree = z.infer<typeof DecisionTreeSchema>;

// ---------------------------------------------------------------------------
// Knowledge artifact — the top-level document
// ---------------------------------------------------------------------------

/**
 * A knowledge artifact declares everything an agent needs to reason about a
 * capability before calling it:
 *
 * - What it does and when NOT to use it.
 * - Which caps should run before/after.
 * - How to recover from each error.
 * - Typical cost ranges.
 * - Decision tree for "should I use this or something else?".
 * - Concrete input/output examples.
 */
export const KnowledgeArtifactSchema = z.object({
  /**
   * The capability this artifact describes.
   * Format: "urn:stoa:cap:<domain>.<resource>.<action>@<semver>"
   */
  cap_urn: z.string().regex(/^urn:stoa:cap:/, "cap_urn must be a stoa cap URN"),

  /**
   * 1–3 sentence plain-English summary of what this capability does.
   * Agents use this for fast disambiguation.
   */
  summary: z.string().min(10).max(500),

  /** URL to the vendor's long-form documentation. */
  explainer_url: z.string().url().optional(),

  /** URL to a JSON file with N typical input/output example pairs. */
  examples_url: z.string().url().optional(),

  /** URL to a YAML or JSON decision tree file. */
  decision_tree_url: z.string().url().optional(),

  /**
   * Explicit anti-patterns — when NOT to use this capability.
   * These are surfaced to agents as warnings before they call.
   *
   * Example: "Do not use to reschedule existing events — use cal.events.update instead."
   */
  when_not_to_use: z.array(z.string().min(1)).default([]),

  /**
   * Capability URNs that should typically run before this one.
   * Example: ["urn:stoa:cap:cal.auth.connect@1.0.0"] — auth must be established first.
   */
  prerequisite_caps: z.array(z.string().regex(/^urn:stoa:cap:/)).default([]),

  /**
   * Capability URNs that typically run after this one.
   * Example: ["urn:stoa:cap:cal.events.notify@1.0.0"] — send notification after create.
   */
  successor_caps: z.array(z.string().regex(/^urn:stoa:cap:/)).default([]),

  /** Per-error-code recovery hints beyond what's in the capability spec. */
  error_recovery: z.array(ErrorRecoverySchema).default([]),

  /** Typical cost ranges by use case. */
  cost_signals: z.array(CostSignalSchema).default([]),

  /** Safety classification — governs whether agents need user confirmation. */
  safety_class: SafetyClassSchema,

  /**
   * Inline examples (alternative to examples_url).
   * Provide at least one of (examples_url, examples).
   */
  examples: z.array(ExampleSchema).default([]),

  /**
   * Inline decision tree (alternative to decision_tree_url).
   */
  decision_tree: DecisionTreeSchema.optional(),

  /** Unix timestamp when this artifact was last updated. */
  ts: z.number().int().positive(),

  /**
   * JWS compact serialisation signed by the vendor's key.
   * Agents use this to verify the artifact has not been tampered with.
   */
  sig: z.string().min(1),
});

export type KnowledgeArtifact = z.infer<typeof KnowledgeArtifactSchema>;

// ---------------------------------------------------------------------------
// Validation result
// ---------------------------------------------------------------------------

export interface ArtifactValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}
