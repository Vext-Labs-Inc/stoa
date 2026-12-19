/**
 * @stoa/knowledge — fetch tests.
 *
 * Tests:
 * 1. fetchArtifact returns null for an unknown cap_urn
 * 2. registerArtifact + fetchArtifact returns the correct artifact
 * 3. Cache: second call returns cached artifact without re-fetching
 * 4. fresh: true bypasses cache and re-fetches from manifest
 * 5. registerArtifact rejects an invalid artifact
 * 6. registerManifest registers multiple artifacts at once
 * 7. _clearCache clears the cache
 */

import { describe, it, expect, beforeEach } from "vitest";
import {
  fetchArtifact,
  registerArtifact,
  registerManifest,
  _clearCache,
} from "../src/fetch.js";
import type { KnowledgeArtifact } from "../src/types.js";

// ---------------------------------------------------------------------------
// Fixture
// ---------------------------------------------------------------------------

const NOW = Math.floor(Date.now() / 1000);

function makeArtifact(capSuffix: string): KnowledgeArtifact {
  return {
    cap_urn: `urn:stoa:cap:cal.events.${capSuffix}@1.0.0`,
    summary: `Test artifact for cal.events.${capSuffix}. Creates calendar events for testing.`,
    safety_class: "medium",
    when_not_to_use: ["Do not use in read-only mode."],
    prerequisite_caps: [],
    successor_caps: [],
    error_recovery: [],
    cost_signals: [],
    examples: [],
    ts: NOW,
    sig: "v0sig.test",
  };
}

beforeEach(() => {
  _clearCache();
});

// ---------------------------------------------------------------------------
// 1. Unknown cap_urn → null
// ---------------------------------------------------------------------------

describe("fetchArtifact()", () => {
  it("returns null for an unknown cap_urn", async () => {
    const result = await fetchArtifact("urn:stoa:cap:does.not.exist@9.9.9");
    expect(result).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// 2. Register + fetch
// ---------------------------------------------------------------------------

describe("registerArtifact() + fetchArtifact()", () => {
  it("returns the correct artifact after registration", async () => {
    const artifact = makeArtifact("create");
    registerArtifact(artifact);

    const result = await fetchArtifact("urn:stoa:cap:cal.events.create@1.0.0");
    expect(result).not.toBeNull();
    expect(result!.cap_urn).toBe("urn:stoa:cap:cal.events.create@1.0.0");
    expect(result!.summary).toContain("create");
  });

  it("returns distinct artifacts for different cap_urns", async () => {
    registerArtifact(makeArtifact("create"));
    registerArtifact(makeArtifact("delete"));

    const create = await fetchArtifact("urn:stoa:cap:cal.events.create@1.0.0");
    const del = await fetchArtifact("urn:stoa:cap:cal.events.delete@1.0.0");

    expect(create!.cap_urn).not.toBe(del!.cap_urn);
  });
});

// ---------------------------------------------------------------------------
// 3. Cache
// ---------------------------------------------------------------------------

describe("cache", () => {
  it("returns the same object reference on second call (cache hit)", async () => {
    const artifact = makeArtifact("cached");
    registerArtifact(artifact);

    const first = await fetchArtifact("urn:stoa:cap:cal.events.cached@1.0.0");
    const second = await fetchArtifact("urn:stoa:cap:cal.events.cached@1.0.0");

    // Same reference — cache returned the same object
    expect(first).toBe(second);
  });
});

// ---------------------------------------------------------------------------
// 4. fresh: true bypasses cache
// ---------------------------------------------------------------------------

describe("fresh option", () => {
  it("fresh: true returns the artifact from the manifest (not a null from cleared cache)", async () => {
    const artifact = makeArtifact("fresh");
    registerArtifact(artifact);

    // Populate cache
    await fetchArtifact("urn:stoa:cap:cal.events.fresh@1.0.0");

    // fetch with fresh: true — manifest is still registered, so should still return it
    const result = await fetchArtifact("urn:stoa:cap:cal.events.fresh@1.0.0", { fresh: true });
    expect(result).not.toBeNull();
    expect(result!.cap_urn).toBe("urn:stoa:cap:cal.events.fresh@1.0.0");
  });
});

// ---------------------------------------------------------------------------
// 5. Rejects invalid artifact
// ---------------------------------------------------------------------------

describe("registerArtifact() validation", () => {
  it("throws when the artifact is missing required fields", () => {
    expect(() =>
      registerArtifact({ cap_urn: "not-a-valid-urn" } as never)
    ).toThrow();
  });

  it("throws when cap_urn is not a stoa cap URN", () => {
    expect(() =>
      registerArtifact({ ...makeArtifact("bad"), cap_urn: "not:a:stoa:cap" } as never)
    ).toThrow(/cap_urn/i);
  });
});

// ---------------------------------------------------------------------------
// 6. registerManifest
// ---------------------------------------------------------------------------

describe("registerManifest()", () => {
  it("registers multiple artifacts and all are fetchable", async () => {
    registerManifest([
      makeArtifact("batch-a"),
      makeArtifact("batch-b"),
      makeArtifact("batch-c"),
    ]);

    for (const suffix of ["batch-a", "batch-b", "batch-c"]) {
      const result = await fetchArtifact(`urn:stoa:cap:cal.events.${suffix}@1.0.0`);
      expect(result).not.toBeNull();
      expect(result!.cap_urn).toBe(`urn:stoa:cap:cal.events.${suffix}@1.0.0`);
    }
  });
});

// ---------------------------------------------------------------------------
// 7. _clearCache
// ---------------------------------------------------------------------------

describe("_clearCache()", () => {
  it("clears cached entries (manifest entries are still available)", async () => {
    const artifact = makeArtifact("clear-test");
    registerArtifact(artifact);

    const before = await fetchArtifact("urn:stoa:cap:cal.events.clear-test@1.0.0");
    expect(before).not.toBeNull();

    _clearCache();

    // After cache clear, manifest is still registered → should still work
    const after = await fetchArtifact("urn:stoa:cap:cal.events.clear-test@1.0.0");
    expect(after).not.toBeNull();
  });
});
