/**
 * @stoa/memory — forget() tests.
 *
 * Tests:
 * 1. forget() creates tombstones and purges entries
 * 2. Subsequent reads after forget return empty
 * 3. Tombstones are visible with include_tombstones flag
 * 4. forget() with wrong user_did is refused
 * 5. forget() with invalid user_sig is refused
 * 6. Tombstone persists after purge (via include_tombstones)
 */

import { describe, it, expect, beforeEach } from "vitest";
import { InMemoryStore, setDefaultStore } from "../src/store.js";
import { grantConsent, _resetConsentRegistry } from "../src/consent.js";
import { configure, write, read, forget } from "../src/api.js";
import type { MemoryWriteRequest } from "../src/types.js";

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

const MASTER_KEY = "e".repeat(64);
const USER_DID = "did:web:alice.example.com";
const AGENT_DID = "did:web:hive.vext.ai";
const CAP_URN = "urn:stoa:cap:cal.events.create@1.5.2";

let store: InMemoryStore;
let consent_ref: string;

function makeWriteRequest(overrides: Partial<MemoryWriteRequest> = {}): MemoryWriteRequest {
  return {
    user_did: USER_DID,
    agent_did: AGENT_DID,
    cap_urn: CAP_URN,
    intent_class: "schedule_demo",
    value: { preferred_duration_min: 30 },
    value_class: "PREF.scheduling",
    consent_ref,
    ...overrides,
  };
}

beforeEach(() => {
  store = new InMemoryStore();
  setDefaultStore(store);
  _resetConsentRegistry();
  configure({ masterKeyHex: MASTER_KEY, storeZone: "GLOBAL" });

  consent_ref = grantConsent({
    user_did: USER_DID,
    agent_did: AGENT_DID,
    scope_pattern: "cap:cal.*:*",
    privacy_classes: ["PREF.*"],
    granted_at: Math.floor(Date.now() / 1000) - 1,
    sig: "valid-sig",
  });
});

// ---------------------------------------------------------------------------
// 1. forget() tombstones and purges
// ---------------------------------------------------------------------------

describe("forget() tombstone propagation", () => {
  it("purges entries and returns counts", async () => {
    await write(makeWriteRequest({ value: { v: 1 } }), consent_ref);
    await write(makeWriteRequest({ value: { v: 2 } }), consent_ref);

    const result = await forget({
      user_did: USER_DID,
      query: { user_did: USER_DID, cap_urn: CAP_URN, limit: 100 },
      user_sig: "valid-user-sig-xxxxx",
      requested_at: Math.floor(Date.now() / 1000),
    });

    expect(result.tombstoned).toBe(2);
    expect(result.purged).toBe(2);
  });

  // 2. Reads return empty after forget
  it("subsequent reads return empty after forget", async () => {
    await write(makeWriteRequest({ value: { v: 1 } }), consent_ref);

    await forget({
      user_did: USER_DID,
      query: { user_did: USER_DID, cap_urn: CAP_URN, limit: 100 },
      user_sig: "valid-user-sig-yyyyy",
      requested_at: Math.floor(Date.now() / 1000),
    });

    const entries = await read(
      { user_did: USER_DID, cap_urn: CAP_URN, limit: 10 },
      consent_ref,
      AGENT_DID
    );

    expect(entries).toHaveLength(0);
  });

  // 3. Tombstones visible with include_tombstones (via store directly, before purge)
  it("tombstones are written before purge", async () => {
    await write(makeWriteRequest({ value: { v: 1 } }), consent_ref);

    // Tombstone only (don't purge) by calling store directly
    const q = { user_did: USER_DID, cap_urn: CAP_URN, limit: 100 };
    const tombstoned = await store.tombstone(q);
    expect(tombstoned).toBe(1);

    const withTombstones = await store.query({ ...q, include_tombstones: true });
    expect(withTombstones).toHaveLength(1);
    expect(withTombstones[0]!.tombstone).toBe(true);

    const withoutTombstones = await store.query({ ...q, include_tombstones: false });
    expect(withoutTombstones).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// 4 & 5. Error cases
// ---------------------------------------------------------------------------

describe("forget() error cases", () => {
  it("refuses forget when query.user_did does not match user_did", async () => {
    await expect(
      forget({
        user_did: USER_DID,
        query: { user_did: "did:web:other.example.com", cap_urn: CAP_URN, limit: 10 },
        user_sig: "valid-sig-xxxxxx",
        requested_at: Math.floor(Date.now() / 1000),
      })
    ).rejects.toThrow(/user_did/i);
  });

  it("refuses forget when user_sig is too short", async () => {
    await expect(
      forget({
        user_did: USER_DID,
        query: { user_did: USER_DID, cap_urn: CAP_URN, limit: 10 },
        user_sig: "short",
        requested_at: Math.floor(Date.now() / 1000),
      })
    ).rejects.toThrow(/user_sig/i);
  });
});

// ---------------------------------------------------------------------------
// 6. Forget is scoped — other users' data is unaffected
// ---------------------------------------------------------------------------

describe("forget() scope isolation", () => {
  it("does not delete entries belonging to a different user", async () => {
    const OTHER_USER = "did:web:bob.example.com";
    const otherConsent = grantConsent({
      user_did: OTHER_USER,
      agent_did: AGENT_DID,
      scope_pattern: "cap:cal.*:*",
      privacy_classes: ["PREF.*"],
      granted_at: Math.floor(Date.now() / 1000) - 1,
      sig: "valid-sig",
    });

    // Write for Alice
    await write(makeWriteRequest({ value: { alice: true } }), consent_ref);

    // Write for Bob
    await write(
      {
        user_did: OTHER_USER,
        agent_did: AGENT_DID,
        cap_urn: CAP_URN,
        intent_class: "schedule_demo",
        value: { bob: true },
        value_class: "PREF.scheduling",
        consent_ref: otherConsent,
      },
      otherConsent
    );

    // Forget Alice
    await forget({
      user_did: USER_DID,
      query: { user_did: USER_DID, cap_urn: CAP_URN, limit: 100 },
      user_sig: "valid-user-sig-zzzzzz",
      requested_at: Math.floor(Date.now() / 1000),
    });

    // Bob's entry should still exist
    const bobEntries = await read(
      { user_did: OTHER_USER, cap_urn: CAP_URN, limit: 10 },
      otherConsent,
      AGENT_DID
    );
    expect(bobEntries).toHaveLength(1);
    expect(bobEntries[0]!.value).toMatchObject({ bob: true });
  });
});
