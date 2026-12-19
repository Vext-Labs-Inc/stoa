/**
 * Stoa Inspector — SagaTrace builder from StepResult[].
 *
 * Converts a completed plan run (array of StepResult) into the SagaTrace
 * format used by the flame graph renderer. Mirrors the logic in
 * ../trace/src/from-receipts.ts but operates on StepResult objects
 * that already carry the full StoaResponse.
 */

import type { StepResult } from "./types.js";

export interface InspectorSpan {
  span_id: string;
  cap_urn: string;
  start_ms: number;
  end_ms: number;
  duration_ms: number;
  status: "ok" | "error" | "retried" | "compensated";
  cost_cents?: number;
  attempt: number;
  idem_key?: string;
  parent_span_id?: string;
}

export interface InspectorTrace {
  plan_id: string;
  started_at: string;
  ended_at: string;
  total_cost_cents: number;
  total_duration_ms: number;
  status: "ok" | "partial" | "rolled_back" | "failed";
  spans: InspectorSpan[];
  compensation_spans: InspectorSpan[];
}

/** Build an InspectorTrace from a completed plan run. */
export function buildTrace(
  planId: string,
  steps: StepResult[]
): InspectorTrace {
  const completed = steps.filter(
    (s) => s.status === "ok" || s.status === "error"
  );

  if (completed.length === 0) {
    const now = Date.now();
    return {
      plan_id: planId,
      started_at: new Date(now).toISOString(),
      ended_at: new Date(now).toISOString(),
      total_cost_cents: 0,
      total_duration_ms: 0,
      status: "failed",
      spans: [],
      compensation_spans: [],
    };
  }

  // Build wall-clock anchors from step ordering + durations.
  let cursor = Date.now() - steps.reduce((s, r) => s + (r.duration_ms ?? 0), 0);

  const spans: InspectorSpan[] = [];
  let prevSpanId: string | undefined;

  for (const step of steps) {
    if (step.status === "pending" || step.status === "running") continue;

    const dur = step.duration_ms ?? 0;
    const start = cursor;
    const end = cursor + dur;
    cursor = end;

    const span_id = `${step.step_index.toString(16).padStart(16, "0")}`;

    const span: InspectorSpan = {
      span_id,
      cap_urn: step.cap_urn,
      start_ms: start,
      end_ms: end,
      duration_ms: dur,
      status: step.status === "error" ? "error" : "ok",
      cost_cents: step.response?.cost?.actual_cents,
      attempt: 1,
      idem_key: step.idem_key,
      parent_span_id: prevSpanId,
    };

    spans.push(span);
    prevSpanId = span_id;
  }

  const allStart = spans[0]?.start_ms ?? Date.now();
  const allEnd = spans.at(-1)?.end_ms ?? Date.now();
  const totalCost = spans.reduce((s, sp) => s + (sp.cost_cents ?? 0), 0);
  const totalDuration = allEnd - allStart;

  const hasError = spans.some((s) => s.status === "error");
  const sagaStatus: InspectorTrace["status"] = hasError ? "failed" : "ok";

  return {
    plan_id: planId,
    started_at: new Date(allStart).toISOString(),
    ended_at: new Date(allEnd).toISOString(),
    total_cost_cents: totalCost,
    total_duration_ms: totalDuration,
    status: sagaStatus,
    spans,
    compensation_spans: [],
  };
}

/** Convert InspectorTrace to d3-flame-graph FlameNode JSON. */
export interface FlameNode {
  name: string;
  value: number;
  children: FlameNode[];
  extra: {
    cap_urn: string;
    span_id: string;
    status: string;
    cost_cents?: number;
    attempt?: number;
    is_compensation?: boolean;
  };
}

function friendlyLabel(capUrn: string, attempt: number): string {
  const match = /^urn:stoa:cap:(.+)@.+$/.exec(capUrn);
  const label = match ? match[1] : capUrn;
  return attempt > 1 ? `${label} (retry #${attempt})` : (label ?? capUrn);
}

export function traceToFlame(trace: InspectorTrace): FlameNode {
  // Build a simple flat chain (each step is a child of the saga root).
  const children: FlameNode[] = trace.spans.map((span) => ({
    name: friendlyLabel(span.cap_urn, span.attempt),
    value: span.duration_ms,
    children: [],
    extra: {
      cap_urn: span.cap_urn,
      span_id: span.span_id,
      status: span.status,
      cost_cents: span.cost_cents,
      attempt: span.attempt,
    },
  }));

  if (trace.compensation_spans.length > 0) {
    const compNode: FlameNode = {
      name: "compensation",
      value: trace.compensation_spans.reduce((s, sp) => s + sp.duration_ms, 0),
      children: trace.compensation_spans.map((span) => ({
        name: friendlyLabel(span.cap_urn, span.attempt),
        value: span.duration_ms,
        children: [],
        extra: {
          cap_urn: span.cap_urn,
          span_id: span.span_id,
          status: "compensated" as const,
          cost_cents: span.cost_cents,
          attempt: span.attempt,
          is_compensation: true,
        },
      })),
      extra: {
        cap_urn: "urn:stoa:cap:__compensation__@0",
        span_id: "0000000000000001",
        status: "compensated",
        is_compensation: true,
      },
    };
    children.push(compNode);
  }

  return {
    name: `saga: ${trace.plan_id}`,
    value: trace.total_duration_ms,
    children,
    extra: {
      cap_urn: "urn:stoa:cap:__saga__@0",
      span_id: "0000000000000000",
      status: trace.status,
    },
  };
}
