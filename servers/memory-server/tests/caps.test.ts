/**
 * tests/caps.test.ts — Unit tests for @stoa/server-memory capability handlers.
 */

import { describe, it, expect, beforeAll, beforeEach } from "vitest";
import {
  memoryGrantConsent,
  memoryRevokeConsent,
  memoryRead,
  memoryWrite,
  memorySearch,
  memoryForget,
} from "../src/caps";

beforeAll(() => {
  if (typeof globalThis.crypto === "undefined") {
    const { webcrypto } = require("crypto");
    (globalThis as Record<string, unknown>).crypto = webcrypto;
  }
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const USER_DID = "did:web:alice.example.com";
const AGENT_DID = "did:web:hive.vext.ai";
const CAP_URN = "urn:stoa:cap:cal.events.create@1.0.0";
const INTENT = "schedule_demo";
const VALUE_CLASS = "PREF.scheduling";

async function setupConsent(): Promise<string> {
  const result = await memoryGrantConsent({
    user_did: USER_DID,
    agent_did: AGENT_DID,
    scope_pattern: "*",
    privacy_classes: ["*"],
    granted_at: Math.floor(Date.now() / 1000),
    sig: "placeholder-sig-abc123",
  });
  if (!result.ok) throw new Error("Failed to grant consent: " + JSON.stringify(result));
  return result.output["consent_ref"] as string;
}

// ---------------------------------------------------------------------------
// memory.grant_consent
// ---------------------------------------------------------------------------

describe("memoryGrantConsent", () => {
  it("grants consent and returns a consent_ref URN", async () => {
    const result = await memoryGrantConsent({
      user_did: USER_DID,
      agent_did: AGENT_DID,
      scope_pattern: "cap:cal.*:*",
      privacy_classes: ["PREF.*"],
      granted_at: Math.floor(Date.now() / 1000),
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(typeof result.output["consent_ref"]).toBe("string");
    expect((result.output["consent_ref"] as string).startsWith("urn:stoa:consent:")).toBe(true);
  });

  it("returns validation_failed for invalid user_did", async () => {
    const result = await memoryGrantConsent({
      user_did: "not-a-did",
      agent_did: AGENT_DID,
      scope_pattern: "*",
      privacy_classes: ["*"],
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("validation_failed");
  });

  it("returns side_effects with consent.grant kind", async () => {
    const result = await memoryGrantConsent({
      user_did: USER_DID,
      agent_did: AGENT_DID,
      scope_pattern: "*",
      privacy_classes: ["*"],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.side_effects).toBeDefined();
    expect(result.side_effects?.[0]?.kind).toBe("external.consent.grant");
  });
});

// ---------------------------------------------------------------------------
// memory.write + memory.read round-trip
// ---------------------------------------------------------------------------

describe("memoryWrite / memoryRead", () => {
  it("writes an entry and reads it back", async () => {
    const consent_ref = await setupConsent();

    const writeResult = await memoryWrite({
      user_did: USER_DID,
      agent_did: AGENT_DID,
      cap_urn: CAP_URN,
      intent_class: INTENT,
      value: { preferred_duration_min: 30 },
      value_class: VALUE_CLASS,
      consent_token: consent_ref,
    });
    expect(writeResult.ok).toBe(true);
    if (!writeResult.ok) return;
    expect(typeof writeResult.output["entry_id"]).toBe("string");

    const readResult = await memoryRead({
      user_did: USER_DID,
      consent_token: consent_ref,
      agent_did: AGENT_DID,
      cap_urn: CAP_URN,
      intent_class: INTENT,
    });
    expect(readResult.ok).toBe(true);
    if (!readResult.ok) return;
    const entries = readResult.output["entries"] as Array<Record<string, unknown>>;
    expect(entries.length).toBeGreaterThan(0);
    const entry = entries[0]!;
    expect((entry["value"] as Record<string, unknown>)["preferred_duration_min"]).toBe(30);
  });

  it("write returns consent_required when consent_ref is unknown", async () => {
    const result = await memoryWrite({
      user_did: USER_DID,
      agent_did: AGENT_DID,
      cap_urn: CAP_URN,
      intent_class: INTENT,
      value: { x: 1 },
      value_class: VALUE_CLASS,
      consent_token: "urn:stoa:consent:doesnotexist",
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("consent_required");
  });

  it("write returns validation_failed when value is missing", async () => {
    const consent_ref = await setupConsent();
    const result = await memoryWrite({
      user_did: USER_DID,
      agent_did: AGENT_DID,
      cap_urn: CAP_URN,
      intent_class: INTENT,
      value_class: VALUE_CLASS,
      consent_token: consent_ref,
      // value is absent
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("validation_failed");
  });
});

// ---------------------------------------------------------------------------
// memory.search
// ---------------------------------------------------------------------------

describe("memorySearch", () => {
  it("searches with glob intent_class", async () => {
    const consent_ref = await setupConsent();
    await memoryWrite({
      user_did: USER_DID,
      agent_did: AGENT_DID,
      cap_urn: CAP_URN,
      intent_class: "schedule_demo_search_test",
      value: { found: true },
      value_class: VALUE_CLASS,
      consent_token: consent_ref,
    });

    const result = await memorySearch({
      user_did: USER_DID,
      consent_token: consent_ref,
      agent_did: AGENT_DID,
      intent_class: "schedule_*",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const entries = result.output["entries"] as unknown[];
    expect(entries.length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// memory.forget
// ---------------------------------------------------------------------------

describe("memoryForget", () => {
  it("returns tombstoned and purged counts", async () => {
    const consent_ref = await setupConsent();
    await memoryWrite({
      user_did: USER_DID,
      agent_did: AGENT_DID,
      cap_urn: CAP_URN,
      intent_class: "forget_test_intent",
      value: { to_be_deleted: true },
      value_class: VALUE_CLASS,
      consent_token: consent_ref,
    });

    const result = await memoryForget({
      user_did: USER_DID,
      user_sig: "valid-sig-placeholder-xyz",
      requested_at: Math.floor(Date.now() / 1000),
      query: { user_did: USER_DID, intent_class: "forget_test_intent" },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(typeof result.output["tombstoned"]).toBe("number");
    expect(typeof result.output["purged"]).toBe("number");
  });

  it("returns validation_failed when query.user_did mismatches", async () => {
    const result = await memoryForget({
      user_did: USER_DID,
      user_sig: "valid-sig-placeholder",
      requested_at: Math.floor(Date.now() / 1000),
      query: { user_did: "did:web:different.example.com" },
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("validation_failed");
  });
});

// ---------------------------------------------------------------------------
// memory.revoke_consent
// ---------------------------------------------------------------------------

describe("memoryRevokeConsent", () => {
  it("revokes a known consent", async () => {
    const consent_ref = await setupConsent();
    const result = await memoryRevokeConsent({
      consent_ref,
      user_did: USER_DID,
      user_sig: "user-sig-placeholder",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.output["revoked"]).toBe(true);
  });

  it("returns validation_failed when consent_ref is missing", async () => {
    const result = await memoryRevokeConsent({ user_did: USER_DID });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("validation_failed");
  });
});
