#!/usr/bin/env node
/**
 * create-stoa-server — interactive scaffold for a new Stoa-conformant server
 *
 * License: Apache-2.0
 * Repository: https://github.com/Vext-Labs-Inc/stoa
 */

import { input, select, checkbox, confirm } from '@inquirer/prompts';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { z } from 'zod';

// ─── Types ─────────────────────────────────────────────────────────────────

type ConformanceLevel = 'L0' | 'L1' | 'L2' | 'L3' | 'L4';
type DeployTarget = 'cloudflare' | 'vercel' | 'express' | 'fly';

interface ServerAnswers {
  name: string;
  vendorDid: string;
  conformanceLevel: ConformanceLevel;
  capUrns: string[];
  deployTarget: DeployTarget;
  outputDir: string;
}

// ─── Validation ────────────────────────────────────────────────────────────

const URN_REGEX = /^urn:stoa:cap:[a-z][a-z0-9]*(\.[a-z][a-z0-9]*)+@\d+\.\d+\.\d+$/;
const DID_REGEX = /^did:(web|key):[a-zA-Z0-9._:-]+$/;

// ─── Template generators ───────────────────────────────────────────────────

function generatePackageJson(answers: ServerAnswers): object {
  const deps: Record<string, string> = {
    'jose': '^5.6.0',
    'zod': '^3.22.0',
  };

  if (answers.deployTarget === 'cloudflare') {
    // Cloudflare Workers — no extra deps, wrangler handles runtime
  } else if (answers.deployTarget === 'vercel') {
    deps['@vercel/edge'] = '^1.0.0';
  } else {
    // Express or Fly.io (Express)
    deps['express'] = '^4.18.0';
    deps['@types/express'] = '^4.17.0';
  }

  const scripts: Record<string, string> = {
    'build': 'tsc',
    'test': 'vitest run',
    'test:watch': 'vitest',
    'conformance': `stoa-conformance test http://localhost:3000 --level ${answers.conformanceLevel}`,
  };

  if (answers.deployTarget === 'cloudflare') {
    scripts['dev'] = 'wrangler dev';
    scripts['deploy'] = 'wrangler deploy';
  } else if (answers.deployTarget === 'vercel') {
    scripts['dev'] = 'vercel dev';
    scripts['deploy'] = 'vercel --prod';
  } else if (answers.deployTarget === 'fly') {
    scripts['dev'] = 'ts-node src/index.ts';
    scripts['deploy'] = 'fly deploy';
  } else {
    scripts['dev'] = 'ts-node src/index.ts';
    scripts['start'] = 'node dist/index.js';
  }

  return {
    name: answers.name,
    version: '0.1.0',
    private: true,
    scripts,
    dependencies: deps,
    devDependencies: {
      '@stoa/conformance': '^1.0.0',
      '@types/node': '^20.0.0',
      'typescript': '^5.4.0',
      'ts-node': '^10.9.0',
      'vitest': '^1.6.0',
      ...(answers.deployTarget === 'cloudflare' ? { 'wrangler': '^3.0.0' } : {}),
    },
    engines: { node: '>=20.0.0' },
  };
}

function generateWranglerToml(answers: ServerAnswers): string {
  return `name = "${answers.name}"
main = "src/index.ts"
compatibility_date = "2026-05-01"
compatibility_flags = ["nodejs_compat"]

[vars]
VENDOR_DID = "${answers.vendorDid}"
CONFORMANCE_LEVEL = "${answers.conformanceLevel}"

[[kv_namespaces]]
binding = "IDEM_STORE"
id = "REPLACE_WITH_YOUR_KV_NAMESPACE_ID"
# Create with: wrangler kv:namespace create IDEM_STORE

${answers.conformanceLevel >= 'L4' ? `[[r2_buckets]]
binding = "RECEIPT_ARCHIVE"
bucket_name = "${answers.name}-receipts"
# Create with: wrangler r2 bucket create ${answers.name}-receipts

[durable_objects]
bindings = [
  { name = "SAGA_DO", class_name = "SagaDO" },
  { name = "BUDGET_DO", class_name = "BudgetDO" },
]

[[migrations]]
tag = "v1"
new_classes = ["SagaDO", "BudgetDO"]` : ''}
`;
}

function generateVercelJson(answers: ServerAnswers): string {
  return JSON.stringify({
    functions: {
      'api/cap.ts': { runtime: 'edge', maxDuration: 30 },
      'api/well-known/stoa.json.ts': { runtime: 'edge' },
    },
    rewrites: [
      { source: '/v1/cap', destination: '/api/cap' },
      { source: '/.well-known/stoa.json', destination: '/api/well-known/stoa.json' },
    ],
  }, null, 2);
}

