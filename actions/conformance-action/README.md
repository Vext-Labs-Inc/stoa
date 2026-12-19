# Stoa Conformance Action

`stoa-spec/conformance-action@v1`

A reusable GitHub Action that runs the Stoa conformance test suite against any Stoa HTTP endpoint and gates CI on the achieved conformance level. Use this in your vendor repository to ensure your Stoa server stays conformant across every pull request.

---

## Usage

```yaml
# .github/workflows/stoa-conformance.yml
on:
  push:
    branches: [main]
  pull_request:

jobs:
  stoa-conformance:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - name: Deploy to staging
        # (your deploy step here — must produce a live endpoint)
        run: echo "Deploy step here"

      - uses: stoa-spec/conformance-action@v1
        with:
          endpoint: https://staging.your-server.example.com
          required_level: L3
```

---

## Inputs

| Input | Required | Default | Description |
|---|---|---|---|
| `endpoint` | Yes | — | Stoa server base URL. The suite appends `/v1/cap` and `/.well-known/stoa.json`. |
| `required_level` | No | `L3` | Minimum level to pass (`L0` \| `L1` \| `L2` \| `L3` \| `L4`). CI fails if the achieved level is below this. |
| `timeout_seconds` | No | `30` | Per-test HTTP timeout in seconds. |
| `agent_jwt` | No | `""` | Agent JWT for L3+ tests. Store in GitHub Secrets. Required when `required_level` is L3 or L4. |
| `publish_report` | No | `true` | Upload the JSON report as a GitHub Actions artifact (`stoa-conformance-report`). |
| `fail_on_regression` | No | `false` | Fail if achieved level drops below a prior run. Experimental. |
| `node_version` | No | `20` | Node.js version for running `@stoa/conformance`. |

---

## Outputs

| Output | Description |
|---|---|
| `achieved_level` | Conformance level achieved (`L0`–`L4`). |
| `passed` | `"true"` if `achieved_level >= required_level`, else `"false"`. |
| `report_path` | Path to the JSON report: `stoa-conformance-report.json`. |

---

## Common patterns

### Gate on L3 with JWT auth

```yaml
- uses: stoa-spec/conformance-action@v1
  with:
    endpoint: ${{ secrets.STOA_STAGING_ENDPOINT }}
    required_level: L3
    agent_jwt: ${{ secrets.STOA_AGENT_JWT }}
```

### Gate on L1 for a new integration (lower bar while building)

```yaml
- uses: stoa-spec/conformance-action@v1
  with:
    endpoint: https://staging.your-server.example.com
    required_level: L1
```

### Test against a local server (service container)

```yaml
jobs:
  conformance:
    runs-on: ubuntu-latest
    services:
      stoa:
        image: your-registry/your-stoa-server:${{ github.sha }}
        ports:
          - 3000:3000
        env:
          VENDOR_DID: did:web:ci.example.com
          STOA_SIGNING_KEY: ${{ secrets.STOA_SIGNING_KEY }}
        options: >-
          --health-cmd "wget -qO- http://localhost:3000/.well-known/stoa.json"
          --health-interval 5s
          --health-timeout 3s
          --health-retries 10

    steps:
      - uses: stoa-spec/conformance-action@v1
        with:
          endpoint: http://localhost:3000
          required_level: L2
```

### Use output in subsequent steps

```yaml
- uses: stoa-spec/conformance-action@v1
  id: conformance
  with:
    endpoint: ${{ secrets.STOA_ENDPOINT }}
    required_level: L3

- name: Notify Slack on conformance pass
  if: steps.conformance.outputs.passed == 'true'
  run: |
    curl -X POST ${{ secrets.SLACK_WEBHOOK }} \
      -d '{"text":"Stoa conformance: achieved ${{ steps.conformance.outputs.achieved_level }} (L3 required) — PASS"}'
```

---

## Report artifact

When `publish_report: true` (default), the action uploads `stoa-conformance-report.json` as an artifact named `stoa-conformance-report`. Download it from the Actions run page or use the GitHub API:

```bash
gh run download <run-id> -n stoa-conformance-report
cat stoa-conformance-report.json | jq '.tests[] | select(.passed == false)'
```

The report format:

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
    { "id": "L0.1", "name": "...", "passed": true, "duration_ms": 142 },
    ...
  ],
  "summary": { "total": 23, "passed": 23, "failed": 0 }
}
```

---

## Self-attestation

After your endpoint achieves L4 and you want to contribute to the foundation handoff trigger:

1. Run the suite locally: `npx @stoa/conformance test https://your-server.example.com --level L4 --json --output report.json`
2. Sign the report: `stoa-conformance sign-report report.json --vendor-did did:web:your-server.example.com --signing-key ./key.pem`
3. Open a PR to `Vext-Labs-Inc/stoa`: copy the signed attestation to `conformance/attested/your-org.json`.

See [docs/conformance/self-attestation.md](../../docs/conformance/self-attestation.md) for the full process.

---

## Troubleshooting

**"suite did not produce a report"** — The `stoa-conformance` CLI failed to start. Check that your `node_version` is 20+.

**"achieved L_UNKNOWN"** — The endpoint was unreachable or returned non-JSON. Check that your deploy step completed and the endpoint is live before the conformance step runs.

**L3 failures with `STOA_JWT_INVALID`** — Provide `agent_jwt` as a secret and pass it with `agent_jwt: ${{ secrets.STOA_AGENT_JWT }}`.

**Timeout failures** — Increase `timeout_seconds`. The default 30s may be too tight for slow vendor APIs.

---

## Local reproduction

Reproduce any CI failure locally:

```bash
npx @stoa/conformance test https://your-server.example.com \
  --level L3 \
  --verbose \
  --agent-jwt "$(cat test-jwt.txt)"
```

The `--verbose` flag prints the full request/response for each test, making it easy to identify exactly what the server is returning.

---

## License

Apache-2.0. See [LICENSE-CODE](../../LICENSE-CODE).
