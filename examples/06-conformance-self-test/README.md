# 06 — Conformance Self-Test

A Stoa server that runs the `@stoa/conformance` suite against itself on every
boot. Useful for CI: a vendor runs `npm test` and immediately sees their L0-L4
conformance score. If they're not at the target level, the process exits 1.

**What this demos:**

- `createStoaServer()` — a minimal L2-conformant server (in `lib/stoa-server.ts`)
- `runConformanceSuite()` from `@stoa/conformance` — the full L0-L4 test runner
- `emitReportJson()` — serialize the report to JSON for CI artifacts
- `printReportSummary()` — pretty-print for the terminal
- Three test scenarios: passing (L2), broken discovery (L0 fail), missing side_effects (L1 fail)
- How to integrate into GitHub Actions and publish the report URL

---

## How to run

```bash
cd examples/06-conformance-self-test
npm install
npm start        # All 3 scenarios
npm test         # CI mode — exits 1 if server is not L2
```

Single scenario:

```bash
npm start -- --scenario passing
npm start -- --scenario broken-discovery
npm start -- --scenario omit-side-effects
```

Save JSON reports:

```bash
npm start -- --save-report
# Reports appear in examples/06-conformance-self-test/reports/
```

---

## Expected output (npm test / passing scenario)

```
Stoa Conformance Self-Test
  Target level : L2
  CI mode      : true
  Timeout      : 15000ms per test

============================================================
Scenario: passing
  Full L2-conformant server. Expected: passes L0, L1, L2.
============================================================
  Server started at http://localhost:8800
  Running conformance suite (timeout: 15000ms per test)...

Conformance Report
  Target   : http://localhost:8800
  Vendor   : Self-Test Server
  Level    : L2
  Tested   : 2026-05-13T12:00:00.000Z
  Duration : 234ms

Suite results:
  [PASS] discovery.well-known-resolves (L0)
  [PASS] discovery.spec-version-valid (L0)
  [PASS] discovery.vendor-name-present (L0)
  [PASS] typed.side-effects-declared (L1)
  [PASS] idempotency.declared (L2)
  [PASS] error-envelope.typed-code (L2)
  [PASS] error-envelope.remediation-hint (L2)

Per-capability (demo.echo):
  [PASS] typed.side-effects-declared (L1)
  [PASS] idempotency.idem-key-accepted (L2)
  [PASS] error-envelope.capability-not-found-typed (L2)

Summary: 10 pass, 0 fail, 0 warn, 0 skip

CI PASSED: Server achieved L2 (target: L2+)
Done.
```

---

## The three scenarios

### 1. Passing (L2)

A fully conformant server. Discovery doc is valid, capability manifest includes
`side_effects`, error envelopes include typed `code` + `remediation.hint`,
and the server handles the `Idempotency-Key` header.

### 2. Broken discovery (L0 fail)

The `/.well-known/stoa.json` document returns an invalid shape (missing
`spec_version`, `vendor`). The conformance runner detects this immediately
and marks L0 as failed. No further tests run.

```
[FAIL] discovery.spec-version-valid (L0)
       Note: Response did not match StoaDiscoveryDocSchema
```

### 3. Missing side_effects (L1 fail)

The capability manifest omits the `side_effects` block. L1 (Typed) requires
every capability to declare its side effects. L0 tests pass (discovery is
valid), but L1 fails.

```
[PASS] discovery.well-known-resolves (L0)
[FAIL] typed.side-effects-declared (L1)
       Note: Cap "demo.echo" is missing side_effects block — required for L1 (Typed)
```

---

## GitHub Actions integration

```yaml
# .github/workflows/conformance.yml
name: Stoa Conformance

on:
  push:
    branches: [main]
  pull_request:

jobs:
  conformance:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - uses: actions/setup-node@v4
        with:
          node-version: '22'

      - name: Install dependencies
        run: npm install
        working-directory: examples/06-conformance-self-test

      - name: Run conformance self-test
        run: npm test -- --ci --level L2 --save-report
        working-directory: examples/06-conformance-self-test

      - name: Upload conformance report
        uses: actions/upload-artifact@v4
        if: always()
        with:
          name: conformance-report
          path: examples/06-conformance-self-test/reports/*.json

      # Optional: publish report to R2 / GitHub Pages and update discovery doc
      - name: Publish report URL
        if: github.ref == 'refs/heads/main'
        run: |
          REPORT_URL="https://your-server.example.com/conformance/$(date +%Y-%m-%d).json"
          echo "Report published at: $REPORT_URL"
          # Upload to R2:
          # aws s3 cp reports/*.json s3://your-bucket/conformance/ \
          #   --endpoint-url $R2_ENDPOINT
```

---

## Conformance levels

| Level | Gate | What the suite checks |
|---|---|---|
| **L0** Discoverable | `/.well-known/stoa.json` resolves and validates | spec_version, vendor.name, valid URL shapes |
| **L1** Typed | L0 + capability manifest | side_effects declared, URN format, I/O schemas |
| **L2** Idempotent | L1 + idempotency | Idempotency-Key header handled, typed errors with remediation hints |
| **L3** Stateful | L2 + state envelope | state_delta in responses, continuation tokens, bus subscriptions |
| **L4** Composable | L3 + full audit | Scopes enforced, signed receipts verifiable, compensation declared, privacy classes, price oracle |

Most vendors should aim for **L2** as their baseline. L4 is required for the
[5-vendor foundation handoff trigger](../../spec/GOVERNANCE.md).

---

## Publishing your conformance report

Once your server passes the level you target, make the JSON report publicly
accessible and reference it in your discovery doc:

```json
{
  "conformance": {
    "level": "L2",
    "tested_at": "2026-05-13T12:00:00.000Z",
    "report_url": "https://your-server.example.com/conformance/2026-05-13.json"
  }
}
```

The Stoa registry reads `report_url` to display a conformance badge next to
your vendor listing. Clients can verify your claim by fetching and parsing
the report themselves.

---

## Using this as a vendor regression guard

Run the self-test on every deploy, not just in CI:

```typescript
// In your server startup:
import { runConformanceSuite } from "@stoa/conformance";

server.listen(port, async () => {
  const report = await runConformanceSuite(`http://localhost:${port}`);
  if (report.level !== "L4") {
    console.error("Conformance regression detected!", report.summary);
    // Alert your on-call, or in dev: just log and continue
  }
});
```

If a deploy introduces a regression (e.g., a middleware strips the
`Idempotency-Key` header), the self-test catches it before traffic hits.
