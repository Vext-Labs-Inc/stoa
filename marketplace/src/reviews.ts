/**
 * Stoa Marketplace — Agent reviews.
 *
 * Reviews are signed by the reviewing agent's hive key using ES256 JWS,
 * making them unforgeable. The foundation log is an append-only list;
 * reviews can never be deleted, only down-weighted via the anti-gaming rules.
 *
 * Anti-gaming rules:
 *   - Agents with actions_count >= 5 on the reviewed cap: full weight (1.0x)
 *   - Agents with actions_count in [1, 4]: half weight (0.5x)
 *   - Agents with actions_count = 0 (never used): zero weight (0x, not counted)
 *   - Agents with disputed receipts on record: zero weight (0x)
 *
 * Spec reference: STOA.md §11.4
 */

import { CompactSign, compactVerify, importJWK, type KeyLike } from "jose";
import type { Review, ReviewAggregate } from "./types.js";
import { ReviewSchema } from "./types.js";

// ---------------------------------------------------------------------------
// In-memory review log (v0 — replace with R2 or Postgres in v0.3)
// ---------------------------------------------------------------------------

const _reviewLog: Review[] = [];

// ---------------------------------------------------------------------------
// Canonical review body for signing
// ---------------------------------------------------------------------------

function canonicalReviewBytes(review: Review): Uint8Array {
  // Exclude sig field from the signed body
  const { sig: _sig, ...rest } = review;
  const sorted = Object.fromEntries(
    Object.entries(rest).sort(([a], [b]) => a.localeCompare(b))
  );
  return new TextEncoder().encode(JSON.stringify(sorted));
}

// ---------------------------------------------------------------------------
// submitReview
// ---------------------------------------------------------------------------

export interface SubmitReviewOptions {
  kid?: string;
  alg?: "ES256" | "EdDSA";
}

/**
 * Sign and append a review to the foundation review log.
 *
 * The review is signed as a compact JWS over its canonical body.
 * The returned review has the `sig` field set.
 *
 * @example
 * ```ts
 * const { privateKey } = await generateKeyPair("ES256");
 * const submitted = await submitReview({
 *   reviewer_did: "did:web:hive.vext.ai",
 *   cap_urn: "urn:stoa:cap:hubspot.contacts.create@2.3.1",
 *   rating: 5,
 *   dimensions: { correctness: 5, speed: 4, doc_clarity: 5, error_handling: 4 },
 *   actions_count: 120,
 *   ts: Math.floor(Date.now() / 1000),
 * }, privateKey);
 * ```
 */
export async function submitReview(
  review: Review,
  signingKey: KeyLike,
  opts: SubmitReviewOptions = {}
): Promise<Review> {
  // Validate
  const parsed = ReviewSchema.safeParse(review);
  if (!parsed.success) {
    throw new Error(`Invalid review: ${parsed.error.message}`);
  }

  const alg = opts.alg ?? "ES256";
  const payload = canonicalReviewBytes(parsed.data);

  const jws = await new CompactSign(payload)
    .setProtectedHeader({
      alg,
      typ: "stoa-marketplace-review",
      ...(opts.kid ? { kid: opts.kid } : {}),
    })
    .sign(signingKey);

  const signedReview: Review = { ...parsed.data, sig: jws };
  _reviewLog.push(signedReview);
  return signedReview;
}

// ---------------------------------------------------------------------------
// getReviews
// ---------------------------------------------------------------------------

export interface GetReviewsOptions {
  /** Only return reviews newer than this Unix timestamp. */
  since?: number;
  /** Max number of reviews to return. Defaults to 100. */
  limit?: number;
  /**
   * DIDs of agents known to have disputed receipts.
   * Reviews from these agents will be marked weight=0 in the aggregate.
   */
  disputed_dids?: Set<string>;
}

/**
 * Fetch reviews for a capability URN and compute the weighted aggregate.
 *
 * @example
 * ```ts
 * const { reviews, aggregate } = await getReviews("urn:stoa:cap:hubspot.contacts.create@2.3.1");
 * console.log(aggregate.weighted_rating); // 4.7
 * ```
 */
export async function getReviews(
  capUrn: string,
  opts: GetReviewsOptions = {}
): Promise<{ reviews: Review[]; aggregate: ReviewAggregate }> {
  const limit = opts.limit ?? 100;
  const disputedDids = opts.disputed_dids ?? new Set<string>();

  // Filter to this cap, optionally by timestamp
  let filtered = _reviewLog.filter((r) => r.cap_urn === capUrn);
  if (opts.since !== undefined) {
    filtered = filtered.filter((r) => r.ts > (opts.since ?? 0));
  }
  // Most recent first
  filtered.sort((a, b) => b.ts - a.ts);
  const page = filtered.slice(0, limit);

  // Compute weighted aggregate
  const aggregate = computeAggregate(capUrn, page, disputedDids);

  return { reviews: page, aggregate };
}

