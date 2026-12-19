/**
 * @stoa/trace — public API surface
 *
 * Distributed tracing for Stoa capability calls and sagas.
 * Every saga renders as a flame graph. Step times, costs, retries,
 * compensation runs, state deltas, sub-saga fan-outs — all visible.
 * OpenTelemetry-compatible export to Datadog / Grafana / New Relic.
 *
 * Spec reference: STOA.md §15 (Observability)
 *
 * @example
 * ```ts
 * import { fromReceipts, renderFlameGraph, exportOTLP } from "@stoa/trace";
 * import { createReadStream } from "fs";
 * import * as readline from "readline";
 *
 * // Load receipts from a JSONL file
 * const receipts = [];
 * const rl = readline.createInterface({ input: createReadStream("receipts.jsonl") });
 * for await (const line of rl) receipts.push(JSON.parse(line));
 *
 * // Reconstruct the trace
 * const trace = fromReceipts(receipts);
 *
 * // Render flame graph JSON
 * const flame = renderFlameGraph(trace);
 *
 * // Export to Grafana Tempo
 * await exportOTLP(trace, "http://localhost:4318/v1/traces");
 * ```
 */

// Types
export type {
  SpanEvent,
  SpanStatus,
  Span,
  SagaStatus,
  SagaTrace,
  ReceiptStub,
  FlameNode,
} from "./types.js";

export {
  SpanEventSchema,
  SpanStatusSchema,
  SpanSchema,
  SagaStatusSchema,
  SagaTraceSchema,
  ReceiptStubSchema,
} from "./types.js";

// Receipt → trace reconstruction
export { fromReceipts } from "./from-receipts.js";

// Flame graph
export { renderFlameGraph } from "./flame.js";

// OTLP export
export type { OtlpAttribute, OtlpSpanContext, OtlpSpan, OtlpExportRequest, ExportResult } from "./otlp.js";
export { exportOTLP, toOtlpRequest } from "./otlp.js";

// HTML renderer
export { renderHtml } from "./render-html.js";

// ---------------------------------------------------------------------------
// Package metadata
// ---------------------------------------------------------------------------

export const STOA_TRACE_VERSION = "0.1.0";
export const SPEC_VERSION = "stoa-0.1";
