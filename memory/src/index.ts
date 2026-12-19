/**
 * @stoa/memory — public API surface
 *
 * Federated agent memory across sessions and vendors. Consent-gated,
 * AEAD-encrypted at rest, privacy-class-enforced. Every memory entry is a
 * signed, content-addressed artifact — duplicate facts deduplicate; forgotten
 * facts propagate tombstones to all replicas.
 *
 * @example
 * ```ts
 * import { write, read, search, forget, grantConsent, configure } from "@stoa/memory";
 *
 * // 1. Configure the master key (load from secrets manager in production)
 * configure({ masterKeyHex: process.env.STOA_MEMORY_KEY! });
 *
 * // 2. Grant consent: user allows this agent to store scheduling preferences
 * const consent_ref = grantConsent({
 *   user_did: "did:web:alice.example.com",
 *   agent_did: "did:web:hive.vext.ai",
 *   scope_pattern: "cap:cal.*:schedule_*",
 *   privacy_classes: ["PREF.scheduling"],
 *   granted_at: Math.floor(Date.now() / 1000),
 *   sig: "<user-signed JWS>",
 * });
 *
 * // 3. After a cal.events.create call, write what we learned
 * await write(
 *   {
 *     user_did: "did:web:alice.example.com",
 *     agent_did: "did:web:hive.vext.ai",
 *     cap_urn: "urn:stoa:cap:cal.events.create@1.5.2",
 *     intent_class: "schedule_demo",
 *     value: { preferred_duration_min: 30, preferred_timezone: "America/New_York" },
 *     value_class: "PREF.scheduling",
 *     consent_ref,
 *   },
 *   consent_ref
 * );
 *
 * // 4. Before the next cal.events.find_slot call, read what we know
 * const memories = await search(
 *   "did:web:alice.example.com",
 *   "urn:stoa:cap:cal.events.create@1.5.2",
 *   "schedule_*",
 *   consent_ref,
 *   "did:web:hive.vext.ai"
 * );
 * // => [{ value: { preferred_duration_min: 30, preferred_timezone: "America/New_York" }, ... }]
 *
 * // 5. User exercises their GDPR right to be forgotten
 * await forget({
 *   user_did: "did:web:alice.example.com",
 *   query: { user_did: "did:web:alice.example.com", intent_class: "schedule_*", limit: 200 },
 *   user_sig: "<user-signed JWS>",
 *   requested_at: Math.floor(Date.now() / 1000),
 * });
 * ```
 */

// ---------------------------------------------------------------------------
// Types — all public schemas and TypeScript types
// ---------------------------------------------------------------------------

export type {
  PrivacyClass,
  Consent,
  MemoryEntry,
  MemoryQuery,
  MemoryWriteRequest,
  ForgetRequest,
} from "./types.js";

export {
  PrivacyClassSchema,
  ConsentSchema,
  MemoryEntrySchema,
  MemoryQuerySchema,
  MemoryWriteRequestSchema,
  ForgetRequestSchema,
} from "./types.js";

// ---------------------------------------------------------------------------
// Store — interface and in-memory implementation
// ---------------------------------------------------------------------------

export type { MemoryStore } from "./store.js";
export {
  InMemoryStore,
  getDefaultStore,
  setDefaultStore,
} from "./store.js";

// ---------------------------------------------------------------------------
// Crypto
// ---------------------------------------------------------------------------

export {
  deriveUserKey,
  contentAddress,
  keyToUrn,
  encrypt,
  decrypt,
  generateMasterKey,
  parseMasterKey,
} from "./crypto.js";

// ---------------------------------------------------------------------------
// Consent
// ---------------------------------------------------------------------------

export type { ConsentVerifyResult } from "./consent.js";
export {
  consentId,
  grantConsent,
  revokeConsent,
  verifyConsent,
  requestConsent,
  getConsent,
  listConsents,
} from "./consent.js";

// ---------------------------------------------------------------------------
// Privacy enforcement
// ---------------------------------------------------------------------------

export type { EnforcementResult, PrivacyZone } from "./privacy-enforce.js";
export { enforcePrivacy, enforcePrivacyRead } from "./privacy-enforce.js";

// ---------------------------------------------------------------------------
// Top-level API
// ---------------------------------------------------------------------------

export type { MemoryConfig } from "./api.js";
export { configure, read, write, search, forget } from "./api.js";

// ---------------------------------------------------------------------------
// Package metadata
// ---------------------------------------------------------------------------

export const STOA_MEMORY_VERSION = "0.1.0";
export const SPEC_VERSION = "stoa-0.1";
