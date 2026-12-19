/**
 * TraceTable — tabular view of saga step results.
 */

import React from "react";
import type { StepResult } from "../lib/types.js";

interface TraceTableProps {
  steps: StepResult[];
  onSelectStep?: (step: StepResult) => void;
  selectedStepIndex?: number | null;
}

export function TraceTable({ steps, onSelectStep, selectedStepIndex }: TraceTableProps) {
  if (steps.length === 0) {
    return (
      <div className="muted text-sm" style={{ padding: "16px 0" }}>
        No steps to display.
      </div>
    );
  }

  return (
    <table className="trace-table">
      <thead>
        <tr>
          <th>#</th>
          <th>Cap URN</th>
          <th>Status</th>
          <th>Duration</th>
          <th>Cost</th>
          <th>Idem key</th>
        </tr>
      </thead>
      <tbody>
        {steps.map((step) => (
          <tr
            key={step.step_index}
            onClick={() => onSelectStep?.(step)}
            style={{
              cursor: onSelectStep ? "pointer" : undefined,
              background:
                selectedStepIndex === step.step_index
                  ? "var(--color-amber-dim)"
                  : undefined,
            }}
          >
            <td style={{ fontFamily: "var(--font-mono)", fontSize: 11 }}>
              {step.step_index + 1}
            </td>
            <td>
              <span
                className="font-mono"
                style={{ fontSize: 11, wordBreak: "break-all" }}
              >
                {step.cap_urn}
              </span>
            </td>
            <td>
              <StatusDot status={step.status} />
            </td>
            <td className="font-mono text-xs">
              {step.duration_ms != null ? `${step.duration_ms}ms` : "—"}
            </td>
            <td className="font-mono text-xs">
              {step.response?.cost
                ? `$${(step.response.cost.actual_cents / 100).toFixed(4)}`
                : "—"}
            </td>
            <td>
              <span className="font-mono text-xs opacity-60">{step.idem_key}</span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function StatusDot({ status }: { status: StepResult["status"] }) {
  const color = {
    ok: "var(--color-green)",
    error: "var(--color-red)",
    running: "var(--color-blue)",
    pending: "var(--color-ink-faint)",
  }[status];

  return (
    <div className="flex items-center gap-1">
      <div
        style={{
          width: 8,
          height: 8,
          borderRadius: "50%",
          background: color,
          flexShrink: 0,
        }}
      />
      <span style={{ fontSize: 11, color: "var(--color-ink-muted)" }}>{status}</span>
    </div>
  );
}
