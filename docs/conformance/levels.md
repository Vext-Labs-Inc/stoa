# Conformance Levels

Full definitions for L0 through L4. For the conceptual explanation, see [concepts/04-conformance.md](../concepts/04-conformance.md). This page is the normative reference used by the conformance test suite.

---

## L0 — Wire compatibility

**Test IDs:** L0.1–L0.7

| ID | Test | HTTP Status | Error Code |
|---|---|---|---|
| L0.1 | `POST /v1/cap` with valid envelope returns 200 | 200 | — |
| L0.2 | `POST /v1/cap` with missing `cap` field returns 400 | 400 | `STOA_SCHEMA_INVALID` |
| L0.3 | `POST /v1/cap` with unknown cap URN returns 404 | 404 | `STOA_CAP_NOT_FOUND` |
| L0.4 | Response includes `receipt.jws` on success | — | — |
| L0.5 | `receipt.jws` verifies against `vendor_did`'s public key | — | — |
| L0.6 | `GET /.well-known/stoa.json` returns `vendor_did` | 200 | — |
| L0.7 | `GET /.well-known/stoa.json` returns `caps` array | 200 | — |

---

## L1 — Idempotency

**Test IDs:** L1.1–L1.4 (all L0 tests also run)

| ID | Test | Expected |
|---|---|---|
| L1.1 | Duplicate `idem_key` returns same response | HTTP 200, `receipt.outcome: "deduplicated"` |
| L1.2 | Deduplicated response has same `receipt_id` as original | Same `receipt_id` |
| L1.3 | Same `idem_key` with different `inputs` returns 409 | HTTP 409, `STOA_IDEM_CONFLICT` |
| L1.4 | Deduplication window is at least 1 hour | Duplicate call at T+3600s still deduplicates |

---

## L2 — Schema contract

**Test IDs:** L2.1–L2.5 (all L0–L1 tests also run)

| ID | Test | Expected |
|---|---|---|
| L2.1 | All caps declare `outputs_schema` | Present in `/.well-known/stoa.json` cap entries |
| L2.2 | Successful response validates against `outputs_schema` | No schema violation |
| L2.3 | Each cap entry declares `side_effect` | Present in `/.well-known/stoa.json` |
| L2.4 | Each cap entry declares `idempotency_class` | Present in `/.well-known/stoa.json` |
| L2.5 | Create/update/delete cap called without `idem_key` returns 400 | HTTP 400, `STOA_SCHEMA_INVALID` |

---

## L3 — Identity and scopes

**Test IDs:** L3.1–L3.7 (all L0–L2 tests also run)

| ID | Test | Expected |
|---|---|---|
| L3.1 | Request without `agent_jwt` returns 401 | HTTP 401, `STOA_JWT_INVALID` |
| L3.2 | Request with invalid JWT signature returns 401 | HTTP 401, `STOA_JWT_INVALID` |
| L3.3 | Request with expired JWT returns 401 | HTTP 401, `STOA_JWT_EXPIRED` |
| L3.4 | Request with wrong `aud` claim returns 403 | HTTP 403, `STOA_JWT_INVALID` |
| L3.5 | Request with insufficient scope returns 403 | HTTP 403, `STOA_SCOPE_DENIED` |
| L3.6 | Request with valid JWT and correct scope returns 200 | HTTP 200 |
| L3.7 | JWT from unknown hive DID (no DID document) returns 401 | HTTP 401 |

---

## L4 — Sagas, budget, privacy

**Test IDs:** L4.1–L4.8 (all L0–L3 tests also run)

| ID | Test | Expected |
|---|---|---|
| L4.1 | All non-read caps declare `compensation` or explicit `compensation: null` | Present in manifests |
| L4.2 | `budget_usd` ceiling enforced (set to $0.0001, call a paid cap) | HTTP 402, `STOA_BUDGET_EXCEEDED` |
| L4.3 | Saga plan executes and issues per-step receipts | `outcome: "ok"` per step |
| L4.4 | Saga with injected failure triggers compensation | Compensation receipts present |
| L4.5 | Privacy zone violation blocked | HTTP 451, `STOA_PRIVACY_ZONE_VIOLATION` |
| L4.6 | `GET /v1/receipts/stream` returns NDJSON | HTTP 200, `Content-Type: application/x-ndjson` |
| L4.7 | Receipt stream entries are valid ES256-signed receipts | JWS verifies |
| L4.8 | `/.well-known/stoa.json` declares `conformance_level: "L4"` | Present |

---

## See also

- [conformance/suite.md](suite.md) — how to run the suite
- [conformance/self-attestation.md](self-attestation.md) — publishing your report
- [concepts/04-conformance.md](../concepts/04-conformance.md) — conceptual explanation
- [governance/foundation-handoff.md](../governance/foundation-handoff.md) — five-vendor trigger
