/**
 * Stoa Memory — top-level API.
 *
 * read(), write(), search(), forget() are the four primitives agents call.
 * Each function:
 *   1. Validates its inputs with Zod.
 *   2. Verifies consent.
 *   3. Enforces privacy class rules.
 *   4. Calls the configured MemoryStore.
 *
 * Agents never interact with the store or consent registry directly.
 */

import { createHash } from "node:crypto";
import type { MemoryEntry, MemoryQuery, MemoryWriteRequest, ForgetRequest } from "./types.js";
import {
  MemoryEntrySchema,
  MemoryQuerySchema,
  MemoryWriteRequestSchema,
  ForgetRequestSchema,
} from "./types.js";
import { getDefaultStore } from "./store.js";
import { verifyConsent } from "./consent.js";
import { enforcePrivacy, enforcePrivacyRead } from "./privacy-enforce.js";
import type { PrivacyZone } from "./privacy-enforce.js";
import {
  contentAddress,
  keyToUrn,
  encrypt,
  decrypt,
  parseMasterKey,
  deriveUserKey,
} from "./crypto.js";

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

export interface MemoryConfig {
  /**
   * 64-char hex master encryption key.
   * In production: load from a secrets manager.
   * Defaults to a predictable test key if not set (DO NOT use in production).
   */
  masterKeyHex?: string;

  /**
   * Geographic zone of this memory store.
   * Used for privacy zone enforcement.
   * @default "GLOBAL"
   */
  storeZone?: PrivacyZone;
}

const _cfg: Required<MemoryConfig> = {
  masterKeyHex: "0".repeat(64), // test key — override before any production use
  storeZone: "GLOBAL",
};

/**
 * Configure the memory API.
 * Call this once at startup before any read/write/search/forget calls.
 */
export function configure(config: MemoryConfig): void {
  if (config.masterKeyHex !== undefined) _cfg.masterKeyHex = config.masterKeyHex;
  if (config.storeZone !== undefined) _cfg.storeZone = config.storeZone;
}

// ---------------------------------------------------------------------------
// read()
// ---------------------------------------------------------------------------

/**
 * Read memory entries the calling agent has consent to access.
 *
 * Entries are returned with their plaintext values decrypted (the agent
 * is expected to have the master key, or this runs server-side on behalf
 * of the agent).
 *
 * @param query         - Typed query (user_did + cap_urn and/or intent_class)
 * @param consent_ref   - URN of the consent record authorising this read
 * @param agent_did     - DID of the calling agent
 * @returns Array of entries with decrypted values
 */
export async function read(
  query: MemoryQuery,
  consent_ref: string,
  agent_did: string
): Promise<Array<MemoryEntry & { value: unknown }>> {
  const parsed = MemoryQuerySchema.safeParse(query);
  if (!parsed.success) {
    throw new Error(`Invalid MemoryQuery: ${parsed.error.message}`);
  }

  const q = parsed.data;
  const store = getDefaultStore();
  const entries = await store.query(q);

  const masterKey = parseMasterKey(_cfg.masterKeyHex);
  const userKey = deriveUserKey(masterKey, q.user_did);

  const results: Array<MemoryEntry & { value: unknown }> = [];

  for (const entry of entries) {
    // Verify consent for each entry's privacy class
    const consentResult = verifyConsent(
      consent_ref,
      agent_did,
      entry.cap_urn,
      entry.intent_class,
      entry.value_class
    );
    if (!consentResult.valid) continue; // skip entries the agent can't read

    // Privacy class read enforcement
    const privacyCheck = enforcePrivacyRead(
      entry.value_class,
      consentResult.consent?.privacy_classes ?? []
    );
    if (!privacyCheck.allowed) continue;

    // Decrypt value
    let value: unknown;
    try {
      value = decrypt(entry.value_ciphertext, userKey);
    } catch {
      // Log and skip corrupt/wrong-key entries rather than crashing
      console.warn(`[stoa-memory] decrypt failed for entry ${entry.id} — skipping`);
      continue;
    }

    results.push({ ...entry, value });
  }

  return results;
}

// ---------------------------------------------------------------------------
// write()
// ---------------------------------------------------------------------------

/**
 * Write a memory entry after verifying consent and enforcing privacy rules.
 *
 * The value is encrypted before storage. The entry is content-addressed so
 * duplicate facts (same user + cap + intent + value) are silently deduplicated.
 *
 * @param request     - Write request with plaintext value
 * @param consent_ref - URN of the consent record authorising this write
 * @returns The stored MemoryEntry (with encrypted ciphertext)
 */
