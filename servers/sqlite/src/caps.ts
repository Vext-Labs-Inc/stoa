/**
 * caps.ts — SQLite capability handlers for @stoa/server-sqlite.
 *
 * All operations are READ-ONLY. Security is enforced at two levels:
 *   1. SQL regex check: only SELECT/WITH/EXPLAIN/PRAGMA allowed.
 *   2. PRAGMA query_only=ON set on every connection (in BetterSqlite3Backend).
 *
 * Rows are truncated to MAX_ROWS=1000 before serialization.
 *
 * Caps:
 *   urn:stoa:cap:sqlite.query@1.0.0
 *   urn:stoa:cap:sqlite.list_tables@1.0.0
 *   urn:stoa:cap:sqlite.get_schema@1.0.0
 *   urn:stoa:cap:sqlite.get_indexes@1.0.0
 *   urn:stoa:cap:sqlite.explain@1.0.0
 */

import { sha256Hex } from "./hash";
import { SqliteBackend, isSafeQuery } from "./db";

// ---------------------------------------------------------------------------
// Shared adapter result types
// ---------------------------------------------------------------------------

export interface AdapterSuccess {
  ok: true;
  output: Record<string, unknown>;
  inputHash: string;
  outputHash: string;
  cost?: { actual_cents: number; breakdown: Array<{ kind: string; amount_cents: number }> };
  side_effects?: Array<{ kind: string; when?: string; undo?: string; undo_args?: Record<string, unknown> }>;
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
export type AdapterFn = (input: Record<string, unknown>, db: SqliteBackend) => Promise<AdapterResult>;

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const MAX_ROWS = 1000;

// ---------------------------------------------------------------------------
// Error helpers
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
      remediation: {
        hint: "only-SELECT-WITH-EXPLAIN-PRAGMA-allowed",
        retry_after_ms: null,
        compose_hint: "Rewrite query as a SELECT statement",
      },
    },
  };
}

function dbError(msg: string, details?: Record<string, unknown>): AdapterFailure {
  return {
    ok: false,
    error: {
      code: "db_error",
      message: msg,
      remediation: {
        hint: "check-sql-syntax-with-sqlite.explain",
        next_capability: "urn:stoa:cap:sqlite.explain@1.0.0",
        retry_after_ms: null,
        compose_hint: null,
      },
      details,
    },
  };
}

// ---------------------------------------------------------------------------
// Cap: sqlite.query
// ---------------------------------------------------------------------------

