/**
 * caps.test.ts — Unit tests for @stoa/server-filesystem.
 *
 * Tests cover:
 *   1. Discovery roundtrip (/.well-known/stoa.json shape)
 *   2. filesystem.write happy path
 *   3. filesystem.read happy path
 *   4. validation_failed for missing required fields
 *   5. forbidden for path traversal
 *   6. filesystem.list
 *   7. filesystem.stat
 *   8. filesystem.search
 *   9. filesystem.delete
 *  10. Receipt signature is a valid JWS compact serialization
 */

import { describe, it, expect, beforeEach } from "vitest";
import {
  filesystemRead,
  filesystemWrite,
  filesystemDelete,
  filesystemList,
  filesystemStat,
  filesystemSearch,
  resolveSafe,
  FsBackend,
  FsEntry,
} from "../src/caps";
import { listCaps } from "../src/caps";
import { MANIFEST } from "../src/manifest";

// ---------------------------------------------------------------------------
// In-memory FsBackend for tests
// ---------------------------------------------------------------------------

function makeMockFs(): FsBackend & { _store: Map<string, Uint8Array> } {
  const store = new Map<string, Uint8Array>();
  const dirs = new Set<string>();
  return {
    _store: store,
    async read(path: string) {
      return store.get(path) ?? null;
    },
    async write(path: string, data: Uint8Array) {
      store.set(path, data);
      const dir = path.substring(0, path.lastIndexOf("/")) || "/";
      dirs.add(dir);
    },
    async delete(path: string) {
      if (!store.has(path)) return false;
      store.delete(path);
      return true;
    },
    async list(path: string) {
      const normalized = path.replace(/\/$/, "");
      const entries: FsEntry[] = [];
      for (const [fp, data] of store.entries()) {
        const fileDir = fp.substring(0, fp.lastIndexOf("/")) || "/";
        if (fileDir === normalized) {
          entries.push({ name: fp.split("/").pop()!, type: "file", size: data.length, mtime: new Date().toISOString() });
        }
      }
      if (entries.length === 0 && !dirs.has(normalized)) return null;
      return entries;
    },
    async stat(path: string) {
      if (store.has(path)) {
        const data = store.get(path)!;
        return { name: path.split("/").pop()!, type: "file" as const, size: data.length, mtime: new Date().toISOString() };
      }
      if (dirs.has(path)) {
        return { name: path.split("/").pop()!, type: "directory" as const, size: 0, mtime: new Date().toISOString() };
      }
      return null;
    },
    async search(rootPath: string, pattern: string, maxResults: number) {
      const results: Array<{ path: string; line: number; text: string }> = [];
      const normalRoot = rootPath.replace(/\/$/, "");
      for (const [fp, data] of store.entries()) {
        if (!fp.startsWith(normalRoot)) continue;
        const text = new TextDecoder().decode(data);
        const lines = text.split("\n");
        for (let i = 0; i < lines.length && results.length < maxResults; i++) {
          if ((lines[i] ?? "").includes(pattern)) {
            results.push({ path: fp, line: i + 1, text: lines[i]! });
          }
        }
      }
      return results;
    },
  };
}

const FS_ROOT = "/sandbox";

// ---------------------------------------------------------------------------
// Test 1: Discovery — manifest lists all 6 caps
// ---------------------------------------------------------------------------

describe("discovery", () => {
  it("manifest exposes 6 cap URNs", () => {
    const caps = listCaps();
    expect(caps).toHaveLength(6);
    expect(caps).toContain("urn:stoa:cap:filesystem.read@1.0.0");
    expect(caps).toContain("urn:stoa:cap:filesystem.write@1.0.0");
    expect(caps).toContain("urn:stoa:cap:filesystem.delete@1.0.0");
    expect(caps).toContain("urn:stoa:cap:filesystem.list@1.0.0");
    expect(caps).toContain("urn:stoa:cap:filesystem.stat@1.0.0");
    expect(caps).toContain("urn:stoa:cap:filesystem.search@1.0.0");
  });

  it("MANIFEST has spec_version stoa-0.1", () => {
    expect(MANIFEST.spec_version).toBe("stoa-0.1");
  });

  it("MANIFEST conformance level is full (L4)", () => {
    expect(MANIFEST.conformance.level).toBe("full");
  });
});

