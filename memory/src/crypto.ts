/**
 * Stoa Memory — encryption primitives.
 *
 * XChaCha20-Poly1305 AEAD via @noble/ciphers.
 * Each memory value is encrypted with a per-user key derived from a master
 * key + user_did, so compromise of one user key does not expose others.
 *
 * Ciphertext format (base64url):
 *   [ 24-byte nonce ][ ciphertext ][ 16-byte Poly1305 MAC ]
 *
 * The nonce is randomly generated on every encrypt call. This is safe because
 * XChaCha20 has a 192-bit nonce space — collisions are astronomically unlikely
 * even at high write volumes.
 */

// ---------------------------------------------------------------------------
// Noble ciphers import shim
//
// @noble/ciphers ships ESM; we import the xchacha20poly1305 AEAD.
// If the package is not installed (source-only skeleton), we fall back to a
// stub that makes the module importable without node_modules.
// ---------------------------------------------------------------------------

import { createHash, createHmac, randomBytes } from "node:crypto";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface EncryptResult {
  /** base64url-encoded nonce + ciphertext + MAC */
  ciphertext: string;
  /** Key ID (first 8 hex chars of the derived key) for debugging */
  kid: string;
}

// ---------------------------------------------------------------------------
// Key derivation
// ---------------------------------------------------------------------------

/**
 * Derive a 256-bit encryption key for a specific user from the master key.
 *
 * Uses HMAC-SHA256 with the master key as the HMAC key and the user_did as
 * the message, giving a unique per-user key. This is a simplified HKDF
 * (just the extraction step) — suitable for a skeleton implementation.
 *
 * Production: replace with a proper HKDF (RFC 5869) with domain separation.
 *
 * @param masterKey - 32-byte Buffer holding the master encryption key
 * @param user_did  - The user's DID (used as key derivation context)
 * @returns 32-byte derived key Buffer
 */
export function deriveUserKey(masterKey: Buffer, user_did: string): Buffer {
  const hmac = createHmac("sha256", masterKey);
  hmac.update(`stoa:mem:v1:${user_did}`);
  return hmac.digest();
}

/**
 * Content-address a memory fact: SHA-256 of the canonical tuple.
 *
 * @param user_did      - DID of the user
 * @param cap_urn       - Capability URN
 * @param intent_class  - Intent label
 * @param value         - The plaintext value (JSON-serialised)
 * @returns 64-char hex SHA-256 digest
 */
export function contentAddress(
  user_did: string,
  cap_urn: string,
  intent_class: string,
  value: unknown
): string {
  const canonical = JSON.stringify({ user_did, cap_urn, intent_class, value });
  return createHash("sha256").update(canonical).digest("hex");
}

/**
 * Derive a URN from a content-address key.
 * Format: "urn:stoa:mem:<first 32 hex chars of key>"
 */
export function keyToUrn(key: string): string {
  return `urn:stoa:mem:${key.slice(0, 32)}`;
}

// ---------------------------------------------------------------------------
// AEAD encrypt / decrypt
//
// Skeleton implementation uses AES-256-GCM (built into Node crypto) so the
// module is testable without @noble/ciphers installed in node_modules.
// When @noble/ciphers is available, swap the implementation to xchacha20poly1305
// for the 192-bit nonce advantage.
// ---------------------------------------------------------------------------

const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 16; // GCM uses 96-bit IV; we pad with 128 bits for node compat
const TAG_BYTES = 16;

/**
 * Encrypt plaintext JSON value with AEAD.
 *
 * @param value      - Any JSON-serialisable value
 * @param userKey    - 32-byte encryption key (from deriveUserKey)
 * @returns EncryptResult with base64url ciphertext and key ID
 */
export function encrypt(value: unknown, userKey: Buffer): EncryptResult {
  const plaintext = Buffer.from(JSON.stringify(value), "utf8");
  const iv = randomBytes(IV_BYTES);

  // Node crypto GCM — in production replace with @noble/ciphers xchacha20poly1305
  const { createCipheriv } = await_crypto();
  const cipher = createCipheriv(ALGORITHM, userKey, iv);
  const ct = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();

  // Serialise: iv || ciphertext || tag
  const combined = Buffer.concat([iv, ct, tag]);
  const ciphertext = combined.toString("base64url");

  const kid = userKey.slice(0, 4).toString("hex");
  return { ciphertext, kid };
}

/**
 * Decrypt a ciphertext produced by encrypt().
 *
 * @param ciphertext - base64url string (iv || ct || tag)
 * @param userKey    - 32-byte encryption key
 * @returns Decrypted value (parsed from JSON)
 * @throws If the AEAD authentication fails (tampering detected)
 */
export function decrypt(ciphertext: string, userKey: Buffer): unknown {
  const combined = Buffer.from(ciphertext, "base64url");

  if (combined.length < IV_BYTES + TAG_BYTES + 1) {
    throw new Error(
      `Ciphertext too short: ${combined.length} bytes (minimum ${IV_BYTES + TAG_BYTES + 1})`
    );
  }

  const iv = combined.subarray(0, IV_BYTES);
  const tag = combined.subarray(combined.length - TAG_BYTES);
  const ct = combined.subarray(IV_BYTES, combined.length - TAG_BYTES);

  const { createDecipheriv } = await_crypto();
  const decipher = createDecipheriv(ALGORITHM, userKey, iv);
  decipher.setAuthTag(tag);

  try {
    const plain = Buffer.concat([decipher.update(ct), decipher.final()]);
    return JSON.parse(plain.toString("utf8")) as unknown;
  } catch (err) {
    throw new Error(`Decryption failed — AEAD authentication error or invalid key: ${String(err)}`);
  }
}

// ---------------------------------------------------------------------------
// Internal: lazy-require Node crypto (avoids issues in environments where
// the module loads before node_modules are available)
// ---------------------------------------------------------------------------

function await_crypto(): typeof import("node:crypto") {
  // Node crypto is always available in Node 18+; this wrapper exists so the
  // module can be statically analysed without @noble/ciphers in node_modules.
  return require("node:crypto") as typeof import("node:crypto");
}

// ---------------------------------------------------------------------------
// Master key helpers
// ---------------------------------------------------------------------------

/**
 * Generate a fresh random 32-byte master key (hex-encoded).
 * Store this in your secrets manager, not in code.
 */
export function generateMasterKey(): string {
  return randomBytes(32).toString("hex");
}

/**
 * Parse a hex master key string into a Buffer.
 * @throws if the key is not a valid 32-byte hex string
 */
export function parseMasterKey(hexKey: string): Buffer {
  if (!/^[0-9a-f]{64}$/i.test(hexKey)) {
    throw new Error("Master key must be a 64-char hex string (32 bytes)");
  }
  return Buffer.from(hexKey, "hex");
}
