# 02 — Receipt Verify

Standalone receipt verifier. Reads `receipts.jsonl` + a foundation root
signature file, then verifies every receipt's structure, JWS signature, and
Merkle proof inclusion.

**What this demos:**

- `parseReceiptsJsonl()` — parse a JSONL file of receipts
- `parseFoundationRoot()` — parse the daily foundation root `.sig` file
- `verify()` — verify JWS signatures + Merkle proof inclusion in batch
- Structured output with per-vendor cost breakdown
- CI-friendly `--exit-code` mode (exits 1 on any invalid receipt)

---

## How to run

```bash
cd examples/02-receipt-verify
npm install
npm start
```

With explicit file paths:

```bash
npm start -- --root foundation_root_2026-05-13.sig receipts.jsonl
```

As a CI check (exits 1 if any receipt is invalid):

```bash
npm run start:ci
```

Skip JWS signature verification (offline/test mode):

```bash
npm start -- --skip-sig --verbose
```

---

## Expected output

```
Stoa Receipt Verifier
  Receipts : receipts.jsonl (9 receipts)
  Root     : foundation_root_2026-05-13.sig (date: 2026-05-13)
  Root hash: sha256:0xabcdef0123456789abcdef0123456789abcde...
  Skip sig : no

Results: 8 valid, 1 INVALID

[FAIL] #8 stripe.charges.create@1.0.0
       vendor : attacker.example.com
       ts     : 2026-05-17T01:27:00.000Z
       cost   : 9999 cents
       trace  : trace-08-TAMPERED
       reason : Signature invalid: compact JWS has wrong number of parts

Cost summary:
  Total receipts : 9
  Valid receipts : 8 ($0.0013)
  Invalid        : 1
  Total cost     : $1.0012
  Verified cost  : $0.0013 (invalid receipts excluded from reconciliation)

By vendor:
  tryvext.com                      2 receipts  $0.0003
  cal.com                          2 receipts  $0.0005
  resend.com                       2 receipts  $0.0002
  hubspot.com                      1 receipts  $0.0003
  attacker.example.com             1 receipts  $0.0000  (1 INVALID)
  posthog.com                      1 receipts  $0.0000

Done.
```

---

## How to use this as a CI check

Add to your CI pipeline:

```yaml
# .github/workflows/audit.yml
- name: Verify agent receipts
  run: |
    # Download today's foundation root
    curl -s "https://stoa.tryvext.com/v1/foundation/root/$(date +%Y-%m-%d)" \
      > foundation_root_$(date +%Y-%m-%d).sig

    # Copy receipts from your agent's run (or fetch from your logging system)
    cp /var/log/agent/receipts.jsonl .

    # Verify — exits 1 if any receipt is tampered/invalid
    cd examples/02-receipt-verify
    npm start -- --exit-code \
      --root foundation_root_$(date +%Y-%m-%d).sig \
      ../../receipts.jsonl
```

**Why this matters for security:** A tampered receipt (wrong signature, missing
Merkle proof, or mismatched hashes) means an agent may have emitted a false
audit trail. The verifier catches this before it reaches your reconciliation
system.

---

## The sample data

`receipts.jsonl` contains 9 receipts:

| # | Cap | Vendor | Status |
|---|---|---|---|
| 1 | vext.classify.intent | tryvext.com | Valid |
| 2 | hubspot.contacts.search | tryvext.com | Valid |
| 3 | cal.events.find_slot | cal.com | Valid |
| 4 | cal.events.create | cal.com | Valid |
| 5 | resend.email.send | resend.com | Valid |
| 6 | resend.email.send | resend.com | Valid |
| 7 | hubspot.contacts.create | hubspot.com | Valid |
| **8** | **stripe.charges.create** | **attacker.example.com** | **TAMPERED** |
| 9 | posthog.events.query | posthog.com | Valid |

Receipt #8 is deliberately tampered: the `sig` is not a valid compact JWS,
the `vendor_did` is an unknown domain, the `cost_actual_cents` is 9,999 (a
billing-inflation attack), and the `merkle_proof` is empty. The verifier flags
it as invalid and excludes it from the cost reconciliation totals.

---

## Foundation root file format

The `.sig` file is JSON:

```json
{
  "date": "2026-05-13",
  "root": "sha256:0xabcdef...",
  "sig": "eyJhbGci...",
  "algorithm": "ES256",
  "issuer": "did:web:stoa.tryvext.com"
}
```

The `root` is the Merkle tree root over all receipts submitted by all vendors
on that date. The `sig` is an ES256 JWS by the Stoa Foundation's key. Download
today's root with:

```bash
stoa pull --root > foundation_root_$(date +%Y-%m-%d).sig
```

---

## CLI options

| Option | Default | Description |
|---|---|---|
| `--root <path>` | auto-detected | Path to the foundation root `.sig` file |
| `--skip-sig` | false | Skip JWS signature verification |
| `--skip-merkle` | false | Skip Merkle proof verification |
| `--verbose` | false | Print per-receipt details even on success |
| `--exit-code` | false | Exit 1 if any receipts are invalid (CI mode) |