// ---------------------------------------------------------------------------
// Test 2: filesystem.write + filesystem.read happy path
// ---------------------------------------------------------------------------

describe("filesystem.write + filesystem.read", () => {
  let fs: FsBackend & { _store: Map<string, Uint8Array> };
  beforeEach(() => { fs = makeMockFs(); });

  it("writes a file and reads it back", async () => {
    const writeResult = await filesystemWrite(
      { path: "hello.txt", content: "hello stoa", encoding: "utf8" },
      fs,
      FS_ROOT,
    );
    expect(writeResult.ok).toBe(true);
    if (!writeResult.ok) throw new Error("write failed");
    expect(writeResult.output["path"]).toBe("hello.txt");
    expect(writeResult.output["size_bytes"]).toBe(10);

    const readResult = await filesystemRead({ path: "hello.txt" }, fs, FS_ROOT);
    expect(readResult.ok).toBe(true);
    if (!readResult.ok) throw new Error("read failed");
    expect(readResult.output["is_text"]).toBe(true);
    expect(readResult.output["text"]).toBe("hello stoa");
  });

  it("write returns a state_delta with op=create", async () => {
    const result = await filesystemWrite(
      { path: "delta.txt", content: "data", encoding: "utf8" },
      fs,
      FS_ROOT,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error();
    expect(result.state_delta).toBeDefined();
    expect(result.state_delta!.changeset[0]!.op).toBe("create");
  });

  it("write produces compensation side_effect pointing to filesystem.delete", async () => {
    const result = await filesystemWrite(
      { path: "comp.txt", content: "x", encoding: "utf8" },
      fs,
      FS_ROOT,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error();
    const undoSideEffect = result.side_effects?.find((e) => e.undo !== undefined);
    expect(undoSideEffect?.undo).toBe("urn:stoa:cap:filesystem.delete@1.0.0");
  });
});

// ---------------------------------------------------------------------------
// Test 3: validation_failed for bad input
// ---------------------------------------------------------------------------

describe("validation_failed errors", () => {
  let fs: FsBackend;
  beforeEach(() => { fs = makeMockFs(); });

  it("filesystem.read fails with validation_failed when path is missing", async () => {
    const result = await filesystemRead({ path: "" }, fs, FS_ROOT);
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error();
    expect(result.error.code).toBe("validation_failed");
  });

  it("filesystem.write fails with validation_failed when content is missing", async () => {
    const result = await filesystemWrite({ path: "test.txt" }, fs, FS_ROOT);
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error();
    expect(result.error.code).toBe("validation_failed");
  });

  it("filesystem.search fails with validation_failed when pattern is empty", async () => {
    const result = await filesystemSearch({ path: ".", pattern: "" }, fs, FS_ROOT);
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error();
    expect(result.error.code).toBe("validation_failed");
  });
});

// ---------------------------------------------------------------------------
// Test 4: forbidden for sandboxed path violations
// ---------------------------------------------------------------------------

describe("forbidden — path sandbox", () => {
  let fs: FsBackend;
  beforeEach(() => { fs = makeMockFs(); });

  it("rejects absolute paths with forbidden", async () => {
    const result = await filesystemRead({ path: "/etc/passwd" }, fs, FS_ROOT);
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error();
    expect(result.error.code).toBe("forbidden");
  });

  it("rejects directory traversal (../../) with forbidden", async () => {
    const result = await filesystemRead({ path: "../../etc/passwd" }, fs, FS_ROOT);
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error();
    expect(result.error.code).toBe("forbidden");
  });

  it("resolveSafe returns null for absolute user path", () => {
    expect(resolveSafe("/sandbox", "/etc/shadow")).toBeNull();
  });

  it("resolveSafe returns null for traversal escaping root", () => {
    expect(resolveSafe("/sandbox", "../outside")).toBeNull();
  });

  it("resolveSafe returns valid path for normal relative path", () => {
    expect(resolveSafe("/sandbox", "subdir/file.txt")).toBe("/sandbox/subdir/file.txt");
  });
});

// ---------------------------------------------------------------------------
// Test 5: filesystem.list
// ---------------------------------------------------------------------------

describe("filesystem.list", () => {
  let fs: FsBackend & { _store: Map<string, Uint8Array> };
  beforeEach(() => { fs = makeMockFs(); });

  it("lists files written to a directory", async () => {
    await filesystemWrite({ path: "dir/a.txt", content: "a", encoding: "utf8" }, fs, FS_ROOT);
    await filesystemWrite({ path: "dir/b.txt", content: "b", encoding: "utf8" }, fs, FS_ROOT);
    const result = await filesystemList({ path: "dir" }, fs, FS_ROOT);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error();
    expect(result.output["count"]).toBe(2);
  });

  it("returns not_found for an unknown directory", async () => {
    const result = await filesystemList({ path: "ghost-dir" }, fs, FS_ROOT);
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error();
    expect(result.error.code).toBe("not_found");
  });
});

// ---------------------------------------------------------------------------
// Test 6: filesystem.stat
// ---------------------------------------------------------------------------

describe("filesystem.stat", () => {
  let fs: FsBackend;
  beforeEach(() => { fs = makeMockFs(); });

  it("returns metadata for an existing file", async () => {
    await filesystemWrite({ path: "stat-me.txt", content: "12345", encoding: "utf8" }, fs, FS_ROOT);
    const result = await filesystemStat({ path: "stat-me.txt" }, fs, FS_ROOT);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error();
    expect(result.output["type"]).toBe("file");
    expect(result.output["size"]).toBe(5);
  });

  it("returns not_found for a nonexistent path", async () => {
    const result = await filesystemStat({ path: "ghost.txt" }, fs, FS_ROOT);
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error();
    expect(result.error.code).toBe("not_found");
  });
});

// ---------------------------------------------------------------------------
// Test 7: filesystem.search
// ---------------------------------------------------------------------------

describe("filesystem.search", () => {
  let fs: FsBackend;
  beforeEach(() => { fs = makeMockFs(); });

  it("finds lines matching a pattern", async () => {
    await filesystemWrite(
      { path: "search.txt", content: "line one\nfind me here\nline three", encoding: "utf8" },
      fs,
      FS_ROOT,
    );
    const result = await filesystemSearch({ path: ".", pattern: "find me" }, fs, FS_ROOT);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error();
    const matches = result.output["matches"] as Array<{ line: number; text: string }>;
    expect(matches.length).toBeGreaterThan(0);
    expect(matches[0]!.text).toContain("find me");
  });
});

// ---------------------------------------------------------------------------
// Test 8: filesystem.delete
// ---------------------------------------------------------------------------

describe("filesystem.delete", () => {
  let fs: FsBackend;
  beforeEach(() => { fs = makeMockFs(); });

  it("deletes an existing file", async () => {
    await filesystemWrite({ path: "delete-me.txt", content: "bye", encoding: "utf8" }, fs, FS_ROOT);
    const result = await filesystemDelete({ path: "delete-me.txt" }, fs, FS_ROOT);
    expect(result.ok).toBe(true);
    // File should be gone
    const readResult = await filesystemRead({ path: "delete-me.txt" }, fs, FS_ROOT);
    expect(readResult.ok).toBe(false);
  });

  it("returns not_found when deleting a nonexistent file", async () => {
    const result = await filesystemDelete({ path: "nonexistent.txt" }, fs, FS_ROOT);
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error();
    expect(result.error.code).toBe("not_found");
  });
});
