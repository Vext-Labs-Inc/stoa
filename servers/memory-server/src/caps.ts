/**
 * caps.ts — Memory capability handlers for @stoa/server-memory.
 *
 * Wraps the stoa-mono/memory module's API (or the local inline logic in
 * memory_logic.ts) as Stoa/1 callable caps.
 *
 * Caps:
 *   urn:stoa:cap:memory.read@1.0.0
 *   urn:stoa:cap:memory.write@1.0.0
 *   urn:stoa:cap:memory.search@1.0.0
 *   urn:stoa:cap:memory.forget@1.0.0
 *   urn:stoa:cap:memory.grant_consent@1.0.0
 *   urn:stoa:cap:memory.revoke_consent@1.0.0
 *
 * Privacy class: per-entry as declared. Conformance: L4.
 */

import { sha256Hex } from "./hash";
import {
  memRead,
  memWrite,
  memSearch,
  memForget,
  grantConsent,
  revokeConsent,
  configure,
} from "./memory_logic";

export { configure };

// ---------------------------------------------------------------------------
// Shared adapter result types
// ---------------------------------------------------------------------------

export interface AdapterSuccess {
  ok: true;
  output: Record<string, unknown>;
  inputHash: string;
  outputHash: string;
  cost?: { actual_cents: number; breakdown: Array<{ kind: string; amount_cents: number }> };
  state_delta?: {
    resource: string;
    version: number;
    etag?: string;
    changeset: Array<{ op: "create" | "update" | "delete" | "patch"; path: string; value_hash?: string }>;
  };
  side_effects?: Array<{ kind: string; when?: string; undo?: string; undo_args?: Record<string, unknown> }>;
  lineage?: { consumed_resources: string[]; produced_resource?: string };
}

export interface AdapterFailure {
  ok: false;
  error: {
    code: string;
    message: string;
    remediation: {
      hint: string;
      next_capability?: string;
      retry_after_ms: number | null;
      compose_hint: string | null;
    };
    details?: Record<string, unknown>;
  };
}

export type AdapterResult = AdapterSuccess | AdapterFailure;
export type AdapterFn = (input: Record<string, unknown>) => Promise<AdapterResult>;

// ---------------------------------------------------------------------------
// Error helpers
// ---------------------------------------------------------------------------

function validationFailed(msg: string): AdapterFailure {
  return {
    ok: false,
    error: {
      code: "validation_failed",
      message: msg,
      remediation: { hint: "fix-input-and-retry", retry_after_ms: null, compose_hint: null },
    },
  };
}

function consentError(msg: string): AdapterFailure {
  return {
    ok: false,
    error: {
      code: "consent_required",
      message: msg,
      remediation: {
        hint: "call-memory.grant_consent-first",
        next_capability: "urn:stoa:cap:memory.grant_consent@1.0.0",
        retry_after_ms: null,
        compose_hint: "Grant consent before reading or writing memory",
      },
    },
  };
}

function internalError(msg: string): AdapterFailure {
  return {
    ok: false,
    error: {
      code: "internal_error",
      message: msg,
      remediation: { hint: "retry", retry_after_ms: 1000, compose_hint: null },
    },
  };
}

// ---------------------------------------------------------------------------
// Cap: memory.grant_consent
// ---------------------------------------------------------------------------

