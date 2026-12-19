/**
 * Stoa Identity Graph — type definitions.
 *
 * Zod schemas for portable agent identity, cross-hive reputation records,
 * and migration attestations.
 *
 * The core invariant: reputation belongs to the agent, not the hive.
 * When `agent:cyber-7` migrates from Vext Hive to OpenAI Apps,
 * the identity and its reputation travel with it — discounted for safety,
 * never erased.
 */

import { z } from "zod";

// ---------------------------------------------------------------------------
// HiveRef — a timestamped reference to a hive
// ---------------------------------------------------------------------------

export const HiveRefSchema = z.object({
  /** DID of the hive. Pattern: "did:web:<host>" */
  hive_did: z.string().regex(/^did:web:/),
  /** ISO-8601 timestamp when the agent joined this hive. */
  joined_at: z.string().datetime(),
  /** ISO-8601 timestamp when the agent left this hive. Absent if current. */
  left_at: z.string().datetime().optional(),
});

export type HiveRef = z.infer<typeof HiveRefSchema>;

// ---------------------------------------------------------------------------
// AgentIdentity — the canonical portable identity record
// ---------------------------------------------------------------------------

/**
 * The portable identity for an agent.
 * Anchored at the foundation registry; updated by the current hive on migration.
 *
 * DID pattern: "did:stoa:agent:<name>-<instance_id>"
 * Example:     "did:stoa:agent:cyber-7"
 */
export const AgentIdentitySchema = z.object({
  /**
   * Globally unique DID for this agent.
   * Pattern: "did:stoa:agent:<name>" or "did:stoa:agent:<name>-<id>"
   */
  did: z.string().regex(/^did:stoa:agent:/),

  /**
   * DID of the hive currently issuing tokens for this agent.
   * The current hive is the authority for live capabilities.
   */
  current_hive: z.string().regex(/^did:web:/),

  /**
   * Ordered history of hives this agent has been associated with.
   * First entry is the originating hive; last entry is the current hive.
   * Includes left_at timestamps for all except the current hive.
   */
  previous_hives: z.array(HiveRefSchema),

  /** ISO-8601 timestamp of initial registration. */
  created_at: z.string().datetime(),

  /**
   * Identity record version. Increments on each migration or metadata update.
   */
  version: z.number().int().positive(),

  /**
   * Free-form metadata about the agent.
   * Common fields: name, role, model_class, specialization, owner_org
   */
  metadata: z.record(z.unknown()).default({}),
});

export type AgentIdentity = z.infer<typeof AgentIdentitySchema>;

// ---------------------------------------------------------------------------
// ReputationRecord — per-hive, per-cap-class reputation snapshot
// ---------------------------------------------------------------------------

/**
 * A reputation record as aggregated and signed by a single hive.
 * Hives publish these periodically (e.g. daily) to the foundation registry.
 *
 * cap_class examples:
 *   "cyber.*"     — all cybersecurity capabilities
 *   "finance.*"   — all finance capabilities
 *   "cal.*"       — all Cal.com capabilities
 *   "*"           — global (all caps)
 */
export const ReputationRecordSchema = z.object({
  /** DID of the agent this record covers. */
  agent_did: z.string().regex(/^did:stoa:agent:/),

  /**
   * Capability class pattern this record covers.
   * Glob-style: "cyber.*", "finance.*", "cal.*", or "*" for global.
   */
  cap_class: z.string(),

  /** Total number of capability actions recorded in this period. */
  actions_count: z.number().int().nonnegative(),

  /** Actions disputed by vendors. */
  disputed: z.number().int().nonnegative(),

  /** Actions refunded (charged but vendor reversed). */
  refunded: z.number().int().nonnegative(),

  /** Rolling 24-hour success rate, 0–1. */
  success_rate_24h: z.number().min(0).max(1),

  /** Rolling 30-day success rate, 0–1. */
  success_rate_30d: z.number().min(0).max(1),

  /** Lifetime success rate, 0–1. */
  success_rate_lifetime: z.number().min(0).max(1),

  /**
   * Reputation tier as assigned by the recording hive.
   * "tier-1" through "tier-5", "bootstrap" for new agents.
   */
  tier: z.enum(["tier-1", "tier-2", "tier-3", "tier-4", "tier-5", "bootstrap"]),

  /** DID of the hive that aggregated and signed this record. */
  recorded_by_hive: z.string().regex(/^did:web:/),

  /** ISO-8601 timestamp of this record snapshot. */
  as_of: z.string().datetime(),

  /**
   * JWS compact signature over the record body (excluding `sig`).
   * Signed by `recorded_by_hive` using their DID key.
   */
  sig: z.string(),
});

