/**
 * Stoa Memory — type definitions.
 *
 * Zod schemas for federated agent memory: entries, consent records,
 * and queries. Every field name aligns with the Stoa memory spec.
 *
 * Privacy classes follow the pattern `<domain>.<field>` so policies
 * can be expressed as prefix wildcards: "PII.*" grants access to all
 * PII sub-classes.
 */

import { z } from "zod";

// ---------------------------------------------------------------------------
// Privacy class (controls replication zones and consent scope)
// ---------------------------------------------------------------------------

/**
 * Privacy class of a memory value.
 *
 * Classes are hierarchical: "PII.email" < "PII.*" < "*".
 * Consent records grant access to patterns; enforcement is in
 * privacy-enforce.ts.
 *
 * Examples:
 *   "PII.email"         — email address
 *   "PII.name"          — personal name
 *   "PREF.scheduling"   — user scheduling preferences (non-PII)
 *   "PREF.format"       — output format preferences
 *   "BEHAVIORAL"        — usage pattern, click-through, timing
 *   "FINANCIAL"         — pricing, payment method hints
 */
export const PrivacyClassSchema = z
  .string()
  .regex(
    /^[A-Z][A-Z0-9_]*(\.[a-z][a-z0-9_]*)*$/,
    "Privacy class must be UPPER_DOMAIN or UPPER_DOMAIN.sub_field"
  );

export type PrivacyClass = z.infer<typeof PrivacyClassSchema>;

// ---------------------------------------------------------------------------
// Consent record — user-signed grant allowing an agent to read/write memory
// ---------------------------------------------------------------------------

/**
 * A consent record grants one agent (grantee) the ability to read and/or
 * write memory for one user (granter) within a scope pattern.
 *
 * Scope patterns:
 *   "cap:cal.*:*"         — any cal.* capability, any intent
 *   "intent:schedule_*"   — any intent starting with "schedule_"
 *   "*"                   — unrestricted (requires elevated user confirmation)
 *
 * The `sig` field is a compact JWS produced by the user's wallet or by the
 * hive JWT when `act_as` is set. Consent without a valid sig is rejected.
 */
export const ConsentSchema = z.object({
  /** DID of the user granting consent. */
  user_did: z.string().regex(/^did:/, "user_did must be a DID"),

  /** DID of the agent being granted access. */
  agent_did: z.string().regex(/^did:/, "agent_did must be a DID"),

  /**
   * Scope pattern covering which cap_urns and intent_classes this consent
   * covers. Supports simple glob patterns (* = any segment).
   */
  scope_pattern: z.string().min(1),

  /** Privacy classes this consent permits. Glob patterns allowed. */
  privacy_classes: z.array(z.string()).min(1),

  /** Unix timestamp when this consent was granted. */
  granted_at: z.number().int().positive(),

  /** Unix timestamp when this consent expires. Absent = no expiry. */
  expires_at: z.number().int().positive().optional(),

  /** Unix timestamp when this consent was revoked. Absent = not revoked. */
  revoked_at: z.number().int().positive().optional(),

  /**
   * JWS compact serialisation signed by the user (or hive acting as user).
   * The signed payload is the canonical JSON of all other fields.
   */
  sig: z.string().min(1),
});

export type Consent = z.infer<typeof ConsentSchema>;

// ---------------------------------------------------------------------------
// Memory entry — the unit of federated memory
// ---------------------------------------------------------------------------

/**
 * A single memory entry. Values are AEAD-encrypted before storage; the
 * `value_ciphertext` field holds the base64url-encoded ciphertext.
 *
 * Entries are content-addressed: `key` is the SHA-256 of the canonical
 * (user_did + cap_urn + intent_class + plaintext_value) so duplicate facts
 * naturally deduplicate on write.
 *
 * The `id` URN format: "urn:stoa:mem:<sha256-of-key>"
 */
