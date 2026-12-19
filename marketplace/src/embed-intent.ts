/**
 * Stoa Marketplace — Intent embedding.
 *
 * embedIntent() turns a structured Intent into a 768-dimensional float vector
 * for cosine similarity matching against capability embeddings.
 *
 * In v0 this is a deterministic hash-expansion approach (no neural net required):
 *   1. Concatenate verb + domain + sorted input_required keys into a canonical string.
 *   2. Hash the string with SHA-256 to get 32 bytes.
 *   3. Expand to 768 floats by repeating hash rounds with a counter suffix.
 *   4. L2-normalize the result.
 *
 * This matches the embedding approach used in @stoa/graph for capability
 * descriptions, so cosine similarity is well-defined in v0. In v0.3 both
 * intent and capability embeddings will be replaced with a real 768-d model
 * (BGE-M3 or equivalent) served on the hive.
 *
 * Spec reference: STOA.md §11.3
 */

import type { Intent } from "./types.js";

const EMBEDDING_DIM = 768;

// ---------------------------------------------------------------------------
// Canonical intent string
// ---------------------------------------------------------------------------

/**
 * Produce a deterministic string representation of an intent for hashing.
 * Sorting inputs_required keys ensures field order doesn't affect the embedding.
 */
function canonicalIntentString(intent: Intent): string {
  const parts: string[] = [
    `verb:${intent.verb.toLowerCase().trim()}`,
    `domain:${intent.domain.toLowerCase().trim()}`,
  ];

  if (intent.inputs_required) {
    const sortedKeys = Object.keys(intent.inputs_required).sort();
    for (const key of sortedKeys) {
      parts.push(`input:${key.toLowerCase()}`);
    }
  }

  if (intent.constraints?.privacy_zones) {
    const zones = [...intent.constraints.privacy_zones].sort();
    parts.push(`zones:${zones.join(",")}`);
  }

  return parts.join("|");
}

// ---------------------------------------------------------------------------
// SHA-256 hash utility
// ---------------------------------------------------------------------------

async function sha256bytes(input: string): Promise<Uint8Array> {
  const bytes = new TextEncoder().encode(input);
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return new Uint8Array(hash);
}

// ---------------------------------------------------------------------------
// embedIntent
// ---------------------------------------------------------------------------

/**
 * Embed a structured intent into a 768-dimensional float32 vector.
 *
 * The embedding is deterministic: the same intent always produces the same vector.
 *
 * @example
 * ```ts
 * const vec = await embedIntent({ verb: "schedule", domain: "calendar" });
 * console.log(vec.length); // 768
 * ```
 */
export async function embedIntent(intent: Intent): Promise<number[]> {
  const canonical = canonicalIntentString(intent);

  // We need ceil(768 / 32) = 24 hash rounds to fill 768 floats
  const roundsNeeded = Math.ceil(EMBEDDING_DIM / 32);
  const rawFloats: number[] = [];

  for (let round = 0; round < roundsNeeded; round++) {
    const hashBytes = await sha256bytes(`${canonical}:r${round}`);
    for (const byte of hashBytes) {
      // Map [0, 255] → [-1, 1]
      rawFloats.push((byte / 127.5) - 1.0);
    }
  }

  // Slice to exactly EMBEDDING_DIM
  const floats = rawFloats.slice(0, EMBEDDING_DIM);

  // L2-normalize
  const norm = Math.sqrt(floats.reduce((sum, v) => sum + v * v, 0));
  if (norm === 0) {
    return new Array<number>(EMBEDDING_DIM).fill(0);
  }
  return floats.map((v) => v / norm);
}

// ---------------------------------------------------------------------------
// cosine similarity
// ---------------------------------------------------------------------------

/**
 * Compute cosine similarity between two L2-normalized vectors.
 * Both must have length 768. Returns a value in [-1, 1]; higher = more similar.
 *
 * If either vector is all-zero (no embedding available), returns 0.
 */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) {
    throw new Error(
      `cosineSimilarity: vectors must have equal length (got ${a.length} and ${b.length})`
    );
  }
  let dot = 0;
  for (let i = 0; i < a.length; i++) {
    dot += (a[i] ?? 0) * (b[i] ?? 0);
  }
  // Both are L2-normalized, so |a||b| = 1 and cosine = dot
  return Math.max(-1, Math.min(1, dot));
}
