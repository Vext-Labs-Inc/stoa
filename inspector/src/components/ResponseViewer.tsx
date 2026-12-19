/**
 * ResponseViewer — renders a Stoa/1 response with receipt verification badge.
 *
 * Shows:
 *  - Status badge (ok / error / partial)
 *  - Receipt verification badge (verified / invalid / pending)
 *  - output or error section
 *  - state_delta section
 *  - cost breakdown
 *  - full raw JSON (collapsible)
 */

import React, { useEffect, useState } from "react";
import type { StoaResponse } from "../lib/types.js";
import { verifyReceipt, type VerifyResult } from "../lib/verify.js";
import { CodeBlock } from "./ui/CodeBlock.js";

interface ResponseViewerProps {
  response: StoaResponse;
  endpointUrl: string;
  durationMs?: number;
  onExport?: () => void;
}

export function ResponseViewer({
  response,
  endpointUrl,
  durationMs,
  onExport,
}: ResponseViewerProps) {
  const [verifyResult, setVerifyResult] = useState<VerifyResult | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [rawExpanded, setRawExpanded] = useState(false);

  useEffect(() => {
    setVerifyResult(null);
    setVerifying(true);
    verifyReceipt(response.receipt, endpointUrl)
      .then(setVerifyResult)
      .catch((err) =>
        setVerifyResult({ valid: false, reason: String(err) })
      )
      .finally(() => setVerifying(false));
  }, [response, endpointUrl]);

  const statusVariant =
    response.status === "ok"
      ? "ok"
      : response.status === "partial"
      ? "warn"
      : "error";

  return (
    <div>
      {/* Top bar */}
      <div className="flex items-center gap-3 mb-3" style={{ flexWrap: "wrap" }}>
        <span className={`badge badge-${statusVariant}`} style={{ fontSize: 12 }}>
          {response.status}
        </span>

        {/* Receipt verification */}
        {verifying ? (
          <span className="verify-badge pending">Verifying receipt...</span>
        ) : verifyResult ? (
          <span className={`verify-badge ${verifyResult.valid ? "valid" : "invalid"}`}>
            {verifyResult.valid ? (
              <>
                <svg width="12" height="12" viewBox="0 0 12 12" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <path d="M2 6l3 3 5-5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
                Receipt verified
                {verifyResult.kid && (
                  <span style={{ fontFamily: "var(--font-mono)", fontSize: 10 }}>
                    {" "}kid:{verifyResult.kid}
                  </span>
                )}
              </>
            ) : (
              <>
                <svg width="12" height="12" viewBox="0 0 12 12" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
                </svg>
                Signature invalid
              </>
            )}
          </span>
        ) : null}

        {durationMs !== undefined && (
          <span className="muted text-sm">{durationMs}ms</span>
        )}

        {onExport && (
          <button className="btn btn-ghost ml-auto" style={{ padding: "3px 10px", fontSize: 11 }} onClick={onExport}>
            Export
          </button>
        )}
      </div>

      {/* Verify failure detail */}
      {verifyResult && !verifyResult.valid && verifyResult.reason && (
        <div
          className="card card-sm mb-3"
          style={{ borderLeft: "3px solid var(--color-red)", borderColor: "#FCA5A5" }}
        >
          <div className="text-sm font-mono" style={{ color: "var(--color-ink-muted)" }}>
            {verifyResult.reason}
          </div>
        </div>
      )}

      {/* Receipt fields */}
      <div className="card mb-3">
        <div className="subheading">Receipt</div>
        <table style={{ fontSize: 12, width: "100%", borderCollapse: "collapse" }}>
          <tbody>
            <ReceiptRow label="alg" value={response.receipt.alg} />
            <ReceiptRow label="vendor_did" value={response.receipt.vendor_did} />
            <ReceiptRow label="ts" value={new Date(response.receipt.ts * 1000).toISOString()} />
            <ReceiptRow label="input_hash" value={response.receipt.input_hash} mono />
            <ReceiptRow label="output_hash" value={response.receipt.output_hash} mono />
            {response.receipt.state_delta_hash && (
              <ReceiptRow label="state_delta_hash" value={response.receipt.state_delta_hash} mono />
            )}
          </tbody>
        </table>
      </div>

      {/* Output */}
      {response.output && Object.keys(response.output).length > 0 && (
        <div className="mb-3">
          <CodeBlock value={response.output} label="Output" />
        </div>
      )}

      {/* Error */}
      {response.error && (
        <div
          className="card mb-3"
          style={{ borderLeft: "3px solid var(--color-red)" }}
        >
          <div className="subheading" style={{ color: "var(--color-red)" }}>Error</div>
          <div className="font-bold mb-1" style={{ fontSize: 13 }}>
            <span className="inline-code">{response.error.code}</span>{" "}
            {response.error.message}
          </div>
          <div className="muted text-sm mb-2">
            {response.error.remediation.hint}
          </div>
          {response.error.remediation.next_capability && (
            <div className="text-sm">
              Next:{" "}
              <span className="inline-code font-mono">
                {response.error.remediation.next_capability}
              </span>
            </div>
          )}
        </div>
      )}

      {/* State delta */}
      {response.state_delta && (
        <div className="card mb-3">
          <div className="subheading">State delta</div>
          <div className="mb-2 text-sm">
            <span className="inline-code font-mono">{response.state_delta.resource}</span>
            {" "}version <strong>{response.state_delta.version}</strong>
            {response.state_delta.etag && (
              <span className="muted"> etag: {response.state_delta.etag}</span>
            )}
          </div>
          {response.state_delta.changeset.map((c, i) => (
            <div key={i} className="flex gap-2 items-center mb-1">
              <span className={`event-op event-op-${c.op}`}>{c.op}</span>
              <span className="font-mono text-xs">{c.path}</span>
              {c.value_hash && (
                <span className="muted text-xs">{c.value_hash.slice(0, 16)}…</span>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Cost */}
      {response.cost && (
        <div className="card mb-3">
          <div className="subheading">Cost</div>
          <div className="text-sm mb-2">
            Total:{" "}
            <strong>${(response.cost.actual_cents / 100).toFixed(4)}</strong>
          </div>
          {response.cost.breakdown.map((b) => (
            <div key={b.kind} className="flex gap-3 text-sm muted">
              <span className="inline-code">{b.kind}</span>
              <span>${(b.amount_cents / 100).toFixed(4)}</span>
            </div>
          ))}
        </div>
      )}

      {/* Side effects */}
      {response.side_effects && response.side_effects.length > 0 && (
        <div className="card mb-3">
          <div className="subheading">Side effects</div>
          {response.side_effects.map((se, i) => (
            <div key={i} className="text-sm mb-1">
              <span className="inline-code">{se.kind}</span>
              {se.when && <span className="muted"> at {se.when}</span>}
              {se.undo && (
                <span className="muted"> undo: <span className="inline-code">{se.undo}</span></span>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Raw JSON toggle */}
      <div className="mb-3">
        <button
          className="btn btn-ghost"
          style={{ padding: "4px 12px", fontSize: 11 }}
          onClick={() => setRawExpanded(!rawExpanded)}
        >
          {rawExpanded ? "Hide raw JSON" : "Show raw JSON"}
        </button>
        {rawExpanded && (
          <div className="mt-2">
            <CodeBlock value={response} />
          </div>
        )}
      </div>
    </div>
  );
}

function ReceiptRow({
  label,
  value,
  mono,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <tr>
      <td
        style={{
          paddingBottom: 4,
          paddingRight: 12,
          color: "var(--color-ink-muted)",
          fontWeight: 600,
          fontSize: 11,
          verticalAlign: "top",
          whiteSpace: "nowrap",
        }}
      >
        {label}
      </td>
      <td
        style={{
          paddingBottom: 4,
          fontFamily: mono ? "var(--font-mono)" : undefined,
          fontSize: 11,
          wordBreak: "break-all",
        }}
      >
        {value}
      </td>
    </tr>
  );
}
