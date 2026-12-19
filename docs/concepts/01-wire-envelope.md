# Stoa/1 — The Wire Envelope

**Reference:** [spec/rfcs/RFC-0001](../../spec/rfcs/RFC-0001-stoa-1-wire-envelope.md) · [spec/SPEC.md §3](../../spec/SPEC.md#3-wire-envelope--stoa1)

Stoa/1 is the wire protocol that agents and servers use to communicate. Every capability call — from any agent, to any Stoa-conformant server, in any language — uses the same envelope. This document explains the design and every field.

---

## The ten-minute version

A Stoa capability call is a single `POST` to `/v1/cap`. The request body is a JSON object called the **Stoa/1 request envelope**. The response is a JSON object called the **Stoa/1 response envelope**. Both are versioned, typed, and defined in a machine-readable schema.

### Request envelope

```json
{
  "stoa_version": "1",
  "cap": "urn:stoa:cap:hubspot.contacts.create@2.3.1",
  "inputs": {
    "email": "alice@example.com",
    "first_name": "Alice",
    "last_name": "Lund"
  },
  "idem_key": "550e8400-e29b-41d4-a716-446655440000",
  "budget_usd": 0.05,
  "agent_jwt": "eyJhbGciOiJFUzI1NiIsInR5cCI6IkpXVCIsImtpZCI6ImhpdmUta2V5LTEifQ...",
  "trace_id": "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01",
  "plan_id": "plan_01JVKQ7ZXYZ",
  "step_index": 0
}
```

### Response envelope

```json
{
  "stoa_version": "1",
  "output": {
    "contact_id": "ct_01ABC",
    "email": "alice@example.com",
    "created_at": "2026-05-10T14:23:00Z"
  },
  "receipt": {
    "receipt_id": "rcpt_01JVKQ8HABC",
    "cap": "urn:stoa:cap:hubspot.contacts.create@2.3.1",
    "outcome": "ok",
    "inputs_hash": "sha256:a3f8...",
    "output_hash": "sha256:b7c1...",
    "issued_at": "2026-05-10T14:23:00.412Z",
    "vendor": "did:web:api.hubspot.com",
    "idem_key": "550e8400-e29b-41d4-a716-446655440000",
    "jws": "eyJhbGciOiJFUzI1NiJ9.eyJyZWNlaXB0X2lkIjoicmNwdF8wMUpWS1E4SEFCQ..."
  }
}
```

That is the complete contract. No streaming, no multiplexing at this layer, no protocol negotiation. One POST in, one JSON object out.

---

## Field-by-field reference

### Request fields

#### `stoa_version` (string, required at L2+)

The protocol version string. Must be `"1"` for the current spec. Future major versions would use `"2"`, and servers would negotiate. L0 and L1 servers SHOULD accept requests without this field and treat them as version 1.

#### `cap` (string, required)

The capability URN in the format `urn:stoa:cap:<vendor>.<domain>.<action>@<semver>`.

```
urn:stoa:cap:hubspot.contacts.create@2.3.1
             ^^^^^^^ ^^^^^^^^ ^^^^^^ ^^^^^
             vendor  domain   action semver
```

URN structure rules:
- `vendor`: the organization identifier, lowercase, no dots
- `domain`: the product/resource area, lowercase, dots allowed for nesting (e.g. `billing.subscriptions`)
- `action`: the operation, lowercase
- `semver`: full semver per semver.org — `major.minor.patch`; prerelease (`@2.3.1-beta.1`) allowed but not recommended for production caps

The server MAY support `@*` as a wildcard for the latest compatible version within the same major. This is opt-in; clients SHOULD always pin the major version.

#### `inputs` (object, required)

The input payload. Shape is defined by the cap's `inputs_schema` JSON Schema field in the capability manifest (`graph/caps/<vendor>/<cap>.json`). The server validates this schema before executing. Validation failure returns HTTP 400 with `error.code: "STOA_SCHEMA_INVALID"`.

Fields marked with privacy classes (e.g. `PII.email`) in the manifest are subject to privacy-zone routing. See [concepts/06-privacy.md](06-privacy.md).

#### `idem_key` (string, optional at L0/L1; required at L2+ for non-read caps)

A client-supplied idempotency key. Any string up to 256 characters, unique per intent. UUIDs work well. The server stores this key and the response; if the same key arrives again within the deduplication window (default 24h), the server returns the stored response without re-executing.

Rules:
- The key is scoped to the `cap` URN and the agent's DID. The same key used by two different agents is not a conflict.
- If the same key arrives with different `inputs`, the server returns HTTP 409 with `error.code: "STOA_IDEM_CONFLICT"`.
- If the server is still executing the original request when a duplicate arrives, it returns HTTP 202 with a `Retry-After` header (the saga is in flight).
- For `side_effect: "read"` caps, the server MAY ignore `idem_key` since reads are inherently idempotent.

#### `budget_usd` (number, optional)

Per-call spending ceiling in USD. If the cap's estimated cost exceeds this value, the server returns HTTP 402 with `error.code: "STOA_BUDGET_EXCEEDED"`. For multi-step plans, the plan-level budget in the `Plan` builder spans all steps; this field applies to a single cap call.

The server's price oracle provides the estimated cost. The oracle is updated at cap-manifest publication time and refreshed at minimum daily. See [concepts/08-payments.md](08-payments.md).

#### `agent_jwt` (string, required at L3+)

A JWT issued by the agent's hive (identity provider). The JWT must include:
- `sub`: the agent's DID (`did:web:...` or `did:key:...`)
- `iss`: the hive's DID
- `aud`: the server's vendor DID (prevents replay across servers)
- `exp`: expiration timestamp (max 1 hour from `iat`)
- `scope`: space-separated capability scopes the agent is authorized for (e.g. `cap:hubspot.contacts.create cap:resend.email.send`)

At L3+, the server verifies the JWT's signature against the hive's published DID document, checks `aud`, checks `exp`, and checks that the requested `cap` is within `scope`. Any failure returns HTTP 403 with an appropriate error code.

For development and L0/L1 testing, `agent_jwt` can be omitted and the server trusts the caller.

#### `trace_id` (string, optional)

W3C `traceparent` format: `00-<trace-id>-<parent-span-id>-<flags>`. The server propagates this to downstream vendor calls and includes it in the receipt. Use this for distributed tracing across multi-vendor plans. See [trace/](../../trace/).

#### `plan_id` (string, optional)

The saga plan ID when this call is a step in a multi-step plan. Provided by the `Plan` builder; not typically set manually. Enables the `SagaDO` to track plan state and trigger compensation.

#### `step_index` (integer, optional)

Zero-based index of this call within its plan. Required when `plan_id` is set. Enables dependency resolution (step N can reference `$.steps[N-1].output`).

---

### Response fields

#### `stoa_version` (string)

Always `"1"` in the current protocol version.

#### `output` (object)

The capability's return value. Shape is defined by the cap's `outputs_schema` JSON Schema field in the manifest. The server MUST validate the output against this schema before issuing the receipt. If the vendor API returns something that violates the schema, the server returns HTTP 502 with `error.code: "STOA_OUTPUT_SCHEMA_VIOLATION"`.

The output object is always present on `outcome: "ok"` responses and absent on error responses.

#### `receipt` (object)

Present on all successful (`2xx`) responses, and on deduplicated responses. Not present on error responses.

| Field | Type | Description |
|---|---|---|
| `receipt_id` | string | Stable, globally unique identifier for this receipt. Format: `rcpt_<ulid>`. |
| `cap` | string | The capability URN that was executed. |
| `outcome` | enum | `"ok"` \| `"deduplicated"` \| `"compensated"` |
| `inputs_hash` | string | `sha256:<hex>` hash of the canonical (alphabetically sorted) JSON serialization of `inputs`. |
| `output_hash` | string | `sha256:<hex>` hash of the canonical JSON serialization of `output`. |
| `issued_at` | string | ISO 8601 timestamp when the receipt was issued by the server. |
| `vendor` | string | The server's vendor DID. |
| `idem_key` | string | Echo of the client-supplied `idem_key`, if any. |
| `jws` | string | ES256 JWS compact serialization. The payload is the receipt object minus the `jws` field itself, canonicalized. |

The `jws` field enables offline verification: any party with the vendor's public key (from their DID document) can verify the receipt without trusting the server's current state. See [concepts/02-receipts.md](02-receipts.md).

---

### Error response

On error, the response body uses this shape:

```json
{
  "stoa_version": "1",
  "error": {
    "code": "STOA_CAP_NOT_FOUND",
    "message": "No capability registered: urn:stoa:cap:acme.missing@1.0.0",
    "hint": "Check the capability URN spelling. Run `stoa search acme` to list available caps.",
    "next_capability": null,
    "vendor_code": null,
    "vendor_message": null
  }
}
```

Error codes are a closed enum defined in [SPEC.md §5](../../spec/SPEC.md#5-errors):

| Code | HTTP status | Meaning |
|---|---|---|
| `STOA_CAP_NOT_FOUND` | 404 | URN not registered on this server |
| `STOA_SCHEMA_INVALID` | 400 | Inputs failed JSON Schema validation |
| `STOA_IDEM_CONFLICT` | 409 | Same idem_key, different inputs |
| `STOA_BUDGET_EXCEEDED` | 402 | Call would exceed the budget ceiling |
| `STOA_SCOPE_DENIED` | 403 | Agent JWT lacks the required scope |
| `STOA_JWT_EXPIRED` | 401 | Agent JWT is expired |
| `STOA_JWT_INVALID` | 401 | Agent JWT signature verification failed |
| `STOA_OUTPUT_SCHEMA_VIOLATION` | 502 | Vendor returned output violating declared schema |
| `STOA_VENDOR_ERROR` | 502 | Downstream vendor returned an error |
| `STOA_SAGA_ABORT` | 409 | Multi-step plan aborted (see saga receipt for details) |
| `STOA_RATE_LIMITED` | 429 | Shield rate limit triggered |

Servers MUST NOT return error codes outside this set for protocol-level errors. Vendor-specific errors are surfaced via `vendor_code` and `vendor_message` inside a `STOA_VENDOR_ERROR` response.

---

## Content negotiation

The server must accept `Content-Type: application/json`. It must respond with `Content-Type: application/json`.

Future protocol versions may add `Content-Type: application/stoa+json` for version negotiation. For now, `application/json` is correct.

---

## HTTP method and path

The canonical capability endpoint is `POST /v1/cap`. This is the only required path. Servers MAY expose additional paths for compatibility (e.g. `/mcp` for MCP-compatible clients) but `POST /v1/cap` is what the spec tests.

---

## Versioning of the envelope

The envelope version is independent of the cap version. `stoa_version: "1"` means the envelope format is Stoa/1. The cap `@2.3.1` means the capability's input/output contract is at semantic version 2.3.1. These version axes are orthogonal.

When a future Stoa/2 is published:
- Servers SHOULD continue accepting Stoa/1 requests for a deprecation period of at least 12 months.
- The spec will define a negotiation mechanism (likely via `stoa_version` in the request and a `Stoa-Version: 2` response header).

---

## See also

- [RFC-0001: Stoa/1 wire envelope](../../spec/rfcs/RFC-0001-stoa-1-wire-envelope.md) — the normative definition
- [concepts/02-receipts.md](02-receipts.md) — signed receipts and Merkle anchoring in depth
- [concepts/03-sagas.md](03-sagas.md) — multi-vendor saga composition
- [concepts/04-conformance.md](04-conformance.md) — what L0 through L4 each require
- [quickstart/client.md](../quickstart/client.md) — call your first cap right now
