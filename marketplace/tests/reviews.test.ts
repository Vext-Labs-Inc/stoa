/**
 * @stoa/marketplace — reviews tests
 *
 * Tests: submit 5 reviews from different agents, aggregate weights correctly,
 * tamper detection, disputed agent down-weighting.
 */

import { describe, it, expect, beforeEach } from "vitest";
import { generateKeyPair, exportJWK } from "jose";
import {
  submitReview,
  getReviews,
  verifyReview,
  _clearReviewLog,
} from "../src/reviews.js";
import type { Review } from "../src/types.js";

const CAP_URN = "urn:stoa:cap:calcom.schedule.create@1.0.0";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function makeReview(overrides: Partial<Review> = {}): Review {
  return {
    reviewer_did: "did:web:hive.vext.ai",
    cap_urn: CAP_URN,
    rating: 5,
    dimensions: { correctness: 5, speed: 5, doc_clarity: 5, error_handling: 5 },
    actions_count: 10,
    ts: Math.floor(Date.now() / 1000),
    ...overrides,
  };
}

beforeEach(() => {
  _clearReviewLog();
});

// ---------------------------------------------------------------------------
// submitReview
// ---------------------------------------------------------------------------

describe("submitReview()", () => {
  it("signs the review and returns it with a sig field", async () => {
    const { privateKey } = await generateKeyPair("ES256");
    const review = makeReview();
    const submitted = await submitReview(review, privateKey);
    expect(submitted.sig).toBeDefined();
    expect(typeof submitted.sig).toBe("string");
    const parts = submitted.sig!.split(".");
    expect(parts).toHaveLength(3);
  });

  it("appends the review to the log", async () => {
    const { privateKey } = await generateKeyPair("ES256");
    await submitReview(makeReview(), privateKey);
    const { reviews } = await getReviews(CAP_URN);
    expect(reviews).toHaveLength(1);
  });

  it("rejects a review with a rating out of range", async () => {
    const { privateKey } = await generateKeyPair("ES256");
    const bad = makeReview({ rating: 6 });
    await expect(submitReview(bad, privateKey)).rejects.toThrow("Invalid review");
  });

  it("rejects a review for an invalid cap_urn", async () => {
    const { privateKey } = await generateKeyPair("ES256");
    const bad = makeReview({ cap_urn: "not-a-valid-urn" });
    await expect(submitReview(bad, privateKey)).rejects.toThrow("Invalid review");
  });
});

// ---------------------------------------------------------------------------
// Review aggregate weighting
// ---------------------------------------------------------------------------

