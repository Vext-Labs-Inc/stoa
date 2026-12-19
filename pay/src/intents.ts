/**
 * Stoa Pay — Payment Intent signing and verification.
 *
 * Intents are signed as JWS (ES256) over the canonical JSON body of the intent.
 * The signing key is the agent's hive key. Verification fetches the hive's DID
 * document to get the public key (same pattern as @stoa/identity).
 *
 * Spec reference: STOA.md §10.2
 */

import { CompactSign, compactVerify, importJWK, type KeyLike } from "jose";
import { PaymentIntentSchema, type PaymentIntent } from "./types.js";

// ---------------------------------------------------------------------------
// Canonical payload for signing
// ---------------------------------------------------------------------------

/**
 * Returns the canonical byte representation of an intent for signing.
 * Fields are sorted alphabetically before serialization so the same intent
 * always produces the same bytes regardless of insertion order.
 */
function canonicalIntentBytes(intent: PaymentIntent): Uint8Array {
  // Exclude the sig field itself from the signed payload
  const { sig: _sig, ...rest } = intent;
  const sorted = Object.fromEntries(
    Object.entries(rest).sort(([a], [b]) => a.localeCompare(b))
  );
  return new TextEncoder().encode(JSON.stringify(sorted));
}

// ---------------------------------------------------------------------------
// signIntent
// ---------------------------------------------------------------------------

export interface SignIntentOptions {
  /** Key ID to embed in the JWS protected header. Should match the hive's did:web verificationMethod id. */
  kid?: string;
  /** Signing algorithm. Defaults to "ES256". */
  alg?: "ES256" | "EdDSA";
}

/**
 * Sign a payment intent with the agent/hive private key.
 *
 * Returns the intent with the `sig` field set to a compact JWS string.
 * The JWS payload is the canonical JSON of the intent (all fields except `sig`,
 * sorted alphabetically).
 *
 * @example
 * ```ts
 * const { privateKey } = await generateKeyPair("ES256");
 * const signed = await signIntent(intent, privateKey, { kid: "did:web:hive.vext.ai#key-1" });
 * console.log(signed.sig); // "eyJhbGc..."
 * ```
 */
export async function signIntent(
  intent: PaymentIntent,
  signingKey: KeyLike,
  opts: SignIntentOptions = {}
): Promise<PaymentIntent> {
  // Validate intent before signing
  const parsed = PaymentIntentSchema.safeParse(intent);
  if (!parsed.success) {
    throw new Error(`Invalid payment intent: ${parsed.error.message}`);
  }

  const alg = opts.alg ?? "ES256";
  const payload = canonicalIntentBytes(parsed.data);

  const jws = await new CompactSign(payload)
    .setProtectedHeader({
      alg,
      typ: "stoa-pay-intent",
      ...(opts.kid ? { kid: opts.kid } : {}),
    })
    .sign(signingKey);

  return { ...parsed.data, sig: jws };
}

// ---------------------------------------------------------------------------
// verifyIntent
// ---------------------------------------------------------------------------

export interface VerifyIntentOptions {
  /**
   * JWK to use for verification. If provided, skips DID resolution.
   * In production, leave unset and let the verifier resolve the agent's DID.
   *
   * Stub note: DID resolution is not implemented in v0. Pass verifierJwk for
   * all verification in this version.
   */
  verifierJwk?: Record<string, unknown>;

  /**
   * Maximum clock skew tolerance in seconds. Defaults to 30.
   */
  clockToleranceSec?: number;
}

export interface VerifyIntentResult {
  intent: PaymentIntent;
  /** The key ID from the JWS header, if present. */
  kid?: string;
}

/**
 * Verify a signed payment intent.
 *
 * Steps:
 *  1. Decode the JWS compact serialization in `intent.sig`.
 *  2. Verify the signature against the agent's public key.
 *  3. Verify the canonical payload matches the intent fields.
 *  4. Validate the intent has not expired.
 *  5. Return the verified intent.
 *
 * @throws {Error} on signature failure, expiry, or payload mismatch.
 *
 * @example
 * ```ts
 * const { publicKey } = await generateKeyPair("ES256");
 * const result = await verifyIntent(signedIntent, { verifierJwk: publicKeyJwk });
 * console.log(result.intent.amount_cents); // 42
 * ```
 */
export async function verifyIntent(
  intent: PaymentIntent,
  opts: VerifyIntentOptions = {}
): Promise<VerifyIntentResult> {
  if (!intent.sig) {
    throw new Error("Payment intent has no signature (sig field is missing)");
  }

  const clockTolerance = opts.clockToleranceSec ?? 30;

  // --- Verify expiry ---
  const now = Math.floor(Date.now() / 1000);
  if (intent.exp !== undefined && now > intent.exp + clockTolerance) {
    throw new Error(
      `Payment intent expired at ${intent.exp} (now ${now}, tolerance ${clockTolerance}s)`
    );
  }

  // --- Obtain verification key ---
  let verifyKey: KeyLike;

  if (opts.verifierJwk) {
    verifyKey = await importJWK(opts.verifierJwk) as KeyLike;
  } else {
    // Stub: in v0.3, resolve agent_did DID document and extract the signing key.
    // For now, callers must provide verifierJwk.
    throw new Error(
      "DID resolution not implemented in v0. Pass verifierJwk to verifyIntent()."
    );
  }

  // --- Verify JWS ---
  let verifyResult: Awaited<ReturnType<typeof compactVerify>>;
  try {
    verifyResult = await compactVerify(intent.sig, verifyKey);
  } catch (err) {
    throw new Error(`Payment intent signature verification failed: ${String(err)}`);
  }

  // --- Verify payload matches intent body ---
  const signedPayload = new TextDecoder().decode(verifyResult.payload);
  const expectedPayload = new TextDecoder().decode(canonicalIntentBytes(intent));

  if (signedPayload !== expectedPayload) {
    throw new Error(
      "Payment intent payload mismatch: signed body does not match the intent fields"
    );
  }

  // --- Validate the intent schema ---
  const parsed = PaymentIntentSchema.safeParse(intent);
  if (!parsed.success) {
    throw new Error(`Intent schema validation failed: ${parsed.error.message}`);
  }

  const kid =
    typeof verifyResult.protectedHeader["kid"] === "string"
      ? verifyResult.protectedHeader["kid"]
      : undefined;

  return { intent: parsed.data, kid };
}
