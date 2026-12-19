/**
 * caps.ts — Brave Search capability handlers for @stoa/server-brave-search.
 *
 * Wraps the BraveSearchClient with Stoa/1 error code mapping:
 *   401/403 → "unauthenticated" / "auth-refresh"
 *   429     → "rate_limited"   / "backoff"
 *   5xx     → "service_unavailable" / "backoff"
 *
 * Falls back to deterministic mock results when BRAVE_SEARCH_API_KEY is absent.
 *
 * Caps:
 *   urn:stoa:cap:brave_search.web@1.0.0
 *   urn:stoa:cap:brave_search.news@1.0.0
 *   urn:stoa:cap:brave_search.images@1.0.0
 *   urn:stoa:cap:brave_search.videos@1.0.0
 *   urn:stoa:cap:brave_search.summarizer@1.0.0
 */

import { sha256Hex } from "./hash";
import { BraveSearchClient, BraveError } from "./brave_client";

// ---------------------------------------------------------------------------
// Shared adapter result types
// ---------------------------------------------------------------------------

export interface AdapterSuccess {
  ok: true;
  output: Record<string, unknown>;
  inputHash: string;
  outputHash: string;
  cost?: { actual_cents: number; breakdown: Array<{ kind: string; amount_cents: number }> };
  side_effects?: Array<{ kind: string; when?: string; undo?: string; undo_args?: Record<string, unknown> }>;
  warnings?: Array<{ code: string; message?: string }>;
}

export interface AdapterFailure {
  ok: false;
  error: {
    code: string;
    message: string;
    remediation: {
      hint: string;
      next_capability?: string;
      retry_after_ms: number | null;
      compose_hint: string | null;
    };
    details?: Record<string, unknown>;
  };
}

export type AdapterResult = AdapterSuccess | AdapterFailure;
export type AdapterFn = (input: Record<string, unknown>, client: BraveSearchClient) => Promise<AdapterResult>;

// ---------------------------------------------------------------------------
// Error helpers
// ---------------------------------------------------------------------------

function validationFailed(msg: string): AdapterFailure {
  return {
    ok: false,
    error: {
      code: "validation_failed",
      message: msg,
      remediation: { hint: "fix-input-and-retry", retry_after_ms: null, compose_hint: null },
    },
  };
}

function fromBraveError(err: BraveError): AdapterFailure {
  if (err.code === "unauthenticated") {
    return {
      ok: false,
      error: {
        code: "unauthenticated",
        message: "Brave Search API authentication failed. Check BRAVE_SEARCH_API_KEY.",
        remediation: { hint: "auth-refresh", retry_after_ms: null, compose_hint: "Set BRAVE_SEARCH_API_KEY env var" },
      },
    };
  }
  if (err.code === "rate_limited") {
    return {
      ok: false,
      error: {
        code: "rate_limited",
        message: "Brave Search API rate limit exceeded.",
        remediation: {
          hint: "backoff",
          retry_after_ms: err.retry_after_ms,
          compose_hint: `Wait ${Math.ceil(err.retry_after_ms / 1000)}s before retrying`,
        },
      },
    };
  }
  if (err.code === "service_unavailable") {
    return {
      ok: false,
      error: {
        code: "service_unavailable",
        message: "Brave Search API is temporarily unavailable.",
        remediation: {
          hint: "backoff",
          retry_after_ms: err.retry_after_ms,
          compose_hint: `Wait ${Math.ceil(err.retry_after_ms / 1000)}s before retrying`,
        },
      },
    };
  }
  return {
    ok: false,
    error: {
      code: "api_error",
      message: `Brave Search API error: ${"message" in err ? err.message : err.code}`,
      remediation: { hint: "retry", retry_after_ms: 5000, compose_hint: null },
    },
  };
}

// ---------------------------------------------------------------------------
// Stub warning helper
// ---------------------------------------------------------------------------

function stubWarning(): Array<{ code: string; message: string }> {
  return [{ code: "stub_mode", message: "BRAVE_SEARCH_API_KEY not set — returning mock results. Set the key for real search." }];
}

// ---------------------------------------------------------------------------
// Cap: brave_search.web
// ---------------------------------------------------------------------------

export async function braveSearchWeb(
  input: Record<string, unknown>,
  client: BraveSearchClient,
): Promise<AdapterResult> {
  const query = input["query"];
  const count = (input["count"] as number | undefined) ?? 10;
  const offset = (input["offset"] as number | undefined) ?? 0;
  const country = input["country"] as string | undefined;
  const lang = input["lang"] as string | undefined;

  if (typeof query !== "string" || !query.trim()) {
    return validationFailed("input.query must be a non-empty string");
  }
  if (typeof count !== "number" || count < 1 || count > 20) {
    return validationFailed("input.count must be between 1 and 20");
  }

  const result = await client.webSearch(query, count, offset, country, lang);
  if (!result.ok) return fromBraveError(result.error);

  const output: Record<string, unknown> = {
    query,
    results: result.data,
    count: result.data.length,
    offset,
    is_stub: client.isStub,
  };
  const inputHash = await sha256Hex(input);
  const outputHash = await sha256Hex(output);
  return {
    ok: true,
    output,
    inputHash,
    outputHash,
    cost: { actual_cents: 0, breakdown: [{ kind: "stoa.runtime", amount_cents: 0 }] },
    side_effects: [{ kind: "read" }],
    ...(client.isStub ? { warnings: stubWarning() } : {}),
  };
}

// ---------------------------------------------------------------------------
// Cap: brave_search.news
// ---------------------------------------------------------------------------

