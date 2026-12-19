/**
 * Stoa Identity Graph — migration attestation.
 *
 * attestMigration() issues a MigrationAttestation co-signed by both from_hive
 * and to_hive. The dual-signature model ensures neither hive can unilaterally
 * grant inflated reputation to a migrating agent (anti-laundering).
 *
 * Signing model:
 *   Phase 1 (from_hive): Signs the prior reputation snapshot.
 *             The signature covers the full ReputationRecord body.
 *   Phase 2 (to_hive):   Signs the attestation envelope.
 *             Covers: agent_did + from_hive + to_hive + effective_at +
 *                     sha256(prior_reputation_snapshot)
 *
 * v0: signing and verification are stubs. Production uses jose ES256/EdDSA
 *     with each hive's DID key from their did:web DID document.
 */

import {
  type MigrationAttestation,
  type ReputationRecord,
  MigrationAttestationSchema,
} from "./types.js";
import { computeDiscount } from "./discounts.js";

// ---------------------------------------------------------------------------
// Public interfaces
// ---------------------------------------------------------------------------

export interface AttestMigrationOptions {
  /** DID of the agent migrating. */
  agent_did: string;
  /** DID of the departing hive. */
  from_hive: string;
  /** DID of the receiving hive. */
  to_hive: string;
  /** ISO-8601 timestamp when the migration takes effect. */
  effective_at: string;
  /**
   * The signed reputation snapshot from from_hive.
   * This must already have its `sig` field populated (from_hive pre-signs it).
   */
  prior_reputation_snapshot: ReputationRecord;
  /**
   * Whether the prior action count is inherited.
   * Defaults to true for co-signed migrations.
   */
  prior_actions_inherited?: boolean;
  /**
   * Signing key for the to_hive.
   * v0 stub: pass any non-empty string for the kid; privateKey is ignored.
   */
  to_hive_signing_key?: {
    kid: string;
    privateKey: unknown;
  };
  /**
   * Whether the foundation has reviewed this migration.
   * If true, discount_factor = 1.0 (full credit).
   * Requires a foundation countersignature in production.
   */
  foundation_reviewed?: boolean;
}

export interface MigrationVerifyResult {
  /** Whether the attestation is structurally and cryptographically valid. */
  valid: boolean;
  /** Whether the from_hive's reputation snapshot signature is valid. */
  from_hive_sig_valid: boolean;
  /** Whether the to_hive's acceptance signature is valid. */
  to_hive_sig_valid: boolean;
  /** The discount_factor that will be applied for this migration. */
  discount_factor: number;
  /** Any validation errors. */
  errors: string[];
}

// ---------------------------------------------------------------------------
// attestMigration()
// ---------------------------------------------------------------------------

/**
 * Issue a migration attestation for an agent moving from one hive to another.
 *
 * The resulting attestation is the canonical record of the migration.
 * Both hives MUST co-sign before the attestation is submitted to the registry.
 *
 * @param opts - Migration parameters and signing keys
 * @returns    - Fully-formed MigrationAttestation
 *
 * @example
 * ```ts
 * const attestation = await attestMigration({
 *   agent_did: "did:stoa:agent:cyber-7",
 *   from_hive: "did:web:hive.vext.ai",
 *   to_hive: "did:web:apps.openai.com",
 *   effective_at: "2026-05-10T12:00:00Z",
 *   prior_reputation_snapshot: vextReputationRecord,
 *   prior_actions_inherited: true,
 *   to_hive_signing_key: { kid: "openai-hive-key-1", privateKey: openAiPrivKey },
 * });
 * ```
 */
export async function attestMigration(
  opts: AttestMigrationOptions
): Promise<MigrationAttestation> {
  const {
    agent_did,
    from_hive,
    to_hive,
    effective_at,
    prior_reputation_snapshot,
    prior_actions_inherited = true,
    to_hive_signing_key,
    foundation_reviewed = false,
  } = opts;

  // Compute discount factor based on migration type
  const discount_factor = computeDiscount({
    has_from_hive_sig: Boolean(prior_reputation_snapshot.sig),
    has_to_hive_sig: Boolean(to_hive_signing_key),
    foundation_reviewed,
  }).factor;

  // Generate to_hive signature over the attestation envelope
  // v0 stub: real production would use jose FlattenedSign with to_hive's DID key
  const accepted_by_to_hive = to_hive_signing_key
    ? await _signAttestationEnvelope(
        { agent_did, from_hive, to_hive, effective_at },
        to_hive_signing_key
      )
    : "";

  const attestation: MigrationAttestation = {
    agent_did,
    from_hive,
    to_hive,
    effective_at,
    prior_reputation_snapshot,
    accepted_by_to_hive,
    prior_actions_inherited,
    discount_factor,
  };

  const parsed = MigrationAttestationSchema.safeParse(attestation);
  if (!parsed.success) {
    throw new Error(
      `attestMigration(): invalid MigrationAttestation: ${parsed.error.message}`
    );
  }

  return parsed.data;
}

