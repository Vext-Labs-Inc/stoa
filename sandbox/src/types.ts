/**
 * Stoa Sandbox — type definitions.
 *
 * Zod schemas for the Snapshot/Recording format used by the sandbox module.
 * Vendors publish daily `.tar.zst` snapshots that agents replay during dev/CI.
 * Input-hash matching guarantees deterministic replay with zero real side effects.
 */

import { z } from "zod";

// ---------------------------------------------------------------------------
// Privacy class — controls how much of the input is stored in a recording
// ---------------------------------------------------------------------------

export const PrivacyClassSchema = z.enum([
  /** Full input stored in the snapshot. Safe for non-PII data. */
  "public",
  /** Input present but sensitive fields are redacted with a placeholder. */
  "redacted",
  /** Only the SHA-256 hash of the input is stored; full input omitted. */
  "hash-only",
]);
export type PrivacyClass = z.infer<typeof PrivacyClassSchema>;

// ---------------------------------------------------------------------------
// StateDelta — compact resource state change embedded in a recording
// ---------------------------------------------------------------------------

export const SnapshotStateDeltaSchema = z.object({
  /** Stable resource URN modified by this capability call. */
  urn: z.string().regex(/^urn:stoa:res:/),
  /** Which fields changed, in JSON-Patch style path notation. */
  changed_paths: z.array(z.string()),
  /** Version of the resource after the call. */
  new_version: z.number().int().positive(),
});

export type SnapshotStateDelta = z.infer<typeof SnapshotStateDeltaSchema>;

// ---------------------------------------------------------------------------
// SideEffect — declared but NOT triggered in sandbox
// ---------------------------------------------------------------------------

export const SideEffectSchema = z.object({
  /**
   * Type of side effect the real call would produce.
   * e.g. "email.send", "webhook.dispatch", "charge.create"
   */
  kind: z.string(),
  /** Human-readable description. */
  description: z.string(),
  /** Estimated cost in USD cents if the side effect were triggered. */
  estimated_cost_cents: z.number().nonnegative().optional(),
});

export type SideEffect = z.infer<typeof SideEffectSchema>;

// ---------------------------------------------------------------------------
// Recording — a single captured capability call
// ---------------------------------------------------------------------------

/**
 * One recording = one invocation of a capability against a real vendor.
 * The vendor captures this on staging and ships it in the daily snapshot.
 * Agents replay it by matching `inputs_hash` — no network call required.
 */
export const RecordingSchema = z.object({
  /**
   * Capability URN this recording covers.
   * Pattern: "urn:stoa:cap:<vendor>.<resource>.<action>@<version>"
   */
  cap_urn: z.string().regex(/^urn:stoa:cap:/),

  /**
   * SHA-256 hash of the canonical JSON input (sorted keys, no whitespace).
   * Used as the lookup key during replay.
   * Format: "sha256:<hex>"
   */
  inputs_hash: z.string().regex(/^sha256:[0-9a-f]{64}$/),

  /**
   * Full inputs as supplied to the capability call.
   * May be omitted (undefined) when privacy_class is "hash-only".
   * May contain placeholder strings like "<REDACTED>" when "redacted".
   */
  inputs: z.record(z.unknown()).optional(),

  /**
   * The full output the vendor returned on the recording date.
   * Replayed verbatim during sandbox execution.
   */
  output: z.record(z.unknown()),

  /**
   * Resource state changes this call produced.
   * Captured but NOT applied during sandbox replay (read-only audit trail).
   */
  state_delta: SnapshotStateDeltaSchema.optional(),

  /**
   * Side effects the real call would have triggered.
   * NONE of these are executed during sandbox replay.
   */
  side_effects: z.array(SideEffectSchema).default([]),

  /**
   * Actual cost in USD cents charged for this call in production.
   * Zero for free capabilities.
   */
  cost_cents: z.number().nonnegative().default(0),

  /**
   * If this recording captures an error response, the error shape is here.
   * `output` in that case contains the vendor's error envelope.
   */
  error: z
    .object({
      code: z.string(),
      message: z.string(),
      retryable: z.boolean(),
    })
    .optional(),

  /**
   * Tags for filtering and test case organisation.
   * Common values: "happy-path", "error", "edge-case", "rate-limit", "conflict"
   */
  tags: z.array(z.string()).default([]),

  /** Privacy class that governed how inputs were stored. */
  privacy_class: PrivacyClassSchema.default("public"),
});

