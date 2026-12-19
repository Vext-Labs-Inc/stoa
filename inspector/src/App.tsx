/**
 * App — tab router for the Stoa Inspector.
 *
 * Tabs: Connect / Browse / Plan / Trace / Conformance
 *
 * Shared state: endpointUrl, agentJwt, discovery doc, capability list.
 * Tabs that require a connection show a prompt when not connected.
 */

import React, { useState } from "react";
import type { StoaDiscoveryDoc, CapabilityEntry } from "./lib/types.js";
import { ConnectPane } from "./components/ConnectPane.js";
import { BrowsePane } from "./components/BrowsePane.js";
import { PlanCanvas } from "./components/PlanCanvas.js";
import { LiveTracePane } from "./components/LiveTracePane.js";
import { ConformancePane } from "./components/ConformancePane.js";

type Tab = "connect" | "browse" | "plan" | "trace" | "conformance";

const TABS: { id: Tab; label: string }[] = [
  { id: "connect", label: "Connect" },
  { id: "browse", label: "Browse" },
  { id: "plan", label: "Plan" },
  { id: "trace", label: "Trace" },
  { id: "conformance", label: "Conformance" },
];

export function App() {
  const [tab, setTab] = useState<Tab>("connect");
  const [endpointUrl, setEndpointUrl] = useState<string | null>(null);
  const [agentJwt, setAgentJwt] = useState<string>("");
  const [discovery, setDiscovery] = useState<StoaDiscoveryDoc | null>(null);
  const [capabilities, setCapabilities] = useState<CapabilityEntry[]>([]);

  function handleConnected(
    url: string,
    doc: StoaDiscoveryDoc,
    caps: CapabilityEntry[]
  ) {
    setEndpointUrl(url);
    setDiscovery(doc);
    setCapabilities(caps);
    // Auto-navigate to Browse if we got caps
    if (caps.length > 0) {
      setTab("browse");
    }
  }

  function requireConnection() {
    return (
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 12,
          padding: 60,
          color: "var(--color-ink-muted)",
          flex: 1,
        }}
      >
        <svg
          width="40"
          height="40"
          viewBox="0 0 40 40"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          style={{ opacity: 0.3 }}
        >
          <circle cx="20" cy="20" r="14" stroke="currentColor" strokeWidth="1.5" />
          <path
            d="M14 20h12M20 14l6 6-6 6"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <div>Connect to a Stoa endpoint first.</div>
        <button
          className="btn btn-primary"
          onClick={() => setTab("connect")}
        >
          Go to Connect
        </button>
      </div>
    );
  }

  return (
    <div className="app">
      {/* Header */}
      <header className="app-header">
        <div className="app-logo">
          {/* Stoa columns icon — inline SVG */}
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <rect x="2" y="2" width="20" height="2" rx="0.5" fill="#0B0B0B" />
            <rect x="2" y="2" width="20" height="0.5" fill="#FFAE00" />
            <rect x="4" y="4" width="2" height="14" fill="#FFAE00" opacity="0.9" />
            <rect x="11" y="4" width="2" height="14" fill="#FFAE00" opacity="0.85" />
            <rect x="18" y="4" width="2" height="14" fill="#FFAE00" opacity="0.8" />
            <rect x="2" y="18" width="20" height="2" rx="0.5" fill="#0B0B0B" />
            <rect x="2" y="20" width="20" height="1" fill="#FFAE00" opacity="0.4" />
          </svg>
          stoa inspector
          <span className="app-logo-badge">v0</span>
        </div>

        {endpointUrl && (
          <span
            className="muted text-xs font-mono"
            style={{ maxWidth: 300, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
          >
            {endpointUrl}
          </span>
        )}

        {/* Tab nav */}
        <nav className="app-tabs">
          {TABS.map((t) => (
            <button
              key={t.id}
              className={`app-tab ${tab === t.id ? "active" : ""}`}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </nav>
      </header>

      {/* Body */}
      <main className="app-body">
        {tab === "connect" && (
          <ConnectPane
            onConnected={handleConnected}
            currentEndpoint={endpointUrl}
            discovery={discovery}
            capabilities={capabilities}
          />
        )}

        {tab === "browse" &&
          (endpointUrl ? (
            <BrowsePane
              capabilities={capabilities}
              endpointUrl={endpointUrl}
              agentJwt={agentJwt}
            />
          ) : (
            requireConnection()
          ))}

        {tab === "plan" &&
          (endpointUrl ? (
            <PlanCanvas
              capabilities={capabilities}
              endpointUrl={endpointUrl}
              agentJwt={agentJwt}
            />
          ) : (
            requireConnection()
          ))}

        {tab === "trace" &&
          (endpointUrl ? (
            <LiveTracePane endpointUrl={endpointUrl} />
          ) : (
            requireConnection()
          ))}

        {tab === "conformance" &&
          (endpointUrl ? (
            <ConformancePane
              endpointUrl={endpointUrl}
              capabilities={capabilities}
              vendorName={discovery?.vendor.name ?? "unknown"}
            />
          ) : (
            requireConnection()
          ))}
      </main>
    </div>
  );
}
