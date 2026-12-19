/**
 * 05-mcp-bridge — Stoa server that ALSO speaks MCP JSON-RPC 2.0.
 *
 * Implements:
 *   POST /v1/cap        — Stoa/1 envelope (for Stoa-aware clients)
 *   POST /mcp           — MCP JSON-RPC 2.0 (for Cursor / Claude Desktop / etc.)
 *   GET  /.well-known/stoa.json
 *   GET  /.well-known/stoa-edge/keys.json
 *   GET  /.well-known/did.json
 *   GET  /v1/manifest
 *
 * The cap dispatch logic is SHARED. Same handler function for both envelopes.
 * MCP clients hit /mcp and get back MCP-shaped responses.
 * Stoa clients hit /v1/cap and get back Stoa/1 receipts.
 *
 * This is the "MCP at the wire layer" promise from STOA.md §4 made concrete.
 * Any MCP client (Cursor, Cline, Claude Desktop, Continue, Zed, Aider) can
 * paste http://localhost:8787/mcp and use the same caps as a Stoa-aware agent.
 *
 * Run: npm start
 *
 * Connect from Cursor:
 *   MCP Server URL: http://localhost:8787/mcp
 *
 * Connect from a Stoa agent:
 *   endpoint: 'http://localhost:8787/v1/cap'
 */

import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createHash, webcrypto as crypto } from "node:crypto";
import { SignJWT, importJWK, type JWK } from "jose";

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

const PORT = parseInt(process.env["PORT"] ?? "8787", 10);
const HOST = process.env["HOST"] ?? "0.0.0.0";
const BASE_URL = process.env["BASE_URL"] ?? `http://localhost:${PORT}`;
const VENDOR_DID = process.env["VENDOR_DID"] ?? "did:web:localhost";

const SERVER_NAME = "Demo MCP+Stoa Bridge";
const SERVER_VERSION = "0.1.0";

// ---------------------------------------------------------------------------
// Capability definitions (shared between Stoa and MCP)
// ---------------------------------------------------------------------------

interface CapDef {
  /** Stable Stoa URN */
  urn: string;
  /** MCP tool name (dots replaced with underscores for MCP compat) */
  mcp_name: string;
  /** Human-readable description */
  description: string;
  /** JSON Schema for the input */
  inputSchema: Record<string, unknown>;
  /** Whether this cap has side effects */
  side_effects: { kind: string; idempotency: string };
}

const CAPS: CapDef[] = [
  {
    urn: "urn:stoa:cap:demo.echo@1.0.0",
    mcp_name: "demo_echo",
    description:
      "Echoes back its input unchanged, plus server version and timestamp. " +
      "Useful for testing connectivity and understanding the response envelope.",
    inputSchema: {
      type: "object",
      description: "Any JSON object — it will be echoed back verbatim.",
      additionalProperties: true,
    },
    side_effects: { kind: "read", idempotency: "server-dedupe" },
  },
  {
    urn: "urn:stoa:cap:demo.reverse@1.0.0",
    mcp_name: "demo_reverse",
    description: "Reverses a string. Demonstrates a simple transformation cap.",
    inputSchema: {
      type: "object",
      properties: {
        text: { type: "string", description: "The string to reverse." },
      },
      required: ["text"],
    },
    side_effects: { kind: "read", idempotency: "natural-key" },
  },
  {
    urn: "urn:stoa:cap:demo.sha256@1.0.0",
    mcp_name: "demo_sha256",
    description: "Computes the SHA-256 hash of a string. Returns hex-encoded.",
    inputSchema: {
      type: "object",
      properties: {
        input: { type: "string", description: "The string to hash." },
      },
      required: ["input"],
    },
    side_effects: { kind: "read", idempotency: "natural-key" },
  },
];

const CAP_BY_URN = new Map(CAPS.map((c) => [c.urn, c]));
const CAP_BY_MCP_NAME = new Map(CAPS.map((c) => [c.mcp_name, c]));

// ---------------------------------------------------------------------------
// Capability handlers (shared)
// ---------------------------------------------------------------------------

interface CapInput extends Record<string, unknown> {}
interface CapOutput extends Record<string, unknown> {}

function dispatchCap(urn: string, input: CapInput): CapOutput {
  switch (urn) {
    case "urn:stoa:cap:demo.echo@1.0.0":
      return {
        echo: input,
        server_version: SERVER_VERSION,
        served_at: new Date().toISOString(),
      };

    case "urn:stoa:cap:demo.reverse@1.0.0": {
      const text = String(input["text"] ?? "");
      return { reversed: text.split("").reverse().join(""), original: text };
    }

    case "urn:stoa:cap:demo.sha256@1.0.0": {
      const str = String(input["input"] ?? "");
      const hash =
        "sha256:0x" + createHash("sha256").update(str, "utf-8").digest("hex");
      return { hash, algorithm: "sha256", input: str };
    }

    default:
      throw new CapError("capability_not_found", `Unknown capability: ${urn}`);
  }
}

