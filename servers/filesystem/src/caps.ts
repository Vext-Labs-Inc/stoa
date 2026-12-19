/**
 * caps.ts — Filesystem capability handlers.
 *
 * All operations are sandboxed to STOA_FS_ROOT (env var, defaults to
 * /tmp/stoa-fs-sandbox). Absolute path escapes and directory traversal
 * return the "forbidden" error code.
 *
 * NOTE: This server is designed as a Cloudflare Worker. Cloudflare Workers
 * do NOT have access to the local filesystem — `fs` operations must be
 * provided by a binding (e.g., R2, KV, or a Worker-bound asset store).
 * For local development and testing, a mock filesystem interface is used.
 * In a Node.js deployment target, swap `FsBackend` for a real `node:fs/promises`
 * implementation. The cap logic remains identical.
 *
 * Caps:
 *   urn:stoa:cap:filesystem.read@1.0.0
 *   urn:stoa:cap:filesystem.write@1.0.0
 *   urn:stoa:cap:filesystem.delete@1.0.0
 *   urn:stoa:cap:filesystem.list@1.0.0
 *   urn:stoa:cap:filesystem.stat@1.0.0
 *   urn:stoa:cap:filesystem.search@1.0.0
 */

import { sha256Hex } from "./hash";

// ---------------------------------------------------------------------------
// Filesystem backend interface — swap for a real implementation in Node.js
// ---------------------------------------------------------------------------

export interface FsEntry {
  name: string;
  type: "file" | "directory";
  size: number;
  mtime: string; // ISO-8601
}

export interface FsBackend {
  read(path: string): Promise<Uint8Array | null>;
  write(path: string, data: Uint8Array): Promise<void>;
  delete(path: string): Promise<boolean>;
  list(path: string): Promise<FsEntry[] | null>;
  stat(path: string): Promise<FsEntry | null>;
  search(
    rootPath: string,
    pattern: string,
    maxResults: number,
  ): Promise<Array<{ path: string; line: number; text: string }>>;
}

// ---------------------------------------------------------------------------
// Adapter result types (mirrors edge/src/adapters/index.ts)
// ---------------------------------------------------------------------------

