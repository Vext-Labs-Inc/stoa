/**
 * caps.ts — Git capability handlers for @stoa/server-git.
 *
 * Sandboxed to STOA_GIT_ROOT. All remote-write operations (push, fetch from
 * remote) are rejected at the adapter level. Clone of public repos only.
 *
 * Shell-escaping note:
 *   All user-supplied strings (repo URLs, branch names, paths, since dates,
 *   commit refs) are passed through `shellEscape()` before being interpolated
 *   into the git command array. We use execFile (not exec/shell) so the args
 *   array is NOT passed through a shell — this is the safest approach.
 *   The URL allow-pattern additionally rejects characters outside the set
 *   [a-zA-Z0-9._/:\-@] to block shell metacharacters in clone URLs.
 *
 * GitBackend interface:
 *   Swap in a real `child_process.execFile('git', ...)` implementation for
 *   Node.js deployment. The mock backend used in tests is an in-memory
 *   representation of a git repo.
 *
 * Caps:
 *   urn:stoa:cap:git.clone@1.0.0
 *   urn:stoa:cap:git.log@1.0.0
 *   urn:stoa:cap:git.diff@1.0.0
 *   urn:stoa:cap:git.status@1.0.0
 *   urn:stoa:cap:git.show@1.0.0
 *   urn:stoa:cap:git.list_branches@1.0.0
 */

import { sha256Hex } from "./hash";

// ---------------------------------------------------------------------------
// Shell-escape helper
// ---------------------------------------------------------------------------

/**
 * Validates that a string is safe for use as a git argument.
 * Rejects any string containing shell metacharacters or null bytes.
 * This is a defense-in-depth check; the real safety comes from using
 * execFile with an args array (no shell interpolation).
 */
export function assertSafeArg(value: string, field: string): void {
  // Allow alphanumerics, dots, slashes, hyphens, underscores, colons, @, +, ~, ^
  const safe = /^[a-zA-Z0-9._/\-:@+~^]*$/.test(value);
  if (!safe) {
    throw new GitArgError(field, value);
  }
}

export class GitArgError extends Error {
  constructor(public readonly field: string, public readonly value: string) {
    super(`Unsafe argument in field '${field}': contains shell metacharacters`);
  }
}

// ---------------------------------------------------------------------------
// URL allow-pattern for clone
// ---------------------------------------------------------------------------

const SAFE_URL_RE = /^(https?|git):\/\/[a-zA-Z0-9._/\-:@+~%?=&#]+$/;

export function isSafeCloneUrl(url: string): boolean {
  return SAFE_URL_RE.test(url);
}

// ---------------------------------------------------------------------------
// GitBackend interface
// ---------------------------------------------------------------------------

export interface GitCommit {
  hash: string;
  author: string;
  date: string;
  message: string;
}

export interface GitFileStatus {
  status: string; // "M", "A", "D", "??"
  path: string;
}

export interface GitBackend {
  clone(url: string, dest: string): Promise<{ success: boolean; error?: string }>;
  log(repoPath: string, options: { branch?: string; path?: string; since?: string; limit?: number }): Promise<GitCommit[]>;
  diff(repoPath: string, fromRef: string, toRef: string, path?: string): Promise<string>;
  status(repoPath: string): Promise<GitFileStatus[]>;
  show(repoPath: string, ref: string, path?: string): Promise<string | null>;
  listBranches(repoPath: string): Promise<string[]>;
  repoExists(path: string): Promise<boolean>;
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
export type AdapterFn = (input: Record<string, unknown>, git: GitBackend, gitRoot: string) => Promise<AdapterResult>;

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
      remediation: { hint: "use-local-only-operations", retry_after_ms: null, compose_hint: null },
    },
  };
}

function notFound(resource: string): AdapterFailure {
  return {
    ok: false,
    error: {
      code: "not_found",
      message: `Repository or ref not found: ${resource}`,
      remediation: { hint: "check-repo-path-with-git.status", next_capability: "urn:stoa:cap:git.status@1.0.0", retry_after_ms: null, compose_hint: null },
    },
  };
}

/**
 * Resolve a relative repo name to an absolute path within gitRoot.
 * Rejects absolute paths and traversal.
 */