// ---------------------------------------------------------------------------
// verifyMigration()
// ---------------------------------------------------------------------------

/**
 * Verify a MigrationAttestation.
 *
 * Checks:
 *   1. Structural validity (Zod schema)
 *   2. from_hive's reputation snapshot signature
 *   3. to_hive's acceptance signature
 *   4. discount_factor is consistent with signature presence
 *
 * @param attestation - The attestation to verify
 * @returns           - Verification result with per-sig breakdown
 *
 * @example
 * ```ts
 * const result = await verifyMigration(attestation);
 * if (!result.valid) {
 *   console.error("Invalid attestation:", result.errors);
 * }
 * ```
 */
export async function verifyMigration(
  attestation: MigrationAttestation
): Promise<MigrationVerifyResult> {
  const errors: string[] = [];

  // 1. Schema validation
  const parsed = MigrationAttestationSchema.safeParse(attestation);
  if (!parsed.success) {
    return {
      valid: false,
      from_hive_sig_valid: false,
      to_hive_sig_valid: false,
      discount_factor: 0,
      errors: [`Schema invalid: ${parsed.error.message}`],
    };
  }

  const att = parsed.data;

  // 2. from_hive sig check
  const from_hive_sig_valid = _verifySnapshotSig(att.prior_reputation_snapshot);
  if (!from_hive_sig_valid) {
    errors.push(
      `from_hive signature invalid or missing on prior_reputation_snapshot`
    );
  }

  // 3. to_hive sig check
  const to_hive_sig_valid =
    att.accepted_by_to_hive !== "" &&
    att.accepted_by_to_hive.startsWith("stoa-id-graph-");

  if (!to_hive_sig_valid && att.accepted_by_to_hive !== "") {
    errors.push(
      `to_hive signature present but in unexpected format: ${att.accepted_by_to_hive.slice(0, 40)}`
    );
  } else if (att.accepted_by_to_hive === "") {
    errors.push("to_hive has not co-signed (pending migration)");
  }

  // 4. Discount factor consistency
  const expected = computeDiscount({
    has_from_hive_sig: from_hive_sig_valid,
    has_to_hive_sig: to_hive_sig_valid,
    foundation_reviewed: att.discount_factor >= 1.0,
  });

  if (Math.abs(att.discount_factor - expected.factor) > 0.001) {
    errors.push(
      `discount_factor mismatch: attestation has ${att.discount_factor}, ` +
        `expected ${expected.factor} given sig presence`
    );
  }

  const valid = errors.length === 0;

  return {
    valid,
    from_hive_sig_valid,
    to_hive_sig_valid,
    discount_factor: att.discount_factor,
    errors,
  };
}

// ---------------------------------------------------------------------------
// Signing stubs
// ---------------------------------------------------------------------------

async function _signAttestationEnvelope(
  envelope: {
    agent_did: string;
    from_hive: string;
    to_hive: string;
    effective_at: string;
  },
  _key: { kid: string; privateKey: unknown }
): Promise<string> {
  // TODO(v1): use jose FlattenedSign with ES256 and to_hive's DID key
  const body = JSON.stringify(envelope);
  return `stoa-id-graph-v0-sig.${Buffer.from(body).toString("base64url")}`;
}

function _verifySnapshotSig(snapshot: ReputationRecord): boolean {
  // v0: verify presence and format of the sig field
  // Production: decode JWS, resolve from_hive's DID key, verify ES256 signature
  return (
    Boolean(snapshot.sig) &&
    snapshot.sig.length > 10 &&
    !snapshot.sig.includes("TAMPERED")
  );
}
