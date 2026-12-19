/**
 * Stoa Inspector — JWKS fetcher + cache.
 *
 * Fetches /.well-known/stoa-edge/keys.json from the vendor host.
 * Returns a Map from kid (key ID) to CryptoKey (imported for ECDSA P-256 verify).
 * Cache is in-memory per session; keyed by host root.
 */

import { hostRoot } from "./discovery.js";

// In-memory cache: hostRoot -> Map<kid, CryptoKey>
const cache = new Map<string, Map<string, CryptoKey>>();

export interface JwkPublicKey {
  kty: string;
  kid?: string;
  use?: string;
  alg?: string;
  crv?: string;
  x?: string;
  y?: string;
  n?: string;
  e?: string;
}

/**
 * Fetch the JWKS at /.well-known/stoa-edge/keys.json for the given endpoint,
 * import each key as a CryptoKey, and cache by host root.
 *
 * Returns a Map<kid, CryptoKey>. If a key has no kid, uses the key's
 * index in the array as the fallback key ID.
 */
export async function fetchJwks(
  endpointUrl: string,
  signal?: AbortSignal
): Promise<Map<string, CryptoKey>> {
  const root = hostRoot(endpointUrl);
  const cached = cache.get(root);
  if (cached) return cached;

  const url = `${root}/.well-known/stoa-edge/keys.json`;
  const res = await fetch(url, { signal });
  if (!res.ok) {
    throw new Error(`GET ${url} returned HTTP ${res.status}`);
  }

  const raw = (await res.json()) as { keys: JwkPublicKey[] };
  const keys = raw.keys ?? [];

  const keyMap = new Map<string, CryptoKey>();

  await Promise.all(
    keys.map(async (jwk, idx) => {
      try {
        const cryptoKey = await importJwk(jwk);
        const kid = jwk.kid ?? String(idx);
        keyMap.set(kid, cryptoKey);
      } catch (err) {
        console.warn(`[inspector] Failed to import JWK[${idx}]:`, err);
      }
    })
  );

  cache.set(root, keyMap);
  return keyMap;
}

/**
 * Import a JWK public key for use with Web Crypto's verify.
 * Supports EC P-256 (ES256) only for now — that's what the edge uses.
 */
async function importJwk(jwk: JwkPublicKey): Promise<CryptoKey> {
  const algorithm = algorithmFor(jwk);
  return crypto.subtle.importKey(
    "jwk",
    jwk as JsonWebKey,
    algorithm,
    false,
    ["verify"]
  );
}

function algorithmFor(jwk: JwkPublicKey): EcKeyImportParams | RsaHashedImportParams {
  if (jwk.kty === "EC") {
    const crv = jwk.crv ?? "P-256";
    return { name: "ECDSA", namedCurve: crv };
  }
  if (jwk.kty === "RSA") {
    return { name: "RSASSA-PKCS1-v1_5", hash: { name: "SHA-256" } };
  }
  throw new Error(`Unsupported key type: ${jwk.kty}`);
}

/** Clear the JWKS cache (useful when reconnecting to a new endpoint). */
export function clearJwksCache(): void {
  cache.clear();
}