export async function memoryGrantConsent(input: Record<string, unknown>): Promise<AdapterResult> {
  const user_did = input["user_did"];
  const agent_did = input["agent_did"];
  const scope_pattern = input["scope_pattern"];
  const privacy_classes = input["privacy_classes"];
  const granted_at = (input["granted_at"] as number | undefined) ?? Math.floor(Date.now() / 1000);
  const sig = (input["sig"] as string | undefined) ?? "placeholder-sig";
  const expires_at = input["expires_at"] as number | undefined;

  if (typeof user_did !== "string" || !user_did.startsWith("did:")) {
    return validationFailed("input.user_did must be a DID string (did:...)");
  }
  if (typeof agent_did !== "string" || !agent_did.startsWith("did:")) {
    return validationFailed("input.agent_did must be a DID string (did:...)");
  }
  if (typeof scope_pattern !== "string" || !scope_pattern) {
    return validationFailed("input.scope_pattern must be a non-empty string");
  }
  if (!Array.isArray(privacy_classes) || privacy_classes.length === 0) {
    return validationFailed("input.privacy_classes must be a non-empty array of strings");
  }

  const consent_ref = grantConsent({
    user_did,
    agent_did,
    scope_pattern,
    privacy_classes: privacy_classes as string[],
    granted_at,
    sig,
    ...(expires_at !== undefined ? { expires_at } : {}),
  });

  const output: Record<string, unknown> = {
    consent_ref,
    user_did,
    agent_did,
    scope_pattern,
    privacy_classes,
    granted_at,
    ...(expires_at !== undefined ? { expires_at } : {}),
  };
  const inputHash = await sha256Hex(input);
  const outputHash = await sha256Hex(output);
  return {
    ok: true,
    output,
    inputHash,
    outputHash,
    cost: { actual_cents: 0, breakdown: [{ kind: "stoa.runtime", amount_cents: 0 }] },
    side_effects: [
      {
        kind: "external.consent.grant",
        undo: "urn:stoa:cap:memory.revoke_consent@1.0.0",
        undo_args: { consent_ref, user_did },
      },
    ],
    state_delta: {
      resource: `urn:stoa:res:memory.consent:${consent_ref}`,
      version: 1,
      changeset: [{ op: "create", path: "/", value_hash: outputHash }],
    },
  };
}

// ---------------------------------------------------------------------------
// Cap: memory.revoke_consent
// ---------------------------------------------------------------------------

export async function memoryRevokeConsent(input: Record<string, unknown>): Promise<AdapterResult> {
  const consent_ref = input["consent_ref"];
  const user_did = input["user_did"];
  const user_sig = (input["user_sig"] as string | undefined) ?? "placeholder-sig";

  if (typeof consent_ref !== "string" || !consent_ref) {
    return validationFailed("input.consent_ref must be a non-empty string");
  }
  if (typeof user_did !== "string" || !user_did) {
    return validationFailed("input.user_did must be a non-empty DID string");
  }

  const result = revokeConsent(consent_ref, user_did, user_sig);

  const output: Record<string, unknown> = {
    consent_ref,
    user_did,
    revoked: result.revoked,
    revoked_at: result.revoked ? Math.floor(Date.now() / 1000) : null,
  };
  const inputHash = await sha256Hex(input);
  const outputHash = await sha256Hex(output);
  return {
    ok: true,
    output,
    inputHash,
    outputHash,
    cost: { actual_cents: 0, breakdown: [{ kind: "stoa.runtime", amount_cents: 0 }] },
    side_effects: [{ kind: "external.consent.revoke" }],
    state_delta: {
      resource: `urn:stoa:res:memory.consent:${consent_ref}`,
      version: 2,
      changeset: [{ op: "update", path: "/revoked_at", value_hash: outputHash }],
    },
  };
}

// ---------------------------------------------------------------------------
// Cap: memory.read
// ---------------------------------------------------------------------------

export async function memoryRead(input: Record<string, unknown>): Promise<AdapterResult> {
  const user_did = input["user_did"];
  const consent_ref = input["consent_token"];
  const agent_did = input["agent_did"];
  const cap_urn = input["cap_urn"] as string | undefined;
  const intent_class = input["intent_class"] as string | undefined;
  const limit = (input["limit"] as number | undefined) ?? 20;

  if (typeof user_did !== "string" || !user_did) {
    return validationFailed("input.user_did must be a non-empty string");
  }
  if (typeof consent_ref !== "string" || !consent_ref) {
    return validationFailed("input.consent_token must be a non-empty string (the consent_ref URN)");
  }
  if (typeof agent_did !== "string" || !agent_did) {
    return validationFailed("input.agent_did must be a non-empty string");
  }
  if (!cap_urn && !intent_class) {
    return validationFailed("At least one of input.cap_urn or input.intent_class must be provided");
  }

  let entries: Record<string, unknown>[];
  try {
    const raw = await memRead({ user_did, cap_urn, intent_class, limit }, consent_ref, agent_did);
    entries = raw as unknown as Record<string, unknown>[];
  } catch (e) {
    const msg = (e as Error).message;
    if (msg.includes("consent")) return consentError(msg);
    return internalError(msg);
  }

  const output: Record<string, unknown> = {
    user_did,
    entries,
    count: entries.length,
  };
  const inputHash = await sha256Hex(input);
  const outputHash = await sha256Hex(output);
  return {
    ok: true,
    output,
    inputHash,
    outputHash,
    cost: { actual_cents: 0, breakdown: [{ kind: "stoa.runtime", amount_cents: 0 }] },
    side_effects: [{ kind: "read" }],
  };
}

