/**
 * Stoa Knowledge — fetch knowledge artifacts.
 *
 * Retrieves a knowledge artifact for a capability URN from:
 * 1. The in-process cache (fastest).
 * 2. A registered manifest map (for test and offline use).
 * 3. The vendor's manifest URL (HTTP fetch in production).
 * 4. The Stoa foundation knowledge mirror as a fallback.
 *
 * In v0 the HTTP fetch and mirror fallback are stubs. The important
 * design is the interface: callers never hard-code URLs.
 */

import type { KnowledgeArtifact } from "./types.js";
import { KnowledgeArtifactSchema } from "./types.js";

// ---------------------------------------------------------------------------
// In-process cache
// ---------------------------------------------------------------------------

const _cache: Map<string, KnowledgeArtifact> = new Map();

/** Clear the fetch cache (for testing). */
export function _clearCache(): void {
  _cache.clear();
}

// ---------------------------------------------------------------------------
// Registered manifest map (for offline / test use)
// ---------------------------------------------------------------------------

/**
 * A manifest map is a flat map from cap_urn → KnowledgeArtifact.
 * Register one with registerManifest() to make fetch() work without HTTP.
 */
const _manifests: Map<string, KnowledgeArtifact> = new Map();

/**
 * Register a knowledge artifact directly (no HTTP required).
 * Useful for testing and for vendors shipping artifacts in their SDK.
 *
 * @param artifact - The knowledge artifact to register
 */
export function registerArtifact(artifact: KnowledgeArtifact): void {
  const parsed = KnowledgeArtifactSchema.safeParse(artifact);
  if (!parsed.success) {
    throw new Error(`Invalid KnowledgeArtifact: ${parsed.error.message}`);
  }
  _manifests.set(parsed.data.cap_urn, parsed.data);
  // Also populate cache
  _cache.set(parsed.data.cap_urn, parsed.data);
}

/**
 * Register multiple artifacts at once (e.g. from a vendor SDK bundle).
 */
export function registerManifest(artifacts: KnowledgeArtifact[]): void {
  for (const artifact of artifacts) {
    registerArtifact(artifact);
  }
}

// ---------------------------------------------------------------------------
// Fetch
// ---------------------------------------------------------------------------

export interface FetchOptions {
  /**
   * If true, bypass the in-process cache and force a fresh fetch.
   * @default false
   */
  fresh?: boolean;

  /**
   * Timeout for HTTP fetches in milliseconds.
   * @default 5000
   */
  timeoutMs?: number;
}

/**
 * Fetch the knowledge artifact for a capability URN.
 *
 * Resolution order:
 * 1. In-process cache (unless fresh: true)
 * 2. Registered manifest map
 * 3. HTTP fetch from vendor manifest (stub in v0)
 * 4. Foundation mirror fallback (stub in v0)
 *
 * @param cap_urn - The capability URN to look up
 * @param opts    - Fetch options
 * @returns The knowledge artifact, or null if not found
 */
export async function fetchArtifact(
  cap_urn: string,
  opts: FetchOptions = {}
): Promise<KnowledgeArtifact | null> {
  const { fresh = false } = opts;

  // 1. Cache
  if (!fresh) {
    const cached = _cache.get(cap_urn);
    if (cached !== undefined) return cached;
  }

  // 2. Registered manifest
  const registered = _manifests.get(cap_urn);
  if (registered !== undefined) {
    _cache.set(cap_urn, registered);
    return registered;
  }

  // 3. HTTP fetch from vendor manifest (v0 stub)
  // In production: resolve cap_urn → vendor DID document → knowledge_url field
  // then GET that URL and validate the returned JSON.
  const fromHttp = await _fetchFromVendorManifest(cap_urn, opts.timeoutMs ?? 5000);
  if (fromHttp !== null) {
    _cache.set(cap_urn, fromHttp);
    return fromHttp;
  }

  // 4. Foundation mirror fallback (v0 stub)
  const fromMirror = await _fetchFromFoundationMirror(cap_urn);
  if (fromMirror !== null) {
    _cache.set(cap_urn, fromMirror);
    return fromMirror;
  }

  return null;
}

// ---------------------------------------------------------------------------
// HTTP stubs (v0)
// ---------------------------------------------------------------------------

async function _fetchFromVendorManifest(
  cap_urn: string,
  _timeoutMs: number
): Promise<KnowledgeArtifact | null> {
  // v0 stub — production implementation:
  //   1. Parse cap_urn to extract vendor domain
  //   2. Resolve vendor DID document
  //   3. Read .service[type=StoaKnowledge].serviceEndpoint
  //   4. GET <endpoint>/knowledge/<cap_urn>
  //   5. Validate with KnowledgeArtifactSchema
  //   6. Verify sig against vendor's public key
  console.debug(`[stoa-knowledge] v0 stub: no HTTP fetch for ${cap_urn}`);
  return null;
}

async function _fetchFromFoundationMirror(
  cap_urn: string
): Promise<KnowledgeArtifact | null> {
  // v0 stub — production implementation:
  //   GET https://knowledge.stoa.dev/caps/<encoded_cap_urn>/artifact.json
  console.debug(`[stoa-knowledge] v0 stub: no mirror fetch for ${cap_urn}`);
  return null;
}
