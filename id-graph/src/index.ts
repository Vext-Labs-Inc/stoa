/**
 * @stoa/id-graph — public API surface
 *
 * Portable agent identity and cross-hive reputation for the Stoa open substrate.
 *
 * Agents are first-class economic actors. Their identity (DID) and reputation
 * are not owned by any single hive — they travel with the agent across hives
 * via co-attested migration attestations backed by the foundation registry.
 *
 * @example
 * ```ts
 * import { read, aggregateReputation } from "@stoa/id-graph";
 *
 * // Read the full identity for an agent
 * const identity = await read("did:stoa:agent:cyber-7");
 * console.log(identity.current_hive); // did:web:hive.vext.ai
 * console.log(identity.previous_hives.length); // 0 (if never migrated)
 *
 * // Aggregate reputation across all hives (current + prior)
 * const rep = await aggregateReputation("did:stoa:agent:cyber-7");
 * console.log(rep.weighted_scores["cyber.*"]); // 0.994
 * console.log(rep.effective_action_count);     // 18000
 * console.log(rep.overall_tier);               // "tier-3"
 * ```
 */

// Types and Zod schemas
export type {
  AgentIdentity,
  ReputationRecord,
  MigrationAttestation,
  AggregatedReputation,
  PerHiveReputation,
  HiveRef,
} from "./types.js";

export {
  AgentIdentitySchema,
  ReputationRecordSchema,
  MigrationAttestationSchema,
  AggregatedReputationSchema,
  PerHiveReputationSchema,
  HiveRefSchema,
} from "./types.js";

// Registry operations
export type { RegisterOptions, MigrateOptions } from "./registry.js";
export { read, register, migrate } from "./registry.js";

// Reputation aggregation
export { aggregateReputation } from "./reputation.js";
export type { AggregateOptions } from "./reputation.js";

// Migration attestation
export { attestMigration, verifyMigration } from "./attestation.js";
export type { AttestMigrationOptions, MigrationVerifyResult } from "./attestation.js";

// Discount logic
export { computeDiscount, applyTimeDecay } from "./discounts.js";
export type { DiscountInput, DiscountResult } from "./discounts.js";

// ---------------------------------------------------------------------------
// Package metadata
// ---------------------------------------------------------------------------

export const STOA_ID_GRAPH_VERSION = "0.1.0";
export const REGISTRY_ENDPOINT = "https://registry.stoa.foundation/v1/agents";
