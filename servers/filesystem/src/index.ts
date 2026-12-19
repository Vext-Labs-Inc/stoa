/**
 * index.ts — @stoa/server-filesystem main Worker fetch handler.
 *
 * Routes:
 *   GET  /.well-known/stoa.json           — Discovery + manifest
 *   GET  /.well-known/stoa-edge/keys.json — Receipt verification public keys
 *   POST /v1/cap                          — Stoa/1 capability dispatcher
 *
 * Sandboxing:
 *   All file paths are resolved against STOA_FS_ROOT (default: /tmp/stoa-fs-sandbox).
 *   Absolute paths and directory traversal (..) are rejected with "forbidden".
 *
 * NOTE: Cloudflare Workers have no native filesystem. In Worker deployments,
 * the FsBackend must be wired to a KV namespace or R2 bucket binding.
 * This file provides a passthrough that delegates all I/O to the FsBackend
 * interface. For local/Node.js deployment: inject a `node:fs/promises` backend.
 * A mock backend is used in tests.
 */

import { StoaRequestSchema, StoaResponse } from "./wire";
import { issueReceipt, getPublicKeyJwks } from "./receipts";
import { sha256Hex } from "./hash";
import { lookupCap, listCaps, FsBackend, FsEntry } from "./caps";
import { MANIFEST } from "./manifest";

// ---------------------------------------------------------------------------
// Worker environment bindings
// ---------------------------------------------------------------------------

export interface Env {
  STOA_VERSION: string;
  RUNTIME_VERSION: string;
  STOA_FS_ROOT?: string;
  RECEIPT_PRIVATE_KEY_JWK?: string;
  RECEIPT_PUBLIC_KEY_JWK?: string;
  VENDOR_DID?: string;
  // TODO(production): KV_FILESYSTEM — KV namespace binding for Worker deployments
}

// ---------------------------------------------------------------------------
// In-process idempotency store (TODO: Durable Objects in production)
// ---------------------------------------------------------------------------

const idemStore = new Map<string, { receipt: unknown; output: unknown }>();

// ---------------------------------------------------------------------------
// In-memory mock FsBackend (suitable for testing; replace for production)
// ---------------------------------------------------------------------------

const memFs = new Map<string, Uint8Array>();
const memFsDirs = new Set<string>();

export const defaultFsBackend: FsBackend = {
  async read(path: string): Promise<Uint8Array | null> {
    return memFs.get(path) ?? null;
  },
  async write(path: string, data: Uint8Array): Promise<void> {
    memFs.set(path, data);
    // Track parent directory
    const dir = path.substring(0, path.lastIndexOf("/")) || "/";
    memFsDirs.add(dir);
  },
  async delete(path: string): Promise<boolean> {
    if (!memFs.has(path)) return false;
    memFs.delete(path);
    return true;
  },
  async list(path: string): Promise<FsEntry[] | null> {
    const normalized = path.replace(/\/$/, "");
    const isRoot = normalized === "" || normalized === "/";
    const entries: FsEntry[] = [];
    for (const [filePath, data] of memFs.entries()) {
      const fileDir = filePath.substring(0, filePath.lastIndexOf("/")) || "/";
      if (isRoot ? (fileDir === "/" || fileDir === "") : fileDir === normalized) {
        const name = filePath.split("/").pop() ?? filePath;
        entries.push({
          name,
          type: "file",
          size: data.length,
          mtime: new Date().toISOString(),
        });
      }
    }
    // Return empty array for directories we know exist, null for unknown
    if (entries.length === 0 && !memFsDirs.has(normalized) && !isRoot) {
      return null;
    }
    return entries;
  },
  async stat(path: string): Promise<FsEntry | null> {
    if (memFs.has(path)) {
      const data = memFs.get(path)!;
      const name = path.split("/").pop() ?? path;
      return { name, type: "file", size: data.length, mtime: new Date().toISOString() };
    }
    if (memFsDirs.has(path)) {
      const name = path.split("/").pop() ?? path;
      return { name, type: "directory", size: 0, mtime: new Date().toISOString() };
    }
    return null;
  },
  async search(
    rootPath: string,
    pattern: string,
    maxResults: number,
  ): Promise<Array<{ path: string; line: number; text: string }>> {
    const results: Array<{ path: string; line: number; text: string }> = [];
    const normalRoot = rootPath.replace(/\/$/, "");
    for (const [filePath, data] of memFs.entries()) {
      if (!filePath.startsWith(normalRoot)) continue;
      const text = new TextDecoder().decode(data);
      const lines = text.split("\n");
      for (let i = 0; i < lines.length && results.length < maxResults; i++) {
        const line = lines[i] ?? "";
        if (line.includes(pattern)) {
          results.push({ path: filePath, line: i + 1, text: line });
        }
      }
      if (results.length >= maxResults) break;
    }
    return results;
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
    headers: cors({ "Content-Type": "application/json", "X-Stoa-Server": "@stoa/server-filesystem/0.1.0" }),
  });
}