export async function sqliteQuery(
  input: Record<string, unknown>,
  db: SqliteBackend,
): Promise<AdapterResult> {
  const sql = input["sql"];
  const params = (input["params"] as unknown[] | undefined) ?? [];
  const maxRows = Math.min(
    typeof input["max_rows"] === "number" ? input["max_rows"] : MAX_ROWS,
    MAX_ROWS,
  );

  if (typeof sql !== "string" || !sql.trim()) {
    return validationFailed("input.sql must be a non-empty string");
  }
  if (!Array.isArray(params)) {
    return validationFailed("input.params must be an array");
  }
  if (!isSafeQuery(sql)) {
    return forbidden(`Rejected SQL statement. Only SELECT, WITH, EXPLAIN, and PRAGMA are permitted. Got: ${sql.slice(0, 80)}`);
  }

  let rows: Record<string, unknown>[];
  try {
    rows = await db.query(sql, params);
  } catch (e) {
    return dbError(`Query execution failed: ${(e as Error).message}`, { sql: sql.slice(0, 200) });
  }

  const truncated = rows.length > maxRows;
  const resultRows = truncated ? rows.slice(0, maxRows) : rows;

  const output: Record<string, unknown> = {
    sql,
    rows: resultRows,
    row_count: resultRows.length,
    truncated,
    max_rows: maxRows,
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
// Cap: sqlite.list_tables
// ---------------------------------------------------------------------------

export async function sqliteListTables(
  input: Record<string, unknown>,
  db: SqliteBackend,
): Promise<AdapterResult> {
  const includeViews = (input["include_views"] as boolean | undefined) ?? false;

  const typeFilter = includeViews ? `type IN ('table','view')` : `type = 'table'`;
  const sql = `SELECT name, type FROM sqlite_master WHERE ${typeFilter} AND name NOT LIKE 'sqlite_%' ORDER BY name`;

  let rows: Record<string, unknown>[];
  try {
    rows = await db.query(sql);
  } catch (e) {
    return dbError(`list_tables failed: ${(e as Error).message}`);
  }

  const output: Record<string, unknown> = {
    tables: rows,
    count: rows.length,
    include_views: includeViews,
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
// Cap: sqlite.get_schema
// ---------------------------------------------------------------------------

export async function sqliteGetSchema(
  input: Record<string, unknown>,
  db: SqliteBackend,
): Promise<AdapterResult> {
  const table = input["table"];
  if (typeof table !== "string" || !table.trim()) {
    return validationFailed("input.table must be a non-empty string");
  }
  // Sanitize table name — only allow alphanumeric + underscore
  if (!/^\w+$/.test(table)) {
    return forbidden(`Table name contains disallowed characters: ${table}`);
  }

  const sql = `PRAGMA table_info(${table})`;
  let rows: Record<string, unknown>[];
  try {
    rows = await db.query(sql);
  } catch (e) {
    return dbError(`get_schema failed for table '${table}': ${(e as Error).message}`);
  }

  if (rows.length === 0) {
    return {
      ok: false,
      error: {
        code: "not_found",
        message: `Table not found: ${table}`,
        remediation: {
          hint: "check-table-name-with-sqlite.list_tables",
          next_capability: "urn:stoa:cap:sqlite.list_tables@1.0.0",
          retry_after_ms: null,
          compose_hint: null,
        },
      },
    };
  }

  const output: Record<string, unknown> = {
    table,
    columns: rows,
    column_count: rows.length,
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
// Cap: sqlite.get_indexes
// ---------------------------------------------------------------------------

export async function sqliteGetIndexes(
  input: Record<string, unknown>,
  db: SqliteBackend,
): Promise<AdapterResult> {
  const table = input["table"];
  if (typeof table !== "string" || !table.trim()) {
    return validationFailed("input.table must be a non-empty string");
  }
  if (!/^\w+$/.test(table)) {
    return forbidden(`Table name contains disallowed characters: ${table}`);
  }

  const sql = `PRAGMA index_list(${table})`;
  let rows: Record<string, unknown>[];
  try {
    rows = await db.query(sql);
  } catch (e) {
    return dbError(`get_indexes failed for table '${table}': ${(e as Error).message}`);
  }

  const output: Record<string, unknown> = {
    table,
    indexes: rows,
    count: rows.length,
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
// Cap: sqlite.explain
// ---------------------------------------------------------------------------

export async function sqliteExplain(
  input: Record<string, unknown>,
  db: SqliteBackend,
): Promise<AdapterResult> {
  const sql = input["sql"];
  if (typeof sql !== "string" || !sql.trim()) {
    return validationFailed("input.sql must be a non-empty string");
  }
  if (!isSafeQuery(sql)) {
    return forbidden(`Rejected SQL statement for EXPLAIN. Only SELECT, WITH, EXPLAIN, and PRAGMA are permitted.`);
  }

  const explainSql = `EXPLAIN QUERY PLAN ${sql}`;
  let rows: Record<string, unknown>[];
  try {
    rows = await db.query(explainSql);
  } catch (e) {
    return dbError(`explain failed: ${(e as Error).message}`, { sql: sql.slice(0, 200) });
  }

  const output: Record<string, unknown> = {
    sql,
    plan: rows,
    plan_steps: rows.length,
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
// Cap registry
// ---------------------------------------------------------------------------

export const CAP_HANDLERS: Record<string, AdapterFn> = {
  "urn:stoa:cap:sqlite.query@1.0.0": sqliteQuery,
  "urn:stoa:cap:sqlite.list_tables@1.0.0": sqliteListTables,
  "urn:stoa:cap:sqlite.get_schema@1.0.0": sqliteGetSchema,
  "urn:stoa:cap:sqlite.get_indexes@1.0.0": sqliteGetIndexes,
  "urn:stoa:cap:sqlite.explain@1.0.0": sqliteExplain,
};

export function lookupCap(capUrn: string): AdapterFn | null {
  if (CAP_HANDLERS[capUrn]) return CAP_HANDLERS[capUrn] ?? null;
  const base = capUrn.replace(/@[^@]+$/, "");
  return CAP_HANDLERS[base] ?? null;
}

export function listCaps(): string[] {
  return Object.keys(CAP_HANDLERS);
}
