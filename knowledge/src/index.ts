/**
 * @stoa/knowledge — public API surface
 *
 * Declarative capability knowledge: decision trees, examples, error recovery
 * hints, and safety classifications. Agents fetch these artifacts before
 * calling a capability to reason about whether to call it and how.
 *
 * Spec reference: STOA.md §11 (Knowledge artifacts)
 *
 * @example
 * ```ts
 * import {
 *   fetchArtifact,
 *   registerArtifact,
 *   decide,
 *   getExamples,
 *   validateArtifact,
 * } from "@stoa/knowledge";
 *
 * // Register an artifact (or fetch it automatically via HTTP in production)
 * registerArtifact(calEventsCreateArtifact);
 *
 * // Agent decides whether to use cal.events.create or cal.events.update
 * const artifact = await fetchArtifact("urn:stoa:cap:cal.events.create@1.5.2");
 * const result = decide(artifact!.decision_tree!, {
 *   event_exists: false,
 *   user_has_timezone: true,
 *   slot_available: true,
 * });
 * // => "use"
 *
 * // Before constructing the request, pattern-match on known examples
 * const examples = await getExamples("urn:stoa:cap:cal.events.create@1.5.2", {
 *   tags: ["common"],
 * });
 * // => [{ name: "30min_demo_call", input: { ... }, expected_output_shape: { ... } }]
 * ```
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type {
  SafetyClass,
  CostSignal,
  ErrorRecovery,
  Example,
  DecisionBranch,
  DecisionNode,
  DecisionTree,
  KnowledgeArtifact,
  ArtifactValidationResult,
} from "./types.js";

export {
  SafetyClassSchema,
  CostSignalSchema,
  ErrorRecoverySchema,
  ExampleSchema,
  DecisionBranchSchema,
  DecisionNodeSchema,
  DecisionTreeSchema,
  KnowledgeArtifactSchema,
} from "./types.js";

// ---------------------------------------------------------------------------
// Fetch
// ---------------------------------------------------------------------------

export type { FetchOptions } from "./fetch.js";
export {
  fetchArtifact,
  registerArtifact,
  registerManifest,
  _clearCache,
} from "./fetch.js";

// ---------------------------------------------------------------------------
// Decision tree
// ---------------------------------------------------------------------------

export type {
  TerminalDecision,
  UnresolvedBranch,
  DecisionResult,
  DecisionContext,
  ConditionEvaluator,
} from "./decide.js";
export {
  decide,
  defaultEvaluator,
  isTerminalDecision,
  isUnresolved,
  extractAltCap,
} from "./decide.js";

// ---------------------------------------------------------------------------
// Examples
// ---------------------------------------------------------------------------

export type { GetExamplesOptions } from "./examples.js";
export {
  getExamples,
  findMatchingExample,
  listExampleTags,
} from "./examples.js";

// ---------------------------------------------------------------------------
// Validators
// ---------------------------------------------------------------------------

export type { BatchValidationResult } from "./validators.js";
export {
  validateArtifact,
  validateManifest,
  validateDecisionTree,
} from "./validators.js";

// ---------------------------------------------------------------------------
// Package metadata
// ---------------------------------------------------------------------------

export const STOA_KNOWLEDGE_VERSION = "0.1.0";
export const SPEC_VERSION = "stoa-0.1";
