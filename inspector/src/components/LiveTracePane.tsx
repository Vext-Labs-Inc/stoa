/**
 * LiveTracePane — SSE subscription to /v1/subscribe.
 *
 * Connects to <endpoint>/v1/subscribe?res=<urn>&since=<version>
 * (or the host root + /v1/subscribe). Renders incoming state-delta events
 * in a scrolling list with collapsible JSON.
 */

import React, { useState, useEffect, useRef, useCallback } from "react";
import type { LiveTraceEvent } from "../lib/types.js";
import { hostRoot } from "../lib/discovery.js";
import { CodeBlock } from "./ui/CodeBlock.js";

interface LiveTracePaneProps {
  endpointUrl: string;
}

export function LiveTracePane({ endpointUrl }: LiveTracePaneProps) {
  const [resourceUrn, setResourceUrn] = useState(
    "urn:stoa:res:example.contact:1"
  );
  const [sinceVersion, setSinceVersion] = useState("v0");
  const [connected, setConnected] = useState(false);
  const [events, setEvents] = useState<LiveTraceEvent[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const esRef = useRef<EventSource | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const disconnect = useCallback(() => {
    esRef.current?.close();
    esRef.current = null;
    setConnected(false);
  }, []);

  const connect = useCallback(() => {
    disconnect();
    setError(null);
    setEvents([]);

    const base = hostRoot(endpointUrl);
    const url = `${base}/v1/subscribe?res=${encodeURIComponent(resourceUrn)}&since=${encodeURIComponent(sinceVersion)}`;

    try {
      const es = new EventSource(url);
      esRef.current = es;

      es.onopen = () => setConnected(true);

      es.onmessage = (e: MessageEvent) => {
        try {
          const raw = e.data as string;
          const data = JSON.parse(raw) as Record<string, unknown>;

          const event: LiveTraceEvent = {
            id: String(data["id"] ?? e.lastEventId ?? Date.now()),
            ts: typeof data["ts"] === "number" ? data["ts"] : Date.now(),
            resource: typeof data["resource"] === "string" ? data["resource"] : resourceUrn,
            version: typeof data["version"] === "number" ? data["version"] : 0,
            agent_did: typeof data["agent_did"] === "string" ? data["agent_did"] : undefined,
            ops: Array.isArray(data["ops"])
              ? (data["ops"] as Array<Record<string, unknown>>).map((op) => ({
                  op: String(op["op"] ?? "patch"),
                  path: String(op["path"] ?? "/"),
                  value: op["value"],
                  value_hash: op["value_hash"] ? String(op["value_hash"]) : undefined,
                }))
              : [],
            raw,
          };

          setEvents((prev) => [event, ...prev].slice(0, 500));
          bottomRef.current?.scrollIntoView({ behavior: "smooth" });
        } catch {
          // Non-JSON event — store raw
          const raw = String(e.data);
          setEvents((prev) =>
            [
              {
                id: String(Date.now()),
                ts: Date.now(),
                resource: resourceUrn,
                version: 0,
                ops: [],
                raw,
              },
              ...prev,
            ].slice(0, 500)
          );
        }
      };

      es.onerror = () => {
        setError("SSE connection lost. The endpoint may not support /v1/subscribe.");
        setConnected(false);
        es.close();
      };
    } catch (err) {
      setError(String(err));
    }
  }, [endpointUrl, resourceUrn, sinceVersion, disconnect]);

  // Cleanup on unmount
  useEffect(() => () => disconnect(), [disconnect]);

  function toggleExpand(id: string) {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <div className="panel">
      <div className="heading mb-1">Live trace</div>
      <p className="muted mb-3">
        Subscribe to state-delta events via SSE ({" "}
        <span className="inline-code font-mono">/v1/subscribe</span>).
        Each event is a resource state-delta emitted by a Stoa edge.
      </p>

      {/* Connection form */}
      <div className="card mb-3">
        <div className="flex gap-3 items-end" style={{ flexWrap: "wrap" }}>
          <div className="field" style={{ flex: 2, minWidth: 200, marginBottom: 0 }}>
            <label className="label">Resource URN</label>
            <input
              className="input input-mono"
              placeholder="urn:stoa:res:example.contact:1"
              value={resourceUrn}
              onChange={(e) => setResourceUrn(e.target.value)}
              disabled={connected}
            />
          </div>
          <div className="field" style={{ minWidth: 100, marginBottom: 0 }}>
            <label className="label">Since version</label>
            <input
              className="input input-mono"
              placeholder="v0"
              value={sinceVersion}
              onChange={(e) => setSinceVersion(e.target.value)}
              disabled={connected}
            />
          </div>
          <button
            className={`btn ${connected ? "btn-ghost" : "btn-primary"}`}
            onClick={connected ? disconnect : connect}
          >
            {connected ? "Disconnect" : "Subscribe"}
          </button>
          {events.length > 0 && !connected && (
            <button
              className="btn btn-ghost"
              onClick={() => setEvents([])}
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Status */}
      {connected && (
        <div className="flex items-center gap-2 mb-3">
          <div
            style={{
              width: 8,
              height: 8,
              borderRadius: "50%",
              background: "var(--color-green)",
              animation: "pulse 2s infinite",
            }}
          />
          <span className="text-sm" style={{ color: "var(--color-green)" }}>
            Connected — waiting for events
          </span>
          <span className="muted text-xs">({events.length} received)</span>
        </div>
      )}

      {error && (
        <div
          className="card card-sm mb-3"
          style={{ borderLeft: "3px solid var(--color-red)" }}
        >
          <div className="text-sm" style={{ color: "var(--color-red)" }}>
            {error}
          </div>
          <div className="muted text-xs mt-1">
            To test locally: run a Stoa-conformant server at{" "}
            <span className="inline-code">{hostRoot(endpointUrl)}/v1/subscribe</span>{" "}
            that emits JSON state-delta events as SSE.
          </div>
        </div>
      )}

      {/* Event list */}
      <div
        style={{
          border: "var(--border)",
          borderRadius: "var(--radius-lg)",
          overflow: "hidden",
          maxHeight: "calc(100vh - 320px)",
          overflowY: "auto",
        }}
      >
        {events.length === 0 && !connected && (
          <div className="empty-state">
            <svg className="empty-icon" viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg">
              <circle cx="20" cy="20" r="14" stroke="currentColor" strokeWidth="1.5"/>
              <path d="M20 12v8l4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
            </svg>
            <div>No events yet. Subscribe to a resource URN to start.</div>
          </div>
        )}

        {events.map((event) => (
          <div key={event.id} className="event-row">
            <div className="flex items-start gap-3">
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="flex gap-2 items-center mb-1" style={{ flexWrap: "wrap" }}>
                  <span className="event-ts">
                    {new Date(event.ts).toISOString()}
                  </span>
                  <span className="event-resource truncate">{event.resource}</span>
                  <span className="badge badge-pending" style={{ fontSize: 10 }}>
                    v{event.version}
                  </span>
                  {event.agent_did && (
                    <span className="muted text-xs truncate">{event.agent_did}</span>
                  )}
                </div>

                <div className="flex gap-1" style={{ flexWrap: "wrap" }}>
                  {event.ops.map((op, i) => (
                    <span key={i} className={`event-op event-op-${op.op}`}>
                      {op.op} {op.path}
                    </span>
                  ))}
                </div>
              </div>

              <button
                className="btn btn-ghost"
                style={{ padding: "2px 8px", fontSize: 10, flexShrink: 0 }}
                onClick={() => toggleExpand(event.id)}
              >
                {expandedIds.has(event.id) ? "hide" : "raw"}
              </button>
            </div>

            {expandedIds.has(event.id) && (
              <div className="mt-2">
                <CodeBlock
                  value={(() => {
                    try {
                      return JSON.parse(event.raw);
                    } catch {
                      return event.raw;
                    }
                  })()}
                  maxHeight={200}
                />
              </div>
            )}
          </div>
        ))}

        <div ref={bottomRef} />
      </div>

      <style>{`
        @keyframes pulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.4; }
        }
      `}</style>
    </div>
  );
}
