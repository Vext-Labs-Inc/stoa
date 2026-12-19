# Self-Hosted / Docker

Run a Stoa server on any machine that can run Docker or Node.js. Suitable for private deployments, compliance environments, or on-premises installations.

---

## Docker

### `Dockerfile` (from `create-stoa-server` output)

```dockerfile
FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY dist/ ./dist/
EXPOSE 3000
ENV NODE_ENV=production
HEALTHCHECK --interval=30s --timeout=3s \
  CMD wget -qO- http://localhost:3000/.well-known/stoa.json || exit 1
CMD ["node", "dist/index.js"]
```

### `docker-compose.yml`

```yaml
version: '3.9'

services:
  stoa-server:
    build: .
    ports:
      - "3000:3000"
    environment:
      VENDOR_DID: "did:web:stoa.internal"
      PORT: "3000"
    secrets:
      - stoa_signing_key
    depends_on:
      - redis

  redis:
    image: redis:7-alpine
    volumes:
      - redis-data:/data
    command: redis-server --save 60 1 --loglevel warning

volumes:
  redis-data:

secrets:
  stoa_signing_key:
    file: ./signing-key.pem
```

```bash
docker-compose up -d
curl http://localhost:3000/.well-known/stoa.json
npx @stoa/conformance test http://localhost:3000 --level L1
```

---

## Reverse proxy (nginx)

```nginx
server {
    listen 443 ssl http2;
    server_name stoa.yourdomain.com;

    ssl_certificate /etc/letsencrypt/live/stoa.yourdomain.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/stoa.yourdomain.com/privkey.pem;

    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
    }
}
```

---

## DID document

Publish your DID document at `https://stoa.yourdomain.com/.well-known/did.json`. Extract the public key from your signing key:

```bash
node -e "
const { createPublicKey } = require('node:crypto');
const fs = require('node:fs');
const priv = fs.readFileSync('signing-key.pem', 'utf8');
const pub = createPublicKey(priv);
const jwk = pub.export({ format: 'jwk' });
console.log(JSON.stringify({
  '@context': ['https://www.w3.org/ns/did/v1'],
  'id': 'did:web:stoa.yourdomain.com',
  'verificationMethod': [{
    'id': 'did:web:stoa.yourdomain.com#key-1',
    'type': 'JsonWebKey2020',
    'controller': 'did:web:stoa.yourdomain.com',
    'publicKeyJwk': jwk,
  }],
}, null, 2));
"
```

Serve this JSON at `GET /.well-known/did.json`. This enables receipt verification by any third party.

---

## Receipt archive

For L4, receipts must be published to a receipt stream and ingested by the foundation's Merkle process. Options for self-hosted:

- **Cloudflare R2** (recommended): zero egress, S3-compatible API. Configure with `aws s3` CLI and `--endpoint-url $R2_ENDPOINT`.
- **MinIO**: S3-compatible, runs in Docker alongside the server.
- **PostgreSQL**: store receipts in a `receipts` table; expose the stream via `GET /v1/receipts/stream`.

---

## See also

- [deploy/01-cloudflare-workers.md](01-cloudflare-workers.md) — canonical target with lower operational burden
- [conformance/suite.md](../conformance/suite.md) — run the full conformance suite
