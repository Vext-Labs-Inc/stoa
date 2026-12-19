/**
 * Stoa Sandbox — snapshot serialisation.
 *
 * Snapshots are distributed as `.tar.gz` archives (zstd support added when
 * Node's native zstd lands in LTS). The archive contains a single
 * `snapshot.json` at root, matching the Snapshot schema.
 *
 * Format mirrors the daily-bundle layout from @stoa/graph so tooling
 * can treat snapshot archives and graph bundles uniformly.
 *
 * Archive structure:
 *   snapshot.tar.gz
 *     └── snapshot.json      (full Snapshot, JSON)
 *     └── manifest.json      (metadata: recorded_at, vendor_did, recording_count)
 */

import { createGzip, createGunzip } from "node:zlib";
import { createHash } from "node:crypto";
import { pipeline } from "node:stream/promises";
import { Writable, Readable } from "node:stream";
import { type Snapshot, SnapshotSchema } from "./types.js";

// ---------------------------------------------------------------------------
// PackOptions
// ---------------------------------------------------------------------------

export interface PackOptions {
  /**
   * Compression format.
   * "gz" — gzip (Node built-in, always available)
   * "zst" — zstd (future, requires Node >=22 with native zstd or external lib)
   * Defaults to "gz".
   */
  format?: "gz" | "zst";
}

// ---------------------------------------------------------------------------
// packSnapshot()
// ---------------------------------------------------------------------------

/**
 * Serialise a Snapshot to a gzip-compressed tar archive as a Buffer.
 *
 * The archive contains:
 *   - `snapshot.json`  — full Snapshot JSON
 *   - `manifest.json`  — lightweight metadata for quick indexing
 *
 * @param snapshot - A valid Snapshot object
 * @param opts     - Serialisation options
 * @returns        - Buffer containing the `.tar.gz` archive
 *
 * @example
 * ```ts
 * const buf = await packSnapshot(snapshot);
 * await fs.writeFile("calcom-2026-05-10.snapshot.tar.gz", buf);
 * ```
 */
export async function packSnapshot(
  snapshot: Snapshot,
  opts: PackOptions = {}
): Promise<Buffer> {
  const validated = SnapshotSchema.safeParse(snapshot);
  if (!validated.success) {
    throw new Error(
      `packSnapshot(): invalid Snapshot: ${validated.error.message}`
    );
  }

  const snapshotJson = JSON.stringify(validated.data, null, 2);
  const snapshotBytes = Buffer.from(snapshotJson, "utf8");

  const manifest = {
    stoa_format: "sandbox-snapshot",
    format_version: "1.0",
    vendor_did: snapshot.vendor_did,
    recorded_at: snapshot.recorded_at,
    recording_count: snapshot.recordings.length,
    cap_urn_pattern: snapshot.cap_urn_pattern,
    sha256: createHash("sha256").update(snapshotBytes).digest("hex"),
    packed_at: new Date().toISOString(),
  };

  const manifestJson = JSON.stringify(manifest, null, 2);

  // Build a minimal tar archive manually (no external tar dep needed for writing)
  const tarBuffer = buildTarBuffer([
    { name: "snapshot.json", data: snapshotBytes },
    { name: "manifest.json", data: Buffer.from(manifestJson, "utf8") },
  ]);

  if (opts.format === "zst") {
    // zstd not available in Node < 22 natively — fall back to gz with a note
    console.warn(
      "[stoa/sandbox] zstd format requested but not yet available in Node <22. " +
        "Falling back to gzip. Set format='gz' to suppress this warning."
    );
  }

  return gzipBuffer(tarBuffer);
}

// ---------------------------------------------------------------------------
// unpackSnapshot()
// ---------------------------------------------------------------------------

/**
 * Deserialise a Snapshot from a gzip-compressed tar archive Buffer.
 *
 * @param buf - Buffer from readFile() of a `.snapshot.tar.gz`
 * @returns   - Validated Snapshot object
 *
 * @example
 * ```ts
 * const buf = await fs.readFile("calcom-2026-05-10.snapshot.tar.gz");
 * const snapshot = await unpackSnapshot(buf);
 * ```
 */
