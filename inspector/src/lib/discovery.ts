/**
 * Stoa Inspector — discovery helpers.
 *
 * Fetches /.well-known/stoa.json from the host root of a given endpoint URL.
 * Also fetches the cap manifest if manifest_url is declared.
 */

import { StoaDiscoveryDocSchema, CapabilityEntrySchema } from "./types.js";
import type { StoaDiscoveryDoc, CapabilityEntry } from "./types.js";
import { z } from "zod";

const CapManifestSchema = z.object({
  capabilities: z.array(CapabilityEntrySchema),
  version: z.string().optional(),
});

/**
 * Derive the host root from any Stoa endpoint URL.
 * "https://api.example.com/v1/cap" -> "https://api.example.com"
 */
export function hostRoot(endpointUrl: string): string {
  try {
    const u = new URL(endpointUrl);
    return `${u.protocol}//${u.host}`;
  } catch {
    return endpointUrl.replace(/\/v1\/.*$/, "");
  }
}

/**
 * Fetch and parse /.well-known/stoa.json.
 * Returns the parsed document or throws with a descriptive error.
 */
export async function fetchDiscovery(
  endpointUrl: string,
  signal?: AbortSignal
): Promise<StoaDiscoveryDoc> {
  const root = hostRoot(endpointUrl);
  const url = `${root}/.well-known/stoa.json`;

  const res = await fetch(url, { signal });
  if (!res.ok) {
    throw new Error(`GET ${url} returned HTTP ${res.status}`);
  }

  const raw = await res.json();
  const parsed = StoaDiscoveryDocSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(
      `Discovery document failed schema validation: ${parsed.error.message}`
    );
  }
  return parsed.data;
}

/**
 * Fetch the cap manifest from manifest_url if declared.
 * Returns an empty array when manifest_url is absent.
 */
export async function fetchManifest(
  discovery: StoaDiscoveryDoc,
  signal?: AbortSignal
): Promise<CapabilityEntry[]> {
  if (!discovery.manifest_url) return [];

  const res = await fetch(discovery.manifest_url, { signal });
  if (!res.ok) {
    throw new Error(
      `GET ${discovery.manifest_url} returned HTTP ${res.status}`
    );
  }

  const raw = await res.json();

  // Manifest may be { capabilities: [...] } or a bare array.
  if (Array.isArray(raw)) {
    const parsed = z.array(CapabilityEntrySchema).safeParse(raw);
    if (!parsed.success) throw new Error(`Manifest parse error: ${parsed.error.message}`);
    return parsed.data;
  }

  const parsed = CapManifestSchema.safeParse(raw);
  if (!parsed.success) throw new Error(`Manifest parse error: ${parsed.error.message}`);
  return parsed.data.capabilities;
}

/**
 * Full connect: fetch discovery + manifest in one call.
 */
export async function connect(endpointUrl: string): Promise<{
  discovery: StoaDiscoveryDoc;
  capabilities: CapabilityEntry[];
}> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);

  try {
    const discovery = await fetchDiscovery(endpointUrl, controller.signal);
    const capabilities = await fetchManifest(discovery, controller.signal);
    return { discovery, capabilities };
  } finally {
    clearTimeout(timer);
  }
}
