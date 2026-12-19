/**
 * Stoa Memory — MemoryStore interface + in-memory implementation.
 *
 * The store interface is implementation-agnostic: the in-memory impl ships
 * here for testing and local development. Production impls (Postgres,
 * Cloudflare Durable Objects, IPFS/Ceramic) ship in v0.3.
 *
 * All store methods accept and return MemoryEntry objects. Encryption and
 * consent verification happen in api.ts before the store is called.
 */

import type { MemoryEntry, MemoryQuery } from "./types.js";

// ---------------------------------------------------------------------------
// Store interface
// ---------------------------------------------------------------------------

/**
 * Pluggable storage backend for Stoa memory entries.
 *
 * Implementations must:
 * 1. Persist tombstones permanently (they must not be garbage-collected).
 * 2. Respect the `tombstone` flag when filtering results.
 * 3. Treat the `key` field as a natural deduplication key within
 *    (user_did, cap_urn, intent_class) — a write with an existing key
 *    should update the entry rather than create a duplicate.
 */
export interface MemoryStore {
  /**
   * Persist a memory entry.
   * If an entry with the same `key` exists, it is replaced (upsert semantics).
   */
  upsert(entry: MemoryEntry): Promise<void>;

  /**
   * Query entries matching the given criteria.
   * Results are ordered by created_at descending (most recent first).
   * Tombstoned entries are excluded unless query.include_tombstones is true.
   */
  query(q: MemoryQuery): Promise<MemoryEntry[]>;

  /**
   * Mark entries matching the query as tombstoned.
   * Returns the number of entries affected.
   */
  tombstone(q: MemoryQuery): Promise<number>;

  /**
   * Hard-delete entries matching the query.
   * Only callable from forget() after a user-signed request.
   * Tombstone entries must still be written BEFORE calling purge().
   */
  purge(q: MemoryQuery): Promise<number>;

  /**
   * Return the total number of entries (including tombstones) for a user.
   * Used for quota enforcement.
   */
  count(user_did: string): Promise<number>;
}

// ---------------------------------------------------------------------------
// In-memory implementation (v0 — local dev and testing)
// ---------------------------------------------------------------------------

/**
 * MemoryStore backed by a plain JavaScript Map.
 *
 * Not durable across process restarts. For production, replace with the
 * Postgres or Cloudflare DO adapter (v0.3).
 */
export class InMemoryStore implements MemoryStore {
  /**
   * Primary store keyed by entry.key (content-address deduplication).
   * A single entry may be indexed under multiple keys but the canonical
   * index is entry.key → entry.
   */
  private readonly _entries: Map<string, MemoryEntry> = new Map();

  async upsert(entry: MemoryEntry): Promise<void> {
    this._entries.set(entry.key, entry);
  }

  async query(q: MemoryQuery): Promise<MemoryEntry[]> {
    const now = Math.floor(Date.now() / 1000);
    const results: MemoryEntry[] = [];

    for (const entry of this._entries.values()) {
      // Scope to user
      if (entry.user_did !== q.user_did) continue;

      // Exclude tombstones unless explicitly requested
      if (entry.tombstone === true && !q.include_tombstones) continue;

      // Exclude expired entries
      if (entry.expires_at !== undefined && entry.expires_at < now) continue;

      // Filter by cap_urn
      if (q.cap_urn !== undefined && entry.cap_urn !== q.cap_urn) continue;

      // Filter by intent_class (support trailing-* glob)
      if (q.intent_class !== undefined) {
        if (!_matchGlob(entry.intent_class, q.intent_class)) continue;
      }

      // Filter by value_class (support trailing-* glob)
      if (q.value_class !== undefined) {
        if (!_matchGlob(entry.value_class, q.value_class)) continue;
      }

      results.push(entry);
    }

    // Sort by created_at descending
    results.sort((a, b) => b.created_at - a.created_at);

    return results.slice(0, q.limit);
  }

  async tombstone(q: MemoryQuery): Promise<number> {
    const matching = await this.query({ ...q, include_tombstones: false });
    const now = Math.floor(Date.now() / 1000);

    for (const entry of matching) {
      this._entries.set(entry.key, {
        ...entry,
        tombstone: true,
        // Update ts to tombstone time so replicas can detect the change
        ts: now,
      });
    }

    return matching.length;
  }

  async purge(q: MemoryQuery): Promise<number> {
    // Fetch including tombstones so we can purge everything
    const matching = await this.query({ ...q, include_tombstones: true });
    for (const entry of matching) {
      this._entries.delete(entry.key);
    }
    return matching.length;
  }

  async count(user_did: string): Promise<number> {
    let n = 0;
    for (const entry of this._entries.values()) {
      if (entry.user_did === user_did) n++;
    }
    return n;
  }

  /** Expose all entries (for testing only). */
  _all(): MemoryEntry[] {
    return Array.from(this._entries.values());
  }

  /** Clear the store (for testing only). */
  _clear(): void {
    this._entries.clear();
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Match a string against a simple glob pattern.
 * Only trailing '*' wildcards are supported: "schedule_*" matches anything
 * starting with "schedule_". Exact strings are matched exactly.
 */
function _matchGlob(value: string, pattern: string): boolean {
  if (pattern.endsWith("*")) {
    return value.startsWith(pattern.slice(0, -1));
  }
  return value === pattern;
}

// ---------------------------------------------------------------------------
// Default singleton store (swappable at runtime)
// ---------------------------------------------------------------------------

let _defaultStore: MemoryStore = new InMemoryStore();

/** Get the currently configured default store. */
export function getDefaultStore(): MemoryStore {
  return _defaultStore;
}

/** Replace the default store (e.g. swap in a Postgres adapter). */
export function setDefaultStore(store: MemoryStore): void {
  _defaultStore = store;
}
