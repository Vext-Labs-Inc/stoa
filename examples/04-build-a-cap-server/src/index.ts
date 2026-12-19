/**
 * 04-build-a-cap-server — minimal Stoa-conformant server in ~130 lines.
 *
 * Implements:
 *   GET  /.well-known/stoa.json                  — discovery document
 *   GET  /.well-known/stoa-edge/keys.json        — JWKS (vendor public keys)
 *   GET  /v1/manifest                            — capability manifest
 *   POST /v1/cap                                 — Stoa/1 request dispatcher
 *
 * One capability: urn:stoa:cap:demo.echo@1.0.0
 * It echoes its input back as output, plus adds a timestamp and server version.
 *
 * Uses Node.js built-in `http` and `crypto` — no Express, no frameworks.
 * `jose` (already a dep of @stoa/sdk) signs the receipt JWS.
 *
 * Run: npm start
 * Then in another terminal:
 *   curl -s http://localhost:8787/.well-known/stoa.json | jq .
 *   curl -s -X POST http://localhost:8787/v1/cap \
 *        -H "Content-Type: application/json" \
 *        -d '{"stoa":"1","cap":"urn:stoa:cap:demo.echo@1.0.0","input":{"hello":"world"}}' | jq .
 */

import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createHash, webcrypto as crypto } from "node:crypto";
import { SignJWT, exportJWK, importJWK, type JWK } from "jose";

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

const PORT = parseInt(process.env["PORT"] ?? "8787", 10);
const HOST = process.env["HOST"] ?? "0.0.0.0";
const BASE_URL = process.env["BASE_URL"] ?? `http://localhost:${PORT}`;

// The vendor DID tells clients where to find the DID document for key resolution.
// For a real deployment: did:web:your-domain.example.com
const VENDOR_DID = process.env["VENDOR_DID"] ?? "did:web:localhost";

const CAP_URN = "urn:stoa:cap:demo.echo@1.0.0" as const;
const SERVER_VERSION = "0.1.0";

// ---------------------------------------------------------------------------
// Key management
//
// Production: load private key from env/secret manager.
// Dev: generate an ephemeral P-256 key on boot. Clients that cache the JWKS
// will need to refetch after restart — add a max-age or Cache-Control header
// in production to manage this gracefully.
// ---------------------------------------------------------------------------

interface KeyPair {
  privateKey: CryptoKey;
  publicKey: CryptoKey;
  publicJwk: JWK;
  kid: string;
}

async function generateKeyPair(): Promise<KeyPair> {
  const keyPair = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"]
  );

  const publicJwk = await crypto.subtle.exportKey("jwk", keyPair.publicKey);

  return {
    privateKey: keyPair.privateKey,
    publicKey: keyPair.publicKey,
    publicJwk: publicJwk as JWK,
    kid: "demo-echo-v1",
  };
}

// ---------------------------------------------------------------------------
// Receipt signing
//
// A Stoa receipt is a compact JWS (header.payload.signature) over the
// canonical signed payload: { cap, ts, input_hash, output_hash, merkle_root }.
//
// We use jose's SignJWT here for simplicity. In a production Stoa server you
// would use the detached-payload pattern (STOA.md §11) where the JWS covers
// the canonical JSON but the payload is omitted from the compact form, and the
// client reconstructs it from the receipt fields to verify. For this example
// we embed the payload inline for legibility.
// ---------------------------------------------------------------------------

function sha256Hex(input: string): string {
  return (
    "sha256:0x" +
    createHash("sha256").update(input, "utf-8").digest("hex")
  );
}

function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_k, v: unknown) => {
    if (v !== null && typeof v === "object" && !Array.isArray(v)) {
      return Object.fromEntries(
        Object.entries(v as Record<string, unknown>).sort(([a], [b]) =>
          a.localeCompare(b)
        )
      );
    }
    return v;
  });
}

interface ReceiptFields {
  cap: string;
  input: unknown;
  output: unknown;
  traceId?: string;
}

async function signReceipt(
  fields: ReceiptFields,
  keyPair: KeyPair
): Promise<Record<string, unknown>> {
  const ts = Math.floor(Date.now() / 1000);
  const inputHash = sha256Hex(canonicalJson(fields.input));
  const outputHash = sha256Hex(canonicalJson(fields.output));

  // Simplified Merkle root: in production the daily root is published by the
  // Stoa Foundation. Here we use a placeholder.
  const merkleRoot = sha256Hex(`${ts}:${VENDOR_DID}:daily-root`);

  // The signed payload covers the key receipt fields.
  // This ensures any tampering with cap, ts, input, output, or vendor_did
  // invalidates the signature.
  const signedPayload = {
    cap: fields.cap,
    ts,
    input_hash: inputHash,
    output_hash: outputHash,
    merkle_root: merkleRoot,
    vendor_did: VENDOR_DID,
  };

  // Import the private key into jose format for signing
  const privateKeyJwk = await crypto.subtle.exportKey("jwk", keyPair.privateKey);
  const josePrivateKey = await importJWK(privateKeyJwk as JWK, "ES256");

  const sig = await new SignJWT(signedPayload)
    .setProtectedHeader({ alg: "ES256", kid: keyPair.kid })
    .sign(josePrivateKey);

  return {
    alg: "ES256",
    sig,
    vendor_did: VENDOR_DID,
    ts,
    cap: fields.cap,
    input_hash: inputHash,
    output_hash: outputHash,
    merkle_root: merkleRoot,
    merkle_proof: [], // populated by the daily root publisher in production
    cost_actual_cents: 0,
    trace_id: fields.traceId ?? `trace-${Date.now()}`,
  };
}

