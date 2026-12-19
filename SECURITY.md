# Security policy

Stoa includes protocol-level security primitives (signed receipts, hive-issued JWTs, model attestation, privacy-class enforcement, idempotency conflict detection). Bugs in those primitives can affect every adopter. We take responsible disclosure seriously.

## Reporting a vulnerability

**Do not open a public Issue.** Email **juwel@vextlabs.ai** with:

1. The subdir / file / line affected (`spec/STOA.md §X`, `edge/src/receipts.ts:N`, etc.)
2. A concrete reproducer (request payload, headers, expected vs actual behavior)
3. The impact (what trust property is violated; severity if you have a CVSS estimate)
4. Whether you've disclosed to anyone else (please don't disclose publicly until coordination)

We will respond within **72 hours** with an initial triage, and within **14 days** with a remediation plan or detailed reasoning for any deferral.

## In scope

- The `spec/`, `edge/`, `graph/`, `identity/`, `bus/`, `sdk/`, `conformance/`, `adapters/` directories of this repo
- `caps.stoa.foundation` registry hosting (when live)
- The reference Stoa Edge deployment at `stoa.tryvext.com`
- Any RFC published under `spec/rfcs/`

## Out of scope

- Bugs in third-party dependencies (please report upstream; we'll mirror on a known-vuln list)
- Bugs in vendor APIs that Stoa adapters wrap (report to the vendor; we'll add advisory notes to the adapter's README)
- Findings on archived / redirected sibling repos (the seven `stoa-*` repos are read-only redirects; report against the monorepo)

## Bug bounty

Stoa is fully open source and Vext Labs does not run a paid bounty program against the public spec. We **do** publicly credit reporters in [`spec/SECURITY-CREDITS.md`](spec/) (if maintained) and in release notes for the resolution. For severe issues we may issue a CVE in coordination with the reporter and (post-handoff) the foundation.

## Coordinated disclosure

We coordinate disclosure with affected adopters. If you report a finding that affects multiple Stoa-conformant runtimes / vendors / adapters, we will:

1. Triage and verify
2. Notify affected parties privately
3. Prepare patches across the affected modules
4. Set a coordinated disclosure date (typically 30–90 days after triage)
5. Publish a security advisory + post-mortem when patches ship

## What we will not do

- We will not pursue legal action against good-faith security researchers
- We will not require an NDA to receive your report
- We will not publicly identify you without your permission

## Cryptographic primitives

If you find a flaw in:

- **Receipt signing** (JWS / ES256 implementation in `edge/src/receipts.ts` or `sdk/src/verify.ts`)
- **Merkle anchoring** (planned daily root construction in `edge/`)
- **JWT verification** (`identity/src/jwt.ts`)
- **Model attestation interface** (`identity/src/model_attestation.ts`)

— send a separate report flagging cryptographic severity. We will engage external cryptographers if appropriate.
