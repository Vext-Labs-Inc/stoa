# @stoa/trace

Distributed tracing for Stoa capability calls and sagas. Every saga renders as a flame graph. Step times, costs, retries, compensation runs, state deltas, and sub-saga fan-outs — all visible. OpenTelemetry-compatible export to Datadog, Grafana Tempo, New Relic, and Jaeger.

## Why MCP has zero observability story

The Model Context Protocol executes tool calls and returns results. It has no concept of a trace: no parent-child span relationships, no retry annotations, no compensation tracking, no cost attribution per call, no wall-clock timing that spans across asynchronous saga steps. When a 30-step scheduling saga fails on step 22 and rolls back 8 prior actions, MCP gives you nothing — just a final error. You have no idea which step took 4 seconds, which vendor throttled you, or which compensation succeeded.

Trace is the observability layer Stoa sagas need by default.

## Receipt-to-trace mapping

Every Stoa capability invocation produces a receipt. Receipts carry:

- A W3C `traceparent` header: `00-<trace_id_hex32>-<span_id_hex16>-<flags>` — this is how spans know their parent.
- `plan_id` — the saga they belong to.
- `cap_urn` — which capability was invoked.
- `idem_key` — the idempotency key; multiple receipts with the same `idem_key` are retries.
- `status: "ok" | "error" | "compensation"` — compensation receipts are kept in a separate lane.
- `cost_cents`, `state_delta_ref`, and arbitrary `attributes`.

`fromReceipts(receipts)` reconstructs the full `SagaTrace`:

1. Groups receipts by `trace_id` from `traceparent`.
2. Builds a parent-child tree from `span_id` / `parent_span_id`.
3. Detects retries: receipts with the same `idem_key` get `attempt = 2, 3, ...`.
4. Separates compensation receipts into `compensation_spans`.
5. Computes `total_cost_cents`, `total_duration_ms`, and the saga `status` (`ok | partial | rolled_back | failed`).

## Flame graph

```ts
import { fromReceipts, renderFlameGraph } from "@stoa/trace";
import { writeFileSync } from "fs";

const trace = fromReceipts(receipts);
const flame = renderFlameGraph(trace);
writeFileSync("trace.flame.json", JSON.stringify(flame, null, 2));
```

