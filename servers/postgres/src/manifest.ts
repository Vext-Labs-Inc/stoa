/**
 * manifest.ts — Stoa capability manifest for @stoa/server-postgres.
 */

export const MANIFEST = {
  spec_version: "stoa-0.1",
  manifest_id: "stoa-server-postgres",
  manifest_version: "1.0.0",
  vendor: {
    name: "Stoa Reference Server — Postgres",
    homepage: "https://github.com/Vext-Labs-Inc/stoa",
    support_email: "juwel@vextlabs.ai",
    did: "did:web:stoa-postgres.vext.ai",
    verified: false,
  },
  capabilities: [
    {
      id: "postgres.query",
      urn: "urn:stoa:cap:postgres.query@1.0.0",
      summary: "Run a read-only SQL SELECT query and return rows. Non-SELECT statements are rejected. Rows capped at maxRows (default 1000).",
      privacy_class: "INTERNAL",
      side_effects: {
        kind: "query",
        idempotency: "server-dedupe",
        destructive: false,
        requires_confirmation: false,
        rate_class: "read",
      },
      inputs: {
        sql: { type: "string", description: "SELECT SQL query. Non-SELECT is rejected." },
        params: { type: "array", description: "Positional query parameters ($1, $2, ...)." },
        max_rows: { type: "integer", default: 1000, maximum: 1000 },
        result_privacy_class: {
          type: "string",
          enum: ["PII", "PHI", "FINANCIAL", "INTERNAL"],
          default: "INTERNAL",
          description: "Declares how downstream consumers must handle the returned rows.",
        },
      },
      outputs: {
        rows: { type: "array" },
        count: { type: "integer" },
        truncated: { type: "boolean" },
        result_privacy_class: { type: "string" },
      },
      errors: [
        { code: "forbidden", remediation: "only-SELECT-statements-are-allowed" },
        { code: "validation_failed", remediation: "fix-input-and-retry" },
        { code: "service_unavailable", remediation: "check-database-url-and-retry" },
      ],
    },
    {
      id: "postgres.list_tables",
      urn: "urn:stoa:cap:postgres.list_tables@1.0.0",
      summary: "List tables in a schema via information_schema. Defaults to 'public'.",
      privacy_class: "INTERNAL",
      side_effects: { kind: "read", idempotency: "server-dedupe", destructive: false, rate_class: "read" },
      inputs: {
        schema: { type: "string", default: "public", description: "Postgres schema name." },
      },
      outputs: {
        schema: { type: "string" },
        tables: { type: "array", items: { type: "object" } },
        count: { type: "integer" },
        truncated: { type: "boolean" },
      },
      errors: [
        { code: "validation_failed", remediation: "fix-input-and-retry" },
        { code: "service_unavailable", remediation: "check-database-url-and-retry" },
      ],
    },
    {
      id: "postgres.get_schema",
      urn: "urn:stoa:cap:postgres.get_schema@1.0.0",
      summary: "Get column definitions (name, type, nullable, default) for a table.",
      privacy_class: "INTERNAL",
      side_effects: { kind: "read", idempotency: "server-dedupe", destructive: false, rate_class: "read" },
      inputs: {
        table: { type: "string", description: "Table name." },
        schema: { type: "string", default: "public" },
      },
      outputs: {
        schema: { type: "string" },
        table: { type: "string" },
        columns: { type: "array", items: { type: "object" } },
        count: { type: "integer" },
      },
      errors: [
        { code: "not_found", remediation: "check-table-name-with-postgres.list_tables" },
        { code: "validation_failed", remediation: "fix-input-and-retry" },
        { code: "service_unavailable", remediation: "check-database-url-and-retry" },
      ],
    },
    {
      id: "postgres.get_indexes",
      urn: "urn:stoa:cap:postgres.get_indexes@1.0.0",
      summary: "List indexes for a table, including primary key, unique constraints, and index type.",
      privacy_class: "INTERNAL",
      side_effects: { kind: "read", idempotency: "server-dedupe", destructive: false, rate_class: "read" },
      inputs: {
        table: { type: "string" },
        schema: { type: "string", default: "public" },
      },
      outputs: {
        schema: { type: "string" },
        table: { type: "string" },
        indexes: { type: "array", items: { type: "object" } },
        count: { type: "integer" },
      },
      errors: [
        { code: "validation_failed", remediation: "fix-input-and-retry" },
        { code: "service_unavailable", remediation: "check-database-url-and-retry" },
      ],
    },
    {
      id: "postgres.explain",
      urn: "urn:stoa:cap:postgres.explain@1.0.0",
      summary: "EXPLAIN (no ANALYZE) a SELECT query and return the query plan as JSON. Does not execute the query.",
      privacy_class: "INTERNAL",
      side_effects: { kind: "read", idempotency: "server-dedupe", destructive: false, rate_class: "read" },
      inputs: {
        sql: { type: "string", description: "SELECT SQL query to explain." },
      },
      outputs: {
        sql: { type: "string" },
        plan: { type: "object", description: "Postgres EXPLAIN JSON output." },
        analyzed: { type: "boolean", description: "Always false — ANALYZE is not run." },
      },
      errors: [
        { code: "forbidden", remediation: "only-SELECT-statements-are-allowed" },
        { code: "validation_failed", remediation: "fix-input-and-retry" },
        { code: "service_unavailable", remediation: "check-database-url-and-retry" },
      ],
    },
  ],
  conformance: { level: "full", spec: "https://github.com/Vext-Labs-Inc/stoa-spec" },
  rate_limits: { default_qps: 50, burst: 150 },
};