export async function write(
  request: MemoryWriteRequest,
  consent_ref: string
): Promise<MemoryEntry> {
  const parsed = MemoryWriteRequestSchema.safeParse(request);
  if (!parsed.success) {
    throw new Error(`Invalid MemoryWriteRequest: ${parsed.error.message}`);
  }
  const req = parsed.data;

  // Verify consent
  const consentResult = verifyConsent(
    consent_ref,
    req.agent_did,
    req.cap_urn,
    req.intent_class,
    req.value_class
  );
  if (!consentResult.valid) {
    throw new Error(`Memory write refused — consent invalid: ${consentResult.reason}`);
  }

  // Privacy class enforcement
  const privacyCheck = enforcePrivacy(
    req.value_class,
    consentResult.consent?.privacy_classes ?? [],
    _cfg.storeZone
  );
  if (!privacyCheck.allowed) {
    throw new Error(`Memory write refused — privacy enforcement: ${privacyCheck.reason}`);
  }

  // Encrypt value
  const masterKey = parseMasterKey(_cfg.masterKeyHex);
  const userKey = deriveUserKey(masterKey, req.user_did);
  const { ciphertext } = encrypt(req.value, userKey);

  // Content-address the fact
  const key = contentAddress(req.user_did, req.cap_urn, req.intent_class, req.value);
  const id = keyToUrn(key);
  const now = Math.floor(Date.now() / 1000);

  const entry: MemoryEntry = {
    id,
    user_did: req.user_did,
    agent_did: req.agent_did,
    cap_urn: req.cap_urn,
    intent_class: req.intent_class,
    key,
    value_ciphertext: ciphertext,
    value_class: req.value_class,
    consent_ref,
    created_at: now,
    ts: now,
    sig: _placeholderSig(id, req.agent_did),
    ...(req.expires_at !== undefined ? { expires_at: req.expires_at } : {}),
  };

  // Validate assembled entry before storage
  MemoryEntrySchema.parse(entry);

  await getDefaultStore().upsert(entry);
  return entry;
}

// ---------------------------------------------------------------------------
// search()
// ---------------------------------------------------------------------------

/**
 * Typed search by (user_did, cap_urn?, intent_class?).
 *
 * A convenience wrapper around read() that builds the query and returns
 * decrypted entries sorted by recency. Does not require a separate consent
 * check — consent_ref is still required to authorise the reads.
 *
 * @param user_did      - The user to search memory for
 * @param cap_urn       - Optional: filter to a specific capability
 * @param intent_class  - Optional: filter by intent (supports "prefix_*" glob)
 * @param consent_ref   - Consent record URN
 * @param agent_did     - DID of the calling agent
 * @param limit         - Max results (default 20)
 */
export async function search(
  user_did: string,
  cap_urn: string | undefined,
  intent_class: string | undefined,
  consent_ref: string,
  agent_did: string,
  limit = 20
): Promise<Array<MemoryEntry & { value: unknown }>> {
  const query: MemoryQuery = MemoryQuerySchema.parse({
    user_did,
    cap_urn,
    intent_class,
    limit,
  });

  return read(query, consent_ref, agent_did);
}

// ---------------------------------------------------------------------------
// forget()
// ---------------------------------------------------------------------------

/**
 * GDPR-compliant deletion: tombstone + purge entries matching a user-signed
 * forget request.
 *
 * Two-phase:
 * 1. Write tombstone entries so replicas know not to re-create the data.
 * 2. Hard-purge the underlying entries from this store.
 *
 * The user must sign the request with their key. In v0 the signature is
 * validated structurally (non-empty string); production must verify the JWS
 * against the user's DID document.
 *
 * @param request - User-signed forget request
 * @returns Number of entries tombstoned and purged
 */
export async function forget(
  request: ForgetRequest
): Promise<{ tombstoned: number; purged: number }> {
  const parsed = ForgetRequestSchema.safeParse(request);
  if (!parsed.success) {
    throw new Error(`Invalid ForgetRequest: ${parsed.error.message}`);
  }
  const req = parsed.data;

  // v0: validate sig is non-empty and the user_did matches the query
  if (req.user_sig.length < 8) {
    throw new Error("ForgetRequest: user_sig appears invalid (too short)");
  }
  if (req.query.user_did !== req.user_did) {
    throw new Error(
      `ForgetRequest: query.user_did (${req.query.user_did}) does not match user_did (${req.user_did})`
    );
  }

  const store = getDefaultStore();

  // Phase 1: write tombstones
  const tombstoned = await store.tombstone(req.query);

  // Phase 2: hard-purge
  const purged = await store.purge({ ...req.query, include_tombstones: true });

  return { tombstoned, purged };
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/**
 * Placeholder signature for v0 — not cryptographically valid.
 * Production: sign with the agent's JWK private key.
 */
function _placeholderSig(id: string, agent_did: string): string {
  const payload = `${id}.${agent_did}.${Math.floor(Date.now() / 1000)}`;
  return `v0sig.${createHash("sha256").update(payload).digest("base64url")}`;
}
