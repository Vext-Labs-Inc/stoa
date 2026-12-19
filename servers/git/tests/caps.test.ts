/**
 * caps.test.ts — Unit tests for @stoa/server-git.
 *
 * Tests:
 *   1. Discovery — manifest lists all 6 caps
 *   2. git.clone happy path
 *   3. git.log happy path after clone
 *   4. git.diff returns diff text
 *   5. git.status returns clean for fresh clone
 *   6. git.show returns file content at HEAD
 *   7. git.list_branches returns branch list
 *   8. validation_failed for missing required fields
 *   9. forbidden for unsafe URL (shell metacharacters)
 *  10. forbidden for path traversal in repo name
 *  11. not_found for unknown repo
 *  12. assertSafeArg rejects metacharacters
 */

import { describe, it, expect, beforeEach } from "vitest";
import {
  gitClone,
  gitLog,
  gitDiff,
  gitStatus,
  gitShow,
  gitListBranches,
  listCaps,
  assertSafeArg,
  GitArgError,
  isSafeCloneUrl,
  GitBackend,
  GitCommit,
  GitFileStatus,
} from "../src/caps";
import { MANIFEST } from "../src/manifest";

// ---------------------------------------------------------------------------
// Mock GitBackend
// ---------------------------------------------------------------------------

function makeMockGit(): GitBackend & { repos: Map<string, { commits: GitCommit[]; branches: string[]; status: GitFileStatus[]; files: Map<string, string> }> } {
  const repos = new Map<string, {
    commits: GitCommit[];
    branches: string[];
    status: GitFileStatus[];
    files: Map<string, string>;
  }>();
  return {
    repos,
    async clone(url, dest) {
      repos.set(dest, {
        commits: [{ hash: "deadbeef", author: "Test <test@test.com>", date: "2026-01-01T00:00:00Z", message: "init" }],
        branches: ["main", "dev"],
        status: [],
        files: new Map([["HEAD:README.md", `# From ${url}`]]),
      });
      return { success: true };
    },
    async log(repoPath, options) {
      const repo = repos.get(repoPath);
      if (!repo) return [];
      return repo.commits.slice(0, options.limit ?? 50);
    },
    async diff(repoPath, fromRef, toRef) {
      if (!repos.has(repoPath)) return "";
      return `--- a/file@${fromRef}\n+++ b/file@${toRef}\n`;
    },
    async status(repoPath) {
      return repos.get(repoPath)?.status ?? [];
    },
    async show(repoPath, ref, path) {
      const repo = repos.get(repoPath);
      if (!repo) return null;
      return repo.files.get(`${ref}:${path ?? "README.md"}`) ?? null;
    },
    async listBranches(repoPath) {
      return repos.get(repoPath)?.branches ?? [];
    },
    async repoExists(path) {
      return repos.has(path);
    },
  };
}

const GIT_ROOT = "/git-sandbox";

// ---------------------------------------------------------------------------
// Test 1: Discovery
// ---------------------------------------------------------------------------

describe("discovery", () => {
  it("manifest lists 6 cap URNs", () => {
    const caps = listCaps();
    expect(caps).toHaveLength(6);
    expect(caps).toContain("urn:stoa:cap:git.clone@1.0.0");
    expect(caps).toContain("urn:stoa:cap:git.log@1.0.0");
    expect(caps).toContain("urn:stoa:cap:git.diff@1.0.0");
    expect(caps).toContain("urn:stoa:cap:git.status@1.0.0");
    expect(caps).toContain("urn:stoa:cap:git.show@1.0.0");
    expect(caps).toContain("urn:stoa:cap:git.list_branches@1.0.0");
  });

  it("MANIFEST conformance level is full (L4)", () => {
    expect(MANIFEST.conformance.level).toBe("full");
  });

  it("MANIFEST spec_version is stoa-0.1", () => {
    expect(MANIFEST.spec_version).toBe("stoa-0.1");
  });
});