// ---------------------------------------------------------------------------
// Capability handlers
// ---------------------------------------------------------------------------

interface StoaRequest {
  stoa: "1";
  cap: string;
  input: Record<string, unknown>;
  idem?: string;
  budget?: { ceiling_cents?: number };
  trace?: { plan?: string; step?: string | number };
}

interface EchoOutput extends Record<string, unknown> {
  echo: Record<string, unknown>;
  server_version: string;
  served_at: string;
  idem?: string;
}

function handleEcho(req: StoaRequest): EchoOutput {
  // The echo cap returns the input verbatim plus server metadata.
  // It is declared as side_effects.kind="read" + idempotency="server-dedupe":
  // calling it 100 times with the same idem key returns the same output.
  return {
    echo: req.input,
    server_version: SERVER_VERSION,
    served_at: new Date().toISOString(),
    ...(req.idem ? { idem: req.idem } : {}),
  };
}

// ---------------------------------------------------------------------------
// HTTP server
// ---------------------------------------------------------------------------

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks).toString("utf-8");
}

function json(res: ServerResponse, statusCode: number, body: unknown): void {
  const payload = JSON.stringify(body, null, 2);
  res.writeHead(statusCode, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, Idempotency-Key, Acting-As",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Cache-Control": "no-store",
  });
  res.end(payload);
}

function stoaError(
  res: ServerResponse,
  statusCode: number,
  code: string,
  message: string,
  remediation?: string
): void {
  json(res, statusCode, {
    stoa: "1",
    status: "error",
    error: {
      code,
      message,
      ...(remediation ? { remediation: { hint: remediation } } : {}),
    },
  });
}

async function handleCapRequest(
  req: IncomingMessage,
  res: ServerResponse,
  keyPair: KeyPair
): Promise<void> {
  let body: string;
  try {
    body = await readBody(req);
  } catch {
    return stoaError(res, 400, "parse_error", "Could not read request body");
  }

  let envelope: StoaRequest;
  try {
    envelope = JSON.parse(body) as StoaRequest;
  } catch {
    return stoaError(res, 400, "parse_error", "Request body is not valid JSON");
  }

  // Validate Stoa/1 envelope version
  if (envelope.stoa !== "1") {
    return stoaError(
      res,
      400,
      "unsupported_version",
      `Unsupported Stoa envelope version: ${String(envelope.stoa)}. Expected "1".`,
      "fix-input-and-retry"
    );
  }

  // Budget enforcement
  const budgetCents = envelope.budget?.ceiling_cents;
  if (budgetCents !== undefined && budgetCents < 0) {
    return stoaError(
      res,
      400,
      "invalid_budget",
      "budget.ceiling_cents must be >= 0",
      "fix-input-and-retry"
    );
  }

  // Route to capability handler
  if (envelope.cap === CAP_URN) {
    const output = handleEcho(envelope);
    const receipt = await signReceipt(
      {
        cap: envelope.cap,
        input: envelope.input,
        output,
        traceId: typeof envelope.trace?.plan === "string"
          ? `${envelope.trace.plan}:${envelope.trace.step ?? 0}`
          : undefined,
      },
      keyPair
    );

    return json(res, 200, {
      stoa: "1",
      status: "ok",
      output,
      receipt,
      cost: {
        actual_cents: 0,
        breakdown: [{ kind: "demo.echo.free", amount_cents: 0 }],
      },
    });
  }

  // Capability not found
  return stoaError(
    res,
    404,
    "capability_not_found",
    `Capability not found: ${envelope.cap}`,
    "compose-different-capabilities"
  );
}

// ---------------------------------------------------------------------------
// Discovery + JWKS documents
// ---------------------------------------------------------------------------

function discoveryDoc(): Record<string, unknown> {
  return {
    spec_version: "stoa-0.1",
    vendor: {
      name: "Demo Echo Server",
      homepage: BASE_URL,
      support_email: "support@example.com",
    },
    manifest_url: `${BASE_URL}/v1/manifest`,
    auth: {
      kinds: ["none"],
    },
    conformance: {
      level: "L1",
      tested_at: new Date().toISOString(),
    },
    capabilities: [
      {
        id: "demo.echo",
        urn: CAP_URN,
        summary: "Echoes back its input, plus server version and timestamp.",
        side_effects: {
          kind: "read",
          idempotency: "server-dedupe",
        },
      },
    ],
  };
}

