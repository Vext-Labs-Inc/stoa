# Self-Attestation

After running the conformance suite and achieving your target level, publish the result as a self-attestation. Attestations are public, versioned, and tracked in the repository.

---

## Who should self-attest

Any vendor operating a Stoa-conformant endpoint. Self-attestation is voluntary for L0–L3. For the **foundation handoff trigger**, five independent L4 self-attestations (each from a different organization) are required.

---

## Attestation process

### 1. Run the conformance suite

```bash
stoa-conformance test https://your-server.example.com \
  --level L4 \
  --json \
  --output stoa-conformance-report.json
```

The JSON report is the evidence artifact.

### 2. Sign the report

Sign the report with your vendor's DID signing key:

```bash
stoa-conformance sign-report stoa-conformance-report.json \
  --vendor-did did:web:api.yourcompany.com \
  --signing-key ./vendor-key.pem \
  --output stoa-attestation.json
```

The signed attestation:

```json
{
  "version": "1",
  "vendor_did": "did:web:api.yourcompany.com",
  "endpoint": "https://api.yourcompany.com/v1/cap",
  "achieved_level": "L4",
  "tested_at": "2026-05-10T14:00:00Z",
  "suite_version": "1.0.0",
  "report_hash": "sha256:a3f8...",
  "jws": "eyJhbGciOiJFUzI1NiJ9..."
}
```

### 3. Open a PR to the conformance registry

Fork `Vext-Labs-Inc/stoa` and add your attestation:

```bash
cp stoa-attestation.json conformance/attested/<your-vendor-slug>.json
# Also add the full report if you want it public:
cp stoa-conformance-report.json conformance/attested/<your-vendor-slug>-report.json

git add conformance/attested/
git commit -m "conformance: <YourCompany> achieves L4 attestation"
```

Open a PR. Label it `conformance-attestation`. A maintainer will verify:
- The `jws` signature validates against the vendor's DID document.
- The `vendor_did`'s DID document is published and resolves.
- The `endpoint` is live and the conformance suite can be re-run.

### 4. Merge and track

Once merged, your attestation is tracked in `conformance/attested/`. The repository's CI re-runs the suite against your endpoint weekly and flags regressions.

---

## What appears in the registry

```
conformance/attested/
├── hubspot.json              # L4 attestation
├── stripe.json               # L4 attestation
├── resend.json               # L3 attestation
├── yourcompany.json          # your attestation
└── README.md                 # current L4 count: N/5 toward handoff
```

The `README.md` in that directory tracks the count toward the five-vendor handoff trigger. When it reaches five, the foundation handoff process begins.

---

## Re-attestation policy

Attestations are valid for 90 days. After 90 days without a re-run, the attestation is marked stale in the registry. The repository's CI sends a notification to the PR author.

To re-attest:

```bash
stoa-conformance test https://api.yourcompany.com/v1/cap --level L4 --json --output new-report.json
stoa-conformance sign-report new-report.json --vendor-did did:web:api.yourcompany.com ...
# Open a PR updating conformance/attested/yourcompany.json
```

---

## See also

- [conformance/levels.md](levels.md) — level definitions
- [conformance/suite.md](suite.md) — running the suite
- [governance/foundation-handoff.md](../governance/foundation-handoff.md) — the five-vendor trigger
