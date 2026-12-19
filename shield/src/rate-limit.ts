/**
 * @stoa/shield — Token-bucket rate limiter.
 *
 * Per-(cap_pattern, agent_did) buckets.
 * In-memory store; swap with a Redis/Durable Object backend for multi-instance.
 *
 * The token-bucket algorithm:
 * - Each bucket holds up to `capacity` tokens (= rate limit count).
 * - Tokens refill at a rate of `capacity / window_ms` tokens per ms.
 * - Each allowed request consumes 1 token.
 * - When the bucket is empty the request is rate-limited.
 */

import type { RateLimitWindow, ParsedRateLimit } from "./types.js";

// ---------------------------------------------------------------------------
// Rate string parser
// ---------------------------------------------------------------------------

const WINDOW_MS: Record<RateLimitWindow, number> = {
  minute: 60_000,
  hour: 3_600_000,
  day: 86_400_000,
};

/**
 * Parse a rate limit string like `"100/hour"` into a structured object.
 */
export function parseRateLimit(rate: string): ParsedRateLimit {
  const match = /^(\d+)\/(minute|hour|day)$/.exec(rate);
  if (!match) throw new Error(`Invalid rate limit string: '${rate}'`);
  const count = parseInt(match[1] ?? "0", 10);
  const window = match[2] as RateLimitWindow;
  return { count, window, window_ms: WINDOW_MS[window] };
}

// ---------------------------------------------------------------------------
// Bucket state
// ---------------------------------------------------------------------------

interface Bucket {
  tokens: number;
  capacity: number;
  refill_rate_per_ms: number;
  last_refill_ms: number;
}

// ---------------------------------------------------------------------------
// RateLimiter
// ---------------------------------------------------------------------------

/**
 * Token-bucket rate limiter.
 *
 * @example
 * const limiter = new RateLimiter();
 *
 * // Check whether a cap invocation is within the allowed rate.
 * const allowed = limiter.check({
 *   cap_pattern: "urn:stoa:cap:vext.code.review@*",
 *   agent_did: "did:web:hive.vext.ai",
 *   rate: "100/hour",
 * });
 * if (!allowed) { ... deny ... }
 */
export class RateLimiter {
  private readonly buckets = new Map<string, Bucket>();

  /**
   * Check whether the given invocation is within the allowed rate.
   *
   * Returns `true` (allowed) or `false` (rate-limited).
   * Consuming a token on allow is the intended behaviour — callers that want
   * to peek without consuming should use `peek()`.
   */
  check(opts: {
    cap_pattern: string;
    agent_did?: string;
    rate: string;
    now_ms?: number;
  }): boolean {
    const { cap_pattern, agent_did = "anonymous", rate, now_ms = Date.now() } = opts;
    const key = `${cap_pattern}::${agent_did}`;
    const parsed = parseRateLimit(rate);
    const bucket = this.getOrCreate(key, parsed, now_ms);
    this.refill(bucket, now_ms);
    if (bucket.tokens >= 1) {
      bucket.tokens -= 1;
      return true;
    }
    return false;
  }

  /**
   * Peek at remaining tokens without consuming any.
   * Returns the current token count (may be fractional before floor).
   */
  peek(opts: { cap_pattern: string; agent_did?: string; rate: string; now_ms?: number }): number {
    const { cap_pattern, agent_did = "anonymous", rate, now_ms = Date.now() } = opts;
    const key = `${cap_pattern}::${agent_did}`;
    const parsed = parseRateLimit(rate);
    const bucket = this.getOrCreate(key, parsed, now_ms);
    this.refill(bucket, now_ms);
    return Math.floor(bucket.tokens);
  }

  /** Reset all buckets (useful in tests). */
  reset(): void {
    this.buckets.clear();
  }

  /** Reset the bucket for a specific (cap_pattern, agent_did) pair. */
  resetKey(cap_pattern: string, agent_did = "anonymous"): void {
    this.buckets.delete(`${cap_pattern}::${agent_did}`);
  }

  // -------------------------------------------------------------------------

  private getOrCreate(key: string, parsed: ParsedRateLimit, now_ms: number): Bucket {
    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = {
        tokens: parsed.count,
        capacity: parsed.count,
        refill_rate_per_ms: parsed.count / parsed.window_ms,
        last_refill_ms: now_ms,
      };
      this.buckets.set(key, bucket);
    }
    return bucket;
  }

  private refill(bucket: Bucket, now_ms: number): void {
    const elapsed = now_ms - bucket.last_refill_ms;
    if (elapsed <= 0) return;
    bucket.tokens = Math.min(
      bucket.capacity,
      bucket.tokens + elapsed * bucket.refill_rate_per_ms
    );
    bucket.last_refill_ms = now_ms;
  }
}