function stoaError(code: string, message: string, hint: string, httpStatus: number): Response {
  return json(
    {
      stoa: "1",
      status: "error",
      error: { code, message, remediation: { hint, next_capability: null, retry_after_ms: null } },
    },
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

    // CORS preflight
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors() });
    }

    // GET /.well-known/stoa.json
    if (request.method === "GET" && pathname === "/.well-known/stoa.json") {
      const vendorDid = env.VENDOR_DID ?? "did:web:stoa-filesystem.vext.ai";
      return json({
        spec_version: "stoa-0.1",
        vendor: {
          ...MANIFEST.vendor,
          did: vendorDid,
          verified: false,
        },
        manifest_url: `${url.origin}/.well-known/stoa.json`,
        auth: { kinds: ["agent-bearer"] },
        capabilities: listCaps(),
        rate_limits: MANIFEST.rate_limits,
        conformance: { level: "full", spec: "https://github.com/Vext-Labs-Inc/stoa-spec" },
        runtime: {
          version: env.RUNTIME_VERSION ?? "0.1.0",
          vendor_did: vendorDid,
          keys_url: `${url.origin}/.well-known/stoa-edge/keys.json`,
        },
        capability_manifest: MANIFEST.capabilities,
      });
    }

    // GET /.well-known/stoa-edge/keys.json
    if (request.method === "GET" && pathname === "/.well-known/stoa-edge/keys.json") {
      const jwks = await getPublicKeyJwks(env.RECEIPT_PUBLIC_KEY_JWK);
      return json(jwks);
    }

    // POST /v1/cap
    if (request.method === "POST" && pathname === "/v1/cap") {
      let rawBody: unknown;
      try {
        rawBody = await request.json();
      } catch {
        return stoaError("validation_failed", "Request body must be valid JSON", "fix-input-and-retry", 400);
      }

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
      const vendorDid = env.VENDOR_DID ?? "did:web:stoa-filesystem.vext.ai";

      // Idempotency check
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

      const fsRoot = env.STOA_FS_ROOT ?? "/tmp/stoa-fs-sandbox";
      const result = await handler(req.input, defaultFsBackend, fsRoot);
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
          : 422;
        const response: StoaResponse = {
          stoa: "1",
          status: "error",
          receipt,
          error: { ...result.error, trace_id: req.trace.plan },
        };
        return json(response, httpStatus);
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
        state_delta: result.state_delta,
        cost: result.cost,
        side_effects: result.side_effects,
        lineage: result.lineage,
        continuation: null,
      };

      // Store for idempotency replay
      idemStore.set(req.idem, { receipt, output: result.output });

      return json(response);
    }

    return stoaError("not_found", `No route matched: ${request.method} ${pathname}`, "permanent-failure", 404);
  },
};
