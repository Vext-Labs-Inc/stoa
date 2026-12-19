/**
 * adapters/hubspot/handler.ts
 *
 * Auto-generated handler stubs for hubspot adapter.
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

export async function hubspot_contacts_create(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.hubapi.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.HUBSPOT_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:hubspot.contacts.create@1.0.0", input });
}

export async function hubspot_contacts_get(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.hubapi.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.HUBSPOT_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:hubspot.contacts.get@1.0.0", input });
}

export async function hubspot_contacts_update(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.hubapi.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.HUBSPOT_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:hubspot.contacts.update@1.0.0", input });
}

export async function hubspot_contacts_delete(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.hubapi.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.HUBSPOT_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:hubspot.contacts.delete@1.0.0", input });
}

export async function hubspot_companies_create(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.hubapi.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.HUBSPOT_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:hubspot.companies.create@1.0.0", input });
}

export async function hubspot_companies_get(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.hubapi.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.HUBSPOT_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:hubspot.companies.get@1.0.0", input });
}

export async function hubspot_companies_update(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.hubapi.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.HUBSPOT_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:hubspot.companies.update@1.0.0", input });
}

export async function hubspot_companies_delete(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.hubapi.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.HUBSPOT_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:hubspot.companies.delete@1.0.0", input });
}

export async function hubspot_deals_create(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.hubapi.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.HUBSPOT_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:hubspot.deals.create@1.0.0", input });
}

export async function hubspot_deals_update(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.hubapi.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.HUBSPOT_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:hubspot.deals.update@1.0.0", input });
}

export async function hubspot_deals_delete(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.hubapi.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.HUBSPOT_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:hubspot.deals.delete@1.0.0", input });
}

export async function hubspot_search_query(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.hubapi.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.HUBSPOT_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:hubspot.search.query@1.0.0", input });
}

// ---------------------------------------------------------------------------
// Registry — maps URN → handler function
// ---------------------------------------------------------------------------

export const ADAPTER_REGISTRY: Record<string, AdapterFn> = {
  "urn:stoa:cap:hubspot.contacts.create@1.0.0": hubspot_contacts_create,
  // Version-less fallback
  "urn:stoa:cap:hubspot.contacts.create": hubspot_contacts_create,
  "urn:stoa:cap:hubspot.contacts.get@1.0.0": hubspot_contacts_get,
  // Version-less fallback
  "urn:stoa:cap:hubspot.contacts.get": hubspot_contacts_get,
  "urn:stoa:cap:hubspot.contacts.update@1.0.0": hubspot_contacts_update,
  // Version-less fallback
  "urn:stoa:cap:hubspot.contacts.update": hubspot_contacts_update,
  "urn:stoa:cap:hubspot.contacts.delete@1.0.0": hubspot_contacts_delete,
  // Version-less fallback
  "urn:stoa:cap:hubspot.contacts.delete": hubspot_contacts_delete,
  "urn:stoa:cap:hubspot.companies.create@1.0.0": hubspot_companies_create,
  // Version-less fallback
  "urn:stoa:cap:hubspot.companies.create": hubspot_companies_create,
  "urn:stoa:cap:hubspot.companies.get@1.0.0": hubspot_companies_get,
  // Version-less fallback
  "urn:stoa:cap:hubspot.companies.get": hubspot_companies_get,
  "urn:stoa:cap:hubspot.companies.update@1.0.0": hubspot_companies_update,
  // Version-less fallback
  "urn:stoa:cap:hubspot.companies.update": hubspot_companies_update,
  "urn:stoa:cap:hubspot.companies.delete@1.0.0": hubspot_companies_delete,
  // Version-less fallback
  "urn:stoa:cap:hubspot.companies.delete": hubspot_companies_delete,
  "urn:stoa:cap:hubspot.deals.create@1.0.0": hubspot_deals_create,
  // Version-less fallback
  "urn:stoa:cap:hubspot.deals.create": hubspot_deals_create,
  "urn:stoa:cap:hubspot.deals.update@1.0.0": hubspot_deals_update,
  // Version-less fallback
  "urn:stoa:cap:hubspot.deals.update": hubspot_deals_update,
  "urn:stoa:cap:hubspot.deals.delete@1.0.0": hubspot_deals_delete,
  // Version-less fallback
  "urn:stoa:cap:hubspot.deals.delete": hubspot_deals_delete,
  "urn:stoa:cap:hubspot.search.query@1.0.0": hubspot_search_query,
  // Version-less fallback
  "urn:stoa:cap:hubspot.search.query": hubspot_search_query,
};
