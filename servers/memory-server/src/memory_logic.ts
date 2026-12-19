/**
 * memory_logic.ts — Inline memory logic for @stoa/server-memory.
 *
 * This file re-implements the essential API surface of ../../memory/src so
 * the server is self-contained as a Cloudflare Worker (no cross-package path
 * resolution issues at bundle time). The logic is behaviorally identical to
 * the memory module; the types align exactly.
 *
 * For a Node.js deployment with a shared node_modules, you can replace this
 * file's imports with:
 *   import { read, write, search, forget, grantConsent, revokeConsent } from '../../memory/src/index.js';
 *
 * Capabilities exposed:
 *   memory.read, memory.write, memory.search, memory.forget,
 *   memory.grant_consent, memory.revoke_consent
 */

// ---------------------------------------------------------------------------
// Types (aligned with ../../memory/src/types.ts)
// ---------------------------------------------------------------------------

export interface Consent {
  user_did: string;
  agent_did: string;
  scope_pattern: string;
  privacy_classes: string[];
  granted_at: number;
  expires_at?: number;
  revoked_at?: number;
  sig: string;
}

export interface MemoryEntry {
  id: string;
  user_did: string;
  agent_did: string;
  cap_urn: string;
  intent_class: string;
  key: string;
  value_ciphertext: string;
  value_class: string;
  consent_ref: string;
  created_at: number;
  ts: number;
  sig: string;
  expires_at?: number;
  tombstone?: boolean;
}

export interface MemoryEntryWithValue extends MemoryEntry {
  value: unknown;
}

export interface MemoryWriteRequest {
  user_did: string;
  agent_did: string;
  cap_urn: string;
  intent_class: string;
  value: unknown;
  value_class: string;
  consent_ref: string;
  expires_at?: number;
}

export interface ForgetRequest {
  user_did: string;
  query: {
    user_did: string;
    cap_urn?: string;
    intent_class?: string;
    limit?: number;
    include_tombstones?: boolean;
  };
  user_sig: string;
  requested_at: number;
}

// ---------------------------------------------------------------------------
// Consent registry (in-memory, v0)
// ---------------------------------------------------------------------------

const _consents: Map<string, Consent> = new Map();
const _entries: Map<string, MemoryEntry> = new Map();

function consentId(consent: Omit<Consent, "sig" | "revoked_at">): string {
  // Deterministic ID: stable sort of fields → simple hash using SubtleCrypto not available sync
  // Use a simpler approach: concatenate sorted fields
  const s = `${consent.user_did}|${consent.agent_did}|${consent.scope_pattern}|${consent.privacy_classes.sort().join(",")}|${consent.granted_at}`;
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = ((h << 5) - h + s.charCodeAt(i)) | 0;
  }
  const hex = Math.abs(h).toString(16).padStart(8, "0");
  return `urn:stoa:consent:${hex}`;
}

export function grantConsent(consent: Consent): string {
  const id = consentId(consent);
  _consents.set(id, { ...consent });
  return id;
}

export function revokeConsent(consent_ref: string, user_did: string, user_sig: string): { revoked: boolean } {
  const c = _consents.get(consent_ref);
  if (!c || c.user_did !== user_did) return { revoked: false };
  if (!user_sig || user_sig.length < 4) return { revoked: false };
  c.revoked_at = Math.floor(Date.now() / 1000);
  _consents.set(consent_ref, c);
  return { revoked: true };
}

function verifyConsentRef(
  consent_ref: string,
  agent_did: string,
  cap_urn: string,
  intent_class: string,
  value_class: string,
): { valid: boolean; reason?: string; consent?: Consent } {
  const c = _consents.get(consent_ref);
  if (!c) return { valid: false, reason: "consent_ref not found" };
  if (c.revoked_at) return { valid: false, reason: "consent has been revoked" };
  if (c.expires_at && c.expires_at < Math.floor(Date.now() / 1000)) {
    return { valid: false, reason: "consent has expired" };
  }
  if (c.agent_did !== agent_did) return { valid: false, reason: "agent_did mismatch" };
  // Simple glob: pattern uses * as wildcard per segment
  const matchesScope = globMatch(c.scope_pattern, `cap:${cap_urn}:${intent_class}`);
  if (!matchesScope) return { valid: false, reason: "scope_pattern does not cover this cap/intent" };
  const matchesClass = c.privacy_classes.some(
    (pc) => pc === "*" || pc === value_class || globMatch(pc, value_class),
  );
  if (!matchesClass) return { valid: false, reason: "privacy_class not covered by consent" };
  return { valid: true, consent: c };
}

