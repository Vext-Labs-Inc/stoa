/**
 * caps.ts — HTTP fetch capability handlers for @stoa/server-fetch.
 *
 * Allowlist enforcement:
 *   All requests are checked against STOA_FETCH_ALLOWED_HOSTS (comma-separated
 *   hostname list). An empty allowlist means ALL requests are forbidden.
 *   This is a safe default — operators must explicitly configure which hosts
 *   agents may reach.
 *
 * Robots.txt:
 *   When STOA_FETCH_RESPECT_ROBOTS=true (default), fetch.get and
 *   fetch.html_to_markdown will first fetch /robots.txt for the target host
 *   and reject requests where User-agent: * Disallow: <path> applies.
 *
 * FetchBackend interface:
 *   The real implementation uses globalThis.fetch. In tests, a mock backend
 *   is injected to avoid real network calls.
 *
 * Caps:
 *   urn:stoa:cap:fetch.get@1.0.0
 *   urn:stoa:cap:fetch.post@1.0.0
 *   urn:stoa:cap:fetch.head@1.0.0
 *   urn:stoa:cap:fetch.html_to_markdown@1.0.0
 */

import { sha256Hex } from "./hash";
import { htmlToMarkdown, extractTitle } from "./html-to-markdown";

// ---------------------------------------------------------------------------
// FetchBackend interface
// ---------------------------------------------------------------------------

export interface FetchResponse {
  status: number;
  headers: Record<string, string>;
  body: string;
}

export interface FetchBackend {
  fetch(url: string, options: {
    method: string;
    headers?: Record<string, string>;
    body?: string;
  }): Promise<FetchResponse>;
}

// ---------------------------------------------------------------------------
// Adapter result types
// ---------------------------------------------------------------------------

export interface AdapterSuccess {
  ok: true;
  output: Record<string, unknown>;
  inputHash: string;
  outputHash: string;
  cost?: { actual_cents: number; breakdown: Array<{ kind: string; amount_cents: number }> };
  side_effects?: Array<{ kind: string }>;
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
export type AdapterFn = (
  input: Record<string, unknown>,
  backend: FetchBackend,
  allowedHosts: string[],
  respectRobots: boolean,
) => Promise<AdapterResult>;

// ---------------------------------------------------------------------------
// Host allowlist check
// ---------------------------------------------------------------------------

export function isAllowedHost(url: string, allowedHosts: string[]): boolean {
  if (allowedHosts.length === 0) return false; // empty allowlist = all forbidden
  let hostname: string;
  try {
    hostname = new URL(url).hostname;
  } catch {
    return false;
  }
  return allowedHosts.some((h) => {
    const pattern = h.trim();
    if (pattern.startsWith("*.")) {
      const suffix = pattern.slice(2);
      return hostname === suffix || hostname.endsWith(`.${suffix}`);
    }
    return hostname === pattern;
  });
}

// ---------------------------------------------------------------------------
// Robots.txt checker
// ---------------------------------------------------------------------------

/**
 * Minimal robots.txt parser. Returns true if the path is allowed for *.
 * In case of any parse error, defaults to allowing (fail-open for UX).
 */
export async function isAllowedByRobots(
  url: string,
  backend: FetchBackend,
): Promise<boolean> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return true; // can't parse URL, let the fetch fail naturally
  }
  const robotsUrl = `${parsed.protocol}//${parsed.host}/robots.txt`;
  let robotsTxt: string;
  try {
    const resp = await backend.fetch(robotsUrl, { method: "GET", headers: { "User-Agent": "StoaBot/0.1" } });
    if (resp.status !== 200) return true; // no robots.txt or error = allow
    robotsTxt = resp.body;
  } catch {
    return true;
  }
  return isPathAllowedByRobots(parsed.pathname + (parsed.search ?? ""), robotsTxt);
}

