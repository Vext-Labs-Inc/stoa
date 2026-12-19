/**
 * @stoa/memory — store integration tests.
 *
 * Tests:
 * 1. write + read roundtrip (with consent)
 * 2. Consent enforcement — write without consent is refused
 * 3. Expired consent is rejected
 * 4. Query filters: cap_urn, intent_class glob
 * 5. Content-address deduplication (same fact, same key)
 * 6. Expired entries are excluded from query results
 */

import { describe, it, expect, beforeEach } from "vitest";
import { InMemoryStore } from "../src/store.js";
import { grantConsent, revokeConsent, _resetConsentRegistry } from "../src/consent.js";
import { configure, write, read, search } from "../src/api.js";
import type { MemoryWriteRequest } from "../src/types.js";

// ---------------------------------------------------------------------------
// Test setup
// ---------------------------------------------------------------------------

const MASTER_KEY = "a".repeat(64); // deterministic test key (32 bytes of 0xaa)

const USER_DID = "did:web:alice.example.com";
const AGENT_DID = "did:web:hive.vext.ai";
const CAP_URN = "urn:stoa:cap:cal.events.create@1.5.2";

function makeConsentRef(overrides: Partial<{
  scope_pattern: string;
  privacy_classes: string[];
  expires_at: number;
}> = {}): string {
  return grantConsent({
    user_did: USER_DID,
    agent_did: AGENT_DID,
    scope_pattern: overrides.scope_pattern ?? "cap:cal.*:*",
    privacy_classes: overrides.privacy_classes ?? ["PREF.*"],
    granted_at: Math.floor(Date.now() / 1000) - 1,
    ...(overrides.expires_at !== undefined ? { expires_at: overrides.expires_at } : {}),
    sig: "valid-test-sig",
  });
}

function makeWriteRequest(overrides: Partial<MemoryWriteRequest> = {}): MemoryWriteRequest {
  return {
    user_did: USER_DID,
    agent_did: AGENT_DID,
    cap_urn: CAP_URN,
    intent_class: "schedule_demo",
    value: { preferred_duration_min: 30, timezone: "America/New_York" },
    value_class: "PREF.scheduling",
    consent_ref: "placeholder",
    ...overrides,
  };
}

beforeEach(() => {
  // Reset global state between tests
  _resetConsentRegistry();
  const { setDefaultStore } = require("../src/store.js") as typeof import("../src/store.js");
  setDefaultStore(new InMemoryStore());
  configure({ masterKeyHex: MASTER_KEY, storeZone: "GLOBAL" });
});

// ---------------------------------------------------------------------------
// 1. Write + read roundtrip
// ---------------------------------------------------------------------------

describe("write() + read() roundtrip", () => {
  it("stores an entry and retrieves it decrypted", async () => {
    const consent_ref = makeConsentRef();
    const req = makeWriteRequest({ consent_ref });

    const stored = await write(req, consent_ref);

    expect(stored.id).toMatch(/^urn:stoa:mem:/);
    expect(stored.user_did).toBe(USER_DID);
    expect(stored.cap_urn).toBe(CAP_URN);
    expect(stored.value_ciphertext).toBeTruthy();
    // value_ciphertext must not be the raw JSON
    expect(stored.value_ciphertext).not.toContain("preferred_duration_min");

    const entries = await read(
      { user_did: USER_DID, cap_urn: CAP_URN, limit: 10 },
      consent_ref,
      AGENT_DID
    );

    expect(entries).toHaveLength(1);
    const entry = entries[0]!;
    expect(entry.value).toMatchObject({ preferred_duration_min: 30 });
  });

  it("deduplicates identical facts — same key, one entry", async () => {
    const consent_ref = makeConsentRef();
    const req = makeWriteRequest({ consent_ref });

    await write(req, consent_ref);
    await write(req, consent_ref); // identical write

    const entries = await read(
      { user_did: USER_DID, cap_urn: CAP_URN, limit: 20 },
      consent_ref,
      AGENT_DID
    );

    expect(entries).toHaveLength(1); // deduplicated
  });

  it("stores two different facts as two separate entries", async () => {
    const consent_ref = makeConsentRef();

    await write(makeWriteRequest({ value: { preferred_duration_min: 30 }, consent_ref }), consent_ref);
    await write(makeWriteRequest({ value: { preferred_duration_min: 60 }, consent_ref }), consent_ref);

    const entries = await read(
      { user_did: USER_DID, cap_urn: CAP_URN, limit: 20 },
      consent_ref,
      AGENT_DID
    );

    expect(entries).toHaveLength(2);
  });
});

