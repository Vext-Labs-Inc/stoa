/**
 * manifest.ts — Stoa capability manifest for @stoa/server-sqlite.
 */

export const MANIFEST = {
  spec_version: "stoa-0.1",
  manifest_id: "stoa-server-sqlite",
  manifest_version: "1.0.0",
  vendor: {
    name: "Stoa Reference Server — SQLite",
    homepage: "https://github.com/Vext-Labs-Inc/stoa",
    support_email: "juwel@vextlabs.ai",
    did: "did:web:stoa-sqlite.vext.ai",
    verified: false,
  },
  capabilities: [
    {
      id: "sqlite.query",
      urn: "urn:stoa:cap:sqlite.query@1.0.0",
      summary: "Run a read-only SELECT query against the configured SQLite database. Non-SELECT statements are rejected at the regex and PRAGMA query_only layers.",
      privacy_class: "INTERNAL",
      side_effects: {
        kind: "query",
        idempotency: "server-dedupe",
        destructive: false,
        requires_confirmation: false,
        rate_class: "read",
      },
      inputs: {
        sql: { type: "string", description: "SELECT statement to execute. Must start with SELECT, WITH, EXPLAIN, or PRAGMA." },
        params: { type: "array", description: "Positional parameters for parameterized queries.", default: [] },
        max_rows: { type: "integer", description: "Maximum rows to return. Capped at 1000.", default: 1000, maximum: 1000 },
      },
      outputs: {
        sql: { type: "string" },
        rows: { type: "array", items: { type: "object" } },
        row_count: { type: "integer" },
        truncated: { type: "boolean", description: "True if results were truncated at max_rows." },
        max_rows: { type: "integer" },
      },
      errors: [
        { code: "validation_failed", remediation: "fix-input-and-retry" },
        { code: "forbidden", remediation: "only-SELECT-WITH-EXPLAIN-PRAGMA-allowed" },
        { code: "db_error", remediation: "check-sql-syntax-with-sqlite.explain" },
      ],
    },
    {
      id: "sqlite.list_tables",
      urn: "urn:stoa:cap:sqlite.list_tables@1.0.0",
      summary: "List all tables (and optionally views) in the SQLite database via sqlite_master.",
      privacy_class: "INTERNAL",
      side_effects: {
        kind: "query",
        idempotency: "server-dedupe",
        destructive: false,
        requires_confirmation: false,
        rate_class: "read",
      },
      inputs: {
        include_views: { type: "boolean", description: "Also list views. Default false.", default: false },
      },
      outputs: {
        tables: { type: "array", items: { type: "object", properties: { name: { type: "string" }, type: { type: "string" } } } },
        count: { type: "integer" },
        include_views: { type: "boolean" },
      },
      errors: [
        { code: "db_error", remediation: "check-db-connection" },
      ],
    },
    {
      id: "sqlite.get_schema",
      urn: "urn:stoa:cap:sqlite.get_schema@1.0.0",
      summary: "Get column definitions for a table via PRAGMA table_info(<table>).",
      privacy_class: "INTERNAL",
      side_effects: {
        kind: "query",
        idempotency: "server-dedupe",
        destructive: false,
        requires_confirmation: false,
        rate_class: "read",
      },
      inputs: {
        table: { type: "string", description: "Table name. Alphanumeric and underscore only." },
      },
      outputs: {
        table: { type: "string" },
        columns: {
          type: "array",
          items: {
            type: "object",
            properties: {
              cid: { type: "integer" },
              name: { type: "string" },
              type: { type: "string" },
              notnull: { type: "integer" },
              dflt_value: { type: "string" },
              pk: { type: "integer" },
            },
          },
        },
        column_count: { type: "integer" },
      },
      errors: [
        { code: "not_found", remediation: "check-table-name-with-sqlite.list_tables" },
        { code: "forbidden", remediation: "table-name-must-be-alphanumeric" },
        { code: "validation_failed", remediation: "fix-input-and-retry" },
      ],
    },
    {
      id: "sqlite.get_indexes",
      urn: "urn:stoa:cap:sqlite.get_indexes@1.0.0",
      summary: "List indexes on a table via PRAGMA index_list(<table>).",
      privacy_class: "INTERNAL",
      side_effects: {
        kind: "query",
        idempotency: "server-dedupe",
        destructive: false,
        requires_confirmation: false,
        rate_class: "read",
      },
      inputs: {
        table: { type: "string", description: "Table name. Alphanumeric and underscore only." },
      },
      outputs: {
        table: { type: "string" },
        indexes: {
          type: "array",
          items: {
            type: "object",
            properties: {
              seq: { type: "integer" },
              name: { type: "string" },
              unique: { type: "integer" },
              origin: { type: "string" },
              partial: { type: "integer" },
            },
          },
        },
        count: { type: "integer" },
      },
      errors: [
        { code: "forbidden", remediation: "table-name-must-be-alphanumeric" },
        { code: "validation_failed", remediation: "fix-input-and-retry" },
      ],
    },
    {
      id: "sqlite.explain",
      urn: "urn:stoa:cap:sqlite.explain@1.0.0",
      summary: "Run EXPLAIN QUERY PLAN on a SELECT statement. Returns the query plan as a JSON array of plan steps.",
      privacy_class: "INTERNAL",
      side_effects: {
        kind: "query",
        idempotency: "server-dedupe",
        destructive: false,
        requires_confirmation: false,
        rate_class: "read",
      },
      inputs: {
        sql: { type: "string", description: "SELECT statement to explain. Non-SELECT statements are rejected." },
      },
      outputs: {
        sql: { type: "string" },
        plan: { type: "array", items: { type: "object" }, description: "Array of EXPLAIN QUERY PLAN rows." },
        plan_steps: { type: "integer" },
      },
      errors: [
        { code: "validation_failed", remediation: "fix-input-and-retry" },
        { code: "forbidden", remediation: "only-SELECT-WITH-EXPLAIN-PRAGMA-allowed" },
        { code: "db_error", remediation: "fix-sql-syntax" },
      ],
    },
  ],
  conformance: {
    level: "full",
    spec: "https://github.com/Vext-Labs-Inc/stoa-spec",
  },
  rate_limits: {
    default_qps: 20,
    burst: 100,
  },
};