export function isPathAllowedByRobots(path: string, robotsTxt: string): boolean {
  const lines = robotsTxt.split("\n").map((l) => l.split("#")[0]!.trim()).filter(Boolean);
  let inWildcard = false;
  const disallowed: string[] = [];
  const allowed: string[] = [];

  for (const line of lines) {
    const lower = line.toLowerCase();
    if (lower.startsWith("user-agent:")) {
      const agent = line.slice("user-agent:".length).trim();
      inWildcard = agent === "*";
      continue;
    }
    if (!inWildcard) continue;
    if (lower.startsWith("disallow:")) {
      const p = line.slice("disallow:".length).trim();
      if (p) disallowed.push(p);
    } else if (lower.startsWith("allow:")) {
      const p = line.slice("allow:".length).trim();
      if (p) allowed.push(p);
    }
  }

  // Check allow first (more specific wins)
  for (const a of allowed) {
    if (path.startsWith(a)) return true;
  }
  for (const d of disallowed) {
    if (path.startsWith(d)) return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Helpers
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

function forbidden(msg: string): AdapterFailure {
  return {
    ok: false,
    error: {
      code: "forbidden",
      message: msg,
      remediation: {
        hint: "configure-STOA_FETCH_ALLOWED_HOSTS-to-include-this-host",
        retry_after_ms: null,
        compose_hint: null,
      },
    },
  };
}

function extractHeaders(resp: FetchResponse): Record<string, string> {
  // Return a subset of safe response headers
  const safe = ["content-type", "content-length", "last-modified", "etag", "cache-control", "x-request-id"];
  const out: Record<string, string> = {};
  for (const key of safe) {
    const v = resp.headers[key] ?? resp.headers[key.toLowerCase()];
    if (v) out[key] = v;
  }
  return out;
}

async function checkAccess(
  url: string,
  allowedHosts: string[],
  respectRobots: boolean,
  backend: FetchBackend,
): Promise<AdapterFailure | null> {
  if (!isAllowedHost(url, allowedHosts)) {
    return forbidden(`Host is not in the allowed list. Allowed hosts: ${allowedHosts.join(", ") || "(none configured)"}`);
  }
  if (respectRobots) {
    const allowed = await isAllowedByRobots(url, backend);
    if (!allowed) {
      return {
        ok: false,
        error: {
          code: "forbidden",
          message: `robots.txt disallows fetching this path`,
          remediation: { hint: "check-robots-txt-or-disable-STOA_FETCH_RESPECT_ROBOTS", retry_after_ms: null, compose_hint: null },
        },
      };
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Cap: fetch.get
// ---------------------------------------------------------------------------

export async function fetchGet(
  input: Record<string, unknown>,
  backend: FetchBackend,
  allowedHosts: string[],
  respectRobots: boolean,
): Promise<AdapterResult> {
  const url = input["url"];
  const headers = (input["headers"] as Record<string, string> | undefined) ?? {};

  if (typeof url !== "string" || !url) return validationFailed("input.url must be a non-empty string");

  const block = await checkAccess(url, allowedHosts, respectRobots, backend);
  if (block) return block;

  let resp: FetchResponse;
  try {
    resp = await backend.fetch(url, { method: "GET", headers: { "User-Agent": "StoaBot/0.1", ...headers } });
  } catch (e) {
    return {
      ok: false,
      error: {
        code: "service_unavailable",
        message: `HTTP GET failed: ${e instanceof Error ? e.message : String(e)}`,
        remediation: { hint: "check-url-and-retry", retry_after_ms: 2000, compose_hint: null },
      },
    };
  }

  const output: Record<string, unknown> = {
    url,
    status: resp.status,
    headers: extractHeaders(resp),
    body: resp.body,
    size_bytes: resp.body.length,
  };
  const inputHash = await sha256Hex(input);
  const outputHash = await sha256Hex(output);

  return {
    ok: true,
    output,
    inputHash,
    outputHash,
    cost: { actual_cents: 0, breakdown: [{ kind: "stoa.runtime", amount_cents: 0 }] },
    side_effects: [{ kind: "external.web.read" }],
  };
}

// ---------------------------------------------------------------------------
// Cap: fetch.post
// ---------------------------------------------------------------------------

export async function fetchPost(
  input: Record<string, unknown>,
  backend: FetchBackend,
  allowedHosts: string[],
  respectRobots: boolean,
): Promise<AdapterResult> {
  const url = input["url"];
  const body = (input["body"] as string | undefined) ?? "";
  const headers = (input["headers"] as Record<string, string> | undefined) ?? {};
  const contentType = (input["content_type"] as string | undefined) ?? "application/json";

  if (typeof url !== "string" || !url) return validationFailed("input.url must be a non-empty string");

  // POST does not check robots.txt (robots.txt governs crawlers, not API calls)
  if (!isAllowedHost(url, allowedHosts)) {
    return forbidden(`Host is not in the allowed list.`);
  }

  let resp: FetchResponse;
  try {
    resp = await backend.fetch(url, {
      method: "POST",
      headers: { "User-Agent": "StoaBot/0.1", "Content-Type": contentType, ...headers },
      body,
    });
  } catch (e) {
    return {
      ok: false,
      error: {
        code: "service_unavailable",
        message: `HTTP POST failed: ${e instanceof Error ? e.message : String(e)}`,
        remediation: { hint: "check-url-and-retry", retry_after_ms: 2000, compose_hint: null },
      },
    };
  }

  const output: Record<string, unknown> = {
    url,
    status: resp.status,
    headers: extractHeaders(resp),
    body: resp.body,
    size_bytes: resp.body.length,
  };
  const inputHash = await sha256Hex(input);
  const outputHash = await sha256Hex(output);

  return {
    ok: true,
    output,
    inputHash,
    outputHash,
    cost: { actual_cents: 0, breakdown: [{ kind: "stoa.runtime", amount_cents: 0 }] },
    side_effects: [{ kind: "action" }],
  };
}

// ---------------------------------------------------------------------------
// Cap: fetch.head
// ---------------------------------------------------------------------------

export async function fetchHead(
  input: Record<string, unknown>,
  backend: FetchBackend,
  allowedHosts: string[],
  _respectRobots: boolean,
): Promise<AdapterResult> {
  const url = input["url"];
  if (typeof url !== "string" || !url) return validationFailed("input.url must be a non-empty string");

  if (!isAllowedHost(url, allowedHosts)) {
    return forbidden(`Host is not in the allowed list.`);
  }

  let resp: FetchResponse;
  try {
    resp = await backend.fetch(url, { method: "HEAD", headers: { "User-Agent": "StoaBot/0.1" } });
  } catch (e) {
    return {
      ok: false,
      error: {
        code: "service_unavailable",
        message: `HTTP HEAD failed: ${e instanceof Error ? e.message : String(e)}`,
        remediation: { hint: "check-url-and-retry", retry_after_ms: 2000, compose_hint: null },
      },
    };
  }

  const output: Record<string, unknown> = {
    url,
    status: resp.status,
    headers: extractHeaders(resp),
  };
  const inputHash = await sha256Hex(input);
  const outputHash = await sha256Hex(output);

  return {
    ok: true,
    output,
    inputHash,
    outputHash,
    cost: { actual_cents: 0, breakdown: [{ kind: "stoa.runtime", amount_cents: 0 }] },
    side_effects: [{ kind: "external.web.read" }],
  };
}

// ---------------------------------------------------------------------------
// Cap: fetch.html_to_markdown
// ---------------------------------------------------------------------------

export async function fetchHtmlToMarkdown(
  input: Record<string, unknown>,
  backend: FetchBackend,
  allowedHosts: string[],
  respectRobots: boolean,
): Promise<AdapterResult> {
  const url = input["url"];
  if (typeof url !== "string" || !url) return validationFailed("input.url must be a non-empty string");

  const block = await checkAccess(url, allowedHosts, respectRobots, backend);
  if (block) return block;

  let resp: FetchResponse;
  try {
    resp = await backend.fetch(url, {
      method: "GET",
      headers: { "User-Agent": "StoaBot/0.1", "Accept": "text/html,application/xhtml+xml" },
    });
  } catch (e) {
    return {
      ok: false,
      error: {
        code: "service_unavailable",
        message: `HTTP GET failed: ${e instanceof Error ? e.message : String(e)}`,
        remediation: { hint: "check-url-and-retry", retry_after_ms: 2000, compose_hint: null },
      },
    };
  }

  const contentType = resp.headers["content-type"] ?? "";
  if (!contentType.includes("html") && !contentType.includes("xml")) {
    // Non-HTML response: return raw body with a warning
    const output: Record<string, unknown> = {
      url,
      status: resp.status,
      title: "",
      markdown: resp.body,
      content_type: contentType,
      size_chars: resp.body.length,
    };
    const inputHash = await sha256Hex(input);
    const outputHash = await sha256Hex(output);
    return {
      ok: true,
      output,
      inputHash,
      outputHash,
      cost: { actual_cents: 0, breakdown: [{ kind: "stoa.runtime", amount_cents: 0 }] },
      side_effects: [{ kind: "external.web.read" }],
      warnings: [{ code: "non_html_response", message: `Content-Type '${contentType}' is not HTML; returned raw body.` }],
    };
  }

  const title = extractTitle(resp.body);
  const markdown = htmlToMarkdown(resp.body);
  const output: Record<string, unknown> = {
    url,
    status: resp.status,
    title,
    markdown,
    size_chars: markdown.length,
  };
  const inputHash = await sha256Hex(input);
  const outputHash = await sha256Hex(output);

  return {
    ok: true,
    output,
    inputHash,
    outputHash,
    cost: { actual_cents: 0, breakdown: [{ kind: "stoa.runtime", amount_cents: 0 }] },
    side_effects: [{ kind: "external.web.read" }],
  };
}

// ---------------------------------------------------------------------------
// Cap registry
// ---------------------------------------------------------------------------

export const CAP_HANDLERS: Record<string, AdapterFn> = {
  "urn:stoa:cap:fetch.get@1.0.0": fetchGet,
  "urn:stoa:cap:fetch.post@1.0.0": fetchPost,
  "urn:stoa:cap:fetch.head@1.0.0": fetchHead,
  "urn:stoa:cap:fetch.html_to_markdown@1.0.0": fetchHtmlToMarkdown,
};

export function lookupCap(capUrn: string): AdapterFn | null {
  if (CAP_HANDLERS[capUrn]) return CAP_HANDLERS[capUrn] ?? null;
  const base = capUrn.replace(/@[^@]+$/, "");
  return CAP_HANDLERS[base] ?? null;
}

export function listCaps(): string[] {
  return Object.keys(CAP_HANDLERS);
}
