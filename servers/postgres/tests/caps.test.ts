/**
 * caps.test.ts — Unit tests for @stoa/server-postgres.
 *
 * Tests:
 *   1. Discovery — manifest lists all 5 caps
 *   2. postgres.query happy path (SELECT)
 *   3. postgres.list_tables happy path
 *   4. postgres.get_schema happy path
 *   5. postgres.get_indexes happy path
 *   6. postgres.explain happy path
 *   7. validation_failed for empty SQL
 *   8. forbidden for non-SELECT SQL (INSERT/UPDATE/DELETE/DROP)
 *   9. validation_failed for invalid privacy class
 *  10. isSelectOnly rejects various non-SELECT statements
 *  11. isSelectOnly accepts legitimate SELECT/WITH/TABLE statements
 *  12. postgres.get_schema returns not_found for unknown table
 */

import { describe, it, expect } from "vitest";
import {
  postgresQuery,
  postgresListTables,
  postgresGetSchema,
  postgresGetIndexes,
  postgresExplain,
  isSelectOnly,
  listCaps,
  PgBackend,
  PgRow,
} from "../src/caps";
import { MANIFEST } from "../src/manifest";

// ---------------------------------------------------------------------------
// Mock PgBackend
// ---------------------------------------------------------------------------

const mockSchema: PgRow[] = [
  { column_name: "id", data_type: "uuid", is_nullable: "NO", column_default: "gen_random_uuid()", character_maximum_length: null },
  { column_name: "name", data_type: "text", is_nullable: "NO", column_default: null, character_maximum_length: null },
];

function makeMockPg(overrides?: {
  queryReadOnly?: (sql: string, params?: unknown[]) => Promise<PgRow[]>;
}): PgBackend {
  return {
    async query(sql: string) {
      return [{ mock: "row", sql }];
    },
    async queryReadOnly(sql: string, params?: unknown[]) {
      if (overrides?.queryReadOnly) return overrides.queryReadOnly(sql, params);
      if (sql.includes("information_schema.columns") && params?.[1]) {
        const tbl = params[1] as string;
        if (tbl === "users") return mockSchema;
        return []; // unknown table
      }
      if (sql.includes("information_schema.tables") && params?.[0]) {
        return [{ table_name: "users", table_type: "BASE TABLE", table_schema: params[0] }];
      }
      if (sql.startsWith("EXPLAIN")) {
        return [{ "QUERY PLAN": [{ Plan: { "Node Type": "Seq Scan" } }] }];
      }
      if (sql.includes("pg_index")) {
        return [{ index_name: "users_pkey", is_primary: true, is_unique: true, columns: "id", index_type: "btree" }];
      }
      return [{ id: 1, name: "Alice" }, { id: 2, name: "Bob" }];
    },
  };
}

const pg = makeMockPg();
const MAX_ROWS = 1000;

// ---------------------------------------------------------------------------
// Test 1: Discovery
// ---------------------------------------------------------------------------

describe("discovery", () => {
  it("manifest lists 5 cap URNs", () => {
    const caps = listCaps();
    expect(caps).toHaveLength(5);
    expect(caps).toContain("urn:stoa:cap:postgres.query@1.0.0");
    expect(caps).toContain("urn:stoa:cap:postgres.list_tables@1.0.0");
    expect(caps).toContain("urn:stoa:cap:postgres.get_schema@1.0.0");
    expect(caps).toContain("urn:stoa:cap:postgres.get_indexes@1.0.0");
    expect(caps).toContain("urn:stoa:cap:postgres.explain@1.0.0");
  });

  it("MANIFEST conformance level is full (L4)", () => {
    expect(MANIFEST.conformance.level).toBe("full");
  });
});

// ---------------------------------------------------------------------------
// Test 2: postgres.query happy path
// ---------------------------------------------------------------------------

