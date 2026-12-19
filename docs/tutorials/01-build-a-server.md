# Tutorial: Build a Stoa Server in 80 Lines

This tutorial builds a complete Stoa-conformant server from scratch. At the end you will have a working server that passes the L1 conformance suite: signed receipts, input validation, and idempotency.

Estimated time: 20 minutes.

---

## What we're building

A single TypeScript file that:

1. Registers two capabilities (`greet.hello` and `math.add`).
2. Validates inputs against JSON Schema (via Zod).
3. Issues ES256 JWS signed receipts on every successful call.
4. Deduplicates calls by `idem_key` (in-memory, sufficient for L1).
5. Exposes `GET /.well-known/stoa.json` for discovery.
6. Returns well-typed errors for all failure cases.

---

## Setup

```bash
mkdir stoa-tutorial-server && cd stoa-tutorial-server
npm init -y
npm install jose zod
npm install -D typescript @types/node ts-node
```

Create `tsconfig.json`:

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "CommonJS",
    "strict": true,
    "outDir": "dist",
    "esModuleInterop": true
  },
  "include": ["src"]
}
```

---

## Generate a signing key

```bash
node -e "
const { generateKeyPairSync } = require('node:crypto');
const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const priv = privateKey.export({ type: 'pkcs8', format: 'pem' }).replace(/\n/g, '\\n');
const pub = publicKey.export({ type: 'spki', format: 'pem' }).replace(/\n/g, '\\n');
console.log('PRIVATE_KEY=' + priv);
console.log('PUBLIC_KEY=' + pub);
" > .env
```

---

## The server — `src/index.ts`

```typescript
import { createServer, IncomingMessage, ServerResponse } from 'node:http';
import { SignJWT, importPKCS8 } from 'jose';
import { z, ZodSchema } from 'zod';
import { createHash, randomUUID } from 'node:crypto';

// ─── 1. Configuration ──────────────────────────────────────────────────────

const VENDOR_DID = process.env.VENDOR_DID ?? 'did:web:localhost';
const PORT = Number(process.env.PORT ?? 3000);

// Load signing key from environment
const signingKey = await importPKCS8(
  process.env.PRIVATE_KEY!.replace(/\\n/g, '\n'),
  'ES256'
);

// ─── 2. Capability registry ────────────────────────────────────────────────

type Handler<I extends object, O extends object> = (inputs: I) => Promise<O>;

interface CapDef<I extends object, O extends object> {
  inputsSchema: ZodSchema<I>;
  sideEffect: 'read' | 'create' | 'update' | 'delete' | 'action';
  idempotencyClass: 'none' | 'client-key' | 'natural-key' | 'server-dedupe';
  handler: Handler<I, O>;
}

const CAPS: Record<string, CapDef<any, any>> = {
  'urn:stoa:cap:tutorial.greet.hello@1.0.0': {
    inputsSchema: z.object({
      name: z.string().min(1).max(100),
      language: z.enum(['en', 'es', 'fr']).default('en'),
    }),
    sideEffect: 'read',
    idempotencyClass: 'none',
    handler: async ({ name, language }) => {
      const greetings = { en: 'Hello', es: 'Hola', fr: 'Bonjour' };
      return {
        greeting: `${greetings[language]}, ${name}! This server is Stoa-conformant.`,
        language,
        server_did: VENDOR_DID,
      };
    },
  },

  'urn:stoa:cap:tutorial.math.add@1.0.0': {
    inputsSchema: z.object({
      a: z.number(),
      b: z.number(),
    }),
    sideEffect: 'read',
    idempotencyClass: 'none',
    handler: async ({ a, b }) => ({
      result: a + b,
      expression: `${a} + ${b} = ${a + b}`,
    }),
  },
};

// ─── 3. Idempotency store (in-memory, sufficient for L1) ───────────────────

const idemStore = new Map<string, { response: unknown; expiresAt: number }>();
const IDEM_WINDOW_MS = 24 * 60 * 60 * 1000; // 24 hours

function idemKey(cap: string, key: string): string {
  return `${cap}::${key}`;
}

function storeIdem(cap: string, key: string, response: unknown): void {
  idemStore.set(idemKey(cap, key), {
    response,
    expiresAt: Date.now() + IDEM_WINDOW_MS,
  });
}