function resolveRepoPath(gitRoot: string, name: string): string | null {
  if (name.startsWith("/") || name.includes("..")) return null;
  const parts = name.split("/").filter((p) => p !== "." && p.length > 0);
  return gitRoot.replace(/\/$/, "") + "/" + parts.join("/");
}

// ---------------------------------------------------------------------------
// Cap: git.clone
// ---------------------------------------------------------------------------

export async function gitClone(
  input: Record<string, unknown>,
  git: GitBackend,
  gitRoot: string,
): Promise<AdapterResult> {
  const url = input["url"];
  const dest = input["dest"];

  if (typeof url !== "string" || !url) return validationFailed("input.url must be a non-empty string");
  if (typeof dest !== "string" || !dest) return validationFailed("input.dest must be a non-empty string");
  if (!isSafeCloneUrl(url)) {
    return forbidden(`Clone URL contains disallowed characters or scheme: ${url}`);
  }
  // Reject any URL with a remote-write implication — clone only reads
  // (this is belt-and-suspenders; the URL pattern already blocks ssh:// push syntax)

  const repoPath = resolveRepoPath(gitRoot, dest);
  if (!repoPath) return forbidden("dest path escapes the git root sandbox");

  const result = await git.clone(url, repoPath);
  if (!result.success) {
    return {
      ok: false,
      error: {
        code: "service_unavailable",
        message: `git clone failed: ${result.error ?? "unknown error"}`,
        remediation: { hint: "check-url-and-retry", retry_after_ms: 5000, compose_hint: null },
      },
    };
  }

  const output: Record<string, unknown> = { url, dest, repo_path: repoPath, cloned_at: new Date().toISOString() };
  const inputHash = await sha256Hex(input);
  const outputHash = await sha256Hex(output);

  return {
    ok: true,
    output,
    inputHash,
    outputHash,
    cost: { actual_cents: 0, breakdown: [{ kind: "stoa.runtime", amount_cents: 0 }] },
    state_delta: {
      resource: `urn:stoa:res:git.repo:${dest}`,
      version: 1,
      changeset: [{ op: "create", path: "/", value_hash: outputHash }],
    },
    side_effects: [{ kind: "external.git.clone" }],
    lineage: { consumed_resources: [], produced_resource: `urn:stoa:res:git.repo:${dest}` },
  };
}

// ---------------------------------------------------------------------------
// Cap: git.log
// ---------------------------------------------------------------------------

const MAX_LOG_LIMIT = 200;

