# Deploy to Vercel

Vercel Edge Functions support a Stoa server with a few differences from the Cloudflare Workers path: no Durable Objects (use Upstash Redis for idempotency and saga state), and no native R2 (use Cloudflare R2 or S3-compatible storage for receipts).

---

## Trade-offs vs. Cloudflare Workers

| Feature | Cloudflare Workers | Vercel Edge |
|---|---|---|
| Durable Objects (SagaDO) | Native | Use Upstash Redis or Neon |
| KV idempotency store | Native | Upstash Redis |
| Receipt archive | R2 (no egress) | R2 via HTTP or Vercel Blob |
| Cold start | None | Rare, <1ms |
| Compute per request | 10ms (free) / unlimited (paid) | Limited (Hobby), 25ms (Pro) |
| Global PoPs | 300+ | ~30 |

Vercel is the right choice if your team is already on Vercel and you prefer a single deployment platform. For Stoa's performance requirements (saga latency, DurableObject semantics), Cloudflare Workers is the better fit.

---

## Setup

### 1. Scaffold

```bash
npx create-stoa-server
# Choose: Deploy target → Vercel
```

Or manually:

```bash
mkdir my-stoa-vercel && cd my-stoa-vercel
npm init -y
npm install @stoa/sdk jose zod @upstash/redis
npm install -D vercel typescript
```

### 2. `vercel.json`

```json
{
  "functions": {
    "api/cap.ts": { "runtime": "edge" },
    "api/well-known/stoa.json.ts": { "runtime": "edge" }
  }
}
```

### 3. Capability endpoint — `api/cap.ts`

```typescript
import { StoaEdgeRuntime } from '@stoa/sdk/edge/vercel';
import { Redis } from '@upstash/redis/edge';
import { CAPS } from '../../src/caps';

export const config = { runtime: 'edge' };

const redis = new Redis({
  url: process.env.UPSTASH_REDIS_URL!,
  token: process.env.UPSTASH_REDIS_TOKEN!,
});

const runtime = new StoaEdgeRuntime({
  caps: CAPS,
  idemStore: redis,    // uses Redis for deduplication
  vendorDid: process.env.VENDOR_DID!,
  signingKey: process.env.STOA_SIGNING_KEY!,
});

export default async function handler(req: Request): Promise<Response> {
  return runtime.handle(req);
}
```

### 4. Discovery endpoint — `api/well-known/stoa.json.ts`

```typescript
export const config = { runtime: 'edge' };

export default function handler(): Response {
  return Response.json({
    stoa_version: '1',
    vendor_did: process.env.VENDOR_DID,
    conformance_level: 'L1',
    caps: Object.keys(CAPS),
  });
}
```

### 5. Environment variables

```bash
vercel env add STOA_SIGNING_KEY      # paste your ES256 private key (PEM)
vercel env add VENDOR_DID            # e.g. did:web:my-server.vercel.app
vercel env add UPSTASH_REDIS_URL
vercel env add UPSTASH_REDIS_TOKEN
```

### 6. Deploy

```bash
vercel --prod
```

### 7. Verify

```bash
npx @stoa/conformance test https://your-project.vercel.app --level L1
```

---

## Saga support on Vercel

Vercel Edge Functions are stateless — they cannot host `SagaDO`. For multi-step saga support (L4), use an external state store:

- **Upstash Redis** for saga state (works well, no cold start).
- **Neon Postgres** for receipt archiving and clearing.

The `StoaEdgeRuntime` for Vercel accepts a `sagaStore` option:

```typescript
import { UpstashSagaStore } from '@stoa/sdk/edge/vercel';

const runtime = new StoaEdgeRuntime({
  caps: CAPS,
  idemStore: redis,
  sagaStore: new UpstashSagaStore(redis),
  // ...
});
```

---

## See also

- [deploy/01-cloudflare-workers.md](01-cloudflare-workers.md) — canonical deploy target
- [deploy/03-fly-io.md](03-fly-io.md) — Fly.io for longer-running sagas
- [deploy/04-self-hosted.md](04-self-hosted.md) — Docker / bare metal