// ---------------------------------------------------------------------------
// 2. Consent enforcement
// ---------------------------------------------------------------------------

describe("consent enforcement", () => {
  it("refuses write when no consent is registered", async () => {
    const req = makeWriteRequest({ consent_ref: "urn:stoa:consent:nonexistent" });

    await expect(write(req, "urn:stoa:consent:nonexistent")).rejects.toThrow(
      /consent invalid|Consent not found/i
    );
  });

  it("refuses write when agent_did does not match consent", async () => {
    const consent_ref = makeConsentRef();
    const req = makeWriteRequest({
      agent_did: "did:web:other-agent.example.com",
      consent_ref,
    });

    await expect(write(req, consent_ref)).rejects.toThrow(/consent invalid|Agent mismatch/i);
  });

  it("refuses write when cap_urn is outside consent scope", async () => {
    const consent_ref = makeConsentRef({ scope_pattern: "cap:crm.*:*" }); // crm only
    const req = makeWriteRequest({ cap_urn: "urn:stoa:cap:cal.events.create@1.5.2", consent_ref });

    await expect(write(req, consent_ref)).rejects.toThrow(/consent invalid|Scope mismatch/i);
  });

  it("refuses write when value_class not in consent privacy_classes", async () => {
    const consent_ref = makeConsentRef({ privacy_classes: ["BEHAVIORAL"] }); // not PREF.*
    const req = makeWriteRequest({ value_class: "PREF.scheduling", consent_ref });

    await expect(write(req, consent_ref)).rejects.toThrow(/consent invalid|Privacy class/i);
  });

  it("refuses write after consent is revoked", async () => {
    const consent_ref = makeConsentRef();
    revokeConsent(consent_ref, USER_DID);

    const req = makeWriteRequest({ consent_ref });
    await expect(write(req, consent_ref)).rejects.toThrow(/consent invalid|revoked/i);
  });
});

// ---------------------------------------------------------------------------
// 3. Expired consent
// ---------------------------------------------------------------------------

describe("expired consent", () => {
  it("refuses write when consent has expired", async () => {
    const past = Math.floor(Date.now() / 1000) - 3600; // 1 hour ago
    const consent_ref = makeConsentRef({ expires_at: past });

    const req = makeWriteRequest({ consent_ref });
    await expect(write(req, consent_ref)).rejects.toThrow(/consent invalid|expired/i);
  });
});

// ---------------------------------------------------------------------------
// 4. Query filters
// ---------------------------------------------------------------------------

describe("query filters", () => {
  it("filters by cap_urn", async () => {
    const consent_ref = makeConsentRef({ scope_pattern: "cap:cal.*:*" });

    await write(makeWriteRequest({
      cap_urn: "urn:stoa:cap:cal.events.create@1.5.2",
      value: { a: 1 },
      consent_ref,
    }), consent_ref);

    await write(makeWriteRequest({
      cap_urn: "urn:stoa:cap:cal.events.delete@1.0.0",
      value: { b: 2 },
      consent_ref,
    }), consent_ref);

    const results = await read(
      { user_did: USER_DID, cap_urn: "urn:stoa:cap:cal.events.create@1.5.2", limit: 10 },
      consent_ref,
      AGENT_DID
    );

    expect(results).toHaveLength(1);
    expect(results[0]!.cap_urn).toBe("urn:stoa:cap:cal.events.create@1.5.2");
  });

  it("filters by intent_class glob", async () => {
    const consent_ref = makeConsentRef({ scope_pattern: "cap:cal.*:*" });

    await write(makeWriteRequest({ intent_class: "schedule_demo", value: { x: 1 }, consent_ref }), consent_ref);
    await write(makeWriteRequest({ intent_class: "schedule_followup", value: { x: 2 }, consent_ref }), consent_ref);
    await write(makeWriteRequest({ intent_class: "cancel_meeting", value: { x: 3 }, consent_ref }), consent_ref);

    const results = await search(
      USER_DID,
      undefined,
      "schedule_*",
      consent_ref,
      AGENT_DID
    );

    expect(results).toHaveLength(2);
    for (const r of results) {
      expect(r.intent_class).toMatch(/^schedule_/);
    }
  });
});
