/**
 * ConformancePane — runs the inline conformance suite and renders the report.
 *
 * Ships 4 inline tests (L0/L1). Full L2-L4 delegated to @stoa/conformance CLI.
 */

import React, { useState } from "react";
import type { CapabilityEntry, ConformanceReport, TestResult, ConformanceLevel } from "../lib/types.js";
import { runInlineConformance } from "../lib/conformance.js";

interface ConformancePaneProps {
  endpointUrl: string;
  capabilities: CapabilityEntry[];
  vendorName: string;
}

const LEVEL_DESCRIPTIONS: Record<ConformanceLevel, string> = {
  L0: "Discoverable — /.well-known/stoa.json resolves",
  L1: "Typed — cap manifest with typed I/O and error declarations",
  L2: "Idempotent — idempotency declarations + typed errors with remediation",
  L3: "Stateful — state envelope + continuation tokens + state-delta bus",
  L4: "Composable — scopes + receipts + compensation + privacy + price oracle",
};

export function ConformancePane({
  endpointUrl,
  capabilities,
  vendorName,
}: ConformancePaneProps) {
  const [running, setRunning] = useState(false);
  const [report, setReport] = useState<ConformanceReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setRunning(true);
    setError(null);
    try {
      const r = await runInlineConformance(endpointUrl, capabilities, vendorName);
      setReport(r);
    } catch (err) {
      setError(String(err));
    } finally {
      setRunning(false);
    }
  }

  function exportReport() {
    if (!report) return;
    const blob = new Blob([JSON.stringify(report, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `stoa-conformance-${vendorName.replace(/\s+/g, "-").toLowerCase()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="panel" style={{ maxWidth: 800 }}>
      <div className="heading mb-1">Conformance</div>
      <p className="muted mb-4">
        Run the inline L0/L1 conformance checks against the connected endpoint.
        Tests run entirely in the browser via fetch — no server proxy needed.
      </p>

      {/* Level legend */}
      <div className="card mb-3">
        <div className="subheading">Conformance levels</div>
        {(["L0", "L1", "L2", "L3", "L4"] as ConformanceLevel[]).map((l) => (
          <div key={l} className="flex gap-2 items-start mb-2 text-sm">
            <span className={`badge badge-${l.toLowerCase()}`}>{l}</span>
            <span style={{ color: "var(--color-ink-muted)" }}>
              {LEVEL_DESCRIPTIONS[l]}
            </span>
          </div>
        ))}
      </div>

      <div className="flex gap-3 mb-4">
        <button
          className="btn btn-primary"
          onClick={run}
          disabled={running}
        >
          {running ? "Running..." : "Run inline suite (L0/L1)"}
        </button>

        <a
          href="https://github.com/Vext-Labs-Inc/stoa/tree/main/conformance"
          target="_blank"
          rel="noopener noreferrer"
          className="btn btn-ghost"
        >
          Full L2-L4 suite (CLI)
        </a>

        {report && (
          <button className="btn btn-ghost ml-auto" onClick={exportReport}>
            Export JSON
          </button>
        )}
      </div>

      {error && (
        <div
          className="card card-sm mb-3"
          style={{ borderLeft: "3px solid var(--color-red)" }}
        >
          <div style={{ color: "var(--color-red)", fontSize: 13 }}>{error}</div>
        </div>
      )}

      {report && (
        <div>
          {/* Summary */}
          <div className="card mb-3">
            <div className="flex items-center gap-3 mb-3" style={{ flexWrap: "wrap" }}>
              <div style={{ fontWeight: 700, fontSize: 16 }}>
                {report.vendor_name}
              </div>
              {report.level ? (
                <span className={`badge badge-${report.level.toLowerCase()}`}>
                  {report.level} achieved
                </span>
              ) : (
                <span className="badge badge-error">No level achieved</span>
              )}
              <span className="muted text-sm">
                {report.duration_ms}ms
              </span>
            </div>

            <div className="flex gap-4" style={{ flexWrap: "wrap" }}>
              <ScoreBubble
                label="Pass"
                count={report.summary.pass}
                color="var(--color-green)"
              />
              <ScoreBubble
                label="Fail"
                count={report.summary.fail}
                color="var(--color-red)"
              />
              <ScoreBubble
                label="Warn"
                count={report.summary.warn}
                color="#CA8A04"
              />
              <ScoreBubble
                label="Skip"
                count={report.summary.skip}
                color="var(--color-ink-muted)"
              />
              <ScoreBubble
                label="Total"
                count={report.summary.total}
                color="var(--color-ink)"
              />
            </div>
          </div>

          {/* Results by level */}
          {(["L0", "L1", "L2", "L3", "L4"] as ConformanceLevel[]).map((level) => {
            const levelResults = report.suite_results.filter(
              (r) => r.level === level
            );
            if (levelResults.length === 0) return null;
            return (
              <div key={level} className="card mb-3">
                <div className="flex items-center gap-2 mb-3">
                  <span className={`badge badge-${level.toLowerCase()}`}>{level}</span>
                  <span className="muted text-sm">{LEVEL_DESCRIPTIONS[level]}</span>
                </div>
                {levelResults.map((r) => (
                  <TestResultRow key={r.test_id} result={r} />
                ))}
              </div>
            );
          })}

          {/* L2-L4 CTA */}
          <div
            className="card"
            style={{
              background: "var(--color-amber-dim)",
              borderColor: "var(--color-amber-border)",
            }}
          >
            <div className="font-bold mb-1" style={{ fontSize: 13 }}>
              L2-L4 conformance requires the @stoa/conformance CLI
            </div>
            <p className="muted text-sm mb-2">
              L2 (idempotency behavior), L3 (state envelope), and L4 (receipt
              signatures, compensation) require live cap invocations against a
              sandbox endpoint. Run:
            </p>
            <div className="code-block" style={{ maxHeight: 80 }}>
              npx @stoa/conformance test --url {endpointUrl}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function TestResultRow({ result }: { result: TestResult }) {
  const [expanded, setExpanded] = useState(false);

  const icon =
    result.status === "pass"
      ? "pass"
      : result.status === "fail"
      ? "fail"
      : result.status === "warn"
      ? "warn"
      : "skip";

  const symbol =
    result.status === "pass"
      ? "+"
      : result.status === "fail"
      ? "x"
      : result.status === "warn"
      ? "!"
      : "-";

  return (
    <div className="conf-row">
      <div className={`conf-status-icon ${icon}`}>{symbol}</div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="flex items-center gap-2" style={{ flexWrap: "wrap" }}>
          <span
            className="font-mono text-xs"
            style={{ color: "var(--color-ink-muted)" }}
          >
            {result.test_id}
          </span>
          {result.capability_id && (
            <span className="inline-code text-xs">{result.capability_id}</span>
          )}
          <span className="muted text-xs ml-auto">{result.duration_ms}ms</span>
        </div>
        <div className="text-sm" style={{ marginTop: 2 }}>
          {result.description}
        </div>
        {result.note && (
          <div
            className="text-xs mt-1"
            style={{ color: "var(--color-ink-muted)" }}
          >
            {result.note}
          </div>
        )}
        <div className="flex items-center gap-2 mt-1">
          <span className="muted text-xs">{result.spec_ref}</span>
          {result.http_status && (
            <span className="inline-code text-xs">HTTP {result.http_status}</span>
          )}
        </div>
      </div>
    </div>
  );
}

function ScoreBubble({
  label,
  count,
  color,
}: {
  label: string;
  count: number;
  color: string;
}) {
  return (
    <div style={{ textAlign: "center" }}>
      <div style={{ fontSize: 24, fontWeight: 700, color }}>{count}</div>
      <div className="muted" style={{ fontSize: 11 }}>
        {label}
      </div>
    </div>
  );
}
