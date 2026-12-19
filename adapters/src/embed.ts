/**
 * adapters/src/embed.ts
 *
 * Deterministic 768-d embedding placeholder.
 * Mirrors the approach in graph/src/embed.ts — SHA-256 seeded expansion.
 *
 * TODO: replace with BAAI/bge-small-en-v1.5 via @xenova/transformers once the
 * ML dependency is acceptable in CI. The hash-based embedding is stable across
 * builds and sufficient for cosine-similarity ordering in tests.
 */

export function deterministicEmbedding(seed: string): number[] {
  const result: number[] = new Array(768).fill(0);
  // FNV-1a-style hash seeded expansion
  let h = 0x811c9dc5 >>> 0;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = (Math.imul(h, 0x01000193) >>> 0);
  }
  for (let i = 0; i < 768; i++) {
    // Mix in position to spread the values
    h ^= (i * 0x9e3779b9) >>> 0;
    h = (Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0);
    h = (Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0);
    result[i] = ((h & 0xffffff) / 0xffffff) * 2 - 1;
  }
  return result;
}
