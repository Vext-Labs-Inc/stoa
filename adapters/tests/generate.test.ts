/**
 * adapters/tests/generate.test.ts
 *
 * Round-trip test: a tiny OpenAPI 3.x fragment → generator → CapabilityNode.
 * Validates that every emitted node passes the Zod schema.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { generateFromOpenAPI } from "../src/generate.js";
import { CapabilityNodeSchema } from "../src/types.js";

// ---------------------------------------------------------------------------
// Minimal OpenAPI 3.x fragment used for round-trip testing
// ---------------------------------------------------------------------------
const TINY_OPENAPI = {
  openapi: "3.0.3",
  info: { title: "Test Vendor", version: "2.0.0" },
  servers: [{ url: "https://api.testvendor.example" }],
  paths: {
    "/items": {
      get: {
        operationId: "listItems",
        summary: "List all items",
        tags: ["items"],
        parameters: [
          { name: "limit", in: "query", schema: { type: "integer" } },
          { name: "cursor", in: "query", schema: { type: "string" } },
        ],
        responses: {
          "200": {
            description: "Success",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: { items: { type: "array" }, next_cursor: { type: "string" } },
                },
              },
            },
          },
        },
      },
      post: {
        operationId: "createItem",
        summary: "Create an item",
        tags: ["items"],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: { name: { type: "string" }, value: { type: "number" } },
                required: ["name"],
              },
            },
          },
        },
        responses: {
          "201": {
            description: "Created",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: { id: { type: "string" }, name: { type: "string" } },
                },
              },
            },
          },
        },
      },
    },
    "/items/{id}": {
      get: {
        operationId: "getItem",
        summary: "Get an item by ID",
        tags: ["items"],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: {
          "200": { description: "Success" },
          "404": { description: "Not found" },
        },
      },
      patch: {
        operationId: "updateItem",
        summary: "Update an item",
        tags: ["items"],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        requestBody: {
          content: {
            "application/json": {
              schema: { type: "object", properties: { name: { type: "string" } } },
            },
          },
        },
        responses: { "200": { description: "Updated" } },
      },
      delete: {
        operationId: "deleteItem",
        summary: "Delete an item",
        tags: ["items"],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "204": { description: "Deleted" } },
      },
    },
  },
};

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("generateFromOpenAPI", () => {
  it("emits cap nodes for every non-deprecated operation", () => {
    const { caps, warnings } = generateFromOpenAPI(
      TINY_OPENAPI,
      "testvendor",
      "did:web:testvendor.example",
      ["US", "EU"]
    );
    // 5 operations: GET /items, POST /items, GET /items/{id}, PATCH /items/{id}, DELETE /items/{id}
    expect(caps.length).toBe(5);
    expect(warnings).toHaveLength(0);
  });

  it("all emitted cap nodes pass CapabilityNodeSchema", () => {
    const { caps } = generateFromOpenAPI(
      TINY_OPENAPI,
      "testvendor",
      "did:web:testvendor.example",
      ["US", "EU"]
    );
    for (const cap of caps) {
      const result = CapabilityNodeSchema.safeParse(cap);
      if (!result.success) {
        console.error(
          `Cap ${cap.urn} failed:`,
          result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`)
        );
      }
      expect(result.success).toBe(true);
    }
  });

  it("assigns correct side_effect_kind per HTTP method", () => {
    const { caps } = generateFromOpenAPI(
      TINY_OPENAPI,
      "testvendor",
      "did:web:testvendor.example",
      ["US"]
    );
    const byUrn = Object.fromEntries(caps.map((c) => [c.urn, c]));

    // GET /items → list → read
    const listCap = caps.find((c) => c.urn.includes("list"));
    expect(listCap?.side_effect_kind).toBe("read");

    // POST /items → create
    const createCap = caps.find((c) => c.urn.includes("create"));
    expect(createCap?.side_effect_kind).toBe("create");

    // PATCH → update
    const updateCap = caps.find((c) => c.urn.includes("update"));
    expect(updateCap?.side_effect_kind).toBe("update");

    // DELETE → delete
    const deleteCap = caps.find((c) => c.urn.includes("delete"));
    expect(deleteCap?.side_effect_kind).toBe("delete");
  });

  it("URNs follow urn:stoa:cap:<vendor>.<resource>.<action>@<semver> pattern", () => {
    const { caps } = generateFromOpenAPI(
      TINY_OPENAPI,
      "testvendor",
      "did:web:testvendor.example",
      ["US"]
    );
    const urnPattern = /^urn:stoa:cap:[a-z0-9]+(\.[a-z0-9_-]+){1,4}@\d+\.\d+\.\d+$/;
    for (const cap of caps) {
      expect(cap.urn).toMatch(urnPattern);
    }
  });

  it("create cap gets a compensation URN pointing to the delete cap", () => {
    const { caps } = generateFromOpenAPI(
      TINY_OPENAPI,
      "testvendor",
      "did:web:testvendor.example",
      ["US"]
    );
    const createCap = caps.find((c) => c.side_effect_kind === "create");
    const deleteCap = caps.find((c) => c.side_effect_kind === "delete");
    // If both exist, create cap should have compensation = delete URN
    if (createCap && deleteCap) {
      expect(createCap.compensation).toBe(deleteCap.urn);
    }
  });

  it("read caps get server-dedupe idempotency", () => {
    const { caps } = generateFromOpenAPI(
      TINY_OPENAPI,
      "testvendor",
      "did:web:testvendor.example",
      ["US"]
    );
    const readCaps = caps.filter((c) => c.side_effect_kind === "read");
    expect(readCaps.length).toBeGreaterThan(0);
    for (const c of readCaps) {
      expect(c.idempotency).toBe("server-dedupe");
    }
  });

  it("all caps have a 768-d embedding vector", () => {
    const { caps } = generateFromOpenAPI(
      TINY_OPENAPI,
      "testvendor",
      "did:web:testvendor.example",
      ["US"]
    );
    for (const cap of caps) {
      expect(cap.embedding).toHaveLength(768);
      expect(typeof cap.embedding[0]).toBe("number");
    }
  });

  it("op limit is respected", () => {
    const { caps } = generateFromOpenAPI(
      TINY_OPENAPI,
      "testvendor",
      "did:web:testvendor.example",
      ["US"],
      undefined,
      2 // limit to 2
    );
    expect(caps.length).toBeLessThanOrEqual(2);
  });

  it("scopes follow <vendor>:<resource>:<action> pattern", () => {
    const { caps } = generateFromOpenAPI(
      TINY_OPENAPI,
      "testvendor",
      "did:web:testvendor.example",
      ["US"]
    );
    for (const cap of caps) {
      expect(cap.scopes_required.length).toBeGreaterThan(0);
      for (const scope of cap.scopes_required) {
        expect(scope).toMatch(/^[a-z0-9-]+:[a-z0-9_-]+:[a-z0-9_-]+$/);
      }
    }
  });

  it("all caps carry the Vext attestation", () => {
    const { caps } = generateFromOpenAPI(
      TINY_OPENAPI,
      "testvendor",
      "did:web:testvendor.example",
      ["US"]
    );
    for (const cap of caps) {
      expect(cap.attestations).toHaveLength(1);
      expect(cap.attestations[0].by).toBe("did:web:vext.ai");
      expect(cap.attestations[0].kind).toBe("third-party:vext.ai");
    }
  });
});

// ---------------------------------------------------------------------------
// generate() integration: writes files to a temp dir
// ---------------------------------------------------------------------------

describe("generate() — file output", () => {
  let tmpDir: string;

  beforeAll(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "stoa-test-"));
  });

  afterAll(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("emits manifest.json, caps/, handler.ts, README.md for hand-curated caps", async () => {
    const { generate, generateFromOpenAPI } = await import("../src/generate.js");

    // Build a small set of hand-curated caps via the OpenAPI generator
    const { caps } = generateFromOpenAPI(
      TINY_OPENAPI,
      "filetest",
      "did:web:filetest.example",
      ["US"]
    );

    await generate({
      vendorSlug: "filetest",
      vendorName: "File Test Vendor",
      vendorDid: "did:web:filetest.example",
      vendorBaseUrl: "https://api.filetest.example",
      privacyZones: ["US"],
      outDir: tmpDir,
      handCurated: caps,
    });

    const vendorDir = path.join(tmpDir, "filetest");
    expect(fs.existsSync(path.join(vendorDir, "manifest.json"))).toBe(true);
    expect(fs.existsSync(path.join(vendorDir, "handler.ts"))).toBe(true);
    expect(fs.existsSync(path.join(vendorDir, "README.md"))).toBe(true);

    // Caps dir should exist and have the right number of files
    const capsDir = path.join(vendorDir, "caps");
    expect(fs.existsSync(capsDir)).toBe(true);
    const capFiles = fs.readdirSync(capsDir).filter((f) => f.endsWith(".json"));
    expect(capFiles.length).toBe(caps.length);
  });

  it("manifest.json has correct spec_version and vendor fields", async () => {
    const vendorDir = path.join(tmpDir, "filetest");
    const manifest = JSON.parse(
      fs.readFileSync(path.join(vendorDir, "manifest.json"), "utf8")
    );
    expect(manifest.spec_version).toBe("stoa-0.1");
    expect(manifest.vendor.slug).toBe("filetest");
    expect(manifest.attestation_kind).toBe("third-party:vext.ai");
  });
});