// ---------------------------------------------------------------------------
// Verify a single review JWS
// ---------------------------------------------------------------------------

export interface VerifyReviewOptions {
  /** JWK public key to verify against. */
  verifierJwk: Record<string, unknown>;
}

/**
 * Verify the JWS signature on a review.
 * Throws if the signature is invalid, the payload is tampered, or the review is missing a sig.
 */
export async function verifyReview(
  review: Review,
  opts: VerifyReviewOptions
): Promise<boolean> {
  if (!review.sig) {
    throw new Error("Review has no signature (sig field missing)");
  }

  const verifyKey = await importJWK(opts.verifierJwk) as KeyLike;

  let verifyResult: Awaited<ReturnType<typeof compactVerify>>;
  try {
    verifyResult = await compactVerify(review.sig, verifyKey);
  } catch (err) {
    throw new Error(`Review signature verification failed: ${String(err)}`);
  }

  const signedPayload = new TextDecoder().decode(verifyResult.payload);
  const expectedPayload = new TextDecoder().decode(canonicalReviewBytes(review));

  if (signedPayload !== expectedPayload) {
    throw new Error("Review payload mismatch: signed body does not match review fields");
  }

  return true;
}

// ---------------------------------------------------------------------------
// Aggregate computation
// ---------------------------------------------------------------------------

/**
 * Compute a weighted review aggregate from a list of reviews.
 *
 * Weight rules:
 *   actions_count >= 5 AND not disputed: 1.0
 *   actions_count in [1,4] AND not disputed: 0.5
 *   actions_count = 0 OR disputed: 0.0 (excluded from weighted average)
 *
 * Recency weighting: within each weight class, more recent reviews count
 * slightly more (exponential decay with half-life 90 days).
 */
function computeAggregate(
  capUrn: string,
  reviews: Review[],
  disputedDids: Set<string>
): ReviewAggregate {
  if (reviews.length === 0) {
    return {
      cap_urn: capUrn,
      weighted_rating: 1,
      raw_rating: 1,
      total_reviews: 0,
      full_weight_reviews: 0,
      dimensions: { correctness: 1, speed: 1, doc_clarity: 1, error_handling: 1 },
    };
  }

  const now = Math.floor(Date.now() / 1000);
  const halfLifeSec = 90 * 24 * 3600; // 90-day recency half-life

  let weightedSum = 0;
  let totalWeight = 0;
  let rawSum = 0;
  let fullWeightCount = 0;
  let latestTs = 0;

  const dimSums = { correctness: 0, speed: 0, doc_clarity: 0, error_handling: 0 };
  let dimCount = 0;

  for (const review of reviews) {
    const isDisputed = disputedDids.has(review.reviewer_did);
    const baseWeight =
      isDisputed || review.actions_count === 0
        ? 0
        : review.actions_count >= 5
        ? 1.0
        : 0.5;

    if (baseWeight > 0) {
      // Recency factor: exp decay
      const ageSeconds = Math.max(0, now - review.ts);
      const recencyFactor = Math.exp((-ageSeconds * Math.LN2) / halfLifeSec);
      const w = baseWeight * recencyFactor;

      weightedSum += review.rating * w;
      totalWeight += w;

      if (baseWeight === 1.0) fullWeightCount++;
    }

    rawSum += review.rating;

    dimSums.correctness += review.dimensions.correctness;
    dimSums.speed += review.dimensions.speed;
    dimSums.doc_clarity += review.dimensions.doc_clarity;
    dimSums.error_handling += review.dimensions.error_handling;
    dimCount++;

    if (review.ts > latestTs) latestTs = review.ts;
  }

  const weightedRating =
    totalWeight > 0 ? Math.max(1, Math.min(5, weightedSum / totalWeight)) : 1;
  const rawRating = reviews.length > 0 ? rawSum / reviews.length : 1;
  const n = Math.max(1, dimCount);

  return {
    cap_urn: capUrn,
    weighted_rating: weightedRating,
    raw_rating: rawRating,
    total_reviews: reviews.length,
    full_weight_reviews: fullWeightCount,
    dimensions: {
      correctness: dimSums.correctness / n,
      speed: dimSums.speed / n,
      doc_clarity: dimSums.doc_clarity / n,
      error_handling: dimSums.error_handling / n,
    },
    ...(latestTs > 0
      ? { latest_review_at: new Date(latestTs * 1000).toISOString() }
      : {}),
  };
}

// ---------------------------------------------------------------------------
// Clear log (for tests)
// ---------------------------------------------------------------------------

/** Reset the in-memory review log. Only use in tests. */
export function _clearReviewLog(): void {
  _reviewLog.splice(0, _reviewLog.length);
}
