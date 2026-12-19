# Build Your First Stoa Server

This guide takes you from an empty directory to a running Stoa-conformant server in five minutes. The server handles capability calls, validates inputs against a JSON Schema, and issues signed receipts. It passes the L0 conformance suite.

For the deep 80-line annotated build, see [tutorials/01-build-a-server.md](../tutorials/01-build-a-server.md).

---

## What you're building

A Stoa server exposes one HTTP endpoint (`POST /v1/cap`) and one metadata endpoint (`GET /.well-known/stoa.json`). Every POST receives a Stoa/1 envelope and returns a typed output plus a signed receipt.

```
POST /v1/cap
  Body: { cap, inputs, idem_key, agent_jwt, budget_usd, trace_id }
  Response: { output, receipt }

GET /.well-known/stoa.json
  Response: { vendor_did, caps: [...], conformance_level, ... }
```

That is all. The server does not need a database to pass L0. It needs: valid JSON responses, at least one declared cap, and the receipt signed with an ES256 key.

---

## Scaffold with `create-stoa-server`

The fastest way to get a running server is the scaffold CLI:

```bash
npx create-stoa-server
```

It asks five questions (name, DID, conformance target, initial caps, deploy target) and emits a complete project. See [../create/server/](../create/server/) for the source.

---

## Manual setup (five minutes)

If you prefer to start from scratch:

### 1. Initialize the project

```bash
mkdir my-stoa-server && cd my-stoa-server
npm init -y
npm install @stoa/sdk zod jose
npm install -D typescript vitest @types/node
```

### 2. Generate a signing key

```bash
node -e "
const { generateKeyPair } = require('node:crypto');
generateKeyPair('ec', { namedCurve: 'P-256' }, (err, pub, priv) => {
  console.log('PUBLIC:', pub.export({ type: 'spki', format: 'pem' }));
  console.log('PRIVATE:', priv.export({ type: 'pkcs8', format: 'pem' }));
});
"
```

Store the private key as `STOA_SIGNING_KEY` in your environment. Publish the public key in your DID document at `https://<your-domain>/.well-known/did.json`.

### 3. Write the server

Create `src/index.ts`:

```typescript
import { createServer } from 'node:http';
import { SignJWT, importPKCS8 } from 'jose';
import { z } from 'zod';

// --- capability registry ---

const CAPS = {
  'urn:stoa:cap:acme.greet.hello@1.0.0': {
    inputsSchema: z.object({ name: z.string().min(1) }),
    sideEffect: 'read' as const,
    handler: async (inputs: { name: string }) => ({
      greeting: `Hello, ${inputs.name}. This is a Stoa-conformant response.`,
    }),
  },
};

// --- receipt issuance ---

const signingKey = await importPKCS8(process.env.STOA_SIGNING_KEY!, 'ES256');
const VENDOR_DID = process.env.VENDOR_DID ?? 'did:web:localhost';

async function issueReceipt(receiptId: string, cap: string, outcome: string) {
  const jws = await new SignJWT({
    receipt_id: receiptId,
    cap,
    outcome,
    issued_at: new Date().toISOString(),
    vendor: VENDOR_DID,
  })
    .setProtectedHeader({ alg: 'ES256' })
    .setIssuedAt()
    .sign(signingKey);

  return { receipt_id: receiptId, cap, outcome, vendor: VENDOR_DID, jws };
}

// --- request handler ---

async function handleCapCall(body: unknown) {
  const envelope = z.object({
    stoa_version: z.literal('1').optional(),
    cap: z.string(),
    inputs: z.record(z.unknown()),
    idem_key: z.string().optional(),
  }).parse(body);

  const capDef = CAPS[envelope.cap as keyof typeof CAPS];
  if (!capDef) {
    return {
      status: 404,
      body: {
        error: {
          code: 'STOA_CAP_NOT_FOUND',
          message: `No capability registered: ${envelope.cap}`,
        },
      },
    };
  }

  const parsed = capDef.inputsSchema.safeParse(envelope.inputs);
  if (!parsed.success) {
    return {
      status: 400,
      body: {
        error: {
          code: 'STOA_SCHEMA_INVALID',
          message: 'Input validation failed',
          details: parsed.error.issues,
        },
      },
    };
  }

  const output = await capDef.handler(parsed.data as any);
  const receiptId = `rcpt_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const receipt = await issueReceipt(receiptId, envelope.cap, 'ok');

  return { status: 200, body: { output, receipt } };
}

// --- HTTP server ---

const server = createServer(async (req, res) => {
  // Capability endpoint
  if (req.method === 'POST' && req.url === '/v1/cap') {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks).toString());

    const result = await handleCapCall(body);
    res.writeHead(result.status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(result.body));
    return;
  }

  // Discovery endpoint
  if (req.method === 'GET' && req.url === '/.well-known/stoa.json') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      stoa_version: '1',
      vendor_did: VENDOR_DID,
      conformance_level: 'L0',
      caps: Object.keys(CAPS),
    }));
    return;
  }

  res.writeHead(404);
  res.end('Not found');
});

server.listen(3000, () => console.log('Stoa server running at http://localhost:3000'));
```

### 4. Run it

```bash
STOA_SIGNING_KEY="$(cat my-signing-key.pem)" VENDOR_DID="did:web:localhost" npx ts-node src/index.ts
```

### 5. Test it

```bash
curl -X POST http://localhost:3000/v1/cap \
  -H 'Content-Type: application/json' \
  -d '{"stoa_version":"1","cap":"urn:stoa:cap:acme.greet.hello@1.0.0","inputs":{"name":"World"}}'
```

Expected response:

```json
{
  "output": {
    "greeting": "Hello, World. This is a Stoa-conformant response."
  },
  "receipt": {
    "receipt_id": "rcpt_1234567890_abc123",
    "cap": "urn:stoa:cap:acme.greet.hello@1.0.0",
    "outcome": "ok",
    "vendor": "did:web:localhost",
    "jws": "eyJhbGciOiJFUzI1NiJ9..."
  }
}
```

### 6. Run the L0 conformance suite

```bash
npx @stoa/conformance test http://localhost:3000 --level L0
```

You should see:

```
Stoa Conformance Suite v1.0
Endpoint: http://localhost:3000
Target level: L0

  L0.1  POST /v1/cap returns 200 for valid envelope       PASS
  L0.2  POST /v1/cap returns 400 for invalid schema       PASS
  L0.3  POST /v1/cap returns 404 for unknown cap          PASS
  L0.4  Response includes receipt with jws field          PASS
  L0.5  GET /.well-known/stoa.json returns vendor_did     PASS

Achieved level: L0
```

---

## Going further

The server above passes L0. Each additional level adds meaningful guarantees that agent clients can rely on:

| Level | What to add |
|---|---|
| L1 | `idem_key` deduplication store (in-memory Map works for L1) |
| L2 | Declared idempotency class in cap manifest; schema-validated outputs |
| L3 | `agent_jwt` verification; scope enforcement per cap |
| L4 | Saga compensation declarations; budget DO; privacy-zone routing |

See [conformance/levels.md](../conformance/levels.md) for full requirements, and [tutorials/01-build-a-server.md](../tutorials/01-build-a-server.md) for the annotated 80-line version with explanations.

---

## Deploy to production

- [Cloudflare Workers](../deploy/01-cloudflare-workers.md) — the canonical reference deploy
- [Vercel](../deploy/02-vercel.md)
- [Fly.io](../deploy/03-fly-io.md)
- [Self-hosted / Docker](../deploy/04-self-hosted.md)
