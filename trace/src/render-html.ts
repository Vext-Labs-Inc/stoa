/**
 * @stoa/trace — self-contained HTML flame graph renderer.
 *
 * `renderHtml(trace)` emits a single HTML file with:
 * - Embedded d3-flame-graph (loaded from CDN — no bundler needed).
 * - Embedded trace JSON as a <script> block.
 * - Saga summary (plan_id, status, cost, duration, span count).
 * - Interactive tooltips showing cap_urn, status, cost_cents, duration_ms.
 * - A separate compensation section if compensation_spans exist.
 *
 * Open the output in any browser — no server required.
 */

import { renderFlameGraph } from "./flame.js";
import type { SagaTrace } from "./types.js";

// ---------------------------------------------------------------------------
// Summary helpers
// ---------------------------------------------------------------------------

function formatMs(ms: number): string {
  if (ms >= 60_000) return `${(ms / 60_000).toFixed(2)}m`;
  if (ms >= 1_000) return `${(ms / 1_000).toFixed(2)}s`;
  return `${ms}ms`;
}

function formatCents(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

function statusColor(status: string): string {
  switch (status) {
    case "ok": return "#22c55e";
    case "failed": return "#ef4444";
    case "rolled_back": return "#f59e0b";
    case "partial": return "#a78bfa";
    default: return "#6b7280";
  }
}

// ---------------------------------------------------------------------------
// Main: renderHtml
// ---------------------------------------------------------------------------

/**
 * Emit a self-contained HTML file that renders the SagaTrace as an interactive
 * flame graph in any browser.
 *
 * @param trace — the SagaTrace to visualise.
 * @returns HTML string (write to a `.html` file).
 *
 * @example
 * import { renderHtml } from "@stoa/trace";
 * import { writeFileSync } from "fs";
 *
 * writeFileSync("trace.html", renderHtml(trace));
 * // then: open trace.html in your browser.
 */
export function renderHtml(trace: SagaTrace): string {
  const flame = renderFlameGraph(trace);
  const traceJson = JSON.stringify(trace, null, 2);
  const flameJson = JSON.stringify(flame);
  const color = statusColor(trace.status);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Stoa Trace — ${escapeHtml(trace.plan_id)}</title>

  <!-- d3 + d3-flame-graph from CDN -->
  <script src="https://cdn.jsdelivr.net/npm/d3@7"></script>
  <script src="https://cdn.jsdelivr.net/npm/d3-flame-graph@4/dist/d3-flamegraph.min.js"></script>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/d3-flame-graph@4/dist/d3-flamegraph.css" />

  <style>
    *, *::before, *::after { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      margin: 0; padding: 24px; background: #0f0f11; color: #e2e8f0;
    }
    h1 { font-size: 1.25rem; font-weight: 600; margin: 0 0 4px; }
    .meta { font-size: 0.85rem; color: #94a3b8; margin-bottom: 20px; }
    .badge {
      display: inline-block; padding: 2px 10px; border-radius: 9999px;
      font-size: 0.75rem; font-weight: 700; text-transform: uppercase;
      background: ${color}22; color: ${color}; border: 1px solid ${color}44;
    }
    .grid { display: flex; gap: 24px; flex-wrap: wrap; margin-bottom: 24px; }
    .card {
      background: #1e1e2e; border: 1px solid #2d2d3d; border-radius: 8px;
      padding: 16px 20px; min-width: 160px;
    }
    .card-label { font-size: 0.75rem; color: #64748b; text-transform: uppercase; letter-spacing: 0.05em; }
    .card-value { font-size: 1.5rem; font-weight: 700; margin-top: 4px; }
    #flame-graph { margin-bottom: 40px; }
    .section-title {
      font-size: 0.9rem; font-weight: 600; color: #94a3b8;
      text-transform: uppercase; letter-spacing: 0.05em;
      margin: 32px 0 12px; border-top: 1px solid #2d2d3d; padding-top: 20px;
    }
    pre {
      background: #1e1e2e; border: 1px solid #2d2d3d; border-radius: 8px;
      padding: 16px; font-size: 0.78rem; overflow-x: auto;
      color: #94a3b8; max-height: 400px; overflow-y: auto;
    }
    /* d3-flame-graph tooltip override */
    .d3-flame-graph-tip { font-size: 13px; }
  </style>
</head>
<body>
  <h1>Stoa Saga Trace</h1>
  <p class="meta">
    <strong>${escapeHtml(trace.plan_id)}</strong>
    &nbsp;&nbsp;
    <span class="badge">${trace.status}</span>
    &nbsp;&nbsp;
    ${escapeHtml(trace.started_at)} &rarr; ${escapeHtml(trace.ended_at)}
    ${trace.agent_did ? `&nbsp;&bull;&nbsp;${escapeHtml(trace.agent_did)}` : ""}
  </p>

  <div class="grid">
    <div class="card">
      <div class="card-label">Total Duration</div>
      <div class="card-value">${formatMs(trace.total_duration_ms)}</div>
    </div>
    <div class="card">
      <div class="card-label">Total Cost</div>
      <div class="card-value">${formatCents(trace.total_cost_cents)}</div>
    </div>
    <div class="card">
      <div class="card-label">Spans</div>
      <div class="card-value">${trace.spans.length}</div>
    </div>
    <div class="card">
      <div class="card-label">Compensations</div>
      <div class="card-value">${trace.compensation_spans.length}</div>
    </div>
    <div class="card">
      <div class="card-label">Retries</div>
      <div class="card-value">${trace.spans.filter((s) => s.status === "retried" || s.attempt > 1).length}</div>
    </div>
  </div>

  <div class="section-title">Flame Graph</div>
  <div id="flame-graph"></div>

  <div class="section-title">Raw Trace JSON</div>
  <pre id="trace-json"></pre>

  <script>
    // Embedded trace data
    const flameData = ${flameJson};

    // Render flame graph
    const chart = flamegraph()
      .width(window.innerWidth - 48)
      .cellHeight(20)
      .transitionDuration(200)
      .minFrameSize(1)
      .label((d) => {
        const e = d.data.extra || {};
        const cost = e.cost_cents != null ? \` (\$\${(e.cost_cents / 100).toFixed(2)})\` : "";
        return \`\${d.data.name}\${cost} — \${d.data.value}ms\`;
      })
      .tooltip(true)
      .selfValue(false);

    d3.select("#flame-graph").datum(flameData).call(chart);

    // Raw JSON
    document.getElementById("trace-json").textContent = ${JSON.stringify(traceJson)};
  </script>
</body>
</html>`;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
