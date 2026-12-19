/**
 * Stoa Inspector — browser-side receipt signature verification.
 *
 * Verifies the JWS signature on a Stoa receipt using the Web Crypto API.
 * No server roundtrip required.
 *
 * The Stoa edge signs receipts using ES256 (ECDSA P-256 + SHA-256).
 * The JWS is a compact serialization: base64url(header).base64url(payload).base64url(sig)
 * — OR — the signature may be a detached JWS where the inspector reconstructs
 * the signing input from input_hash + output_hash + ts.
 */

import type { Receipt } from "./types.js";
import { fetchJwks } from "./jwks.js";

export interface VerifyResult {
  valid: boolean;
  kid?: string;
  reason?: string;
}

// ---------------------------------------------------------------------------
// Base64url helpers
// ---------------------------------------------------------------------------

function base64urlDecode(s: string): Uint8Array {
  // Pad to multiple of 4
  const padded = s + "=".repeat((4 - (s.length % 4)) % 4);
  const binary = atob(padded.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

function base64urlEncode(buf: Uint8Array): string {
  let binary = "";
  buf.forEach((b) => (binary += String.fromCharCode(b)));
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");
}

// ---------------------------------------------------------------------------
// JWS compact parsing
// ---------------------------------------------------------------------------

interface ParsedJws {
  header: Record<string, unknown>;
  signingInput: string; // "header64.payload64"
  signature: Uint8Array;
  kid?: string;
}

function parseCompactJws(token: string): ParsedJws {
  const parts = token.split(".");
  if (parts.length !== 3) {
    throw new Error(`Expected 3-part JWS, got ${parts.length} parts`);
  }
  const [h, p, s] = parts as [string, string, string];
  const headerJson = new TextDecoder().decode(base64urlDecode(h));
  const header = JSON.parse(headerJson) as Record<string, unknown>;
  const signature = base64urlDecode(s);
  return {
    header,
    signingInput: `${h}.${p}`,
    signature,
    kid: typeof header["kid"] === "string" ? header["kid"] : undefined,
  };
}

// ---------------------------------------------------------------------------
// Algorithm mapping
// ---------------------------------------------------------------------------

function algorithmParams(alg: string): AlgorithmIdentifier | EcdsaParams {
  switch (alg) {
    case "ES256":
      return { name: "ECDSA", hash: { name: "SHA-256" } };
    case "EdDSA":
      // Web Crypto doesn't natively support EdDSA in all browsers yet.
      // Signal as unsupported — we'll return a warn result.
      throw new Error("EdDSA not yet supported in this browser's Web Crypto API.");
    default:
      throw new Error(`Unknown algorithm: ${alg}`);
  }
}

// ---------------------------------------------------------------------------
// Main: verifyReceipt
// ---------------------------------------------------------------------------

/**
 * Verify the signature on a Stoa receipt.
 *
 * 1. Parses the JWS compact token from receipt.sig.
 * 2. Fetches the JWKS from the vendor endpoint.
 * 3. Tries all matching keys (by kid if present, else all keys).
 * 4. Returns { valid: true } if any key verifies.
 */
export async function verifyReceipt(
  receipt: Receipt,
  endpointUrl: string
): Promise<VerifyResult> {
  // Parse the JWS
  let parsed: ParsedJws;
  try {
    parsed = parseCompactJws(receipt.sig);
  } catch (err) {
    return { valid: false, reason: `JWS parse error: ${String(err)}` };
  }

  // Fetch JWKS
  let keyMap: Map<string, CryptoKey>;
  try {
    keyMap = await fetchJwks(endpointUrl);
  } catch (err) {
    return { valid: false, reason: `JWKS fetch failed: ${String(err)}` };
  }

  if (keyMap.size === 0) {
    return { valid: false, reason: "JWKS is empty — no keys to verify against." };
  }

  // Determine which keys to try
  const keysToTry: Array<[string, CryptoKey]> =
    parsed.kid && keyMap.has(parsed.kid)
      ? [[parsed.kid, keyMap.get(parsed.kid)!]]
      : [...keyMap.entries()];

  // Prepare signing input bytes
  const signingInputBytes = new TextEncoder().encode(parsed.signingInput);

  // Get algorithm
  let algParams: AlgorithmIdentifier | EcdsaParams;
  try {
    algParams = algorithmParams(receipt.alg);
  } catch (err) {
    return { valid: false, reason: String(err) };
  }

  // Try each candidate key
  for (const [kid, key] of keysToTry) {
    try {
      const valid = await crypto.subtle.verify(
        algParams,
        key,
        parsed.signature,
        signingInputBytes
      );
      if (valid) {
        return { valid: true, kid };
      }
    } catch {
      // Key may be wrong type — continue
    }
  }

  return {
    valid: false,
    reason: `Signature did not verify against any of ${keysToTry.length} key(s) in the JWKS.`,
  };
}

/**
 * Build a synthetic signing input for a detached receipt (where only sig
 * components are available but the full JWS token is not provided).
 * This is used when the vendor returns raw ES256 fields rather than a
 * compact JWS token.
 */
export function buildDetachedSigningInput(receipt: Receipt): string {
  const header = base64urlEncode(
    new TextEncoder().encode(JSON.stringify({ alg: receipt.alg, typ: "JWT" }))
  );
  const payload = base64urlEncode(
    new TextEncoder().encode(
      JSON.stringify({
        input_hash: receipt.input_hash,
        output_hash: receipt.output_hash,
        ts: receipt.ts,
        vendor_did: receipt.vendor_did,
      })
    )
  );
  return `${header}.${payload}`;
}
