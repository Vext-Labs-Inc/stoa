/**
 * Stoa Marketplace — type definitions.
 *
 * Zod schemas for intents, match results, reviews, and rankings as specified
 * in STOA.md §11. All field names match the spec exactly.
 */

import { z } from "zod";

// ---------------------------------------------------------------------------
// Privacy zones (STOA.md §11.2)
// ---------------------------------------------------------------------------

/**
 * Privacy jurisdiction zones. Capabilities declare which zones they operate in;
 * intents declare which zones they require the capability to stay within.
 */
export const PrivacyZoneSchema = z.enum([
  "us",
  "eu",      // GDPR
  "uk",      // UK GDPR
  "ca",      // PIPEDA / CPRA
  "ap",      // APAC (broad)
  "global",  // No restriction
]);
export type PrivacyZone = z.infer<typeof PrivacyZoneSchema>;

// ---------------------------------------------------------------------------
// Intent (STOA.md §11.1)
// ---------------------------------------------------------------------------

/**
 * A structured declaration of what the agent wants to accomplish.
 *
 * Agents send an Intent to the marketplace; the marketplace returns a ranked
 * list of capabilities that satisfy it. URN-search alone is insufficient
 * because agents often don't know which vendor / version to use — they know
 * the semantic operation they need.
 *
 * @example
 * ```ts
 * const intent: Intent = {
 *   verb: "schedule",
 *   domain: "calendar",
 *   inputs_required: { duration_minutes: 30, timezone: "UTC" },
 *   constraints: {
 *     privacy_zones: ["us", "eu"],
 *     max_price_cents: 5,
 *     max_latency_p95_ms: 2000,
 *     min_reliability_24h: 0.99,
 *   },
 * };
 * ```
 */
export const IntentSchema = z.object({
  /**
   * Semantic verb describing the operation.
   * Examples: "schedule", "send", "search", "create", "update", "delete",
   *           "summarize", "translate", "classify", "extract"
   */
  verb: z.string().min(1).max(64),

  /**
   * Domain (resource category) the verb applies to.
   * Examples: "calendar", "email", "crm", "document", "image", "code", "data"
   */
  domain: z.string().min(1).max(64),

  /**
   * Required input fields the capability must accept.
   * Keys are field names; values are the expected type or a description.
   * The marketplace uses this to filter out capabilities with incompatible schemas.
   *
   * @example { duration_minutes: "number", attendees: "string[]" }
   */
  inputs_required: z.record(z.string()).optional(),

  /**
   * Hard and soft constraints on the capability.
   * Hard constraints (privacy_zones, max_price_cents) are filter gates.
   * Soft constraints (max_latency_p95_ms, min_reliability_24h) affect ranking.
   */
  constraints: z
    .object({
      /** Only capabilities that operate in ALL listed zones are returned. */
      privacy_zones: z.array(PrivacyZoneSchema).optional(),
      /** Maximum price per invocation in cents. Hard filter. */
      max_price_cents: z.number().int().nonnegative().optional(),
      /** P95 latency budget in milliseconds. Soft constraint (affects ranking). */
      max_latency_p95_ms: z.number().int().positive().optional(),
      /**
       * Minimum 24h uptime reliability (0.0–1.0).
       * Capabilities below this floor are filtered out.
       */
      min_reliability_24h: z.number().min(0).max(1).optional(),
      /**
       * Preferred jurisdiction for data residency.
       * Soft constraint — raises score for matching capabilities.
       */
      prefer_jurisdiction: PrivacyZoneSchema.optional(),
    })
    .optional(),

  /**
   * Free-form key-value context the agent planner provides.
   * Passed through to the capability as metadata; not used for ranking.
   */
  context: z.record(z.unknown()).optional(),
});

export type Intent = z.infer<typeof IntentSchema>;

// ---------------------------------------------------------------------------
// Score breakdown (STOA.md §11.3)
// ---------------------------------------------------------------------------

/**
 * Per-factor breakdown of a match score.
 * All factors are in [0, 1]. The final `total` is a weighted linear combo.
 */
export const ScoreBreakdownSchema = z.object({
  /** Semantic similarity between intent and capability description (embedding cosine sim). */
  intent_match: z.number().min(0).max(1),
  /** Price score: 1.0 if free, 0.0 at max_price_cents, linear in between. */
  price: z.number().min(0).max(1),
  /** Latency score: 1.0 if p95 < 100ms, 0.0 if > max_latency_p95_ms. */
  latency: z.number().min(0).max(1),
  /** Reliability score: 1.0 at 100% uptime, 0.0 at 0%. */
  reliability: z.number().min(0).max(1),
  /**
   * Aggregated review score in [0, 1].
   * 0 = no reviews or all 1-star; 1 = all 5-star with weight >= 1.0.
   */
  reviews: z.number().min(0).max(1),
  /** Weighted total. */
  total: z.number().min(0).max(1),
});

export type ScoreBreakdown = z.infer<typeof ScoreBreakdownSchema>;

// ---------------------------------------------------------------------------
// Capability descriptor (minimal, from the graph)
// ---------------------------------------------------------------------------

/**
 * Minimal capability descriptor used by the marketplace.
 * Full capability definitions live in @stoa/graph.
 */
