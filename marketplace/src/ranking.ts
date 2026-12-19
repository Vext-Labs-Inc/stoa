/**
 * Stoa Marketplace — Ranking strategies.
 *
 * Pluggable ranking policies. Each policy is a set of factor weights
 * that is applied to the raw ScoreBreakdown to produce a final total score.
 * All policies return the same MatchResult[] shape; agents select the policy
 * that matches their optimization target.
 *
 * Spec reference: STOA.md §11.3
 */

import type { ScoreBreakdown, RankingPolicy } from "./types.js";

// ---------------------------------------------------------------------------
// Factor weights per policy
// ---------------------------------------------------------------------------

export interface FactorWeights {
  intent_match: number;
  price: number;
  latency: number;
  reliability: number;
  reviews: number;
}

/**
 * Weights for each ranking policy. All weights sum to 1.0.
 *
 * balanced:      equal weight across all five factors.
 * cheapest:      price dominates, intent_match secondary.
 * fastest:       latency dominates, intent_match secondary.
 * most_reliable: reliability dominates, intent_match secondary.
 * most_reviewed: reviews dominate, intent_match secondary.
 */
export const POLICY_WEIGHTS: Record<RankingPolicy, FactorWeights> = {
  balanced: {
    intent_match: 0.30,
    price: 0.15,
    latency: 0.20,
    reliability: 0.20,
    reviews: 0.15,
  },
  cheapest: {
    intent_match: 0.20,
    price: 0.50,
    latency: 0.10,
    reliability: 0.10,
    reviews: 0.10,
  },
  fastest: {
    intent_match: 0.20,
    price: 0.10,
    latency: 0.50,
    reliability: 0.10,
    reviews: 0.10,
  },
  most_reliable: {
    intent_match: 0.20,
    price: 0.10,
    latency: 0.10,
    reliability: 0.50,
    reviews: 0.10,
  },
  most_reviewed: {
    intent_match: 0.20,
    price: 0.10,
    latency: 0.10,
    reliability: 0.10,
    reviews: 0.50,
  },
};

// ---------------------------------------------------------------------------
// Score computation
// ---------------------------------------------------------------------------

/**
 * Apply a ranking policy's factor weights to a ScoreBreakdown (excluding `total`).
 * Returns the weighted total as a float in [0, 1].
 */
export function applyWeights(
  breakdown: Omit<ScoreBreakdown, "total">,
  policy: RankingPolicy
): number {
  const w = POLICY_WEIGHTS[policy];
  return (
    breakdown.intent_match * w.intent_match +
    breakdown.price * w.price +
    breakdown.latency * w.latency +
    breakdown.reliability * w.reliability +
    breakdown.reviews * w.reviews
  );
}

// ---------------------------------------------------------------------------
// Explanation generation
// ---------------------------------------------------------------------------

/**
 * Build a human-readable explanation of why a capability ranked where it did.
 * Cites the top 2–3 factors that contributed most to the total score.
 */
export function buildExplanation(
  breakdown: ScoreBreakdown,
  policy: RankingPolicy,
  rank: number
): string {
  const w = POLICY_WEIGHTS[policy];

  // Weighted contribution of each factor
  const contributions: Array<{ factor: string; contribution: number; label: string }> = [
    { factor: "intent_match", contribution: breakdown.intent_match * w.intent_match, label: `semantic match ${pct(breakdown.intent_match)}` },
    { factor: "price", contribution: breakdown.price * w.price, label: `price score ${pct(breakdown.price)}` },
    { factor: "latency", contribution: breakdown.latency * w.latency, label: `latency score ${pct(breakdown.latency)}` },
    { factor: "reliability", contribution: breakdown.reliability * w.reliability, label: `reliability ${pct(breakdown.reliability)}` },
    { factor: "reviews", contribution: breakdown.reviews * w.reviews, label: `review score ${pct(breakdown.reviews)}` },
  ];

  contributions.sort((a, b) => b.contribution - a.contribution);
  const top3 = contributions.slice(0, 3).map((c) => c.label);

  return `Rank #${rank} (score ${pct(breakdown.total)}) via ${policy} policy. ` +
    `Top factors: ${top3.join(", ")}.`;
}

function pct(v: number): string {
  return `${(v * 100).toFixed(1)}%`;
}
