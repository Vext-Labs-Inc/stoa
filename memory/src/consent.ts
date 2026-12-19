/**
 * Stoa Memory — consent management.
 *
 * Consent records gate every memory read and write. An agent can only access
 * a user's memory when the user has explicitly granted consent for that
 * (agent_did, scope_pattern, privacy_classes) combination.
 *
 * Consent records are signed by the user (or by the hive JWT when act_as is
 * set). Without a valid signature the consent is rejected.
 *
 * Consent revocation is immediate: revoking a consent record propagates to all
 * memory stores and subsequent reads/writes with that consent_ref are refused.
 */

import { createHash } from "node:crypto";
import type { Consent } from "./types.js";
import { ConsentSchema } from "./types.js";

// ---------------------------------------------------------------------------
// In-memory consent registry (v0)
// ---------------------------------------------------------------------------

/**
 * Consent registry keyed by a deterministic ID derived from the consent fields.
 * Production: replace with a Postgres or DID-resolver-backed registry.
 */
const _consents: Map<string, Consent> = new Map();

// ---------------------------------------------------------------------------
// Consent ID
// ---------------------------------------------------------------------------

/**
 * Derive a stable ID for a consent record.
 * Format: "urn:stoa:consent:<first 24 hex chars of SHA-256>"
 */
export function consentId(consent: Omit<Consent, "sig" | "revoked_at">): string {
  const canonical = JSON.stringify({
    user_did: consent.user_did,
    agent_did: consent.agent_did,
    scope_pattern: consent.scope_pattern,
    privacy_classes: consent.privacy_classes,
    granted_at: consent.granted_at,
  });
  const hash = createHash("sha256").update(canonical).digest("hex");
  return `urn:stoa:consent:${hash.slice(0, 24)}`;
}

// ---------------------------------------------------------------------------
// Grant
// ---------------------------------------------------------------------------

/**
 * Record a user-signed consent grant.
 *
 * In v0 the signature is trusted if it is a non-empty string (skeleton).
 * Production: verify the sig as a JWS against the user's DID document key.
 *
 * @param consent - The consent record to register
 * @returns The URN of the registered consent
 * @throws If the consent record fails Zod validation
 */
export function grantConsent(consent: Consent): string {
  const parsed = ConsentSchema.safeParse(consent);
  if (!parsed.success) {
    throw new Error(`Invalid consent record: ${parsed.error.message}`);
  }

  const now = Math.floor(Date.now() / 1000);
  if (parsed.data.expires_at !== undefined && parsed.data.expires_at <= now) {
    throw new Error("Consent already expired at creation time");
  }

  const id = consentId(parsed.data);
  _consents.set(id, parsed.data);
  return id;
}

// ---------------------------------------------------------------------------
// Revoke
// ---------------------------------------------------------------------------

/**
 * Revoke a consent record.
 *
 * After revocation, reads and writes using this consent_ref will fail.
 * The revocation is recorded with a timestamp.
 *
 * @param consent_ref - URN of the consent to revoke
 * @param revoker_did - Must match the consent's user_did
 * @throws If the consent is not found or the revoker is not the user
 */
export function revokeConsent(consent_ref: string, revoker_did: string): void {
  const consent = _consents.get(consent_ref);
  if (consent === undefined) {
    throw new Error(`Consent not found: ${consent_ref}`);
  }
  if (consent.user_did !== revoker_did) {
    throw new Error(
      `Consent revocation refused: ${revoker_did} is not the granting user (${consent.user_did})`
    );
  }
  _consents.set(consent_ref, {
    ...consent,
    revoked_at: Math.floor(Date.now() / 1000),
  });
}

// ---------------------------------------------------------------------------
// Verify
// ---------------------------------------------------------------------------

export interface ConsentVerifyResult {
  valid: boolean;
  reason?: string;
  consent?: Consent;
}

/**
 * Verify that a consent_ref is valid and covers the requested operation.
 *
 * Checks performed:
 * 1. Consent exists in the registry.
 * 2. Consent is not revoked.
 * 3. Consent has not expired.
 * 4. The requesting agent matches agent_did.
 * 5. The cap_urn matches the scope_pattern.
 * 6. The intent_class matches the scope_pattern.
 * 7. The value_class is covered by privacy_classes.
 *
 * @param consent_ref  - URN of the consent record
 * @param agent_did    - DID of the agent making the request
 * @param cap_urn      - The capability being accessed
 * @param intent_class - The intent label for this operation
 * @param value_class  - The privacy class of the data being accessed
 */
