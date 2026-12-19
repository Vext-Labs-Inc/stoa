/**
 * Minimal Stoa-conformant server used by the conformance self-test.
 *
 * Implements the minimum required for L2 conformance:
 *   L0 — discovery document at /.well-known/stoa.json
 *   L1 — typed I/O + side_effects declared in manifest
 *   L2 — idempotency declarations + typed error envelopes with remediation
 *
 * The server is intentionally kept small so the self-test example focuses
 * on the conformance runner rather than server implementation.
 * See examples/04-build-a-cap-server/ for a fully annotated server.
 */

import { createServer, type Server, type IncomingMessage, type ServerResponse } from "node:http";
import { createHash, webcrypto as crypto } from "node:crypto";
import { SignJWT, importJWK, type JWK } from "jose";

export interface StoaServerOptions {
  port: number;
  vendorDid?: string;
  /** Intentionally break discovery to test L0 failures */
  breakDiscovery?: boolean;
  /** Intentionally omit side_effects to test L1 failures */
  omitSideEffects?: boolean;
  /** Intentionally return non-Stoa error envelopes to test L2 failures */
  breakErrorEnvelope?: boolean;
}

export interface StoaServerInstance {
  server: Server;
  baseUrl: string;
  close(): Promise<void>;
}

export async function createStoaServer(
  opts: StoaServerOptions
): Promise<StoaServerInstance> {
  const { port } = opts;
  const baseUrl = `http://localhost:${port}`;
  const vendorDid = opts.vendorDid ?? "did:web:localhost";

  // Generate ephemeral signing key
  const pair = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"]
  );
  const publicJwk = (await crypto.subtle.exportKey("jwk", pair.publicKey)) as JWK;
  const privateJwkRaw = (await crypto.subtle.exportKey("jwk", pair.privateKey)) as JWK;
  const kid = "self-test-v1";

  function sha256hex(s: string): string {
    return "sha256:0x" + createHash("sha256").update(s, "utf-8").digest("hex");
  }

  function canon(v: unknown): string {
    return JSON.stringify(v, (_k, x: unknown) => {
      if (x !== null && typeof x === "object" && !Array.isArray(x)) {
        return Object.fromEntries(Object.entries(x as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)));
      }
      return x;
    });
  }

  async function mkReceipt(capUrn: string, input: unknown, output: unknown): Promise<Record<string, unknown>> {
    const ts = Math.floor(Date.now() / 1000);
    const payload = { cap: capUrn, ts, input_hash: sha256hex(canon(input)), output_hash: sha256hex(canon(output)), merkle_root: sha256hex(`${ts}:${vendorDid}`), vendor_did: vendorDid };
    const joseKey = await importJWK(privateJwkRaw, "ES256");
    const sig = await new SignJWT(payload).setProtectedHeader({ alg: "ES256", kid }).sign(joseKey);
    return { alg: "ES256", sig, vendor_did: vendorDid, ts, cap: capUrn, input_hash: payload["input_hash"], output_hash: payload["output_hash"], merkle_root: payload["merkle_root"], merkle_proof: [], cost_actual_cents: 0, trace_id: `trace-${ts}` };
  }

  async function readBody(req: IncomingMessage): Promise<string> {
    const c: Buffer[] = [];
    for await (const ch of req) c.push(ch as Buffer);
    return Buffer.concat(c).toString("utf-8");
  }

  function j(res: ServerResponse, code: number, body: unknown): void {
    res.writeHead(code, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" });
    res.end(JSON.stringify(body, null, 2));
  }

  const CAP_URN = "urn:stoa:cap:demo.echo@1.0.0";

  const sideEffectsBlock = opts.omitSideEffects
    ? undefined
    : { kind: "read", idempotency: "server-dedupe" };

  const discoveryDoc = opts.breakDiscovery
    ? { broken: true } // intentionally invalid — will fail L0
    : {
        spec_version: "stoa-0.1",
        vendor: { name: "Self-Test Server", homepage: baseUrl },
        manifest_url: `${baseUrl}/v1/manifest`,
        auth: { kinds: ["none"] },
        conformance: { level: "L2" },
        capabilities: [{ id: "demo.echo", urn: CAP_URN, summary: "Echo cap", side_effects: sideEffectsBlock }],
      };

  const manifest = {
    spec_version: "stoa-0.1",
    vendor: vendorDid,
    capabilities: [
      {
        id: "demo.echo",
        urn: CAP_URN,
        summary: "Echoes back its input. Side effects: none (read-only).",
        inputs: { type: "object", additionalProperties: true },
        outputs: { type: "object", properties: { echo: { type: "object" }, served_at: { type: "string" } } },
        side_effects: sideEffectsBlock,
        errors: [
          { code: "parse_error", remediation: "fix-input-and-retry" },
          { code: "capability_not_found", remediation: "compose-different-capabilities" },
        ],
      },
    ],
  };

  const httpServer = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    const url = req.url ?? "/";
    const method = req.method ?? "GET";

    if (method === "OPTIONS") { res.writeHead(204, { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET,POST,OPTIONS" }); return res.end(); }

    if (url === "/.well-known/stoa.json" && method === "GET") return j(res, 200, discoveryDoc);
    if (url === "/.well-known/stoa-edge/keys.json" && method === "GET") return j(res, 200, { keys: [{ ...publicJwk, kid, use: "sig", alg: "ES256", d: undefined }] });
    if (url === "/.well-known/did.json" && method === "GET") return j(res, 200, { "@context": ["https://www.w3.org/ns/did/v1"], id: vendorDid, verificationMethod: [{ id: `${vendorDid}#${kid}`, type: "JsonWebKey2020", controller: vendorDid, publicKeyJwk: publicJwk }], assertionMethod: [`${vendorDid}#${kid}`] });
    if (url === "/v1/manifest" && method === "GET") return j(res, 200, manifest);
    if (url === "/health" && method === "GET") return j(res, 200, { status: "ok" });

    if (url === "/v1/cap" && method === "POST") {
      let body: string;
      try { body = await readBody(req); } catch { return j(res, 400, { stoa: "1", status: "error", error: { code: "parse_error", message: "Cannot read body", remediation: { hint: "fix-input-and-retry" } } }); }

      let env: { stoa?: string; cap?: string; input?: Record<string, unknown>; idem?: string };
      try { env = JSON.parse(body) as typeof env; } catch { return j(res, 400, { stoa: "1", status: "error", error: { code: "parse_error", message: "Invalid JSON", remediation: { hint: "fix-input-and-retry" } } }); }

      if (env.stoa !== "1") {
        if (opts.breakErrorEnvelope) {
          // Intentionally broken — returns non-Stoa envelope (will fail L2)
          return j(res, 400, { error: "bad request", code: 400 });
        }
        return j(res, 400, { stoa: "1", status: "error", error: { code: "unsupported_version", message: `Expected stoa:"1", got "${String(env.stoa)}"`, remediation: { hint: "fix-input-and-retry" } } });
      }

      if (!env.cap || env.cap !== CAP_URN) {
        return j(res, 404, { stoa: "1", status: "error", error: { code: "capability_not_found", message: `Unknown cap: ${String(env.cap)}`, remediation: { hint: "compose-different-capabilities" } } });
      }

      const output = { echo: env.input ?? {}, served_at: new Date().toISOString() };
      const receipt = await mkReceipt(CAP_URN, env.input ?? {}, output);
      return j(res, 200, { stoa: "1", status: "ok", output, receipt, cost: { actual_cents: 0, breakdown: [{ kind: "demo.echo.free", amount_cents: 0 }] } });
    }

    return j(res, 404, { stoa: "1", status: "error", error: { code: "not_found", message: `No handler for ${method} ${url}` } });
  });

  await new Promise<void>((resolve) => httpServer.listen(port, "127.0.0.1", resolve));

  return {
    server: httpServer,
    baseUrl,
    close: () => new Promise<void>((resolve, reject) => httpServer.close((err) => err ? reject(err) : resolve())),
  };
}
