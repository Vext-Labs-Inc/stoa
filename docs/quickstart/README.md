# Quickstart

Stoa in five minutes. Two paths: **call a cap as an agent client**, or **build a Stoa-conformant server**.

Pick based on what you're shipping. You do not need to read both today.

---

## Prerequisites

- Node.js 20+ (or Python 3.11+ for the Python client path)
- An HTTP client (curl works; the SDK is better)
- For server building: a Cloudflare account or any machine that can run `node`

---

## Which path?

| You are... | Go to |
|---|---|
| Writing an agent that calls SaaS | [Call your first cap](client.md) |
| Building or wrapping a SaaS API | [Build your first server](server.md) |

---

## What you'll have at the end

**Client path:** A TypeScript snippet (or Python) that calls `urn:stoa:cap:resend.email.send@1.4.0` via the Stoa reference endpoint, gets back a signed receipt, and verifies it. Elapsed time: ~5 minutes.

**Server path:** A running local Stoa server (80 lines) that answers capability calls, issues signed receipts, and passes the L0 conformance suite. Elapsed time: ~5 minutes.

---

## The 30-second mental model

Before diving in, the three things that make Stoa different from a plain HTTP API call:

**1. Every call is to a named, versioned capability — not a path.**

```
POST /v1/cap
{ "cap": "urn:stoa:cap:resend.email.send@1.4.0", "inputs": { ... } }
```

The cap URN is stable across server restarts, schema migrations, and vendor CDN moves. The server handles routing internally.

**2. Every successful call returns a signed receipt.**

```json
{
  "output": { "message_id": "msg_01XY" },
  "receipt": {
    "receipt_id": "rcpt_...",
    "cap": "urn:stoa:cap:resend.email.send@1.4.0",
    "outcome": "ok",
    "jws": "eyJhbGciOiJFUzI1NiJ9..."
  }
}
```

The receipt is an ES256 JWS you can verify offline against the vendor's published DID. It proves what ran, when, and what it returned.

**3. Idempotency is a first-class primitive.**

Send an `idem_key` and the server guarantees at-most-one execution even if you retry. No more "did the payment go through?" race conditions.

---

## See also

- [Concepts: Wire envelope](../concepts/01-wire-envelope.md) — the full Stoa/1 envelope spec explained
- [Tutorials: Build a server](../tutorials/01-build-a-server.md) — 80-line deep-dive
- [SDK reference: TypeScript](../sdk/typescript.md)
- [SDK reference: Python](../sdk/python.md)
