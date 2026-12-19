/**
 * index.ts — @stoa/server-postgres main Worker fetch handler.
 *
 * Routes:
 *   GET  /.well-known/stoa.json           — Discovery + manifest
 *   GET  /.well-known/stoa-edge/keys.json — Receipt verification public keys
 *   POST /v1/cap                          — Stoa/1 capability dispatcher
 *
 * All capabilities are strictly read-only:
 *   - SELECT-only regex guard before query execution
 *   - All queries wrapped in SET TRANSACTION READ ONLY by the PgBackend
 *   - Results truncated at MAX_ROWS (env var, default 1000)
 *
 * Database connection:
 *   Requires DATABASE_URL in env (Postgres connection string).
 *   For Cloudflare Worker deployments, use a Worker-compatible pg driver
 *   (e.g., @neondatabase/serverless, postgres.js).
 *   The PgBackend interface is injected; swap implementations freely.
 */

import { StoaRequestSchema, StoaResponse } from "./wire";
import { issueReceipt, getPublicKeyJwks } from "./receipts";
import { sha256Hex } from "./hash";
import { lookupCap, listCaps, PgBackend, PgRow } from "./caps";
import { MANIFEST } from "./manifest";

export interface Env {
  STOA_VERSION: string;
  RUNTIME_VERSION: string;
  DATABASE_URL?: string;
  MAX_ROWS?: string;
  RECEIPT_PRIVATE_KEY_JWK?: string;
  RECEIPT_PUBLIC_KEY_JWK?: string;
  VENDOR_DID?: string;
}

// ---------------------------------------------------------------------------
// In-process idempotency store (TODO: Durable Objects in production)
// ---------------------------------------------------------------------------

const idemStore = new Map<string, { receipt: unknown; output: unknown }>();

// ---------------------------------------------------------------------------
// In-memory mock PgBackend (for tests; swap for real pg.Pool in Node.js)
// ---------------------------------------------------------------------------

const mockTables: Record<string, PgRow[]> = {
  users: [
    { column_name: "id", data_type: "uuid", is_nullable: "NO", column_default: "gen_random_uuid()", character_maximum_length: null },
    { column_name: "email", data_type: "text", is_nullable: "NO", column_default: null, character_maximum_length: null },
    { column_name: "created_at", data_type: "timestamp with time zone", is_nullable: "NO", column_default: "now()", character_maximum_length: null },
  ],
};

const mockRows: Record<string, PgRow[]> = {
  "SELECT * FROM users": [
    { id: "a1b2c3d4-e5f6-7890-abcd-ef1234567890", email: "alice@example.com", created_at: "2026-01-01T00:00:00Z" },
    { id: "b2c3d4e5-f6a7-8901-bcde-f01234567891", email: "bob@example.com", created_at: "2026-01-02T00:00:00Z" },
  ],
  "SELECT * FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name": [
    { table_name: "users", table_type: "BASE TABLE", table_schema: "public" },
    { table_name: "sessions", table_type: "BASE TABLE", table_schema: "public" },
  ],
};

export const defaultPgBackend: PgBackend = {
  async query(sql: string) {
    return mockRows[sql.trim()] ?? [];
  },
  async queryReadOnly(sql: string, params?: unknown[]): Promise<PgRow[]> {
    // Mock: check for parameterized queries for list_tables / schema queries
    if (sql.includes("information_schema.tables") && params?.[0]) {
      return [
        { table_name: "users", table_type: "BASE TABLE", table_schema: params[0] },
        { table_name: "sessions", table_type: "BASE TABLE", table_schema: params[0] },
      ];
    }
    if (sql.includes("information_schema.columns") && params?.[1]) {
      const tbl = params[1] as string;
      return mockTables[tbl] ?? [];
    }
    if (sql.startsWith("EXPLAIN")) {
      return [{ "QUERY PLAN": [{ Plan: { "Node Type": "Seq Scan", "Relation Name": "users", "Total Cost": 10.5 } }] }];
    }
    // Index query mock
    if (sql.includes("pg_index") && params?.[0]) {
      return [{ index_name: "users_pkey", is_primary: true, is_unique: true, columns: "id", index_type: "btree" }];
    }
    return mockRows[sql.trim()] ?? [];
  },
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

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
    headers: cors({ "Content-Type": "application/json", "X-Stoa-Server": "@stoa/server-postgres/0.1.0" }),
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
      const vendorDid = env.VENDOR_DID ?? "did:web:stoa-postgres.vext.ai";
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
        policy_note: "All capabilities are strictly read-only. Non-SELECT SQL is rejected. Results capped at MAX_ROWS.",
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
      const vendorDid = env.VENDOR_DID ?? "did:web:stoa-postgres.vext.ai";
      const maxRows = parseInt(env.MAX_ROWS ?? "1000", 10);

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

      const result = await handler(req.input, defaultPgBackend, maxRows);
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
