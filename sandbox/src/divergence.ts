/**
 * Stoa Sandbox — divergence detection.
 *
 * compareReplay() runs the same plan twice — once against a Snapshot
 * (deterministic, zero side-effects) and once against the live vendor —
 * then reports which capability response shapes diverged between the two runs.
 *
 * This is the primary mechanism for detecting vendor-side breaking changes.
 * Run it in CI after every vendor snapshot update to catch silent regressions
 * before they hit production agent plans.
 */

import {
  type Snapshot,
  type DivergenceReport,
  DivergenceReportSchema,
} from "./types.js";
import { replay } from "./replay.js";
import type { PlanLike } from "./record.js";

// ---------------------------------------------------------------------------
// Live run result type (lightweight, doesn't require full SDK)
// ---------------------------------------------------------------------------

export interface LiveStepResult {
  cap_urn: string;
  output: Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// compareReplay()
// ---------------------------------------------------------------------------

/**
 * Compare a snapshot replay against a live run to find structural divergences.
 *
 * @param snapshot    - The vendor snapshot (baseline)
 * @param plan        - The plan that was executed in both runs
 * @param live_results - Actual outputs from the live vendor run (one per step)
 * @returns           - A DivergenceReport describing any shape differences
 *
 * @example
 * ```ts
 * // Run plan against live vendor (in a safe test environment)
 * const live = await executeLive(myPlan);
 *
 * // Compare to yesterday's snapshot
 * const report = compareReplay(snapshot, myPlan, live);
 * if (report.divergences.length > 0) {
 *   console.error("Vendor breaking changes detected!", report.divergences);
 * }
 * ```
 */
export async function compareReplay(
  snapshot: Snapshot,
  plan: PlanLike,
  live_results: LiveStepResult[]
): Promise<DivergenceReport> {
  const snapshot_results = await replay(plan, snapshot);

  const divergences: DivergenceReport["divergences"] = [];
  const agreements: string[] = [];

  for (const snap_result of snapshot_results) {
    if (!snap_result.matched || !snap_result.mock_response) continue;

    const live = live_results.find((l) => l.cap_urn === snap_result.cap_urn);
    if (!live) continue;

    const diffs = diffShapes(snap_result.mock_response, live.output, "");
    if (diffs.length > 0) {
      divergences.push(
        ...diffs.map((d) => ({
          cap_urn: snap_result.cap_urn,
          snapshot_shape: d.from_snapshot,
          live_shape: d.from_live,
          diff_type: d.diff_type,
          path: d.path,
        }))
      );
    } else {
      agreements.push(snap_result.cap_urn);
    }
  }

  const report: DivergenceReport = {
    plan_id: plan.plan_id,
    compared_at: new Date().toISOString(),
    divergences,
    agreements,
    summary: {
      total_caps: snapshot_results.filter((r) => r.matched).length,
      diverged: new Set(divergences.map((d) => d.cap_urn)).size,
      agreed: agreements.length,
    },
  };

  const parsed = DivergenceReportSchema.safeParse(report);
  if (!parsed.success) {
    throw new Error(
      `compareReplay() produced invalid DivergenceReport: ${parsed.error.message}`
    );
  }

  return parsed.data;
}

// ---------------------------------------------------------------------------
// Shape diffing — structural (key presence + type), not value comparison
// ---------------------------------------------------------------------------

interface ShapeDiff {
  path: string;
  diff_type: "added" | "removed" | "type_changed";
  from_snapshot: unknown;
  from_live: unknown;
}

function diffShapes(
  snapshot_val: unknown,
  live_val: unknown,
  path: string,
  results: ShapeDiff[] = []
): ShapeDiff[] {
  // Both are objects — recurse
  if (
    isPlainObject(snapshot_val) &&
    isPlainObject(live_val)
  ) {
    const snap_obj = snapshot_val as Record<string, unknown>;
    const live_obj = live_val as Record<string, unknown>;
    const all_keys = new Set([
      ...Object.keys(snap_obj),
      ...Object.keys(live_obj),
    ]);

    for (const key of all_keys) {
      const child_path = path ? `${path}.${key}` : key;
      const in_snap = Object.prototype.hasOwnProperty.call(snap_obj, key);
      const in_live = Object.prototype.hasOwnProperty.call(live_obj, key);

      if (in_snap && !in_live) {
        results.push({
          path: child_path,
          diff_type: "removed",
          from_snapshot: typeOf(snap_obj[key]),
          from_live: undefined,
        });
      } else if (!in_snap && in_live) {
        results.push({
          path: child_path,
          diff_type: "added",
          from_snapshot: undefined,
          from_live: typeOf(live_obj[key]),
        });
      } else {
        // Both present — recurse for nested objects, or check type
        diffShapes(snap_obj[key], live_obj[key], child_path, results);
      }
    }
    return results;
  }

  // Type mismatch at this node
  if (typeOf(snapshot_val) !== typeOf(live_val)) {
    results.push({
      path: path || "/",
      diff_type: "type_changed",
      from_snapshot: typeOf(snapshot_val),
      from_live: typeOf(live_val),
    });
  }

  // Same type — no structural divergence
  return results;
}

function isPlainObject(val: unknown): val is object {
  return typeof val === "object" && val !== null && !Array.isArray(val);
}

/** Return the structural type name of a value. */
function typeOf(val: unknown): string {
  if (val === null) return "null";
  if (Array.isArray(val)) return "array";
  return typeof val;
}
