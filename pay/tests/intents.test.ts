/**
 * @stoa/pay — Payment Intent signing tests
 *
 * Tests: sign + verify roundtrip, expiry detection, tampered intent rejection.
 */

import { describe, it, expect } from "vitest";
import { generateKeyPair, exportJWK } from "jose";
import { signIntent, verifyIntent } from "../src/intents.js";
import type { PaymentIntent } from "../src/types.js";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function makeIntent(overrides: Partial<PaymentIntent> = {}): PaymentIntent {
  const now = Math.floor(Date.now() / 1000);
  return {
    agent_did: "did:web:hive.vext.ai",
    cap_urn: "urn:stoa:cap:hubspot.contacts.create@2.3.1",
    amount_cents: 42,
    currency: "USD",
    settlement_rail: "prepaid",
    idem_key: "test-sign-001",
    ts: now - 5,
    exp: now + 295,
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Sign + verify roundtrip
// ---------------------------------------------------------------------------

describe("signIntent + verifyIntent", () => {
  it("round-trips correctly: sign then verify returns the same intent", async () => {
    const { privateKey, publicKey } = await generateKeyPair("ES256");
    const intent = makeIntent();

    const signed = await signIntent(intent, privateKey, {
      kid: "did:web:hive.vext.ai#key-1",
    });

    expect(signed.sig).toBeDefined();
    expect(typeof signed.sig).toBe("string");

    const publicJwk = await exportJWK(publicKey);
    const result = await verifyIntent(signed, { verifierJwk: publicJwk });

    expect(result.intent.agent_did).toBe(intent.agent_did);
    expect(result.intent.amount_cents).toBe(intent.amount_cents);
    expect(result.intent.cap_urn).toBe(intent.cap_urn);
    expect(result.intent.idem_key).toBe(intent.idem_key);
    expect(result.kid).toBe("did:web:hive.vext.ai#key-1");
  });

  it("produces a compact JWS (3 dot-separated parts)", async () => {
    const { privateKey } = await generateKeyPair("ES256");
    const signed = await signIntent(makeIntent(), privateKey);
    const parts = signed.sig!.split(".");
    expect(parts).toHaveLength(3);
  });
});

// ---------------------------------------------------------------------------
// Tamper detection
// ---------------------------------------------------------------------------

describe("verifyIntent tamper detection", () => {
  it("rejects an intent whose amount_cents was modified after signing", async () => {
    const { privateKey, publicKey } = await generateKeyPair("ES256");
    const intent = makeIntent({ amount_cents: 42 });
    const signed = await signIntent(intent, privateKey);

    // Tamper: bump the amount after signing
    const tampered: PaymentIntent = { ...signed, amount_cents: 9999 };
    const publicJwk = await exportJWK(publicKey);

    await expect(
      verifyIntent(tampered, { verifierJwk: publicJwk })
    ).rejects.toThrow("payload mismatch");
  });

  it("rejects an intent whose cap_urn was changed after signing", async () => {
    const { privateKey, publicKey } = await generateKeyPair("ES256");
    const intent = makeIntent();
    const signed = await signIntent(intent, privateKey);

    const tampered: PaymentIntent = {
      ...signed,
      cap_urn: "urn:stoa:cap:evil.accounts.drain@1.0.0",
    };
    const publicJwk = await exportJWK(publicKey);

    await expect(
      verifyIntent(tampered, { verifierJwk: publicJwk })
    ).rejects.toThrow("payload mismatch");
  });

  it("rejects a JWS signed by a different key", async () => {
    const { privateKey: signerKey } = await generateKeyPair("ES256");
    const { publicKey: wrongPublicKey } = await generateKeyPair("ES256");
    const intent = makeIntent();
    const signed = await signIntent(intent, signerKey);
    const wrongJwk = await exportJWK(wrongPublicKey);

    await expect(
      verifyIntent(signed, { verifierJwk: wrongJwk })
    ).rejects.toThrow("signature verification failed");
  });

  it("rejects an intent with no sig field", async () => {
    const intent = makeIntent(); // unsigned
    const { publicKey } = await generateKeyPair("ES256");
    const jwk = await exportJWK(publicKey);

    await expect(
      verifyIntent(intent, { verifierJwk: jwk })
    ).rejects.toThrow("no signature");
  });
});

// ---------------------------------------------------------------------------
// Expiry
// ---------------------------------------------------------------------------

describe("verifyIntent expiry", () => {
  it("rejects an expired intent", async () => {
    const { privateKey, publicKey } = await generateKeyPair("ES256");
    const now = Math.floor(Date.now() / 1000);

    // exp is 60 seconds in the past, tolerance is 30s → net -30s → expired
    const intent = makeIntent({ ts: now - 120, exp: now - 60 });
    const signed = await signIntent(intent, privateKey);
    const jwk = await exportJWK(publicKey);

    await expect(
      verifyIntent(signed, { verifierJwk: jwk, clockToleranceSec: 30 })
    ).rejects.toThrow("expired");
  });

  it("accepts an intent within the clock tolerance window", async () => {
    const { privateKey, publicKey } = await generateKeyPair("ES256");
    const now = Math.floor(Date.now() / 1000);

    // exp is 10 seconds in the past, tolerance is 30s → within window
    const intent = makeIntent({ ts: now - 20, exp: now - 10 });
    const signed = await signIntent(intent, privateKey);
    const jwk = await exportJWK(publicKey);

    const result = await verifyIntent(signed, {
      verifierJwk: jwk,
      clockToleranceSec: 30,
    });
    expect(result.intent.amount_cents).toBe(42);
  });
});

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

describe("signIntent validation", () => {
  it("throws on an invalid intent (bad cap_urn)", async () => {
    const { privateKey } = await generateKeyPair("ES256");
    const bad = makeIntent({ cap_urn: "not-a-valid-urn" });

    await expect(signIntent(bad, privateKey)).rejects.toThrow("Invalid payment intent");
  });

  it("throws on negative amount_cents", async () => {
    const { privateKey } = await generateKeyPair("ES256");
    const bad = makeIntent({ amount_cents: -1 });

    await expect(signIntent(bad, privateKey)).rejects.toThrow("Invalid payment intent");
  });
});
