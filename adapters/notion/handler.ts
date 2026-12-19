/**
 * adapters/notion/handler.ts
 *
 * Auto-generated handler stubs for notion adapter.
 * Each function builds the correct Stoa wire envelope but makes NO real API call.
 * Replace the TODO sections with real undici fetch calls once vendor keys are configured.
 *
 * Shape matches edge/src/adapters/index.ts AdapterFn.
 */

import { request } from "undici";

export interface AdapterResult {
  ok: boolean;
  output?: Record<string, unknown>;
  inputHash?: string;
  outputHash?: string;
  error?: {
    code: string;
    message: string;
    remediation: { hint: string; retry_after_ms: number | null };
  };
}

export type AdapterFn = (input: Record<string, unknown>) => Promise<AdapterResult>;

// ---------------------------------------------------------------------------
// Stub helpers
// ---------------------------------------------------------------------------

function stubOk(output: Record<string, unknown>): AdapterResult {
  return { ok: true, output, inputHash: "stub", outputHash: "stub" };
}

// ---------------------------------------------------------------------------
// Per-capability handlers
// ---------------------------------------------------------------------------

export async function notion_pages_create(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.notion.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.NOTION_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:notion.pages.create@1.0.0", input });
}

export async function notion_pages_update(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.notion.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.NOTION_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:notion.pages.update@1.0.0", input });
}

export async function notion_pages_retrieve(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.notion.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.NOTION_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:notion.pages.retrieve@1.0.0", input });
}

export async function notion_pages_delete(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.notion.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.NOTION_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:notion.pages.delete@1.0.0", input });
}

export async function notion_databases_query(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.notion.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.NOTION_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:notion.databases.query@1.0.0", input });
}

export async function notion_databases_retrieve(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.notion.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.NOTION_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:notion.databases.retrieve@1.0.0", input });
}

export async function notion_blocks_append(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.notion.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.NOTION_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:notion.blocks.append@1.0.0", input });
}

export async function notion_search_query(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.notion.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.NOTION_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:notion.search.query@1.0.0", input });
}

// ---------------------------------------------------------------------------
// Registry — maps URN → handler function
// ---------------------------------------------------------------------------

export const ADAPTER_REGISTRY: Record<string, AdapterFn> = {
  "urn:stoa:cap:notion.pages.create@1.0.0": notion_pages_create,
  // Version-less fallback
  "urn:stoa:cap:notion.pages.create": notion_pages_create,
  "urn:stoa:cap:notion.pages.update@1.0.0": notion_pages_update,
  // Version-less fallback
  "urn:stoa:cap:notion.pages.update": notion_pages_update,
  "urn:stoa:cap:notion.pages.retrieve@1.0.0": notion_pages_retrieve,
  // Version-less fallback
  "urn:stoa:cap:notion.pages.retrieve": notion_pages_retrieve,
  "urn:stoa:cap:notion.pages.delete@1.0.0": notion_pages_delete,
  // Version-less fallback
  "urn:stoa:cap:notion.pages.delete": notion_pages_delete,
  "urn:stoa:cap:notion.databases.query@1.0.0": notion_databases_query,
  // Version-less fallback
  "urn:stoa:cap:notion.databases.query": notion_databases_query,
  "urn:stoa:cap:notion.databases.retrieve@1.0.0": notion_databases_retrieve,
  // Version-less fallback
  "urn:stoa:cap:notion.databases.retrieve": notion_databases_retrieve,
  "urn:stoa:cap:notion.blocks.append@1.0.0": notion_blocks_append,
  // Version-less fallback
  "urn:stoa:cap:notion.blocks.append": notion_blocks_append,
  "urn:stoa:cap:notion.search.query@1.0.0": notion_search_query,
  // Version-less fallback
  "urn:stoa:cap:notion.search.query": notion_search_query,
};
