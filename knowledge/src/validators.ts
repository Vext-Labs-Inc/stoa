/**
 * Stoa Knowledge — artifact validators.
 *
 * Zod-driven validators that flag incomplete knowledge artifacts.
 * An artifact that passes Zod schema validation may still be incomplete:
 * missing decision tree, no examples, no error recovery hints. These
 * validators surface those gaps as warnings (not hard errors) so vendors
 * can ship incrementally and know what to fill in next.
 */

import type { KnowledgeArtifact, ArtifactValidationResult } from "./types.js";
import { KnowledgeArtifactSchema } from "./types.js";

// ---------------------------------------------------------------------------
// Main validator
// ---------------------------------------------------------------------------

/**
 * Validate a knowledge artifact.
 *
 * Returns errors (fatal) and warnings (incomplete but allowed).
 *
 * Errors:
 * - Schema validation failures (Zod)
 * - Missing required fields
 *
 * Warnings:
 * - No examples (inline or URL)
 * - No decision tree (inline or URL)
 * - No error_recovery entries
 * - No cost_signals
 * - No when_not_to_use entries
 * - Signature is the placeholder "v0sig.*" (not production-signed)
 * - Artifact is older than 90 days
 * - No explainer_url (hard to debug without docs)
 *
 * @param artifact - The artifact to validate (raw unknown input)
 * @returns ArtifactValidationResult
 */
export function validateArtifact(artifact: unknown): ArtifactValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  // Phase 1: Zod schema validation
  const parsed = KnowledgeArtifactSchema.safeParse(artifact);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      errors.push(`[${issue.path.join(".")}] ${issue.message}`);
    }
    return { valid: false, errors, warnings };
  }

  const a = parsed.data;

  // Phase 2: Completeness warnings

  // Examples
  const hasInlineExamples = a.examples.length > 0;
  const hasExamplesUrl = a.examples_url !== undefined;
  if (!hasInlineExamples && !hasExamplesUrl) {
    warnings.push(
      "No examples provided (neither inline `examples` nor `examples_url`). " +
        "Agents cannot pattern-match on unfamiliar inputs."
    );
  } else if (hasInlineExamples && a.examples.length < 2) {
    warnings.push(
      `Only ${a.examples.length} inline example(s) provided. ` +
        "Add at least one edge-case or error example."
    );
  }

  // Decision tree
  const hasInlineTree = a.decision_tree !== undefined;
  const hasTreeUrl = a.decision_tree_url !== undefined;
  if (!hasInlineTree && !hasTreeUrl) {
    warnings.push(
      "No decision tree provided (neither inline `decision_tree` nor `decision_tree_url`). " +
        "Agents will fall back to text description for cap selection."
    );
  }

  // Error recovery
  if (a.error_recovery.length === 0) {
    warnings.push(
      "No error_recovery entries. " +
        "Agents will use generic retry logic on errors instead of targeted recovery."
    );
  }

  // Cost signals
  if (a.cost_signals.length === 0) {
    warnings.push(
      "No cost_signals. " +
        "Agents cannot estimate cost before calling and may trigger unexpected charges."
    );
  }

  // When not to use
  if (a.when_not_to_use.length === 0) {
    warnings.push(
      "No when_not_to_use entries. " +
        "Without anti-patterns, agents may call this capability inappropriately."
    );
  }

  // Placeholder signature
  if (a.sig.startsWith("v0sig.")) {
    warnings.push(
      "Artifact uses a placeholder v0 signature. " +
        "Replace with a production JWS signed by the vendor's key before publishing."
    );
  }

  // Staleness (>90 days)
  const ninetyDaysAgo = Math.floor(Date.now() / 1000) - 90 * 24 * 3600;
  if (a.ts < ninetyDaysAgo) {
    const daysOld = Math.floor((Date.now() / 1000 - a.ts) / (24 * 3600));
    warnings.push(
      `Artifact is ${daysOld} days old (ts=${a.ts}). ` +
        "Consider refreshing the decision tree and examples."
    );
  }

  // Explainer URL
  if (a.explainer_url === undefined) {
    warnings.push(
      "No explainer_url. Agents have no link to long-form documentation."
    );
  }

  return { valid: errors.length === 0, errors, warnings };
}

// ---------------------------------------------------------------------------
// Batch validator
// ---------------------------------------------------------------------------

export interface BatchValidationResult {
  total: number;
  valid: number;
  invalid: number;
  results: Array<{
    cap_urn: string;
    result: ArtifactValidationResult;
  }>;
}

/**
 * Validate multiple artifacts at once and return a summary.
 *
 * @param artifacts - Array of raw artifact objects to validate
 */
export function validateManifest(artifacts: unknown[]): BatchValidationResult {
  const results: BatchValidationResult["results"] = [];
  let valid = 0;
  let invalid = 0;

  for (const artifact of artifacts) {
    const result = validateArtifact(artifact);
    const cap_urn =
      typeof artifact === "object" &&
      artifact !== null &&
      "cap_urn" in artifact &&
      typeof (artifact as Record<string, unknown>)["cap_urn"] === "string"
        ? ((artifact as Record<string, unknown>)["cap_urn"] as string)
        : "(unknown)";

    results.push({ cap_urn, result });
    if (result.valid) valid++;
    else invalid++;
  }

  return { total: artifacts.length, valid, invalid, results };
}

// ---------------------------------------------------------------------------
// Decision tree validator
// ---------------------------------------------------------------------------

/**
 * Validate a decision tree for structural integrity:
 * - All node references in branches point to existing nodes.
 * - No cycles that would prevent reaching a terminal.
 * - At least one terminal branch in each node.
 */
export function validateDecisionTree(tree: unknown): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  if (typeof tree !== "object" || tree === null || !("nodes" in tree)) {
    return { valid: false, errors: ["Not a valid decision tree object"] };
  }

  const t = tree as {
    nodes: Array<{ id: string; branches: Array<{ next: string }> }>;
    entry_node: string;
  };

  const nodeIds = new Set<string>(t.nodes.map((n) => n.id));
  const terminals = new Set(["use", "skip", "ask_user"]);

  function isTerminalNext(next: string): boolean {
    return terminals.has(next) || next.startsWith("use:");
  }

  // Check entry_node exists
  if (!nodeIds.has(t.entry_node)) {
    errors.push(`entry_node "${t.entry_node}" not found in nodes`);
  }

  // Check all branch references
  for (const node of t.nodes) {
    let hasTerminal = false;
    for (const branch of node.branches) {
      if (isTerminalNext(branch.next)) {
        hasTerminal = true;
      } else if (!nodeIds.has(branch.next)) {
        errors.push(
          `Node "${node.id}": branch next="${branch.next}" references a non-existent node`
        );
      }
    }
    if (!hasTerminal) {
      // Warn if no terminal branch — tree might loop
      errors.push(
        `Node "${node.id}" has no terminal branch. Add "otherwise" → "ask_user" as a safety fallback.`
      );
    }
  }

  return { valid: errors.length === 0, errors };
}