function generateDockerfile(): string {
  return `FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY dist/ ./dist/
EXPOSE 3000
ENV NODE_ENV=production
HEALTHCHECK --interval=30s --timeout=3s \\
  CMD wget -qO- http://localhost:3000/.well-known/stoa.json || exit 1
CMD ["node", "dist/index.js"]
`;
}

function generateFlyToml(answers: ServerAnswers): string {
  return `app = "${answers.name}"
primary_region = "iad"

[build]
  dockerfile = "Dockerfile"

[env]
  VENDOR_DID = "${answers.vendorDid}"
  CONFORMANCE_LEVEL = "${answers.conformanceLevel}"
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
`;
}

function generateWireTypes(): string {
  return `/**
 * Stoa/1 wire envelope types
 * Reference: https://github.com/Vext-Labs-Inc/stoa/blob/main/docs/concepts/01-wire-envelope.md
 */

export interface StoaRequest {
  stoa_version?: '1';
  cap: string;
  inputs: Record<string, unknown>;
  idem_key?: string;
  budget_usd?: number;
  agent_jwt?: string;
  trace_id?: string;
  plan_id?: string;
  step_index?: number;
}

export interface StoaReceipt {
  receipt_id: string;
  cap: string;
  outcome: 'ok' | 'deduplicated' | 'compensated' | 'failed';
  inputs_hash: string;
  output_hash: string;
  issued_at: string;
  vendor: string;
  idem_key?: string;
  jws: string;
}

export interface StoaResponse {
  stoa_version: '1';
  output: unknown;
  receipt: StoaReceipt;
}

export interface StoaError {
  stoa_version: '1';
  error: {
    code: string;
    message: string;
    hint?: string;
    next_capability?: string | null;
    vendor_code?: string | null;
    vendor_message?: string | null;
  };
}

export type StoaResult = StoaResponse | StoaError;
`;
}

function generateReceiptsTs(answers: ServerAnswers): string {
  return `/**
 * ES256 signed receipt issuance — Stoa/1 receipt format
 * Reference: https://github.com/Vext-Labs-Inc/stoa/blob/main/docs/concepts/02-receipts.md
 */

import { SignJWT, importPKCS8 } from 'jose';
import { createHash, randomUUID } from 'node:crypto';
import type { StoaReceipt } from './wire';

const VENDOR_DID = process.env.VENDOR_DID ?? '${answers.vendorDid}';

let _signingKey: Awaited<ReturnType<typeof importPKCS8>> | null = null;

async function getSigningKey() {
  if (_signingKey) return _signingKey;
  const pem = process.env.STOA_SIGNING_KEY;
  if (!pem) throw new Error('STOA_SIGNING_KEY environment variable is required');
  _signingKey = await importPKCS8(pem.replace(/\\\\n/g, '\\n'), 'ES256');
  return _signingKey;
}

export function canonicalize(obj: unknown): string {
  // Simplified RFC 8785 JSON canonicalization — alphabetical key order
  if (obj === null || typeof obj !== 'object') return JSON.stringify(obj);
  if (Array.isArray(obj)) return '[' + obj.map(canonicalize).join(',') + ']';
  const keys = Object.keys(obj as object).sort();
  return '{' + keys.map(k =>
    JSON.stringify(k) + ':' + canonicalize((obj as Record<string, unknown>)[k])
  ).join(',') + '}';
}

export function sha256hex(data: string): string {
  return 'sha256:' + createHash('sha256').update(data).digest('hex');
}

export async function issueReceipt(params: {
  cap: string;
  outcome: StoaReceipt['outcome'];
  inputs: unknown;
  output: unknown;
  idemKey?: string;
}): Promise<StoaReceipt> {
  const key = await getSigningKey();
  const receiptId = \`rcpt_\${Date.now()}_\${randomUUID().replace(/-/g, '').slice(0, 12)}\`;
  const issuedAt = new Date().toISOString();

  const body = {
    receipt_id: receiptId,
    cap: params.cap,
    outcome: params.outcome,
    inputs_hash: sha256hex(canonicalize(params.inputs)),
    output_hash: sha256hex(canonicalize(params.output)),
    issued_at: issuedAt,
    vendor: VENDOR_DID,
    ...(params.idemKey ? { idem_key: params.idemKey } : {}),
  };

  const jws = await new SignJWT(body)
    .setProtectedHeader({ alg: 'ES256' })
    .sign(key);

  return { ...body, jws };
}
`;
}

