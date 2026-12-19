/**
 * adapters/stripe/handler.ts
 *
 * Auto-generated handler stubs for stripe adapter.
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

export async function stripe_account_get(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.stripe.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.STRIPE_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:stripe.account.get@20260422.0.0", input });
}

export async function stripe_account_links_post(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.stripe.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.STRIPE_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:stripe.account_links.post@20260422.0.0", input });
}

export async function stripe_account_sessions_post(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.stripe.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.STRIPE_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:stripe.account_sessions.post@20260422.0.0", input });
}

export async function stripe_accounts_get(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.stripe.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.STRIPE_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:stripe.accounts.get@20260422.0.0", input });
}

export async function stripe_accounts_post(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.stripe.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.STRIPE_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:stripe.accounts.post@20260422.0.0", input });
}

export async function stripe_accounts_delete(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.stripe.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.STRIPE_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:stripe.accounts.delete@20260422.0.0", input });
}

export async function stripe_bank_accounts_post(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.stripe.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.STRIPE_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:stripe.bank_accounts.post@20260422.0.0", input });
}

export async function stripe_bank_accounts_get(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.stripe.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.STRIPE_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:stripe.bank_accounts.get@20260422.0.0", input });
}

export async function stripe_bank_accounts_delete(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.stripe.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.STRIPE_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:stripe.bank_accounts.delete@20260422.0.0", input });
}

export async function stripe_capabilities_get(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.stripe.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.STRIPE_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:stripe.capabilities.get@20260422.0.0", input });
}

export async function stripe_capabilities_post(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.stripe.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.STRIPE_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:stripe.capabilities.post@20260422.0.0", input });
}

export async function stripe_external_accounts_get(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.stripe.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.STRIPE_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:stripe.external_accounts.get@20260422.0.0", input });
}

export async function stripe_external_accounts_post(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.stripe.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.STRIPE_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:stripe.external_accounts.post@20260422.0.0", input });
}

export async function stripe_external_accounts_delete(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.stripe.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.STRIPE_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:stripe.external_accounts.delete@20260422.0.0", input });
}

export async function stripe_login_links_post(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.stripe.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.STRIPE_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:stripe.login_links.post@20260422.0.0", input });
}

export async function stripe_people_get(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.stripe.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.STRIPE_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:stripe.people.get@20260422.0.0", input });
}

export async function stripe_people_post(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.stripe.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.STRIPE_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:stripe.people.post@20260422.0.0", input });
}

export async function stripe_people_delete(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.stripe.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.STRIPE_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:stripe.people.delete@20260422.0.0", input });
}

export async function stripe_persons_get(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.stripe.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.STRIPE_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:stripe.persons.get@20260422.0.0", input });
}

export async function stripe_persons_post(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.stripe.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.STRIPE_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:stripe.persons.post@20260422.0.0", input });
}

export async function stripe_persons_delete(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.stripe.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.STRIPE_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:stripe.persons.delete@20260422.0.0", input });
}

export async function stripe_reject_post(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.stripe.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.STRIPE_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:stripe.reject.post@20260422.0.0", input });
}

export async function stripe_domains_get(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.stripe.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.STRIPE_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:stripe.domains.get@20260422.0.0", input });
}

export async function stripe_domains_post(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.stripe.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.STRIPE_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:stripe.domains.post@20260422.0.0", input });
}

export async function stripe_domains_delete(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.stripe.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.STRIPE_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:stripe.domains.delete@20260422.0.0", input });
}

// ---------------------------------------------------------------------------
// Registry — maps URN → handler function
// ---------------------------------------------------------------------------

export const ADAPTER_REGISTRY: Record<string, AdapterFn> = {
  "urn:stoa:cap:stripe.account.get@20260422.0.0": stripe_account_get,
  // Version-less fallback
  "urn:stoa:cap:stripe.account.get": stripe_account_get,
  "urn:stoa:cap:stripe.account_links.post@20260422.0.0": stripe_account_links_post,
  // Version-less fallback
  "urn:stoa:cap:stripe.account_links.post": stripe_account_links_post,
  "urn:stoa:cap:stripe.account_sessions.post@20260422.0.0": stripe_account_sessions_post,
  // Version-less fallback
  "urn:stoa:cap:stripe.account_sessions.post": stripe_account_sessions_post,
  "urn:stoa:cap:stripe.accounts.get@20260422.0.0": stripe_accounts_get,
  // Version-less fallback
  "urn:stoa:cap:stripe.accounts.get": stripe_accounts_get,
  "urn:stoa:cap:stripe.accounts.post@20260422.0.0": stripe_accounts_post,
  // Version-less fallback
  "urn:stoa:cap:stripe.accounts.post": stripe_accounts_post,
  "urn:stoa:cap:stripe.accounts.delete@20260422.0.0": stripe_accounts_delete,
  // Version-less fallback
  "urn:stoa:cap:stripe.accounts.delete": stripe_accounts_delete,
  "urn:stoa:cap:stripe.bank_accounts.post@20260422.0.0": stripe_bank_accounts_post,
  // Version-less fallback
  "urn:stoa:cap:stripe.bank_accounts.post": stripe_bank_accounts_post,
  "urn:stoa:cap:stripe.bank_accounts.get@20260422.0.0": stripe_bank_accounts_get,
  // Version-less fallback
  "urn:stoa:cap:stripe.bank_accounts.get": stripe_bank_accounts_get,
  "urn:stoa:cap:stripe.bank_accounts.delete@20260422.0.0": stripe_bank_accounts_delete,
  // Version-less fallback
  "urn:stoa:cap:stripe.bank_accounts.delete": stripe_bank_accounts_delete,
  "urn:stoa:cap:stripe.capabilities.get@20260422.0.0": stripe_capabilities_get,
  // Version-less fallback
  "urn:stoa:cap:stripe.capabilities.get": stripe_capabilities_get,
  "urn:stoa:cap:stripe.capabilities.post@20260422.0.0": stripe_capabilities_post,
  // Version-less fallback
  "urn:stoa:cap:stripe.capabilities.post": stripe_capabilities_post,
  "urn:stoa:cap:stripe.external_accounts.get@20260422.0.0": stripe_external_accounts_get,
  // Version-less fallback
  "urn:stoa:cap:stripe.external_accounts.get": stripe_external_accounts_get,
  "urn:stoa:cap:stripe.external_accounts.post@20260422.0.0": stripe_external_accounts_post,
  // Version-less fallback
  "urn:stoa:cap:stripe.external_accounts.post": stripe_external_accounts_post,
  "urn:stoa:cap:stripe.external_accounts.delete@20260422.0.0": stripe_external_accounts_delete,
  // Version-less fallback
  "urn:stoa:cap:stripe.external_accounts.delete": stripe_external_accounts_delete,
  "urn:stoa:cap:stripe.login_links.post@20260422.0.0": stripe_login_links_post,
  // Version-less fallback
  "urn:stoa:cap:stripe.login_links.post": stripe_login_links_post,
  "urn:stoa:cap:stripe.people.get@20260422.0.0": stripe_people_get,
  // Version-less fallback
  "urn:stoa:cap:stripe.people.get": stripe_people_get,
  "urn:stoa:cap:stripe.people.post@20260422.0.0": stripe_people_post,
  // Version-less fallback
  "urn:stoa:cap:stripe.people.post": stripe_people_post,
  "urn:stoa:cap:stripe.people.delete@20260422.0.0": stripe_people_delete,
  // Version-less fallback
  "urn:stoa:cap:stripe.people.delete": stripe_people_delete,
  "urn:stoa:cap:stripe.persons.get@20260422.0.0": stripe_persons_get,
  // Version-less fallback
  "urn:stoa:cap:stripe.persons.get": stripe_persons_get,
  "urn:stoa:cap:stripe.persons.post@20260422.0.0": stripe_persons_post,
  // Version-less fallback
  "urn:stoa:cap:stripe.persons.post": stripe_persons_post,
  "urn:stoa:cap:stripe.persons.delete@20260422.0.0": stripe_persons_delete,
  // Version-less fallback
  "urn:stoa:cap:stripe.persons.delete": stripe_persons_delete,
  "urn:stoa:cap:stripe.reject.post@20260422.0.0": stripe_reject_post,
  // Version-less fallback
  "urn:stoa:cap:stripe.reject.post": stripe_reject_post,
  "urn:stoa:cap:stripe.domains.get@20260422.0.0": stripe_domains_get,
  // Version-less fallback
  "urn:stoa:cap:stripe.domains.get": stripe_domains_get,
  "urn:stoa:cap:stripe.domains.post@20260422.0.0": stripe_domains_post,
  // Version-less fallback
  "urn:stoa:cap:stripe.domains.post": stripe_domains_post,
  "urn:stoa:cap:stripe.domains.delete@20260422.0.0": stripe_domains_delete,
  // Version-less fallback
  "urn:stoa:cap:stripe.domains.delete": stripe_domains_delete,
};
