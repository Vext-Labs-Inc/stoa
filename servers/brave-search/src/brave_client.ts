/**
 * brave_client.ts — Brave Search API HTTP client for @stoa/server-brave-search.
 *
 * If BRAVE_SEARCH_API_KEY is absent, all methods fall back to deterministic
 * mock results so the server is always testable without a real API key.
 *
 * Brave Search API docs: https://api.search.brave.com/
 *
 * Error code mapping:
 *   401/403  → "unauthenticated" / hint: "auth-refresh"
 *   429      → "rate_limited"   / hint: "backoff"
 *   5xx      → "service_unavailable" / hint: "backoff"
 */

export interface BraveWebResult {
  url: string;
  title: string;
  snippet: string;
  published_date?: string;
  source?: string;
}

export interface BraveNewsResult {
  url: string;
  title: string;
  snippet: string;
  publish_date: string;
  source?: string;
  thumbnail?: string;
}

export interface BraveImageResult {
  url: string;
  title: string;
  thumbnail: string;
  source: string;
  width?: number;
  height?: number;
}

export interface BraveVideoResult {
  url: string;
  title: string;
  description?: string;
  publish_date?: string;
  thumbnail?: string;
  duration?: string;
  source?: string;
}

export type BraveError =
  | { code: "unauthenticated"; remediation: "auth-refresh" }
  | { code: "rate_limited"; remediation: "backoff"; retry_after_ms: number }
  | { code: "service_unavailable"; remediation: "backoff"; retry_after_ms: number }
  | { code: "api_error"; message: string };

export type BraveResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: BraveError };

const BRAVE_API_BASE = "https://api.search.brave.com/res/v1";

// ---------------------------------------------------------------------------
// Mock data (deterministic — same query always returns same results)
// ---------------------------------------------------------------------------

function mockWebResults(query: string, count: number): BraveWebResult[] {
  return Array.from({ length: Math.min(count, 5) }, (_, i) => ({
    url: `https://example.com/search/${encodeURIComponent(query)}/${i + 1}`,
    title: `${query} — Result ${i + 1}`,
    snippet: `This is a mock result for the query "${query}". In production, set BRAVE_SEARCH_API_KEY.`,
    published_date: new Date(Date.now() - i * 86400000).toISOString(),
    source: "mock.example.com",
  }));
}

function mockNewsResults(query: string, count: number): BraveNewsResult[] {
  return Array.from({ length: Math.min(count, 5) }, (_, i) => ({
    url: `https://news.example.com/${encodeURIComponent(query)}/${i + 1}`,
    title: `News: ${query} Update ${i + 1}`,
    snippet: `Mock news snippet for "${query}". Set BRAVE_SEARCH_API_KEY for real results.`,
    publish_date: new Date(Date.now() - i * 3600000).toISOString(),
    source: "mock-news.example.com",
  }));
}

function mockImageResults(query: string, count: number): BraveImageResult[] {
  return Array.from({ length: Math.min(count, 5) }, (_, i) => ({
    url: `https://images.example.com/${encodeURIComponent(query)}-${i + 1}.jpg`,
    title: `Image: ${query} #${i + 1}`,
    thumbnail: `https://thumb.example.com/${encodeURIComponent(query)}-${i + 1}.jpg`,
    source: "images.example.com",
    width: 1920,
    height: 1080,
  }));
}

function mockVideoResults(query: string, count: number): BraveVideoResult[] {
  return Array.from({ length: Math.min(count, 5) }, (_, i) => ({
    url: `https://video.example.com/${encodeURIComponent(query)}/${i + 1}`,
    title: `Video: ${query} — Part ${i + 1}`,
    description: `Mock video result for "${query}".`,
    publish_date: new Date(Date.now() - i * 86400000).toISOString(),
    thumbnail: `https://thumb.example.com/video-${i + 1}.jpg`,
    duration: `${5 + i}:${String(i * 12 % 60).padStart(2, "0")}`,
    source: "video.example.com",
  }));
}

// ---------------------------------------------------------------------------
// HTTP error → Stoa error
// ---------------------------------------------------------------------------

