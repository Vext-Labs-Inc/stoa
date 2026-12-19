# @stoa/server-git

Stoa/1 reference server — local git operations. L4-conformant. No remote writes.

## What it does

Exposes 6 Stoa capabilities for git inspection against a configurable sandbox root.
All operations are sandboxed to `STOA_GIT_ROOT`. Remote-write operations (push, fetch
from remote) are categorically rejected. `git.clone` reads from a public URL into the
sandbox; all other caps are local-only.

## Capabilities

| URN | Summary | Side effects |
|---|---|---|
| `urn:stoa:cap:git.clone@1.0.0` | Clone a public repo URL into sandbox | external.git.clone |
| `urn:stoa:cap:git.log@1.0.0` | Git log (branch/path/since filter) | read |
| `urn:stoa:cap:git.diff@1.0.0` | Diff between two refs | read |
| `urn:stoa:cap:git.status@1.0.0` | Working-tree status | read |
| `urn:stoa:cap:git.show@1.0.0` | Show file contents at a ref | read |
| `urn:stoa:cap:git.list_branches@1.0.0` | List local branches | read |

Privacy class: `INTERNAL` for all caps. Conformance level: L4 (full).

## Shell-escaping design

All user-supplied strings (branch names, refs, since dates) are validated through
`assertSafeArg()` which rejects characters outside `[a-zA-Z0-9._/\-:@+~^]`. Clone
URLs are validated against `SAFE_URL_RE` (https?:// and git:// only, plus an allowlist
character class). The underlying `GitBackend` for Node.js uses `execFile` with an args
array — never a shell string — so shell injection is doubly blocked.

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
| `STOA_GIT_ROOT` | `/tmp/stoa-git-sandbox` | Sandbox root for all repo paths |
| `RECEIPT_PRIVATE_KEY_JWK` | ephemeral (dev only) | ES256 signing key for receipts |
| `RECEIPT_PUBLIC_KEY_JWK` | ephemeral (dev only) | Public key for JWKS endpoint |
| `VENDOR_DID` | `did:web:stoa-git.vext.ai` | Vendor DID in receipts |

## Cloudflare Worker note

Cloudflare Workers cannot run `child_process.execFile`. For Worker deployments, the
`GitBackend` must be wired to a Worker binding or a Node.js sidecar. This server ships
an in-memory mock backend for tests. For Node.js: implement `GitBackend` using
`execFile('git', [...args])` and inject it into the cap handlers.

## Running tests

```bash
npm test
```
