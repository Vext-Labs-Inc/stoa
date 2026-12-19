/**
 * Stoa Identity Graph — reputation aggregation.
 *
 * aggregateReputation() fetches all reputation records for an agent across
 * all hives (current + historical) and computes discount-weighted scores
 * per capability class.
 *
 * Anti-laundering invariant:
 *   - A migration with no to_hive co-signature: discount_factor = 0.5
 *   - With co-signature: discount_factor = 0.9
 *   - With foundation review: discount_factor = 1.0
 *   - Time decay: records older than 90 days decay unless reaffirmed
 *
 * The current hive's records always receive discount_factor = 1.0.
 *
 * v0: in-memory record store. Production: pull from foundation registry
 *     which aggregates daily signed pushes from each hive.
 */

import {
  type ReputationRecord,
  type AggregatedReputation,
  type PerHiveReputation,
  AggregatedReputationSchema,
} from "./types.js";
import { read } from "./registry.js";
import { applyTimeDecay } from "./discounts.js";

// ---------------------------------------------------------------------------
// In-memory reputation store (v0 stub)
// ---------------------------------------------------------------------------

const _reputationStore = new Map<
  string, // agent_did
  Map<string, ReputationRecord[]> // hive_did -> records
>();

// ---------------------------------------------------------------------------
// AggregateOptions
// ---------------------------------------------------------------------------

export interface AggregateOptions {
  /**
   * If true, apply time decay to records older than 90 days.
   * Defaults to true.
   */
  apply_time_decay?: boolean;
  /**
   * Reference timestamp for time decay computation.
   * Defaults to now.
   */
  as_of?: string;
}

// ---------------------------------------------------------------------------
// addReputationRecord() — internal, for seeding store in tests
// ---------------------------------------------------------------------------

export function _addReputationRecord(record: ReputationRecord): void {
  let agentMap = _reputationStore.get(record.agent_did);
  if (!agentMap) {
    agentMap = new Map();
    _reputationStore.set(record.agent_did, agentMap);
  }
  const hiveRecords = agentMap.get(record.recorded_by_hive) ?? [];
  hiveRecords.push(record);
  agentMap.set(record.recorded_by_hive, hiveRecords);
}

export function _clearReputationStore(): void {
  _reputationStore.clear();
}

// ---------------------------------------------------------------------------
// aggregateReputation()
// ---------------------------------------------------------------------------

/**
 * Aggregate reputation for an agent across all hives.
 *
 * Algorithm:
 *   1. Load agent identity to get current + previous hives.
 *   2. For each hive, fetch reputation records.
 *   3. Apply discount_factor per migration attestation:
 *      - current hive: 1.0
 *      - prior hives: from their MigrationAttestation.discount_factor
 *   4. Apply time decay if records are older than 90 days.
 *   5. Compute per-cap-class weighted averages.
 *   6. Derive overall_tier from the global "*" score.
 *
 * @param agent_did - Agent DID to aggregate
 * @param opts      - Aggregation options
 * @returns         - Fully aggregated reputation
 *
 * @example
 * ```ts
 * const rep = await aggregateReputation("did:stoa:agent:cyber-7");
 * console.log(rep.weighted_scores["cyber.*"]); // 0.994
 * console.log(rep.effective_action_count);     // 16200 (18K * 0.9 discount)
 * ```
 */