export async function braveSearchNews(
  input: Record<string, unknown>,
  client: BraveSearchClient,
): Promise<AdapterResult> {
  const query = input["query"];
  const count = (input["count"] as number | undefined) ?? 10;
  const country = input["country"] as string | undefined;

  if (typeof query !== "string" || !query.trim()) {
    return validationFailed("input.query must be a non-empty string");
  }

  const result = await client.newsSearch(query, count, country);
  if (!result.ok) return fromBraveError(result.error);

  const output: Record<string, unknown> = {
    query,
    articles: result.data,
    count: result.data.length,
    is_stub: client.isStub,
  };
  const inputHash = await sha256Hex(input);
  const outputHash = await sha256Hex(output);
  return {
    ok: true,
    output,
    inputHash,
    outputHash,
    cost: { actual_cents: 0, breakdown: [{ kind: "stoa.runtime", amount_cents: 0 }] },
    side_effects: [{ kind: "read" }],
    ...(client.isStub ? { warnings: stubWarning() } : {}),
  };
}

// ---------------------------------------------------------------------------
// Cap: brave_search.images
// ---------------------------------------------------------------------------

export async function braveSearchImages(
  input: Record<string, unknown>,
  client: BraveSearchClient,
): Promise<AdapterResult> {
  const query = input["query"];
  const count = (input["count"] as number | undefined) ?? 10;
  const country = input["country"] as string | undefined;

  if (typeof query !== "string" || !query.trim()) {
    return validationFailed("input.query must be a non-empty string");
  }

  const result = await client.imageSearch(query, count, country);
  if (!result.ok) return fromBraveError(result.error);

  const output: Record<string, unknown> = {
    query,
    images: result.data,
    count: result.data.length,
    is_stub: client.isStub,
  };
  const inputHash = await sha256Hex(input);
  const outputHash = await sha256Hex(output);
  return {
    ok: true,
    output,
    inputHash,
    outputHash,
    cost: { actual_cents: 0, breakdown: [{ kind: "stoa.runtime", amount_cents: 0 }] },
    side_effects: [{ kind: "read" }],
    ...(client.isStub ? { warnings: stubWarning() } : {}),
  };
}

// ---------------------------------------------------------------------------
// Cap: brave_search.videos
// ---------------------------------------------------------------------------

export async function braveSearchVideos(
  input: Record<string, unknown>,
  client: BraveSearchClient,
): Promise<AdapterResult> {
  const query = input["query"];
  const count = (input["count"] as number | undefined) ?? 10;
  const country = input["country"] as string | undefined;

  if (typeof query !== "string" || !query.trim()) {
    return validationFailed("input.query must be a non-empty string");
  }

  const result = await client.videoSearch(query, count, country);
  if (!result.ok) return fromBraveError(result.error);

  const output: Record<string, unknown> = {
    query,
    videos: result.data,
    count: result.data.length,
    is_stub: client.isStub,
  };
  const inputHash = await sha256Hex(input);
  const outputHash = await sha256Hex(output);
  return {
    ok: true,
    output,
    inputHash,
    outputHash,
    cost: { actual_cents: 0, breakdown: [{ kind: "stoa.runtime", amount_cents: 0 }] },
    side_effects: [{ kind: "read" }],
    ...(client.isStub ? { warnings: stubWarning() } : {}),
  };
}

// ---------------------------------------------------------------------------
// Cap: brave_search.summarizer
// ---------------------------------------------------------------------------

export async function braveSearchSummarizer(
  input: Record<string, unknown>,
  client: BraveSearchClient,
): Promise<AdapterResult> {
  const query = input["query"];
  const count = (input["count"] as number | undefined) ?? 5;

  if (typeof query !== "string" || !query.trim()) {
    return validationFailed("input.query must be a non-empty string");
  }

  const result = await client.summarize(query, count);
  if (!result.ok) return fromBraveError(result.error);

  const output: Record<string, unknown> = {
    query,
    summary: result.data.summary,
    sources: result.data.sources,
    source_count: result.data.sources.length,
    is_stub: client.isStub,
  };
  const inputHash = await sha256Hex(input);
  const outputHash = await sha256Hex(output);
  return {
    ok: true,
    output,
    inputHash,
    outputHash,
    cost: { actual_cents: 0, breakdown: [{ kind: "stoa.runtime", amount_cents: 0 }] },
    side_effects: [{ kind: "read" }],
    ...(client.isStub ? { warnings: stubWarning() } : {}),
  };
}

// ---------------------------------------------------------------------------
// Cap registry
// ---------------------------------------------------------------------------

export const CAP_HANDLERS: Record<string, AdapterFn> = {
  "urn:stoa:cap:brave_search.web@1.0.0": braveSearchWeb,
  "urn:stoa:cap:brave_search.news@1.0.0": braveSearchNews,
  "urn:stoa:cap:brave_search.images@1.0.0": braveSearchImages,
  "urn:stoa:cap:brave_search.videos@1.0.0": braveSearchVideos,
  "urn:stoa:cap:brave_search.summarizer@1.0.0": braveSearchSummarizer,
};

export function lookupCap(capUrn: string): AdapterFn | null {
  if (CAP_HANDLERS[capUrn]) return CAP_HANDLERS[capUrn] ?? null;
  const base = capUrn.replace(/@[^@]+$/, "");
  return CAP_HANDLERS[base] ?? null;
}

export function listCaps(): string[] {
  return Object.keys(CAP_HANDLERS);
}
