/**
 * @stoa/trace — flame graph renderer.
 *
 * `renderFlameGraph(trace)` converts a SagaTrace into the d3-flame-graph
 * JSON format. One node per span; children nested by parent_span_id tree.
 *
 * The compensation lane is appended as a top-level sibling of the root span,
 * labelled "compensation" — visually distinct in the rendered flame graph.
 *
 * Output format matches: https://github.com/spiermar/d3-flame-graph#input-format
 *
 * {
 *   name: "saga: my-plan-id",
 *   value: 3200,
 *   children: [
 *     { name: "urn:stoa:cap:stripe.payments.charge@1.0.0", value: 400, children: [], extra: {...} },
 *     ...
 *   ]
 * }
 */

import type { SagaTrace, Span, FlameNode } from "./types.js";

// ---------------------------------------------------------------------------
// Tree builder
// ---------------------------------------------------------------------------

/**
 * Build a parent-to-children map from a flat span list.
 * Spans without a parent_span_id are children of the virtual root.
 */
function buildChildMap(spans: Span[]): Map<string | null, Span[]> {
  const map = new Map<string | null, Span[]>();

  for (const span of spans) {
    const parentKey = span.parent_span_id ?? null;
    if (!map.has(parentKey)) map.set(parentKey, []);
    map.get(parentKey)!.push(span);
  }

  // Sort children by start_ms within each group.
  for (const children of map.values()) {
    children.sort((a, b) => a.start_ms - b.start_ms);
  }

  return map;
}

/**
 * Recursively convert a span and its children into a FlameNode tree.
 */
function spanToFlameNode(
  span: Span,
  childMap: Map<string | null, Span[]>,
  isCompensation = false
): FlameNode {
  const children = childMap.get(span.span_id) ?? [];

  return {
    name: friendlyName(span.cap_urn, span.attempt),
    value: span.duration_ms,
    children: children.map((c) => spanToFlameNode(c, childMap, isCompensation)),
    extra: {
      cap_urn: span.cap_urn,
      span_id: span.span_id,
      status: span.status,
      cost_cents: span.cost_cents,
      attempt: span.attempt,
      is_compensation: isCompensation || undefined,
    },
  };
}

/** Generate a human-friendly label for a cap URN. */
function friendlyName(capUrn: string, attempt: number): string {
  // Extract the path portion: urn:stoa:cap:<path>@<version> → <path>
  const match = /^urn:stoa:cap:(.+)@.+$/.exec(capUrn);
  const label = match ? (match[1] ?? capUrn) : capUrn;
  return attempt > 1 ? `${label} (retry #${attempt})` : label;
}

// ---------------------------------------------------------------------------
// Main: renderFlameGraph
// ---------------------------------------------------------------------------

/**
 * Render a SagaTrace as a d3-flame-graph compatible JSON object.
 *
 * @param trace — the SagaTrace to render.
 * @returns a FlameNode tree (serialize with JSON.stringify for d3-flame-graph).
 *
 * @example
 * const flame = renderFlameGraph(trace);
 * // write to file:
 * fs.writeFileSync("trace.flame.json", JSON.stringify(flame, null, 2));
 */
export function renderFlameGraph(trace: SagaTrace): FlameNode {
  const childMap = buildChildMap(trace.spans);
  const compensationChildMap = buildChildMap(trace.compensation_spans);

  // Root-level spans (no parent).
  const rootSpans = childMap.get(null) ?? [];

  // Root node — the saga itself.
  const sagaNode: FlameNode = {
    name: `saga: ${trace.plan_id}`,
    value: trace.total_duration_ms,
    children: rootSpans.map((s) => spanToFlameNode(s, childMap, false)),
    extra: {
      cap_urn: `urn:stoa:cap:__saga__@0`,
      span_id: "0000000000000000",
      status: trace.status === "ok" ? "ok" : "error",
    },
  };

  // Compensation lane (separate visual lane).
  if (trace.compensation_spans.length > 0) {
    const compRoots = compensationChildMap.get(null) ?? [];

    // Include any compensation span that has no parent in the compensation set.
    const compensationSpanIds = new Set(trace.compensation_spans.map((s) => s.span_id));
    const topLevelComps = trace.compensation_spans.filter(
      (s) => !s.parent_span_id || !compensationSpanIds.has(s.parent_span_id)
    );

    const compensationNode: FlameNode = {
      name: "compensation",
      value: trace.compensation_spans.reduce((sum, s) => sum + s.duration_ms, 0),
      children: (compRoots.length > 0 ? compRoots : topLevelComps).map((s) =>
        spanToFlameNode(s, compensationChildMap, true)
      ),
      extra: {
        cap_urn: "urn:stoa:cap:__compensation__@0",
        span_id: "0000000000000001",
        status: "compensated",
        is_compensation: true,
      },
    };

    sagaNode.children.push(compensationNode);
  }

  return sagaNode;
}
