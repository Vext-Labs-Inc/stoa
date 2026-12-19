/**
 * @stoa/trace — type definitions.
 *
 * Zod schemas for distributed traces across Stoa capability calls.
 * A `SagaTrace` is the full tree of `Span`s for one saga execution,
 * including retries, compensations, and sub-saga fan-outs.
 *
 * Spec reference: STOA.md §15 (Observability)
 */

import { z } from "zod";

// ---------------------------------------------------------------------------
// SpanEvent — point-in-time annotations on a span
// ---------------------------------------------------------------------------

export const SpanEventSchema = z.object({
  /** Human-readable event name (e.g. "retry.attempt", "compensation.start"). */
  name: z.string(),
  /** Unix millisecond timestamp. */
  ts_ms: z.number().int().positive(),
  /** Arbitrary key-value attributes for this event. */
  attributes: z.record(z.union([z.string(), z.number(), z.boolean()])).optional(),
});

export type SpanEvent = z.infer<typeof SpanEventSchema>;

// ---------------------------------------------------------------------------
// Span — single capability invocation
// ---------------------------------------------------------------------------

export const SpanStatusSchema = z.enum(["ok", "error", "retried", "compensated"]);
export type SpanStatus = z.infer<typeof SpanStatusSchema>;

/**
 * A single span represents one capability invocation within a saga.
 * Spans form a tree via `parent_span_id`. The root span has no `parent_span_id`.
 *
 * Compatible with the W3C Trace Context specification:
 * `trace_id` maps to W3C `tracestate`, `span_id` to the W3C `parent-id`.
 */
export const SpanSchema = z.object({
  /** W3C-compatible 128-bit trace ID (hex, 32 chars). Shared across all spans in a saga. */
  trace_id: z.string().regex(/^[0-9a-f]{32}$/),
  /** W3C-compatible 64-bit span ID (hex, 16 chars). Unique per invocation. */
  span_id: z.string().regex(/^[0-9a-f]{16}$/),
  /** Parent span ID. Absent on the root span. */
  parent_span_id: z.string().regex(/^[0-9a-f]{16}$/).optional(),

  /** Capability URN that this span represents. */
  cap_urn: z.string().regex(/^urn:stoa:cap:/),

  /** Unix millisecond start time. */
  start_ms: z.number().int().nonnegative(),
  /** Unix millisecond end time. */
  end_ms: z.number().int().nonnegative(),
  /** Computed duration in milliseconds. */
  duration_ms: z.number().int().nonnegative(),

  /** Outcome of this invocation. */
  status: SpanStatusSchema,

  /** Cost in cents charged by the vendor for this cap invocation. */
  cost_cents: z.number().nonnegative().optional(),

  /** Arbitrary OTEL-compatible key-value attributes. */
  attributes: z.record(z.union([z.string(), z.number(), z.boolean()])).default({}),

  /** Point-in-time events within this span (retries, waits, confirmations, etc.). */
  events: z.array(SpanEventSchema).default([]),

  /**
   * URN of the resource that was mutated by this cap invocation.
   * Links this span to a StateDelta in the bus.
   * Example: "urn:stoa:res:hubspot.contact:84021"
   */
  state_delta_ref: z.string().regex(/^urn:stoa:res:/).optional(),

  /**
   * Idempotency key used for this invocation.
   * Multiple receipts with the same idem_key are retries of the same logical operation.
   */
  idem_key: z.string().optional(),

  /** Attempt number (1-indexed). Spans with attempt > 1 are retries. */
  attempt: z.number().int().positive().default(1),
});

export type Span = z.infer<typeof SpanSchema>;

// ---------------------------------------------------------------------------
// SagaTrace — full distributed trace for one saga plan execution
// ---------------------------------------------------------------------------

export const SagaStatusSchema = z.enum(["ok", "partial", "rolled_back", "failed"]);
export type SagaStatus = z.infer<typeof SagaStatusSchema>;