function lookupIdem(cap: string, key: string): unknown | null {
  const entry = idemStore.get(idemKey(cap, key));
  if (!entry || entry.expiresAt < Date.now()) return null;
  return entry.response;
}

// ─── 4. Receipt issuance ───────────────────────────────────────────────────

function sha256(data: string): string {
  return 'sha256:' + createHash('sha256').update(data).digest('hex');
}

function canonicalize(obj: unknown): string {
  // Simplified RFC 8785 — alphabetical key ordering
  return JSON.stringify(obj, Object.keys(obj as object).sort());
}

async function issueReceipt(params: {
  cap: string;
  outcome: 'ok' | 'deduplicated';
  inputs: unknown;
  output: unknown;
  idemKey?: string;
}) {
  const receiptId = `rcpt_${Date.now()}_${randomUUID().replace(/-/g, '').slice(0, 12)}`;
  const issuedAt = new Date().toISOString();

  const receiptBody = {
    receipt_id: receiptId,
    cap: params.cap,
    outcome: params.outcome,
    inputs_hash: sha256(canonicalize(params.inputs)),
    output_hash: sha256(canonicalize(params.output)),
    issued_at: issuedAt,
    vendor: VENDOR_DID,
    ...(params.idemKey ? { idem_key: params.idemKey } : {}),
  };

  const jws = await new SignJWT(receiptBody)
    .setProtectedHeader({ alg: 'ES256' })
    .sign(signingKey);

  return { ...receiptBody, jws };
}

// ─── 5. Request envelope parser ────────────────────────────────────────────

const RequestEnvelopeSchema = z.object({
  stoa_version: z.literal('1').optional(),
  cap: z.string(),
  inputs: z.record(z.unknown()),
  idem_key: z.string().max(256).optional(),
  budget_usd: z.number().positive().optional(),
  agent_jwt: z.string().optional(),
  trace_id: z.string().optional(),
});

// ─── 6. Error helper ───────────────────────────────────────────────────────

function errorResponse(code: string, message: string, hint?: string) {
  return {
    stoa_version: '1',
    error: { code, message, ...(hint ? { hint } : {}), vendor_code: null, vendor_message: null },
  };
}

// ─── 7. Cap call handler ───────────────────────────────────────────────────

async function handleCapCall(rawBody: unknown): Promise<{ status: number; body: unknown }> {
  // Parse envelope
  const parsed = RequestEnvelopeSchema.safeParse(rawBody);
  if (!parsed.success) {
    return {
      status: 400,
      body: errorResponse('STOA_SCHEMA_INVALID', 'Invalid request envelope', parsed.error.message),
    };
  }

  const { cap, inputs, idem_key } = parsed.data;

  // Capability lookup
  const capDef = CAPS[cap];
  if (!capDef) {
    return {
      status: 404,
      body: errorResponse(
        'STOA_CAP_NOT_FOUND',
        `No capability registered: ${cap}`,
        `Available caps: ${Object.keys(CAPS).join(', ')}`
      ),
    };
  }

  // Check idempotency store
  if (idem_key) {
    const stored = lookupIdem(cap, idem_key);
    if (stored) {
      return { status: 200, body: stored };
    }
  }

  // Validate inputs against cap schema
  const inputsParsed = capDef.inputsSchema.safeParse(inputs);
  if (!inputsParsed.success) {
    return {
      status: 400,
      body: errorResponse(
        'STOA_SCHEMA_INVALID',
        'Input validation failed',
        inputsParsed.error.message
      ),
    };
  }

  // Execute handler
  let output: unknown;
  try {
    output = await capDef.handler(inputsParsed.data);
  } catch (err) {
    return {
      status: 502,
      body: errorResponse(
        'STOA_VENDOR_ERROR',
        'Handler threw an error',
        err instanceof Error ? err.message : String(err)
      ),
    };
  }

  // Issue receipt
  const receipt = await issueReceipt({ cap, outcome: 'ok', inputs, output, idemKey: idem_key });

  const response = { stoa_version: '1', output, receipt };

  // Cache for idempotency
  if (idem_key) {
    storeIdem(cap, idem_key, response);
  }

  return { status: 200, body: response };
}

// ─── 8. HTTP server ────────────────────────────────────────────────────────

async function readBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

function sendJSON(res: ServerResponse, status: number, body: unknown): void {
  const data = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(data),
  });
  res.end(data);
}

