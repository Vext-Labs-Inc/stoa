/**
 * @stoa/marketplace — public API surface
 *
 * Intent-based capability discovery, ranked matching, and signed agent reviews
 * for the Stoa open substrate.
 *
 * Spec reference: STOA.md §11 (Marketplace — intent matching, reviews, ranking)
 *
 * @example
 * ```ts
 * import { match, submitReview, getReviews } from "@stoa/marketplace";
 *
 * // Find the best capability to schedule a 30-minute call
 * const results = await match(
 *   {
 *     verb: "schedule",
 *     domain: "calendar",
 *     inputs_required: { duration_minutes: "number", attendees: "string[]" },
 *     constraints: {
 *       privacy_zones: ["us", "eu"],
 *       max_price_cents: 5,
 *       max_latency_p95_ms: 2000,
 *       min_reliability_24h: 0.99,
 *     },
 *   },
 *   { capabilities: myCapList },
 *   { policy: "cheapest", top_k: 5 }
 * );
 * console.log(results[0].cap_urn);           // best match
 * console.log(results[0].match_explanation); // "Rank #1 (score 91.2%) via cheapest policy..."
 *
 * // Submit a signed review
 * const { privateKey } = await generateKeyPair("ES256");
 * await submitReview({
 *   reviewer_did: "did:web:hive.vext.ai",
 *   cap_urn: results[0].cap_urn,
 *   rating: 5,
 *   dimensions: { correctness: 5, speed: 5, doc_clarity: 4, error_handling: 5 },
 *   actions_count: 42,
 *   ts: Math.floor(Date.now() / 1000),
 * }, privateKey);
 *
 * // Retrieve reviews
 * const { aggregate } = await getReviews(results[0].cap_urn);
 * console.log(aggregate.weighted_rating); // 4.9
 * ```
 */

// Types — re-export all public types and schemas
export type {
  PrivacyZone,
  Intent,
  ScoreBreakdown,
  CapabilityDescriptor,
  MatchResult,
  ReviewDimensions,
  Review,
  ReviewAggregate,
  RankingPolicy,
} from "./types.js";

export {
  PrivacyZoneSchema,
  IntentSchema,
  ScoreBreakdownSchema,
  CapabilityDescriptorSchema,
  MatchResultSchema,
  ReviewDimensionsSchema,
  ReviewSchema,
  ReviewAggregateSchema,
  RankingPolicySchema,
} from "./types.js";

// Match
export type { CapGraph, MatchOptions } from "./match.js";
export { match } from "./match.js";

// Reviews
export type {
  SubmitReviewOptions,
  GetReviewsOptions,
  VerifyReviewOptions,
} from "./reviews.js";
export {
  submitReview,
  getReviews,
  verifyReview,
  _clearReviewLog,
} from "./reviews.js";

// Embed
export { embedIntent, cosineSimilarity } from "./embed-intent.js";

// Ranking
export type { FactorWeights } from "./ranking.js";
export { POLICY_WEIGHTS, applyWeights, buildExplanation } from "./ranking.js";

// ---------------------------------------------------------------------------
// Package metadata
// ---------------------------------------------------------------------------

export const STOA_MARKETPLACE_VERSION = "0.1.0";
export const SPEC_VERSION = "stoa-0.1";