/**
 * The complete distributed trace for a single saga plan execution.
 *
 * A saga may fan out into multiple sub-sagas; each sub-saga shares the root
 * `trace_id` but has its own sub-tree of spans under a child `span_id`.
 *
 * Compensation spans are stored separately for visual clarity (they are
 * rendered in a distinct "compensation lane" in the flame graph).
 */
export const SagaTraceSchema = z.object({
  /**
   * The plan ID that generated this trace.
   * Matches the `plan_id` on the original Stoa saga submission.
   */
  plan_id: z.string(),

  /** DID of the agent that executed this saga. */
  agent_did: z.string().optional(),

  /** ISO-8601 start time. */
  started_at: z.string().datetime(),
  /** ISO-8601 end time. */
  ended_at: z.string().datetime(),

  /** Total cost in cents across all spans (excluding compensations). */
  total_cost_cents: z.number().nonnegative(),

  /** Total wall-clock duration in milliseconds (from first span start to last span end). */
  total_duration_ms: z.number().int().nonnegative(),

  /** Overall saga outcome. */
  status: SagaStatusSchema,

  /**
   * All spans in the saga, in start order.
   * Includes retried spans (status="retried") inline — the successful retry
   * is a sibling span with `attempt > 1` and the same `idem_key`.
   */
  spans: z.array(SpanSchema),

  /**
   * Compensation spans — executed during rollback.
   * Kept separate from `spans` so they can be rendered in a distinct lane.
   */
  compensation_spans: z.array(SpanSchema),
});

export type SagaTrace = z.infer<typeof SagaTraceSchema>;

// ---------------------------------------------------------------------------
// Receipt stub (minimal — real receipt comes from @stoa/sdk)
// ---------------------------------------------------------------------------

/**
 * Minimal receipt shape used by `from-receipts.ts`.
 * The full receipt type lives in `@stoa/sdk`; this stub avoids a hard dep.
 */
export const ReceiptStubSchema = z.object({
  /** W3C trace context: `<trace_id>-<span_id>` (hex). */
  traceparent: z.string().optional(),
  /** Optional parent span ID (if this receipt was a child invocation). */
  parent_span_id: z.string().regex(/^[0-9a-f]{16}$/).optional(),

  /** The plan this receipt belongs to. */
  plan_id: z.string(),
  /** The cap URN that was invoked. */
  cap_urn: z.string().regex(/^urn:stoa:cap:/),
  /** Agent DID. */
  agent_did: z.string().optional(),

  /** Unix ms start. */
  start_ms: z.number().int().nonnegative(),
  /** Unix ms end. */
  end_ms: z.number().int().nonnegative(),

  /** Vendor outcome. */
  status: z.enum(["ok", "error", "compensation"]),

  /** Cost in cents. */
  cost_cents: z.number().nonnegative().optional(),

  /** Idempotency key (used to detect retries). */
  idem_key: z.string().optional(),

  /** URN of the resource mutated. */
  state_delta_ref: z.string().optional(),

  /** Arbitrary vendor attributes. */
  attributes: z.record(z.union([z.string(), z.number(), z.boolean()])).optional(),
});

export type ReceiptStub = z.infer<typeof ReceiptStubSchema>;

// ---------------------------------------------------------------------------
// Flame graph node (d3-flame-graph format)
// ---------------------------------------------------------------------------

/**
 * A node in the d3-flame-graph JSON format.
 *
 * - `name` is the cap URN or a friendly label.
 * - `value` is the width of the flame bar (duration_ms).
 * - `children` are nested child invocations.
 * - `extra` carries tooltip metadata.
 */
export interface FlameNode {
  name: string;
  value: number;
  children: FlameNode[];
  extra: {
    cap_urn: string;
    span_id: string;
    status: SpanStatus;
    cost_cents?: number;
    attempt?: number;
    is_compensation?: boolean;
  };
}