// ---------------------------------------------------------------------------
// Cap: memory.write
// ---------------------------------------------------------------------------

export async function memoryWrite(input: Record<string, unknown>): Promise<AdapterResult> {
  const user_did = input["user_did"];
  const agent_did = input["agent_did"];
  const cap_urn = input["cap_urn"];
  const intent_class = input["intent_class"];
  const value = input["value"];
  const value_class = input["value_class"];
  const consent_ref = input["consent_token"];
  const expires_at = input["expires_at"] as number | undefined;

  if (typeof user_did !== "string" || !user_did) return validationFailed("input.user_did required");
  if (typeof agent_did !== "string" || !agent_did) return validationFailed("input.agent_did required");
  if (typeof cap_urn !== "string" || !cap_urn) return validationFailed("input.cap_urn required");
  if (typeof intent_class !== "string" || !intent_class) return validationFailed("input.intent_class required");
  if (value === undefined) return validationFailed("input.value required");
  if (typeof value_class !== "string" || !value_class) return validationFailed("input.value_class required");
  if (typeof consent_ref !== "string" || !consent_ref) return validationFailed("input.consent_token required");

  let entry: Record<string, unknown>;
  try {
    const raw = await memWrite(
      { user_did, agent_did, cap_urn, intent_class, value, value_class, consent_ref, expires_at },
      consent_ref,
    );
    entry = raw as unknown as Record<string, unknown>;
  } catch (e) {
    const msg = (e as Error).message;
    if (msg.includes("consent")) return consentError(msg);
    return internalError(msg);
  }

  const content_hash = entry["key"] as string;
  const output: Record<string, unknown> = {
    entry_id: entry["id"],
    content_hash,
    user_did,
    cap_urn,
    intent_class,
    value_class,
    created_at: entry["created_at"],
  };
  const inputHash = await sha256Hex(input);
  const outputHash = await sha256Hex(output);
  return {
    ok: true,
    output,
    inputHash,
    outputHash,
    cost: { actual_cents: 0, breakdown: [{ kind: "stoa.runtime", amount_cents: 0 }] },
    side_effects: [
      {
        kind: "external.memory.write",
        undo: "urn:stoa:cap:memory.forget@1.0.0",
        undo_args: { user_did, content_hash },
      },
    ],
    state_delta: {
      resource: `urn:stoa:res:memory.entry:${entry["id"]}`,
      version: 1,
      changeset: [{ op: "create", path: "/", value_hash: outputHash }],
    },
    lineage: {
      consumed_resources: [],
      produced_resource: `urn:stoa:res:memory.entry:${entry["id"]}`,
    },
  };
}

// ---------------------------------------------------------------------------
// Cap: memory.search
// ---------------------------------------------------------------------------