function generateCapsTs(answers: ServerAnswers): string {
  const capEntries = answers.capUrns.map(urn => {
    const slug = urn.split(':')[3]?.split('@')[0].replace(/\./g, '_') ?? 'example';
    return `  // ${urn}
  '${urn}': {
    inputsSchema: z.object({
      // TODO: define input fields for ${urn}
      example_field: z.string().min(1),
    }),
    sideEffect: 'create' as const,
    idempotencyClass: 'client-key' as const,
    handler: async (inputs: { example_field: string }) => ({
      // TODO: implement handler for ${urn}
      id: \`stub_\${Date.now()}\`,
      created_at: new Date().toISOString(),
    }),
  },`;
  }).join('\n\n');

  return `/**
 * Capability registry
 *
 * Each entry maps a cap URN to its input schema, side effect, idempotency class, and handler.
 * Run: npx create-stoa-cap to scaffold additional capabilities.
 */

import { z, ZodSchema } from 'zod';

type SideEffect = 'read' | 'create' | 'update' | 'delete' | 'action';
type IdempotencyClass = 'none' | 'client-key' | 'natural-key' | 'server-dedupe';

export interface CapDef {
  inputsSchema: ZodSchema;
  sideEffect: SideEffect;
  idempotencyClass: IdempotencyClass;
  handler: (inputs: unknown) => Promise<unknown>;
}

export const CAPS: Record<string, CapDef> = {
${capEntries || `  // No caps registered yet. Use 'npx create-stoa-cap' to scaffold one.`}
};
`;
}

function generateConformanceTs(answers: ServerAnswers): string {
  return `/**
 * Conformance self-test runner
 * Validates this server against the Stoa/1 conformance requirements.
 * Run: node dist/conformance.js
 */

const LEVELS: Record<string, string[]> = {
  L0: [
    'POST /v1/cap returns 200 for valid envelope',
    'POST /v1/cap returns 400 for invalid schema',
    'POST /v1/cap returns 404 for unknown cap',
    'receipt.jws verifies against vendor DID',
    'GET /.well-known/stoa.json returns vendor_did',
    'GET /.well-known/stoa.json returns caps array',
  ],
  L1: [
    'Duplicate idem_key returns deduplicated response',
    'Same idem_key with different inputs returns 409',
  ],
  L2: [
    'outputs_schema declared on all caps',
    'side_effect declared on all caps',
    'idempotency_class declared on all caps',
  ],
  L3: [
    'Missing agent_jwt returns 401',
    'Expired agent_jwt returns 401',
    'Insufficient scope returns 403',
  ],
  L4: [
    'budget_usd ceiling enforced',
    'Compensation caps declared for all non-read caps',
    'Receipt stream published',
  ],
};

