/**
 * Stoa Knowledge — example retrieval.
 *
 * Agents fetch typed examples before constructing unfamiliar requests.
 * Examples can be filtered by tag (e.g. "common", "edge-case", "error").
 *
 * In v0 examples are sourced from registered artifacts. Production adds
 * HTTP fetch from examples_url and foundation mirror.
 */

import type { Example, KnowledgeArtifact } from "./types.js";
import { fetchArtifact } from "./fetch.js";

// ---------------------------------------------------------------------------
// getExamples
// ---------------------------------------------------------------------------

export interface GetExamplesOptions {
  /**
   * If provided, return only examples with at least one of these tags.
   * An empty array returns all examples.
   */
  tags?: string[];

  /**
   * Maximum number of examples to return.
   * @default 10
   */
  limit?: number;
}

/**
 * Get examples for a capability, optionally filtered by tag.
 *
 * @param cap_urn - The capability URN
 * @param opts    - Filtering options
 * @returns Array of matching Example objects (empty if no artifact found)
 */
export async function getExamples(
  cap_urn: string,
  opts: GetExamplesOptions = {}
): Promise<Example[]> {
  const { tags, limit = 10 } = opts;

  const artifact = await fetchArtifact(cap_urn);
  if (artifact === null || artifact.examples.length === 0) {
    return [];
  }

  let examples = artifact.examples;

  // Filter by tags
  if (tags !== undefined && tags.length > 0) {
    examples = examples.filter((ex) =>
      tags.some((tag) => ex.tags.includes(tag))
    );
  }

  return examples.slice(0, limit);
}

// ---------------------------------------------------------------------------
// findMatchingExample
// ---------------------------------------------------------------------------

/**
 * Find the example whose input most closely resembles the given input object.
 *
 * In v0 this is a simple key-overlap score (number of shared top-level keys
 * with matching values). Production: embed input and cosine-search examples.
 *
 * @param cap_urn - The capability URN
 * @param input   - The candidate input to match
 * @returns The best-matching example, or null if none found
 */
export async function findMatchingExample(
  cap_urn: string,
  input: Record<string, unknown>
): Promise<Example | null> {
  const examples = await getExamples(cap_urn, { limit: 50 });
  if (examples.length === 0) return null;

  let best: Example | null = null;
  let bestScore = -1;

  for (const ex of examples) {
    const score = _overlapScore(input, ex.input);
    if (score > bestScore) {
      bestScore = score;
      best = ex;
    }
  }

  return best;
}

// ---------------------------------------------------------------------------
// listExampleTags
// ---------------------------------------------------------------------------

/**
 * Return a deduplicated list of all tags present in examples for a capability.
 */
export async function listExampleTags(cap_urn: string): Promise<string[]> {
  const artifact = await fetchArtifact(cap_urn);
  if (artifact === null) return [];

  const tags = new Set<string>();
  for (const ex of artifact.examples) {
    for (const tag of ex.tags) {
      tags.add(tag);
    }
  }

  return Array.from(tags).sort();
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/**
 * Score the overlap between a candidate input and an example's input.
 * Score = count of top-level keys with identical values.
 */
function _overlapScore(
  candidate: Record<string, unknown>,
  exampleInput: Record<string, unknown>
): number {
  let score = 0;
  for (const [key, val] of Object.entries(candidate)) {
    if (
      key in exampleInput &&
      JSON.stringify(exampleInput[key]) === JSON.stringify(val)
    ) {
      score++;
    }
  }
  return score;
}

// ---------------------------------------------------------------------------
// Inline example registration (convenience for tests)
// ---------------------------------------------------------------------------

/**
 * Add examples directly to a registered artifact (for testing).
 * This is a convenience wrapper; in production use registerArtifact().
 */
export function _injectExamples(artifact: KnowledgeArtifact, examples: Example[]): KnowledgeArtifact {
  return { ...artifact, examples: [...artifact.examples, ...examples] };
}