export interface AdapterSuccess {
  ok: true;
  output: Record<string, unknown>;
  inputHash: string;
  outputHash: string;
  cost?: { actual_cents: number; breakdown: Array<{ kind: string; amount_cents: number }> };
  state_delta?: {
    resource: string;
    version: number;
    etag?: string;
    changeset: Array<{ op: "create" | "update" | "delete" | "patch"; path: string; value_hash?: string }>;
  };
  side_effects?: Array<{ kind: string; when?: string; undo?: string; undo_args?: Record<string, unknown> }>;
  lineage?: { consumed_resources: string[]; produced_resource?: string };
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
export type AdapterFn = (input: Record<string, unknown>, fs: FsBackend, fsRoot: string) => Promise<AdapterResult>;

// ---------------------------------------------------------------------------
// Path sandboxing
// ---------------------------------------------------------------------------

/**
 * Resolve `userPath` against `fsRoot`. Returns null if the resolved path
 * escapes the sandbox (absolute path or traversal with ..).
 */
export function resolveSafe(fsRoot: string, userPath: string): string | null {
  // Reject absolute paths supplied by the caller
  if (userPath.startsWith("/") || userPath.startsWith("\\")) {
    return null;
  }
  // Normalize: collapse . and ..
  const parts = userPath.split("/").filter((p) => p !== ".");
  const resolved: string[] = [];
  for (const part of parts) {
    if (part === "..") {
      if (resolved.length === 0) return null; // would escape root
      resolved.pop();
    } else if (part.length > 0) {
      resolved.push(part);
    }
  }
  return fsRoot.replace(/\/$/, "") + "/" + resolved.join("/");
}

function forbidden(field: string): AdapterFailure {
  return {
    ok: false,
    error: {
      code: "forbidden",
      message: `Path is outside the sandbox root or contains disallowed characters (field: ${field})`,
      remediation: {
        hint: "use-a-relative-path-within-sandbox",
        retry_after_ms: null,
        compose_hint: null,
      },
    },
  };
}

function notFound(path: string): AdapterFailure {
  return {
    ok: false,
    error: {
      code: "not_found",
      message: `No file or directory at path: ${path}`,
      remediation: {
        hint: "check-path-with-filesystem.list",
        next_capability: "urn:stoa:cap:filesystem.list@1.0.0",
        retry_after_ms: null,
        compose_hint: null,
      },
    },
  };
}

function validationFailed(msg: string): AdapterFailure {
  return {
    ok: false,
    error: {
      code: "validation_failed",
      message: msg,
      remediation: {
        hint: "fix-input-and-retry",
        retry_after_ms: null,
        compose_hint: null,
      },
    },
  };
}

// ---------------------------------------------------------------------------
// Cap: filesystem.read
// ---------------------------------------------------------------------------

export async function filesystemRead(
  input: Record<string, unknown>,
  fs: FsBackend,
  fsRoot: string,
): Promise<AdapterResult> {
  const path = input["path"];
  if (typeof path !== "string" || path.length === 0) {
    return validationFailed("input.path must be a non-empty string");
  }
  const resolved = resolveSafe(fsRoot, path);
  if (!resolved) return forbidden("path");

  const data = await fs.read(resolved);
  if (data === null) return notFound(path);

  // Encode binary as base64
  const b64 = btoa(String.fromCharCode(...data));
  const isText = !data.some((b) => b < 9 || (b > 13 && b < 32));
  const output: Record<string, unknown> = {
    path,
    encoding: "base64",
    content: b64,
    size_bytes: data.length,
    is_text: isText,
    ...(isText ? { text: new TextDecoder().decode(data) } : {}),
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
  };
}

// ---------------------------------------------------------------------------
// Cap: filesystem.write
// ---------------------------------------------------------------------------

export async function filesystemWrite(
  input: Record<string, unknown>,
  fs: FsBackend,
  fsRoot: string,
): Promise<AdapterResult> {
  const path = input["path"];
  const content = input["content"];
  const encoding = (input["encoding"] as string | undefined) ?? "utf8";

  if (typeof path !== "string" || path.length === 0) {
    return validationFailed("input.path must be a non-empty string");
  }
  if (typeof content !== "string") {
    return validationFailed("input.content must be a string");
  }
  if (!["utf8", "base64"].includes(encoding)) {
    return validationFailed("input.encoding must be 'utf8' or 'base64'");
  }

  const resolved = resolveSafe(fsRoot, path);
  if (!resolved) return forbidden("path");

  let bytes: Uint8Array;
  if (encoding === "base64") {
    const binary = atob(content);
    bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
  } else {
    bytes = new TextEncoder().encode(content);
  }

  await fs.write(resolved, bytes);

  const output: Record<string, unknown> = {
    path,
    size_bytes: bytes.length,
    written_at: new Date().toISOString(),
  };
  const inputHash = await sha256Hex(input);
  const outputHash = await sha256Hex(output);

  return {
    ok: true,
    output,
    inputHash,
    outputHash,
    cost: { actual_cents: 0, breakdown: [{ kind: "stoa.runtime", amount_cents: 0 }] },
    state_delta: {
      resource: `urn:stoa:res:filesystem.file:${path}`,
      version: 1,
      changeset: [{ op: "create", path: "/", value_hash: outputHash }],
    },
    side_effects: [
      {
        kind: "external.fs.write",
        undo: "urn:stoa:cap:filesystem.delete@1.0.0",
        undo_args: { path },
      },
    ],
    lineage: {
      consumed_resources: [],
      produced_resource: `urn:stoa:res:filesystem.file:${path}`,
    },
  };
}

// ---------------------------------------------------------------------------
// Cap: filesystem.delete
// ---------------------------------------------------------------------------

export async function filesystemDelete(
  input: Record<string, unknown>,
  fs: FsBackend,
  fsRoot: string,
): Promise<AdapterResult> {
  const path = input["path"];
  if (typeof path !== "string" || path.length === 0) {
    return validationFailed("input.path must be a non-empty string");
  }
  const resolved = resolveSafe(fsRoot, path);
  if (!resolved) return forbidden("path");

  const existed = await fs.delete(resolved);
  if (!existed) return notFound(path);

  const output: Record<string, unknown> = { path, deleted_at: new Date().toISOString() };
  const inputHash = await sha256Hex(input);
  const outputHash = await sha256Hex(output);

  return {
    ok: true,
    output,
    inputHash,
    outputHash,
    cost: { actual_cents: 0, breakdown: [{ kind: "stoa.runtime", amount_cents: 0 }] },
    state_delta: {
      resource: `urn:stoa:res:filesystem.file:${path}`,
      version: 2,
      changeset: [{ op: "delete", path: "/" }],
    },
    side_effects: [{ kind: "external.fs.delete" }],
  };
}

// ---------------------------------------------------------------------------
// Cap: filesystem.list
// ---------------------------------------------------------------------------

export async function filesystemList(
  input: Record<string, unknown>,
  fs: FsBackend,
  fsRoot: string,
): Promise<AdapterResult> {
  const path = (input["path"] as string | undefined) ?? ".";
  if (typeof path !== "string") {
    return validationFailed("input.path must be a string");
  }
  const resolved = resolveSafe(fsRoot, path);
  if (!resolved) return forbidden("path");

  const entries = await fs.list(resolved);
  if (entries === null) return notFound(path);

  const output: Record<string, unknown> = { path, entries, count: entries.length };
  const inputHash = await sha256Hex(input);
  const outputHash = await sha256Hex(output);

  return {
    ok: true,
    output,
    inputHash,
    outputHash,
    cost: { actual_cents: 0, breakdown: [{ kind: "stoa.runtime", amount_cents: 0 }] },
    side_effects: [{ kind: "read" }],
  };
}

// ---------------------------------------------------------------------------
// Cap: filesystem.stat
// ---------------------------------------------------------------------------

export async function filesystemStat(
  input: Record<string, unknown>,
  fs: FsBackend,
  fsRoot: string,
): Promise<AdapterResult> {
  const path = input["path"];
  if (typeof path !== "string" || path.length === 0) {
    return validationFailed("input.path must be a non-empty string");
  }
  const resolved = resolveSafe(fsRoot, path);
  if (!resolved) return forbidden("path");

  const entry = await fs.stat(resolved);
  if (entry === null) return notFound(path);

  const output: Record<string, unknown> = { path, ...entry };
  const inputHash = await sha256Hex(input);
  const outputHash = await sha256Hex(output);

  return {
    ok: true,
    output,
    inputHash,
    outputHash,
    cost: { actual_cents: 0, breakdown: [{ kind: "stoa.runtime", amount_cents: 0 }] },
    side_effects: [{ kind: "read" }],
  };
}

// ---------------------------------------------------------------------------
// Cap: filesystem.search
// ---------------------------------------------------------------------------

const MAX_RESULTS = 100;

export async function filesystemSearch(
  input: Record<string, unknown>,
  fs: FsBackend,
  fsRoot: string,
): Promise<AdapterResult> {
  const path = (input["path"] as string | undefined) ?? ".";
  const pattern = input["pattern"];
  const maxResults = Math.min(
    (input["max_results"] as number | undefined) ?? MAX_RESULTS,
    MAX_RESULTS,
  );

  if (typeof pattern !== "string" || pattern.length === 0) {
    return validationFailed("input.pattern must be a non-empty string");
  }
  if (typeof path !== "string") {
    return validationFailed("input.path must be a string");
  }
  const resolved = resolveSafe(fsRoot, path);
  if (!resolved) return forbidden("path");

  const matches = await fs.search(resolved, pattern, maxResults);
  const output: Record<string, unknown> = {
    path,
    pattern,
    matches,
    count: matches.length,
    truncated: matches.length >= maxResults,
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
  };
}

// ---------------------------------------------------------------------------
// Cap registry
// ---------------------------------------------------------------------------

export const CAP_HANDLERS: Record<
  string,
  (input: Record<string, unknown>, fs: FsBackend, fsRoot: string) => Promise<AdapterResult>
> = {
  "urn:stoa:cap:filesystem.read@1.0.0": filesystemRead,
  "urn:stoa:cap:filesystem.write@1.0.0": filesystemWrite,
  "urn:stoa:cap:filesystem.delete@1.0.0": filesystemDelete,
  "urn:stoa:cap:filesystem.list@1.0.0": filesystemList,
  "urn:stoa:cap:filesystem.stat@1.0.0": filesystemStat,
  "urn:stoa:cap:filesystem.search@1.0.0": filesystemSearch,
};

export function lookupCap(capUrn: string): AdapterFn | null {
  if (CAP_HANDLERS[capUrn]) return CAP_HANDLERS[capUrn] ?? null;
  const base = capUrn.replace(/@[^@]+$/, "");
  return CAP_HANDLERS[base] ?? null;
}

export function listCaps(): string[] {
  return Object.keys(CAP_HANDLERS);
}
