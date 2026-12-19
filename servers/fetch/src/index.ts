/**
 * index.ts — @stoa/server-fetch main Worker fetch handler.
 *
 * Routes:
 *   GET  /.well-known/stoa.json           — Discovery + manifest
 *   GET  /.well-known/stoa-edge/keys.json — Receipt verification public keys
 *   POST /v1/cap                          — Stoa/1 capability dispatcher
 *
 * Security:
 *   - STOA_FETCH_ALLOWED_HOSTS (comma-separated hostnames) must be configured.
 *     Empty = all requests forbidden. Wildcard supported: *.example.com
 *   - STOA_FETCH_RESPECT_ROBOTS=true (default): fetch.get and html_to_markdown
 *     check robots.txt before fetching. fetch.post and fetch.head skip this.
 *   - Requests timeout after 30s.
 */

import { StoaRequestSchema, StoaResponse } from "./wire";
import { issueReceipt, getPublicKeyJwks } from "./receipts";
import { sha256Hex } from "./hash";
import { lookupCap, listCaps, FetchBackend, FetchResponse } from "./caps";
import { MANIFEST } from "./manifest";

export interface Env {
  STOA_VERSION: string;
  RUNTIME_VERSION: string;
  STOA_FETCH_ALLOWED_HOSTS?: string;
  STOA_FETCH_RESPECT_ROBOTS?: string;
  RECEIPT_PRIVATE_KEY_JWK?: string;
  RECEIPT_PUBLIC_KEY_JWK?: string;
  VENDOR_DID?: string;
}

// ---------------------------------------------------------------------------
// In-process idempotency store (TODO: Durable Objects in production)
// ---------------------------------------------------------------------------

const idemStore = new Map<string, { receipt: unknown; output: unknown }>();

// ---------------------------------------------------------------------------
// Real FetchBackend using globalThis.fetch (Cloudflare Workers compatible)
// ---------------------------------------------------------------------------

export const realFetchBackend: FetchBackend = {
  async fetch(url: string, options: { method: string; headers?: Record<string, string>; body?: string }): Promise<FetchResponse> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30_000);
    try {
      const resp = await globalThis.fetch(url, {
        method: options.method,
        headers: options.headers,
        body: options.body,
        signal: controller.signal,
      });
      const body = await resp.text();
      const headers: Record<string, string> = {};
      resp.headers.forEach((value, key) => { headers[key] = value; });
      return { status: resp.status, headers, body };
    } finally {
      clearTimeout(timeout);
    }
  },
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function parseAllowedHosts(env: Env): string[] {
  const raw = env.STOA_FETCH_ALLOWED_HOSTS ?? "";
  return raw.split(",").map((h) => h.trim()).filter(Boolean);
}

function cors(headers: HeadersInit = {}): Headers {
  const h = new Headers(headers);
  h.set("Access-Control-Allow-Origin", "*");
  h.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  h.set("Access-Control-Allow-Headers", "Content-Type, Authorization, Acting-As");
  return h;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body, null, 2), {
    status,
    headers: cors({ "Content-Type": "application/json", "X-Stoa-Server": "@stoa/server-fetch/0.1.0" }),
  });
}

function stoaError(code: string, message: string, hint: string, httpStatus: number): Response {
  return json(
    { stoa: "1", status: "error", error: { code, message, remediation: { hint, next_capability: null, retry_after_ms: null } } },
    httpStatus,
  );
}