export async function unpackSnapshot(buf: Buffer): Promise<Snapshot> {
  const tarBuffer = await gunzipBuffer(buf);
  const files = parseTarBuffer(tarBuffer);

  const snapshotFile = files.get("snapshot.json");
  if (!snapshotFile) {
    throw new Error(
      "unpackSnapshot(): archive does not contain snapshot.json"
    );
  }

  let raw: unknown;
  try {
    raw = JSON.parse(snapshotFile.toString("utf8"));
  } catch {
    throw new Error("unpackSnapshot(): snapshot.json is not valid JSON");
  }

  const parsed = SnapshotSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(
      `unpackSnapshot(): snapshot.json does not match Snapshot schema: ${parsed.error.message}`
    );
  }

  return parsed.data;
}

// ---------------------------------------------------------------------------
// Minimal tar implementation (POSIX ustar, write + read)
// ---------------------------------------------------------------------------

interface TarEntry {
  name: string;
  data: Buffer;
}

const BLOCK = 512;

function buildTarBuffer(entries: TarEntry[]): Buffer {
  const blocks: Buffer[] = [];

  for (const entry of entries) {
    const header = buildTarHeader(entry.name, entry.data.length);
    blocks.push(header);

    // Data blocks (padded to 512 bytes)
    const padded =
      Buffer.alloc(Math.ceil(entry.data.length / BLOCK) * BLOCK);
    entry.data.copy(padded);
    blocks.push(padded);
  }

  // End-of-archive: two 512-byte zero blocks
  blocks.push(Buffer.alloc(BLOCK * 2));

  return Buffer.concat(blocks);
}

function buildTarHeader(name: string, size: number): Buffer {
  const header = Buffer.alloc(BLOCK, 0);
  // name (100 bytes)
  header.write(name.slice(0, 100), 0, "ascii");
  // mode (8 bytes) — 0644
  header.write("0000644\0", 100, "ascii");
  // uid, gid (8 bytes each)
  header.write("0000000\0", 108, "ascii");
  header.write("0000000\0", 116, "ascii");
  // size (12 bytes, octal)
  header.write(size.toString(8).padStart(11, "0") + "\0", 124, "ascii");
  // mtime (12 bytes, octal)
  const mtime = Math.floor(Date.now() / 1000);
  header.write(mtime.toString(8).padStart(11, "0") + "\0", 136, "ascii");
  // type flag: '0' = regular file
  header.write("0", 156, "ascii");
  // magic
  header.write("ustar\0", 257, "ascii");
  header.write("00", 263, "ascii");

  // Compute checksum (sum of all bytes with checksum field = 8 spaces)
  header.fill(0x20, 148, 156); // fill checksum field with spaces
  let checksum = 0;
  for (let i = 0; i < BLOCK; i++) checksum += header[i] ?? 0;
  header.write(checksum.toString(8).padStart(6, "0") + "\0 ", 148, "ascii");

  return header;
}

function parseTarBuffer(buf: Buffer): Map<string, Buffer> {
  const files = new Map<string, Buffer>();
  let offset = 0;

  while (offset + BLOCK <= buf.length) {
    // Check for end-of-archive (two zero blocks)
    if (isZeroBlock(buf, offset)) break;

    const name = buf.toString("ascii", offset, offset + 100).replace(/\0/g, "");
    const sizeOctal = buf.toString("ascii", offset + 124, offset + 136).replace(/\0/g, "").trim();
    const size = parseInt(sizeOctal, 8);

    if (!name || isNaN(size)) {
      offset += BLOCK;
      continue;
    }

    const dataStart = offset + BLOCK;
    const dataEnd = dataStart + size;
    const data = buf.slice(dataStart, dataEnd);
    files.set(name, data);

    const paddedSize = Math.ceil(size / BLOCK) * BLOCK;
    offset = dataStart + paddedSize;
  }

  return files;
}

function isZeroBlock(buf: Buffer, offset: number): boolean {
  for (let i = offset; i < offset + BLOCK && i < buf.length; i++) {
    if ((buf[i] ?? 0) !== 0) return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// gzip helpers
// ---------------------------------------------------------------------------

async function gzipBuffer(buf: Buffer): Promise<Buffer> {
  const chunks: Buffer[] = [];
  const dest = new Writable({
    write(chunk: Buffer, _enc, cb) {
      chunks.push(chunk);
      cb();
    },
  });
  await pipeline(Readable.from(buf), createGzip(), dest);
  return Buffer.concat(chunks);
}

async function gunzipBuffer(buf: Buffer): Promise<Buffer> {
  const chunks: Buffer[] = [];
  const dest = new Writable({
    write(chunk: Buffer, _enc, cb) {
      chunks.push(chunk);
      cb();
    },
  });
  await pipeline(Readable.from(buf), createGunzip(), dest);
  return Buffer.concat(chunks);
}