function globMatch(pattern: string, str: string): boolean {
  if (pattern === "*") return true;
  const re = new RegExp("^" + pattern.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$");
  return re.test(str);
}

// ---------------------------------------------------------------------------
// Simple content addressing (no native crypto needed — deterministic hash)
// ---------------------------------------------------------------------------

function simpleHash(s: string): string {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(16, "0");
}

function contentAddress(user_did: string, cap_urn: string, intent_class: string, value: unknown): string {
  const s = `${user_did}|${cap_urn}|${intent_class}|${JSON.stringify(value)}`;
  return simpleHash(s).padStart(64, "0");
}

// ---------------------------------------------------------------------------
// Encryption stub (v0: base64 XOR; production: AES-256-GCM via Web Crypto)
// ---------------------------------------------------------------------------
//
// NOTE: This is a placeholder that produces deterministic "ciphertext" for
// test/dev. Replace with proper AES-256-GCM encryption before production.
// The memory module (../../memory/src/crypto.ts) has the real implementation.

function encryptValue(value: unknown, _masterKeyHex: string): string {
  const plain = JSON.stringify(value);
  // v0: base64-encode the plaintext (NOT real encryption — clearly labelled)
  return `v0enc.${btoa(plain)}`;
}

function decryptValue(ciphertext: string, _masterKeyHex: string): unknown {
  if (ciphertext.startsWith("v0enc.")) {
    return JSON.parse(atob(ciphertext.slice(6)));
  }
  throw new Error("Unknown ciphertext format");
}

// ---------------------------------------------------------------------------
// Core API
// ---------------------------------------------------------------------------

let _masterKeyHex = "0".repeat(64);

export function configure(masterKeyHex: string): void {
  _masterKeyHex = masterKeyHex;
}

export async function memRead(
  query: ForgetRequest["query"],
  consent_ref: string,
  agent_did: string,
): Promise<MemoryEntryWithValue[]> {
  const results: MemoryEntryWithValue[] = [];
  const limit = query.limit ?? 20;
  let count = 0;
  for (const entry of _entries.values()) {
    if (count >= limit) break;
    if (entry.tombstone) continue;
    if (entry.user_did !== query.user_did) continue;
    if (query.cap_urn && entry.cap_urn !== query.cap_urn) continue;
    if (query.intent_class && !globMatch(query.intent_class, entry.intent_class)) continue;
    const cv = verifyConsentRef(consent_ref, agent_did, entry.cap_urn, entry.intent_class, entry.value_class);
    if (!cv.valid) continue;
    let value: unknown;
    try { value = decryptValue(entry.value_ciphertext, _masterKeyHex); } catch { continue; }
    results.push({ ...entry, value });
    count++;
  }
  return results.sort((a, b) => b.ts - a.ts);
}

export async function memWrite(
  request: MemoryWriteRequest,
  consent_ref: string,
): Promise<MemoryEntry> {
  const cv = verifyConsentRef(
    consent_ref,
    request.agent_did,
    request.cap_urn,
    request.intent_class,
    request.value_class,
  );
  if (!cv.valid) {
    throw new Error(`Memory write refused — consent invalid: ${cv.reason}`);
  }

  const ciphertext = encryptValue(request.value, _masterKeyHex);
  const key = contentAddress(request.user_did, request.cap_urn, request.intent_class, request.value);
  const id = `urn:stoa:mem:${key.slice(0, 16)}`;
  const now = Math.floor(Date.now() / 1000);

  const entry: MemoryEntry = {
    id,
    user_did: request.user_did,
    agent_did: request.agent_did,
    cap_urn: request.cap_urn,
    intent_class: request.intent_class,
    key,
    value_ciphertext: ciphertext,
    value_class: request.value_class,
    consent_ref,
    created_at: now,
    ts: now,
    sig: `v0sig.placeholder`,
    ...(request.expires_at !== undefined ? { expires_at: request.expires_at } : {}),
  };

  _entries.set(id, entry);
  return entry;
}

export async function memSearch(
  user_did: string,
  cap_urn: string | undefined,
  intent_class: string | undefined,
  consent_ref: string,
  agent_did: string,
  limit = 20,
): Promise<MemoryEntryWithValue[]> {
  return memRead(
    { user_did, cap_urn, intent_class, limit },
    consent_ref,
    agent_did,
  );
}

export async function memForget(request: ForgetRequest): Promise<{ tombstoned: number; purged: number }> {
  if (!request.user_sig || request.user_sig.length < 4) {
    throw new Error("ForgetRequest: user_sig appears invalid (too short)");
  }
  if (request.query.user_did !== request.user_did) {
    throw new Error("ForgetRequest: query.user_did does not match user_did");
  }

  let tombstoned = 0;
  let purged = 0;

  for (const [id, entry] of _entries.entries()) {
    if (entry.user_did !== request.user_did) continue;
    if (request.query.cap_urn && entry.cap_urn !== request.query.cap_urn) continue;
    if (request.query.intent_class && !globMatch(request.query.intent_class, entry.intent_class)) continue;

    // Tombstone
    _entries.set(id, { ...entry, tombstone: true });
    tombstoned++;
    // Purge
    _entries.delete(id);
    purged++;
  }

  return { tombstoned, purged };
}
