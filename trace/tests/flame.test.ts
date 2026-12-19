/**
 * @stoa/trace — flame graph renderer tests.
 */

import { describe, it, expect } from "vitest";
import { renderFlameGraph } from "../src/flame.js";
import type { SagaTrace, Span, FlameNode } from "../src/types.js";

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
    attributes: {},
    events: [],
    attempt: 1,
    ...overrides,
  };
}

const BASE_TRACE: SagaTrace = {
  plan_id: "test-saga-plan",
  agent_did: "did:web:hive.vext.ai",
  started_at: "2026-05-10T12:00:00.000Z",
  ended_at: "2026-05-10T12:00:05.000Z",
  total_cost_cents: 30,
  total_duration_ms: 5000,
  status: "ok",
  spans: [
    makeSpan({ span_id: "aaaaaaaaaaaaaaaa", cap_urn: "urn:stoa:cap:crm.contacts.read@1.0.0", duration_ms: 500, cost_cents: 5 }),
    makeSpan({ span_id: "bbbbbbbbbbbbbbbb", cap_urn: "urn:stoa:cap:email.send@1.0.0", duration_ms: 800, cost_cents: 10, parent_span_id: "aaaaaaaaaaaaaaaa" }),
    makeSpan({ span_id: "cccccccccccccccc", cap_urn: "urn:stoa:cap:calendar.event.write@1.0.0", duration_ms: 1200, cost_cents: 15 }),
  ],
  compensation_spans: [],
};

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("renderFlameGraph — basic structure", () => {
  it("returns a FlameNode with the correct saga name", () => {
    const flame = renderFlameGraph(BASE_TRACE);
    expect(flame.name).toBe("saga: test-saga-plan");
  });

  it("root node value is total_duration_ms", () => {
    const flame = renderFlameGraph(BASE_TRACE);
    expect(flame.value).toBe(BASE_TRACE.total_duration_ms);
  });

  it("has children for root-level spans (no parent)", () => {
    const flame = renderFlameGraph(BASE_TRACE);
    // Two root spans (aaaa and cccc); bbbb is a child of aaaa.
    expect(flame.children.length).toBe(2);
  });

  it("child span is nested under its parent", () => {
    const flame = renderFlameGraph(BASE_TRACE);
    // Find the crm.contacts.read node.
    const crmNode = flame.children.find((c) => c.name.includes("crm.contacts.read"));
    expect(crmNode).toBeDefined();
    // It should have email.send as a child.
    expect(crmNode?.children.length).toBe(1);
    expect(crmNode?.children[0]?.name).toContain("email.send");
  });

  it("each node has the expected extra fields", () => {
    const flame = renderFlameGraph(BASE_TRACE);
    const crmNode = flame.children.find((c) => c.name.includes("crm.contacts.read"));
    expect(crmNode?.extra.cap_urn).toBe("urn:stoa:cap:crm.contacts.read@1.0.0");
    expect(crmNode?.extra.status).toBe("ok");
    expect(crmNode?.extra.cost_cents).toBe(5);
  });
});

describe("renderFlameGraph — compensation lane", () => {
  const traceWithCompensations: SagaTrace = {
    ...BASE_TRACE,
    status: "rolled_back",
    compensation_spans: [
      makeSpan({ span_id: "dddddddddddddddd", cap_urn: "urn:stoa:cap:email.draft.delete@1.0.0", status: "compensated", duration_ms: 200, cost_cents: 1 }),
      makeSpan({ span_id: "eeeeeeeeeeeeeeee", cap_urn: "urn:stoa:cap:crm.contacts.untag@1.0.0", status: "compensated", duration_ms: 150, cost_cents: 2 }),
    ],
  };

  it("adds a compensation lane when compensation_spans exist", () => {
    const flame = renderFlameGraph(traceWithCompensations);
    const compNode = flame.children.find((c) => c.name === "compensation");
    expect(compNode).toBeDefined();
  });

  it("compensation node has is_compensation=true in extra", () => {
    const flame = renderFlameGraph(traceWithCompensations);
    const compNode = flame.children.find((c) => c.name === "compensation");
    expect(compNode?.extra.is_compensation).toBe(true);
  });

  it("compensation node value equals sum of compensation span durations", () => {
    const flame = renderFlameGraph(traceWithCompensations);
    const compNode = flame.children.find((c) => c.name === "compensation");
    expect(compNode?.value).toBe(200 + 150);
  });

  it("compensation lane children have cap_urn in extra", () => {
    const flame = renderFlameGraph(traceWithCompensations);
    const compNode = flame.children.find((c) => c.name === "compensation");
    const child = compNode?.children[0];
    expect(child?.extra.cap_urn).toContain("urn:stoa:cap:");
  });
});

describe("renderFlameGraph — retry labelling", () => {
  const traceWithRetry: SagaTrace = {
    ...BASE_TRACE,
    status: "partial",
    spans: [
      makeSpan({ span_id: "aaaaaaaaaaaaaaaa", cap_urn: "urn:stoa:cap:email.send@1.0.0", status: "retried", attempt: 1, duration_ms: 300 }),
      makeSpan({ span_id: "bbbbbbbbbbbbbbbb", cap_urn: "urn:stoa:cap:email.send@1.0.0", status: "ok", attempt: 2, duration_ms: 400 }),
    ],
    compensation_spans: [],
  };

  it("labels retry spans with attempt number", () => {
    const flame = renderFlameGraph(traceWithRetry);
    const retryNode = flame.children.find((c) => c.name.includes("retry #2"));
    expect(retryNode).toBeDefined();
  });

  it("first attempt does not have retry label", () => {
    const flame = renderFlameGraph(traceWithRetry);
    const firstNode = flame.children.find((c) => !c.name.includes("retry") && c.name.includes("email.send"));
    expect(firstNode).toBeDefined();
  });
});

describe("renderFlameGraph — empty trace", () => {
  it("handles trace with no spans gracefully", () => {
    const emptyTrace: SagaTrace = {
      ...BASE_TRACE,
      spans: [],
      compensation_spans: [],
    };
    const flame = renderFlameGraph(emptyTrace);
    expect(flame.name).toBe("saga: test-saga-plan");
    expect(flame.children.length).toBe(0);
  });
});