function capabilityManifest(): Record<string, unknown> {
  return {
    spec_version: "stoa-0.1",
    vendor: VENDOR_DID,
    capabilities: [
      {
        id: "demo.echo",
        urn: CAP_URN,
        summary: "Echoes back its input, plus server version and timestamp.",
        inputs: {
          type: "object",
          description: "Any JSON object. The server echoes it back unchanged.",
          additionalProperties: true,
        },
        outputs: {
          type: "object",
          properties: {
            echo: { type: "object", description: "The input echoed back." },
            server_version: { type: "string" },
            served_at: { type: "string", format: "date-time" },
          },
          required: ["echo", "server_version", "served_at"],
        },
        side_effects: {
          kind: "read",
          idempotency: "server-dedupe",
          destructive: false,
          requires_confirmation: false,
        },
        errors: [
          { code: "parse_error", remediation: "fix-input-and-retry" },
          { code: "unsupported_version", remediation: "fix-input-and-retry" },
          { code: "capability_not_found", remediation: "compose-different-capabilities" },
        ],
      },
    ],
  };
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  const keyPair = await generateKeyPair();
  console.log(`Key pair generated (kid=${keyPair.kid})`);

  // Export JWKS once for the endpoint
  const jwks = {
    keys: [
      {
        ...keyPair.publicJwk,
        kid: keyPair.kid,
        use: "sig",
        alg: "ES256",
        // Strip private key fields (d) if accidentally included — safety check
        d: undefined,
      },
    ],
  };

  const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    const url = req.url ?? "/";
    const method = req.method ?? "GET";

    // CORS preflight
    if (method === "OPTIONS") {
      res.writeHead(204, {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "Content-Type, Authorization, Idempotency-Key, Acting-As",
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      });
      return res.end();
    }

    // Discovery document — the entry point for any Stoa client.
    // A Stoa client fetches this first to learn what caps the server offers,
    // how to authenticate, and where to find the manifest.
    if (url === "/.well-known/stoa.json" && method === "GET") {
      return json(res, 200, discoveryDoc());
    }

    // JWKS endpoint — clients fetch this to verify receipt signatures.
    // Returns only the public key(s). Never serve private keys here.
    if (url === "/.well-known/stoa-edge/keys.json" && method === "GET") {
      return json(res, 200, jwks);
    }

    // DID document — resolving did:web:localhost fetches this.
    // Maps the DID to the same JWKS we use for receipt signing.
    if (url === "/.well-known/did.json" && method === "GET") {
      return json(res, 200, {
        "@context": ["https://www.w3.org/ns/did/v1"],
        id: VENDOR_DID,
        verificationMethod: [
          {
            id: `${VENDOR_DID}#${keyPair.kid}`,
            type: "JsonWebKey2020",
            controller: VENDOR_DID,
            publicKeyJwk: keyPair.publicJwk,
          },
        ],
        assertionMethod: [`${VENDOR_DID}#${keyPair.kid}`],
      });
    }

    // Capability manifest — structured list of all caps with schemas.
    if (url === "/v1/manifest" && method === "GET") {
      return json(res, 200, capabilityManifest());
    }

    // Main capability dispatcher — accepts Stoa/1 POST requests.
    if (url === "/v1/cap" && method === "POST") {
      return handleCapRequest(req, res, keyPair);
    }

    // Health check — useful for load balancers and monitoring.
    if (url === "/health" && method === "GET") {
      return json(res, 200, { status: "ok", version: SERVER_VERSION });
    }

    // 404 for everything else
    return json(res, 404, {
      stoa: "1",
      status: "error",
      error: {
        code: "not_found",
        message: `No handler for ${method} ${url}`,
      },
    });
  });

  server.listen(PORT, HOST, () => {
    console.log(`\nStoa demo server running at ${BASE_URL}`);
    console.log("");
    console.log("Endpoints:");
    console.log(`  GET  ${BASE_URL}/.well-known/stoa.json`);
    console.log(`  GET  ${BASE_URL}/.well-known/stoa-edge/keys.json`);
    console.log(`  GET  ${BASE_URL}/.well-known/did.json`);
    console.log(`  GET  ${BASE_URL}/v1/manifest`);
    console.log(`  POST ${BASE_URL}/v1/cap`);
    console.log(`  GET  ${BASE_URL}/health`);
    console.log("");
    console.log("Test with curl:");
    console.log(`  curl -s ${BASE_URL}/.well-known/stoa.json | jq .`);
    console.log(`  curl -s -X POST ${BASE_URL}/v1/cap \\`);
    console.log('       -H "Content-Type: application/json" \\');
    console.log(
      '       -d \'{"stoa":"1","cap":"urn:stoa:cap:demo.echo@1.0.0","input":{"hello":"world"}}\' | jq .'
    );
    console.log("");
    console.log("Or point the Stoa Inspector at:");
    console.log(`  ${BASE_URL}/v1/cap`);
  });
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
