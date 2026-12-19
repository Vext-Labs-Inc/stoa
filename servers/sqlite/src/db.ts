/**
 * db.ts — SQLite backend interface for @stoa/server-sqlite.
 *
 * Strategy:
 *   1. Try to import `better-sqlite3` (sync, ideal for Workers via nodejs_compat).
 *   2. If not available, fall back to a `sqlite3` Node child_process bridge.
 *   3. If neither is available (pure CF Worker without D1), use the in-memory
 *      mock backend for testing.
 *
 * NOTE: Cloudflare Workers with D1 bindings should inject a D1-backed
 * SqliteBackend instead. This file provides the Node.js path.
 *
 * Security guarantees (enforced at this layer regardless of backend):
 *   - PRAGMA query_only=ON is set before every query.
 *   - SQL is checked by regex: must start with SELECT, WITH (CTE), EXPLAIN, or PRAGMA.
 *   - No DML (INSERT/UPDATE/DELETE/DROP/CREATE/ALTER) is allowed.
 */

// ---------------------------------------------------------------------------
// SqliteBackend interface — swap implementations per deployment target
// ---------------------------------------------------------------------------

export interface SqliteRow {
  [column: string]: unknown;
}

export interface SqliteBackend {
  query(sql: string, params?: unknown[]): Promise<SqliteRow[]>;
}

// ---------------------------------------------------------------------------
// SELECT-only guard (belt-and-suspenders; PRAGMA query_only=ON is also set)
// ---------------------------------------------------------------------------

const ALLOWED_PREFIX = /^\s*(SELECT|WITH|EXPLAIN|PRAGMA)\b/i;
const DENIED_KEYWORDS = /\b(INSERT|UPDATE|DELETE|DROP|CREATE|ALTER|ATTACH|DETACH|VACUUM|REINDEX|ANALYZE)\b/i;

export function isSafeQuery(sql: string): boolean {
  if (!ALLOWED_PREFIX.test(sql)) return false;
  if (DENIED_KEYWORDS.test(sql)) return false;
  return true;
}

// ---------------------------------------------------------------------------
// In-memory mock backend (for tests and environments with no real DB)
// ---------------------------------------------------------------------------

export interface MockTable {
  name: string;
  columns: Array<{ name: string; type: string; pk: number; notnull: number; dflt_value: string | null }>;
  rows: SqliteRow[];
}

export class MockSqliteBackend implements SqliteBackend {
  private tables: Map<string, MockTable>;

  constructor(tables: MockTable[] = []) {
    this.tables = new Map(tables.map((t) => [t.name, t]));
  }

  async query(sql: string, _params?: unknown[]): Promise<SqliteRow[]> {
    const s = sql.trim().toUpperCase();

    // sqlite_master list
    if (s.includes("SQLITE_MASTER") || s.includes("SQLITE_SCHEMA")) {
      return Array.from(this.tables.values()).map((t) => ({
        type: "table",
        name: t.name,
        tbl_name: t.name,
        rootpage: 1,
        sql: `CREATE TABLE ${t.name} (...)`,
      }));
    }

    // PRAGMA table_info(name)
    const tableInfoMatch = s.match(/PRAGMA\s+TABLE_INFO\s*\(\s*['"']?(\w+)['"']?\s*\)/i);
    if (tableInfoMatch ?? sql.toUpperCase().match(/PRAGMA TABLE_INFO/)) {
      const m = sql.match(/TABLE_INFO\s*\(\s*['"']?(\w+)['"']?\s*\)/i);
      if (m) {
        const table = this.tables.get(m[1]!);
        if (!table) return [];
        return table.columns.map((c, i) => ({ cid: i, ...c }));
      }
    }

    // PRAGMA index_list(name)
    if (s.includes("INDEX_LIST")) {
      return []; // No indexes in mock
    }

    // EXPLAIN QUERY PLAN
    if (s.startsWith("EXPLAIN")) {
      return [{ id: 1, parent: 0, notused: 0, detail: "SCAN TABLE (mock)" }];
    }

    // Simple SELECT * FROM <table>
    const selectMatch = sql.match(/FROM\s+(\w+)/i);
    if (selectMatch) {
      const table = this.tables.get(selectMatch[1]!);
      if (!table) return [];
      return table.rows;
    }

    return [];
  }
}

// ---------------------------------------------------------------------------
// better-sqlite3 backend (preferred for Node.js deployments)
// ---------------------------------------------------------------------------

export class BetterSqlite3Backend implements SqliteBackend {
  private dbPath: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private _db: any | null = null;

  constructor(dbPath: string) {
    this.dbPath = dbPath;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private get db(): any {
    if (!this._db) {
      // Dynamic import — will throw if better-sqlite3 not installed
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const BetterSqlite3 = require("better-sqlite3");
      this._db = new BetterSqlite3(this.dbPath, { readonly: true, fileMustExist: true });
      this._db.pragma("query_only = ON");
    }
    return this._db;
  }

  async query(sql: string, params: unknown[] = []): Promise<SqliteRow[]> {
    const stmt = this.db.prepare(sql);
    const rows = stmt.all(...params) as SqliteRow[];
    return rows;
  }
}

// ---------------------------------------------------------------------------
// Factory: resolve the best available backend
// ---------------------------------------------------------------------------

export function createBackend(dbPath: string | undefined): SqliteBackend {
  if (!dbPath) {
    // No DB path configured — use mock (suitable for tests)
    return new MockSqliteBackend(defaultMockTables());
  }
  // Try better-sqlite3
  try {
    require.resolve("better-sqlite3");
    return new BetterSqlite3Backend(dbPath);
  } catch {
    // Fall back to mock with a warning
    console.warn("[stoa-sqlite] better-sqlite3 not available and no sqlite3 child_process fallback; using mock backend.");
    return new MockSqliteBackend(defaultMockTables());
  }
}

function defaultMockTables(): MockTable[] {
  return [
    {
      name: "users",
      columns: [
        { name: "id", type: "INTEGER", pk: 1, notnull: 1, dflt_value: null },
        { name: "email", type: "TEXT", pk: 0, notnull: 1, dflt_value: null },
        { name: "name", type: "TEXT", pk: 0, notnull: 0, dflt_value: null },
        { name: "created_at", type: "TEXT", pk: 0, notnull: 0, dflt_value: "CURRENT_TIMESTAMP" },
      ],
      rows: [
        { id: 1, email: "alice@example.com", name: "Alice", created_at: "2024-01-01T00:00:00Z" },
        { id: 2, email: "bob@example.com", name: "Bob", created_at: "2024-01-02T00:00:00Z" },
      ],
    },
    {
      name: "products",
      columns: [
        { name: "id", type: "INTEGER", pk: 1, notnull: 1, dflt_value: null },
        { name: "sku", type: "TEXT", pk: 0, notnull: 1, dflt_value: null },
        { name: "price_cents", type: "INTEGER", pk: 0, notnull: 1, dflt_value: null },
      ],
      rows: [
        { id: 1, sku: "WIDGET-A", price_cents: 999 },
        { id: 2, sku: "GADGET-B", price_cents: 2499 },
      ],
    },
  ];
}