export function verifyConsent(
  consent_ref: string,
  agent_did: string,
  cap_urn: string,
  intent_class: string,
  value_class: string
): ConsentVerifyResult {
  const consent = _consents.get(consent_ref);
  if (consent === undefined) {
    return { valid: false, reason: `Consent not found: ${consent_ref}` };
  }

  if (consent.revoked_at !== undefined) {
    return { valid: false, reason: `Consent revoked at ${consent.revoked_at}` };
  }

  const now = Math.floor(Date.now() / 1000);
  if (consent.expires_at !== undefined && consent.expires_at < now) {
    return { valid: false, reason: `Consent expired at ${consent.expires_at}` };
  }

  if (consent.agent_did !== agent_did) {
    return {
      valid: false,
      reason: `Agent mismatch: consent is for ${consent.agent_did}, caller is ${agent_did}`,
    };
  }

  if (!_matchesScopePattern(consent.scope_pattern, cap_urn, intent_class)) {
    return {
      valid: false,
      reason: `Scope mismatch: pattern "${consent.scope_pattern}" does not cover cap="${cap_urn}" intent="${intent_class}"`,
    };
  }

  if (!_privacyClassCovered(value_class, consent.privacy_classes)) {
    return {
      valid: false,
      reason: `Privacy class "${value_class}" not covered by consent privacy_classes: ${consent.privacy_classes.join(", ")}`,
    };
  }

  return { valid: true, consent };
}

// ---------------------------------------------------------------------------
// Request / lookup helpers
// ---------------------------------------------------------------------------

/**
 * Build a consent request payload for a user to sign.
 * Returns the canonical JSON the user should sign with their key.
 */
export function requestConsent(params: {
  user_did: string;
  agent_did: string;
  scope_pattern: string;
  privacy_classes: string[];
  ttl_seconds?: number;
}): Record<string, unknown> {
  const now = Math.floor(Date.now() / 1000);
  return {
    user_did: params.user_did,
    agent_did: params.agent_did,
    scope_pattern: params.scope_pattern,
    privacy_classes: params.privacy_classes,
    granted_at: now,
    expires_at:
      params.ttl_seconds !== undefined ? now + params.ttl_seconds : undefined,
  };
}

/**
 * Look up a consent record by URN (for display / audit).
 */
export function getConsent(consent_ref: string): Consent | undefined {
  return _consents.get(consent_ref);
}

/**
 * List all consent records for a given user_did.
 */
export function listConsents(user_did: string): Array<{ ref: string; consent: Consent }> {
  const results: Array<{ ref: string; consent: Consent }> = [];
  for (const [ref, consent] of _consents) {
    if (consent.user_did === user_did) results.push({ ref, consent });
  }
  return results;
}

/** Reset the consent registry (for testing only). */
export function _resetConsentRegistry(): void {
  _consents.clear();
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/**
 * Check whether a scope pattern covers a given (cap_urn, intent_class) pair.
 *
 * Supported patterns:
 *   "cap:cal.*:*"       — any cal.* cap, any intent
 *   "cap:cal.events.*:schedule_*" — cal.events.* cap, schedule_* intent
 *   "intent:schedule_*" — any cap, schedule_* intent
 *   "*"                 — any cap, any intent
 */
function _matchesScopePattern(
  pattern: string,
  cap_urn: string,
  intent_class: string
): boolean {
  if (pattern === "*") return true;

  if (pattern.startsWith("cap:")) {
    // Format: "cap:<cap-pattern>:<intent-pattern>"
    const rest = pattern.slice(4);
    const colonIdx = rest.lastIndexOf(":");
    if (colonIdx === -1) {
      // No intent separator — match only cap
      return _globMatch(cap_urn, `urn:stoa:cap:${rest}`);
    }
    const capPat = rest.slice(0, colonIdx);
    const intentPat = rest.slice(colonIdx + 1);
    return (
      _globMatch(cap_urn, `urn:stoa:cap:${capPat}`) &&
      _globMatch(intent_class, intentPat)
    );
  }

  if (pattern.startsWith("intent:")) {
    const intentPat = pattern.slice(7);
    return _globMatch(intent_class, intentPat);
  }

  return false;
}

/**
 * Check whether a value_class is covered by the consent privacy_classes list.
 * Each entry in privacy_classes may be an exact class or a glob (e.g. "PREF.*").
 */
function _privacyClassCovered(value_class: string, privacy_classes: string[]): boolean {
  for (const pc of privacy_classes) {
    if (_globMatch(value_class, pc)) return true;
  }
  return false;
}

/** Simple glob: only trailing '*' is special. */
function _globMatch(value: string, pattern: string): boolean {
  if (pattern === "*") return true;
  if (pattern.endsWith("*")) return value.startsWith(pattern.slice(0, -1));
  return value === pattern;
}
