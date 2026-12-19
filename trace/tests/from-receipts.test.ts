/**
 * @stoa/trace — fromReceipts tests.
 */

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { fromReceipts } from "../src/from-receipts.js";
import type { ReceiptStub } from "../src/types.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const examplesDir = join(__dirname, "../examples");

// ---------------------------------------------------------------------------
// Load sample receipts
// ---------------------------------------------------------------------------

function loadReceipts(): ReceiptStub[] {
  const lines = readFileSync(join(examplesDir, "sample-saga.receipts.jsonl"), "utf8")
    .split("\n")
    .filter((l) => l.trim());
  return lines.map((l) => JSON.parse(l) as ReceiptStub);
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("fromReceipts — sample-saga.receipts.jsonl", () => {
  it("reconstructs a SagaTrace without throwing", () => {
    const receipts = loadReceipts();
    expect(() => fromReceipts(receipts)).not.toThrow();
  });

  it("has the correct plan_id", () => {
    const trace = fromReceipts(loadReceipts());
    expect(trace.plan_id).toBe("demo-scheduling-saga-01");
  });

  it("has the expected agent_did", () => {
    const trace = fromReceipts(loadReceipts());
    expect(trace.agent_did).toBe("did:web:hive.vext.ai");
  });

  it("separates compensation spans from normal spans", () => {
    const trace = fromReceipts(loadReceipts());
    // 5 normal spans (2 caps + 1 retry + 1 successful + 1 failed), 4 compensation spans
    expect(trace.compensation_spans.length).toBeGreaterThan(0);
    // Compensation spans should all have status "compensated"
    for (const span of trace.compensation_spans) {
      expect(span.status).toBe("compensated");
    }
  });

  it("does not include compensation receipts in the main spans array", () => {
    const trace = fromReceipts(loadReceipts());
    for (const span of trace.spans) {
      expect(span.status).not.toBe("compensated");
    }
  });

  it("identifies the retry (same idem_key, attempt > 1)", () => {
    const trace = fromReceipts(loadReceipts());
    const retrySpan = trace.spans.find((s) => s.idem_key === "email-draft-001" && s.attempt > 1);
    expect(retrySpan).toBeDefined();
    expect(retrySpan?.attempt).toBe(2);
  });

  it("all spans share the same trace_id", () => {
    const trace = fromReceipts(loadReceipts());
    const traceIds = new Set([
      ...trace.spans.map((s) => s.trace_id),
      ...trace.compensation_spans.map((s) => s.trace_id),
    ]);
    expect(traceIds.size).toBe(1);
  });

  it("computes total_duration_ms as end - start of all spans", () => {
    const trace = fromReceipts(loadReceipts());
    expect(trace.total_duration_ms).toBeGreaterThan(0);
    // Should be at least the sum of the first and last span
    const allStarts = trace.spans.map((s) => s.start_ms);
    const allEnds = trace.spans.map((s) => s.end_ms);
    const expectedDuration = Math.max(...allEnds) - Math.min(...allStarts);
    expect(trace.total_duration_ms).toBe(expectedDuration);
  });

  it("computes total_cost_cents as sum of all span costs", () => {
    const trace = fromReceipts(loadReceipts());
    const expectedCost = trace.spans.reduce((sum, s) => sum + (s.cost_cents ?? 0), 0);
    expect(trace.total_cost_cents).toBe(expectedCost);
  });

  it("sets saga status to rolled_back when compensations exist and errors occurred", () => {
    const trace = fromReceipts(loadReceipts());
    // The sample has errors + compensations → rolled_back
    expect(trace.status).toBe("rolled_back");
  });

  it("started_at and ended_at are valid ISO-8601 strings", () => {
    const trace = fromReceipts(loadReceipts());
    expect(new Date(trace.started_at).getTime()).toBeGreaterThan(0);
    expect(new Date(trace.ended_at).getTime()).toBeGreaterThan(0);
  });

  it("throws on empty receipt array", () => {
    expect(() => fromReceipts([])).toThrow();
  });
});

describe("fromReceipts — minimal trace (single ok receipt)", () => {
  it("produces a valid SagaTrace from a single receipt", () => {
    const receipt: ReceiptStub = {
      traceparent: "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01",
      plan_id: "single-step-plan",
      cap_urn: "urn:stoa:cap:vext.code.review@1.0.0",
      start_ms: 1746870000000,
      end_ms: 1746870001000,
      status: "ok",
      cost_cents: 10,
    };

    const trace = fromReceipts([receipt]);
    expect(trace.plan_id).toBe("single-step-plan");
    expect(trace.spans.length).toBe(1);
    expect(trace.compensation_spans.length).toBe(0);
    expect(trace.status).toBe("ok");
    expect(trace.total_cost_cents).toBe(10);
    expect(trace.total_duration_ms).toBe(1000);
  });
});