export const MemoryEntrySchema = z.object({
  /**
   * Stable URN for this entry.
   * Format: "urn:stoa:mem:<hex-hash>"
   */
  id: z
    .string()
    .regex(/^urn:stoa:mem:[0-9a-f]{8,}$/, "id must be urn:stoa:mem:<hex>"),

  /** DID of the user this memory is about. */
  user_did: z.string().regex(/^did:/, "user_did must be a DID"),

  /** DID of the agent that created this entry. */
  agent_did: z.string().regex(/^did:/, "agent_did must be a DID"),

  /**
   * Capability URN this memory is associated with.
   * Format: "urn:stoa:cap:<domain>.<resource>.<action>@<semver>"
   */
  cap_urn: z.string().regex(/^urn:stoa:cap:/, "cap_urn must be a stoa cap URN"),

  /**
   * Free-form intent label describing what the agent was doing.
   * Examples: "schedule_demo", "summarize_email", "find_contact"
   */
  intent_class: z.string().min(1).max(128),

  /**
   * Content-addressed key: SHA-256 hex of the canonical fact.
   * Used for deduplication — two entries with the same key are the same fact.
   */
  key: z.string().regex(/^[0-9a-f]{64}$/, "key must be a 64-char hex SHA-256"),

  /**
   * XChaCha20-Poly1305 ciphertext of the JSON-serialised memory value.
   * Encoded as base64url. The nonce is prepended (24 bytes).
   */
  value_ciphertext: z.string().min(1),

  /** Privacy class of the encrypted value. Governs replication and consent checks. */
  value_class: PrivacyClassSchema,

  /**
   * URN or URL referencing the consent record that authorises this write.
   * Format: "urn:stoa:consent:<hex>" or an HTTPS URL to a consent endpoint.
   */
  consent_ref: z.string().min(1),

  /** Unix timestamp when this entry was created. */
  created_at: z.number().int().positive(),

  /** Unix timestamp after which this entry should be treated as stale. */
  expires_at: z.number().int().positive().optional(),

  /** Alias for created_at — used by bus/replication layers. */
  ts: z.number().int().positive(),

  /**
   * JWS compact serialisation covering all fields except `sig`.
   * Signed by the agent's key (from its hive JWT).
   */
  sig: z.string().min(1),

  /**
   * If true, this entry is a GDPR tombstone: the user requested deletion.
   * Tombstones propagate to all replicas and suppress re-creation.
   */
  tombstone: z.boolean().optional(),
});

export type MemoryEntry = z.infer<typeof MemoryEntrySchema>;

// ---------------------------------------------------------------------------
// Memory query
// ---------------------------------------------------------------------------

/**
 * Typed query against the memory store.
 *
 * At least one of (cap_urn, intent_class) must be provided.
 * Queries are always scoped to a specific user_did.
 */
export const MemoryQuerySchema = z
  .object({
    /** Required: the user whose memory to search. */
    user_did: z.string().regex(/^did:/),

    /** Filter by exact cap_urn. */
    cap_urn: z
      .string()
      .regex(/^urn:stoa:cap:/)
      .optional(),

    /** Filter by intent_class. Supports simple prefix glob: "schedule_*" */
    intent_class: z.string().optional(),

    /**
     * Filter by privacy class. Returns entries whose value_class matches this
     * pattern (exact or glob prefix, e.g. "PREF.*").
     */
    value_class: z.string().optional(),

    /** Return at most N entries. Defaults to 20. */
    limit: z.number().int().positive().max(200).default(20),

    /**
     * If true, include tombstoned (forgotten) entries.
     * Normally tombstones are hidden from results.
     */
    include_tombstones: z.boolean().default(false),
  })
  .refine(
    (q) => q.cap_urn !== undefined || q.intent_class !== undefined,
    "MemoryQuery must specify at least cap_urn or intent_class"
  );

export type MemoryQuery = z.infer<typeof MemoryQuerySchema>;

// ---------------------------------------------------------------------------
// Write request (validated before storage)
// ---------------------------------------------------------------------------

/**
 * Input shape for a memory write before encryption.
 * The caller provides the plaintext; crypto.ts handles encryption.
 */
export const MemoryWriteRequestSchema = z.object({
  user_did: z.string().regex(/^did:/),
  agent_did: z.string().regex(/^did:/),
  cap_urn: z.string().regex(/^urn:stoa:cap:/),
  intent_class: z.string().min(1).max(128),
  /** Arbitrary JSON-serialisable plaintext value. */
  value: z.unknown(),
  value_class: PrivacyClassSchema,
  consent_ref: z.string().min(1),
  expires_at: z.number().int().positive().optional(),
});

export type MemoryWriteRequest = z.infer<typeof MemoryWriteRequestSchema>;

// ---------------------------------------------------------------------------
// Forget request — user-signed deletion
// ---------------------------------------------------------------------------

export const ForgetRequestSchema = z.object({
  /** The user requesting deletion — must match user_did in entries. */
  user_did: z.string().regex(/^did:/),

  /** Scope: delete all entries for this user matching this query. */
  query: MemoryQuerySchema,

  /**
   * JWS compact serialisation signed by the user's key.
   * Payload: canonical JSON of { user_did, query, requested_at }.
   */
  user_sig: z.string().min(1),

  /** Unix timestamp when the forget was requested. */
  requested_at: z.number().int().positive(),
});

export type ForgetRequest = z.infer<typeof ForgetRequestSchema>;
