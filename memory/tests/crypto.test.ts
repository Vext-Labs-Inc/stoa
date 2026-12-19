/**
 * @stoa/memory — crypto unit tests.
 *
 * Tests:
 * 1. encrypt/decrypt roundtrip
 * 2. Wrong key fails (AEAD authentication error)
 * 3. Tampered ciphertext fails (AEAD detects bit-flip)
 * 4. contentAddress is deterministic
 * 5. contentAddress differs for different inputs
 * 6. deriveUserKey produces different keys for different users
 */

import { describe, it, expect } from "vitest";
import {
  encrypt,
  decrypt,
  deriveUserKey,
  contentAddress,
  keyToUrn,
  parseMasterKey,
  generateMasterKey,
} from "../src/crypto.js";

const MASTER_KEY_HEX = "b".repeat(64); // 32 bytes of 0xbb
const MASTER_KEY = parseMasterKey(MASTER_KEY_HEX);
const USER_A = "did:web:alice.example.com";
const USER_B = "did:web:bob.example.com";

// ---------------------------------------------------------------------------
// 1. encrypt/decrypt roundtrip
// ---------------------------------------------------------------------------

describe("encrypt() + decrypt() roundtrip", () => {
  it("round-trips a string value", () => {
    const userKey = deriveUserKey(MASTER_KEY, USER_A);
    const value = "hello, memory";
    const { ciphertext } = encrypt(value, userKey);
    expect(ciphertext).not.toBe(value);
    const decrypted = decrypt(ciphertext, userKey);
    expect(decrypted).toBe(value);
  });

  it("round-trips a complex object", () => {
    const userKey = deriveUserKey(MASTER_KEY, USER_A);
    const value = { preferred_duration_min: 30, timezone: "America/New_York", tags: ["work"] };
    const { ciphertext } = encrypt(value, userKey);
    const decrypted = decrypt(ciphertext, userKey);
    expect(decrypted).toEqual(value);
  });

  it("round-trips null", () => {
    const userKey = deriveUserKey(MASTER_KEY, USER_A);
    const { ciphertext } = encrypt(null, userKey);
    expect(decrypt(ciphertext, userKey)).toBeNull();
  });

  it("produces different ciphertext for the same plaintext (random nonce)", () => {
    const userKey = deriveUserKey(MASTER_KEY, USER_A);
    const { ciphertext: ct1 } = encrypt("same plaintext", userKey);
    const { ciphertext: ct2 } = encrypt("same plaintext", userKey);
    // Nonces differ → ciphertexts differ even for the same plaintext
    expect(ct1).not.toBe(ct2);
    // But both decrypt to the same value
    expect(decrypt(ct1, userKey)).toBe("same plaintext");
    expect(decrypt(ct2, userKey)).toBe("same plaintext");
  });
});

// ---------------------------------------------------------------------------
// 2. Wrong key fails
// ---------------------------------------------------------------------------

describe("wrong key", () => {
  it("throws when decrypting with a different user's key", () => {
    const keyA = deriveUserKey(MASTER_KEY, USER_A);
    const keyB = deriveUserKey(MASTER_KEY, USER_B);

    const { ciphertext } = encrypt({ secret: 42 }, keyA);

    expect(() => decrypt(ciphertext, keyB)).toThrow(/Decryption failed|authentication/i);
  });

  it("throws when decrypting with a completely different key", () => {
    const keyA = deriveUserKey(MASTER_KEY, USER_A);
    const wrongKey = Buffer.alloc(32, 0x00); // all zeros

    const { ciphertext } = encrypt("sensitive", keyA);

    expect(() => decrypt(ciphertext, wrongKey)).toThrow();
  });
});

// ---------------------------------------------------------------------------
// 3. Tampered ciphertext
// ---------------------------------------------------------------------------

