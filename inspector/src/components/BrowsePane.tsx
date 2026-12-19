/**
 * BrowsePane — cap browser with detail pane and inline call/response.
 *
 * Tab: Browse
 * Left panel: searchable cap list.
 * Right panel: CapDetailPane (metadata + form) + ResponseViewer after call.
 */

import React, { useState } from "react";
import type { CapabilityEntry, StoaResponse } from "../lib/types.js";
import { callCap } from "../lib/client.js";
import { CapDetailPane } from "./CapDetailPane.js";
import { ResponseViewer } from "./ResponseViewer.js";
import { KindChip } from "./ui/Badge.js";

interface BrowsePaneProps {
  capabilities: CapabilityEntry[];
  endpointUrl: string;
  agentJwt?: string;
}

export function BrowsePane({ capabilities, endpointUrl, agentJwt }: BrowsePaneProps) {
  const [selected, setSelected] = useState<CapabilityEntry | null>(null);
  const [search, setSearch] = useState("");
  const [response, setResponse] = useState<{ r: StoaResponse; ms: number } | null>(null);
  const [calling, setCalling] = useState(false);
  const [callError, setCallError] = useState<string | null>(null);

  const filtered = capabilities.filter(
    (c) =>
      c.id.toLowerCase().includes(search.toLowerCase()) ||
      c.summary.toLowerCase().includes(search.toLowerCase()) ||
      (c.urn ?? "").toLowerCase().includes(search.toLowerCase())
  );

  async function handleCall(input: Record<string, unknown>) {
    if (!selected) return;
    setCalling(true);
    setCallError(null);
    setResponse(null);

    try {
      const { response: r, durationMs } = await callCap({
        endpoint: endpointUrl,
        cap: selected,
        input,
        agentJwt,
      });
      setResponse({ r, ms: durationMs });
    } catch (err) {
      setCallError(String(err));
    } finally {
      setCalling(false);
    }
  }

  function exportResponse() {
    if (!response) return;
    const blob = new Blob([JSON.stringify(response.r, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `stoa-response-${selected?.id ?? "cap"}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="panel-split">
      {/* Left: cap list */}
      <div className="panel-left">
        <div className="subheading">
          {capabilities.length} cap{capabilities.length !== 1 ? "s" : ""}
        </div>
        <input
          className="input mb-2"
          placeholder="Filter caps..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
          }}
          style={{ fontSize: 12 }}
        />

        {filtered.length === 0 && (
          <div className="muted text-sm">No caps match.</div>
        )}

        {filtered.map((cap) => (
          <div
            key={cap.id}
            className={`cap-item ${selected?.id === cap.id ? "selected" : ""}`}
            onClick={() => {
              setSelected(cap);
              setResponse(null);
              setCallError(null);
            }}
          >
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="cap-id truncate">{cap.id}</div>
              <div className="cap-summary truncate">{cap.summary}</div>
            </div>
            {cap.side_effects?.kind && (
              <KindChip kind={cap.side_effects.kind} />
            )}
          </div>
        ))}
      </div>

      {/* Right: detail + response */}
      <div className="panel-right">
        {!selected && (
          <div className="empty-state">
            <svg className="empty-icon" viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg">
              <rect x="8" y="6" width="24" height="4" rx="2" stroke="currentColor" strokeWidth="1.5"/>
              <rect x="8" y="14" width="16" height="3" rx="1.5" stroke="currentColor" strokeWidth="1.5"/>
              <rect x="8" y="21" width="20" height="3" rx="1.5" stroke="currentColor" strokeWidth="1.5"/>
              <rect x="8" y="28" width="12" height="3" rx="1.5" stroke="currentColor" strokeWidth="1.5"/>
            </svg>
            <div>Select a capability on the left to inspect it.</div>
          </div>
        )}

        {selected && (
          <>
            <CapDetailPane
              cap={selected}
              onCall={handleCall}
              calling={calling}
            />

            {callError && (
              <div
                className="card card-sm mt-3"
                style={{ borderLeft: "3px solid var(--color-red)" }}
              >
                <div className="font-bold text-sm mb-1" style={{ color: "var(--color-red)" }}>
                  Call failed
                </div>
                <div className="font-mono text-sm" style={{ color: "var(--color-ink-muted)" }}>
                  {callError}
                </div>
              </div>
            )}

            {response && (
              <>
                <hr className="divider" />
                <div className="subheading">Response</div>
                <ResponseViewer
                  response={response.r}
                  endpointUrl={endpointUrl}
                  durationMs={response.ms}
                  onExport={exportResponse}
                />
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
