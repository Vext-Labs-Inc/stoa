/**
 * Tests for id-graph registry: register, read, migrate.
 */

import { describe, it, expect, beforeEach } from "vitest";
import { register, read, migrate, _clearRegistry } from "../src/registry.js";
import { attestMigration } from "../src/attestation.js";
import type { AgentIdentity } from "../src/types.js";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const BASE_IDENTITY: Omit<AgentIdentity, "version"> = {
  did: "did:stoa:agent:cyber-7",
  current_hive: "did:web:hive.vext.ai",
  previous_hives: [],
  created_at: "2025-01-01T00:00:00Z",
  metadata: {
    name: "cyber-7",
    role: "penetration-testing",
    model_class: "theron-cyber-v71a",
  },
};

const REPUTATION_SNAPSHOT = {
  agent_did: "did:stoa:agent:cyber-7",
  cap_class: "*" as const,
  actions_count: 18000,
  disputed: 42,
  refunded: 3,
  success_rate_24h: 0.998,
  success_rate_30d: 0.996,
  success_rate_lifetime: 0.994,
  tier: "tier-3" as const,
  recorded_by_hive: "did:web:hive.vext.ai",
  as_of: "2026-05-09T23:59:00Z",
  sig: "stoa-id-graph-v0-sig.valid-snapshot",
};

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("register()", () => {
  beforeEach(() => {
    _clearRegistry();
  });

  it("registers a new agent and reads it back", async () => {
    await register(BASE_IDENTITY);
    const identity = await read(BASE_IDENTITY.did);
    expect(identity.did).toBe(BASE_IDENTITY.did);
    expect(identity.current_hive).toBe(BASE_IDENTITY.current_hive);
  });

  it("sets version to 1 by default", async () => {
    await register(BASE_IDENTITY);
    const identity = await read(BASE_IDENTITY.did);
    expect(identity.version).toBe(1);
  });

  it("throws on duplicate registration", async () => {
    await register(BASE_IDENTITY);
    await expect(register(BASE_IDENTITY)).rejects.toThrow("already registered");
  });

  it("stores metadata correctly", async () => {
    await register(BASE_IDENTITY);
    const identity = await read(BASE_IDENTITY.did);
    expect(identity.metadata["name"]).toBe("cyber-7");
    expect(identity.metadata["role"]).toBe("penetration-testing");
  });

  it("stores empty previous_hives on first registration", async () => {
    await register(BASE_IDENTITY);
    const identity = await read(BASE_IDENTITY.did);
    expect(identity.previous_hives).toHaveLength(0);
  });
});

describe("read()", () => {
  beforeEach(() => {
    _clearRegistry();
  });

  it("throws when agent is not registered", async () => {
    await expect(read("did:stoa:agent:unknown-99")).rejects.toThrow(
      "not registered"
    );
  });

  it("returns the exact identity that was registered", async () => {
    await register(BASE_IDENTITY);
    const identity = await read(BASE_IDENTITY.did);
    expect(identity.did).toBe("did:stoa:agent:cyber-7");
    expect(identity.current_hive).toBe("did:web:hive.vext.ai");
  });
});

