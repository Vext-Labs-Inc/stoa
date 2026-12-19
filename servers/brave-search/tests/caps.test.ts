/**
 * tests/caps.test.ts — Unit tests for @stoa/server-brave-search capability handlers.
 * All tests use the stub client (no API key) for deterministic results.
 */

import { describe, it, expect, beforeAll } from "vitest";
import {
  braveSearchWeb,
  braveSearchNews,
  braveSearchImages,
  braveSearchVideos,
  braveSearchSummarizer,
} from "../src/caps";
import { BraveSearchClient } from "../src/brave_client";

beforeAll(() => {
  if (typeof globalThis.crypto === "undefined") {
    const { webcrypto } = require("crypto");
    (globalThis as Record<string, unknown>).crypto = webcrypto;
  }
});

// Stub client — no API key → always returns mock results
const stubClient = new BraveSearchClient(undefined);

// ---------------------------------------------------------------------------
// brave_search.web
// ---------------------------------------------------------------------------

describe("braveSearchWeb", () => {
  it("returns stub results with is_stub=true", async () => {
    const result = await braveSearchWeb({ query: "stoa agent protocol" }, stubClient);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.output["is_stub"]).toBe(true);
    const results = result.output["results"] as unknown[];
    expect(results.length).toBeGreaterThan(0);
  });

  it("returns result objects with url, title, snippet", async () => {
    const result = await braveSearchWeb({ query: "cloudflare workers" }, stubClient);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const first = (result.output["results"] as Array<Record<string, unknown>>)[0]!;
    expect(typeof first["url"]).toBe("string");
    expect(typeof first["title"]).toBe("string");
    expect(typeof first["snippet"]).toBe("string");
  });

  it("respects count parameter", async () => {
    const result = await braveSearchWeb({ query: "test", count: 3 }, stubClient);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const results = result.output["results"] as unknown[];
    expect(results.length).toBeLessThanOrEqual(3);
  });

  it("returns validation_failed for empty query", async () => {
    const result = await braveSearchWeb({ query: "" }, stubClient);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("validation_failed");
  });

  it("returns validation_failed for out-of-range count", async () => {
    const result = await braveSearchWeb({ query: "test", count: 100 }, stubClient);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("validation_failed");
  });

  it("includes stub warning in side channel", async () => {
    const result = await braveSearchWeb({ query: "test" }, stubClient);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.warnings).toBeDefined();
    expect(result.warnings?.[0]?.code).toBe("stub_mode");
  });
});

// ---------------------------------------------------------------------------
// brave_search.news
// ---------------------------------------------------------------------------

describe("braveSearchNews", () => {
  it("returns articles with publish_date", async () => {
    const result = await braveSearchNews({ query: "AI agents 2026" }, stubClient);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const articles = result.output["articles"] as Array<Record<string, unknown>>;
    expect(articles.length).toBeGreaterThan(0);
    expect(typeof articles[0]!["publish_date"]).toBe("string");
  });

  it("returns validation_failed for missing query", async () => {
    const result = await braveSearchNews({}, stubClient);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("validation_failed");
  });
});

// ---------------------------------------------------------------------------
// brave_search.images
// ---------------------------------------------------------------------------

describe("braveSearchImages", () => {
  it("returns images with thumbnail", async () => {
    const result = await braveSearchImages({ query: "stoa colonnade" }, stubClient);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const images = result.output["images"] as Array<Record<string, unknown>>;
    expect(images.length).toBeGreaterThan(0);
    expect(typeof images[0]!["thumbnail"]).toBe("string");
    expect(typeof images[0]!["url"]).toBe("string");
  });
});

// ---------------------------------------------------------------------------
// brave_search.videos
// ---------------------------------------------------------------------------

describe("braveSearchVideos", () => {
  it("returns videos with duration", async () => {
    const result = await braveSearchVideos({ query: "MCP protocol explained" }, stubClient);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const videos = result.output["videos"] as Array<Record<string, unknown>>;
    expect(videos.length).toBeGreaterThan(0);
    expect(typeof videos[0]!["url"]).toBe("string");
    expect(typeof videos[0]!["duration"]).toBe("string");
  });
});

// ---------------------------------------------------------------------------
// brave_search.summarizer
// ---------------------------------------------------------------------------

describe("braveSearchSummarizer", () => {
  it("returns a summary string and sources array", async () => {
    const result = await braveSearchSummarizer({ query: "what is Stoa" }, stubClient);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(typeof result.output["summary"]).toBe("string");
    expect((result.output["summary"] as string).length).toBeGreaterThan(0);
    expect(Array.isArray(result.output["sources"])).toBe(true);
  });

  it("returns validation_failed for empty query", async () => {
    const result = await braveSearchSummarizer({ query: "   " }, stubClient);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("validation_failed");
  });

  it("mock summary includes the query text", async () => {
    const result = await braveSearchSummarizer({ query: "uniqueXyz123" }, stubClient);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const summary = result.output["summary"] as string;
    expect(summary).toContain("uniqueXyz123");
  });
});

// ---------------------------------------------------------------------------
// Error code mapping (via mock that simulates API errors)
// ---------------------------------------------------------------------------

describe("Brave error code mapping", () => {
  it("maps unauthenticated error correctly", async () => {
    // Create a mock that always returns unauthenticated
    const failClient = {
      isStub: false,
      webSearch: async () => ({ ok: false as const, error: { code: "unauthenticated" as const, remediation: "auth-refresh" as const } }),
      newsSearch: async () => ({ ok: false as const, error: { code: "unauthenticated" as const, remediation: "auth-refresh" as const } }),
      imageSearch: async () => ({ ok: false as const, error: { code: "unauthenticated" as const, remediation: "auth-refresh" as const } }),
      videoSearch: async () => ({ ok: false as const, error: { code: "unauthenticated" as const, remediation: "auth-refresh" as const } }),
      summarize: async () => ({ ok: false as const, error: { code: "unauthenticated" as const, remediation: "auth-refresh" as const } }),
    } as unknown as BraveSearchClient;

    const result = await braveSearchWeb({ query: "test" }, failClient);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("unauthenticated");
    expect(result.error.remediation.hint).toBe("auth-refresh");
  });

  it("maps rate_limited error with retry_after_ms", async () => {
    const failClient = {
      isStub: false,
      webSearch: async () => ({
        ok: false as const,
        error: { code: "rate_limited" as const, remediation: "backoff" as const, retry_after_ms: 30000 },
      }),
    } as unknown as BraveSearchClient;

    const result = await braveSearchWeb({ query: "test" }, failClient);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("rate_limited");
    expect(result.error.remediation.retry_after_ms).toBe(30000);
  });
});
