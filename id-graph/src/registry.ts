/**
 * Stoa Identity Graph — registry.
 *
 * Provides read, register, and migrate operations against the canonical
 * foundation identity registry at registry.stoa.foundation.
 *
 * v0: in-memory store. Production backend: append-only log anchored
 *     to the Stoa Foundation's DID document, with daily Merkle roots.
 *
 * The registry is the single source of truth for:
 *   - Agent DID → current hive mapping
 *   - Migration history (ordered list of HiveRefs)
 *   - Agent metadata
 *
 * All writes require a valid hive signing key (the current hive co-authorises
 * registrations and migrations).
 */

import {
  type AgentIdentity,
  type MigrationAttestation,
  AgentIdentitySchema,
} from "./types.js";

// ---------------------------------------------------------------------------
// In-memory registry store (v0 stub)
// ---------------------------------------------------------------------------

const _registry = new Map<string, AgentIdentity>();

// ---------------------------------------------------------------------------
// Public interfaces
// ---------------------------------------------------------------------------

export interface RegisterOptions {
  /**
   * JWS compact signature from the registering hive covering the identity record.
   * v0: not cryptographically verified — placeholder for production.
   */
  hive_sig?: string;
}

export interface MigrateOptions {
  /**
   * The fully-formed MigrationAttestation.
   * Must have been co-signed by both from_hive and to_hive before calling migrate().
   */
  attestation: MigrationAttestation;
}

// ---------------------------------------------------------------------------
// read()
// ---------------------------------------------------------------------------

/**
 * Read the full AgentIdentity for a DID.
 *
 * In production: fetches from registry.stoa.foundation/v1/agents/<did>
 * with a fallback to the DID document at did:stoa:agent:<name>.
 *
 * @param agent_did - The agent's DID (pattern: "did:stoa:agent:<name>")
 * @returns         - The current AgentIdentity
 * @throws          - If the agent is not registered
 *
 * @example
 * ```ts
 * const identity = await read("did:stoa:agent:cyber-7");
 * console.log(identity.current_hive); // did:web:hive.vext.ai
 * ```
 */
export async function read(agent_did: string): Promise<AgentIdentity> {
  const identity = _registry.get(agent_did);
  if (!identity) {
    throw new Error(
      `Agent not registered: ${agent_did}. ` +
        "Call register() first or check the foundation registry."
    );
  }
  return identity;
}

// ---------------------------------------------------------------------------
// register()
// ---------------------------------------------------------------------------

/**
 * Register a new agent identity with the foundation registry.
 *
 * Must be called by the agent's initial (originating) hive.
 * The hive_sig in options is verified against the hive's DID key in production.
 *
 * @param identity - The initial AgentIdentity to register
 * @param opts     - Registration options including hive signature
 * @returns        - The registered AgentIdentity (validated)
 * @throws         - If the DID is already registered or the identity is invalid
 *
 * @example
 * ```ts
 * const identity = await register({
 *   did: "did:stoa:agent:cyber-7",
 *   current_hive: "did:web:hive.vext.ai",
 *   previous_hives: [],
 *   created_at: new Date().toISOString(),
 *   version: 1,
 *   metadata: { name: "cyber-7", role: "penetration-testing", model_class: "theron-cyber-v71a" },
 * });
 * ```
 */
export async function register(
  identity: Omit<AgentIdentity, "version"> & { version?: number },
  opts: RegisterOptions = {}
): Promise<AgentIdentity> {
  // Check for duplicate registration
  if (_registry.has(identity.did)) {
    throw new Error(
      `Agent already registered: ${identity.did}. ` +
        "To update metadata, use a migration. To register a new agent, use a unique DID."
    );
  }

  // Validate and set defaults
  const toRegister: AgentIdentity = {
    ...identity,
    version: identity.version ?? 1,
  };

  const parsed = AgentIdentitySchema.safeParse(toRegister);
  if (!parsed.success) {
    throw new Error(
      `register(): invalid AgentIdentity: ${parsed.error.message}`
    );
  }

  // v0: log hive_sig presence but don't verify
  if (opts.hive_sig) {
    // Production: verify JWS signature from current_hive DID key
    // For now, we trust it is present
    void opts.hive_sig;
  }

  _registry.set(parsed.data.did, parsed.data);
  return parsed.data;
}

// ---------------------------------------------------------------------------
// migrate()
// ---------------------------------------------------------------------------

/**
 * Register a hive migration for an existing agent.
 *
 * The attestation must be co-signed by both from_hive and to_hive.
 * After migration:
 *   - `current_hive` is updated to `to_hive`
 *   - The old hive entry is added to `previous_hives` with a `left_at` timestamp
 *   - `version` is incremented
 *
 * @param agent_did - The DID of the agent migrating
 * @param opts      - Migration options including the co-signed attestation
 * @returns         - Updated AgentIdentity
 * @throws          - If the agent is not registered, or attestation is invalid
 *
 * @example
 * ```ts
 * const updated = await migrate("did:stoa:agent:cyber-7", { attestation });
 * console.log(updated.current_hive); // did:web:apps.openai.com
 * console.log(updated.previous_hives.length); // 1
 * ```
 */
export async function migrate(
  agent_did: string,
  opts: MigrateOptions
): Promise<AgentIdentity> {
  const existing = await read(agent_did);
  const { attestation } = opts;

  // Validate attestation references match the current state
  if (attestation.agent_did !== agent_did) {
    throw new Error(
      `migrate(): attestation.agent_did (${attestation.agent_did}) ` +
        `does not match agent_did (${agent_did})`
    );
  }

  if (attestation.from_hive !== existing.current_hive) {
    throw new Error(
      `migrate(): attestation.from_hive (${attestation.from_hive}) ` +
        `does not match current_hive (${existing.current_hive})`
    );
  }

  if (!attestation.accepted_by_to_hive) {
    throw new Error(
      `migrate(): attestation has no to_hive co-signature. ` +
        "The to_hive must sign before migration can be registered."
    );
  }

  const effectiveAt = attestation.effective_at;

  // Build updated identity
  const updatedPreviousHives = [
    ...existing.previous_hives,
    {
      hive_did: existing.current_hive,
      joined_at:
        existing.previous_hives.length > 0
          ? (existing.previous_hives[existing.previous_hives.length - 1]
              ?.left_at ?? existing.created_at)
          : existing.created_at,
      left_at: effectiveAt,
    },
  ];

  const updated: AgentIdentity = {
    ...existing,
    current_hive: attestation.to_hive,
    previous_hives: updatedPreviousHives,
    version: existing.version + 1,
  };

  const parsed = AgentIdentitySchema.safeParse(updated);
  if (!parsed.success) {
    throw new Error(
      `migrate(): produced invalid AgentIdentity after migration: ${parsed.error.message}`
    );
  }

  _registry.set(agent_did, parsed.data);
  return parsed.data;
}

// ---------------------------------------------------------------------------
// Test helpers (not exported from index.ts)
// ---------------------------------------------------------------------------

/** Clear the in-memory registry (for tests only). */
export function _clearRegistry(): void {
  _registry.clear();
}

/** Seed the registry directly (for tests only). */
export function _seedRegistry(identity: AgentIdentity): void {
  _registry.set(identity.did, identity);
}