describe("tampered ciphertext", () => {
  it("throws when a byte in the ciphertext is flipped", () => {
    const userKey = deriveUserKey(MASTER_KEY, USER_A);
    const { ciphertext } = encrypt({ data: "trusted" }, userKey);

    // Decode, flip a byte in the middle, re-encode
    const buf = Buffer.from(ciphertext, "base64url");
    const midpoint = Math.floor(buf.length / 2);
    buf[midpoint] = (buf[midpoint]! ^ 0xff) & 0xff;
    const tampered = buf.toString("base64url");

    expect(() => decrypt(tampered, userKey)).toThrow();
  });

  it("throws when the MAC (last bytes) is zeroed", () => {
    const userKey = deriveUserKey(MASTER_KEY, USER_A);
    const { ciphertext } = encrypt({ data: "trusted" }, userKey);

    const buf = Buffer.from(ciphertext, "base64url");
    // Zero the last 16 bytes (tag)
    buf.fill(0, buf.length - 16);
    const tampered = buf.toString("base64url");

    expect(() => decrypt(tampered, userKey)).toThrow();
  });

  it("throws on a truncated ciphertext", () => {
    const userKey = deriveUserKey(MASTER_KEY, USER_A);
    const { ciphertext } = encrypt({ d: 1 }, userKey);

    // Truncate to 5 bytes (below minimum)
    const buf = Buffer.from(ciphertext, "base64url").subarray(0, 5);
    const truncated = buf.toString("base64url");

    expect(() => decrypt(truncated, userKey)).toThrow(/too short/i);
  });
});

// ---------------------------------------------------------------------------
// 4 & 5. contentAddress
// ---------------------------------------------------------------------------

describe("contentAddress()", () => {
  it("is deterministic for the same inputs", () => {
    const a = contentAddress(USER_A, "urn:stoa:cap:cal.events.create@1.0", "schedule", { x: 1 });
    const b = contentAddress(USER_A, "urn:stoa:cap:cal.events.create@1.0", "schedule", { x: 1 });
    expect(a).toBe(b);
  });

  it("is a 64-char hex SHA-256", () => {
    const key = contentAddress(USER_A, "urn:stoa:cap:cal.events.create@1.0", "schedule", { x: 1 });
    expect(key).toMatch(/^[0-9a-f]{64}$/);
  });

  it("differs for different user_dids", () => {
    const a = contentAddress(USER_A, "cap", "intent", { v: 1 });
    const b = contentAddress(USER_B, "cap", "intent", { v: 1 });
    expect(a).not.toBe(b);
  });

  it("differs for different values", () => {
    const a = contentAddress(USER_A, "cap", "intent", { v: 1 });
    const b = contentAddress(USER_A, "cap", "intent", { v: 2 });
    expect(a).not.toBe(b);
  });

  it("keyToUrn produces a valid stoa mem URN", () => {
    const key = contentAddress(USER_A, "cap", "intent", {});
    const urn = keyToUrn(key);
    expect(urn).toMatch(/^urn:stoa:mem:[0-9a-f]{32}$/);
  });
});

// ---------------------------------------------------------------------------
// 6. Key derivation
// ---------------------------------------------------------------------------

describe("deriveUserKey()", () => {
  it("produces a 32-byte Buffer", () => {
    const key = deriveUserKey(MASTER_KEY, USER_A);
    expect(key).toBeInstanceOf(Buffer);
    expect(key.length).toBe(32);
  });

  it("is deterministic for the same master + user_did", () => {
    const k1 = deriveUserKey(MASTER_KEY, USER_A);
    const k2 = deriveUserKey(MASTER_KEY, USER_A);
    expect(k1.equals(k2)).toBe(true);
  });

  it("is different for different users", () => {
    const kA = deriveUserKey(MASTER_KEY, USER_A);
    const kB = deriveUserKey(MASTER_KEY, USER_B);
    expect(kA.equals(kB)).toBe(false);
  });

  it("is different for different master keys", () => {
    const mk2 = parseMasterKey("c".repeat(64));
    const k1 = deriveUserKey(MASTER_KEY, USER_A);
    const k2 = deriveUserKey(mk2, USER_A);
    expect(k1.equals(k2)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Misc
// ---------------------------------------------------------------------------

describe("generateMasterKey()", () => {
  it("produces a 64-char hex string", () => {
    const key = generateMasterKey();
    expect(key).toMatch(/^[0-9a-f]{64}$/);
  });

  it("produces unique keys on every call", () => {
    const k1 = generateMasterKey();
    const k2 = generateMasterKey();
    expect(k1).not.toBe(k2);
  });
});

describe("parseMasterKey()", () => {
  it("accepts a valid 64-char hex key", () => {
    const buf = parseMasterKey("d".repeat(64));
    expect(buf.length).toBe(32);
  });

  it("throws on a short key", () => {
    expect(() => parseMasterKey("dead")).toThrow();
  });

  it("throws on a non-hex string", () => {
    expect(() => parseMasterKey("z".repeat(64))).toThrow();
  });
});
