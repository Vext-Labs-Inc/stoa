# Deploy to Fly.io

Fly.io Machines run persistent Node.js processes, making them suitable for Stoa servers that need longer saga timeouts or stateful in-process saga coordinators. This guide deploys a Stoa server to Fly.io.

---

## Setup

### 1. Install flyctl

```bash
curl -L https://fly.io/install.sh | sh
fly auth login
```

### 2. Scaffold or copy the server

```bash
npx create-stoa-server
# Choose: Deploy target → Fly.io
```

Or use an existing server from [tutorials/01-build-a-server.md](../tutorials/01-build-a-server.md).

### 3. `Dockerfile`

```dockerfile
FROM node:20-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --production
COPY dist/ ./dist/
EXPOSE 3000
ENV NODE_ENV=production
CMD ["node", "dist/index.js"]
```

Build the TypeScript first:

```bash
npx tsc
```

### 4. `fly.toml`

```toml
app = "my-stoa-server"
primary_region = "iad"

[build]
  dockerfile = "Dockerfile"

[env]
  VENDOR_DID = "did:web:my-stoa-server.fly.dev"
  PORT = "3000"

[[services]]
  protocol = "tcp"
  internal_port = 3000

  [[services.ports]]
    port = 443
    handlers = ["tls", "http"]

  [[services.ports]]
    port = 80
    handlers = ["http"]

  [services.concurrency]
    type = "connections"
    hard_limit = 100
    soft_limit = 80
```

### 5. Set secrets

```bash
fly secrets set STOA_SIGNING_KEY="$(cat signing-key.pem)"
fly secrets set REDIS_URL="rediss://..."   # if using external Redis for idempotency
```

### 6. Deploy

```bash
fly launch       # first deploy — provisions app and certificates
fly deploy       # subsequent deploys
```

### 7. Verify

```bash
curl https://my-stoa-server.fly.dev/.well-known/stoa.json
npx @stoa/conformance test https://my-stoa-server.fly.dev --level L1
```

---

## Saga state with Fly Volumes

For L4 with in-process saga coordination, mount a Fly Volume for SQLite-based saga state:

```toml
[mounts]
  source = "saga_state"
  destination = "/data"
```

```bash
fly volumes create saga_state --region iad --size 1
```

Use `@stoa/sdk/edge/sqlite` for the saga store:

```typescript
import { SqliteSagaStore } from '@stoa/sdk/edge/sqlite';
const sagaStore = new SqliteSagaStore('/data/sagas.db');
```

This approach keeps saga state close to the compute with no external dependencies.

---

## See also

- [deploy/01-cloudflare-workers.md](01-cloudflare-workers.md) — canonical target
- [deploy/04-self-hosted.md](04-self-hosted.md) — full self-hosted / Docker
