/**
 * Stoa Identity Graph — discount logic.
 *
 * Discount factors govern how much weight prior-hive reputation receives
 * when an agent migrates. The lower the discount, the less a receiving hive
 * credits prior reputation — preventing reputation laundering.
 *
 * Canonical discount schedule:
 *   - No co-signature (from_hive only):          0.5x
 *   - Co-signed by both hives:                   0.9x
 *   - Foundation-reviewed (co-signed + audited): 1.0x
 *
 * Time decay:
 *   Reputation records older than 90 days decay at 0.95x per 90-day period
 *   unless the issuing hive reaffirms them (publishes a new record with
 *   current as_of). This prevents stale reputation from being imported at
 *   full weight after years of inactivity.
 */

// ---------------------------------------------------------------------------
// DiscountInput / DiscountResult
// ---------------------------------------------------------------------------

export interface DiscountInput {
  /** Whether the from_hive has signed the prior reputation snapshot. */
  has_from_hive_sig: boolean;
  /** Whether the to_hive has co-signed the attestation. */
  has_to_hive_sig: boolean;
  /**
   * Whether the foundation has audited and approved this migration.
   * Requires a foundation countersignature in production.
   */
  foundation_reviewed: boolean;
}

export interface DiscountResult {
  /** The discount factor to apply to prior reputation. Range: 0–1. */
  factor: number;
  /** Human-readable explanation of the discount applied. */
  reason: string;
}

// ---------------------------------------------------------------------------
// Canonical discount schedule
// ---------------------------------------------------------------------------

const DISCOUNT_NO_COSIG = 0.5;
const DISCOUNT_COSIGNED = 0.9;
const DISCOUNT_FOUNDATION = 1.0;

/** Number of days before time decay kicks in. */
const DECAY_THRESHOLD_DAYS = 90;
/** Decay multiplier per threshold period. */
const DECAY_PER_PERIOD = 0.95;

// ---------------------------------------------------------------------------
// computeDiscount()
// ---------------------------------------------------------------------------

/**
 * Compute the discount factor for a migration based on signature presence.
 *
 * This is the canonical implementation — all discount decisions across the
 * id-graph MUST go through this function.
 *
 * @param input - Discount inputs (sig presence flags)
 * @returns     - Discount factor and human-readable reason
 *
 * @example
 * ```ts
 * const { factor } = computeDiscount({
 *   has_from_hive_sig: true,
 *   has_to_hive_sig: true,
 *   foundation_reviewed: false,
 * });
 * // factor = 0.9
 * ```
 */
export function computeDiscount(input: DiscountInput): DiscountResult {
  if (!input.has_from_hive_sig && !input.has_to_hive_sig) {
    return {
      factor: DISCOUNT_NO_COSIG,
      reason:
        "No signatures from either hive. Migration is unattested. " +
        "Prior reputation weighted at 50% as a safety floor.",
    };
  }

  if (input.has_from_hive_sig && !input.has_to_hive_sig) {
    return {
      factor: DISCOUNT_NO_COSIG,
      reason:
        "Only from_hive has signed. to_hive has not co-signed. " +
        "Prior reputation weighted at 50%. " +
        "Obtain to_hive co-signature to upgrade to 90%.",
    };
  }

  if (input.foundation_reviewed) {
    return {
      factor: DISCOUNT_FOUNDATION,
      reason:
        "Foundation-reviewed migration. Both hives co-signed and the foundation " +
        "has audited the migration. Full credit (100%) for prior reputation.",
    };
  }

  // Default: co-signed by both hives
  return {
    factor: DISCOUNT_COSIGNED,
    reason:
      "Co-signed by both from_hive and to_hive. Standard discount applied. " +
      "Prior reputation weighted at 90%.",
  };
}

// ---------------------------------------------------------------------------
// applyTimeDecay()
// ---------------------------------------------------------------------------

/**
 * Apply time decay to a reputation score.
 *
 * Records older than DECAY_THRESHOLD_DAYS days are discounted by
 * DECAY_PER_PERIOD per complete threshold period elapsed.
 *
 * Example: a record 180 days old (2 complete 90-day periods) is
 * multiplied by 0.95^2 = 0.9025.
 *
 * If the record is within the threshold, no decay is applied.
 *
 * @param score      - Original reputation score (0–1)
 * @param as_of      - ISO-8601 timestamp when the record was created
 * @param reference  - ISO-8601 timestamp to compare against (defaults to now)
 * @returns          - Decayed score
 *
 * @example
 * ```ts
 * const decayed = applyTimeDecay(
 *   0.994,
 *   "2025-10-01T00:00:00Z",
 *   "2026-05-10T00:00:00Z"  // ~221 days later = 2 complete 90-day periods
 * );
 * // decayed ≈ 0.994 * 0.95 * 0.95 ≈ 0.897
 * ```
 */
export function applyTimeDecay(
  score: number,
  as_of: string,
  reference: string = new Date().toISOString()
): number {
  const asOfMs = new Date(as_of).getTime();
  const refMs = new Date(reference).getTime();

  if (isNaN(asOfMs) || isNaN(refMs)) {
    // Invalid dates — return score unchanged
    return score;
  }

  const elapsedMs = Math.max(0, refMs - asOfMs);
  const elapsedDays = elapsedMs / (1000 * 60 * 60 * 24);

  if (elapsedDays < DECAY_THRESHOLD_DAYS) {
    return score; // No decay within the threshold
  }

  const periods = Math.floor(elapsedDays / DECAY_THRESHOLD_DAYS);
  const decayed = score * Math.pow(DECAY_PER_PERIOD, periods);

  // Clamp to [0, 1]
  return Math.max(0, Math.min(1, decayed));
}

// ---------------------------------------------------------------------------
// discountReputationRecord() — convenience wrapper
// ---------------------------------------------------------------------------

/**
 * Apply a discount factor directly to a success_rate_lifetime value.
 *
 * @param rate           - Lifetime success rate (0–1)
 * @param discount_factor - Discount from migration attestation (0–1)
 * @returns              - Discount-weighted rate
 */
export function discountReputationRate(
  rate: number,
  discount_factor: number
): number {
  return Math.max(0, Math.min(1, rate * discount_factor));
}
