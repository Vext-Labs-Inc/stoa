# 04 — Build a Cap Server

The smallest possible Stoa-conformant capability server — ~130 lines of
TypeScript. No Express, no frameworks. Uses only Node.js built-in `http` and
`crypto`, plus `jose` for JWS signing.

**What this demos:**

- `/.well-known/stoa.json` — the discovery document every Stoa client fetches first
- `/.well-known/stoa-edge/keys.json` — JWKS endpoint for receipt verification
- `/.well-known/did.json` — DID document mapping `did:web` to the public key
- `/v1/manifest` — structured capability manifest with typed I/O
- `/v1/cap` — the Stoa/1 dispatcher: validates envelope, routes to handler, signs receipt
- ES256 receipt signing with `jose`
- Error envelopes with typed `code` + `remediation` hints

---

## How to run

```bash
cd examples/04-build-a-cap-server
npm install
npm start
```

---

## Test with curl

```bash
# Discovery document — what caps does this server offer?
curl -s http://localhost:8787/.well-known/stoa.json | jq .

# JWKS — what public key signs the receipts?
curl -s http://localhost:8787/.well-known/stoa-edge/keys.json | jq .

# Capability manifest — typed I/O schemas
curl -s http://localhost:8787/v1/manifest | jq .

# Echo cap — call it!
curl -s -X POST http://localhost:8787/v1/cap \
     -H "Content-Type: application/json" \
     -d '{"stoa":"1","cap":"urn:stoa:cap:demo.echo@1.0.0","input":{"hello":"world"}}' | jq .

# With budget enforcement
curl -s -X POST http://localhost:8787/v1/cap \
     -H "Content-Type: application/json" \
     -d '{
       "stoa":"1",
       "cap":"urn:stoa:cap:demo.echo@1.0.0",
       "input":{"query":"fix the auth bug","priority":"high"},
       "budget":{"ceiling_cents":5},
       "idem":"my-agent:plan-001:step-1",
       "trace":{"plan":"plan-001","step":1}
     }' | jq .

# Error case — unknown cap
curl -s -X POST http://localhost:8787/v1/cap \
     -H "Content-Type: application/json" \
     -d '{"stoa":"1","cap":"urn:stoa:cap:does.not.exist@9.9.9","input":{}}' | jq .
```

---

## Expected output (echo cap)

```json
{
  "stoa": "1",
  "status": "ok",
  "output": {
    "echo": { "hello": "world" },
    "server_version": "0.1.0",
    "served_at": "2026-05-13T12:00:00.000Z"
  },
  "receipt": {
    "alg": "ES256",
    "sig": "eyJhbGciOiJFUzI1NiIsImtpZCI6ImRlbW8tZWNoby12MSJ9...",
    "vendor_did": "did:web:localhost",
    "ts": 1747742400,
    "cap": "urn:stoa:cap:demo.echo@1.0.0",
    "input_hash": "sha256:0xd2a4b6...",
    "output_hash": "sha256:0xe3b5c7...",
    "merkle_root": "sha256:0xabcdef...",
    "merkle_proof": [],
    "cost_actual_cents": 0,
    "trace_id": "..."
  },
  "cost": {
    "actual_cents": 0,
    "breakdown": [{ "kind": "demo.echo.free", "amount_cents": 0 }]
  }
}
```

---

## Walkthrough — every line explained

### 1. Key generation

```typescript
const keyPair = await crypto.subtle.generateKey(
  { name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
```

P-256 (secp256r1) is the required algorithm for Stoa ES256 receipts. The
private key signs receipts; the public key is published at the JWKS endpoint.
In production load the private key from your secret manager — never generate
it at boot, or your JWKS cache on clients will be stale after every restart.

### 2. Discovery document

```typescript
GET /.well-known/stoa.json
```

This is the first thing any Stoa client fetches. It tells the client:
- Which spec version this server targets (`stoa-0.1`)
- Where to find the full manifest (`manifest_url`)
- How to authenticate (`auth.kinds`)
- What conformance level the server claims

The spec requires this document to be publicly accessible without
authentication at this exact path.

### 3. JWKS endpoint

```typescript
GET /.well-known/stoa-edge/keys.json
```

Clients verify receipts by:
1. Fetching the vendor's `did:web` DID document to get the signing key
2. Or fetching this JWKS URL directly (faster, no DID resolution needed)

This endpoint returns only the public key. The `kid` field links the receipt's
`alg` field to the correct key if you rotate keys.

### 4. DID document

```typescript
GET /.well-known/did.json
```

`did:web:localhost` resolves to `https://localhost/.well-known/did.json`. The
DID document maps the DID to a verification method (the public key). Stoa
clients use the `verifyReceiptSignature()` SDK function which resolves the DID
automatically.

For production: set `VENDOR_DID=did:web:your-domain.example.com` and ensure
`GET https://your-domain.example.com/.well-known/did.json` returns this doc.

### 5. Capability dispatcher

```typescript
POST /v1/cap
```

The dispatcher:
1. Parses the JSON body
2. Validates `stoa: "1"` (envelope version)
3. Checks `budget.ceiling_cents` if provided
4. Routes on `cap` URN to the handler function
5. Signs and returns the receipt

### 6. Receipt signing

The `signReceipt()` function:
1. Hashes `input` and `output` with SHA-256 (canonical JSON, sorted keys)
2. Constructs the signed payload: `{ cap, ts, input_hash, output_hash, merkle_root, vendor_did }`
3. Signs it as a compact JWS using `jose`'s `SignJWT`

In production use detached-payload JWS (STOA.md §11): the signature covers the
canonical JSON but the payload is omitted from the compact form. Clients verify
by recomputing the canonical JSON from the receipt fields and reattaching.

### 7. Error envelopes

Every error returns a `stoa: "1"` envelope:

```json
{
  "stoa": "1",
  "status": "error",
  "error": {
    "code": "capability_not_found",
    "message": "...",
    "remediation": { "hint": "compose-different-capabilities" }
  }
}
```

Typed `code` + `remediation.hint` lets agents react programmatically without
parsing error text.

---

## Going further

To implement a second capability:

```typescript
// 1. Add it to the capability manifest
{ id: "demo.reverse", urn: "urn:stoa:cap:demo.reverse@1.0.0", ... }

// 2. Add a handler
function handleReverse(req: StoaRequest) {
  const text = String(req.input["text"] ?? "");
  return { reversed: text.split("").reverse().join("") };
}

// 3. Route to it in the dispatcher
if (envelope.cap === "urn:stoa:cap:demo.reverse@1.0.0") {
  const output = handleReverse(envelope);
  // ... sign receipt and respond
}
```

To add OAuth2 authentication, add `auth.kinds: ["oauth2"]` to the discovery
doc and validate `Authorization: Bearer <token>` in `handleCapRequest()`.

---

## Env vars

| Variable | Default | Description |
|---|---|---|
| `PORT` | `8787` | HTTP port |
| `HOST` | `0.0.0.0` | Bind address |
| `BASE_URL` | `http://localhost:8787` | Public base URL (used in discovery doc) |
| `VENDOR_DID` | `did:web:localhost` | Your vendor DID |