The output is in [d3-flame-graph](https://github.com/spiermar/d3-flame-graph) JSON format:

```json
{
  "name": "saga: scheduling-saga-01",
  "value": 9100,
  "children": [
    {
      "name": "calendar.availability.read",
      "value": 320,
      "children": [],
      "extra": { "cap_urn": "urn:stoa:cap:calendar.availability.read@1.0.0", "status": "ok", "cost_cents": 2 }
    },
    {
      "name": "compensation",
      "value": 1100,
      "children": [...],
      "extra": { "is_compensation": true }
    }
  ]
}
```

Each span node has:
- `name` — friendly cap path (e.g. `stripe.payments.charge`) with `(retry #2)` suffix when applicable.
- `value` — `duration_ms` (controls flame bar width).
- `extra` — `cap_urn`, `span_id`, `status`, `cost_cents`, `attempt`, `is_compensation`.

The compensation lane appears as a sibling of the root saga node so rollback work is visually distinct.

## Interactive HTML renderer

```ts
import { renderHtml } from "@stoa/trace";
import { writeFileSync } from "fs";

writeFileSync("trace.html", renderHtml(trace));
// open trace.html — no server required
```

The output is a self-contained HTML file with:
- d3-flame-graph loaded from CDN.
- Saga summary cards (duration, cost, span count, compensation count, retry count).
- Interactive tooltips showing cap_urn, status, cost, duration.
- Raw trace JSON for debugging.

## OTLP export

Send a SagaTrace to any OpenTelemetry-compatible backend:

```ts
import { exportOTLP } from "@stoa/trace";

// Grafana Tempo
await exportOTLP(trace, "http://localhost:4318/v1/traces");

// Datadog Agent (OTLP mode)
await exportOTLP(trace, "http://localhost:4318/v1/traces", {
  "DD-API-KEY": process.env.DD_API_KEY!,
});

// New Relic
await exportOTLP(trace, "https://otlp.nr-data.net:4318/v1/traces", {
  "api-key": process.env.NEW_RELIC_API_KEY!,
});
```

Each span maps to an OTLP span with:
- `traceId` / `spanId` / `parentSpanId` — W3C-compatible hex IDs.
- `name` — the `cap_urn`.
- `kind: 3` — `SpanKind.CLIENT` (outbound vendor call).
- `startTimeUnixNano` / `endTimeUnixNano` — nanosecond precision.
- `status.code` — 1 (ok) or 2 (error).
- `attributes` — `stoa.cap_urn`, `stoa.cost_cents`, `stoa.idem_key`, `stoa.state_delta_ref`, `stoa.is_compensation`, `stoa.attempt`, plus any span-level attributes.

Resource attributes: `service.name = "stoa-saga"`, `stoa.plan_id`, `stoa.agent_did`, `stoa.saga_status`.

You can also get the raw request object without sending it:

```ts
import { toOtlpRequest } from "@stoa/trace";
const payload = toOtlpRequest(trace);
// pass to your own OTel SDK exporter
```

## Example: debugging a slow step

You have a 30-step demo-scheduling saga. Something took 4 seconds. Open it in a browser:

```bash
# Collect receipts into a JSONL file from your receipt store
stoa-trace from-receipts receipts.jsonl -o trace.json

# Render an interactive HTML flame graph
stoa-trace render-html trace.json -o trace.html
open trace.html
```

The flame graph opens in your browser. Each bar's width is proportional to duration. You find `calendar.event.write` stretching 4 seconds across the screen. Its tooltip shows `cost_cents: 800` — a Google Calendar write that hit a conflict and had to retry. The compensation lane below shows 4 rollback operations in orange. You now know exactly what happened, in what order, and what it cost.

## API

```ts
import {
  fromReceipts,
  renderFlameGraph,
  renderHtml,
  exportOTLP,
  toOtlpRequest,
} from "@stoa/trace";

// Reconstruct from receipts
const trace = fromReceipts(receipts);

// Flame graph (d3 JSON)
const flame = renderFlameGraph(trace);

// Self-contained HTML
const html = renderHtml(trace);

// Export to collector
const result = await exportOTLP(trace, "http://localhost:4318/v1/traces");
// { ok: true, spans_sent: 12 }

// Raw OTLP request object
const otlpPayload = toOtlpRequest(trace);
```

## CLI

```bash
# Reconstruct trace from JSONL receipts
stoa-trace from-receipts receipts.jsonl -o trace.json

# Render d3-flame-graph JSON
stoa-trace flame trace.json -o trace.flame.json

# Render interactive HTML (open in browser)
stoa-trace render-html trace.json -o trace.html

# Export via OTLP/HTTP
stoa-trace otlp trace.json --endpoint http://localhost:4318/v1/traces
stoa-trace otlp trace.json --endpoint https://otlp.nr-data.net:4318/v1/traces --header api-key=abc123
```

## Types

### Span

```ts
{
  trace_id: string;           // 32-char hex (W3C-compatible)
  span_id: string;            // 16-char hex
  parent_span_id?: string;    // present on child spans
  cap_urn: string;            // "urn:stoa:cap:stripe.payments.charge@1.0.0"
  start_ms: number;
  end_ms: number;
  duration_ms: number;
  status: "ok" | "error" | "retried" | "compensated";
  cost_cents?: number;
  attributes: Record<string, string | number | boolean>;
  events: SpanEvent[];
  state_delta_ref?: string;   // "urn:stoa:res:hubspot.contact:84021"
  idem_key?: string;
  attempt: number;            // 1 = first attempt; >1 = retry
}
```

### SagaTrace

```ts
{
  plan_id: string;
  agent_did?: string;
  started_at: string;         // ISO-8601
  ended_at: string;
  total_cost_cents: number;
  total_duration_ms: number;
  status: "ok" | "partial" | "rolled_back" | "failed";
  spans: Span[];
  compensation_spans: Span[];
}
```

## OpenTelemetry peer dependencies

`@opentelemetry/api`, `@opentelemetry/sdk-trace-base`, and `@opentelemetry/exporter-otlp-http` are optional peer dependencies. The OTLP export uses a raw `fetch` POST in OTLP/JSON format — it works without any OTel SDK installed. Install the peers if you want to hook into an existing OTel SDK pipeline.

## Installation

```bash
npm install @stoa/trace
```

## License

Apache-2.0