describe("getReviews() — aggregate weighting", () => {
  it("5 reviews from experienced agents (actions >= 5) get full weight", async () => {
    const { privateKey } = await generateKeyPair("ES256");

    const reviews = [
      makeReview({ reviewer_did: "did:web:agent-1.ai", rating: 5, actions_count: 10 }),
      makeReview({ reviewer_did: "did:web:agent-2.ai", rating: 4, actions_count: 20 }),
      makeReview({ reviewer_did: "did:web:agent-3.ai", rating: 5, actions_count: 50 }),
      makeReview({ reviewer_did: "did:web:agent-4.ai", rating: 3, actions_count: 7 }),
      makeReview({ reviewer_did: "did:web:agent-5.ai", rating: 4, actions_count: 100 }),
    ];

    for (const r of reviews) await submitReview(r, privateKey);

    const { aggregate } = await getReviews(CAP_URN);
    expect(aggregate.total_reviews).toBe(5);
    expect(aggregate.full_weight_reviews).toBe(5);
    // All 5 reviews have full weight; weighted rating should be close to raw average
    const expectedRaw = (5 + 4 + 5 + 3 + 4) / 5;
    expect(aggregate.raw_rating).toBeCloseTo(expectedRaw, 1);
    // Weighted should also be close (recency decay is negligible for just-submitted reviews)
    expect(aggregate.weighted_rating).toBeGreaterThan(3.5);
    expect(aggregate.weighted_rating).toBeLessThanOrEqual(5);
  });

  it("new agents (actions_count in [1,4]) get 0.5x weight", async () => {
    const { privateKey } = await generateKeyPair("ES256");

    // One experienced 5-star review
    await submitReview(
      makeReview({ reviewer_did: "did:web:expert.ai", rating: 5, actions_count: 100 }),
      privateKey
    );
    // One new-agent 1-star review (should pull less)
    await submitReview(
      makeReview({ reviewer_did: "did:web:newbie.ai", rating: 1, actions_count: 2 }),
      privateKey
    );

    const { aggregate } = await getReviews(CAP_URN);
    // Weighted rating should be > 3 (new agent's 1-star gets only 0.5x weight vs expert's 1x)
    // raw would be (5+1)/2 = 3; weighted should be closer to 5 because expert has more influence
    expect(aggregate.weighted_rating).toBeGreaterThan(3.0);
    expect(aggregate.full_weight_reviews).toBe(1);
  });

  it("agents with 0 actions get zero weight and don't affect the aggregate", async () => {
    const { privateKey } = await generateKeyPair("ES256");

    // Submit one genuine high-rating review
    await submitReview(
      makeReview({ reviewer_did: "did:web:real.ai", rating: 5, actions_count: 50 }),
      privateKey
    );

    // Submit ten 1-star shill reviews with actions_count=0 (never used the cap)
    for (let i = 0; i < 10; i++) {
      await submitReview(
        makeReview({ reviewer_did: `did:web:shill-${i}.ai`, rating: 1, actions_count: 0 }),
        privateKey
      );
    }

    const { aggregate } = await getReviews(CAP_URN);
    expect(aggregate.total_reviews).toBe(11);
    // Shill reviews have 0 weight — weighted rating should still be 5.0
    expect(aggregate.weighted_rating).toBeCloseTo(5.0, 1);
  });

  it("disputed agents get zero weight", async () => {
    const { privateKey } = await generateKeyPair("ES256");

    await submitReview(
      makeReview({ reviewer_did: "did:web:good.ai", rating: 5, actions_count: 20 }),
      privateKey
    );
    await submitReview(
      makeReview({ reviewer_did: "did:web:bad-actor.ai", rating: 1, actions_count: 50 }),
      privateKey
    );

    const disputedDids = new Set(["did:web:bad-actor.ai"]);
    const { aggregate } = await getReviews(CAP_URN, { disputed_dids: disputedDids });

    // bad-actor's 1-star should not count
    expect(aggregate.weighted_rating).toBeCloseTo(5.0, 1);
  });

  it("returns zero-reviews aggregate for an unknown cap", async () => {
    const { aggregate } = await getReviews("urn:stoa:cap:unknown.cap@1.0.0");
    expect(aggregate.total_reviews).toBe(0);
    expect(aggregate.weighted_rating).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// verifyReview — tamper detection
// ---------------------------------------------------------------------------

describe("verifyReview()", () => {
  it("returns true for a correctly signed review", async () => {
    const { privateKey, publicKey } = await generateKeyPair("ES256");
    const submitted = await submitReview(makeReview(), privateKey);
    const jwk = await exportJWK(publicKey);
    const result = await verifyReview(submitted, { verifierJwk: jwk });
    expect(result).toBe(true);
  });

  it("throws when the rating is modified after signing", async () => {
    const { privateKey, publicKey } = await generateKeyPair("ES256");
    const submitted = await submitReview(makeReview({ rating: 5 }), privateKey);
    const tampered: Review = { ...submitted, rating: 1 };
    const jwk = await exportJWK(publicKey);

    await expect(verifyReview(tampered, { verifierJwk: jwk })).rejects.toThrow(
      "payload mismatch"
    );
  });

  it("throws when the reviewer_did is changed after signing", async () => {
    const { privateKey, publicKey } = await generateKeyPair("ES256");
    const submitted = await submitReview(makeReview(), privateKey);
    const tampered: Review = { ...submitted, reviewer_did: "did:web:evil-hive.ai" };
    const jwk = await exportJWK(publicKey);

    await expect(verifyReview(tampered, { verifierJwk: jwk })).rejects.toThrow(
      "payload mismatch"
    );
  });

  it("throws when verified with the wrong public key", async () => {
    const { privateKey: signerKey } = await generateKeyPair("ES256");
    const { publicKey: wrongKey } = await generateKeyPair("ES256");
    const submitted = await submitReview(makeReview(), signerKey);
    const wrongJwk = await exportJWK(wrongKey);

    await expect(verifyReview(submitted, { verifierJwk: wrongJwk })).rejects.toThrow(
      "signature verification failed"
    );
  });

  it("throws when review has no sig", async () => {
    const { publicKey } = await generateKeyPair("ES256");
    const unsigned = makeReview();
    const jwk = await exportJWK(publicKey);

    await expect(verifyReview(unsigned, { verifierJwk: jwk })).rejects.toThrow(
      "no signature"
    );
  });
});

// ---------------------------------------------------------------------------
// Pagination / filtering
// ---------------------------------------------------------------------------

describe("getReviews() — options", () => {
  it("respects limit", async () => {
    const { privateKey } = await generateKeyPair("ES256");
    for (let i = 0; i < 10; i++) {
      await submitReview(
        makeReview({ reviewer_did: `did:web:agent-${i}.ai`, actions_count: 10 }),
        privateKey
      );
    }
    const { reviews } = await getReviews(CAP_URN, { limit: 3 });
    expect(reviews).toHaveLength(3);
  });

  it("respects since timestamp", async () => {
    const { privateKey } = await generateKeyPair("ES256");
    const oldTs = Math.floor(Date.now() / 1000) - 3600;
    const newTs = Math.floor(Date.now() / 1000);

    await submitReview(
      makeReview({ reviewer_did: "did:web:old.ai", ts: oldTs }),
      privateKey
    );
    await submitReview(
      makeReview({ reviewer_did: "did:web:new.ai", ts: newTs }),
      privateKey
    );

    const { reviews } = await getReviews(CAP_URN, { since: oldTs });
    // since is exclusive — only reviews with ts > oldTs
    expect(reviews).toHaveLength(1);
    expect(reviews[0]!.reviewer_did).toBe("did:web:new.ai");
  });
});
