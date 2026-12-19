/**
 * CapDetailPane — right panel showing cap details and generated input form.
 *
 * Renders: URN, summary, side_effect_class, idempotency, scopes, errors,
 * compensation URN, knowledge artifact link, decision tree summary.
 * Below the metadata: a generated form from cap.inputs JSON Schema.
 */

import React, { useState } from "react";
import type { CapabilityEntry } from "../lib/types.js";
import { KindChip, Badge } from "./ui/Badge.js";

interface CapDetailPaneProps {
  cap: CapabilityEntry;
  onCall: (input: Record<string, unknown>) => void;
  calling: boolean;
}

type FieldValue = string | boolean | number;

export function CapDetailPane({ cap, onCall, calling }: CapDetailPaneProps) {
  const [formValues, setFormValues] = useState<Record<string, FieldValue>>({});
  const [rawJson, setRawJson] = useState("");
  const [useRawJson, setUseRawJson] = useState(false);
  const [jsonError, setJsonError] = useState<string | null>(null);

  const schema = cap.inputs as Record<string, unknown> | undefined;
  const properties = schema?.["properties"] as Record<string, Record<string, unknown>> | undefined;
  const required = (schema?.["required"] as string[]) ?? [];

  function handleFieldChange(key: string, value: FieldValue) {
    setFormValues((prev) => ({ ...prev, [key]: value }));
  }

  function buildInput(): Record<string, unknown> {
    if (useRawJson) {
      return JSON.parse(rawJson || "{}");
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(formValues)) {
      if (v !== "") out[k] = v;
    }
    return out;
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setJsonError(null);
    try {
      const input = buildInput();
      onCall(input);
    } catch (err) {
      setJsonError(`JSON parse error: ${String(err)}`);
    }
  }

  return (
    <div>
      {/* Header */}
      <div className="flex items-start gap-3 mb-3" style={{ flexWrap: "wrap" }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            className="font-mono font-bold"
            style={{ fontSize: 13, wordBreak: "break-all", marginBottom: 4 }}
          >
            {cap.urn ?? `urn:stoa:cap:${cap.id}`}
          </div>
          <div style={{ fontSize: 14, color: "var(--color-ink-muted)" }}>
            {cap.summary}
          </div>
        </div>
      </div>

      {/* Metadata */}
      <div className="card mb-3">
        <div className="subheading">Capability metadata</div>
        <table style={{ fontSize: 12, width: "100%", borderCollapse: "collapse" }}>
          <tbody>
            {cap.side_effects?.kind && (
              <MetaRow label="side_effect_class">
                <KindChip kind={cap.side_effects.kind} />
              </MetaRow>
            )}
            {cap.side_effects?.idempotency && (
              <MetaRow label="idempotency">
                <span className="inline-code">{cap.side_effects.idempotency}</span>
              </MetaRow>
            )}
            {cap.side_effects?.destructive && (
              <MetaRow label="destructive">
                <Badge variant="error">yes</Badge>
              </MetaRow>
            )}
            {cap.side_effects?.requires_confirmation && (
              <MetaRow label="requires_confirmation">
                <Badge variant="warn">yes</Badge>
              </MetaRow>
            )}
            {cap.scopes && cap.scopes.length > 0 && (
              <MetaRow label="scopes_required">
                <div className="flex gap-2" style={{ flexWrap: "wrap" }}>
                  {cap.scopes.map((s) => (
                    <span key={s} className="inline-code">{s}</span>
                  ))}
                </div>
              </MetaRow>
            )}
            {cap.compensation_urn || cap.side_effects?.rollback ? (
              <MetaRow label="compensation_urn">
                <span className="inline-code font-mono" style={{ fontSize: 11 }}>
                  {cap.compensation_urn ?? cap.side_effects?.rollback}
                </span>
              </MetaRow>
            ) : null}
            {cap.knowledge_url && (
              <MetaRow label="knowledge_artifact">
                <a
                  href={cap.knowledge_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ color: "var(--color-blue)", fontSize: 11 }}
                >
                  {cap.knowledge_url}
                </a>
              </MetaRow>
            )}
            {cap.decision_tree_summary && (
              <MetaRow label="decision_tree">
                <span style={{ color: "var(--color-ink-muted)" }}>
                  {cap.decision_tree_summary}
                </span>
              </MetaRow>
            )}
          </tbody>
        </table>
      </div>

      {/* Errors */}
      {cap.errors && cap.errors.length > 0 && (
        <div className="card mb-3">
          <div className="subheading">Declared errors</div>
          <table style={{ fontSize: 12, width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr>
                <th
                  style={{
                    textAlign: "left",
                    paddingBottom: 6,
                    color: "var(--color-ink-muted)",
                    fontWeight: 600,
                    fontSize: 11,
                    paddingRight: 16,
                  }}
                >
                  Code
                </th>
                <th
                  style={{
                    textAlign: "left",
                    paddingBottom: 6,
                    color: "var(--color-ink-muted)",
                    fontWeight: 600,
                    fontSize: 11,
                  }}
                >
                  Remediation
                </th>
              </tr>
            </thead>
            <tbody>
              {cap.errors.map((err) => (
                <tr key={err.code}>
                  <td style={{ paddingBottom: 4, paddingRight: 16, verticalAlign: "top" }}>
                    <span className="inline-code">{err.code}</span>
                  </td>
                  <td
                    style={{
                      paddingBottom: 4,
                      color: "var(--color-ink-muted)",
                      verticalAlign: "top",
                    }}
                  >
                    {err.remediation}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Input form */}
      <div className="card">
        <div className="flex items-center gap-3 mb-3">
          <div className="subheading" style={{ marginBottom: 0 }}>
            Call cap
          </div>
          <div className="ml-auto flex gap-2">
            <button
              type="button"
              className={`btn btn-ghost text-xs`}
              style={{ padding: "3px 10px", fontSize: 11 }}
              onClick={() => setUseRawJson(false)}
            >
              {!useRawJson ? "Form (active)" : "Form"}
            </button>
            <button
              type="button"
              className={`btn btn-ghost text-xs`}
              style={{ padding: "3px 10px", fontSize: 11 }}
              onClick={() => setUseRawJson(true)}
            >
              {useRawJson ? "Raw JSON (active)" : "Raw JSON"}
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit}>
          {!useRawJson && properties && Object.keys(properties).length > 0 ? (
            Object.entries(properties).map(([key, schema]) => (
              <SchemaField
                key={key}
                fieldKey={key}
                schema={schema}
                required={required.includes(key)}
                value={formValues[key] ?? ""}
                onChange={(v) => handleFieldChange(key, v)}
              />
            ))
          ) : !useRawJson ? (
            <div className="muted text-sm mb-3">
              No input schema declared for this cap — use Raw JSON to supply inputs.
            </div>
          ) : null}

          {useRawJson && (
            <div className="field">
              <label className="label">Input JSON</label>
              <textarea
                className="input input-mono textarea"
                placeholder='{"key": "value"}'
                value={rawJson}
                onChange={(e) => setRawJson(e.target.value)}
                style={{ minHeight: 120 }}
              />
            </div>
          )}

          {jsonError && (
            <div className="muted text-sm mb-2" style={{ color: "var(--color-red)" }}>
              {jsonError}
            </div>
          )}

          <button
            type="submit"
            className="btn btn-amber w-full"
            disabled={calling}
          >
            {calling ? "Calling..." : "Call cap"}
          </button>
        </form>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function MetaRow({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <tr>
      <td
        style={{
          paddingBottom: 6,
          paddingRight: 16,
          color: "var(--color-ink-muted)",
          fontWeight: 600,
          fontSize: 11,
          verticalAlign: "top",
          whiteSpace: "nowrap",
        }}
      >
        {label}
      </td>
      <td style={{ paddingBottom: 6, verticalAlign: "top" }}>{children}</td>
    </tr>
  );
}

function SchemaField({
  fieldKey,
  schema,
  required,
  value,
  onChange,
}: {
  fieldKey: string;
  schema: Record<string, unknown>;
  required: boolean;
  value: FieldValue;
  onChange: (v: FieldValue) => void;
}) {
  const type = schema["type"] as string | undefined;
  const description = schema["description"] as string | undefined;
  const enumValues = schema["enum"] as string[] | undefined;

  return (
    <div className="field">
      <label className="label">
        {fieldKey}
        {required && (
          <span style={{ color: "var(--color-red)", marginLeft: 2 }}>*</span>
        )}
      </label>

      {description && (
        <div className="muted text-xs mb-1">{description}</div>
      )}

      {enumValues ? (
        <select
          className="input"
          value={String(value)}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="">— select —</option>
          {enumValues.map((v) => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </select>
      ) : type === "boolean" ? (
        <select
          className="input"
          value={String(value)}
          onChange={(e) => onChange(e.target.value === "true")}
        >
          <option value="true">true</option>
          <option value="false">false</option>
        </select>
      ) : type === "integer" || type === "number" ? (
        <input
          type="number"
          className="input input-mono"
          value={String(value)}
          onChange={(e) => onChange(Number(e.target.value))}
        />
      ) : (
        <input
          type="text"
          className="input input-mono"
          value={String(value)}
          onChange={(e) => onChange(e.target.value)}
          placeholder={schema["example"] as string | undefined}
        />
      )}
    </div>
  );
}
