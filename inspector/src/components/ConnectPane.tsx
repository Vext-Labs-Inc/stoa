/**
 * ConnectPane — paste a Stoa endpoint URL and see the vendor manifest.
 *
 * Tab: Connect
 * Shows: URL input, example endpoints, connection status, cap count.
 */

import React, { useState } from "react";
import type { StoaDiscoveryDoc, CapabilityEntry } from "../lib/types.js";
import { connect } from "../lib/discovery.js";
import { clearJwksCache } from "../lib/jwks.js";
import demos from "../examples/demos.json";

interface ConnectPaneProps {
  onConnected: (
    endpointUrl: string,
    discovery: StoaDiscoveryDoc,
    caps: CapabilityEntry[]
  ) => void;
  currentEndpoint: string | null;
  discovery: StoaDiscoveryDoc | null;
  capabilities: CapabilityEntry[];
}

export function ConnectPane({
  onConnected,
  currentEndpoint,
  discovery,
  capabilities,
}: ConnectPaneProps) {
  const [url, setUrl] = useState(currentEndpoint ?? "");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [agentJwt, setAgentJwt] = useState("");

  async function handleConnect(e: React.FormEvent) {
    e.preventDefault();
    if (!url.trim()) return;
    setLoading(true);
    setError(null);
    clearJwksCache();
    try {
      const { discovery: d, capabilities: c } = await connect(url.trim());
      onConnected(url.trim(), d, c);
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="panel" style={{ maxWidth: 640 }}>
      <div className="heading" style={{ marginBottom: 2 }}>Connect to a Stoa endpoint</div>
      <p className="muted mb-4">
        Paste any Stoa-conformant endpoint URL. The inspector fetches{" "}
        <span className="inline-code">/.well-known/stoa.json</span> from the host root
        and renders the capability catalog.
      </p>

      <form onSubmit={handleConnect}>
        <div className="field">
          <label className="label" htmlFor="endpoint-url">Endpoint URL</label>
          <input
            id="endpoint-url"
            className="input input-mono"
            type="url"
            placeholder="https://tryvext.com/v1/cap"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            disabled={loading}
          />
        </div>

        <div className="field">
          <label className="label" htmlFor="agent-jwt">Agent JWT (optional)</label>
          <input
            id="agent-jwt"
            className="input input-mono"
            type="text"
            placeholder="eyJ... — leave blank for read-only exploration"
            value={agentJwt}
            onChange={(e) => setAgentJwt(e.target.value)}
            disabled={loading}
          />
          <div className="muted text-xs mt-2">
            Used for cap invocations in the Browse and Plan tabs.
            Inspector never stores tokens — they are sent only in the request headers for the duration of your session.
          </div>
        </div>

        <div className="flex gap-2 items-center mb-4">
          <button
            type="submit"
            className="btn btn-primary"
            disabled={loading || !url.trim()}
          >
            {loading ? "Connecting..." : "Connect"}
          </button>

          {currentEndpoint && (
            <span className="muted text-sm">
              Connected to{" "}
              <span className="inline-code">
                {new URL(currentEndpoint).host}
              </span>
            </span>
          )}
        </div>
      </form>

      {error && (
        <div
          className="card card-sm mb-3"
          style={{ borderColor: "var(--color-red)", borderLeft: "3px solid var(--color-red)" }}
        >
          <div className="font-bold text-sm mb-1" style={{ color: "var(--color-red)" }}>
            Connection failed
          </div>
          <div className="font-mono text-sm" style={{ color: "var(--color-ink-muted)" }}>
            {error}
          </div>
        </div>
      )}

      {/* Example endpoints */}
      <div className="subheading mt-3">Example endpoints</div>
      <div className="flex flex-col gap-2 mb-4">
        {(demos as string[]).map((demo) => (
          <button
            key={demo}
            className="btn btn-ghost"
            style={{ justifyContent: "flex-start", fontFamily: "var(--font-mono)", fontSize: 12 }}
            onClick={() => setUrl(demo)}
          >
            {demo}
          </button>
        ))}
      </div>

      {/* Connection summary */}
      {discovery && (
        <>
          <hr className="divider" />
          <div className="subheading">Connected vendor</div>
          <div className="card">
            <div className="flex items-center gap-3 mb-2">
              <div style={{ fontWeight: 700, fontSize: 15 }}>
                {discovery.vendor.name}
              </div>
              {discovery.vendor.verified && (
                <span className="badge badge-ok">verified</span>
              )}
              {discovery.conformance?.level && (
                <span className={`badge badge-${discovery.conformance.level.toLowerCase()}`}>
                  {discovery.conformance.level}
                </span>
              )}
            </div>

            {discovery.vendor.homepage && (
              <div className="muted text-sm mb-1">
                <a
                  href={discovery.vendor.homepage}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ color: "var(--color-blue)" }}
                >
                  {discovery.vendor.homepage}
                </a>
              </div>
            )}

            <div className="text-sm" style={{ fontFamily: "var(--font-mono)", marginTop: 8 }}>
              <div>spec_version: <span className="inline-code">{discovery.spec_version}</span></div>
              {discovery.manifest_url && (
                <div>manifest_url: <span className="inline-code">{discovery.manifest_url}</span></div>
              )}
              {discovery.auth && (
                <div>auth: <span className="inline-code">{discovery.auth.kinds.join(", ")}</span></div>
              )}
              {discovery.rate_limits && (
                <div>rate_limits: <span className="inline-code">{discovery.rate_limits.default_qps} req/s</span></div>
              )}
            </div>

            <div className="mt-3 muted text-sm">
              {capabilities.length} {capabilities.length === 1 ? "capability" : "capabilities"} in manifest
            </div>
          </div>
        </>
      )}
    </div>
  );
}
