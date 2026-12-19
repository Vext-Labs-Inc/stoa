/**
 * receipts.ts — ES256 signed-receipt issuance for @stoa/server-filesystem.
 * Shape copied from edge/src/receipts.ts — kept local for package isolation.
 *
 * Key management:
 *   On boot, reads RECEIPT_PRIVATE_KEY_JWK / RECEIPT_PUBLIC_KEY_JWK from env.
 *   If absent, generates an ephemeral in-memory P-256 keypair and warns.
 *   TODO(production): load key from Wrangler secret, rotate on schedule.
 */

import * as jose from "jose";
import { Receipt } from "./wire";

export interface ReceiptPayload {
  cap: string;
  agent_sub: string;
  ts: number;
  cost_cents: number;
  input_hash: string;
  output_hash: string;
  state_delta_hash?: string;
}

let ephemeralPrivateKey: CryptoKey | null = null;
let ephemeralPublicKeyJwk: jose.JWK | null = null;

async function getOrCreateEphemeralKey(): Promise<{
  privateKey: CryptoKey;
  publicKeyJwk: jose.JWK;
}> {
  if (!ephemeralPrivateKey || !ephemeralPublicKeyJwk) {
    console.warn(
      "[stoa-filesystem] No RECEIPT_PRIVATE_KEY_JWK in env — using ephemeral key. Do NOT use in production.",
    );
    const { privateKey, publicKey } = await crypto.subtle.generateKey(
      { name: "ECDSA", namedCurve: "P-256" },
      true,
      ["sign", "verify"],
    );
    ephemeralPrivateKey = privateKey;
    ephemeralPublicKeyJwk = (await jose.exportJWK(publicKey)) as jose.JWK;
  }
  return {
    privateKey: ephemeralPrivateKey,
    publicKeyJwk: ephemeralPublicKeyJwk,
  };
}

export async function issueReceipt(
  payload: ReceiptPayload,
  privateKeyJwkJson: string | undefined,
  vendorDid: string,
): Promise<Receipt> {
  let signingKey: CryptoKey;

  if (privateKeyJwkJson) {
    const jwk = JSON.parse(privateKeyJwkJson) as jose.JWK;
    signingKey = (await jose.importJWK(jwk, "ES256")) as CryptoKey;
  } else {
    const ephemeral = await getOrCreateEphemeralKey();
    signingKey = ephemeral.privateKey;
  }

  const jws = await new jose.CompactSign(
    new TextEncoder().encode(JSON.stringify(payload)),
  )
    .setProtectedHeader({ alg: "ES256", typ: "stoa-receipt+jwt" })
    .sign(signingKey);

  return {
    alg: "ES256",
    sig: jws,
    vendor_did: vendorDid,
    ts: payload.ts,
    input_hash: payload.input_hash,
    output_hash: payload.output_hash,
    state_delta_hash: payload.state_delta_hash,
  };
}

export async function getPublicKeyJwks(
  publicKeyJwkJson: string | undefined,
): Promise<{ keys: jose.JWK[] }> {
  if (publicKeyJwkJson) {
    return { keys: [JSON.parse(publicKeyJwkJson) as jose.JWK] };
  }
  const { publicKeyJwk } = await getOrCreateEphemeralKey();
  return { keys: [publicKeyJwk] };
}

export async function verifyReceipt(
  receipt: Receipt,
  publicKeyJwkJson: string,
): Promise<{ valid: boolean; payload: ReceiptPayload | null }> {
  try {
    const publicKey = await jose.importJWK(
      JSON.parse(publicKeyJwkJson) as jose.JWK,
      "ES256",
    );
    const { payload } = await jose.compactVerify(receipt.sig, publicKey);
    return {
      valid: true,
      payload: JSON.parse(new TextDecoder().decode(payload)) as ReceiptPayload,
    };
  } catch {
    return { valid: false, payload: null };
  }
}
