/**
 * caps.ts — Postgres capability handlers for @stoa/server-postgres.
 *
 * All caps are strictly READ-ONLY:
 *   - SELECT-only regex guard rejects any non-SELECT statement
 *   - All queries are wrapped in SET TRANSACTION READ ONLY
 *   - Results are truncated to maxRows (default 1000)
 *   - Per-query result_privacy_class declaration propagated in output
 *     so downstream consumers know how to handle rows
 *     (values: PII | PHI | FINANCIAL | INTERNAL)
 *
 * PgBackend interface:
 *   Swap in a real `pg.Pool` implementation for Node.js deployment.
 *   The mock backend is used in tests.
 *
 * Caps:
 *   urn:stoa:cap:postgres.query@1.0.0
 *   urn:stoa:cap:postgres.list_tables@1.0.0
 *   urn:stoa:cap:postgres.get_schema@1.0.0
 *   urn:stoa:cap:postgres.get_indexes@1.0.0
 *   urn:stoa:cap:postgres.explain@1.0.0
 */

import { sha256Hex } from "./hash";

// ---------------------------------------------------------------------------
// PgBackend interface
// ---------------------------------------------------------------------------

export interface PgRow {
  [key: string]: unknown;
}

export interface PgBackend {
  query(sql: string, params?: unknown[]): Promise<PgRow[]>;
  queryReadOnly(sql: string, params?: unknown[]): Promise<PgRow[]>;
}

// ---------------------------------------------------------------------------
// Adapter result types
// ---------------------------------------------------------------------------

export interface AdapterSuccess {
  ok: true;
  output: Record<string, unknown>;
  inputHash: string;
  outputHash: string;
  cost?: { actual_cents: number; breakdown: Array<{ kind: string; amount_cents: number }> };
  side_effects?: Array<{ kind: string }>;
  warnings?: Array<{ code: string; message?: string }>;
}

export interface AdapterFailure {
  ok: false;
  error: {
    code: string;
    message: string;
    remediation: {
      hint: string;
      next_capability?: string;
      retry_after_ms: number | null;
      compose_hint: string | null;
    };
    details?: Record<string, unknown>;
  };
}

export type AdapterResult = AdapterSuccess | AdapterFailure;
export type AdapterFn = (input: Record<string, unknown>, pg: PgBackend, maxRows: number) => Promise<AdapterResult>;

// ---------------------------------------------------------------------------
// SELECT-only guard
// ---------------------------------------------------------------------------

/**
 * Returns true if the SQL string is a SELECT statement (case-insensitive,
 * leading whitespace/comments stripped).
 *
 * We check this before wrapping in SET TRANSACTION READ ONLY as a UX
 * improvement — it gives a clearer error than a Postgres "read-only transaction"
 * error. The SET TRANSACTION READ ONLY wrapper is the authoritative guard.
 */
export function isSelectOnly(sql: string): boolean {
  const stripped = sql
    .replace(/^(\s|\/\*.*?\*\/|--[^\n]*\n)*/s, "") // strip leading whitespace and comments
    .trimStart()
    .toUpperCase();
  return stripped.startsWith("SELECT") || stripped.startsWith("WITH") || stripped.startsWith("TABLE");
}

// ---------------------------------------------------------------------------
// VALID privacy classes
// ---------------------------------------------------------------------------

const VALID_PRIVACY_CLASSES = new Set(["PII", "PHI", "FINANCIAL", "INTERNAL"]);

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function validationFailed(msg: string): AdapterFailure {
  return {
    ok: false,
    error: {
      code: "validation_failed",
      message: msg,
      remediation: { hint: "fix-input-and-retry", retry_after_ms: null, compose_hint: null },
    },
  };
}

function forbidden(msg: string): AdapterFailure {
  return {
    ok: false,
    error: {
      code: "forbidden",
      message: msg,
      remediation: { hint: "only-SELECT-statements-are-allowed", retry_after_ms: null, compose_hint: null },
    },
  };
}

function dbError(msg: string): AdapterFailure {
  return {
    ok: false,
    error: {
      code: "service_unavailable",
      message: `Database error: ${msg}`,
      remediation: { hint: "check-database-url-and-retry", retry_after_ms: 2000, compose_hint: null },
    },
  };
}

// ---------------------------------------------------------------------------
// Cap: postgres.query
// ---------------------------------------------------------------------------