// ---------------------------------------------------------------------------
// Main fetch handler
// ---------------------------------------------------------------------------

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors() });
    }

    if (request.method === "GET" && pathname === "/.well-known/stoa.json") {
      const vendorDid = env.VENDOR_DID ?? "did:web:stoa-fetch.vext.ai";
      const allowedHosts = parseAllowedHosts(env);
      return json({
        spec_version: "stoa-0.1",
        vendor: { ...MANIFEST.vendor, did: vendorDid, verified: false },
        manifest_url: `${url.origin}/.well-known/stoa.json`,
        auth: { kinds: ["agent-bearer"] },
        capabilities: listCaps(),
        rate_limits: MANIFEST.rate_limits,
        conformance: { level: "full", spec: "https://github.com/Vext-Labs-Inc/stoa-spec" },
        runtime: { version: env.RUNTIME_VERSION ?? "0.1.0", vendor_did: vendorDid, keys_url: `${url.origin}/.well-known/stoa-edge/keys.json` },
        capability_manifest: MANIFEST.capabilities,
        policy: {
          allowed_hosts: allowedHosts.length > 0 ? allowedHosts : "(none — all requests forbidden)",
          respect_robots: env.STOA_FETCH_RESPECT_ROBOTS !== "false",
        },
      });
    }

    if (request.method === "GET" && pathname === "/.well-known/stoa-edge/keys.json") {
      return json(await getPublicKeyJwks(env.RECEIPT_PUBLIC_KEY_JWK));
    }

    if (request.method === "POST" && pathname === "/v1/cap") {
      let rawBody: unknown;
      try { rawBody = await request.json(); }
      catch { return stoaError("validation_failed", "Request body must be valid JSON", "fix-input-and-retry", 400); }

      const parsed = StoaRequestSchema.safeParse(rawBody);
      if (!parsed.success) {
        return stoaError(
          "validation_failed",
          `Envelope validation failed: ${parsed.error.issues.map((i) => i.message).join("; ")}`,
          "fix-input-and-retry",
          400,
        );
      }

      const req = parsed.data;
      const vendorDid = env.VENDOR_DID ?? "did:web:stoa-fetch.vext.ai";
      const allowedHosts = parseAllowedHosts(env);
      const respectRobots = env.STOA_FETCH_RESPECT_ROBOTS !== "false";

      const existing = idemStore.get(req.idem);
      if (existing) {
        return json({ stoa: "1", status: "ok", receipt: existing.receipt, output: existing.output, _replay: true });
      }

      const handler = lookupCap(req.cap);
      if (!handler) {
        const ts = Math.floor(Date.now() / 1000);
        const inputHash = await sha256Hex(req.input);
        const outputHash = await sha256Hex({ error: "not_found" });
        const receipt = await issueReceipt(
          { cap: req.cap, agent_sub: req.agent.jwt.slice(0, 16), ts, cost_cents: 0, input_hash: inputHash, output_hash: outputHash },
          env.RECEIPT_PRIVATE_KEY_JWK,
          vendorDid,
        );
        const response: StoaResponse = {
          stoa: "1",
          status: "error",
          receipt,
          error: {
            code: "not_found",
            message: `No handler registered for: ${req.cap}`,
            remediation: { hint: "permanent-failure", retry_after_ms: null, compose_hint: null },
            trace_id: req.trace.plan,
          },
        };
        return json(response, 404);
      }

      const result = await handler(req.input, realFetchBackend, allowedHosts, respectRobots);
      const ts = Math.floor(Date.now() / 1000);

      if (!result.ok) {
        const inputHash = await sha256Hex(req.input);
        const outputHash = await sha256Hex({ error: result.error.code });
        const receipt = await issueReceipt(
          { cap: req.cap, agent_sub: req.agent.jwt.slice(0, 16), ts, cost_cents: 0, input_hash: inputHash, output_hash: outputHash },
          env.RECEIPT_PRIVATE_KEY_JWK,
          vendorDid,
        );
        const httpStatus = result.error.code === "forbidden" ? 403
          : result.error.code === "not_found" ? 404
          : result.error.code === "validation_failed" ? 400
          : result.error.code === "service_unavailable" ? 503
          : 422;
        return json({
          stoa: "1",
          status: "error",
          receipt,
          error: { ...result.error, trace_id: req.trace.plan },
        }, httpStatus);
      }

      const receipt = await issueReceipt(
        {
          cap: req.cap,
          agent_sub: req.agent.jwt.slice(0, 16),
          ts,
          cost_cents: result.cost?.actual_cents ?? 0,
          input_hash: result.inputHash,
          output_hash: result.outputHash,
        },
        env.RECEIPT_PRIVATE_KEY_JWK,
        vendorDid,
      );

      const response: StoaResponse = {
        stoa: "1",
        status: "ok",
        receipt,
        output: result.output,
        cost: result.cost,
        side_effects: result.side_effects,
        warnings: result.warnings,
        continuation: null,
      };

      idemStore.set(req.idem, { receipt, output: result.output });
      return json(response);
    }

    return stoaError("not_found", `No route matched: ${request.method} ${pathname}`, "permanent-failure", 404);
  },
};
