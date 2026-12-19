# Conformance Levels: L0 through L4

**Reference:** [spec/SPEC.md §10](../../spec/SPEC.md#10-conformance) · [spec/STOA.md §19](../../spec/STOA.md#19-conformance-levels)

Stoa conformance is a five-level public contract. Each level adds verifiable guarantees that agent clients can rely on. The levels are additive — L3 implies L0, L1, and L2. The conformance test suite is open source, runs against a live endpoint, and emits a machine-readable JSON report.

---

## Why levels instead of binary pass/fail

A binary pass/fail for a protocol with 40+ requirements creates perverse incentives: vendors implement the easiest 80% and claim conformance. Levels make partial progress meaningful and legible to agent authors.

An agent calling a known-L1 server knows it can rely on basic idempotency. An agent calling an L3 server knows it can pass a JWT and trust scope enforcement. An agent calling an L4 server can build full saga plans with compensation and privacy routing.

The levels also make vendor adoption easier: ship L0 in a day, add idempotency for L1, harden auth for L3, and plan for L4 over the next month. Each level has a clear, testable checklist.

---

## Level definitions

### L0 — Wire compatibility

The server speaks the Stoa/1 wire envelope. An L0 server is the minimum viable Stoa server.

**Required:**

1. `POST /v1/cap` accepts the Stoa/1 request envelope (JSON, `Content-Type: application/json`).
2. Response is a Stoa/1 response envelope with `output` and `receipt`.
3. `receipt.jws` is an ES256 JWS verifiable against the vendor's public key.
4. `GET /.well-known/stoa.json` returns `vendor_did`, `conformance_level: "L0"`, and `caps` array.
5. `POST /v1/cap` with unknown cap URN returns `STOA_CAP_NOT_FOUND` (HTTP 404).
6. `POST /v1/cap` with invalid inputs returns `STOA_SCHEMA_INVALID` (HTTP 400).
7. Error responses use the standard error envelope.

**Not required at L0:** idempotency, JWT verification, schema-validated outputs, sagas, privacy routing.

**Build time:** ~30 minutes. See [quickstart/server.md](../quickstart/server.md).

---

### L1 — Idempotency

The server implements idempotency. Agent clients can safely retry without double-executing.

**Required (in addition to L0):**

1. `idem_key` in the request body is stored with a deduplication window of at least 1 hour.
2. Duplicate `idem_key` within the window returns the stored response (HTTP 200) without re-executing.
3. `receipt.outcome` is `"deduplicated"` on duplicate responses.
4. Same `idem_key` with different `inputs` returns `STOA_IDEM_CONFLICT` (HTTP 409).
5. `GET /.well-known/stoa.json` returns `conformance_level: "L1"`.
6. L0 receipt requirements remain satisfied.

**Deduplication storage:** an in-memory `Map` is sufficient for L1 testing (non-durable). Production L1 uses a persistent store (Redis, Cloudflare KV, Postgres). The test suite tests logical behavior, not implementation details.

---

### L2 — Schema contract

The server enforces its output contract. Agent clients can rely on typed, validated responses.

**Required (in addition to L1):**

1. All cap manifests declare `outputs_schema` (JSON Schema 2020-12 draft).
2. Server validates the vendor API's response against `outputs_schema` before issuing the receipt.
3. Schema violation returns `STOA_OUTPUT_SCHEMA_VIOLATION` (HTTP 502), not a malformed response.
4. `idem_key` is mandatory for caps with `side_effect` in `{create, update, delete, action}`.
5. Each cap in `/.well-known/stoa.json` includes `idempotency_class` and `side_effect`.
6. `conformance_level: "L2"` in `/.well-known/stoa.json`.

At L2, agent clients can trust: "if I got a 200, the output matches the declared schema." This is the difference between "the vendor returned something" and "the vendor returned what they said they would."

---

### L3 — Identity and scopes

The server enforces agent identity and capability scopes. Agent clients can trust that other agents cannot call capabilities outside their authorization.

**Required (in addition to L2):**

1. `agent_jwt` is required on all requests.
2. JWT signature is verified against the issuing hive's DID document (`jwks_uri` or `verificationMethod`).
3. JWT `aud` must match the server's `vendor_did`.
4. JWT `exp` is enforced (reject expired tokens).
5. JWT `scope` must include the requested cap (e.g., `cap:hubspot.contacts.create` or `cap:hubspot.*`).
6. Missing or invalid JWT returns `STOA_JWT_INVALID` (HTTP 401).
7. Expired JWT returns `STOA_JWT_EXPIRED` (HTTP 401).
8. Insufficient scope returns `STOA_SCOPE_DENIED` (HTTP 403).
9. `conformance_level: "L3"` in `/.well-known/stoa.json`.

L3 is the level at which the server can be safely exposed to untrusted multi-tenant agent traffic. Below L3, any caller with network access can invoke any cap.

---

### L4 — Sagas, budget, and privacy

The server participates in multi-vendor saga compensation, enforces budget ceilings, and routes by privacy class. This is the level required for the foundation handoff trigger.

**Required (in addition to L3):**

1. Each non-read cap in the manifest declares `compensation` (cap URN + `inputs_from_output` mapping), or explicitly declares `compensation: null` with rationale.
2. The server supports the saga protocol: `plan_id` + `step_index` in requests, `SagaDO`-compatible state management for compensation.
3. `budget_usd` in the request is enforced: if the cap's oracle price exceeds the ceiling, return `STOA_BUDGET_EXCEEDED` (HTTP 402) before execution.
4. Caps with `privacy_class` fields in their `inputs_schema` enforce privacy-zone routing: PII/PHI fields may not be sent to servers outside the declared jurisdiction zones.
5. The server publishes a signed receipt stream at `GET /v1/receipts/stream`.
6. The server registers with (or declares compatibility with) the daily Merkle anchor process.
7. `conformance_level: "L4"` in `/.well-known/stoa.json`.

L4 is the level Vext Labs targets for the Stoa reference runtime. It is the level required for the foundation handoff trigger (five independent L4 vendors).

---

## The conformance test suite

The suite is in [conformance/](../../conformance/). Run it:

```bash
npx @stoa/conformance test https://your-server.example.com --level L3
```

Output:

```
Stoa Conformance Suite v1.0.0
Endpoint: https://your-server.example.com
Target level: L3

L0 — Wire compatibility
  L0.1  POST /v1/cap — 200 for valid envelope                PASS
  L0.2  POST /v1/cap — 400 for invalid schema                PASS
  L0.3  POST /v1/cap — 404 for unknown cap                   PASS
  L0.4  receipt.jws verifiable with vendor public key        PASS
  L0.5  GET /.well-known/stoa.json — vendor_did present      PASS
  L0.6  GET /.well-known/stoa.json — caps array present      PASS
  L0.7  error envelope structure                             PASS

L1 — Idempotency
  L1.1  duplicate idem_key returns stored response           PASS
  L1.2  duplicate idem_key — outcome: "deduplicated"         PASS
  L1.3  same idem_key, different inputs — 409                PASS
  L1.4  deduplication window >= 1 hour                       PASS (3600s)

L2 — Schema contract
  L2.1  outputs_schema declared on all caps                  PASS
  L2.2  response validates against outputs_schema            PASS
  L2.3  vendor error surfaced as STOA_OUTPUT_SCHEMA_VIOLATION PASS
  L2.4  idem_key required for create/update/delete caps      PASS

L3 — Identity and scopes
  L3.1  missing agent_jwt — 401                              PASS
  L3.2  invalid JWT signature — 401                          PASS
  L3.3  expired JWT — 401                                    PASS
  L3.4  wrong aud — 403                                      PASS
  L3.5  insufficient scope — 403                             PASS
  L3.6  valid JWT with correct scope — 200                   PASS

Achieved level: L3

Report written to: stoa-conformance-report.json
```

---

## The JSON conformance report

```json
{
  "spec_version": "1.0.0",
  "suite_version": "1.0.0",
  "endpoint": "https://your-server.example.com",
  "target_level": "L3",
  "achieved_level": "L3",
  "tested_at": "2026-05-10T14:00:00Z",
  "duration_ms": 4821,
  "tests": [
    { "id": "L0.1", "name": "POST /v1/cap — 200 for valid envelope", "passed": true, "duration_ms": 234 },
    ...
  ],
  "summary": {
    "total": 23,
    "passed": 23,
    "failed": 0
  }
}
```

This report is the artifact you publish in your [self-attestation](self-attestation.md). The GitHub Action in [actions/conformance-action/](../../actions/conformance-action/) automates this in CI.

---

## The five-vendor foundation trigger

The foundation handoff (transfer of editorial authority, trademark, and repository ownership to a neutral foundation) fires when five independent vendors achieve L4 conformance. The conformance test suite is the mechanism: vendors run the suite, publish the JSON report, and submit a PR to the `conformance/attested/` directory.

Five independent L4 attestations in that directory triggers the handoff process. Vext Labs commits to initiate transfer within 90 days of the trigger. See [governance/foundation-handoff.md](../governance/foundation-handoff.md) and [spec/GOVERNANCE.md](../../spec/GOVERNANCE.md).

---

## See also

- [conformance/suite.md](../conformance/suite.md) — how to run the suite in detail
- [conformance/self-attestation.md](../conformance/self-attestation.md) — how to publish your conformance report
- [governance/foundation-handoff.md](../governance/foundation-handoff.md) — the five-vendor trigger
- [actions/conformance-action/](../../actions/conformance-action/) — automate conformance in CI
