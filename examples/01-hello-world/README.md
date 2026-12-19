# 01 — Hello World

The smallest possible Stoa client. Calls one capability, prints the output and
receipt, then verifies the receipt signature.

**What this demos:**

- `execute()` — build a Stoa/1 envelope and POST it
- The receipt object and what every field means
- `verify()` — check a receipt's JWS signature against the vendor's DID
- Budget enforcement (`ceiling_cents`) and retry configuration
- The `Acting-As` header for audit trail

---

## How to run

```bash
cd examples/01-hello-world
npm install
npm start
```

With a real auth token:

```bash
STOA_AUTH_TOKEN=sk_test_... npm start
```

Against a local server (e.g. example 04):

```bash
STOA_ENDPOINT=http://localhost:8787/v1/cap npm start
```

---

## Expected output

```
Stoa hello-world example
  Endpoint : https://tryvext.com/v1/cap
  Cap      : urn:stoa:cap:vext.classify.intent@1.0.0
  Input    : { query: 'fix the auth bug' }

=== Output ===
{
  "intent": "bug_fix",
  "domain": "auth",
  "confidence": 0.97,
  "suggested_caps": [
    "urn:stoa:cap:github.issues.create@1.0.0",
    "urn:stoa:cap:linear.issues.create@1.2.0"
  ]
}

=== Cost ===
  Actual: 1 cents
    classify.llm: 1 cents

=== Receipt ===
  sig (truncated) : eyJhbGciOiJFUzI1NiIsImtpZCI6...
  vendor_did      : did:web:tryvext.com
  cap             : urn:stoa:cap:vext.classify.intent@1.0.0
  ts              : 1747526400 (2026-05-18T00:00:00.000Z)
  input_hash      : sha256:0xabc123...
  output_hash     : sha256:0xdef456...
  merkle_root     : sha256:0x789...
  merkle_proof    : [5 node(s)]

=== Receipt Verification ===
  Fetching JWKS from: https://tryvext.com/.well-known/stoa-edge/keys.json
  Receipt verified: PASS

Done.
```

---

## What is happening under the hood

### 1. Building the Stoa/1 envelope

`execute()` validates the request with Zod and sends this JSON body:

```json
{
  "stoa": "1",
  "cap": "urn:stoa:cap:vext.classify.intent@1.0.0",
  "input": { "query": "fix the auth bug" },
  "budget": { "ceiling_cents": 10 },
  "idem": "did:web:my-agent.example.com:hello-world-demo:1",
  "trace": { "plan": "hello-world-demo", "step": 1 }
}
```

The `idem` key is generated from `(agent_id, plan_id, step_id)`. If the network
drops and you retry, the vendor deduplicates on this key — you get back the same
output without a duplicate side effect.

### 2. The receipt

Every Stoa response includes a receipt. It is a compact JWS
(`header.payload.signature`) signed with the vendor's ECDSA P-256 key. The
signed payload covers:

```json
{
  "cap": "urn:stoa:cap:...",
  "ts": 1747526400,
  "input_hash": "sha256:0x...",
  "output_hash": "sha256:0x...",
  "merkle_root": "sha256:0x..."
}
```

This lets you prove later that this exact input produced this exact output at
this exact time, signed by this vendor's identity.

### 3. Merkle anchoring

Every vendor periodically submits receipts to the Stoa Edge, which accumulates
them into a daily Merkle tree. The tree root is anchored via Sigstore (cosign).
The `merkle_proof` array lets you verify that your receipt is included in the
daily root without needing the full tree.

### 4. Verification

`verify()` does two things:

1. Resolves the vendor's `did:web` DID to fetch their public key
   (`GET https://tryvext.com/.well-known/did.json`) and checks the JWS signature.
2. Reconstructs the leaf hash from the receipt fields and walks the `merkle_proof`
   to confirm the leaf is included in the declared `merkle_root`.

---

## Env vars

| Variable | Default | Description |
|---|---|---|
| `STOA_ENDPOINT` | `https://tryvext.com/v1/cap` | Stoa endpoint to call |
| `STOA_AUTH_TOKEN` | (none) | Bearer token from your Stoa account |
| `STOA_JWKS_URL` | `https://tryvext.com/.well-known/stoa-edge/keys.json` | JWKS endpoint for verification |