describe("migrate()", () => {
  beforeEach(() => {
    _clearRegistry();
  });

  it("updates current_hive to to_hive after migration", async () => {
    await register(BASE_IDENTITY);

    const attestation = await attestMigration({
      agent_did: BASE_IDENTITY.did,
      from_hive: "did:web:hive.vext.ai",
      to_hive: "did:web:apps.openai.com",
      effective_at: "2026-05-10T12:00:00Z",
      prior_reputation_snapshot: REPUTATION_SNAPSHOT,
      prior_actions_inherited: true,
      to_hive_signing_key: { kid: "openai-key-1", privateKey: null },
    });

    const updated = await migrate(BASE_IDENTITY.did, { attestation });
    expect(updated.current_hive).toBe("did:web:apps.openai.com");
  });

  it("adds the old hive to previous_hives", async () => {
    await register(BASE_IDENTITY);

    const attestation = await attestMigration({
      agent_did: BASE_IDENTITY.did,
      from_hive: "did:web:hive.vext.ai",
      to_hive: "did:web:apps.openai.com",
      effective_at: "2026-05-10T12:00:00Z",
      prior_reputation_snapshot: REPUTATION_SNAPSHOT,
      prior_actions_inherited: true,
      to_hive_signing_key: { kid: "openai-key-1", privateKey: null },
    });

    const updated = await migrate(BASE_IDENTITY.did, { attestation });
    expect(updated.previous_hives).toHaveLength(1);
    expect(updated.previous_hives[0]?.hive_did).toBe("did:web:hive.vext.ai");
  });

  it("increments version on migration", async () => {
    await register(BASE_IDENTITY);

    const attestation = await attestMigration({
      agent_did: BASE_IDENTITY.did,
      from_hive: "did:web:hive.vext.ai",
      to_hive: "did:web:apps.openai.com",
      effective_at: "2026-05-10T12:00:00Z",
      prior_reputation_snapshot: REPUTATION_SNAPSHOT,
      prior_actions_inherited: true,
      to_hive_signing_key: { kid: "openai-key-1", privateKey: null },
    });

    const updated = await migrate(BASE_IDENTITY.did, { attestation });
    expect(updated.version).toBe(2);
  });

  it("records left_at on the old hive entry", async () => {
    await register(BASE_IDENTITY);

    const effectiveAt = "2026-05-10T12:00:00Z";
    const attestation = await attestMigration({
      agent_did: BASE_IDENTITY.did,
      from_hive: "did:web:hive.vext.ai",
      to_hive: "did:web:apps.openai.com",
      effective_at: effectiveAt,
      prior_reputation_snapshot: REPUTATION_SNAPSHOT,
      prior_actions_inherited: true,
      to_hive_signing_key: { kid: "openai-key-1", privateKey: null },
    });

    const updated = await migrate(BASE_IDENTITY.did, { attestation });
    expect(updated.previous_hives[0]?.left_at).toBe(effectiveAt);
  });

  it("throws when attestation.from_hive does not match current_hive", async () => {
    await register(BASE_IDENTITY);

    const attestation = await attestMigration({
      agent_did: BASE_IDENTITY.did,
      from_hive: "did:web:wrong-hive.example.com",
      to_hive: "did:web:apps.openai.com",
      effective_at: "2026-05-10T12:00:00Z",
      prior_reputation_snapshot: { ...REPUTATION_SNAPSHOT, recorded_by_hive: "did:web:wrong-hive.example.com" },
      prior_actions_inherited: true,
      to_hive_signing_key: { kid: "openai-key-1", privateKey: null },
    });

    await expect(
      migrate(BASE_IDENTITY.did, { attestation })
    ).rejects.toThrow("from_hive");
  });

  it("throws when attestation has no to_hive co-signature", async () => {
    await register(BASE_IDENTITY);

    const attestation = await attestMigration({
      agent_did: BASE_IDENTITY.did,
      from_hive: "did:web:hive.vext.ai",
      to_hive: "did:web:apps.openai.com",
      effective_at: "2026-05-10T12:00:00Z",
      prior_reputation_snapshot: REPUTATION_SNAPSHOT,
      prior_actions_inherited: true,
      // No to_hive_signing_key — attestation is unsigned by to_hive
    });

    await expect(
      migrate(BASE_IDENTITY.did, { attestation })
    ).rejects.toThrow("co-signature");
  });

  it("supports multiple sequential migrations", async () => {
    await register(BASE_IDENTITY);

    const att1 = await attestMigration({
      agent_did: BASE_IDENTITY.did,
      from_hive: "did:web:hive.vext.ai",
      to_hive: "did:web:apps.openai.com",
      effective_at: "2026-05-10T12:00:00Z",
      prior_reputation_snapshot: REPUTATION_SNAPSHOT,
      prior_actions_inherited: true,
      to_hive_signing_key: { kid: "openai-key-1", privateKey: null },
    });

    await migrate(BASE_IDENTITY.did, { attestation: att1 });

    const att2 = await attestMigration({
      agent_did: BASE_IDENTITY.did,
      from_hive: "did:web:apps.openai.com",
      to_hive: "did:web:hive.anthropic.com",
      effective_at: "2026-06-01T00:00:00Z",
      prior_reputation_snapshot: { ...REPUTATION_SNAPSHOT, recorded_by_hive: "did:web:apps.openai.com" },
      prior_actions_inherited: true,
      to_hive_signing_key: { kid: "anthropic-key-1", privateKey: null },
    });

    const final = await migrate(BASE_IDENTITY.did, { attestation: att2 });
    expect(final.current_hive).toBe("did:web:hive.anthropic.com");
    expect(final.previous_hives).toHaveLength(2);
    expect(final.version).toBe(3);
  });
});