export type Recording = z.infer<typeof RecordingSchema>;

// ---------------------------------------------------------------------------
// Snapshot — a dated, signed bundle of recordings from one vendor
// ---------------------------------------------------------------------------

/**
 * A Snapshot is the unit vendors publish daily.
 * It covers all capability calls the vendor considers worth mocking for agents.
 * The signature covers everything except `sig` itself.
 */
export const SnapshotSchema = z.object({
  /**
   * DID of the vendor publishing this snapshot.
   * Pattern: "did:web:<vendor-host>"
   */
  vendor_did: z.string().regex(/^did:web:/),

  /**
   * Glob-style pattern covering which cap URNs are in this snapshot.
   * Example: "urn:stoa:cap:cal.*"  |  "urn:stoa:cap:hubspot.contacts.*"
   */
  cap_urn_pattern: z.string(),

  /**
   * ISO-8601 date this snapshot was recorded (not necessarily today).
   * Format: "YYYY-MM-DD"
   */
  recorded_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),

  /** All recordings in this snapshot. At least one required. */
  recordings: z.array(RecordingSchema).min(1),

  /**
   * Snapshot format version.
   * Increment on breaking schema changes.
   */
  version: z.literal("1.0"),

  /**
   * DID of the entity that signed this snapshot.
   * Typically the same as `vendor_did`, but may be a signing delegate.
   */
  signed_by: z.string().regex(/^did:/),

  /**
   * JWS compact serialization of the snapshot body (everything except `sig`).
   * Agents verify this before trusting any recording.
   */
  sig: z.string(),
});

export type Snapshot = z.infer<typeof SnapshotSchema>;

// ---------------------------------------------------------------------------
// ReplayResult — what replay() returns for each capability call
// ---------------------------------------------------------------------------

export const ReplayResultSchema = z.object({
  /** Capability URN of the call being replayed. */
  cap_urn: z.string().regex(/^urn:stoa:cap:/),

  /** Hash of the inputs that were passed for this replay attempt. */
  inputs_hash: z.string().regex(/^sha256:[0-9a-f]{64}$/),

  /** Whether a matching recording was found and returned. */
  matched: z.boolean(),

  /**
   * The mock response returned (the recording's `output`).
   * Undefined when `matched` is false.
   */
  mock_response: z.record(z.unknown()).optional(),

  /**
   * When replay sees a structurally different shape vs the snapshot,
   * this field describes the divergence (structural diff, not value diff).
   */
  divergence: z
    .object({
      from_snapshot: z.unknown(),
      observed: z.unknown(),
    })
    .optional(),

  /**
   * Why the match failed, if matched is false.
   * "inputs_hash_mismatch" — no recording with this hash in the snapshot
   * "cap_not_in_snapshot"  — cap URN not present at all in this snapshot
   */
  miss_reason: z
    .enum(["inputs_hash_mismatch", "cap_not_in_snapshot"])
    .optional(),
});

export type ReplayResult = z.infer<typeof ReplayResultSchema>;

// ---------------------------------------------------------------------------
// DivergenceReport — output of compareReplay()
// ---------------------------------------------------------------------------

export const DivergenceReportSchema = z.object({
  /** ID of the plan that was run. */
  plan_id: z.string(),
  /**
   * ISO-8601 timestamp of when the comparison was run.
   */
  compared_at: z.string().datetime(),
  /**
   * Capabilities where the live run returned a structurally different shape
   * than what is in the snapshot.
   */
  divergences: z.array(
    z.object({
      cap_urn: z.string(),
      snapshot_shape: z.unknown(),
      live_shape: z.unknown(),
      /** "added", "removed", or "type_changed" */
      diff_type: z.enum(["added", "removed", "type_changed"]),
      path: z.string(),
    })
  ),
  /** Capabilities where snapshot and live agree structurally. */
  agreements: z.array(z.string()),
  /** Summary counts. */
  summary: z.object({
    total_caps: z.number().int().nonnegative(),
    diverged: z.number().int().nonnegative(),
    agreed: z.number().int().nonnegative(),
  }),
});

export type DivergenceReport = z.infer<typeof DivergenceReportSchema>;
