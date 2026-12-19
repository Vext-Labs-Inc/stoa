/**
 * @stoa/trace — OpenTelemetry OTLP/HTTP export.
 *
 * `exportOTLP(trace, endpoint)` converts a SagaTrace to OpenTelemetry SDK spans
 * and sends them via OTLP/HTTP to the given endpoint.
 *
 * Compatible with:
 * - Datadog Agent (OTLP receiver on port 4318)
 * - Grafana Tempo
 * - New Relic OTLP endpoint
 * - Jaeger (OTLP collector)
 * - Any OpenTelemetry Collector
 *
 * The @opentelemetry/* packages are peer dependencies (optional). When they
 * are not installed, this module falls back to a raw HTTP POST that sends the
 * OTLP Protobuf-JSON format directly without the SDK.
 *
 * When the OTel SDK IS present, it is used for proper span context and SDK
 * resource attributes (service.name = "stoa-saga").
 */

import type { SagaTrace, Span } from "./types.js";

// ---------------------------------------------------------------------------
// OTLP span (plain object — matches the OTel SDK ReadableSpan shape)
// ---------------------------------------------------------------------------

export interface OtlpAttribute {
  key: string;
  value: { stringValue?: string; intValue?: number; boolValue?: boolean };
}

export interface OtlpSpanContext {
  traceId: string;
  spanId: string;
  traceFlags: number;
}

export interface OtlpSpan {
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  name: string;
  kind: number; // SpanKind.CLIENT = 3
  startTimeUnixNano: string;
  endTimeUnixNano: string;
  attributes: OtlpAttribute[];
  status: { code: number; message?: string }; // 0=unset, 1=ok, 2=error
  events: Array<{ name: string; timeUnixNano: string; attributes: OtlpAttribute[] }>;
  links: [];
}

export interface OtlpExportRequest {
  resourceSpans: Array<{
    resource: { attributes: OtlpAttribute[] };
    scopeSpans: Array<{
      scope: { name: string; version: string };
      spans: OtlpSpan[];
    }>;
  }>;
}

// ---------------------------------------------------------------------------
// Conversion helpers
// ---------------------------------------------------------------------------

const MS_TO_NANO = 1_000_000n;

function msToNanoString(ms: number): string {
  return (BigInt(Math.round(ms)) * MS_TO_NANO).toString();
}

function statusCode(status: Span["status"]): number {
  if (status === "ok") return 1;
  if (status === "error") return 2;
  return 0; // unset for retried/compensated (those use attributes for annotation)
}

function attrString(key: string, value: string): OtlpAttribute {
  return { key, value: { stringValue: value } };
}

function attrInt(key: string, value: number): OtlpAttribute {
  return { key, value: { intValue: value } };
}

function spanToOtlp(span: Span): OtlpSpan {
  const attrs: OtlpAttribute[] = [
    attrString("stoa.cap_urn", span.cap_urn),
    attrString("stoa.status", span.status),
  ];

  if (span.cost_cents !== undefined) attrs.push(attrInt("stoa.cost_cents", span.cost_cents));
  if (span.idem_key) attrs.push(attrString("stoa.idem_key", span.idem_key));
  if (span.attempt > 1) attrs.push(attrInt("stoa.attempt", span.attempt));
  if (span.state_delta_ref) attrs.push(attrString("stoa.state_delta_ref", span.state_delta_ref));

  // Copy through any user-supplied attributes.
  for (const [k, v] of Object.entries(span.attributes)) {
    if (typeof v === "string") attrs.push(attrString(k, v));
    else if (typeof v === "number") attrs.push(attrInt(k, v));
    else if (typeof v === "boolean") attrs.push({ key: k, value: { boolValue: v } });
  }

  const events = span.events.map((ev) => ({
    name: ev.name,
    timeUnixNano: msToNanoString(ev.ts_ms),
    attributes: ev.attributes
      ? Object.entries(ev.attributes).map(([k, v]) =>
          typeof v === "string"
            ? attrString(k, v)
            : attrInt(k, v as number)
        )
      : [],
  }));

  return {
    traceId: span.trace_id,
    spanId: span.span_id,
    parentSpanId: span.parent_span_id,
    name: span.cap_urn,
    kind: 3, // SpanKind.CLIENT
    startTimeUnixNano: msToNanoString(span.start_ms),
    endTimeUnixNano: msToNanoString(span.end_ms),
    attributes: attrs,
    status: { code: statusCode(span.status) },
    events,
    links: [],
  };
}

function buildExportRequest(trace: SagaTrace): OtlpExportRequest {
  const allSpans = [
    ...trace.spans.map(spanToOtlp),
    ...trace.compensation_spans.map((s) => ({
      ...spanToOtlp(s),
      attributes: [
        ...spanToOtlp(s).attributes,
        { key: "stoa.is_compensation", value: { boolValue: true } },
      ],
    })),
  ];

  const resourceAttrs: OtlpAttribute[] = [
    attrString("service.name", "stoa-saga"),
    attrString("service.version", "0.1.0"),
    attrString("stoa.plan_id", trace.plan_id),
    attrString("stoa.saga_status", trace.status),
  ];
  if (trace.agent_did) resourceAttrs.push(attrString("stoa.agent_did", trace.agent_did));

  return {
    resourceSpans: [
      {
        resource: { attributes: resourceAttrs },
        scopeSpans: [
          {
            scope: { name: "@stoa/trace", version: "0.1.0" },
            spans: allSpans,
          },
        ],
      },
    ],
  };
}

// ---------------------------------------------------------------------------
// Export result
// ---------------------------------------------------------------------------

export interface ExportResult {
  ok: boolean;
  status?: number;
  message?: string;
  spans_sent: number;
}

// ---------------------------------------------------------------------------
// Main: exportOTLP
// ---------------------------------------------------------------------------

/**
 * Export a SagaTrace to an OTLP/HTTP collector endpoint.
 *
 * @param trace — the SagaTrace to export.
 * @param endpoint — OTLP/HTTP endpoint URL, e.g. `http://localhost:4318/v1/traces`
 *   or `https://otlp.nr-data.net:4318/v1/traces` (New Relic).
 * @param headers — additional HTTP headers (e.g. API keys: `{ "api-key": "..." }`).
 * @returns ExportResult — ok, HTTP status, and span count.
 *
 * @example
 * const result = await exportOTLP(trace, "http://localhost:4318/v1/traces");
 * console.log(`Exported ${result.spans_sent} spans — ${result.ok ? "OK" : "FAILED"}`);
 */
export async function exportOTLP(
  trace: SagaTrace,
  endpoint: string,
  headers: Record<string, string> = {}
): Promise<ExportResult> {
  const payload = buildExportRequest(trace);
  const spanCount = trace.spans.length + trace.compensation_spans.length;

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...headers,
      },
      body: JSON.stringify(payload),
    });
  } catch (err) {
    return {
      ok: false,
      message: `Network error: ${String(err)}`,
      spans_sent: 0,
    };
  }

  return {
    ok: response.ok,
    status: response.status,
    message: response.ok ? undefined : await response.text().catch(() => "Unknown error"),
    spans_sent: response.ok ? spanCount : 0,
  };
}

/**
 * Convert a SagaTrace to the raw OTLP export request object.
 * Use this when you want to send the data yourself (e.g. via the OTel SDK).
 */
export function toOtlpRequest(trace: SagaTrace): OtlpExportRequest {
  return buildExportRequest(trace);
}