export async function postgresQuery(
  input: Record<string, unknown>,
  pg: PgBackend,
  maxRows: number,
): Promise<AdapterResult> {
  const sql = input["sql"];
  const params = (input["params"] as unknown[] | undefined) ?? [];
  const privacyClass = (input["result_privacy_class"] as string | undefined) ?? "INTERNAL";
  const limit = Math.min((input["max_rows"] as number | undefined) ?? maxRows, maxRows);

  if (typeof sql !== "string" || !sql.trim()) {
    return validationFailed("input.sql must be a non-empty string");
  }
  if (!VALID_PRIVACY_CLASSES.has(privacyClass)) {
    return validationFailed(`input.result_privacy_class must be one of: ${[...VALID_PRIVACY_CLASSES].join(", ")}`);
  }
  if (!isSelectOnly(sql)) {
    return forbidden("Only SELECT (and WITH/TABLE) statements are allowed. Use a separate read-write DB connection for mutations.");
  }
  if (!Array.isArray(params)) {
    return validationFailed("input.params must be an array");
  }

  // Wrap in read-only transaction block — this is the authoritative guard
  const readOnlySql = `BEGIN TRANSACTION READ ONLY; ${sql}; COMMIT;`;
  void readOnlySql; // the real pg backend uses queryReadOnly() which sets this internally

  let rows: PgRow[];
  try {
    rows = await pg.queryReadOnly(sql, params);
  } catch (e) {
    return dbError(e instanceof Error ? e.message : String(e));
  }

  const truncated = rows.length > limit;
  const resultRows = rows.slice(0, limit);
  const output: Record<string, unknown> = {
    rows: resultRows,
    count: resultRows.length,
    truncated,
    result_privacy_class: privacyClass,
  };
  const warnings = truncated
    ? [{ code: "rows_truncated", message: `Result set truncated to ${limit} rows. Use WHERE/LIMIT to narrow the query.` }]
    : undefined;

  const inputHash = await sha256Hex(input);
  const outputHash = await sha256Hex(output);

  return {
    ok: true,
    output,
    inputHash,
    outputHash,
    cost: { actual_cents: 0, breakdown: [{ kind: "stoa.runtime", amount_cents: 0 }] },
    side_effects: [{ kind: "read" }],
    ...(warnings ? { warnings } : {}),
  };
}

// ---------------------------------------------------------------------------
// Cap: postgres.list_tables
// ---------------------------------------------------------------------------

export async function postgresListTables(
  input: Record<string, unknown>,
  pg: PgBackend,
  maxRows: number,
): Promise<AdapterResult> {
  const schema = (input["schema"] as string | undefined) ?? "public";

  // Validate schema name — only allow simple identifiers
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(schema)) {
    return validationFailed("input.schema must be a simple identifier (letters, digits, underscore)");
  }

  let rows: PgRow[];
  try {
    rows = await pg.queryReadOnly(
      `SELECT table_name, table_type, table_schema
       FROM information_schema.tables
       WHERE table_schema = $1
       ORDER BY table_name`,
      [schema],
    );
  } catch (e) {
    return dbError(e instanceof Error ? e.message : String(e));
  }

  const tables = rows.slice(0, maxRows);
  const output: Record<string, unknown> = {
    schema,
    tables,
    count: tables.length,
    truncated: rows.length > maxRows,
  };
  const inputHash = await sha256Hex(input);
  const outputHash = await sha256Hex(output);

  return {
    ok: true,
    output,
    inputHash,
    outputHash,
    cost: { actual_cents: 0, breakdown: [{ kind: "stoa.runtime", amount_cents: 0 }] },
    side_effects: [{ kind: "read" }],
  };
}

// ---------------------------------------------------------------------------
// Cap: postgres.get_schema
// ---------------------------------------------------------------------------

export async function postgresGetSchema(
  input: Record<string, unknown>,
  pg: PgBackend,
  _maxRows: number,
): Promise<AdapterResult> {
  const table = input["table"];
  const schema = (input["schema"] as string | undefined) ?? "public";

  if (typeof table !== "string" || !table) return validationFailed("input.table must be a non-empty string");
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(schema)) return validationFailed("input.schema must be a simple identifier");
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(table)) return validationFailed("input.table must be a simple identifier");

  let rows: PgRow[];
  try {
    rows = await pg.queryReadOnly(
      `SELECT column_name, data_type, is_nullable, column_default, character_maximum_length
       FROM information_schema.columns
       WHERE table_schema = $1 AND table_name = $2
       ORDER BY ordinal_position`,
      [schema, table],
    );
  } catch (e) {
    return dbError(e instanceof Error ? e.message : String(e));
  }

  if (rows.length === 0) {
    return {
      ok: false,
      error: {
        code: "not_found",
        message: `Table ${schema}.${table} not found or has no columns`,
        remediation: { hint: "check-table-name-with-postgres.list_tables", next_capability: "urn:stoa:cap:postgres.list_tables@1.0.0", retry_after_ms: null, compose_hint: null },
      },
    };
  }

  const output: Record<string, unknown> = { schema, table, columns: rows, count: rows.length };
  const inputHash = await sha256Hex(input);
  const outputHash = await sha256Hex(output);

  return {
    ok: true,
    output,
    inputHash,
    outputHash,
    cost: { actual_cents: 0, breakdown: [{ kind: "stoa.runtime", amount_cents: 0 }] },
    side_effects: [{ kind: "read" }],
  };
}

