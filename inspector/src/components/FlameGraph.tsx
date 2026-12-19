/**
 * FlameGraph — d3-flame-graph wrapper component.
 *
 * Renders a FlameNode tree using d3-flame-graph loaded from CDN (see index.html).
 * Falls back gracefully when d3 is not available (e.g. during unit tests).
 */

import React, { useEffect, useRef } from "react";
import type { FlameNode } from "../lib/trace.js";

interface FlameGraphProps {
  data: FlameNode;
  width?: number;
}

declare global {
  interface Window {
    // d3-flame-graph globals (loaded from CDN)
    flamegraph?: () => {
      width: (w: number) => ReturnType<NonNullable<Window["flamegraph"]>>;
      cellHeight: (h: number) => ReturnType<NonNullable<Window["flamegraph"]>>;
      transitionDuration: (d: number) => ReturnType<NonNullable<Window["flamegraph"]>>;
      minFrameSize: (m: number) => ReturnType<NonNullable<Window["flamegraph"]>>;
      label: (fn: (d: { data: FlameNode }) => string) => ReturnType<NonNullable<Window["flamegraph"]>>;
      tooltip: (b: boolean) => ReturnType<NonNullable<Window["flamegraph"]>>;
      selfValue: (b: boolean) => ReturnType<NonNullable<Window["flamegraph"]>>;
      onClick: (fn: (d: { data: FlameNode }) => void) => ReturnType<NonNullable<Window["flamegraph"]>>;
    };
    d3?: {
      select: (el: Element) => { datum: (d: FlameNode) => { call: (chart: unknown) => void } };
    };
  }
}

export function FlameGraph({ data, width }: FlameGraphProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    // Clear previous render
    el.innerHTML = "";

    const fg = window.flamegraph;
    const d3 = window.d3;

    if (!fg || !d3) {
      el.innerHTML =
        '<p style="color:var(--color-ink-muted);font-size:12px;padding:8px 0;">' +
        "d3-flame-graph not loaded — include it in index.html via CDN." +
        "</p>";
      return;
    }

    const w = width ?? el.offsetWidth ?? 800;

    try {
      const chart = fg()
        .width(w)
        .cellHeight(22)
        .transitionDuration(150)
        .minFrameSize(1)
        .label((d: { data: FlameNode }) => {
          const extra = d.data.extra;
          const cost =
            extra.cost_cents != null
              ? ` ($${(extra.cost_cents / 100).toFixed(2)})`
              : "";
          return `${d.data.name}${cost} — ${d.data.value}ms`;
        })
        .tooltip(true)
        .selfValue(false);

      d3.select(el).datum(data).call(chart);
    } catch (err) {
      el.innerHTML = `<p style="color:var(--color-red);font-size:12px;">${String(err)}</p>`;
    }
  }, [data, width]);

  return (
    <div id="flame-container">
      <div ref={containerRef} />
    </div>
  );
}
