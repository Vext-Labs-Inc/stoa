/**
 * adapters/calcom/handler.ts
 *
 * Auto-generated handler stubs for calcom adapter.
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

export async function calcom_events_create(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.cal.com/v1/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.CALCOM_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:calcom.events.create@1.0.0", input });
}

export async function calcom_events_update(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.cal.com/v1/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.CALCOM_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:calcom.events.update@1.0.0", input });
}

export async function calcom_events_delete(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.cal.com/v1/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.CALCOM_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:calcom.events.delete@1.0.0", input });
}

export async function calcom_availability_find(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.cal.com/v1/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.CALCOM_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:calcom.availability.find@1.0.0", input });
}

export async function calcom_event_types_list(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.cal.com/v1/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.CALCOM_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:calcom.event-types.list@1.0.0", input });
}

export async function calcom_bookings_create(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.cal.com/v1/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.CALCOM_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:calcom.bookings.create@1.0.0", input });
}

export async function calcom_bookings_list(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.cal.com/v1/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.CALCOM_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:calcom.bookings.list@1.0.0", input });
}

export async function calcom_schedules_list(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.cal.com/v1/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.CALCOM_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:calcom.schedules.list@1.0.0", input });
}

// ---------------------------------------------------------------------------
// Registry — maps URN → handler function
// ---------------------------------------------------------------------------

export const ADAPTER_REGISTRY: Record<string, AdapterFn> = {
  "urn:stoa:cap:calcom.events.create@1.0.0": calcom_events_create,
  // Version-less fallback
  "urn:stoa:cap:calcom.events.create": calcom_events_create,
  "urn:stoa:cap:calcom.events.update@1.0.0": calcom_events_update,
  // Version-less fallback
  "urn:stoa:cap:calcom.events.update": calcom_events_update,
  "urn:stoa:cap:calcom.events.delete@1.0.0": calcom_events_delete,
  // Version-less fallback
  "urn:stoa:cap:calcom.events.delete": calcom_events_delete,
  "urn:stoa:cap:calcom.availability.find@1.0.0": calcom_availability_find,
  // Version-less fallback
  "urn:stoa:cap:calcom.availability.find": calcom_availability_find,
  "urn:stoa:cap:calcom.event-types.list@1.0.0": calcom_event_types_list,
  // Version-less fallback
  "urn:stoa:cap:calcom.event-types.list": calcom_event_types_list,
  "urn:stoa:cap:calcom.bookings.create@1.0.0": calcom_bookings_create,
  // Version-less fallback
  "urn:stoa:cap:calcom.bookings.create": calcom_bookings_create,
  "urn:stoa:cap:calcom.bookings.list@1.0.0": calcom_bookings_list,
  // Version-less fallback
  "urn:stoa:cap:calcom.bookings.list": calcom_bookings_list,
  "urn:stoa:cap:calcom.schedules.list@1.0.0": calcom_schedules_list,
  // Version-less fallback
  "urn:stoa:cap:calcom.schedules.list": calcom_schedules_list,
};
