/**
 * PlanCanvas — v0 plan builder: vertical list of step rows + run button.
 *
 * Supports:
 * - Adding caps from the manifest as steps (drag from list OR click "Add step")
 * - Reordering steps (up/down buttons)
 * - Per-step input mapping (JSONPath text field) and static input (JSON textarea)
 * - Running the plan sequentially with live step status updates
 * - Flame graph rendered after the run
 */

import React, { useState } from "react";
import type { CapabilityEntry, Plan, PlanStep, StepResult } from "../lib/types.js";
import { executePlan, newPlanId, newStep } from "../lib/plan.js";
import { buildTrace, traceToFlame } from "../lib/trace.js";
import { TraceTable } from "./TraceTable.js";
import { FlameGraph } from "./FlameGraph.js";
import { ResponseViewer } from "./ResponseViewer.js";
import { KindChip } from "./ui/Badge.js";

interface PlanCanvasProps {
  capabilities: CapabilityEntry[];
  endpointUrl: string;
  agentJwt?: string;
}

export function PlanCanvas({ capabilities, endpointUrl, agentJwt }: PlanCanvasProps) {
  const [plan, setPlan] = useState<Plan>(() => ({
    id: newPlanId(),
    steps: [],
  }));
  const [running, setRunning] = useState(false);
  const [stepResults, setStepResults] = useState<StepResult[]>([]);
  const [selectedResult, setSelectedResult] = useState<StepResult | null>(null);
  const [showFlame, setShowFlame] = useState(false);
  const [capSearch, setCapSearch] = useState("");

  const filteredCaps = capabilities.filter(
    (c) =>
      c.id.toLowerCase().includes(capSearch.toLowerCase()) ||
      c.summary.toLowerCase().includes(capSearch.toLowerCase())
  );

  function addStep(cap: CapabilityEntry) {
    setPlan((prev) => ({
      ...prev,
      steps: [...prev.steps, newStep(cap)],
    }));
  }

  function removeStep(id: string) {
    setPlan((prev) => ({
      ...prev,
      steps: prev.steps.filter((s) => s.id !== id),
    }));
  }

  function moveStep(id: string, dir: "up" | "down") {
    setPlan((prev) => {
      const idx = prev.steps.findIndex((s) => s.id === id);
      if (idx < 0) return prev;
      const newSteps = [...prev.steps];
      const target = dir === "up" ? idx - 1 : idx + 1;
      if (target < 0 || target >= newSteps.length) return prev;
      [newSteps[idx], newSteps[target]] = [newSteps[target]!, newSteps[idx]!];
      return { ...prev, steps: newSteps };
    });
  }

  function updateStepField(
    id: string,
    field: keyof PlanStep,
    value: unknown
  ) {
    setPlan((prev) => ({
      ...prev,
      steps: prev.steps.map((s) =>
        s.id === id ? { ...s, [field]: value } : s
      ),
    }));
  }

  function updateStaticInput(id: string, raw: string) {
    try {
      const parsed = JSON.parse(raw || "{}");
      updateStepField(id, "static_input", parsed);
    } catch {
      // Keep previous value while JSON is invalid
    }
  }

  async function runPlan() {
    if (plan.steps.length === 0) return;
    setRunning(true);
    setStepResults([]);
    setSelectedResult(null);
    setShowFlame(false);

    const initial: StepResult[] = plan.steps.map((s, i) => ({
      step_index: i,
      cap_urn: s.cap_urn,
      idem_key: `${plan.id}-step${i}-${Date.now()}`,
      status: "pending" as const,
    }));
    setStepResults(initial);

    const results = await executePlan({
      endpoint: endpointUrl,
      plan,
      capabilities,
      agentJwt,
      onStep: (result, idx) => {
        setStepResults((prev) => {
          const next = [...prev];
          next[idx] = result;
          return next;
        });
      },
    });

    setStepResults(results);
    setRunning(false);
    setShowFlame(true);
  }

  const flameData = showFlame && stepResults.length > 0
    ? traceToFlame(buildTrace(plan.id, stepResults))
    : null;

  return (
    <div className="panel-split">
      {/* Left: cap picker */}
      <div className="panel-left">
        <div className="subheading">Capabilities</div>
        <input
          className="input mb-2"
          placeholder="Filter..."
          value={capSearch}
          onChange={(e) => setCapSearch(e.target.value)}
          style={{ fontSize: 12 }}
        />
        <div style={{ fontSize: 11, color: "var(--color-ink-muted)", marginBottom: 6 }}>
          Click to add to plan
        </div>
        <div>
          {filteredCaps.map((cap) => (
            <div
              key={cap.id}
              className="cap-item"
              onClick={() => addStep(cap)}
            >
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="cap-id truncate">{cap.id}</div>
                <div className="cap-summary">{cap.summary}</div>
              </div>
              {cap.side_effects?.kind && (
                <KindChip kind={cap.side_effects.kind} />
              )}
            </div>
          ))}
          {filteredCaps.length === 0 && (
            <div className="muted text-sm">No caps match.</div>
          )}
        </div>
      </div>

      {/* Right: plan + results */}
      <div className="panel-right">
        <div className="flex items-center gap-3 mb-3">
          <div className="heading">Plan</div>
          <span className="font-mono text-xs opacity-60">{plan.id}</span>
          <button
            className="btn btn-amber ml-auto"
            disabled={running || plan.steps.length === 0}
            onClick={runPlan}
          >
            {running ? "Running..." : "Run plan"}
          </button>
          <button
            className="btn btn-ghost"
            onClick={() => {
              setPlan({ id: newPlanId(), steps: [] });
              setStepResults([]);
              setSelectedResult(null);
              setShowFlame(false);
            }}
          >
            Clear
          </button>
        </div>

        {plan.steps.length === 0 && (
          <div className="empty-state">
            <svg className="empty-icon" viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg">
              <rect x="8" y="8" width="24" height="6" rx="2" stroke="currentColor" strokeWidth="1.5"/>
              <rect x="8" y="18" width="24" height="6" rx="2" stroke="currentColor" strokeWidth="1.5" strokeDasharray="3 2"/>
              <rect x="8" y="28" width="24" height="6" rx="2" stroke="currentColor" strokeWidth="1.5" strokeDasharray="3 2"/>
            </svg>
            <div>Click caps on the left to add steps to the plan.</div>
          </div>
        )}

        {/* Step rows */}
        {plan.steps.map((step, idx) => {
          const result = stepResults[idx];
          const statusClass = result ? `status-${result.status}` : "status-pending";

          return (
            <React.Fragment key={step.id}>
              {idx > 0 && <div className="step-arrow">&#8595;</div>}
              <div className={`step-row ${statusClass}`}>
                <div className="flex items-start gap-2 mb-2">
                  <div style={{ flex: 1 }}>
                    <div className="font-mono text-xs font-bold">{step.cap_id}</div>
                    <div className="muted text-xs">{step.label}</div>
                  </div>
                  <div className="flex gap-1 ml-auto">
                    <button
                      className="btn btn-ghost"
                      style={{ padding: "2px 6px", fontSize: 11 }}
                      onClick={() => moveStep(step.id, "up")}
                      disabled={idx === 0}
                    >
                      &#8593;
                    </button>
                    <button
                      className="btn btn-ghost"
                      style={{ padding: "2px 6px", fontSize: 11 }}
                      onClick={() => moveStep(step.id, "down")}
                      disabled={idx === plan.steps.length - 1}
                    >
                      &#8595;
                    </button>
                    <button
                      className="btn btn-ghost"
                      style={{ padding: "2px 6px", fontSize: 11, color: "var(--color-red)" }}
                      onClick={() => removeStep(step.id)}
                    >
                      &#10005;
                    </button>
                  </div>
                </div>

                {/* Input mapping */}
                {idx > 0 && (
                  <div className="field" style={{ marginBottom: 8 }}>
                    <label className="label" style={{ fontSize: 10 }}>
                      Input mapping (field=$.path from prev output)
                    </label>
                    <input
                      className="input input-mono"
                      style={{ fontSize: 11 }}
                      placeholder='e.g. contact_id=$.id,email=$.contact.email'
                      defaultValue={Object.entries(step.input_mapping)
                        .map(([k, v]) => `${k}=${v}`)
                        .join(",")}
                      onBlur={(e) => {
                        const mapping: Record<string, string> = {};
                        e.target.value.split(",").forEach((pair) => {
                          const [k, v] = pair.split("=");
                          if (k && v) mapping[k.trim()] = v.trim();
                        });
                        updateStepField(step.id, "input_mapping", mapping);
                      }}
                    />
                  </div>
                )}

                {/* Static input */}
                <div className="field" style={{ marginBottom: 0 }}>
                  <label className="label" style={{ fontSize: 10 }}>
                    Static input (JSON)
                  </label>
                  <textarea
                    className="input input-mono textarea"
                    style={{ fontSize: 11, minHeight: 60 }}
                    defaultValue={JSON.stringify(step.static_input, null, 2)}
                    onBlur={(e) => updateStaticInput(step.id, e.target.value)}
                  />
                </div>

                {/* Result summary */}
                {result && result.status !== "pending" && (
                  <div className="flex gap-2 items-center mt-2">
                    <span
                      className={`badge badge-${result.status === "ok" ? "ok" : result.status === "running" ? "running" : "error"}`}
                    >
                      {result.status}
                    </span>
                    {result.duration_ms != null && (
                      <span className="muted text-xs">{result.duration_ms}ms</span>
                    )}
                    {result.error && (
                      <span
                        className="text-xs"
                        style={{ color: "var(--color-red)" }}
                      >
                        {result.error.slice(0, 80)}
                      </span>
                    )}
                    {result.response && (
                      <button
                        className="btn btn-ghost ml-auto"
                        style={{ padding: "2px 8px", fontSize: 10 }}
                        onClick={() =>
                          setSelectedResult(
                            selectedResult?.step_index === idx ? null : result
                          )
                        }
                      >
                        {selectedResult?.step_index === idx ? "Hide" : "View response"}
                      </button>
                    )}
                  </div>
                )}
              </div>
            </React.Fragment>
          );
        })}

        {/* Trace table after run */}
        {stepResults.length > 0 && (
          <>
            <hr className="divider" />
            <div className="subheading">Run trace</div>
            <TraceTable
              steps={stepResults}
              onSelectStep={(s) =>
                setSelectedResult(
                  selectedResult?.step_index === s.step_index ? null : s
                )
              }
              selectedStepIndex={selectedResult?.step_index ?? null}
            />
          </>
        )}

        {/* Step response detail */}
        {selectedResult?.response && (
          <>
            <hr className="divider" />
            <div className="subheading">
              Step {selectedResult.step_index + 1} response
            </div>
            <ResponseViewer
              response={selectedResult.response}
              endpointUrl={endpointUrl}
              durationMs={selectedResult.duration_ms}
            />
          </>
        )}

        {/* Flame graph */}
        {flameData && (
          <>
            <hr className="divider" />
            <div className="subheading">Flame graph</div>
            <FlameGraph data={flameData} />
          </>
        )}
      </div>
    </div>
  );
}
