/**
 * Stoa Sandbox — record.
 *
 * Runs a plan through a real Stoa runtime, intercepts every capability
 * request/response, and packages the result as a signed Snapshot.
 *
 * Vendors run this against their staging environment to produce daily snapshots.
 * The snapshot is then distributed at:
 *   https://sandbox.<vendor-host>/<YYYY-MM-DD>/full.tar.zst
 *
 * v0: recording stub — wraps a pluggable client interface. Production
 *     implementation would hook into the Stoa SDK's execution pipeline.
 */

import { createHash } from "node:crypto";
import { type Snapshot, type Recording, SnapshotSchema } from "./types.js";

// ---------------------------------------------------------------------------
// Public interfaces
// ---------------------------------------------------------------------------

/** Minimal plan shape the recorder understands. */
export interface PlanLike {
  plan_id: string;
  steps: Array<{
    id: number;
    cap: string;
    inputs: Record<string, unknown>;
  }>;
}

/** Pluggable client that executes a single capability call against a real vendor. */
export interface RecordClient {
  /**
   * Execute one capability call.
   * Returns the raw output from the vendor.
   * Throws on vendor error (the error will be captured as an error recording).
   */
  execute(
    cap_urn: string,
    inputs: Record<string, unknown>
  ): Promise<{
    output: Record<string, unknown>;
    cost_cents?: number;
    state_delta?: {
      urn: string;
      changed_paths: string[];
      new_version: number;
    };
    side_effects?: Array<{
      kind: string;
      description: string;
      estimated_cost_cents?: number;
    }>;
  }>;
}

export interface RecordOptions {
  /** DID of the vendor issuing the snapshot. */
  vendor_did: string;
  /**
   * Glob-style pattern covering which cap URNs are in this snapshot.
   * Example: "urn:stoa:cap:cal.*"
   */
  cap_urn_pattern: string;
  /**
   * ISO-8601 date this recording represents. Defaults to today (UTC).
   */
  recorded_at?: string;
  /**
   * Tags to apply to all recordings (individual recordings may add more).
   */
  default_tags?: string[];
  /**
   * JWS signing key for the snapshot. In production: vendor's private key.
   * In development/CI: a generated ephemeral key is acceptable.
   * v0 stub: pass undefined to use an unsigned placeholder signature.
   */
  signing_key?: {
    kid: string;
    privateKey: unknown; // CryptoKey or KeyLike from jose
  };
  /**
   * DID of the signer. Defaults to `vendor_did`.
   */
  signed_by?: string;
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/** Canonical SHA-256 hash of a JSON-serialisable input object. */
function hashInputsInternal(inputs: Record<string, unknown>): string {
  const canonical = JSON.stringify(
    Object.keys(inputs)
      .sort()
      .reduce<Record<string, unknown>>((acc, k) => {
        acc[k] = inputs[k];
        return acc;
      }, {})
  );
  const hash = createHash("sha256").update(canonical, "utf8").digest("hex");
  return `sha256:${hash}`;
}

function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

// ---------------------------------------------------------------------------
// record()
// ---------------------------------------------------------------------------

/**
 * Execute every step in `plan` against the real vendor via `client`,
 * capture all request/response pairs, and return a signed Snapshot.
 *
 * Vendors run this against staging. The resulting snapshot lets agents
 * develop and test workflows with zero real side effects.
 *
 * @param client   - Pluggable execution client (wraps the real Stoa SDK or vendor adapter)
 * @param plan     - The plan to record
 * @param options  - Snapshot metadata and signing config
 * @returns        - A fully-formed, signed Snapshot
 *
 * @example
 * ```ts
 * const snapshot = await record(calcomClient, demoPlan, {
 *   vendor_did: "did:web:cal.com",
 *   cap_urn_pattern: "urn:stoa:cap:cal.*",
 *   recorded_at: "2026-05-10",
 * });
 * ```
 */
export async function record(
  client: RecordClient,
  plan: PlanLike,
  options: RecordOptions
): Promise<Snapshot> {
  const recordings: Recording[] = [];
  const defaultTags = options.default_tags ?? [];

  for (const step of plan.steps) {
    const capUrn = step.cap;
    const inputs = step.inputs;
    const inputs_hash = hashInputsInternal(inputs);

    let recording: Recording;

    try {
      const result = await client.execute(capUrn, inputs);

      recording = {
        cap_urn: capUrn,
        inputs_hash,
        inputs,
        output: result.output,
        cost_cents: result.cost_cents ?? 0,
        side_effects: result.side_effects ?? [],
        tags: [...defaultTags, "happy-path"],
        privacy_class: "public",
        ...(result.state_delta
          ? {
              state_delta: {
                urn: result.state_delta.urn,
                changed_paths: result.state_delta.changed_paths,
                new_version: result.state_delta.new_version,
              },
            }
          : {}),
      };
    } catch (err) {
      const errorMessage =
        err instanceof Error ? err.message : String(err);

      // Capture error case as a recording — useful for testing error handling
      recording = {
        cap_urn: capUrn,
        inputs_hash,
        inputs,
        output: { error: errorMessage },
        cost_cents: 0,
        side_effects: [],
        tags: [...defaultTags, "error"],
        privacy_class: "public",
        error: {
          code: "VENDOR_ERROR",
          message: errorMessage,
          retryable: false,
        },
      };
    }

    recordings.push(recording);
  }

  // Build unsigned snapshot body (sig is a placeholder until signing is wired)
  const snapshotBody = {
    vendor_did: options.vendor_did,
    cap_urn_pattern: options.cap_urn_pattern,
    recorded_at: options.recorded_at ?? todayUtc(),
    recordings,
    version: "1.0" as const,
    signed_by: options.signed_by ?? options.vendor_did,
  };

  // v0: stub signature — production would use jose SignJWT / flattened JWS
  // over the canonical JSON of snapshotBody. Vendors MUST sign with their
  // DID key so agents can verify before trusting.
  const sig =
    options.signing_key != null
      ? await _signSnapshotBody(snapshotBody, options.signing_key)
      : `stoa-sandbox-unsigned.${Buffer.from(
          JSON.stringify({ plan_id: plan.plan_id, recorded_at: snapshotBody.recorded_at })
        ).toString("base64url")}`;

  const snapshot: Snapshot = { ...snapshotBody, sig };

  // Validate against schema before returning
  const parsed = SnapshotSchema.safeParse(snapshot);
  if (!parsed.success) {
    throw new Error(
      `record() produced an invalid Snapshot: ${parsed.error.message}`
    );
  }

  return parsed.data;
}

// ---------------------------------------------------------------------------
// Signing stub
// ---------------------------------------------------------------------------

/**
 * Sign the snapshot body with the vendor's private key.
 * v0 stub: returns a base64url-encoded JSON of the body (NOT cryptographically
 * secure). Production: use jose's FlattenedSign with the vendor's DID key.
 */
async function _signSnapshotBody(
  body: Record<string, unknown>,
  _signingKey: { kid: string; privateKey: unknown }
): Promise<string> {
  // TODO(v1): implement real JWS signing via jose FlattenedSign
  // const { FlattenedSign } = await import("jose");
  // const jws = await new FlattenedSign(new TextEncoder().encode(JSON.stringify(body)))
  //   .setProtectedHeader({ alg: "ES256", kid: signingKey.kid })
  //   .sign(signingKey.privateKey as KeyLike);
  // return JSON.stringify(jws);

  const canonical = JSON.stringify(body);
  return `stoa-sandbox-v0-sig.${Buffer.from(canonical).toString("base64url")}`;
}