function mapHttpError(status: number, retryAfter?: string): BraveError {
  if (status === 401 || status === 403) {
    return { code: "unauthenticated", remediation: "auth-refresh" };
  }
  if (status === 429) {
    const retryMs = retryAfter ? parseInt(retryAfter, 10) * 1000 : 60000;
    return { code: "rate_limited", remediation: "backoff", retry_after_ms: retryMs };
  }
  if (status >= 500) {
    return { code: "service_unavailable", remediation: "backoff", retry_after_ms: 30000 };
  }
  return { code: "api_error", message: `HTTP ${status}` };
}

// ---------------------------------------------------------------------------
// Client
// ---------------------------------------------------------------------------

export class BraveSearchClient {
  private apiKey: string | undefined;

  constructor(apiKey: string | undefined) {
    this.apiKey = apiKey;
  }

  get isStub(): boolean {
    return !this.apiKey;
  }

  private headers(): HeadersInit {
    return {
      "Accept": "application/json",
      "Accept-Encoding": "gzip",
      "X-Subscription-Token": this.apiKey ?? "",
    };
  }

  async webSearch(query: string, count = 10, offset = 0, country?: string, lang?: string): Promise<BraveResult<BraveWebResult[]>> {
    if (!this.apiKey) {
      return { ok: true, data: mockWebResults(query, count) };
    }
    const params = new URLSearchParams({
      q: query,
      count: String(Math.min(count, 20)),
      offset: String(offset),
      ...(country ? { country } : {}),
      ...(lang ? { search_lang: lang } : {}),
    });
    try {
      const res = await fetch(`${BRAVE_API_BASE}/web/search?${params}`, { headers: this.headers() });
      if (!res.ok) {
        return { ok: false, error: mapHttpError(res.status, res.headers.get("Retry-After") ?? undefined) };
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const json: any = await res.json();
      const results: BraveWebResult[] = (json?.web?.results ?? []).map((r: Record<string, unknown>) => ({
        url: r["url"] as string,
        title: r["title"] as string,
        snippet: r["description"] as string ?? "",
        published_date: r["page_age"] as string | undefined,
        source: r["profile"]?.["name"] as string | undefined ?? new URL(r["url"] as string).hostname,
      }));
      return { ok: true, data: results };
    } catch (e) {
      return { ok: false, error: { code: "api_error", message: (e as Error).message } };
    }
  }

  async newsSearch(query: string, count = 10, country?: string): Promise<BraveResult<BraveNewsResult[]>> {
    if (!this.apiKey) {
      return { ok: true, data: mockNewsResults(query, count) };
    }
    const params = new URLSearchParams({
      q: query,
      count: String(Math.min(count, 20)),
      ...(country ? { country } : {}),
    });
    try {
      const res = await fetch(`${BRAVE_API_BASE}/news/search?${params}`, { headers: this.headers() });
      if (!res.ok) {
        return { ok: false, error: mapHttpError(res.status, res.headers.get("Retry-After") ?? undefined) };
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const json: any = await res.json();
      const results: BraveNewsResult[] = (json?.results ?? []).map((r: Record<string, unknown>) => ({
        url: r["url"] as string,
        title: r["title"] as string,
        snippet: r["description"] as string ?? "",
        publish_date: r["age"] as string ?? new Date().toISOString(),
        source: r["meta_url"]?.["hostname"] as string | undefined,
        thumbnail: (r["thumbnail"] as Record<string, unknown> | undefined)?.["src"] as string | undefined,
      }));
      return { ok: true, data: results };
    } catch (e) {
      return { ok: false, error: { code: "api_error", message: (e as Error).message } };
    }
  }

  async imageSearch(query: string, count = 10, country?: string): Promise<BraveResult<BraveImageResult[]>> {
    if (!this.apiKey) {
      return { ok: true, data: mockImageResults(query, count) };
    }
    const params = new URLSearchParams({
      q: query,
      count: String(Math.min(count, 20)),
      ...(country ? { country } : {}),
    });
    try {
      const res = await fetch(`${BRAVE_API_BASE}/images/search?${params}`, { headers: this.headers() });
      if (!res.ok) {
        return { ok: false, error: mapHttpError(res.status, res.headers.get("Retry-After") ?? undefined) };
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const json: any = await res.json();
      const results: BraveImageResult[] = (json?.results ?? []).map((r: Record<string, unknown>) => ({
        url: (r["properties"] as Record<string, unknown>)?.["url"] as string ?? r["url"] as string,
        title: r["title"] as string,
        thumbnail: (r["thumbnail"] as Record<string, unknown>)?.["src"] as string ?? "",
        source: r["source"] as string ?? "",
        width: (r["properties"] as Record<string, unknown>)?.["width"] as number | undefined,
        height: (r["properties"] as Record<string, unknown>)?.["height"] as number | undefined,
      }));
      return { ok: true, data: results };
    } catch (e) {
      return { ok: false, error: { code: "api_error", message: (e as Error).message } };
    }
  }

  async videoSearch(query: string, count = 10, country?: string): Promise<BraveResult<BraveVideoResult[]>> {
    if (!this.apiKey) {
      return { ok: true, data: mockVideoResults(query, count) };
    }
    const params = new URLSearchParams({
      q: query,
      count: String(Math.min(count, 20)),
      ...(country ? { country } : {}),
    });
    try {
      const res = await fetch(`${BRAVE_API_BASE}/videos/search?${params}`, { headers: this.headers() });
      if (!res.ok) {
        return { ok: false, error: mapHttpError(res.status, res.headers.get("Retry-After") ?? undefined) };
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const json: any = await res.json();
      const results: BraveVideoResult[] = (json?.results ?? []).map((r: Record<string, unknown>) => ({
        url: r["url"] as string,
        title: r["title"] as string,
        description: r["description"] as string | undefined,
        publish_date: r["age"] as string | undefined,
        thumbnail: (r["thumbnail"] as Record<string, unknown>)?.["src"] as string | undefined,
        duration: (r["video"] as Record<string, unknown>)?.["duration"] as string | undefined,
        source: (r["meta_url"] as Record<string, unknown>)?.["hostname"] as string | undefined,
      }));
      return { ok: true, data: results };
    } catch (e) {
      return { ok: false, error: { code: "api_error", message: (e as Error).message } };
    }
  }

  /**
   * Summarizer: if Brave's API exposes a summarizer endpoint, use it.
   * v0 fallback: run a web search and aggregate the top snippets.
   */
  async summarize(query: string, count = 5): Promise<BraveResult<{ summary: string; sources: BraveWebResult[] }>> {
    if (!this.apiKey) {
      const sources = mockWebResults(query, count);
      const summary = `[MOCK SUMMARY] Query: "${query}". ${sources.map((r) => r.snippet).join(" ")}`;
      return { ok: true, data: { summary, sources } };
    }
    // Try Brave summarizer endpoint (may not be available on all plans)
    const params = new URLSearchParams({ q: query, summary: "1", count: String(count) });
    try {
      const res = await fetch(`${BRAVE_API_BASE}/web/search?${params}`, { headers: this.headers() });
      if (!res.ok) {
        return { ok: false, error: mapHttpError(res.status, res.headers.get("Retry-After") ?? undefined) };
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const json: any = await res.json();
      const sources: BraveWebResult[] = (json?.web?.results ?? []).slice(0, count).map((r: Record<string, unknown>) => ({
        url: r["url"] as string,
        title: r["title"] as string,
        snippet: r["description"] as string ?? "",
        source: new URL(r["url"] as string).hostname,
      }));
      // Use Brave's summarizer key if present, otherwise aggregate snippets
      const summary: string = json?.summarizer?.results?.[0]?.text
        ?? sources.map((r) => r.snippet).filter(Boolean).join(" ").slice(0, 1000)
        ?? `No summary available for: ${query}`;
      return { ok: true, data: { summary, sources } };
    } catch (e) {
      return { ok: false, error: { code: "api_error", message: (e as Error).message } };
    }
  }
}
