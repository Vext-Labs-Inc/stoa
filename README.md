# Stoa

The wire spec for agent-readable SaaS. Every action is a JWS-signed receipt
anchored to a daily Merkle root that anyone can re-verify.

```
pip install stoa-verify
stoa-verify https://theron.tryvext.com/api/stoa/receipt/<id>
```

That's it. Run the verifier on any receipt. Stoa is the protocol. Theron is
one of (eventually) many implementations.

[Spec](https://stoa.tryvext.com) · [Verifier source](./packages/stoa-verify) · [How to implement Stoa as a vendor](./CONTRIBUTING.md)

---

## What a Stoa receipt is

```json
{
  "alg": "ES256",
  "cap": "vext.contact.submit",
  "vendor_did": "did:web:stoa.tryvext.com",
  "ts": 1716700000,
  "input_hash":  "sha256:...",
  "output_hash": "sha256:...",
  "state_delta_hash": null
}
```

The body is signed JWS-ES256. The signature is verifiable against the
vendor's published JWKS at `/.well-known/stoa-edge/keys.json`. The leaf
hash is `sha256(jws)`. Every day the vendor anchors that day's receipts
into a Merkle tree and publishes the root at
`/.well-known/stoa-edge/daily-roots/<date>.json`. The verifier replays
the inclusion proof against that root.

Four layers of evidence. One CLI command to walk all four.

## Why this exists

MCP gave the agent world a wire format. It does not ship idempotency,
typed errors with remediation, multi-vendor sagas, cost ceilings,
signed receipts, or audit chains. Stoa is the upper-stack MCP refused
to ship. A Stoa-conformant server can speak MCP at the wire layer for
backwards compatibility.

The longer philosophy is in [FOUNDER_ESSAY.md](./FOUNDER_ESSAY.md).

Vext Labs is the v0.1 editor of the Stoa spec, not its owner. Other
Vext Labs open-source work lives on the org page at
[github.com/Vext-Labs-Inc](https://github.com/Vext-Labs-Inc). The
Vext product (Theron) is at
[theron.tryvext.com](https://theron.tryvext.com).

## Vendors using Stoa

| Vendor | Status | Receipts |
|---|---|---|
| Theron (Vext Labs) | Live | [browse](https://theron.tryvext.com/stoa/receipts) |
| (vendor #2 — your name here) | — | — |
| (vendor #3) | — | — |
| (vendor #4) | — | — |
| (vendor #5) | — | — |

Vext is interim editor of v0.1. The spec passes to a foundation when
vendor #5 ships live receipts.

To put your vendor in this table, ship a `/.well-known/stoa.json`
manifest plus a `/api/stoa/receipt/<id>` endpoint that returns Stoa
envelopes, then open a PR against this README.

## Install

### Verifier (Python)

```
pip install stoa-verify
stoa-verify <receipt-id-or-url>
stoa-verify --json <id>          # machine-readable output
```

Source: [`packages/stoa-verify/`](./packages/stoa-verify/). Apache 2.0.

### SDK (TypeScript)

```
npm install @stoa/sdk
```

Source: [`sdk/`](./sdk/).

### SDK (Python)

```
pip install stoa
```

Source: [`sdk-py/`](./sdk-py/).

## Specification

The v0.1 wire spec is in [`spec/STOA.md`](./spec/STOA.md). The
human-readable landing for the spec is at
[stoa.tryvext.com](https://stoa.tryvext.com). RFCs land in
[`spec/rfcs/`](./spec/rfcs/).

| Read this | If you want to |
|---|---|
| [spec/STOA.md §1](./spec/STOA.md#1-what-stoa-is) | Understand the protocol in 30 seconds |
| [spec/STOA.md §11](./spec/STOA.md#11-receipts--audit) | Understand receipts + Merkle anchoring |
| [spec/SPEC.md](./spec/SPEC.md) | Implement a Stoa-conformant endpoint |
| [packages/stoa-verify/README.md](./packages/stoa-verify/README.md) | Run the verifier in 30 seconds |
| [CONTRIBUTING.md](./CONTRIBUTING.md) | Open a Discussion, file an RFC, or implement Stoa as a vendor |
| [FOUNDER_ESSAY.md](./FOUNDER_ESSAY.md) | Read the longer "why" |

## License

- The wire spec ([`spec/`](./spec/)) is **CC-BY-4.0**.
- Reference code, verifier, runtime, SDKs ([`packages/`](./packages/),
  [`sdk/`](./sdk/), [`sdk-py/`](./sdk-py/), [`edge/`](./edge/), etc.)
  is **Apache 2.0**.

See [LICENSE](./LICENSE) and [LICENSE-CODE](./LICENSE-CODE).

## Governance

Vext Labs is the editor of v0.1. The spec passes to a foundation when
five independent vendors publish full-conformance receipts. See
[`spec/GOVERNANCE.md`](./spec/GOVERNANCE.md).