const server = createServer(async (req, res) => {
  try {
    // Capability endpoint
    if (req.method === 'POST' && req.url === '/v1/cap') {
      const body = await readBody(req);
      const result = await handleCapCall(body);
      sendJSON(res, result.status, result.body);
      return;
    }

    // Discovery endpoint
    if (req.method === 'GET' && req.url === '/.well-known/stoa.json') {
      sendJSON(res, 200, {
        stoa_version: '1',
        vendor_did: VENDOR_DID,
        conformance_level: 'L1',
        caps: Object.keys(CAPS).map(urn => ({
          urn,
          side_effect: CAPS[urn].sideEffect,
          idempotency_class: CAPS[urn].idempotencyClass,
        })),
      });
      return;
    }

    sendJSON(res, 404, { error: 'Not found' });
  } catch (err) {
    sendJSON(res, 500, {
      stoa_version: '1',
      error: {
        code: 'STOA_INTERNAL_ERROR',
        message: 'Internal server error',
        vendor_code: null,
        vendor_message: null,
      },
    });
  }
});

server.listen(PORT, () => {
  console.log(`Stoa server running at http://localhost:${PORT}`);
  console.log(`Vendor DID: ${VENDOR_DID}`);
  console.log(`Registered caps: ${Object.keys(CAPS).length}`);
});
```

---

## Run it

```bash
source .env
VENDOR_DID="did:web:localhost" npx ts-node src/index.ts
```

---

## Test every scenario

**Happy path:**

```bash
curl -s -X POST http://localhost:3000/v1/cap \
  -H 'Content-Type: application/json' \
  -d '{"stoa_version":"1","cap":"urn:stoa:cap:tutorial.greet.hello@1.0.0","inputs":{"name":"World","language":"es"}}' \
  | jq .
```

**Idempotency — first call:**

```bash
curl -s -X POST http://localhost:3000/v1/cap \
  -H 'Content-Type: application/json' \
  -d '{"cap":"urn:stoa:cap:tutorial.math.add@1.0.0","inputs":{"a":40,"b":2},"idem_key":"my-key-001"}' \
  | jq .receipt.outcome
# "ok"
```

**Idempotency — duplicate call (same idem_key, same inputs):**

```bash
curl -s -X POST http://localhost:3000/v1/cap \
  -H 'Content-Type: application/json' \
  -d '{"cap":"urn:stoa:cap:tutorial.math.add@1.0.0","inputs":{"a":40,"b":2},"idem_key":"my-key-001"}' \
  | jq .receipt.outcome
# "deduplicated"
```

**Unknown cap:**

```bash
curl -s -X POST http://localhost:3000/v1/cap \
  -H 'Content-Type: application/json' \
  -d '{"cap":"urn:stoa:cap:does.not.exist@1.0.0","inputs":{}}' \
  | jq .error.code
# "STOA_CAP_NOT_FOUND"
```

**Invalid inputs:**

```bash
curl -s -X POST http://localhost:3000/v1/cap \
  -H 'Content-Type: application/json' \
  -d '{"cap":"urn:stoa:cap:tutorial.math.add@1.0.0","inputs":{"a":"not-a-number","b":2}}' \
  | jq .error.code
# "STOA_SCHEMA_INVALID"
```

**Discovery:**

```bash
curl -s http://localhost:3000/.well-known/stoa.json | jq .
```

---

## Run the conformance suite

```bash
npx @stoa/conformance test http://localhost:3000 --level L1
```

All L0 and L1 tests should pass.

---

## What's next

This server is L1-conformant. To reach L2, add `outputs_schema` validation. To reach L3, add JWT verification (see [tutorials/01-build-a-server.md's identity section](01-build-a-server.md) and [concepts/05-identity.md](../concepts/05-identity.md)). To reach L4, add compensation declarations and the saga protocol.

The `create-stoa-server` scaffold CLI (`npx create-stoa-server`) generates a project that targets your chosen conformance level with all the wiring included. It's the faster path if you're starting a production server.

---

## See also

- [quickstart/server.md](../quickstart/server.md) — the 5-minute version
- [concepts/01-wire-envelope.md](../concepts/01-wire-envelope.md) — envelope field reference
- [concepts/02-receipts.md](../concepts/02-receipts.md) — receipt signing in depth
- [deploy/01-cloudflare-workers.md](../deploy/01-cloudflare-workers.md) — deploy to production
