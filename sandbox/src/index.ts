/**
 * @stoa/sandbox — public API surface
 *
 * Replayable vendor API snapshots for agent workflow testing.
 * Vendors publish daily snapshots; agents replay plans against them
 * with zero real side effects and full determinism.
 *
 * @example
 * ```ts
 * import { replay, verify, MockVendor } from "@stoa/sandbox";
 * import calcomSnapshot from "./examples/calcom-2026-05-10.snapshot.json" assert { type: "json" };
 *
 * // Verify the snapshot signature before trusting it
 * await verify(calcomSnapshot);
 *
 * // Replay a plan against the snapshot — no real network calls
 * const results = await replay(myPlan, calcomSnapshot);
 * for (const r of results) {
 *   console.log(r.cap_urn, r.matched ? "HIT" : `MISS: ${r.miss_reason}`);
 * }
 *
 * // In tests: patch fetch so the SDK talks to mock responses
 * const vendor = new MockVendor(calcomSnapshot);
 * vendor.install();           // patches globalThis.fetch
 * await runMyAgentPlan();
 * vendor.restore();           // un-patches
 * ```
 */

// Types and Zod schemas
export type {
  Snapshot,
  Recording,
  ReplayResult,
  DivergenceReport,
  SideEffect,
  SnapshotStateDelta,
  PrivacyClass,
} from "./types.js";

export {
  SnapshotSchema,
  RecordingSchema,
  ReplayResultSchema,
  DivergenceReportSchema,
  SideEffectSchema,
  SnapshotStateDeltaSchema,
  PrivacyClassSchema,
} from "./types.js";

// Core operations
export { record } from "./record.js";
export type { RecordOptions, RecordClient, PlanLike } from "./record.js";

export { replay } from "./replay.js";
export type { ReplayOptions } from "./replay.js";

export { MockVendor } from "./mock-vendor.js";

export { compareReplay } from "./divergence.js";

// Format utilities
export { packSnapshot, unpackSnapshot } from "./format.js";
export type { PackOptions } from "./format.js";

// Hashing utility re-exported for use in tests
export { hashInputs } from "./replay.js";

// ---------------------------------------------------------------------------
// Package metadata
// ---------------------------------------------------------------------------

export const STOA_SANDBOX_VERSION = "0.1.0";
export const SNAPSHOT_FORMAT_VERSION = "1.0" as const;
