/**
 * client.test.ts — Stoa/1 client wrapper envelope shape tests.
 *
 * Verifies that callCap constructs the correct Stoa/1 request envelope and
 * sends it to the right URL with the right headers.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { CapabilityEntry } from "../src/lib/types.js";

// ---------------------------------------------------------------------------
// Mock fetch
// ---------------------------------------------------------------------------

function makeOkResponse(body: unknown) {
  return {
    ok: true,
    status: 200,
    headers: { get: (_: string) => "application/json" },
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as unknown as Response;
}

function makeErrorResponse(status: number, body: unknown) {
  return {
    ok: false,
    status,
    headers: { get: (_: string) => "application/json" },
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as unknown as Response;
}

const mockStoaResponse = {
  stoa: "1",
  status: "ok",
  receipt: {
    alg: "ES256",
    sig: "a.b.c",
    vendor_did: "did:web:test.example.com",
    ts: 1700000000,
    input_hash: "sha256:aaa",
    output_hash: "sha256:bbb",
  },
  output: { id: "contact-123" },
};

// ---------------------------------------------------------------------------
// Cap fixture
// ---------------------------------------------------------------------------

function makeCap(): CapabilityEntry {
  return {
    id: "contacts.create",
    urn: "urn:stoa:cap:contacts.create@1.0.0",
    summary: "Create a contact",
    side_effects: { kind: "create", idempotency: "client-key" },
    inputs: {
      type: "object",
      properties: {
        email: { type: "string" },
      },
      required: ["email"],
    },
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("callCap — envelope shape", () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  let origFetch: typeof globalThis.fetch;

  beforeEach(() => {
    origFetch = globalThis.fetch;
    fetchMock = vi.fn().mockResolvedValue(makeOkResponse(mockStoaResponse));
    globalThis.fetch = fetchMock;
  });

  afterEach(() => {
    globalThis.fetch = origFetch;
  });

  it("sends POST to the correct endpoint URL", async () => {
    const { callCap } = await import("../src/lib/client.js");
    await callCap({
      endpoint: "https://example.com/v1/cap",
      cap: makeCap(),
      input: { email: "test@test.com" },
    });
    expect(fetchMock).toHaveBeenCalledOnce();
    const [url] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://example.com/v1/cap");
  });

  it("uses POST method", async () => {
    const { callCap } = await import("../src/lib/client.js");
    await callCap({
      endpoint: "https://example.com/v1/cap",
      cap: makeCap(),
      input: { email: "a@b.com" },
    });
    const [, opts] = fetchMock.mock.calls[0]!;
    expect((opts as RequestInit).method).toBe("POST");
  });

  it("sends Content-Type: application/json", async () => {
    const { callCap } = await import("../src/lib/client.js");
    await callCap({
      endpoint: "https://example.com/v1/cap",
      cap: makeCap(),
      input: {},
    });
    const [, opts] = fetchMock.mock.calls[0]!;
    expect((opts as RequestInit & { headers: Record<string, string> }).headers["Content-Type"]).toBe(
      "application/json"
    );
  });

  it("envelope has stoa: '1'", async () => {
    const { callCap } = await import("../src/lib/client.js");
    await callCap({
      endpoint: "https://example.com/v1/cap",
      cap: makeCap(),
      input: { email: "x@x.com" },
    });
    const [, opts] = fetchMock.mock.calls[0]!;
    const body = JSON.parse((opts as RequestInit).body as string);
    expect(body.stoa).toBe("1");
  });

  it("envelope.cap matches cap.urn", async () => {
    const { callCap } = await import("../src/lib/client.js");
    await callCap({
      endpoint: "https://example.com/v1/cap",
      cap: makeCap(),
      input: {},
    });
    const [, opts] = fetchMock.mock.calls[0]!;
    const body = JSON.parse((opts as RequestInit).body as string);
    expect(body.cap).toBe("urn:stoa:cap:contacts.create@1.0.0");
  });

  it("envelope.input contains the supplied input", async () => {
    const { callCap } = await import("../src/lib/client.js");
    await callCap({
      endpoint: "https://example.com/v1/cap",
      cap: makeCap(),
      input: { email: "hello@world.com", extra: 42 },
    });
    const [, opts] = fetchMock.mock.calls[0]!;
    const body = JSON.parse((opts as RequestInit).body as string);
    expect(body.input).toEqual({ email: "hello@world.com", extra: 42 });
  });

  it("envelope.idem is a non-empty string", async () => {
    const { callCap } = await import("../src/lib/client.js");
    await callCap({
      endpoint: "https://example.com/v1/cap",
      cap: makeCap(),
      input: {},
    });
    const [, opts] = fetchMock.mock.calls[0]!;
    const body = JSON.parse((opts as RequestInit).body as string);
    expect(typeof body.idem).toBe("string");
    expect(body.idem.length).toBeGreaterThan(0);
  });

  it("uses a supplied idemKey when provided", async () => {
    const { callCap } = await import("../src/lib/client.js");
    await callCap({
      endpoint: "https://example.com/v1/cap",
      cap: makeCap(),
      input: {},
      idemKey: "my-key-001",
    });
    const [, opts] = fetchMock.mock.calls[0]!;
    const body = JSON.parse((opts as RequestInit).body as string);
    expect(body.idem).toBe("my-key-001");
  });

  it("returns the response from the server", async () => {
    const { callCap } = await import("../src/lib/client.js");
    const result = await callCap({
      endpoint: "https://example.com/v1/cap",
      cap: makeCap(),
      input: {},
    });
    expect(result.response).toEqual(mockStoaResponse);
  });

  it("returns a positive durationMs", async () => {
    const { callCap } = await import("../src/lib/client.js");
    const result = await callCap({
      endpoint: "https://example.com/v1/cap",
      cap: makeCap(),
      input: {},
    });
    expect(result.durationMs).toBeGreaterThanOrEqual(0);
  });

  it("sends Authorization header when agentJwt is supplied", async () => {
    const { callCap } = await import("../src/lib/client.js");
    await callCap({
      endpoint: "https://example.com/v1/cap",
      cap: makeCap(),
      input: {},
      agentJwt: "test-jwt-token",
    });
    const [, opts] = fetchMock.mock.calls[0]!;
    const headers = (opts as RequestInit & { headers: Record<string, string> }).headers;
    expect(headers["Authorization"]).toBe("Bearer test-jwt-token");
  });

  it("falls back to urn:stoa:cap:<id> when cap.urn is absent", async () => {
    const { callCap } = await import("../src/lib/client.js");
    const cap = makeCap();
    delete (cap as { urn?: string }).urn;
    await callCap({
      endpoint: "https://example.com/v1/cap",
      cap,
      input: {},
    });
    const [, opts] = fetchMock.mock.calls[0]!;
    const body = JSON.parse((opts as RequestInit).body as string);
    expect(body.cap).toBe("urn:stoa:cap:contacts.create");
  });
});
