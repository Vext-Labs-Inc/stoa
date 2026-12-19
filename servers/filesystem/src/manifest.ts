/**
 * manifest.ts — Stoa capability manifest for @stoa/server-filesystem.
 * Published at /.well-known/stoa.json (discovery + manifest combined at this scale).
 */

export const MANIFEST = {
  spec_version: "stoa-0.1",
  manifest_id: "stoa-server-filesystem",
  manifest_version: "1.0.0",
  vendor: {
    name: "Stoa Reference Server — Filesystem",
    homepage: "https://github.com/Vext-Labs-Inc/stoa",
    support_email: "juwel@vextlabs.ai",
    did: "did:web:stoa-filesystem.vext.ai",
    verified: false,
  },
  capabilities: [
    {
      id: "filesystem.read",
      urn: "urn:stoa:cap:filesystem.read@1.0.0",
      summary: "Read file contents from the sandbox; binary files returned as base64.",
      privacy_class: "INTERNAL",
      side_effects: {
        kind: "read",
        idempotency: "server-dedupe",
        destructive: false,
        requires_confirmation: false,
        rate_class: "read",
      },
      inputs: {
        path: { type: "string", description: "Relative path within the sandbox root." },
      },
      outputs: {
        path: { type: "string" },
        encoding: { type: "string", enum: ["base64"] },
        content: { type: "string", description: "Base64-encoded file content." },
        size_bytes: { type: "integer" },
        is_text: { type: "boolean" },
        text: { type: "string", description: "UTF-8 decoded content if is_text is true." },
      },
      errors: [
        { code: "not_found", remediation: "check-path-with-filesystem.list" },
        { code: "forbidden", remediation: "use-a-relative-path-within-sandbox" },
        { code: "validation_failed", remediation: "fix-input-and-retry" },
      ],
    },
    {
      id: "filesystem.write",
      urn: "urn:stoa:cap:filesystem.write@1.0.0",
      summary: "Write a file in the sandbox. Creates parent dirs if needed.",
      privacy_class: "INTERNAL",
      side_effects: {
        kind: "create",
        idempotency: "client-key",
        destructive: false,
        requires_confirmation: false,
        rate_class: "write",
        side_effect_class: "external.fs.write",
        compensation: "urn:stoa:cap:filesystem.delete@1.0.0",
      },
      inputs: {
        path: { type: "string", description: "Relative path within the sandbox root." },
        content: { type: "string", description: "File content." },
        encoding: { type: "string", enum: ["utf8", "base64"], default: "utf8" },
      },
      outputs: {
        path: { type: "string" },
        size_bytes: { type: "integer" },
        written_at: { type: "string", format: "date-time" },
      },
      errors: [
        { code: "forbidden", remediation: "use-a-relative-path-within-sandbox" },
        { code: "validation_failed", remediation: "fix-input-and-retry" },
      ],
    },
    {
      id: "filesystem.delete",
      urn: "urn:stoa:cap:filesystem.delete@1.0.0",
      summary: "Delete a file from the sandbox. Irreversible — no compensation path.",
      privacy_class: "INTERNAL",
      side_effects: {
        kind: "delete",
        idempotency: "client-key",
        destructive: true,
        requires_human_confirmation: true,
        rate_class: "write",
        side_effect_class: "external.fs.delete",
        compensation: null,
      },
      inputs: {
        path: { type: "string", description: "Relative path within the sandbox root." },
      },
      outputs: {
        path: { type: "string" },
        deleted_at: { type: "string", format: "date-time" },
      },
      errors: [
        { code: "not_found", remediation: "check-path-with-filesystem.list" },
        { code: "forbidden", remediation: "use-a-relative-path-within-sandbox" },
        { code: "validation_failed", remediation: "fix-input-and-retry" },
      ],
    },
    {
      id: "filesystem.list",
      urn: "urn:stoa:cap:filesystem.list@1.0.0",
      summary: "List entries in a sandbox directory.",
      privacy_class: "INTERNAL",
      side_effects: {
        kind: "read",
        idempotency: "server-dedupe",
        destructive: false,
        requires_confirmation: false,
        rate_class: "read",
      },
      inputs: {
        path: { type: "string", description: "Relative directory path. Defaults to '.'." },
      },
      outputs: {
        path: { type: "string" },
        entries: {
          type: "array",
          items: {
            type: "object",
            properties: {
              name: { type: "string" },
              type: { type: "string", enum: ["file", "directory"] },
              size: { type: "integer" },
              mtime: { type: "string", format: "date-time" },
            },
          },
        },
        count: { type: "integer" },
      },
      errors: [
        { code: "not_found", remediation: "check-path-with-filesystem.list" },
        { code: "forbidden", remediation: "use-a-relative-path-within-sandbox" },
      ],
    },
    {
      id: "filesystem.stat",
      urn: "urn:stoa:cap:filesystem.stat@1.0.0",
      summary: "Get metadata for a file or directory.",
      privacy_class: "INTERNAL",
      side_effects: {
        kind: "read",
        idempotency: "server-dedupe",
        destructive: false,
        requires_confirmation: false,
        rate_class: "read",
      },
      inputs: {
        path: { type: "string", description: "Relative path within the sandbox root." },
      },
      outputs: {
        path: { type: "string" },
        name: { type: "string" },
        type: { type: "string", enum: ["file", "directory"] },
        size: { type: "integer" },
        mtime: { type: "string", format: "date-time" },
      },
      errors: [
        { code: "not_found", remediation: "check-path-with-filesystem.list" },
        { code: "forbidden", remediation: "use-a-relative-path-within-sandbox" },
      ],
    },
    {
      id: "filesystem.search",
      urn: "urn:stoa:cap:filesystem.search@1.0.0",
      summary: "Grep-like search for a string pattern across files in a sandbox directory. Bounded to maxResults=100.",
      privacy_class: "INTERNAL",
      side_effects: {
        kind: "query",
        idempotency: "server-dedupe",
        destructive: false,
        requires_confirmation: false,
        rate_class: "read",
      },
      inputs: {
        path: { type: "string", description: "Relative directory to search. Defaults to '.'." },
        pattern: { type: "string", description: "Search string (literal match)." },
        max_results: { type: "integer", default: 100, maximum: 100 },
      },
      outputs: {
        path: { type: "string" },
        pattern: { type: "string" },
        matches: {
          type: "array",
          items: {
            type: "object",
            properties: {
              path: { type: "string" },
              line: { type: "integer" },
              text: { type: "string" },
            },
          },
        },
        count: { type: "integer" },
        truncated: { type: "boolean" },
      },
      errors: [
        { code: "validation_failed", remediation: "fix-input-and-retry" },
        { code: "forbidden", remediation: "use-a-relative-path-within-sandbox" },
      ],
    },
  ],
  conformance: {
    level: "full",
    spec: "https://github.com/Vext-Labs-Inc/stoa-spec",
  },
  rate_limits: {
    default_qps: 50,
    burst: 200,
  },
};
