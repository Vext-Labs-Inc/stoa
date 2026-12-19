/**
 * CodeBlock — syntax-highlighted JSON display.
 * Uses simple regex-based coloring; no external dep.
 */

import React from "react";

interface CodeBlockProps {
  value: unknown;
  maxHeight?: number;
  label?: string;
}

function highlight(json: string): string {
  return json
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(
      /("(\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+\-]?\d+)?)/g,
      (match) => {
        let cls = "color:#A78BFA"; // number
        if (/^"/.test(match)) {
          if (/:$/.test(match)) {
            cls = "color:#93C5FD"; // key
          } else {
            cls = "color:#6EE7B7"; // string
          }
        } else if (/true|false/.test(match)) {
          cls = "color:#FCD34D"; // boolean
        } else if (/null/.test(match)) {
          cls = "color:#F87171"; // null
        }
        return `<span style="${cls}">${match}</span>`;
      }
    );
}

export function CodeBlock({ value, maxHeight = 480, label }: CodeBlockProps) {
  const json = JSON.stringify(value, null, 2);
  const highlighted = highlight(json);

  const handleCopy = () => {
    navigator.clipboard.writeText(json).catch(() => {});
  };

  return (
    <div style={{ position: "relative" }}>
      {label && <div className="subheading" style={{ marginBottom: 6 }}>{label}</div>}
      <button
        onClick={handleCopy}
        className="btn btn-ghost"
        style={{
          position: "absolute",
          top: label ? 22 : 6,
          right: 6,
          padding: "2px 8px",
          fontSize: 11,
          zIndex: 1,
        }}
        title="Copy to clipboard"
      >
        copy
      </button>
      <div
        className="code-block"
        style={{ maxHeight }}
        dangerouslySetInnerHTML={{ __html: highlighted }}
      />
    </div>
  );
}
