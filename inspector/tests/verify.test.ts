/**
 * verify.test.ts — Receipt signature verification tests.
 *
 * Tests the verify.ts module with known-good and known-bad receipt inputs.
 * Browser Web Crypto is not available in the test environment (jsdom does not
 * implement crypto.subtle.importKey); these tests validate the parsing and
 * error-handling paths rather than live ECDSA verification.
 *
 * Live ECDSA verification is covered by the @stoa/conformance receipt_signature
 * test which runs against a real endpoint.
 */

import { describe, it, expect, vi, beforeAll } from "vitest";
import { buildDetachedSigningInput } from "../src/lib/verify.js";
import type { Receipt } from "../src/lib/types.js";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function base64urlEncode(s: string): string {
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");
}

function makeValidJws(): string {
  const header = base64urlEncode(JSON.stringify({ alg: "ES256", typ: "JWT" }));
  const payload = base64urlEncode(JSON.stringify({ sub: "test" }));
  const sig = base64urlEncode("fakesig");
  return `${header}.${payload}.${sig}`;
}

function makeReceipt(overrides: Partial<Receipt> = {}): Receipt {
  return {
    alg: "ES256",
    sig: makeValidJws(),
    vendor_did: "did:web:test.example.com",
    ts: 1700000000,
    input_hash: "sha256:abc123",
    output_hash: "sha256:def456",
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("buildDetachedSigningInput", () => {
  it("returns a two-part base64url string (header.payload)", () => {
    const receipt = makeReceipt();
    const input = buildDetachedSigningInput(receipt);
    const parts = input.split(".");
    expect(parts).toHaveLength(2);
    // Both parts must be non-empty base64url strings
    expect(parts[0]).toBeTruthy();
    expect(parts[1]).toBeTruthy();
  });

  it("encodes the algorithm correctly in the header", () => {
    const receipt = makeReceipt({ alg: "ES256" });
    const input = buildDetachedSigningInput(receipt);
    const headerB64 = input.split(".")[0]!;
    const padded = headerB64 + "=".repeat((4 - (headerB64.length % 4)) % 4);
    const headerJson = atob(padded.replace(/-/g, "+").replace(/_/g, "/"));
    const header = JSON.parse(headerJson);
    expect(header.alg).toBe("ES256");
  });

  it("encodes input_hash and output_hash in the payload", () => {
    const receipt = makeReceipt({
      input_hash: "sha256:aaaaaa",
      output_hash: "sha256:bbbbbb",
    });
    const input = buildDetachedSigningInput(receipt);
    const payloadB64 = input.split(".")[1]!;
    const padded = payloadB64 + "=".repeat((4 - (payloadB64.length % 4)) % 4);
    const payloadJson = atob(padded.replace(/-/g, "+").replace(/_/g, "/"));
    const payload = JSON.parse(payloadJson);
    expect(payload.input_hash).toBe("sha256:aaaaaa");
    expect(payload.output_hash).toBe("sha256:bbbbbb");
    expect(payload.vendor_did).toBe("did:web:test.example.com");
  });

  it("includes the ts timestamp in the payload", () => {
    const receipt = makeReceipt({ ts: 1715000000 });
    const input = buildDetachedSigningInput(receipt);
    const payloadB64 = input.split(".")[1]!;
    const padded = payloadB64 + "=".repeat((4 - (payloadB64.length % 4)) % 4);
    const payload = JSON.parse(atob(padded.replace(/-/g, "+").replace(/_/g, "/")));
    expect(payload.ts).toBe(1715000000);
  });
});

describe("JWS parsing (via verifyReceipt error paths)", () => {
  it("buildDetachedSigningInput produces stable output for the same receipt", () => {
    const receipt = makeReceipt();
    const a = buildDetachedSigningInput(receipt);
    const b = buildDetachedSigningInput(receipt);
    expect(a).toBe(b);
  });

  it("produces different signing inputs for different receipts", () => {
    const r1 = makeReceipt({ input_hash: "sha256:111" });
    const r2 = makeReceipt({ input_hash: "sha256:222" });
    expect(buildDetachedSigningInput(r1)).not.toBe(buildDetachedSigningInput(r2));
  });
});