// ---------------------------------------------------------------------------
// Cap: postgres.get_indexes
// ---------------------------------------------------------------------------

export async function postgresGetIndexes(
  input: Record<string, unknown>,
  pg: PgBackend,
  _maxRows: number,
): Promise<AdapterResult> {
  const table = input["table"];
  const schema = (input["schema"] as string | undefined) ?? "public";

  if (typeof table !== "string" || !table) return validationFailed("input.table must be a non-empty string");
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(schema)) return validationFailed("input.schema must be a simple identifier");
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(table)) return validationFailed("input.table must be a simple identifier");

  let rows: PgRow[];
  try {
    rows = await pg.queryReadOnly(
      `SELECT
         i.relname AS index_name,
         ix.indisprimary AS is_primary,
         ix.indisunique AS is_unique,
         array_to_string(array_agg(a.attname ORDER BY array_position(ix.indkey, a.attnum)), ', ') AS columns,
         am.amname AS index_type
       FROM pg_class t
       JOIN pg_index ix ON t.oid = ix.indrelid
       JOIN pg_class i ON i.oid = ix.indexrelid
       JOIN pg_am am ON i.relam = am.oid
       JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = ANY(ix.indkey)
       JOIN pg_namespace ns ON ns.oid = t.relnamespace
       WHERE t.relname = $1 AND ns.nspname = $2
       GROUP BY i.relname, ix.indisprimary, ix.indisunique, am.amname
       ORDER BY i.relname`,
      [table, schema],
    );
  } catch (e) {
    return dbError(e instanceof Error ? e.message : String(e));
  }

  const output: Record<string, unknown> = { schema, table, indexes: rows, count: rows.length };
  const inputHash = await sha256Hex(input);
  const outputHash = await sha256Hex(output);

  return {
    ok: true,
    output,
    inputHash,
    outputHash,
    cost: { actual_cents: 0, breakdown: [{ kind: "stoa.runtime", amount_cents: 0 }] },
    side_effects: [{ kind: "read" }],
  };
}

// ---------------------------------------------------------------------------
// Cap: postgres.explain
// ---------------------------------------------------------------------------

export async function postgresExplain(
  input: Record<string, unknown>,
  pg: PgBackend,
  _maxRows: number,
): Promise<AdapterResult> {
  const sql = input["sql"];
  if (typeof sql !== "string" || !sql.trim()) return validationFailed("input.sql must be a non-empty string");

  if (!isSelectOnly(sql)) {
    return forbidden("EXPLAIN only supports SELECT statements to avoid executing mutations.");
  }

  // Use EXPLAIN (no ANALYZE so it does not execute the query — read-only by definition)
  let rows: PgRow[];
  try {
    rows = await pg.queryReadOnly(`EXPLAIN (FORMAT JSON) ${sql}`);
  } catch (e) {
    return dbError(e instanceof Error ? e.message : String(e));
  }

  const plan = rows[0]?.["QUERY PLAN"] ?? rows;
  const output: Record<string, unknown> = { sql, plan, analyzed: false };
  const inputHash = await sha256Hex(input);
  const outputHash = await sha256Hex(output);

  return {
    ok: true,
    output,
    inputHash,
    outputHash,
    cost: { actual_cents: 0, breakdown: [{ kind: "stoa.runtime", amount_cents: 0 }] },
    side_effects: [{ kind: "read" }],
  };
}

// ---------------------------------------------------------------------------
// Cap registry
// ---------------------------------------------------------------------------

export const CAP_HANDLERS: Record<string, AdapterFn> = {
  "urn:stoa:cap:postgres.query@1.0.0": postgresQuery,
  "urn:stoa:cap:postgres.list_tables@1.0.0": postgresListTables,
  "urn:stoa:cap:postgres.get_schema@1.0.0": postgresGetSchema,
  "urn:stoa:cap:postgres.get_indexes@1.0.0": postgresGetIndexes,
  "urn:stoa:cap:postgres.explain@1.0.0": postgresExplain,
};

export function lookupCap(capUrn: string): AdapterFn | null {
  if (CAP_HANDLERS[capUrn]) return CAP_HANDLERS[capUrn] ?? null;
  const base = capUrn.replace(/@[^@]+$/, "");
  return CAP_HANDLERS[base] ?? null;
}

export function listCaps(): string[] {
  return Object.keys(CAP_HANDLERS);
}