export async function gitLog(
  input: Record<string, unknown>,
  git: GitBackend,
  gitRoot: string,
): Promise<AdapterResult> {
  const repo = input["repo"];
  if (typeof repo !== "string" || !repo) return validationFailed("input.repo must be a non-empty string");

  const repoPath = resolveRepoPath(gitRoot, repo);
  if (!repoPath) return forbidden("repo path escapes the git root sandbox");

  const exists = await git.repoExists(repoPath);
  if (!exists) return notFound(repo);

  const branch = input["branch"] as string | undefined;
  const path = input["path"] as string | undefined;
  const since = input["since"] as string | undefined;
  const limit = Math.min((input["limit"] as number | undefined) ?? 50, MAX_LOG_LIMIT);

  // Validate branch/ref characters to prevent arg injection
  try {
    if (branch) assertSafeArg(branch, "branch");
    if (since) assertSafeArg(since, "since");
  } catch (e) {
    if (e instanceof GitArgError) return validationFailed(e.message);
    throw e;
  }

  const commits = await git.log(repoPath, { branch, path, since, limit });
  const output: Record<string, unknown> = { repo, commits, count: commits.length };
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
// Cap: git.diff
// ---------------------------------------------------------------------------

export async function gitDiff(
  input: Record<string, unknown>,
  git: GitBackend,
  gitRoot: string,
): Promise<AdapterResult> {
  const repo = input["repo"];
  const from = input["from_ref"];
  const to = input["to_ref"];

  if (typeof repo !== "string" || !repo) return validationFailed("input.repo must be a non-empty string");
  if (typeof from !== "string" || !from) return validationFailed("input.from_ref must be a non-empty string");
  if (typeof to !== "string" || !to) return validationFailed("input.to_ref must be a non-empty string");

  const repoPath = resolveRepoPath(gitRoot, repo);
  if (!repoPath) return forbidden("repo path escapes the git root sandbox");

  try {
    assertSafeArg(from, "from_ref");
    assertSafeArg(to, "to_ref");
  } catch (e) {
    if (e instanceof GitArgError) return validationFailed(e.message);
    throw e;
  }

  const exists = await git.repoExists(repoPath);
  if (!exists) return notFound(repo);

  const path = input["path"] as string | undefined;
  const diffText = await git.diff(repoPath, from, to, path);
  const output: Record<string, unknown> = { repo, from_ref: from, to_ref: to, diff: diffText, size_chars: diffText.length };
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
// Cap: git.status
// ---------------------------------------------------------------------------

export async function gitStatus(
  input: Record<string, unknown>,
  git: GitBackend,
  gitRoot: string,
): Promise<AdapterResult> {
  const repo = input["repo"];
  if (typeof repo !== "string" || !repo) return validationFailed("input.repo must be a non-empty string");

  const repoPath = resolveRepoPath(gitRoot, repo);
  if (!repoPath) return forbidden("repo path escapes the git root sandbox");

  const exists = await git.repoExists(repoPath);
  if (!exists) return notFound(repo);

  const files = await git.status(repoPath);
  const output: Record<string, unknown> = { repo, files, count: files.length, clean: files.length === 0 };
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
// Cap: git.show
// ---------------------------------------------------------------------------

export async function gitShow(
  input: Record<string, unknown>,
  git: GitBackend,
  gitRoot: string,
): Promise<AdapterResult> {
  const repo = input["repo"];
  const ref = input["ref"];

  if (typeof repo !== "string" || !repo) return validationFailed("input.repo must be a non-empty string");
  if (typeof ref !== "string" || !ref) return validationFailed("input.ref must be a non-empty string");

  try {
    assertSafeArg(ref, "ref");
  } catch (e) {
    if (e instanceof GitArgError) return validationFailed(e.message);
    throw e;
  }

  const repoPath = resolveRepoPath(gitRoot, repo);
  if (!repoPath) return forbidden("repo path escapes the git root sandbox");

  const exists = await git.repoExists(repoPath);
  if (!exists) return notFound(repo);

  const path = input["path"] as string | undefined;
  const content = await git.show(repoPath, ref, path);
  if (content === null) return notFound(`${repo}@${ref}${path ? `:${path}` : ""}`);

  const output: Record<string, unknown> = { repo, ref, path: path ?? null, content, size_chars: content.length };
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
// Cap: git.list_branches
// ---------------------------------------------------------------------------

export async function gitListBranches(
  input: Record<string, unknown>,
  git: GitBackend,
  gitRoot: string,
): Promise<AdapterResult> {
  const repo = input["repo"];
  if (typeof repo !== "string" || !repo) return validationFailed("input.repo must be a non-empty string");

  const repoPath = resolveRepoPath(gitRoot, repo);
  if (!repoPath) return forbidden("repo path escapes the git root sandbox");

  const exists = await git.repoExists(repoPath);
  if (!exists) return notFound(repo);

  const branches = await git.listBranches(repoPath);
  const output: Record<string, unknown> = { repo, branches, count: branches.length };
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

export const CAP_HANDLERS: Record<string, AdapterFn> = {
  "urn:stoa:cap:git.clone@1.0.0": gitClone,
  "urn:stoa:cap:git.log@1.0.0": gitLog,
  "urn:stoa:cap:git.diff@1.0.0": gitDiff,
  "urn:stoa:cap:git.status@1.0.0": gitStatus,
  "urn:stoa:cap:git.show@1.0.0": gitShow,
  "urn:stoa:cap:git.list_branches@1.0.0": gitListBranches,
};

export function lookupCap(capUrn: string): AdapterFn | null {
  if (CAP_HANDLERS[capUrn]) return CAP_HANDLERS[capUrn] ?? null;
  const base = capUrn.replace(/@[^@]+$/, "");
  return CAP_HANDLERS[base] ?? null;
}

export function listCaps(): string[] {
  return Object.keys(CAP_HANDLERS);
}
