/**
 * tests/caps.test.ts — Unit tests for @stoa/server-sqlite capability handlers.
 * Uses the MockSqliteBackend — no real database required.
 */

import { describe, it, expect, beforeAll } from "vitest";
import {
  sqliteQuery,
  sqliteListTables,
  sqliteGetSchema,
  sqliteGetIndexes,
  sqliteExplain,
} from "../src/caps";
import { MockSqliteBackend, isSafeQuery } from "../src/db";

beforeAll(() => {
  if (typeof globalThis.crypto === "undefined") {
    const { webcrypto } = require("crypto");
    (globalThis as Record<string, unknown>).crypto = webcrypto;
  }
});

const mockDb = new MockSqliteBackend([
  {
    name: "users",
    columns: [
      { name: "id", type: "INTEGER", pk: 1, notnull: 1, dflt_value: null },
      { name: "email", type: "TEXT", pk: 0, notnull: 1, dflt_value: null },
    ],
    rows: [
      { id: 1, email: "alice@example.com" },
      { id: 2, email: "bob@example.com" },
    ],
  },
  {
    name: "orders",
    columns: [
      { name: "id", type: "INTEGER", pk: 1, notnull: 1, dflt_value: null },
      { name: "user_id", type: "INTEGER", pk: 0, notnull: 1, dflt_value: null },
      { name: "total_cents", type: "INTEGER", pk: 0, notnull: 1, dflt_value: null },
    ],
    rows: [
      { id: 1, user_id: 1, total_cents: 4999 },
    ],
  },
]);

// ---------------------------------------------------------------------------
// isSafeQuery guard
// ---------------------------------------------------------------------------

describe("isSafeQuery", () => {
  it("allows SELECT", () => expect(isSafeQuery("SELECT * FROM users")).toBe(true));
  it("allows WITH (CTE)", () => expect(isSafeQuery("WITH cte AS (SELECT 1) SELECT * FROM cte")).toBe(true));
  it("allows EXPLAIN", () => expect(isSafeQuery("EXPLAIN QUERY PLAN SELECT 1")).toBe(true));
  it("allows PRAGMA", () => expect(isSafeQuery("PRAGMA table_info(users)")).toBe(true));
  it("blocks INSERT", () => expect(isSafeQuery("INSERT INTO users VALUES (1, 'x')")).toBe(false));
  it("blocks DROP TABLE", () => expect(isSafeQuery("DROP TABLE users")).toBe(false));
  it("blocks UPDATE", () => expect(isSafeQuery("UPDATE users SET email = 'x'")).toBe(false));
  it("blocks DELETE", () => expect(isSafeQuery("DELETE FROM users")).toBe(false));
});

// ---------------------------------------------------------------------------
// sqlite.query
// ---------------------------------------------------------------------------

describe("sqliteQuery", () => {
  it("returns rows for a SELECT query", async () => {
    const result = await sqliteQuery({ sql: "SELECT * FROM users" }, mockDb);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const rows = result.output["rows"] as unknown[];
    expect(rows.length).toBe(2);
    expect(result.output["truncated"]).toBe(false);
  });

  it("rejects INSERT with forbidden code", async () => {
    const result = await sqliteQuery({ sql: "INSERT INTO users VALUES (3, 'c@c.com')" }, mockDb);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("forbidden");
  });

  it("rejects missing sql with validation_failed", async () => {
    const result = await sqliteQuery({}, mockDb);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("validation_failed");
  });

  it("respects max_rows cap", async () => {
    // Inject a table with 1001 rows (mock query will return 2, but we verify the cap logic)
    const result = await sqliteQuery({ sql: "SELECT * FROM users", max_rows: 1 }, mockDb);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect((result.output["rows"] as unknown[]).length).toBeLessThanOrEqual(1);
    expect(result.output["max_rows"]).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// sqlite.list_tables
// ---------------------------------------------------------------------------

describe("sqliteListTables", () => {
  it("returns table list", async () => {
    const result = await sqliteListTables({}, mockDb);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const tables = result.output["tables"] as Array<Record<string, unknown>>;
    const names = tables.map((t) => t["name"]);
    expect(names).toContain("users");
    expect(names).toContain("orders");
  });

  it("returns count", async () => {
    const result = await sqliteListTables({}, mockDb);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(typeof result.output["count"]).toBe("number");
  });
});

// ---------------------------------------------------------------------------
// sqlite.get_schema
// ---------------------------------------------------------------------------

describe("sqliteGetSchema", () => {
  it("returns column info for a known table", async () => {
    const result = await sqliteGetSchema({ table: "users" }, mockDb);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.output["table"]).toBe("users");
    const cols = result.output["columns"] as unknown[];
    expect(cols.length).toBeGreaterThan(0);
  });

  it("returns not_found for unknown table", async () => {
    const result = await sqliteGetSchema({ table: "nonexistent" }, mockDb);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("not_found");
  });

  it("rejects table names with special chars", async () => {
    const result = await sqliteGetSchema({ table: "users; DROP TABLE users" }, mockDb);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("forbidden");
  });
});

// ---------------------------------------------------------------------------
// sqlite.get_indexes
// ---------------------------------------------------------------------------

describe("sqliteGetIndexes", () => {
  it("returns empty indexes array for mock table", async () => {
    const result = await sqliteGetIndexes({ table: "users" }, mockDb);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.output["table"]).toBe("users");
    expect(Array.isArray(result.output["indexes"])).toBe(true);
  });

  it("rejects invalid table names", async () => {
    const result = await sqliteGetIndexes({ table: "a.b" }, mockDb);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("forbidden");
  });
});

// ---------------------------------------------------------------------------
// sqlite.explain
// ---------------------------------------------------------------------------

describe("sqliteExplain", () => {
  it("returns query plan for a SELECT", async () => {
    const result = await sqliteExplain({ sql: "SELECT * FROM users WHERE id = 1" }, mockDb);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(Array.isArray(result.output["plan"])).toBe(true);
    expect(typeof result.output["plan_steps"]).toBe("number");
  });

  it("rejects non-SELECT", async () => {
    const result = await sqliteExplain({ sql: "DROP TABLE users" }, mockDb);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("forbidden");
  });
});
