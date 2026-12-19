# @stoa/server-postgres

Stoa/1 reference server — read-only Postgres queries. L4-conformant.

## What it does

Exposes 5 Stoa capabilities for read-only Postgres database inspection.
All caps are strictly read-only: non-SELECT SQL is rejected, and all queries
are executed with SET TRANSACTION READ ONLY. Results are capped at `MAX_ROWS`
(default 1000).

## Capabilities

| URN | Summary | Side effects |
|---|---|---|
| `urn:stoa:cap:postgres.query@1.0.0` | Run SELECT queries. Non-SELECT rejected. | read (query) |
| `urn:stoa:cap:postgres.list_tables@1.0.0` | List tables via information_schema | read |
| `urn:stoa:cap:postgres.get_schema@1.0.0` | Get column definitions for a table | read |
| `urn:stoa:cap:postgres.get_indexes@1.0.0` | List indexes for a table | read |
| `urn:stoa:cap:postgres.explain@1.0.0` | EXPLAIN (no ANALYZE) a SELECT query | read |

Privacy class: `INTERNAL` for all caps (overridable per-query via `result_privacy_class`).
Conformance level: L4 (full).

## Privacy class annotation

`postgres.query` accepts an optional `result_privacy_class` field:

| Value | Meaning |
|---|---|
| `INTERNAL` | Default. Internal analytics, logs, non-sensitive data. |
| `PII` | Personally identifiable information. Route through PII-compliant infrastructure. |
| `PHI` | Protected health information (HIPAA). TEE attestation required. |
| `FINANCIAL` | Financial data (PCI-DSS scope). |

The declared class is echoed in the output so consumers can apply appropriate handling.

## Security design

- SELECT-only regex check before query execution (UX layer)
- SET TRANSACTION READ ONLY wraps every query (authoritative guard)
- `table` and `schema` inputs for schema/index caps are validated against `[a-zA-Z_][a-zA-Z0-9_]*`
  to prevent SQL injection via identifier injection
- Rows truncated at MAX_ROWS with a warning in the response

## Deploy

```bash
# Local dev
wrangler dev

# Production
wrangler secret put DATABASE_URL
wrangler secret put RECEIPT_PRIVATE_KEY_JWK
wrangler secret put RECEIPT_PUBLIC_KEY_JWK
wrangler deploy
```

## Environment variables

| Variable | Default | Purpose |
|---|---|---|
| `DATABASE_URL` | — (required) | Postgres connection string |
| `MAX_ROWS` | `1000` | Maximum rows returned per query |
| `RECEIPT_PRIVATE_KEY_JWK` | ephemeral | ES256 signing key for receipts |
| `RECEIPT_PUBLIC_KEY_JWK` | ephemeral | Public key for JWKS endpoint |
| `VENDOR_DID` | `did:web:stoa-postgres.vext.ai` | Vendor DID in receipts |

## Cloudflare Worker note

For Worker deployments, use a Worker-compatible Postgres driver:
- [@neondatabase/serverless](https://github.com/neondatabase/serverless) — works in Workers
- [postgres.js](https://github.com/porsager/postgres) — check CF compatibility flag

The `PgBackend` interface is injectable — swap the implementation without changing cap logic.

## Running tests

```bash
npm test
```
