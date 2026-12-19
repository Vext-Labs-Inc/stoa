/**
 * @stoa/trace — receipt-to-trace reconstruction.
 *
 * `fromReceipts(receipts)` walks a list of Stoa receipts and reconstructs
 * the `SagaTrace` by:
 * 1. Parsing W3C traceparent headers into (trace_id, span_id) pairs.
 * 2. Building a parent-child tree from the span IDs.
 * 3. Identifying retries (same `idem_key`, multiple receipts with `attempt > 1`).
 * 4. Separating compensation spans (receipt.status === "compensation").
 * 5. Computing aggregate totals (cost, duration, status).
 */

import type { ReceiptStub, SagaTrace, Span, SpanStatus } from "./types.js";

// ---------------------------------------------------------------------------
// W3C traceparent parser
// ---------------------------------------------------------------------------

interface Traceparent {
  version: string;
  trace_id: string;
  span_id: string;
  flags: string;
}

/**
 * Parse a W3C traceparent header string.
 * Format: `00-<trace_id_hex32>-<span_id_hex16>-<flags_hex2>`
 * Returns null when the header is absent or malformed.
 */
function parseTraceparent(tp: string | undefined): Traceparent | null {
  if (!tp) return null;
  const parts = tp.split("-");
  if (parts.length !== 4) return null;
  const [version, trace_id, span_id, flags] = parts;
  if (!version || !trace_id || !span_id || !flags) return null;
  if (!/^[0-9a-f]{32}$/.test(trace_id)) return null;
  if (!/^[0-9a-f]{16}$/.test(span_id)) return null;
  return { version, trace_id, span_id, flags };
}

/** Generate a pseudo-random hex string of `bytes` bytes (no crypto dep). */
function pseudoHex(bytes: number): string {
  let s = "";
  for (let i = 0; i < bytes * 2; i++) {
    s += Math.floor(Math.random() * 16).toString(16);
  }
  return s;
}

// ---------------------------------------------------------------------------
// Receipt → Span conversion
// ---------------------------------------------------------------------------

function receiptToSpan(
  receipt: ReceiptStub,
  traceId: string,
  spanId: string,
  attempt: number
): Span {
  let status: SpanStatus;
  if (receipt.status === "compensation") {
    status = "compensated";
  } else if (receipt.status === "error") {
    status = attempt > 1 ? "retried" : "error";
  } else {
    status = attempt > 1 ? "ok" : "ok";
  }

  return {
    trace_id: traceId,
    span_id: spanId,
    parent_span_id: receipt.parent_span_id,
    cap_urn: receipt.cap_urn,
    start_ms: receipt.start_ms,
    end_ms: receipt.end_ms,
    duration_ms: Math.max(0, receipt.end_ms - receipt.start_ms),
    status,
    cost_cents: receipt.cost_cents,
    attributes: receipt.attributes ?? {},
    events: [],
    state_delta_ref: receipt.state_delta_ref as `urn:stoa:res:${string}` | undefined,
    idem_key: receipt.idem_key,
    attempt,
  };
}

// ---------------------------------------------------------------------------
// Main: fromReceipts
// ---------------------------------------------------------------------------

/**
 * Reconstruct a `SagaTrace` from a list of Stoa receipts.
 *
 * Receipts can be in any order — the function sorts them by start_ms before
 * processing. The reconstructed trace groups retries, identifies compensations,
 * and computes aggregate cost and duration.
 *
 * @param receipts — array of ReceiptStub objects (parse from JSONL with `JSON.parse`).
 * @returns SagaTrace
 */
export function fromReceipts(receipts: ReceiptStub[]): SagaTrace {
  if (receipts.length === 0) {
    throw new Error("Cannot reconstruct a trace from zero receipts.");
  }

  // Sort by start_ms ascending.
  const sorted = [...receipts].sort((a, b) => a.start_ms - b.start_ms);

  // Determine the canonical trace_id from the first receipt's traceparent.
  // If none have traceparent, generate a stable one from plan_id.
  let rootTraceId: string | undefined;
  for (const r of sorted) {
    const tp = parseTraceparent(r.traceparent);
    if (tp) { rootTraceId = tp.trace_id; break; }
  }
  if (!rootTraceId) rootTraceId = pseudoHex(16);

  // Plan ID from first receipt.
  const planId = sorted[0]?.plan_id ?? "unknown";
  const agentDid = sorted[0]?.agent_did;

  // Track retry attempts: idem_key → attempt count.
  const idemAttempts = new Map<string, number>();

  const spans: Span[] = [];
  const compensationSpans: Span[] = [];

  for (const receipt of sorted) {
    const tp = parseTraceparent(receipt.traceparent);
    const spanId = tp?.span_id ?? pseudoHex(8);

    // Determine retry attempt count.
    let attempt = 1;
    if (receipt.idem_key) {
      const prev = idemAttempts.get(receipt.idem_key) ?? 0;
      attempt = prev + 1;
      idemAttempts.set(receipt.idem_key, attempt);
    }

    const span = receiptToSpan(receipt, rootTraceId, spanId, attempt);

    if (receipt.status === "compensation") {
      compensationSpans.push(span);
    } else {
      // Mark earlier spans with same idem_key as "retried".
      if (receipt.idem_key && attempt > 1) {
        for (const s of spans) {
          if (s.idem_key === receipt.idem_key && s.status === "ok") {
            (s as { status: SpanStatus }).status = "retried";
          }
        }
      }
      spans.push(span);
    }
  }

  // Compute aggregates.
  const allStart = Math.min(...spans.map((s) => s.start_ms));
  const allEnd = Math.max(...spans.map((s) => s.end_ms));
  const totalCost = spans.reduce((sum, s) => sum + (s.cost_cents ?? 0), 0);
  const totalDuration = Math.max(0, allEnd - allStart);

  // Determine overall saga status.
  const hasError = spans.some((s) => s.status === "error");
  const hasCompensation = compensationSpans.length > 0;
  let sagaStatus: SagaTrace["status"];
  if (hasCompensation && hasError) {
    sagaStatus = "rolled_back";
  } else if (hasError) {
    sagaStatus = "failed";
  } else if (spans.some((s) => s.status === "retried")) {
    // Had retries but eventual success.
    sagaStatus = "partial";
  } else {
    sagaStatus = "ok";
  }

  const startedAt = new Date(allStart).toISOString();
  const endedAt = new Date(allEnd).toISOString();

  return {
    plan_id: planId,
    agent_did: agentDid,
    started_at: startedAt,
    ended_at: endedAt,
    total_cost_cents: totalCost,
    total_duration_ms: totalDuration,
    status: sagaStatus,
    spans,
    compensation_spans: compensationSpans,
  };
}
