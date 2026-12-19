/**
 * adapters/resend/handler.ts
 *
 * Auto-generated handler stubs for resend adapter.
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

export async function resend_emails_send(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.resend.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:resend.emails.send@1.0.0", input });
}

export async function resend_emails_get(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.resend.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:resend.emails.get@1.0.0", input });
}

export async function resend_audiences_create(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.resend.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:resend.audiences.create@1.0.0", input });
}

export async function resend_contacts_create(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.resend.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:resend.contacts.create@1.0.0", input });
}

export async function resend_domains_list(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.resend.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:resend.domains.list@1.0.0", input });
}

// ---------------------------------------------------------------------------
// Registry — maps URN → handler function
// ---------------------------------------------------------------------------

export const ADAPTER_REGISTRY: Record<string, AdapterFn> = {
  "urn:stoa:cap:resend.emails.send@1.0.0": resend_emails_send,
  // Version-less fallback
  "urn:stoa:cap:resend.emails.send": resend_emails_send,
  "urn:stoa:cap:resend.emails.get@1.0.0": resend_emails_get,
  // Version-less fallback
  "urn:stoa:cap:resend.emails.get": resend_emails_get,
  "urn:stoa:cap:resend.audiences.create@1.0.0": resend_audiences_create,
  // Version-less fallback
  "urn:stoa:cap:resend.audiences.create": resend_audiences_create,
  "urn:stoa:cap:resend.contacts.create@1.0.0": resend_contacts_create,
  // Version-less fallback
  "urn:stoa:cap:resend.contacts.create": resend_contacts_create,
  "urn:stoa:cap:resend.domains.list@1.0.0": resend_domains_list,
  // Version-less fallback
  "urn:stoa:cap:resend.domains.list": resend_domains_list,
};
