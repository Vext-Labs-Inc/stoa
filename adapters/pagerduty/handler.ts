/**
 * adapters/pagerduty/handler.ts
 *
 * Auto-generated handler stubs for pagerduty adapter.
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

export async function pagerduty_incidents_create(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.pagerduty.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.PAGERDUTY_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:pagerduty.incidents.create@1.0.0", input });
}

export async function pagerduty_incidents_list(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.pagerduty.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.PAGERDUTY_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:pagerduty.incidents.list@1.0.0", input });
}

export async function pagerduty_incidents_update(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.pagerduty.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.PAGERDUTY_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:pagerduty.incidents.update@1.0.0", input });
}

export async function pagerduty_services_list(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.pagerduty.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.PAGERDUTY_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:pagerduty.services.list@1.0.0", input });
}

export async function pagerduty_escalation_policies_list(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.pagerduty.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.PAGERDUTY_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:pagerduty.escalation-policies.list@1.0.0", input });
}

export async function pagerduty_users_list(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.pagerduty.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.PAGERDUTY_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:pagerduty.users.list@1.0.0", input });
}

export async function pagerduty_on_calls_list(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.pagerduty.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.PAGERDUTY_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:pagerduty.on-calls.list@1.0.0", input });
}

export async function pagerduty_log_entries_list(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.pagerduty.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.PAGERDUTY_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:pagerduty.log-entries.list@1.0.0", input });
}

export async function pagerduty_schedules_list(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.pagerduty.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.PAGERDUTY_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:pagerduty.schedules.list@1.0.0", input });
}

export async function pagerduty_notifications_list(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.pagerduty.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.PAGERDUTY_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:pagerduty.notifications.list@1.0.0", input });
}

// ---------------------------------------------------------------------------
// Registry — maps URN → handler function
// ---------------------------------------------------------------------------

export const ADAPTER_REGISTRY: Record<string, AdapterFn> = {
  "urn:stoa:cap:pagerduty.incidents.create@1.0.0": pagerduty_incidents_create,
  // Version-less fallback
  "urn:stoa:cap:pagerduty.incidents.create": pagerduty_incidents_create,
  "urn:stoa:cap:pagerduty.incidents.list@1.0.0": pagerduty_incidents_list,
  // Version-less fallback
  "urn:stoa:cap:pagerduty.incidents.list": pagerduty_incidents_list,
  "urn:stoa:cap:pagerduty.incidents.update@1.0.0": pagerduty_incidents_update,
  // Version-less fallback
  "urn:stoa:cap:pagerduty.incidents.update": pagerduty_incidents_update,
  "urn:stoa:cap:pagerduty.services.list@1.0.0": pagerduty_services_list,
  // Version-less fallback
  "urn:stoa:cap:pagerduty.services.list": pagerduty_services_list,
  "urn:stoa:cap:pagerduty.escalation-policies.list@1.0.0": pagerduty_escalation_policies_list,
  // Version-less fallback
  "urn:stoa:cap:pagerduty.escalation-policies.list": pagerduty_escalation_policies_list,
  "urn:stoa:cap:pagerduty.users.list@1.0.0": pagerduty_users_list,
  // Version-less fallback
  "urn:stoa:cap:pagerduty.users.list": pagerduty_users_list,
  "urn:stoa:cap:pagerduty.on-calls.list@1.0.0": pagerduty_on_calls_list,
  // Version-less fallback
  "urn:stoa:cap:pagerduty.on-calls.list": pagerduty_on_calls_list,
  "urn:stoa:cap:pagerduty.log-entries.list@1.0.0": pagerduty_log_entries_list,
  // Version-less fallback
  "urn:stoa:cap:pagerduty.log-entries.list": pagerduty_log_entries_list,
  "urn:stoa:cap:pagerduty.schedules.list@1.0.0": pagerduty_schedules_list,
  // Version-less fallback
  "urn:stoa:cap:pagerduty.schedules.list": pagerduty_schedules_list,
  "urn:stoa:cap:pagerduty.notifications.list@1.0.0": pagerduty_notifications_list,
  // Version-less fallback
  "urn:stoa:cap:pagerduty.notifications.list": pagerduty_notifications_list,
};