export type ReputationRecord = z.infer<typeof ReputationRecordSchema>;

// ---------------------------------------------------------------------------
// MigrationAttestation — cross-hive migration with co-attestation
// ---------------------------------------------------------------------------

/**
 * A migration attestation records the transfer of an agent's identity
 * from one hive to another.
 *
 * Both hives co-sign:
 *   - `from_hive` signs the prior reputation snapshot (provenance)
 *   - `to_hive` signs the acceptance (acknowledgment of responsibility)
 *
 * This dual-signature model prevents one hive from unilaterally granting
 * inflated reputation to freshly-migrated agents (the anti-laundering property).
 */
export const MigrationAttestationSchema = z.object({
  /** DID of the agent migrating. */
  agent_did: z.string().regex(/^did:stoa:agent:/),

  /** DID of the hive the agent is leaving. */
  from_hive: z.string().regex(/^did:web:/),

  /** DID of the hive the agent is joining. */
  to_hive: z.string().regex(/^did:web:/),

  /** ISO-8601 timestamp when the migration takes effect. */
  effective_at: z.string().datetime(),

  /**
   * Signed reputation snapshot from `from_hive`.
   * Contains the agent's rep at the point of departure.
   * This is a JWS-signed ReputationRecord — the `sig` field covers the full record.
   */
  prior_reputation_snapshot: ReputationRecordSchema,

  /**
   * JWS compact serialization signed by `to_hive`.
   * Covers: agent_did + from_hive + to_hive + effective_at + prior_reputation_snapshot
   * An empty string means the to_hive has not yet co-signed (pending migration).
   */
  accepted_by_to_hive: z.string(),

  /**
   * Whether the prior hive's action count is inherited by the to_hive.
   * If false, the agent starts fresh at `to_hive` (actions_count reset to 0).
   * If true, the prior action count is factored in at `discount_factor` weight.
   */
  prior_actions_inherited: z.boolean(),

  /**
   * Discount factor applied to prior reputation when computing
   * the agent's reputation at the new hive.
   * Range: 0–1.
   * 0.9 = new hive treats prior reputation at 90% (standard co-signed migration)
   * 0.5 = uncosigned migration
   * 1.0 = foundation-reviewed migration (reserved for long-standing agents)
   */
  discount_factor: z.number().min(0).max(1),
});

export type MigrationAttestation = z.infer<typeof MigrationAttestationSchema>;

// ---------------------------------------------------------------------------
// AggregatedReputation — output of aggregateReputation()
// ---------------------------------------------------------------------------

export const PerHiveReputationSchema = z.object({
  hive_did: z.string().regex(/^did:web:/),
  records: z.array(ReputationRecordSchema),
  /** Discount factor applied to this hive's records (per migration attestation). */
  discount_factor: z.number().min(0).max(1),
  /**
   * True if this hive is the current hive (discount_factor is always 1.0 for current).
   */
  is_current: z.boolean(),
});

export type PerHiveReputation = z.infer<typeof PerHiveReputationSchema>;

export const AggregatedReputationSchema = z.object({
  /** Agent DID this aggregation covers. */
  agent_did: z.string().regex(/^did:stoa:agent:/),

  /** ISO-8601 timestamp of this aggregation. */
  aggregated_at: z.string().datetime(),

  /**
   * Per-capability-class weighted reputation scores, 0–1.
   * Keys are cap_class patterns; values are the discount-weighted success rates.
   * Example: { "cyber.*": 0.987, "*": 0.962 }
   */
  weighted_scores: z.record(z.number().min(0).max(1)),

  /**
   * Total action count across all hives (weighted by discount factors).
   * This is the "effective" action count — not raw sum.
   */
  effective_action_count: z.number().nonnegative(),

  /**
   * Per-hive breakdown for auditability.
   */
  per_hive: z.array(PerHiveReputationSchema),

  /**
   * Overall assigned tier, derived from weighted_scores["*"].
   */
  overall_tier: z.enum(["tier-1", "tier-2", "tier-3", "tier-4", "tier-5", "bootstrap"]),
});

export type AggregatedReputation = z.infer<typeof AggregatedReputationSchema>;
