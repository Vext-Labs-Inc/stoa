# Deploy to Cloudflare Workers

Cloudflare Workers is the canonical Stoa deployment target. The reference runtime ([edge/](../../edge/)) is built on Workers + Durable Objects. This guide deploys a Stoa server to Workers in under 15 minutes.

---

## Why Cloudflare Workers

- **Global edge**: 300+ PoPs, <50ms to 95% of the world's internet users.
- **Durable Objects**: first-class stateful singletons — exactly what `SagaDO` and `BudgetDO` need.
- **Zero cold-start** for Workers (unlike Lambda).
- **KV + R2**: idempotency store (KV) and receipt archive (R2) are native services.
- **Free tier**: generous for development and low-volume production.

The [edge/](../../edge/) directory is the complete reference implementation targeting this environment.

---

## Prerequisites

```bash
npm install -g wrangler
wrangler login
```

---

## Scaffold with `create-stoa-server`

The fastest path:

```bash
npx create-stoa-server
# Choose: Deploy target → Cloudflare Workers
# This generates wrangler.toml and a complete src/ with SagaDO, BudgetDO, and receipt KV
cd my-stoa-server
```

---

## Manual setup

### 1. Create the project

```bash
mkdir my-stoa-worker && cd my-stoa-worker
npm init -y
npm install @stoa/sdk jose zod
npm install -D wrangler typescript
```

### 2. Configure `wrangler.toml`

```toml
name = "my-stoa-server"
main = "src/index.ts"
compatibility_date = "2026-05-01"
compatibility_flags = ["nodejs_compat"]

[vars]
VENDOR_DID = "did:web:my-stoa-server.workers.dev"

[[kv_namespaces]]
binding = "IDEM_STORE"
id = "your-kv-namespace-id"

[[r2_buckets]]
binding = "RECEIPT_ARCHIVE"
bucket_name = "stoa-receipts"

[durable_objects]
bindings = [
  { name = "SAGA_DO", class_name = "SagaDO" },
  { name = "BUDGET_DO", class_name = "BudgetDO" },
]

[[migrations]]
tag = "v1"
new_classes = ["SagaDO", "BudgetDO"]
```

### 3. Create KV namespace and R2 bucket

```bash
wrangler kv:namespace create IDEM_STORE
# Copy the id into wrangler.toml

wrangler r2 bucket create stoa-receipts
```

### 4. Store the signing key

```bash
# Generate a key (or use your existing one)
node -e "
const { generateKeyPairSync } = require('node:crypto');
const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
console.log(privateKey.export({ type: 'pkcs8', format: 'pem' }));
" > signing-key.pem

wrangler secret put STOA_SIGNING_KEY < signing-key.pem
```

### 5. Write the Worker

```typescript
// src/index.ts
import { StoaWorkerRuntime } from '@stoa/sdk/edge';
import { CAPS } from './caps';
import { SagaDO, BudgetDO } from '@stoa/sdk/edge/durable-objects';

export { SagaDO, BudgetDO };

interface Env {
  IDEM_STORE: KVNamespace;
  RECEIPT_ARCHIVE: R2Bucket;
  SAGA_DO: DurableObjectNamespace;
  BUDGET_DO: DurableObjectNamespace;
  STOA_SIGNING_KEY: string;
  VENDOR_DID: string;
}

const runtime = new StoaWorkerRuntime({ caps: CAPS });

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    return runtime.handle(request, env, ctx);
  },
};
```

### 6. Deploy

```bash
wrangler deploy
```

Your Stoa server is live at `https://my-stoa-server.<your-account>.workers.dev`.

### 7. Verify deployment

```bash
curl https://my-stoa-server.<your-account>.workers.dev/.well-known/stoa.json
```

```bash
npx @stoa/conformance test https://my-stoa-server.<your-account>.workers.dev --level L1
```

---

## Custom domain

```bash
wrangler publish --route "stoa.yourdomain.com/*"
# or add to wrangler.toml:
# routes = [{ pattern = "stoa.yourdomain.com/*", zone_name = "yourdomain.com" }]
```

Update `VENDOR_DID` to match:

```bash
wrangler secret put VENDOR_DID
# Enter: did:web:stoa.yourdomain.com
```

Update your DID document at `https://stoa.yourdomain.com/.well-known/did.json` with the server's public key.

---

## Scaling to L4

The scaffold includes `SagaDO` and `BudgetDO` stubs. To reach L4:

1. Add compensation declarations to your cap manifests.
2. Enable `SAGA_DO` routing in `runtime.handle()` (already wired in the scaffold).
3. Add privacy-zone routing to `wrangler.toml` (country-code routing via `cf.country`).
4. Register your receipt stream with the foundation's ingestion endpoint.

---

## Cost estimate

Cloudflare Workers pricing (as of 2026):
- Free tier: 100K requests/day, 10ms CPU time/request.
- Paid: $5/month for 10M requests, $0.50/million thereafter.
- Durable Objects: $0.15/million operations + $0.20/GB-month storage.
- KV: free tier 100K reads/day; paid $0.50/million reads.
- R2: $0.015/GB-month storage; no egress fee.

A small production Stoa server (1M requests/month) costs approximately $5–10/month.

---

## See also

- [edge/](../../edge/) — reference runtime implementation
- [deploy/02-vercel.md](02-vercel.md) — Vercel alternative
- [deploy/03-fly-io.md](03-fly-io.md) — Fly.io alternative
- [deploy/04-self-hosted.md](04-self-hosted.md) — self-hosted / Docker