class CapError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

// ---------------------------------------------------------------------------
// Key management (same as example 04)
// ---------------------------------------------------------------------------

interface KeyPair {
  privateKey: CryptoKey;
  publicKey: CryptoKey;
  publicJwk: JWK;
  kid: string;
}

async function generateKeyPair(): Promise<KeyPair> {
  const pair = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"]
  );
  const publicJwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
  return {
    privateKey: pair.privateKey,
    publicKey: pair.publicKey,
    publicJwk: publicJwk as JWK,
    kid: "bridge-v1",
  };
}

function sha256Hex(input: string): string {
  return "sha256:0x" + createHash("sha256").update(input, "utf-8").digest("hex");
}

function canonJson(value: unknown): string {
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

async function signReceipt(
  cap: string,
  input: unknown,
  output: unknown,
  keyPair: KeyPair
): Promise<Record<string, unknown>> {
  const ts = Math.floor(Date.now() / 1000);
  const inputHash = sha256Hex(canonJson(input));
  const outputHash = sha256Hex(canonJson(output));
  const merkleRoot = sha256Hex(`${ts}:${VENDOR_DID}`);

  const payload = { cap, ts, input_hash: inputHash, output_hash: outputHash, merkle_root: merkleRoot, vendor_did: VENDOR_DID };
  const jwk = await crypto.subtle.exportKey("jwk", keyPair.privateKey);
  const key = await importJWK(jwk as JWK, "ES256");
  const sig = await new SignJWT(payload).setProtectedHeader({ alg: "ES256", kid: keyPair.kid }).sign(key);

  return {
    alg: "ES256", sig, vendor_did: VENDOR_DID, ts, cap,
    input_hash: inputHash, output_hash: outputHash,
    merkle_root: merkleRoot, merkle_proof: [], cost_actual_cents: 0,
    trace_id: `trace-${Date.now()}`,
  };
}

// ---------------------------------------------------------------------------
// MCP JSON-RPC 2.0 handler
//
// The MCP protocol is JSON-RPC 2.0 with a specific set of methods:
//   initialize        — handshake, return server info + capabilities
//   tools/list        — list available tools (caps, in MCP terms)
//   tools/call        — invoke a tool by name
//
// The same dispatchCap() function handles the actual execution.
// The only difference is the envelope shape.
// ---------------------------------------------------------------------------

interface JsonRpcRequest {
  jsonrpc: "2.0";
  id?: string | number | null;
  method: string;
  params?: unknown;
}

interface JsonRpcResponse {
  jsonrpc: "2.0";
  id?: string | number | null;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

function mcpResponse(id: string | number | null | undefined, result: unknown): JsonRpcResponse {
  return { jsonrpc: "2.0", id: id ?? null, result };
}

function mcpError(id: string | number | null | undefined, code: number, message: string): JsonRpcResponse {
  return { jsonrpc: "2.0", id: id ?? null, error: { code, message } };
}

// Convert Stoa cap definitions to MCP tool shapes
function capsToMcpTools(): unknown[] {
  return CAPS.map((cap) => ({
    name: cap.mcp_name,
    description: cap.description,
    inputSchema: cap.inputSchema,
    // Stoa extensions — MCP clients ignore unknown fields
    _stoa_urn: cap.urn,
    _stoa_side_effects: cap.side_effects,
  }));
}

async function handleMcp(
  body: JsonRpcRequest,
  _keyPair: KeyPair
): Promise<JsonRpcResponse> {
  const id = body.id;

  switch (body.method) {
    case "initialize": {
      // MCP initialize handshake — return server info and protocol version.
      // Stoa servers advertise MCP compatibility via mcp_url in stoa.json.
      return mcpResponse(id, {
        protocolVersion: "2024-11-05",
        serverInfo: { name: SERVER_NAME, version: SERVER_VERSION },
        capabilities: {
          tools: { listChanged: false },
          // Stoa extension fields — clients that understand Stoa can opt in
          // to the full envelope (receipts, cost, idempotency) via /v1/cap
          _stoa: {
            cap_endpoint: `${BASE_URL}/v1/cap`,
            discovery: `${BASE_URL}/.well-known/stoa.json`,
          },
        },
      });
    }

    case "tools/list": {
      // Return all caps as MCP tools.
      // MCP clients (Cursor, Claude Desktop, etc.) display these as
      // available tools in their UI.
      return mcpResponse(id, { tools: capsToMcpTools() });
    }

    case "tools/call": {
      const params = body.params as { name?: string; arguments?: Record<string, unknown> } | undefined;
      const toolName = params?.name;
      const toolArgs = params?.arguments ?? {};

      if (!toolName) {
        return mcpError(id, -32602, "Missing required param: name");
      }

      // Map MCP tool name back to Stoa URN
      const capDef = CAP_BY_MCP_NAME.get(toolName);
      if (!capDef) {
        return mcpError(id, -32602, `Unknown tool: ${toolName}. Available: ${[...CAP_BY_MCP_NAME.keys()].join(", ")}`);
      }

      // Dispatch using the SAME handler as the Stoa endpoint.
      // This is the key architectural point: one handler, two envelopes.
      let output: CapOutput;
      try {
        output = dispatchCap(capDef.urn, toolArgs);
      } catch (err: unknown) {
        const capErr = err instanceof CapError ? err : new CapError("internal_error", String(err));
        return mcpError(id, -32603, `${capErr.code}: ${capErr.message}`);
      }

      // MCP tools/call response wraps the output in a content array.
      // Type "text" with JSON stringified output is the conventional format.
      return mcpResponse(id, {
        content: [
          {
            type: "text",
            text: JSON.stringify(output, null, 2),
          },
        ],
        // Stoa extension: receipt + cost (ignored by MCP clients that don't know Stoa)
        _stoa_urn: capDef.urn,
        _stoa_cost_cents: 0,
      });
    }

    // MCP ping — some clients send this as a keepalive
    case "ping":
      return mcpResponse(id, {});

    default:
      return mcpError(id, -32601, `Method not found: ${body.method}`);
  }
}

// ---------------------------------------------------------------------------
// Stoa /v1/cap handler
// ---------------------------------------------------------------------------

interface StoaEnvelope {
  stoa: "1";
  cap: string;
  input: CapInput;
  idem?: string;
  budget?: { ceiling_cents?: number };
  trace?: { plan?: string; step?: string | number };
}

async function handleStoaCap(
  envelope: StoaEnvelope,
  keyPair: KeyPair
): Promise<Record<string, unknown>> {
  if (envelope.stoa !== "1") {
    return stoaError("unsupported_version", `Unsupported Stoa version: ${String(envelope.stoa)}`, "fix-input-and-retry");
  }

  if (!CAP_BY_URN.has(envelope.cap)) {
    return stoaError("capability_not_found", `Unknown capability: ${envelope.cap}`, "compose-different-capabilities");
  }

  let output: CapOutput;
  try {
    output = dispatchCap(envelope.cap, envelope.input);
  } catch (err: unknown) {
    const capErr = err instanceof CapError ? err : new CapError("internal_error", String(err));
    return stoaError(capErr.code, capErr.message, "fix-input-and-retry");
  }

  const receipt = await signReceipt(envelope.cap, envelope.input, output, keyPair);

  return {
    stoa: "1",
    status: "ok",
    output,
    receipt,
    cost: { actual_cents: 0, breakdown: [{ kind: "demo.free", amount_cents: 0 }] },
  };
}

function stoaError(code: string, message: string, hint?: string): Record<string, unknown> {
  return {
    stoa: "1",
    status: "error",
    error: { code, message, ...(hint ? { remediation: { hint } } : {}) },
  };
}

// ---------------------------------------------------------------------------
// HTTP plumbing
// ---------------------------------------------------------------------------

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString("utf-8");
}

function jsonResp(res: ServerResponse, statusCode: number, body: unknown): void {
  res.writeHead(statusCode, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  });
  res.end(JSON.stringify(body, null, 2));
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  const keyPair = await generateKeyPair();

  const jwks = {
    keys: [{ ...keyPair.publicJwk, kid: keyPair.kid, use: "sig", alg: "ES256", d: undefined }],
  };

  const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    const url = req.url ?? "/";
    const method = req.method ?? "GET";

    if (method === "OPTIONS") {
      res.writeHead(204, { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type, Authorization", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" });
      return res.end();
    }

    // ---- Static endpoints ----

    if (url === "/.well-known/stoa.json" && method === "GET") {
      return jsonResp(res, 200, {
        spec_version: "stoa-0.1",
        vendor: { name: SERVER_NAME, homepage: BASE_URL },
        manifest_url: `${BASE_URL}/v1/manifest`,
        mcp_url: `${BASE_URL}/mcp`,
        auth: { kinds: ["none"] },
        conformance: { level: "L1" },
        capabilities: CAPS.map((c) => ({
          id: c.mcp_name,
          urn: c.urn,
          summary: c.description,
          side_effects: c.side_effects,
        })),
      });
    }

    if (url === "/.well-known/stoa-edge/keys.json" && method === "GET") {
      return jsonResp(res, 200, jwks);
    }

    if (url === "/.well-known/did.json" && method === "GET") {
      return jsonResp(res, 200, {
        "@context": ["https://www.w3.org/ns/did/v1"],
        id: VENDOR_DID,
        verificationMethod: [{ id: `${VENDOR_DID}#${keyPair.kid}`, type: "JsonWebKey2020", controller: VENDOR_DID, publicKeyJwk: keyPair.publicJwk }],
        assertionMethod: [`${VENDOR_DID}#${keyPair.kid}`],
      });
    }

    if (url === "/v1/manifest" && method === "GET") {
      return jsonResp(res, 200, {
        spec_version: "stoa-0.1",
        vendor: VENDOR_DID,
        capabilities: CAPS.map((c) => ({
          id: c.mcp_name,
          urn: c.urn,
          summary: c.description,
          inputs: c.inputSchema,
          side_effects: c.side_effects,
          errors: [
            { code: "parse_error", remediation: "fix-input-and-retry" },
            { code: "capability_not_found", remediation: "compose-different-capabilities" },
          ],
        })),
      });
    }

    // ---- MCP endpoint ----
    //
    // Accepts MCP JSON-RPC 2.0. Any MCP-compatible client (Cursor, Claude Desktop,
    // Cline, Continue, Zed, Aider, Smithery, Composio, etc.) can connect here.
    // The client sends:
    //   POST /mcp  { "jsonrpc": "2.0", "method": "initialize", "params": {...}, "id": 1 }
    //
    // This is the back-compat story: Stoa servers speak MCP at the wire for free.
    // Stoa-aware clients get full receipts + cost + idempotency via /v1/cap.
    // MCP clients get the same underlying capability without any of that.

    if (url === "/mcp" && method === "POST") {
      let body: string;
      try {
        body = await readBody(req);
      } catch {
        return jsonResp(res, 400, mcpError(null, -32700, "Could not read request body"));
      }

      let rpcReq: JsonRpcRequest;
      try {
        rpcReq = JSON.parse(body) as JsonRpcRequest;
      } catch {
        return jsonResp(res, 400, mcpError(null, -32700, "Invalid JSON"));
      }

      if (rpcReq.jsonrpc !== "2.0") {
        return jsonResp(res, 400, mcpError(rpcReq.id, -32600, "Expected jsonrpc: '2.0'"));
      }

      const response = await handleMcp(rpcReq, keyPair);
      return jsonResp(res, 200, response);
    }

    // ---- Stoa /v1/cap endpoint ----

    if (url === "/v1/cap" && method === "POST") {
      let body: string;
      try {
        body = await readBody(req);
      } catch {
        return jsonResp(res, 400, stoaError("parse_error", "Could not read request body"));
      }

      let envelope: StoaEnvelope;
      try {
        envelope = JSON.parse(body) as StoaEnvelope;
      } catch {
        return jsonResp(res, 400, stoaError("parse_error", "Invalid JSON"));
      }

      const response = await handleStoaCap(envelope, keyPair);
      const statusCode = response["status"] === "error" ? 400 : 200;
      return jsonResp(res, statusCode, response);
    }

    if (url === "/health" && method === "GET") {
      return jsonResp(res, 200, { status: "ok", stoa: true, mcp: true });
    }

    return jsonResp(res, 404, stoaError("not_found", `No handler for ${method} ${url}`));
  });

  server.listen(PORT, HOST, () => {
    console.log(`\n${SERVER_NAME} running at ${BASE_URL}`);
    console.log("");
    console.log("Stoa endpoints:");
    console.log(`  GET  ${BASE_URL}/.well-known/stoa.json`);
    console.log(`  GET  ${BASE_URL}/.well-known/stoa-edge/keys.json`);
    console.log(`  POST ${BASE_URL}/v1/cap`);
    console.log("");
    console.log("MCP endpoint (for Cursor / Claude Desktop / etc.):");
    console.log(`  POST ${BASE_URL}/mcp`);
    console.log("");
    console.log("Caps:");
    for (const cap of CAPS) {
      console.log(`  ${cap.urn}`);
      console.log(`     MCP name: ${cap.mcp_name}`);
    }
    console.log("");
    console.log("To connect from Cursor:");
    console.log(`  Add MCP server: ${BASE_URL}/mcp`);
    console.log("");
    console.log("Test MCP directly:");
    console.log(`  curl -s -X POST ${BASE_URL}/mcp \\`);
    console.log('       -H "Content-Type: application/json" \\');
    console.log('       -d \'{"jsonrpc":"2.0","method":"initialize","params":{"protocolVersion":"2024-11-05","clientInfo":{"name":"test","version":"1.0"}},"id":1}\' | jq .');
    console.log("");
    console.log("Test Stoa directly:");
    console.log(`  curl -s -X POST ${BASE_URL}/v1/cap \\`);
    console.log('       -H "Content-Type: application/json" \\');
    console.log('       -d \'{"stoa":"1","cap":"urn:stoa:cap:demo.echo@1.0.0","input":{"hello":"world"}}\' | jq .');
  });
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
