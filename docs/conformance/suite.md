# Running the Conformance Suite

The conformance suite is in [conformance/](../../conformance/). It runs against a live HTTP endpoint and emits a JSON report. This page covers installation, usage, CI integration, and interpreting results.

---

## Installation

```bash
npm install -g @stoa/conformance
```

Or run without installing:

```bash
npx @stoa/conformance test <endpoint> [options]
```

---

## Basic usage

```bash
stoa-conformance test https://your-server.example.com
```

By default, the suite tests through the highest level the server declares in `/.well-known/stoa.json`. To target a specific level:

```bash
stoa-conformance test https://your-server.example.com --level L3
```

---

## Options

| Flag | Default | Description |
|---|---|---|
| `--level <L0-L4>` | Auto-detect from `/.well-known/stoa.json` | Target conformance level |
| `--timeout <seconds>` | `30` | Per-test timeout |
| `--json` | (stdout) | Emit machine-readable JSON report |
| `--output <file>` | stdout | Write report to file |
| `--agent-jwt <token>` | None | JWT for L3+ tests |
| `--vendor-did <did>` | Auto-fetch | Vendor DID for receipt verification |
| `--skip <ids>` | None | Skip specific test IDs (comma-separated) |
| `--only <ids>` | None | Run only specific test IDs |
| `--verbose` | False | Show request/response for each test |

---

## Output

```
Stoa Conformance Suite v1.0.0
Endpoint: https://your-server.example.com
Target level: L3

L0 — Wire compatibility (7 tests)
  L0.1  POST /v1/cap returns 200 for valid envelope                    PASS  (142ms)
  L0.2  POST /v1/cap returns 400 for invalid schema                    PASS  (89ms)
  L0.3  POST /v1/cap returns 404 for unknown cap                       PASS  (91ms)
  L0.4  Response includes receipt.jws on success                       PASS  (142ms)
  L0.5  receipt.jws verifies against vendor DID public key             PASS  (234ms)
  L0.6  GET /.well-known/stoa.json returns vendor_did                  PASS  (55ms)
  L0.7  GET /.well-known/stoa.json returns caps array                  PASS  (55ms)

L1 — Idempotency (4 tests)
  L1.1  Duplicate idem_key returns stored response                     PASS  (201ms)
  L1.2  Deduplicated response has same receipt_id                      PASS  (201ms)
  L1.3  Same idem_key with different inputs returns 409                PASS  (113ms)
  L1.4  Deduplication window >= 1 hour                                 PASS  (115ms)

L2 — Schema contract (5 tests)
  L2.1  outputs_schema declared on all caps                            PASS  (55ms)
  L2.2  Response validates against outputs_schema                      PASS  (142ms)
  L2.3  side_effect declared on all caps                               PASS  (55ms)
  L2.4  idempotency_class declared on all caps                         PASS  (55ms)
  L2.5  Create cap without idem_key returns 400                        FAIL  (98ms)
        Expected: HTTP 400 with STOA_SCHEMA_INVALID
        Got:      HTTP 200 — server did not enforce idem_key requirement

L3 — Identity and scopes (7 tests)
  [SKIPPED — prerequisite L2 failed]

────────────────────────────────────────────────────────
Achieved level: L1 (L2 blocked by L2.5 failure)
Tests: 16 passed, 1 failed, 7 skipped

Report written to: stoa-conformance-report.json
```

The suite stops testing a level if any test in that level fails. Lower levels are always tested in full.

---

## JSON report format

```json
{
  "spec_version": "1.0.0",
  "suite_version": "1.0.0",
  "endpoint": "https://your-server.example.com",
  "target_level": "L3",
  "achieved_level": "L1",
  "tested_at": "2026-05-10T14:00:00Z",
  "duration_ms": 4821,
  "tests": [
    {
      "id": "L0.1",
      "name": "POST /v1/cap returns 200 for valid envelope",
      "level": "L0",
      "passed": true,
      "duration_ms": 142,
      "request": { "method": "POST", "url": "/v1/cap", "body": { "..." } },
      "response": { "status": 200, "body": { "..." } }
    },
    {
      "id": "L2.5",
      "name": "Create cap without idem_key returns 400",
      "level": "L2",
      "passed": false,
      "duration_ms": 98,
      "failure": {
        "expected": "HTTP 400 with error.code STOA_SCHEMA_INVALID",
        "got": "HTTP 200 — idem_key not enforced",
        "request": { "..." },
        "response": { "..." }
      }
    }
  ],
  "summary": {
    "total": 24,
    "passed": 16,
    "failed": 1,
    "skipped": 7
  }
}
```

---

## CI integration

The [GitHub Action](../../actions/conformance-action/) automates this in pull requests:

```yaml
# .github/workflows/stoa-conformance.yml
on: [push, pull_request]

jobs:
  conformance:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: stoa-spec/conformance-action@v1
        with:
          endpoint: ${{ secrets.STOA_ENDPOINT }}
          required_level: L3
          publish_report: true
```

The action fails the PR if the achieved level is below `required_level`.

---

## Running against a local server

```bash
# In one terminal
VENDOR_DID="did:web:localhost" node dist/index.js

# In another
stoa-conformance test http://localhost:3000 --level L1
```

For L3 tests locally, you need a valid agent JWT. Generate a test JWT:

```bash
stoa-conformance generate-test-jwt \
  --vendor-did did:web:localhost \
  --signing-key ./test-hive-key.pem \
  --scope "cap:*"
```

Pass it to the suite:

```bash
stoa-conformance test http://localhost:3000 --level L3 \
  --agent-jwt "$(stoa-conformance generate-test-jwt ...)"
```

---

## See also

- [conformance/levels.md](levels.md) — normative test definitions
- [conformance/self-attestation.md](self-attestation.md) — publish your report
- [actions/conformance-action/](../../actions/conformance-action/) — GitHub Action
