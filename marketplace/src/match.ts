/**
 * Stoa Marketplace — Capability matching.
 *
 * match(intent, capGraph) runs an intent against a capability graph and returns
 * a ranked list of MatchResults. The ranking is a linear combination of five
 * factors:
 *
 *   1. intent_match  (30%): cosine similarity of intent embedding vs cap embedding.
 *   2. price         (15%): linear score, 1.0 if free, 0.0 at max_price_cents.
 *   3. latency       (20%): 1.0 if p95 < 100ms, 0.0 if > max_latency_p95_ms.
 *   4. reliability   (20%): maps 24h uptime directly to [0,1].
 *   5. reviews       (15%): aggregated weighted review rating mapped to [0,1].
 *
 * Weights depend on the chosen RankingPolicy (see ranking.ts).
 *
 * Hard filters (applied before scoring):
 *   - privacy_zones: cap must include ALL zones listed in the intent.
 *   - max_price_cents: cap.price_cents must be <= intent limit.
 *   - min_reliability_24h: cap.reliability_24h must be >= intent floor.
 *
 * Spec reference: STOA.md §11.3
 */

import { embedIntent, cosineSimilarity } from "./embed-intent.js";
import { applyWeights, buildExplanation } from "./ranking.js";
import type {
  Intent,
  CapabilityDescriptor,
  MatchResult,
  ScoreBreakdown,
  ReviewAggregate,
  RankingPolicy,
} from "./types.js";

// ---------------------------------------------------------------------------
// CapGraph input
// ---------------------------------------------------------------------------

/**
 * A minimal capability graph passed to match().
 * In production this is backed by the federated @stoa/graph store.
 * For v0, callers pass an in-memory array.
 */
export interface CapGraph {
  capabilities: CapabilityDescriptor[];
  /** Optional pre-computed review aggregates keyed by cap URN. */
  reviews?: Map<string, ReviewAggregate>;
}

// ---------------------------------------------------------------------------
// match options
// ---------------------------------------------------------------------------

export interface MatchOptions {
  /** Ranking policy. Defaults to "balanced". */
  policy?: RankingPolicy;
  /** Maximum number of results to return. Defaults to 10. */
  top_k?: number;
  /**
   * Minimum final score to include in results [0, 1].
   * Caps below this threshold are dropped even if they pass hard filters.
   * Defaults to 0.0 (include all passing caps).
   */
  min_score?: number;
}

// ---------------------------------------------------------------------------
// Scoring helpers
// ---------------------------------------------------------------------------

/**
 * Price score. 1.0 if price_cents = 0; 0.0 if price_cents >= max_price_cents.
 * Linear in between. Returns 1.0 if no max is specified.
 */
function scorePrice(priceCents: number, maxCents?: number): number {
  if (!maxCents || maxCents <= 0) return priceCents === 0 ? 1.0 : 0.9;
  if (priceCents === 0) return 1.0;
  if (priceCents >= maxCents) return 0.0;
  return 1.0 - priceCents / maxCents;
}

/**
 * Latency score. 1.0 if p95 <= 100ms; 0.0 if p95 >= max_latency_p95_ms.
 * Linear in between. Returns 1.0 if no max is specified and latency < 5000ms.
 */
function scoreLatency(p95Ms: number, maxMs?: number): number {
  const floor = 100;
  const ceiling = maxMs ?? 10_000;
  if (p95Ms <= floor) return 1.0;
  if (p95Ms >= ceiling) return 0.0;
  return 1.0 - (p95Ms - floor) / (ceiling - floor);
}

/**
 * Reliability score. Maps 24h uptime directly to [0,1].
 */
function scoreReliability(reliability: number): number {
  return Math.max(0, Math.min(1, reliability));
}

/**
 * Review score. Maps weighted_rating [1,5] to [0,1].
 * Returns 0.5 if there are no reviews (neutral assumption).
 */
function scoreReviews(aggregate?: ReviewAggregate): number {
  if (!aggregate || aggregate.total_reviews === 0) return 0.5;
  return (aggregate.weighted_rating - 1) / 4; // [1,5] → [0,1]
}

