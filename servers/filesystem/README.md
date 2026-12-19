# @stoa/server-filesystem

Stoa/1 reference server — sandboxed filesystem operations. L4-conformant out of the box.

## What it does

Exposes 6 Stoa capabilities for file I/O against a configurable sandbox root. All paths are
resolved against `STOA_FS_ROOT` (default `/tmp/stoa-fs-sandbox`). Absolute paths and `..`
traversal are rejected with the `forbidden` error code.

## Capabilities

| URN | Summary | Side effects |
|---|---|---|
| `urn:stoa:cap:filesystem.read@1.0.0` | Read file contents (binary as base64) | read |
| `urn:stoa:cap:filesystem.write@1.0.0` | Write file contents | external.fs.write — compensation: filesystem.delete |
| `urn:stoa:cap:filesystem.delete@1.0.0` | Delete a file (destructive, one-way, requires human confirmation) | external.fs.delete |
| `urn:stoa:cap:filesystem.list@1.0.0` | List directory entries | read |
| `urn:stoa:cap:filesystem.stat@1.0.0` | Get file metadata | read |
| `urn:stoa:cap:filesystem.search@1.0.0` | Grep-like search across files (maxResults=100) | read |

Privacy class: `INTERNAL` for all caps. Conformance level: L4 (full).

## Deploy

```bash
# Local dev
wrangler dev

# Production
wrangler secret put RECEIPT_PRIVATE_KEY_JWK
wrangler secret put RECEIPT_PUBLIC_KEY_JWK
wrangler deploy
```

## Environment variables

| Variable | Default | Purpose |
|---|---|---|
| `STOA_FS_ROOT` | `/tmp/stoa-fs-sandbox` | Sandbox root; all paths resolved here |
| `RECEIPT_PRIVATE_KEY_JWK` | ephemeral (dev only) | ES256 signing key for receipts |
| `RECEIPT_PUBLIC_KEY_JWK` | ephemeral (dev only) | Public key served at `/.well-known/stoa-edge/keys.json` |
| `VENDOR_DID` | `did:web:stoa-filesystem.vext.ai` | Vendor DID in receipts |

## Endpoints

| Method | Path | Description |
|---|---|---|
| `GET` | `/.well-known/stoa.json` | Discovery + manifest |
| `GET` | `/.well-known/stoa-edge/keys.json` | JWKS for receipt verification |
| `POST` | `/v1/cap` | Stoa/1 capability dispatcher |

## Example request

```json
{
  "stoa": "1",
  "cap": "urn:stoa:cap:filesystem.write@1.0.0",
  "idem": "plan-abc:step-1",
  "agent": { "jwt": "...", "issuer": "did:web:hive.vext.ai" },
  "trace": { "plan": "plan-abc", "step": 1 },
  "input": {
    "path": "notes/hello.txt",
    "content": "Hello, Stoa!",
    "encoding": "utf8"
  }
}
```

## Cloudflare Worker note

Cloudflare Workers have no native filesystem. This server ships an in-memory `FsBackend`
suitable for testing. For production Worker deployments, wire `defaultFsBackend` to a KV
namespace or R2 bucket binding. For Node.js deployment, substitute a `node:fs/promises`
implementation of the `FsBackend` interface.

## Running tests

```bash
npm test
```
