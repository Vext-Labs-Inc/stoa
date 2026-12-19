/**
 * Stoa Sandbox — replay.
 *
 * Runs a plan against a Snapshot instead of a real runtime.
 * For each step, hashes the inputs, looks up the matching Recording,
 * and returns the recorded output — no network calls, no side effects.
 *
 * If no match is found, the result is flagged with a miss_reason.
 * Plans can be promoted to production by flipping a single flag on the executor.
 */

import { createHash } from "node:crypto";
import {
  type Snapshot,
  type ReplayResult,
  ReplayResultSchema,
} from "./types.js";
import type { PlanLike } from "./record.js";

// ---------------------------------------------------------------------------
// hashInputs — exported so tests can produce known hashes
// ---------------------------------------------------------------------------

/**
 * Canonical SHA-256 hash of a JSON-serialisable input object.
 * Keys are sorted before hashing so key order does not affect the hash.
 *
 * Format: "sha256:<64 hex chars>"
 */
export function hashInputs(inputs: Record<string, unknown>): string {
  const sorted = Object.keys(inputs)
    .sort()
    .reduce<Record<string, unknown>>((acc, k) => {
      acc[k] = inputs[k];
      return acc;
    }, {});
  const canonical = JSON.stringify(sorted);
  const hash = createHash("sha256").update(canonical, "utf8").digest("hex");
  return `sha256:${hash}`;
}

// ---------------------------------------------------------------------------
// ReplayOptions
// ---------------------------------------------------------------------------

export interface ReplayOptions {
  /**
   * If true, throw when a step has no matching recording.
   * If false (default), return a ReplayResult with matched=false.
   */
  strict?: boolean;
  /**
   * If provided, only replay steps whose cap_urn matches this prefix.
   * Other steps are skipped.
   */
  cap_filter?: string;
}

// ---------------------------------------------------------------------------
// replay()
// ---------------------------------------------------------------------------

/**
 * Replay a plan against a Snapshot.
 *
 * For each plan step:
 *   1. Hash the step inputs canonically.
 *   2. Look up recordings by (cap_urn, inputs_hash).
 *   3. Return the recorded output as the mock response.
 *   4. No real network calls are made. No side effects fire.
 *
 * @param plan      - The plan to replay (same shape used for record())
 * @param snapshot  - The vendor snapshot to replay against
 * @param opts      - Replay behaviour options
 * @returns         - One ReplayResult per plan step
 *
 * @example
 * ```ts
 * const results = await replay(myPlan, calcomSnapshot);
 * const misses = results.filter(r => !r.matched);
 * if (misses.length > 0) {
 *   console.warn("Snapshot coverage gap:", misses.map(m => m.cap_urn));
 * }
 * ```
 */
export async function replay(
  plan: PlanLike,
  snapshot: Snapshot,
  opts: ReplayOptions = {}
): Promise<ReplayResult[]> {
  const results: ReplayResult[] = [];

  // Build lookup index: cap_urn -> Map<inputs_hash, recording>
  const index = buildIndex(snapshot);

  for (const step of plan.steps) {
    const capUrn = step.cap;

    // Apply cap filter if specified
    if (opts.cap_filter && !capUrn.startsWith(opts.cap_filter)) {
      continue;
    }

    const inputs_hash = hashInputs(step.inputs);
    const capMap = index.get(capUrn);

    let result: ReplayResult;

    if (!capMap) {
      // Cap URN not present in snapshot at all
      if (opts.strict) {
        throw new Error(
          `replay(): cap not in snapshot: ${capUrn}. ` +
            `Ensure the snapshot covers cap_urn_pattern that includes this cap.`
        );
      }
      result = {
        cap_urn: capUrn,
        inputs_hash,
        matched: false,
        miss_reason: "cap_not_in_snapshot",
      };
    } else {
      const recording = capMap.get(inputs_hash);

      if (!recording) {
        // Cap exists but no recording with this exact input hash
        if (opts.strict) {
          throw new Error(
            `replay(): inputs_hash mismatch for ${capUrn}. ` +
              `Hash: ${inputs_hash}. ` +
              `Available hashes: ${Array.from(capMap.keys()).join(", ")}`
          );
        }
        result = {
          cap_urn: capUrn,
          inputs_hash,
          matched: false,
          miss_reason: "inputs_hash_mismatch",
        };
      } else {
        // Match found — return recorded output
        result = {
          cap_urn: capUrn,
          inputs_hash,
          matched: true,
          mock_response: recording.output,
        };
      }
    }

    const parsed = ReplayResultSchema.safeParse(result);
    if (!parsed.success) {
      throw new Error(
        `replay() produced invalid ReplayResult: ${parsed.error.message}`
      );
    }
    results.push(parsed.data);
  }

  return results;
}

// ---------------------------------------------------------------------------
// Internal: build lookup index from snapshot
// ---------------------------------------------------------------------------

type CapIndex = Map<
  string, // cap_urn
  Map<string, import("./types.js").Recording> // inputs_hash -> Recording
>;

function buildIndex(snapshot: Snapshot): CapIndex {
  const index: CapIndex = new Map();

  for (const recording of snapshot.recordings) {
    let capMap = index.get(recording.cap_urn);
    if (!capMap) {
      capMap = new Map();
      index.set(recording.cap_urn, capMap);
    }
    capMap.set(recording.inputs_hash, recording);
  }

  return index;
}