export async function aggregateReputation(
  agent_did: string,
  opts: AggregateOptions = {}
): Promise<AggregatedReputation> {
  const applyDecay = opts.apply_time_decay !== false;
  const asOf = opts.as_of ?? new Date().toISOString();

  const identity = await read(agent_did);
  const agentMap = _reputationStore.get(agent_did);

  // Build per-hive discount map:
  // Current hive always gets 1.0; prior hives get their migration's discount_factor.
  // We store discount_factor on the HiveRef via the migration attestation.
  // Since we don't persist attestations in v0, we use a sensible default:
  // each previous hive gets 0.9 if it has at least one record (co-signed assumed).
  const hiveDiscounts = new Map<string, number>();
  hiveDiscounts.set(identity.current_hive, 1.0);
  for (const hiveRef of identity.previous_hives) {
    // Default to 0.9 (co-signed migration) — production would load the attestation
    hiveDiscounts.set(hiveRef.hive_did, 0.9);
  }

  const perHive: PerHiveReputation[] = [];

  // Accumulate weighted scores per cap_class
  const capClassNumerators = new Map<string, number>(); // weighted sum of success rates
  const capClassDenominators = new Map<string, number>(); // total weight
  let effectiveActions = 0;

  const allHives = [
    identity.current_hive,
    ...identity.previous_hives.map((h) => h.hive_did),
  ];

  for (const hiveDid of allHives) {
    const discount = hiveDiscounts.get(hiveDid) ?? 0.5;
    const rawRecords = agentMap?.get(hiveDid) ?? [];

    // Apply time decay to each record's success rates
    const records: ReputationRecord[] = applyDecay
      ? rawRecords.map((r) => ({
          ...r,
          success_rate_lifetime: applyTimeDecay(
            r.success_rate_lifetime,
            r.as_of,
            asOf
          ),
          success_rate_30d: applyTimeDecay(r.success_rate_30d, r.as_of, asOf),
          success_rate_24h: r.success_rate_24h, // 24h always fresh
        }))
      : rawRecords;

    perHive.push({
      hive_did: hiveDid,
      records,
      discount_factor: discount,
      is_current: hiveDid === identity.current_hive,
    });

    for (const record of records) {
      const weight = discount;

      // Weighted success rate contribution
      const existing_num = capClassNumerators.get(record.cap_class) ?? 0;
      const existing_den = capClassDenominators.get(record.cap_class) ?? 0;
      capClassNumerators.set(
        record.cap_class,
        existing_num + record.success_rate_lifetime * weight
      );
      capClassDenominators.set(record.cap_class, existing_den + weight);

      // Also contribute to global "*" score
      const global_num = capClassNumerators.get("*") ?? 0;
      const global_den = capClassDenominators.get("*") ?? 0;
      capClassNumerators.set(
        "*",
        global_num + record.success_rate_lifetime * weight
      );
      capClassDenominators.set("*", global_den + weight);

      // Effective action count (discount-weighted)
      effectiveActions += record.actions_count * weight;
    }
  }

  // Compute weighted scores
  const weighted_scores: Record<string, number> = {};
  for (const [capClass, denominator] of capClassDenominators.entries()) {
    if (denominator > 0) {
      const numerator = capClassNumerators.get(capClass) ?? 0;
      weighted_scores[capClass] = Math.min(1, numerator / denominator);
    }
  }

  // Derive overall tier from global "*" score
  const globalScore = weighted_scores["*"] ?? 0;
  const overall_tier = scoreToTier(globalScore);

  const result: AggregatedReputation = {
    agent_did,
    aggregated_at: asOf,
    weighted_scores,
    effective_action_count: Math.round(effectiveActions),
    per_hive: perHive,
    overall_tier,
  };

  const parsed = AggregatedReputationSchema.safeParse(result);
  if (!parsed.success) {
    throw new Error(
      `aggregateReputation() produced invalid result: ${parsed.error.message}`
    );
  }

  return parsed.data;
}

// ---------------------------------------------------------------------------
// Tier derivation
// ---------------------------------------------------------------------------

function scoreToTier(
  score: number
): AggregatedReputation["overall_tier"] {
  if (score === 0) return "bootstrap";
  if (score >= 0.99) return "tier-3"; // top tier in spec
  if (score >= 0.97) return "tier-2";
  if (score >= 0.94) return "tier-1";
  if (score >= 0.85) return "tier-4";
  return "tier-5";
}
