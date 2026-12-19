/**
 * Stoa Inspector — Stoa/1 client wrapper.
 *
 * Wraps a raw fetch into the Stoa/1 request envelope shape defined in
 * edge/src/wire.ts §5.1. Accepts a bearer token for the agent JWT.
 * Returns the full StoaResponse (or throws on network error).
 */

import type { StoaRequest, StoaResponse, CapabilityEntry } from "./types.js";

export interface CallOptions {
  /** The base Stoa endpoint, e.g. "https://tryvext.com/v1/cap". */
  endpoint: string;
  /** The capability to invoke. */
  cap: CapabilityEntry;
  /** User-supplied inputs (pre-validated against cap.inputs schema). */
  input: Record<string, unknown>;
  /** Agent bearer token (placeholder when not auth'd). */
  agentJwt?: string;
  /** Idempotency key. Auto-generated if omitted. */
  idemKey?: string;
  /** Plan ID for trace context. Defaults to "inspector-plan". */
  planId?: string;
  /** Step number within the plan. Defaults to 0. */
  step?: number;
  /** Budget ceiling in cents. Defaults to 500 ($5). */
  budgetCents?: number;
}

/** Generate a random hex string of `bytes` bytes. */
function randomHex(bytes: number): string {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * POST a Stoa/1 request envelope to the endpoint.
 *
 * Throws on network failure. HTTP error responses (4xx/5xx) are returned
 * as StoaResponse objects with status="error" when the body parses as JSON,
 * or re-thrown when the body is not JSON.
 */
export async function callCap(opts: CallOptions): Promise<{
  request: StoaRequest;
  response: StoaResponse;
  durationMs: number;
}> {
  const idem = opts.idemKey ?? `insp-${randomHex(8)}`;
  const planId = opts.planId ?? "inspector-plan";

  const envelope: StoaRequest = {
    stoa: "1",
    cap: opts.cap.urn ?? `urn:stoa:cap:${opts.cap.id}`,
    idem,
    agent: {
      jwt: opts.agentJwt ?? "inspector-placeholder",
      issuer: "did:web:inspector.tryvext.com",
    },
    trace: {
      plan: planId,
      step: opts.step ?? 0,
      parent: undefined,
    },
    budget: {
      ceiling_cents: opts.budgetCents ?? 500,
      currency: "USD",
    },
    input: opts.input,
  };

  const started = Date.now();

  const res = await fetch(opts.endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(opts.agentJwt ? { Authorization: `Bearer ${opts.agentJwt}` } : {}),
    },
    body: JSON.stringify(envelope),
  });

  const durationMs = Date.now() - started;

  let body: unknown;
  const ct = res.headers.get("content-type") ?? "";
  if (ct.includes("application/json") || ct.includes("application/stoa")) {
    body = await res.json();
  } else {
    const text = await res.text();
    throw new Error(`Non-JSON response (HTTP ${res.status}): ${text.slice(0, 200)}`);
  }

  // Trust the response shape; callers handle validation.
  return { request: envelope, response: body as StoaResponse, durationMs };
}