export const CapabilityDescriptorSchema = z.object({
  /** Stable URN. Pattern: urn:stoa:cap:<vendor>.<resource>.<action>@<version> */
  urn: z.string().regex(/^urn:stoa:cap:/),

  /** Short human-readable name. */
  name: z.string(),

  /** Prose description used for embedding match. */
  description: z.string(),

  /** Price per invocation in cents. */
  price_cents: z.number().int().nonnegative(),

  /** P95 latency in milliseconds (measured over last 24h). */
  latency_p95_ms: z.number().int().positive(),

  /** 24-hour uptime reliability [0.0, 1.0]. */
  reliability_24h: z.number().min(0).max(1),

  /** Privacy zones this capability operates in. */
  privacy_zones: z.array(PrivacyZoneSchema),

  /**
   * 768-dimensional embedding of the capability description.
   * Used for semantic intent matching. Optional: if absent, falls back to
   * keyword match on name + description.
   */
  embedding: z.array(z.number()).length(768).optional(),
});

export type CapabilityDescriptor = z.infer<typeof CapabilityDescriptorSchema>;

// ---------------------------------------------------------------------------
// MatchResult (STOA.md §11.3)
// ---------------------------------------------------------------------------

/**
 * A single ranked result returned by match().
 */
export const MatchResultSchema = z.object({
  /** The capability URN. */
  cap_urn: z.string().regex(/^urn:stoa:cap:/),

  /** Per-factor score breakdown. */
  score_breakdown: ScoreBreakdownSchema,

  /**
   * Human-readable explanation of why this capability ranked here.
   * Cites the top 2–3 factors that drove the score.
   */
  match_explanation: z.string(),

  /** Rank position (1 = best match). */
  rank: z.number().int().positive(),
});

export type MatchResult = z.infer<typeof MatchResultSchema>;

// ---------------------------------------------------------------------------
// Review (STOA.md §11.4)
// ---------------------------------------------------------------------------

/**
 * A signed agent review of a capability.
 *
 * Reviews are signed by the reviewing agent's hive key, making them unforgeable.
 * Vendors cannot plant fake reviews, and agents with poor track records
 * (disputed receipts) have their reviews down-weighted automatically.
 */
export const ReviewDimensionsSchema = z.object({
  /**
   * Did the capability return correct results? (1–5)
   * 5 = always correct; 1 = consistently wrong.
   */
  correctness: z.number().int().min(1).max(5),

  /**
   * Was the capability fast? (1–5)
   * 5 = consistently under SLA; 1 = timed out repeatedly.
   */
  speed: z.number().int().min(1).max(5),

  /**
   * Were the docs accurate and complete? (1–5)
   * 5 = exactly right; 1 = misleading or missing.
   */
  doc_clarity: z.number().int().min(1).max(5),

  /**
   * Did errors surface cleanly with actionable messages? (1–5)
   * 5 = clear structured errors; 1 = opaque 500s.
   */
  error_handling: z.number().int().min(1).max(5),
});

export type ReviewDimensions = z.infer<typeof ReviewDimensionsSchema>;

export const ReviewSchema = z.object({
  /** DID of the agent writing the review. Must be a hive-issued sub. */
  reviewer_did: z.string().regex(/^did:/),

  /** Capability URN being reviewed. */
  cap_urn: z.string().regex(/^urn:stoa:cap:/),

  /** Overall rating (1–5). */
  rating: z.number().int().min(1).max(5),

  /** Per-dimension breakdown. */
  dimensions: ReviewDimensionsSchema,

  /**
   * Free-form comment. Recommend 20–280 characters.
   * Longer comments are accepted but truncated to 2000 chars on storage.
   */
  comment: z.string().min(1).max(2000).optional(),

  /**
   * Number of times this agent has invoked this capability before reviewing.
   * Used for anti-gaming weight: N >= 5 → full weight, N >= 1 → 0.5x, N = 0 → 0x.
   */
  actions_count: z.number().int().nonnegative(),

  /** Unix timestamp of the review. */
  ts: z.number().int().positive(),

  /**
   * JWS compact serialization of the review body.
   * Set by submitReview(); absent on the pre-signing struct.
   */
  sig: z.string().optional(),
});

export type Review = z.infer<typeof ReviewSchema>;

// ---------------------------------------------------------------------------
// Aggregate review stats
// ---------------------------------------------------------------------------

export const ReviewAggregateSchema = z.object({
  cap_urn: z.string().regex(/^urn:stoa:cap:/),
  /** Weighted average rating [1.0, 5.0]. */
  weighted_rating: z.number().min(1).max(5),
  /** Raw average (unweighted). */
  raw_rating: z.number().min(1).max(5),
  /** Total review count. */
  total_reviews: z.number().int().nonnegative(),
  /** Reviews with full weight (actions_count >= 5 and no disputed receipts). */
  full_weight_reviews: z.number().int().nonnegative(),
  /** Per-dimension averages. */
  dimensions: z.object({
    correctness: z.number().min(1).max(5),
    speed: z.number().min(1).max(5),
    doc_clarity: z.number().min(1).max(5),
    error_handling: z.number().min(1).max(5),
  }),
  /** ISO-8601 timestamp of latest review. */
  latest_review_at: z.string().datetime().optional(),
});

export type ReviewAggregate = z.infer<typeof ReviewAggregateSchema>;

// ---------------------------------------------------------------------------
// Ranking policy
// ---------------------------------------------------------------------------

/**
 * Pluggable ranking strategy. Each strategy reorders the same candidate set
 * with different factor weights.
 *
 *   cheapest       — weight: price 0.5, rest split evenly
 *   fastest        — weight: latency 0.5, rest split evenly
 *   most_reliable  — weight: reliability 0.5, rest split evenly
 *   most_reviewed  — weight: reviews 0.5, rest split evenly
 *   balanced       — equal weights (default)
 */
export const RankingPolicySchema = z.enum([
  "cheapest",
  "fastest",
  "most_reliable",
  "most_reviewed",
  "balanced",
]);
export type RankingPolicy = z.infer<typeof RankingPolicySchema>;
