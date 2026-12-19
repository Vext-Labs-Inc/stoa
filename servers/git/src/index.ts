/**
 * index.ts — @stoa/server-git main Worker fetch handler.
 *
 * Routes:
 *   GET  /.well-known/stoa.json           — Discovery + manifest
 *   GET  /.well-known/stoa-edge/keys.json — Receipt verification public keys
 *   POST /v1/cap                          — Stoa/1 capability dispatcher
 *
 * IMPORTANT: Remote-write operations (push, force-push, fetch from remote)
 * are categorically rejected. Only git.clone (read-from-remote into sandbox),
 * and local inspection ops (log, diff, status, show, list_branches) are allowed.
 *
 * NOTE: Cloudflare Workers cannot run child_process.execFile. For Worker
 * deployments, the GitBackend must be wired to a Worker that proxies to a
 * Node.js sidecar with real git access. The mock backend is used in tests.
 */

import { StoaRequestSchema, StoaResponse } from "./wire";
import { issueReceipt, getPublicKeyJwks } from "./receipts";
import { sha256Hex } from "./hash";
import { lookupCap, listCaps, GitBackend, GitCommit, GitFileStatus } from "./caps";
import { MANIFEST } from "./manifest";

export interface Env {
  STOA_VERSION: string;
  RUNTIME_VERSION: string;
  STOA_GIT_ROOT?: string;
  RECEIPT_PRIVATE_KEY_JWK?: string;
  RECEIPT_PUBLIC_KEY_JWK?: string;
  VENDOR_DID?: string;
}

// ---------------------------------------------------------------------------
// In-process idempotency store (TODO: Durable Objects in production)
// ---------------------------------------------------------------------------

const idemStore = new Map<string, { receipt: unknown; output: unknown }>();

// ---------------------------------------------------------------------------
// In-memory mock GitBackend (for tests; swap for real git in Node.js)
// ---------------------------------------------------------------------------

const mockRepos = new Map<string, {
  commits: GitCommit[];
  files: Map<string, string>; // ref:path -> content
  branches: string[];
  status: GitFileStatus[];
}>();

export const defaultGitBackend: GitBackend = {
  async clone(url: string, dest: string) {
    // In production: execFile("git", ["clone", url, dest])
    // Mock: create an empty repo structure
    mockRepos.set(dest, {
      commits: [
        {
          hash: "abc123def456",
          author: "Mock Author <mock@example.com>",
          date: new Date().toISOString(),
          message: `Initial commit (cloned from ${url})`,
        },
      ],
      files: new Map([["HEAD:README.md", `# Cloned from ${url}\n`]]),
      branches: ["main"],
      status: [],
    });
    return { success: true };
  },
  async log(repoPath: string, options) {
    const repo = mockRepos.get(repoPath);
    if (!repo) return [];
    let commits = repo.commits;
    if (options.since) {
      const since = new Date(options.since).getTime();
      commits = commits.filter((c) => new Date(c.date).getTime() >= since);
    }
    return commits.slice(0, options.limit ?? 50);
  },
  async diff(repoPath: string, fromRef: string, toRef: string) {
    const repo = mockRepos.get(repoPath);
    if (!repo) return "";
    return `diff --git a/file b/file\n--- a/file@${fromRef}\n+++ b/file@${toRef}\n@@ -1 +1 @@\n-old line\n+new line\n`;
  },
  async status(repoPath: string) {
    return mockRepos.get(repoPath)?.status ?? [];
  },
  async show(repoPath: string, ref: string, path?: string) {
    const repo = mockRepos.get(repoPath);
    if (!repo) return null;
    const key = path ? `${ref}:${path}` : `${ref}:README.md`;
    return repo.files.get(key) ?? null;
  },
  async listBranches(repoPath: string) {
    return mockRepos.get(repoPath)?.branches ?? [];
  },
  async repoExists(path: string) {
    return mockRepos.has(path);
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
    headers: cors({ "Content-Type": "application/json", "X-Stoa-Server": "@stoa/server-git/0.1.0" }),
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
      const vendorDid = env.VENDOR_DID ?? "did:web:stoa-git.vext.ai";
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
        policy_note: "Remote writes (push, force-push, remote fetch) are categorically rejected. Clone is read-from-remote only.",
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
      const vendorDid = env.VENDOR_DID ?? "did:web:stoa-git.vext.ai";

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

      const gitRoot = env.STOA_GIT_ROOT ?? "/tmp/stoa-git-sandbox";
      const result = await handler(req.input, defaultGitBackend, gitRoot);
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
        state_delta: result.state_delta,
        cost: result.cost,
        side_effects: result.side_effects,
        lineage: result.lineage,
        continuation: null,
      };

      idemStore.set(req.idem, { receipt, output: result.output });
      return json(response);
    }

    return stoaError("not_found", `No route matched: ${request.method} ${pathname}`, "permanent-failure", 404);
  },
};