export async function memorySearch(input: Record<string, unknown>): Promise<AdapterResult> {
  const user_did = input["user_did"];
  const consent_ref = input["consent_token"];
  const agent_did = input["agent_did"];
  const intent_class = input["intent_class"] as string | undefined;
  const cap_urn = input["cap_urn"] as string | undefined;
  const limit = (input["limit"] as number | undefined) ?? 20;

  if (typeof user_did !== "string" || !user_did) return validationFailed("input.user_did required");
  if (typeof consent_ref !== "string" || !consent_ref) return validationFailed("input.consent_token required");
  if (typeof agent_did !== "string" || !agent_did) return validationFailed("input.agent_did required");

  let entries: Record<string, unknown>[];
  try {
    const raw = await memSearch(user_did, cap_urn, intent_class, consent_ref, agent_did, limit);
    entries = raw as unknown as Record<string, unknown>[];
  } catch (e) {
    const msg = (e as Error).message;
    if (msg.includes("consent")) return consentError(msg);
    return internalError(msg);
  }

  const output: Record<string, unknown> = {
    user_did,
    intent_class: intent_class ?? null,
    cap_urn: cap_urn ?? null,
    entries,
    count: entries.length,
  };
  const inputHash = await sha256Hex(input);
  const outputHash = await sha256Hex(output);
  return {
    ok: true,
    output,
    inputHash,
    outputHash,
    cost: { actual_cents: 0, breakdown: [{ kind: "stoa.runtime", amount_cents: 0 }] },
    side_effects: [{ kind: "read" }],
  };
}

// ---------------------------------------------------------------------------
// Cap: memory.forget
// ---------------------------------------------------------------------------

export async function memoryForget(input: Record<string, unknown>): Promise<AdapterResult> {
  const user_did = input["user_did"];
  const user_sig = input["user_sig"];
  const requested_at = (input["requested_at"] as number | undefined) ?? Math.floor(Date.now() / 1000);
  const query = input["query"];

  if (typeof user_did !== "string" || !user_did) return validationFailed("input.user_did required");
  if (typeof user_sig !== "string" || !user_sig) return validationFailed("input.user_sig required");
  if (typeof query !== "object" || !query || Array.isArray(query)) {
    return validationFailed("input.query must be an object with user_did");
  }

  const q = query as Record<string, unknown>;
  if (typeof q["user_did"] !== "string" || q["user_did"] !== user_did) {
    return validationFailed("input.query.user_did must match input.user_did");
  }

  let result: { tombstoned: number; purged: number };
  try {
    result = await memForget({
      user_did,
      user_sig,
      requested_at,
      query: {
        user_did,
        cap_urn: q["cap_urn"] as string | undefined,
        intent_class: q["intent_class"] as string | undefined,
        limit: (q["limit"] as number | undefined) ?? 200,
      },
    });
  } catch (e) {
    return internalError((e as Error).message);
  }

  const output: Record<string, unknown> = {
    user_did,
    tombstoned: result.tombstoned,
    purged: result.purged,
    requested_at,
  };
  const inputHash = await sha256Hex(input);
  const outputHash = await sha256Hex(output);
  return {
    ok: true,
    output,
    inputHash,
    outputHash,
    cost: { actual_cents: 0, breakdown: [{ kind: "stoa.runtime", amount_cents: 0 }] },
    side_effects: [{ kind: "external.memory.delete" }],
    state_delta: {
      resource: `urn:stoa:res:memory.user:${user_did}`,
      version: 1,
      changeset: [{ op: "delete", path: "/" }],
    },
  };
}

// ---------------------------------------------------------------------------
// Cap registry
// ---------------------------------------------------------------------------

export const CAP_HANDLERS: Record<string, AdapterFn> = {
  "urn:stoa:cap:memory.read@1.0.0": memoryRead,
  "urn:stoa:cap:memory.write@1.0.0": memoryWrite,
  "urn:stoa:cap:memory.search@1.0.0": memorySearch,
  "urn:stoa:cap:memory.forget@1.0.0": memoryForget,
  "urn:stoa:cap:memory.grant_consent@1.0.0": memoryGrantConsent,
  "urn:stoa:cap:memory.revoke_consent@1.0.0": memoryRevokeConsent,
};

export function lookupCap(capUrn: string): AdapterFn | null {
  if (CAP_HANDLERS[capUrn]) return CAP_HANDLERS[capUrn] ?? null;
  const base = capUrn.replace(/@[^@]+$/, "");
  return CAP_HANDLERS[base] ?? null;
}

export function listCaps(): string[] {
  return Object.keys(CAP_HANDLERS);
}