describe("postgres.query", () => {
  it("returns rows for a valid SELECT", async () => {
    const result = await postgresQuery(
      { sql: "SELECT id, name FROM users WHERE active = $1", params: [true] },
      pg,
      MAX_ROWS,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error();
    const rows = result.output["rows"] as PgRow[];
    expect(rows.length).toBeGreaterThan(0);
    expect(result.output["result_privacy_class"]).toBe("INTERNAL");
  });

  it("propagates explicit result_privacy_class", async () => {
    const result = await postgresQuery(
      { sql: "SELECT email FROM users", result_privacy_class: "PII" },
      pg,
      MAX_ROWS,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error();
    expect(result.output["result_privacy_class"]).toBe("PII");
  });

  it("truncates results at maxRows and adds a warning", async () => {
    const smallMaxPg = makeMockPg({
      queryReadOnly: async () => Array.from({ length: 5 }, (_, i) => ({ id: i })),
    });
    const result = await postgresQuery({ sql: "SELECT * FROM large_table" }, smallMaxPg, 3);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error();
    expect(result.output["truncated"]).toBe(true);
    expect((result.output["rows"] as PgRow[]).length).toBe(3);
    expect(result.warnings?.some((w) => w.code === "rows_truncated")).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Test 3: postgres.list_tables
// ---------------------------------------------------------------------------

describe("postgres.list_tables", () => {
  it("lists tables in the public schema", async () => {
    const result = await postgresListTables({ schema: "public" }, pg, MAX_ROWS);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error();
    const tables = result.output["tables"] as PgRow[];
    expect(tables.length).toBeGreaterThan(0);
    expect(tables[0]!["table_name"]).toBe("users");
  });
});

// ---------------------------------------------------------------------------
// Test 4: postgres.get_schema
// ---------------------------------------------------------------------------

describe("postgres.get_schema", () => {
  it("returns columns for a known table", async () => {
    const result = await postgresGetSchema({ table: "users", schema: "public" }, pg, MAX_ROWS);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error();
    const cols = result.output["columns"] as PgRow[];
    expect(cols.length).toBe(2);
    expect(cols[0]!["column_name"]).toBe("id");
  });
});

// ---------------------------------------------------------------------------
// Test 5: postgres.get_indexes
// ---------------------------------------------------------------------------

describe("postgres.get_indexes", () => {
  it("returns indexes for a known table", async () => {
    const result = await postgresGetIndexes({ table: "users", schema: "public" }, pg, MAX_ROWS);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error();
    const indexes = result.output["indexes"] as PgRow[];
    expect(indexes.length).toBeGreaterThan(0);
    expect(indexes[0]!["index_name"]).toBe("users_pkey");
  });
});

// ---------------------------------------------------------------------------
// Test 6: postgres.explain
// ---------------------------------------------------------------------------

describe("postgres.explain", () => {
  it("returns a query plan for a SELECT", async () => {
    const result = await postgresExplain({ sql: "SELECT * FROM users WHERE id = $1" }, pg, MAX_ROWS);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error();
    expect(result.output["analyzed"]).toBe(false);
    expect(result.output["plan"]).toBeDefined();
  });
});

// ---------------------------------------------------------------------------
// Test 7: validation_failed for empty SQL
// ---------------------------------------------------------------------------

describe("validation_failed", () => {
  it("postgres.query rejects empty SQL", async () => {
    const result = await postgresQuery({ sql: "" }, pg, MAX_ROWS);
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error();
    expect(result.error.code).toBe("validation_failed");
  });

  it("postgres.get_schema rejects missing table", async () => {
    const result = await postgresGetSchema({ schema: "public" }, pg, MAX_ROWS);
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error();
    expect(result.error.code).toBe("validation_failed");
  });

  it("postgres.list_tables rejects invalid schema name with special chars", async () => {
    const result = await postgresListTables({ schema: "public; DROP TABLE users;--" }, pg, MAX_ROWS);
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error();
    expect(result.error.code).toBe("validation_failed");
  });
});

// ---------------------------------------------------------------------------
// Test 8: forbidden for non-SELECT SQL
// ---------------------------------------------------------------------------

describe("forbidden — non-SELECT SQL", () => {
  it("rejects INSERT with forbidden", async () => {
    const result = await postgresQuery({ sql: "INSERT INTO users (email) VALUES ('evil@hacker.com')" }, pg, MAX_ROWS);
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error();
    expect(result.error.code).toBe("forbidden");
  });

  it("rejects UPDATE with forbidden", async () => {
    const result = await postgresQuery({ sql: "UPDATE users SET email = 'hacked@evil.com'" }, pg, MAX_ROWS);
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error();
    expect(result.error.code).toBe("forbidden");
  });

  it("rejects DELETE with forbidden", async () => {
    const result = await postgresQuery({ sql: "DELETE FROM users" }, pg, MAX_ROWS);
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error();
    expect(result.error.code).toBe("forbidden");
  });

  it("rejects DROP TABLE with forbidden", async () => {
    const result = await postgresQuery({ sql: "DROP TABLE users" }, pg, MAX_ROWS);
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error();
    expect(result.error.code).toBe("forbidden");
  });

  it("postgres.explain rejects non-SELECT", async () => {
    const result = await postgresExplain({ sql: "DELETE FROM users" }, pg, MAX_ROWS);
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error();
    expect(result.error.code).toBe("forbidden");
  });
});

// ---------------------------------------------------------------------------
// Test 9: validation_failed for invalid privacy class
// ---------------------------------------------------------------------------

describe("validation_failed — invalid privacy class", () => {
  it("rejects unknown privacy class", async () => {
    const result = await postgresQuery(
      { sql: "SELECT * FROM users", result_privacy_class: "SUPER_SECRET" },
      pg,
      MAX_ROWS,
    );
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error();
    expect(result.error.code).toBe("validation_failed");
  });
});

// ---------------------------------------------------------------------------
// Test 10: isSelectOnly rejects non-SELECT
// ---------------------------------------------------------------------------

describe("isSelectOnly", () => {
  it("rejects INSERT", () => expect(isSelectOnly("INSERT INTO t VALUES (1)")).toBe(false));
  it("rejects UPDATE", () => expect(isSelectOnly("UPDATE t SET x=1")).toBe(false));
  it("rejects DELETE", () => expect(isSelectOnly("DELETE FROM t")).toBe(false));
  it("rejects DROP", () => expect(isSelectOnly("DROP TABLE t")).toBe(false));
  it("rejects TRUNCATE", () => expect(isSelectOnly("TRUNCATE t")).toBe(false));
  it("rejects CREATE", () => expect(isSelectOnly("CREATE TABLE t (id int)")).toBe(false));
  it("rejects leading whitespace + INSERT", () => expect(isSelectOnly("   \n INSERT INTO t VALUES (1)")).toBe(false));
});

// ---------------------------------------------------------------------------
// Test 11: isSelectOnly accepts legitimate SELECT/WITH/TABLE
// ---------------------------------------------------------------------------

describe("isSelectOnly — valid", () => {
  it("accepts SELECT", () => expect(isSelectOnly("SELECT * FROM users")).toBe(true));
  it("accepts WITH CTE", () => expect(isSelectOnly("WITH cte AS (SELECT 1) SELECT * FROM cte")).toBe(true));
  it("accepts TABLE shorthand", () => expect(isSelectOnly("TABLE users")).toBe(true));
  it("accepts lowercase select", () => expect(isSelectOnly("select id from users")).toBe(true));
  it("accepts multiline SELECT", () => expect(isSelectOnly("  SELECT\n  id\nFROM users")).toBe(true));
});

// ---------------------------------------------------------------------------
// Test 12: postgres.get_schema returns not_found for unknown table
// ---------------------------------------------------------------------------

describe("not_found", () => {
  it("postgres.get_schema returns not_found for a table with no columns", async () => {
    const result = await postgresGetSchema({ table: "nonexistent_table", schema: "public" }, pg, MAX_ROWS);
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error();
    expect(result.error.code).toBe("not_found");
  });
});