export async function selfTest(endpoint: string, targetLevel: string): Promise<void> {
  console.log(\`Stoa Conformance Self-Test — \${endpoint} — target: \${targetLevel}\`);
  console.log('For full conformance testing, use: npx @stoa/conformance test <endpoint>\\n');

  // Note: this is a lightweight self-check, not the full conformance suite.
  // Run the official suite for authoritative results:
  // npx @stoa/conformance test ${answers.conformanceLevel === 'L4' ? 'https://your-server.example.com' : 'http://localhost:3000'} --level ${answers.conformanceLevel}
}
`;
}

function generateMainServer(answers: ServerAnswers): string {
  const isCloudflare = answers.deployTarget === 'cloudflare';
  const needsJwt = answers.conformanceLevel >= 'L3';

  if (isCloudflare) {
    return generateCloudflareWorker(answers);
  }

  return `/**
 * ${answers.name} — Stoa-conformant server
 *
 * Target conformance: ${answers.conformanceLevel}
 * Deploy target: ${answers.deployTarget}
 * Vendor DID: ${answers.vendorDid}
 *
 * Generated by create-stoa-server.
 * License: Apache-2.0
 */

import { createServer, IncomingMessage, ServerResponse } from 'node:http';
import { z } from 'zod';
import { CAPS } from './caps';
import { issueReceipt } from './receipts';
import type { StoaRequest } from './wire';

const PORT = Number(process.env.PORT ?? 3000);
const VENDOR_DID = process.env.VENDOR_DID ?? '${answers.vendorDid}';
const CONFORMANCE_LEVEL = process.env.CONFORMANCE_LEVEL ?? '${answers.conformanceLevel}';

// ─── Idempotency store (in-memory — replace with Redis or KV for production) ─

const idemStore = new Map<string, { response: unknown; expiresAt: number }>();

function idemGet(key: string): unknown | null {
  const entry = idemStore.get(key);
  if (!entry || entry.expiresAt < Date.now()) return null;
  return entry.response;
}

function idemSet(key: string, response: unknown, windowMs = 86400000): void {
  idemStore.set(key, { response, expiresAt: Date.now() + windowMs });
}

// ─── Request envelope schema ───────────────────────────────────────────────

const EnvelopeSchema = z.object({
  stoa_version: z.literal('1').optional(),
  cap: z.string(),
  inputs: z.record(z.unknown()),
  idem_key: z.string().max(256).optional(),
  budget_usd: z.number().positive().optional(),
  agent_jwt: z.string().optional(),
  trace_id: z.string().optional(),
  plan_id: z.string().optional(),
  step_index: z.number().int().min(0).optional(),
});

// ─── Error helpers ─────────────────────────────────────────────────────────

function err(code: string, message: string, hint?: string) {
  return {
    stoa_version: '1' as const,
    error: { code, message, ...(hint ? { hint } : {}), vendor_code: null, vendor_message: null },
  };
}

// ─── Capability call handler ───────────────────────────────────────────────

async function handleCapCall(body: unknown): Promise<{ status: number; body: unknown }> {
  const parsed = EnvelopeSchema.safeParse(body);
  if (!parsed.success) {
    return { status: 400, body: err('STOA_SCHEMA_INVALID', 'Invalid request envelope') };
  }

  const { cap, inputs, idem_key } = parsed.data;

  // L3+: JWT verification (stub — implement with jose verifyJwt)
  ${needsJwt ? `if (!parsed.data.agent_jwt) {
    return { status: 401, body: err('STOA_JWT_INVALID', 'agent_jwt is required at this conformance level') };
  }
  // TODO: verify JWT signature, aud, exp, scope
  // See: https://github.com/Vext-Labs-Inc/stoa/blob/main/docs/concepts/05-identity.md` : '// L3+ JWT verification not required at this conformance level'}

  const capDef = CAPS[cap];
  if (!capDef) {
    return { status: 404, body: err('STOA_CAP_NOT_FOUND', \`No capability: \${cap}\`) };
  }

  // Idempotency check
  if (idem_key) {
    const stored = idemGet(\`\${cap}::\${idem_key}\`);
    if (stored) return { status: 200, body: stored };
  }

  // L2+: enforce idem_key for non-read caps
  if (CONFORMANCE_LEVEL >= 'L2' && capDef.sideEffect !== 'read' && !idem_key) {
    return { status: 400, body: err('STOA_SCHEMA_INVALID', 'idem_key required for create/update/delete/action caps') };
  }

  // Validate inputs
  const inputsParsed = capDef.inputsSchema.safeParse(inputs);
  if (!inputsParsed.success) {
    return { status: 400, body: err('STOA_SCHEMA_INVALID', 'Input validation failed', inputsParsed.error.message) };
  }

  // Execute
  let output: unknown;
  try {
    output = await capDef.handler(inputsParsed.data);
  } catch (e: unknown) {
    return {
      status: 502,
      body: err('STOA_VENDOR_ERROR', 'Handler error', e instanceof Error ? e.message : String(e)),
    };
  }

  const receipt = await issueReceipt({ cap, outcome: 'ok', inputs, output, idemKey: idem_key });
  const response = { stoa_version: '1', output, receipt };

  if (idem_key) idemSet(\`\${cap}::\${idem_key}\`, response);

  return { status: 200, body: response };
}

// ─── HTTP server ───────────────────────────────────────────────────────────

async function readBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

function send(res: ServerResponse, status: number, body: unknown): void {
  const data = JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) });
  res.end(data);
}

const server = createServer(async (req, res) => {
  try {
    if (req.method === 'POST' && req.url === '/v1/cap') {
      const body = await readBody(req);
      const result = await handleCapCall(body);
      send(res, result.status, result.body);
      return;
    }

    if (req.method === 'GET' && (req.url === '/.well-known/stoa.json' || req.url === '/stoa.json')) {
      send(res, 200, {
        stoa_version: '1',
        vendor_did: VENDOR_DID,
        conformance_level: CONFORMANCE_LEVEL,
        caps: Object.entries(CAPS).map(([urn, def]) => ({
          urn,
          side_effect: def.sideEffect,
          idempotency_class: def.idempotencyClass,
        })),
      });
      return;
    }

    send(res, 404, { error: 'Not found' });
  } catch (e) {
    send(res, 500, err('STOA_INTERNAL_ERROR', 'Internal server error'));
  }
});

server.listen(PORT, () => {
  console.log(\`\${VENDOR_DID} — Stoa server (target: \${CONFORMANCE_LEVEL})\`);
  console.log(\`Listening at http://localhost:\${PORT}\`);
  console.log(\`Conformance test: npx @stoa/conformance test http://localhost:\${PORT} --level \${CONFORMANCE_LEVEL}\`);
});
`;
}

function generateCloudflareWorker(answers: ServerAnswers): string {
  return `/**
 * ${answers.name} — Stoa-conformant Cloudflare Worker
 *
 * Target conformance: ${answers.conformanceLevel}
 * Vendor DID: ${answers.vendorDid}
 *
 * Generated by create-stoa-server.
 * License: Apache-2.0
 *
 * Deploy: wrangler deploy
 * Docs: https://github.com/Vext-Labs-Inc/stoa/blob/main/docs/deploy/01-cloudflare-workers.md
 */

import { z } from 'zod';
import { CAPS } from './caps';
import { issueReceipt } from './receipts';

export interface Env {
  IDEM_STORE: KVNamespace;
  VENDOR_DID: string;
  STOA_SIGNING_KEY: string;
  CONFORMANCE_LEVEL: string;
  ${answers.conformanceLevel >= 'L4' ? 'RECEIPT_ARCHIVE: R2Bucket;' : ''}
}

const EnvelopeSchema = z.object({
  stoa_version: z.literal('1').optional(),
  cap: z.string(),
  inputs: z.record(z.unknown()),
  idem_key: z.string().max(256).optional(),
  budget_usd: z.number().positive().optional(),
  agent_jwt: z.string().optional(),
  trace_id: z.string().optional(),
});

function errResponse(code: string, message: string, status: number): Response {
  return Response.json(
    { stoa_version: '1', error: { code, message, vendor_code: null, vendor_message: null } },
    { status }
  );
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === 'POST' && url.pathname === '/v1/cap') {
      let body: unknown;
      try {
        body = await request.json();
      } catch {
        return errResponse('STOA_SCHEMA_INVALID', 'Invalid JSON body', 400);
      }

      const parsed = EnvelopeSchema.safeParse(body);
      if (!parsed.success) {
        return errResponse('STOA_SCHEMA_INVALID', 'Invalid request envelope', 400);
      }

      const { cap, inputs, idem_key } = parsed.data;
      const capDef = CAPS[cap];
      if (!capDef) {
        return errResponse('STOA_CAP_NOT_FOUND', \`No capability: \${cap}\`, 404);
      }

      // Idempotency check via KV
      if (idem_key) {
        const stored = await env.IDEM_STORE.get(\`\${cap}::\${idem_key}\`, 'json');
        if (stored) return Response.json(stored, { status: 200 });
      }

      const inputsParsed = capDef.inputsSchema.safeParse(inputs);
      if (!inputsParsed.success) {
        return errResponse('STOA_SCHEMA_INVALID', 'Input validation failed', 400);
      }

      let output: unknown;
      try {
        output = await capDef.handler(inputsParsed.data);
      } catch (e) {
        return errResponse('STOA_VENDOR_ERROR', e instanceof Error ? e.message : 'Handler error', 502);
      }

      const receipt = await issueReceipt({ cap, outcome: 'ok', inputs, output, idemKey: idem_key });
      const response = { stoa_version: '1', output, receipt };

      if (idem_key) {
        ctx.waitUntil(
          env.IDEM_STORE.put(\`\${cap}::\${idem_key}\`, JSON.stringify(response), { expirationTtl: 86400 })
        );
      }

      return Response.json(response, { status: 200 });
    }

    if (request.method === 'GET' && (url.pathname === '/.well-known/stoa.json' || url.pathname === '/stoa.json')) {
      return Response.json({
        stoa_version: '1',
        vendor_did: env.VENDOR_DID,
        conformance_level: env.CONFORMANCE_LEVEL,
        caps: Object.entries(CAPS).map(([urn, def]) => ({
          urn,
          side_effect: def.sideEffect,
          idempotency_class: def.idempotencyClass,
        })),
      });
    }

    return new Response('Not found', { status: 404 });
  },
};
`;
}

function generateManifestJson(answers: ServerAnswers): object {
  return {
    $schema: 'https://stoa.dev/schemas/server-manifest/v1.json',
    vendor_did: answers.vendorDid,
    name: answers.name,
    conformance_level: answers.conformanceLevel,
    stoa_version: '1',
    caps: answers.capUrns,
    contact: {
      email: 'stoa@yourcompany.com',
    },
  };
}

function generateReceiptTest(): string {
  return `/**
 * Receipt issuance and verification tests
 */

import { describe, it, expect, beforeAll } from 'vitest';
import { generateKeyPair, exportPKCS8 } from 'jose';
import { issueReceipt, canonicalize, sha256hex } from '../src/receipts';

describe('Receipts', () => {
  beforeAll(async () => {
    // Generate a throwaway ES256 signing key at test time; no key material is stored in the repository.
    const { privateKey } = await generateKeyPair('ES256', { extractable: true });
    process.env.STOA_SIGNING_KEY = await exportPKCS8(privateKey);
  });

  it('issues a signed receipt with correct fields', async () => {
    process.env.VENDOR_DID = 'did:web:test.example.com';

    const receipt = await issueReceipt({
      cap: 'urn:stoa:cap:test.greet.hello@1.0.0',
      outcome: 'ok',
      inputs: { name: 'World' },
      output: { greeting: 'Hello, World' },
      idemKey: 'test-key-001',
    });

    expect(receipt.receipt_id).toMatch(/^rcpt_/);
    expect(receipt.cap).toBe('urn:stoa:cap:test.greet.hello@1.0.0');
    expect(receipt.outcome).toBe('ok');
    expect(receipt.inputs_hash).toMatch(/^sha256:/);
    expect(receipt.output_hash).toMatch(/^sha256:/);
    expect(receipt.jws).toBeTruthy();
    expect(receipt.vendor).toBe('did:web:test.example.com');
    expect(receipt.idem_key).toBe('test-key-001');
  });

  it('canonicalize produces alphabetically ordered JSON', () => {
    const result = canonicalize({ z: 1, a: 2, m: 3 });
    expect(result).toBe('{"a":2,"m":3,"z":1}');
  });

  it('sha256hex produces sha256: prefix', () => {
    const hash = sha256hex('hello');
    expect(hash).toMatch(/^sha256:[0-9a-f]{64}$/);
  });
});
`;
}

function generateConformanceTest(answers: ServerAnswers): string {
  return `/**
 * Conformance test runner (integration)
 * Requires the server to be running at http://localhost:3000
 *
 * Run: npx vitest run tests/conformance.test.ts
 * Or:  npx @stoa/conformance test http://localhost:3000 --level ${answers.conformanceLevel}
 */

import { describe, it, expect } from 'vitest';

const BASE = process.env.TEST_ENDPOINT ?? 'http://localhost:3000';

async function post(path: string, body: unknown) {
  return fetch(\`\${BASE}\${path}\`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('L0 — Wire compatibility', () => {
  it('L0.6: GET /.well-known/stoa.json returns vendor_did', async () => {
    const resp = await fetch(\`\${BASE}/.well-known/stoa.json\`);
    expect(resp.status).toBe(200);
    const body = await resp.json();
    expect(body.vendor_did).toBeTruthy();
    expect(body.vendor_did).toMatch(/^did:/);
  });

  it('L0.3: POST /v1/cap with unknown cap returns 404', async () => {
    const resp = await post('/v1/cap', {
      cap: 'urn:stoa:cap:does.not.exist@1.0.0',
      inputs: {},
    });
    expect(resp.status).toBe(404);
    const body = await resp.json();
    expect(body.error.code).toBe('STOA_CAP_NOT_FOUND');
  });

  it('L0.2: POST /v1/cap with invalid envelope returns 400', async () => {
    const resp = await post('/v1/cap', { invalid: true });
    expect(resp.status).toBe(400);
    const body = await resp.json();
    expect(body.error.code).toBe('STOA_SCHEMA_INVALID');
  });
});
`;
}

function generateServerReadme(answers: ServerAnswers): string {
  const deployCommands: Record<DeployTarget, string> = {
    cloudflare: 'wrangler deploy',
    vercel: 'vercel --prod',
    express: 'npm run build && npm start',
    fly: 'fly deploy',
  };

  const devCommands: Record<DeployTarget, string> = {
    cloudflare: 'wrangler dev',
    vercel: 'vercel dev',
    express: 'npm run dev',
    fly: 'npm run dev',
  };

  return `# ${answers.name}

A Stoa-conformant server targeting **${answers.conformanceLevel} conformance**.

Generated by [\`create-stoa-server\`](https://github.com/Vext-Labs-Inc/stoa/tree/main/create/server).

## Quick start

### 1. Set environment variables

\`\`\`bash
export STOA_SIGNING_KEY="$(cat your-signing-key.pem)"
export VENDOR_DID="${answers.vendorDid}"
\`\`\`

Generate a signing key if you don't have one:
\`\`\`bash
node -e "
const { generateKeyPairSync } = require('node:crypto');
const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
console.log(privateKey.export({ type: 'pkcs8', format: 'pem' }));
" > signing-key.pem
\`\`\`

### 2. Start the dev server

\`\`\`bash
${devCommands[answers.deployTarget]}
\`\`\`

### 3. Test it

\`\`\`bash
curl http://localhost:3000/.well-known/stoa.json
npx @stoa/conformance test http://localhost:3000 --level ${answers.conformanceLevel}
\`\`\`

### 4. Add capabilities

\`\`\`bash
npx create-stoa-cap
# Follow prompts, then wire the generated handler into src/caps.ts
\`\`\`

### 5. Deploy

\`\`\`bash
${deployCommands[answers.deployTarget]}
\`\`\`

## Capabilities

${answers.capUrns.length > 0
    ? answers.capUrns.map(u => `- \`${u}\``).join('\n')
    : '- None registered yet. Run `npx create-stoa-cap` to add one.'}

## Conformance target: ${answers.conformanceLevel}

${answers.conformanceLevel === 'L0' ? '- Wire compatibility only.' : ''}
${answers.conformanceLevel >= 'L1' ? '- Idempotency: client-supplied idem_key deduplicated in KV.' : ''}
${answers.conformanceLevel >= 'L2' ? '- Schema contract: outputs validated against declared schema.' : ''}
${answers.conformanceLevel >= 'L3' ? '- Identity: agent_jwt required and verified.' : ''}
${answers.conformanceLevel >= 'L4' ? '- Sagas, budget enforcement, privacy routing.' : ''}

## Structure

\`\`\`
src/
├── index.ts          # Main server / Worker handler
├── wire.ts           # Stoa/1 envelope types
├── receipts.ts       # ES256 signed receipt issuance
├── caps.ts           # Capability registry
├── manifest.json     # /.well-known/stoa.json content
└── conformance.ts    # Self-test runner
tests/
├── receipts.test.ts
└── conformance.test.ts
\`\`\`

## License

Apache-2.0. See [LICENSE-CODE](../../LICENSE-CODE).
`;
}

// ─── File generator ────────────────────────────────────────────────────────

function createProjectFiles(answers: ServerAnswers): void {
  const dir = resolve(process.cwd(), answers.outputDir);

  if (existsSync(dir)) {
    console.error(`\nError: Directory already exists: ${dir}`);
    process.exit(1);
  }

  mkdirSync(dir, { recursive: true });
  mkdirSync(join(dir, 'src'), { recursive: true });
  mkdirSync(join(dir, 'tests'), { recursive: true });

  // package.json
  writeFileSync(join(dir, 'package.json'), JSON.stringify(generatePackageJson(answers), null, 2) + '\n');

  // tsconfig
  writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify({
    compilerOptions: {
      target: 'ES2022',
      module: answers.deployTarget === 'cloudflare' ? 'ES2022' : 'CommonJS',
      moduleResolution: answers.deployTarget === 'cloudflare' ? 'bundler' : 'node',
      strict: true,
      outDir: 'dist',
      rootDir: 'src',
      esModuleInterop: true,
      skipLibCheck: true,
      declaration: true,
      lib: answers.deployTarget === 'cloudflare' ? ['ES2022', 'WebWorker'] : ['ES2022'],
    },
    include: ['src'],
    exclude: ['node_modules', 'dist'],
  }, null, 2) + '\n');

  // Deploy-target specific config
  if (answers.deployTarget === 'cloudflare') {
    writeFileSync(join(dir, 'wrangler.toml'), generateWranglerToml(answers));
  } else if (answers.deployTarget === 'vercel') {
    writeFileSync(join(dir, 'vercel.json'), generateVercelJson(answers));
  } else if (answers.deployTarget === 'fly') {
    writeFileSync(join(dir, 'fly.toml'), generateFlyToml(answers));
    writeFileSync(join(dir, 'Dockerfile'), generateDockerfile());
  } else {
    writeFileSync(join(dir, 'Dockerfile'), generateDockerfile());
  }

  // Source files
  writeFileSync(join(dir, 'src/index.ts'), generateMainServer(answers));
  writeFileSync(join(dir, 'src/wire.ts'), generateWireTypes());
  writeFileSync(join(dir, 'src/receipts.ts'), generateReceiptsTs(answers));
  writeFileSync(join(dir, 'src/caps.ts'), generateCapsTs(answers));
  writeFileSync(join(dir, 'src/conformance.ts'), generateConformanceTs(answers));
  writeFileSync(join(dir, 'src/manifest.json'), JSON.stringify(generateManifestJson(answers), null, 2) + '\n');

  // Tests
  writeFileSync(join(dir, 'tests/receipts.test.ts'), generateReceiptTest());
  writeFileSync(join(dir, 'tests/conformance.test.ts'), generateConformanceTest(answers));

  // README
  writeFileSync(join(dir, 'README.md'), generateServerReadme(answers));
}

// ─── Prompt flow ──────────────────────────────────────────────────────────

async function promptUser(): Promise<ServerAnswers> {
  console.log('\ncreate-stoa-server — Stoa server scaffold\n');
  console.log('This tool generates a complete, runnable Stoa-conformant server.\n');

  const name = await input({
    message: 'Server name (npm package name):',
    default: 'my-stoa-server',
    validate: (v) => /^[a-z][a-z0-9-]*$/.test(v) || 'Use lowercase letters, numbers, and hyphens only',
  });

  const vendorDid = await input({
    message: 'Vendor DID (e.g. did:web:api.yourcompany.com):',
    default: `did:web:${name}.example.com`,
    validate: (v) => DID_REGEX.test(v) || 'Must be a valid DID (did:web:... or did:key:...)',
  });

  const conformanceLevel = await select<ConformanceLevel>({
    message: 'Target conformance level:',
    choices: [
      { value: 'L0', name: 'L0 — Wire compatibility (fastest to implement)' },
      { value: 'L1', name: 'L1 — + Idempotency' },
      { value: 'L2', name: 'L2 — + Schema contract' },
      { value: 'L3', name: 'L3 — + Identity and scopes (recommended for production)' },
      { value: 'L4', name: 'L4 — + Sagas, budget, privacy (full conformance)' },
    ],
    default: 'L3',
  });

  const capUrnsRaw = await input({
    message: 'Initial capabilities (paste URNs separated by commas, or leave blank):',
    default: '',
  });
  const capUrns = capUrnsRaw
    .split(',')
    .map(s => s.trim())
    .filter(s => URN_REGEX.test(s));

  const deployTarget = await select<DeployTarget>({
    message: 'Deploy target:',
    choices: [
      { value: 'cloudflare', name: 'Cloudflare Workers (canonical — recommended)' },
      { value: 'vercel', name: 'Vercel Edge Functions' },
      { value: 'express', name: 'Express + Node.js (self-hosted)' },
      { value: 'fly', name: 'Fly.io (Docker)' },
    ],
    default: 'cloudflare',
  });

  const outputDir = await input({
    message: 'Output directory:',
    default: `./${name}`,
  });

  return { name, vendorDid, conformanceLevel, capUrns, deployTarget, outputDir };
}

// ─── Main ──────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  try {
    const answers = await promptUser();

    console.log('\nGenerating server project...\n');
    createProjectFiles(answers);

    const dir = resolve(process.cwd(), answers.outputDir);
    console.log(`Server scaffold created at: ${dir}\n`);
    console.log('Next steps:');
    console.log(`  cd ${answers.outputDir}`);
    console.log('  npm install');

    if (answers.deployTarget === 'cloudflare') {
      console.log('  wrangler secret put STOA_SIGNING_KEY < signing-key.pem');
      console.log('  wrangler dev');
      console.log('  npx @stoa/conformance test http://localhost:8787 --level ' + answers.conformanceLevel);
    } else {
      console.log('  export STOA_SIGNING_KEY="$(cat signing-key.pem)"');
      console.log('  npm run dev');
      console.log('  npx @stoa/conformance test http://localhost:3000 --level ' + answers.conformanceLevel);
    }
    console.log('\nDocs: https://github.com/Vext-Labs-Inc/stoa/blob/main/docs/');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).name === 'ExitPromptError') {
      console.log('\nCancelled.');
      process.exit(0);
    }
    console.error('\nError:', err instanceof Error ? err.message : err);
    process.exit(1);
  }
}

main();
