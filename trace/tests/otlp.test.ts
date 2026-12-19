/**
 * @stoa/trace — OTLP conversion tests.
 *
 * Tests the `toOtlpRequest` conversion (no network calls).
 * The `exportOTLP` function (which does fetch) is integration-tested separately.
 */

import { describe, it, expect } from "vitest";
import { toOtlpRequest } from "../src/otlp.js";
import type { SagaTrace, Span } from "../src/types.js";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function makeSpan(overrides: Partial<Span> & { span_id: string; cap_urn: string }): Span {
  return {
    trace_id: "4bf92f3577b34da6a3ce929d0e0e4736",
    parent_span_id: undefined,
    start_ms: 1746870000000,
    end_ms: 1746870001000,
    duration_ms: 1000,
    status: "ok",
    cost_cents: 10,
    attributes: {},
    events: [],
    attempt: 1,
    idem_key: "test-idem-key",
    state_delta_ref: "urn:stoa:res:hubspot.contact:84021",
    ...overrides,
  };
}

const SAMPLE_TRACE: SagaTrace = {
  plan_id: "otlp-test-plan",
  agent_did: "did:web:hive.vext.ai",
  started_at: "2026-05-10T12:00:00.000Z",
  ended_at: "2026-05-10T12:00:05.000Z",
  total_cost_cents: 25,
  total_duration_ms: 5000,
  status: "ok",
  spans: [
    makeSpan({
      span_id: "aaaaaaaaaaaaaaaa",
      cap_urn: "urn:stoa:cap:stripe.payments.charge@1.0.0",
      duration_ms: 400,
      cost_cents: 15,
    }),
    makeSpan({
      span_id: "bbbbbbbbbbbbbbbb",
      cap_urn: "urn:stoa:cap:crm.contacts.write@1.0.0",
      parent_span_id: "aaaaaaaaaaaaaaaa",
      duration_ms: 600,
      cost_cents: 10,
    }),
  ],
  compensation_spans: [
    makeSpan({
      span_id: "cccccccccccccccc",
      cap_urn: "urn:stoa:cap:stripe.payments.refund@1.0.0",
      status: "compensated",
      duration_ms: 300,
      cost_cents: 0,
    }),
  ],
};

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("toOtlpRequest — structure", () => {
  it("produces a single resourceSpans entry", () => {
    const req = toOtlpRequest(SAMPLE_TRACE);
    expect(req.resourceSpans.length).toBe(1);
  });

  it("resource has service.name attribute", () => {
    const req = toOtlpRequest(SAMPLE_TRACE);
    const resource = req.resourceSpans[0]?.resource;
    const serviceNameAttr = resource?.attributes.find((a) => a.key === "service.name");
    expect(serviceNameAttr?.value.stringValue).toBe("stoa-saga");
  });

  it("resource has plan_id attribute", () => {
    const req = toOtlpRequest(SAMPLE_TRACE);
    const resource = req.resourceSpans[0]?.resource;
    const planAttr = resource?.attributes.find((a) => a.key === "stoa.plan_id");
    expect(planAttr?.value.stringValue).toBe("otlp-test-plan");
  });

  it("resource has agent_did attribute", () => {
    const req = toOtlpRequest(SAMPLE_TRACE);
    const resource = req.resourceSpans[0]?.resource;
    const agentAttr = resource?.attributes.find((a) => a.key === "stoa.agent_did");
    expect(agentAttr?.value.stringValue).toBe("did:web:hive.vext.ai");
  });
});