// ---------------------------------------------------------------------------
// Test 2: git.clone happy path
// ---------------------------------------------------------------------------

describe("git.clone", () => {
  let git: ReturnType<typeof makeMockGit>;
  beforeEach(() => { git = makeMockGit(); });

  it("clones a valid HTTPS URL and returns a state_delta with op=create", async () => {
    const result = await gitClone(
      { url: "https://github.com/example/repo.git", dest: "my-repo" },
      git,
      GIT_ROOT,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error();
    expect(result.output["dest"]).toBe("my-repo");
    expect(result.state_delta?.changeset[0]?.op).toBe("create");
    expect(result.side_effects?.[0]?.kind).toBe("external.git.clone");
  });
});

// ---------------------------------------------------------------------------
// Test 3: git.log happy path
// ---------------------------------------------------------------------------

describe("git.log", () => {
  let git: ReturnType<typeof makeMockGit>;
  beforeEach(async () => {
    git = makeMockGit();
    await gitClone({ url: "https://github.com/example/repo.git", dest: "my-repo" }, git, GIT_ROOT);
  });

  it("returns commits for a cloned repo", async () => {
    const result = await gitLog({ repo: "my-repo" }, git, GIT_ROOT);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error();
    const commits = result.output["commits"] as GitCommit[];
    expect(commits.length).toBeGreaterThan(0);
    expect(commits[0]!.hash).toBe("deadbeef");
  });
});

// ---------------------------------------------------------------------------
// Test 4: git.diff
// ---------------------------------------------------------------------------

describe("git.diff", () => {
  let git: ReturnType<typeof makeMockGit>;
  beforeEach(async () => {
    git = makeMockGit();
    await gitClone({ url: "https://github.com/example/repo.git", dest: "my-repo" }, git, GIT_ROOT);
  });

  it("returns diff text between two refs", async () => {
    const result = await gitDiff({ repo: "my-repo", from_ref: "abc123", to_ref: "def456" }, git, GIT_ROOT);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error();
    const diff = result.output["diff"] as string;
    expect(diff).toContain("---");
    expect(diff).toContain("+++");
  });
});

// ---------------------------------------------------------------------------
// Test 5: git.status
// ---------------------------------------------------------------------------

describe("git.status", () => {
  let git: ReturnType<typeof makeMockGit>;
  beforeEach(async () => {
    git = makeMockGit();
    await gitClone({ url: "https://github.com/example/repo.git", dest: "my-repo" }, git, GIT_ROOT);
  });

  it("returns clean=true for a fresh clone", async () => {
    const result = await gitStatus({ repo: "my-repo" }, git, GIT_ROOT);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error();
    expect(result.output["clean"]).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Test 6: git.show
// ---------------------------------------------------------------------------

describe("git.show", () => {
  let git: ReturnType<typeof makeMockGit>;
  beforeEach(async () => {
    git = makeMockGit();
    await gitClone({ url: "https://github.com/example/repo.git", dest: "my-repo" }, git, GIT_ROOT);
  });

  it("shows file content at HEAD", async () => {
    const result = await gitShow({ repo: "my-repo", ref: "HEAD", path: "README.md" }, git, GIT_ROOT);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error();
    const content = result.output["content"] as string;
    expect(content).toContain("From https");
  });

  it("returns not_found for an unknown ref/path combination", async () => {
    const result = await gitShow({ repo: "my-repo", ref: "HEAD", path: "nonexistent.ts" }, git, GIT_ROOT);
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error();
    expect(result.error.code).toBe("not_found");
  });
});

// ---------------------------------------------------------------------------
// Test 7: git.list_branches
// ---------------------------------------------------------------------------

describe("git.list_branches", () => {
  let git: ReturnType<typeof makeMockGit>;
  beforeEach(async () => {
    git = makeMockGit();
    await gitClone({ url: "https://github.com/example/repo.git", dest: "my-repo" }, git, GIT_ROOT);
  });

  it("returns branch list", async () => {
    const result = await gitListBranches({ repo: "my-repo" }, git, GIT_ROOT);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error();
    const branches = result.output["branches"] as string[];
    expect(branches).toContain("main");
    expect(branches).toContain("dev");
  });
});

// ---------------------------------------------------------------------------
// Test 8: validation_failed for missing fields
// ---------------------------------------------------------------------------

describe("validation_failed", () => {
  let git: ReturnType<typeof makeMockGit>;
  beforeEach(() => { git = makeMockGit(); });

  it("git.clone fails when url is missing", async () => {
    const result = await gitClone({ dest: "my-repo" }, git, GIT_ROOT);
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error();
    expect(result.error.code).toBe("validation_failed");
  });

  it("git.log fails when repo is missing", async () => {
    const result = await gitLog({}, git, GIT_ROOT);
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error();
    expect(result.error.code).toBe("validation_failed");
  });

  it("git.diff fails when from_ref is missing", async () => {
    const result = await gitDiff({ repo: "r", to_ref: "HEAD" }, git, GIT_ROOT);
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error();
    expect(result.error.code).toBe("validation_failed");
  });
});

// ---------------------------------------------------------------------------
// Test 9: forbidden for unsafe clone URL
// ---------------------------------------------------------------------------

describe("forbidden — unsafe URLs", () => {
  let git: ReturnType<typeof makeMockGit>;
  beforeEach(() => { git = makeMockGit(); });

  it("rejects file:// URLs with forbidden", async () => {
    const result = await gitClone({ url: "file:///etc/passwd", dest: "evil" }, git, GIT_ROOT);
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error();
    expect(result.error.code).toBe("forbidden");
  });

  it("rejects URLs with shell metacharacters", async () => {
    const result = await gitClone({ url: "https://example.com/repo;rm -rf /", dest: "evil" }, git, GIT_ROOT);
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error();
    expect(result.error.code).toBe("forbidden");
  });

  it("isSafeCloneUrl accepts legitimate HTTPS URL", () => {
    expect(isSafeCloneUrl("https://github.com/Vext-Labs-Inc/stoa.git")).toBe(true);
  });

  it("isSafeCloneUrl rejects file:// scheme", () => {
    expect(isSafeCloneUrl("file:///etc/passwd")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Test 10: forbidden for path traversal in repo name
// ---------------------------------------------------------------------------

describe("forbidden — path traversal in repo name", () => {
  let git: ReturnType<typeof makeMockGit>;
  beforeEach(() => { git = makeMockGit(); });

  it("rejects repo name with .. traversal", async () => {
    const result = await gitLog({ repo: "../../etc" }, git, GIT_ROOT);
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error();
    expect(result.error.code).toBe("forbidden");
  });
});

// ---------------------------------------------------------------------------
// Test 11: not_found for unknown repo
// ---------------------------------------------------------------------------

describe("not_found", () => {
  let git: ReturnType<typeof makeMockGit>;
  beforeEach(() => { git = makeMockGit(); });

  it("git.status returns not_found for uncloned repo", async () => {
    const result = await gitStatus({ repo: "doesnt-exist" }, git, GIT_ROOT);
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error();
    expect(result.error.code).toBe("not_found");
  });
});

// ---------------------------------------------------------------------------
// Test 12: assertSafeArg
// ---------------------------------------------------------------------------

describe("assertSafeArg", () => {
  it("passes for a normal branch name", () => {
    expect(() => assertSafeArg("main", "branch")).not.toThrow();
    expect(() => assertSafeArg("feature/my-feature", "branch")).not.toThrow();
  });

  it("throws GitArgError for a branch with a semicolon", () => {
    expect(() => assertSafeArg("main;rm -rf /", "branch")).toThrow(GitArgError);
  });

  it("throws GitArgError for a branch with a backtick", () => {
    expect(() => assertSafeArg("main`id`", "branch")).toThrow(GitArgError);
  });

  it("throws GitArgError for a branch with a space", () => {
    expect(() => assertSafeArg("main branch", "branch")).toThrow(GitArgError);
  });
});