// ---------------------------------------------------------------------------
// Hard filter
// ---------------------------------------------------------------------------

function passesHardFilters(cap: CapabilityDescriptor, intent: Intent): boolean {
  const { constraints } = intent;
  if (!constraints) return true;

  // Privacy zones: cap must include ALL required zones
  if (constraints.privacy_zones && constraints.privacy_zones.length > 0) {
    for (const zone of constraints.privacy_zones) {
      if (!cap.privacy_zones.includes(zone)) return false;
    }
  }

  // Price ceiling
  if (
    constraints.max_price_cents !== undefined &&
    cap.price_cents > constraints.max_price_cents
  ) {
    return false;
  }

  // Reliability floor
  if (
    constraints.min_reliability_24h !== undefined &&
    cap.reliability_24h < constraints.min_reliability_24h
  ) {
    return false;
  }

  return true;
}

// ---------------------------------------------------------------------------
// match()
// ---------------------------------------------------------------------------

/**
 * Match an intent against a capability graph. Returns ranked MatchResults.
 *
 * @example
 * ```ts
 * import { match } from "@stoa/marketplace";
 *
 * const results = await match(
 *   { verb: "schedule", domain: "calendar", constraints: { max_price_cents: 5, privacy_zones: ["us","eu"] } },
 *   { capabilities: myCapList },
 *   { policy: "cheapest", top_k: 5 }
 * );
 * console.log(results[0].cap_urn);         // best match
 * console.log(results[0].match_explanation); // "Rank #1 (score 87.4%) via cheapest policy..."
 * ```
 */
export async function match(
  intent: Intent,
  capGraph: CapGraph,
  opts: MatchOptions = {}
): Promise<MatchResult[]> {
  const policy = opts.policy ?? "balanced";
  const topK = opts.top_k ?? 10;
  const minScore = opts.min_score ?? 0.0;

  // 1. Embed the intent
  const intentEmbedding = await embedIntent(intent);

  // 2. Filter + score candidates
  const scored: Array<{ cap: CapabilityDescriptor; breakdown: Omit<ScoreBreakdown, "total">; total: number }> = [];

  for (const cap of capGraph.capabilities) {
    // Hard filters
    if (!passesHardFilters(cap, intent)) continue;

    // Embedding similarity
    let intentMatchScore: number;
    if (cap.embedding && cap.embedding.length === 768) {
      const sim = cosineSimilarity(intentEmbedding, cap.embedding);
      // cosine in [-1,1] → [0,1]
      intentMatchScore = (sim + 1) / 2;
    } else {
      // Keyword fallback: check if verb and domain appear in name/description
      const text = `${cap.name} ${cap.description}`.toLowerCase();
      const verbMatch = text.includes(intent.verb.toLowerCase()) ? 1.0 : 0.3;
      const domainMatch = text.includes(intent.domain.toLowerCase()) ? 1.0 : 0.3;
      intentMatchScore = (verbMatch + domainMatch) / 2;
    }

    const breakdown: Omit<ScoreBreakdown, "total"> = {
      intent_match: intentMatchScore,
      price: scorePrice(cap.price_cents, intent.constraints?.max_price_cents),
      latency: scoreLatency(cap.latency_p95_ms, intent.constraints?.max_latency_p95_ms),
      reliability: scoreReliability(cap.reliability_24h),
      reviews: scoreReviews(capGraph.reviews?.get(cap.urn)),
    };

    const total = applyWeights(breakdown, policy);
    if (total >= minScore) {
      scored.push({ cap, breakdown, total });
    }
  }

  // 3. Sort descending by total score
  scored.sort((a, b) => b.total - a.total);

  // 4. Build MatchResult[]
  const results: MatchResult[] = [];
  for (let i = 0; i < Math.min(scored.length, topK); i++) {
    const entry = scored[i];
    if (!entry) continue;

    const fullBreakdown: ScoreBreakdown = { ...entry.breakdown, total: entry.total };

    results.push({
      cap_urn: entry.cap.urn,
      score_breakdown: fullBreakdown,
      match_explanation: buildExplanation(fullBreakdown, policy, i + 1),
      rank: i + 1,
    });
  }

  return results;
}