describe("toOtlpRequest — spans", () => {
  it("includes all normal spans plus compensation spans", () => {
    const req = toOtlpRequest(SAMPLE_TRACE);
    const spans = req.resourceSpans[0]?.scopeSpans[0]?.spans ?? [];
    // 2 normal + 1 compensation = 3 total
    expect(spans.length).toBe(3);
  });

  it("spans have correct traceId and spanId", () => {
    const req = toOtlpRequest(SAMPLE_TRACE);
    const spans = req.resourceSpans[0]?.scopeSpans[0]?.spans ?? [];
    const firstSpan = spans[0];
    expect(firstSpan?.traceId).toBe("4bf92f3577b34da6a3ce929d0e0e4736");
    expect(firstSpan?.spanId).toBe("aaaaaaaaaaaaaaaa");
  });

  it("child span has parentSpanId set", () => {
    const req = toOtlpRequest(SAMPLE_TRACE);
    const spans = req.resourceSpans[0]?.scopeSpans[0]?.spans ?? [];
    const childSpan = spans.find((s) => s.spanId === "bbbbbbbbbbbbbbbb");
    expect(childSpan?.parentSpanId).toBe("aaaaaaaaaaaaaaaa");
  });

  it("span name is the cap_urn", () => {
    const req = toOtlpRequest(SAMPLE_TRACE);
    const spans = req.resourceSpans[0]?.scopeSpans[0]?.spans ?? [];
    const firstSpan = spans[0];
    expect(firstSpan?.name).toBe("urn:stoa:cap:stripe.payments.charge@1.0.0");
  });

  it("span has stoa.cap_urn attribute", () => {
    const req = toOtlpRequest(SAMPLE_TRACE);
    const spans = req.resourceSpans[0]?.scopeSpans[0]?.spans ?? [];
    const attr = spans[0]?.attributes.find((a) => a.key === "stoa.cap_urn");
    expect(attr?.value.stringValue).toBe("urn:stoa:cap:stripe.payments.charge@1.0.0");
  });

  it("span has stoa.cost_cents attribute", () => {
    const req = toOtlpRequest(SAMPLE_TRACE);
    const spans = req.resourceSpans[0]?.scopeSpans[0]?.spans ?? [];
    const costAttr = spans[0]?.attributes.find((a) => a.key === "stoa.cost_cents");
    expect(costAttr?.value.intValue).toBe(15);
  });

  it("span has stoa.state_delta_ref attribute", () => {
    const req = toOtlpRequest(SAMPLE_TRACE);
    const spans = req.resourceSpans[0]?.scopeSpans[0]?.spans ?? [];
    const deltaAttr = spans[0]?.attributes.find((a) => a.key === "stoa.state_delta_ref");
    expect(deltaAttr?.value.stringValue).toBe("urn:stoa:res:hubspot.contact:84021");
  });

  it("compensation span has is_compensation=true attribute", () => {
    const req = toOtlpRequest(SAMPLE_TRACE);
    const spans = req.resourceSpans[0]?.scopeSpans[0]?.spans ?? [];
    const compSpan = spans.find((s) => s.spanId === "cccccccccccccccc");
    const compAttr = compSpan?.attributes.find((a) => a.key === "stoa.is_compensation");
    expect(compAttr?.value.boolValue).toBe(true);
  });

  it("startTimeUnixNano is a numeric string in nanoseconds", () => {
    const req = toOtlpRequest(SAMPLE_TRACE);
    const spans = req.resourceSpans[0]?.scopeSpans[0]?.spans ?? [];
    const nano = BigInt(spans[0]?.startTimeUnixNano ?? "0");
    const expectedNano = BigInt(1746870000000) * 1_000_000n;
    expect(nano).toBe(expectedNano);
  });

  it("ok span has status code 1", () => {
    const req = toOtlpRequest(SAMPLE_TRACE);
    const spans = req.resourceSpans[0]?.scopeSpans[0]?.spans ?? [];
    const okSpan = spans.find((s) => s.spanId === "aaaaaaaaaaaaaaaa");
    expect(okSpan?.status.code).toBe(1);
  });

  it("scope has @stoa/trace as name", () => {
    const req = toOtlpRequest(SAMPLE_TRACE);
    const scope = req.resourceSpans[0]?.scopeSpans[0]?.scope;
    expect(scope?.name).toBe("@stoa/trace");
  });
});

describe("toOtlpRequest — SpanContext attributes", () => {
  it("spans have kind=3 (CLIENT)", () => {
    const req = toOtlpRequest(SAMPLE_TRACE);
    const spans = req.resourceSpans[0]?.scopeSpans[0]?.spans ?? [];
    for (const span of spans) {
      expect(span.kind).toBe(3);
    }
  });

  it("spans have empty links array", () => {
    const req = toOtlpRequest(SAMPLE_TRACE);
    const spans = req.resourceSpans[0]?.scopeSpans[0]?.spans ?? [];
    for (const span of spans) {
      expect(span.links).toEqual([]);
    }
  });
});
