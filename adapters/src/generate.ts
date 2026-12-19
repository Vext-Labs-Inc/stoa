/**
 * adapters/src/generate.ts
 *
 * Core generator: fetches an OpenAPI 3.x spec and emits a full Stoa adapter
 * (manifest.json, per-cap JSON nodes, handler.ts stub, README.md).
 *
 * Mirrors the converter logic from marketing/api/_lib/openapi_to_stoa.ts
 * and extends it with the graph CapabilityNode shape.
 */

import fs from "node:fs";
import path from "node:path";
import {
  AdapterManifest,
  AdapterCapability,
  CapabilityNode,
  CapabilityNodeSchema,
  STOA_RESERVED_ERRORS,
  GeneratorResult,
} from "./types.js";
import { deterministicEmbedding } from "./embed.js";

// ---------------------------------------------------------------------------
// OpenAPI shape (minimal — we only use what we need)
// ---------------------------------------------------------------------------

interface OpenAPIOperation {
  operationId?: string;
  summary?: string;
  description?: string;
  tags?: string[];
  parameters?: Array<{
    name: string;
    in: string;
    required?: boolean;
    schema?: unknown;
    description?: string;
  }>;
  requestBody?: {
    content?: Record<string, { schema?: unknown }>;
    required?: boolean;
  };
  responses?: Record<
    string,
    { description?: string; content?: Record<string, { schema?: unknown }> }
  >;
  security?: Array<Record<string, string[]>>;
  deprecated?: boolean;
}

interface OpenAPIDoc {
  openapi?: string;
  swagger?: string;
  info?: { title?: string; description?: string; version?: string };
  servers?: Array<{ url: string }>;
  paths?: Record<string, Record<string, OpenAPIOperation>>;
  components?: {
    schemas?: Record<string, unknown>;
    securitySchemes?: Record<string, unknown>;
  };
}

const HTTP_METHODS = [
  "get",
  "post",
  "put",
  "patch",
  "delete",
  "head",
  "options",
] as const;
type HttpMethod = (typeof HTTP_METHODS)[number];

// ---------------------------------------------------------------------------
// Price heuristics (TODO: these are estimates, wire up a real price oracle)
// ---------------------------------------------------------------------------
const PRICE_BY_KIND: Record<string, number> = {
  read: 1,    // $0.01 / req
  create: 5,  // $0.05 / req
  update: 10, // $0.10 / req
  delete: 10, // $0.10 / req
  action: 10, // $0.10 / req
  query: 1,
};

// ---------------------------------------------------------------------------
// URN builder
// ---------------------------------------------------------------------------
function buildUrn(
  vendorSlug: string,
  resource: string,
  verb: string,
  version = "1.0.0"
): string {
  const r = resource
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  const v = verb
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return `urn:stoa:cap:${vendorSlug}.${r}.${v}@${version}`;
}

// ---------------------------------------------------------------------------
// Side-effect inference
// ---------------------------------------------------------------------------
function inferSideEffectKind(
  method: string,
  path: string
): AdapterCapability["side_effect_kind"] {
  switch (method.toLowerCase()) {
    case "get":
    case "head":
    case "options":
      return path.includes("{") || path.endsWith("/search")
        ? "read"
        : "read";
    case "post":
      return path.endsWith("/search") || path.endsWith("/query")
        ? "query"
        : "create";
    case "put":
    case "patch":
      return "update";
    case "delete":
      return "delete";
    default:
      return "action";
  }
}

function inferSideEffectClass(
  vendorSlug: string,
  method: string,
  resource: string
): string {
  const m = method.toLowerCase();
  if (m === "get" || m === "head" || m === "options") return "read.query";
  if (m === "delete") return `external.${vendorSlug}.delete`;
  if (m === "post")
    return `external.${vendorSlug}.${resource.toLowerCase().replace(/\s+/g, "_")}`;
  return `external.${vendorSlug}.write`;
}

// ---------------------------------------------------------------------------
// Resource name from path
// ---------------------------------------------------------------------------
function resourceFromPath(path: string): string {
  // Take the last non-parameter segment of the path
  const segments = path.split("/").filter(Boolean);
  const clean = segments.filter((s) => !s.startsWith("{"));
  return clean[clean.length - 1] ?? segments[segments.length - 1] ?? "resource";
}

// ---------------------------------------------------------------------------
// Verb from method
// ---------------------------------------------------------------------------
function verbFromMethod(method: string, path: string, op: OpenAPIOperation): string {
  // Use operationId if available for better naming
  if (op.operationId) {
    // The FIRST word of a camelCase/snake_case operationId is typically the verb
    // e.g. "listItems" → "list", "createItem" → "create", "getItemById" → "get"
    // Fall back to HTTP-method-based inference if the first word is too generic.
    const id = op.operationId.replace(/([A-Z])/g, "_$1").toLowerCase().replace(/^_/, "");
    const parts = id.split(/[_.-]+/).filter(Boolean);
    const firstWord = parts[0] ?? "";
    const KNOWN_VERBS = new Set([
      "list","get","create","update","patch","delete","remove","search","find",
      "fetch","post","put","send","upload","download","export","import","publish",
      "archive","restore","activate","deactivate","merge","cancel","complete",
      "approve","reject","submit","close","open","lock","unlock","enable","disable",
    ]);
    if (KNOWN_VERBS.has(firstWord)) {
      return firstWord;
    }
    // Not a known verb — fall through to HTTP method inference
  }
  // Infer from HTTP method
  switch (method.toLowerCase()) {
    case "get":
      return path.includes("{") ? "get" : "list";
    case "post":
      return path.endsWith("/search") || path.endsWith("/query")
        ? "search"
        : "create";
    case "put":
    case "patch":
      return "update";
    case "delete":
      return "delete";
    default:
      return method.toLowerCase();
  }
}

// ---------------------------------------------------------------------------
// Scope derivation
// ---------------------------------------------------------------------------
function buildScope(
  vendorSlug: string,
  resource: string,
  verb: string
): string {
  const action =
    ["get", "list", "search", "read"].includes(verb) ? "read" : verb;
  return `${vendorSlug}:${resource}:${action}`;
}

// ---------------------------------------------------------------------------
// Schema placeholder URL
// ---------------------------------------------------------------------------
function schemaUrl(vendorSlug: string, capSlug: string, dir: "input" | "output"): string {
  // TODO: these don't resolve yet — stub URLs until schemas are published
  return `https://stoa.tryvext.com/specs/${vendorSlug}/${capSlug}/${dir}.json`;
}

// ---------------------------------------------------------------------------
// Default reliability (new adapter — no measured data yet)
// ---------------------------------------------------------------------------
function defaultReliability() {
  return {
    window_24h: 0.99,
    p50_latency_ms: 120,
    p95_latency_ms: 400,
    p99_latency_ms: 800,
    samples: 0,
  };
}

// ---------------------------------------------------------------------------
// Compensation: for "create" caps, point to the delete URN if one exists
// ---------------------------------------------------------------------------
function findCompensation(
  vendorSlug: string,
  resource: string,
  verb: string,
  allUrns: Set<string>,
  version = "1.0.0"
): string | null {
  if (!["create"].includes(verb)) return null;
  const deleteUrn = buildUrn(vendorSlug, resource, "delete", version);
  return allUrns.has(deleteUrn) ? deleteUrn : null;
}

// ---------------------------------------------------------------------------
// Build a CapabilityNode from raw fields
// ---------------------------------------------------------------------------
function buildCapNode(opts: {
  vendorSlug: string;
  vendorDid: string;
  resource: string;
  verb: string;
  version: string;
  summary: string;
  description?: string;
  sideEffectKind: AdapterCapability["side_effect_kind"];
  sideEffectClass: string;
  compensation: string | null;
  privacyZones: string[];
  operationId?: string;
  openapiPath?: string;
  openapiMethod?: string;
  allUrns: Set<string>;
}): CapabilityNode {
  const {
    vendorSlug,
    vendorDid,
    resource,
    verb,
    version,
    summary,
    description,
    sideEffectKind,
    sideEffectClass,
    compensation,
    privacyZones,
    operationId,
    openapiPath,
    openapiMethod,
  } = opts;

  const urn = buildUrn(vendorSlug, resource, verb, version);
  const capSlug = `${resource}-${verb}`;
  const scope = buildScope(vendorSlug, resource, verb);

  // Idempotency heuristic
  let idempotency: CapabilityNode["idempotency"] = "client-key";
  if (sideEffectKind === "read" || sideEffectKind === "query") {
    idempotency = "server-dedupe";
  } else if (sideEffectKind === "read") {
    idempotency = "none";
  }

  // Human confirmation
  let humanConfirm: CapabilityNode["human_confirmation_class"] = "none";
  if (sideEffectKind === "delete") humanConfirm = "soft";

  // Price
  const priceCents = PRICE_BY_KIND[sideEffectKind] ?? 5;

  const node: CapabilityNode = {
    urn,
    vendor_did: vendorDid as `did:${string}:${string}`,
    schema: {
      input_ref: schemaUrl(vendorSlug, capSlug, "input"),
      output_ref: schemaUrl(vendorSlug, capSlug, "output"),
    },
    embedding: deterministicEmbedding(`${urn}|${summary}`),
    attestations: [
      {
        by: "did:web:vext.ai",
        kind: "third-party:vext.ai",
        sig: "PLACEHOLDER",
        ts: new Date().toISOString(),
      },
    ],
    price: {
      oracle: "x402:price-feed-v1",
      current_cents: priceCents,
      stale_after: 300,
      tiers: [
        {
          label: "per_request",
          unit: "per_request",
          amount_cents: priceCents,
        },
      ],
    },
    reliability: defaultReliability(),
    privacy_zones: privacyZones,
    compensation: compensation as `urn:stoa:cap:${string}` | null,
    side_effect_class: sideEffectClass,
    scopes_required: [scope],
    deprecation: null,
    summary,
    description,
    human_confirmation_class: humanConfirm,
    idempotency,
    side_effect_kind: sideEffectKind,
    updated_at: new Date().toISOString(),
  };

  // Validate against schema
  const result = CapabilityNodeSchema.safeParse(node);
  if (!result.success) {
    const issues = result.error.issues
      .map((i) => `  ${i.path.join(".")}: ${i.message}`)
      .join("\n");
    console.warn(`[warn] Cap node validation issues for ${urn}:\n${issues}`);
  }

  return node;
}

// ---------------------------------------------------------------------------
// Generate from an OpenAPI doc (already parsed)
// ---------------------------------------------------------------------------
export function generateFromOpenAPI(
  doc: OpenAPIDoc,
  vendorSlug: string,
  vendorDid: string,
  privacyZones: string[],
  openapiSourceUrl?: string,
  opLimit = 50
): { caps: CapabilityNode[]; warnings: string[] } {
  const warnings: string[] = [];
  const caps: CapabilityNode[] = [];
  const seen = new Set<string>();

  if (!doc.openapi && !doc.swagger) {
    warnings.push("Not a recognizable OpenAPI/Swagger document.");
    return { caps, warnings };
  }

  // Normalize version string to semver X.Y.Z
  // e.g. "2026-04-22" → strip non-numeric/dot → "20260422" → pad to "20260422.0.0"
  // e.g. "3.0.0" → "3.0.0"
  const rawVersion = doc.info?.version ?? "1.0.0";
  let semver: string;
  if (/^\d+\.\d+\.\d+$/.test(rawVersion)) {
    semver = rawVersion;
  } else {
    // Strip non-numeric/dot, split on dots, filter empty, pad to 3 parts
    const digits = rawVersion.replace(/[^0-9]/g, "");
    if (digits) {
      semver = `${digits}.0.0`;
    } else {
      const parts = rawVersion
        .replace(/[^0-9.]/g, "")
        .split(".")
        .filter(Boolean)
        .slice(0, 3);
      while (parts.length < 3) parts.push("0");
      semver = parts.join(".");
    }
  }

  // First pass: build URN set for compensation lookup
  const allUrns = new Set<string>();
  for (const [p, methods] of Object.entries(doc.paths ?? {})) {
    for (const method of HTTP_METHODS) {
      const op = (methods as Record<string, OpenAPIOperation>)[method];
      if (!op || op.deprecated) continue;
      const resource = resourceFromPath(p);
      const verb = verbFromMethod(method, p, op);
      allUrns.add(buildUrn(vendorSlug, resource, verb, semver));
    }
  }

  // Second pass: build cap nodes
  for (const [p, methods] of Object.entries(doc.paths ?? {})) {
    if (caps.length >= opLimit) break;
    for (const method of HTTP_METHODS) {
      if (caps.length >= opLimit) break;
      const op = (methods as Record<string, OpenAPIOperation>)[method];
      if (!op || op.deprecated) continue;

      const resource = resourceFromPath(p);
      const verb = verbFromMethod(method, p, op);
      const urn = buildUrn(vendorSlug, resource, verb, semver);
      if (seen.has(urn)) continue;
      seen.add(urn);

      const summary =
        op.summary ||
        op.description?.split("\n")[0] ||
        `${method.toUpperCase()} ${p}`;
      const sideEffectKind = inferSideEffectKind(method, p);
      const sideEffectClass = inferSideEffectClass(vendorSlug, method, resource);
      const comp = findCompensation(vendorSlug, resource, verb, allUrns, semver);

      caps.push(
        buildCapNode({
          vendorSlug,
          vendorDid,
          resource,
          verb,
          version: semver,
          summary: summary.slice(0, 200),
          description: op.description?.slice(0, 800),
          sideEffectKind,
          sideEffectClass,
          compensation: comp,
          privacyZones,
          operationId: op.operationId,
          openapiPath: p,
          openapiMethod: method.toUpperCase(),
          allUrns,
        })
      );
    }
  }

  return { caps, warnings };
}

// ---------------------------------------------------------------------------
// File emitters
// ---------------------------------------------------------------------------

/** Emit adapters/<vendor>/caps/<urn-slug>.json */
function emitCapFile(
  outDir: string,
  cap: CapabilityNode,
  errors: typeof STOA_RESERVED_ERRORS
): void {
  const capsDir = path.join(outDir, "caps");
  fs.mkdirSync(capsDir, { recursive: true });
  const slug = cap.urn.replace(/^urn:stoa:cap:/, "").replace(/@/g, "@");
  const filePath = path.join(capsDir, `${slug}.json`);
  // Cap file includes the errors array as an extra field alongside the node
  const payload = { ...cap, errors };
  fs.writeFileSync(filePath, JSON.stringify(payload, null, 2));
}

/** Emit adapters/<vendor>/manifest.json */
function emitManifest(outDir: string, manifest: AdapterManifest): void {
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(
    path.join(outDir, "manifest.json"),
    JSON.stringify(manifest, null, 2)
  );
}

/** Emit adapters/<vendor>/handler.ts — stub for each cap */
function emitHandler(
  outDir: string,
  vendorSlug: string,
  caps: CapabilityNode[],
  vendorBaseUrl: string
): void {
  const lines: string[] = [
    `/**`,
    ` * adapters/${vendorSlug}/handler.ts`,
    ` *`,
    ` * Auto-generated handler stubs for ${vendorSlug} adapter.`,
    ` * Each function builds the correct Stoa wire envelope but makes NO real API call.`,
    ` * Replace the TODO sections with real undici fetch calls once vendor keys are configured.`,
    ` *`,
    ` * Shape matches edge/src/adapters/index.ts AdapterFn.`,
    ` */`,
    ``,
    `import { request } from "undici";`,
    ``,
    `export interface AdapterResult {`,
    `  ok: boolean;`,
    `  output?: Record<string, unknown>;`,
    `  inputHash?: string;`,
    `  outputHash?: string;`,
    `  error?: {`,
    `    code: string;`,
    `    message: string;`,
    `    remediation: { hint: string; retry_after_ms: number | null };`,
    `  };`,
    `}`,
    ``,
    `export type AdapterFn = (input: Record<string, unknown>) => Promise<AdapterResult>;`,
    ``,
    `// ---------------------------------------------------------------------------`,
    `// Stub helpers`,
    `// ---------------------------------------------------------------------------`,
    ``,
    `function stubOk(output: Record<string, unknown>): AdapterResult {`,
    `  return { ok: true, output, inputHash: "stub", outputHash: "stub" };`,
    `}`,
    ``,
    `// ---------------------------------------------------------------------------`,
    `// Per-capability handlers`,
    `// ---------------------------------------------------------------------------`,
    ``,
  ];

  const registryLines: string[] = [
    `// ---------------------------------------------------------------------------`,
    `// Registry — maps URN → handler function`,
    `// ---------------------------------------------------------------------------`,
    ``,
    `export const ADAPTER_REGISTRY: Record<string, AdapterFn> = {`,
  ];

  for (const cap of caps) {
    const fnName = cap.urn
      .replace(/^urn:stoa:cap:/, "")
      .replace(/@[^@]+$/, "")
      .replace(/\./g, "_")
      .replace(/-/g, "_");

    lines.push(
      `export async function ${fnName}(`,
      `  input: Record<string, unknown>,`,
      `): Promise<AdapterResult> {`,
      `  // TODO: real call when vendor key is configured`,
      `  // const res = await request("${vendorBaseUrl}/...", {`,
      `  //   method: "POST",`,
      `  //   headers: { Authorization: \`Bearer \${process.env.${vendorSlug.toUpperCase()}_API_KEY}\` },`,
      `  //   body: JSON.stringify(input),`,
      `  // });`,
      `  // const body = await res.body.json();`,
      `  return stubOk({ stub: true, urn: "${cap.urn}", input });`,
      `}`,
      ``
    );

    registryLines.push(
      `  "${cap.urn}": ${fnName},`,
      `  // Version-less fallback`,
      `  "${cap.urn.replace(/@[^@]+$/, "")}": ${fnName},`
    );
  }

  registryLines.push(`};`);

  const fullSource = lines.join("\n") + "\n" + registryLines.join("\n") + "\n";
  fs.writeFileSync(path.join(outDir, "handler.ts"), fullSource);
}

/** Emit adapters/<vendor>/README.md */
function emitReadme(
  outDir: string,
  vendorSlug: string,
  vendorName: string,
  attestationKind: string,
  openapiSourceUrl: string | undefined,
  caps: CapabilityNode[],
  fallback: "openapi" | "hand-curated",
  status: string
): void {
  const capsByKind: Record<string, number> = {};
  for (const c of caps) {
    capsByKind[c.side_effect_kind] = (capsByKind[c.side_effect_kind] ?? 0) + 1;
  }

  const scopeSummary = [...new Set(caps.flatMap((c) => c.scopes_required))]
    .slice(0, 20)
    .join(", ");

  const lines = [
    `# ${vendorName} Stoa Adapter`,
    ``,
    `| Field | Value |`,
    `|---|---|`,
    `| Vendor | ${vendorName} |`,
    `| Attestation | \`${attestationKind}\` |`,
    `| Status | \`${status}\` |`,
    `| Source | ${fallback === "openapi" ? `OpenAPI parse: ${openapiSourceUrl ?? "n/a"}` : "Hand-curated (no public OpenAPI)"} |`,
    `| Capabilities | ${caps.length} |`,
    `| Generator | stoa-adapters v0.1.0 |`,
    `| Generated | ${new Date().toISOString()} |`,
    ``,
    `## Capabilities (${caps.length})`,
    ``,
    `| URN | Side Effect | Scope |`,
    `|---|---|---|`,
    ...caps.map(
      (c) =>
        `| \`${c.urn}\` | ${c.side_effect_kind} | \`${c.scopes_required[0]}\` |`
    ),
    ``,
    `## Side-effect breakdown`,
    ``,
    Object.entries(capsByKind)
      .map(([k, v]) => `- **${k}**: ${v}`)
      .join("\n"),
    ``,
    `## Scope summary`,
    ``,
    `\`\`\``,
    scopeSummary,
    `\`\`\``,
    ``,
    `## Compensation`,
    ``,
    caps
      .filter((c) => c.compensation)
      .map((c) => `- \`${c.urn}\` → undo via \`${c.compensation}\``)
      .join("\n") || "No compensating capabilities declared (all irrevocable or read-only).",
    ``,
    `> Note: capabilities without a compensation URN are either read-only or`,
    `> irrevocable (e.g., \`chat.send\`). These require human confirmation before`,
    `> execution in saga contexts.`,
    ``,
    `## License`,
    ``,
    `Apache-2.0. Spec CC-BY-4.0. See [../../LICENSE-CODE](../../LICENSE-CODE).`,
    ``,
    `## Integration`,
    ``,
    `- Graph registry: [\`../../graph/caps/\`](../../graph/caps/)`,
    `- Spec: [\`../../spec/STOA.md §17\`](../../spec/STOA.md#17-adapter-framework--for-non-native-vendors)`,
    `- Edge runtime: [\`../../edge/src/adapters/\`](../../edge/src/adapters/)`,
    ``,
    `## TODO`,
    ``,
    `- [ ] Replace handler stubs with real undici calls once vendor API keys are configured`,
    `- [ ] Publish schemas to \`https://stoa.tryvext.com/specs/${vendorSlug}/\``,
    `- [ ] Run conformance suite: \`stoa-conformance test https://${vendorSlug}.stoa.tryvext.com\``,
    `- [ ] Set \`vendor.verified = true\` after passing conformance`,
    `- [ ] Add realistic price oracle data`,
  ];

  fs.writeFileSync(path.join(outDir, "README.md"), lines.join("\n") + "\n");
}

// ---------------------------------------------------------------------------
// Main generate() function
// ---------------------------------------------------------------------------

export interface GenerateOptions {
  vendorSlug: string;
  vendorName: string;
  vendorDid: string;
  vendorBaseUrl: string;
  openapiUrl?: string;
  privacyZones?: string[];
  opLimit?: number;
  outDir: string; // root adapters/ directory
  /** Supply pre-built cap nodes directly (for hand-curated adapters) */
  handCurated?: CapabilityNode[];
  status?: "active" | "preview" | "preview-graphql" | "deprecated";
}

export async function generate(opts: GenerateOptions): Promise<GeneratorResult> {
  const {
    vendorSlug,
    vendorName,
    vendorDid,
    vendorBaseUrl,
    openapiUrl,
    privacyZones = ["US", "EU"],
    opLimit = 50,
    outDir,
    handCurated,
    status = "preview",
  } = opts;

  const warnings: string[] = [];
  let caps: CapabilityNode[] = [];
  let fallback: "openapi" | "hand-curated" = "hand-curated";

  const vendorDir = path.join(outDir, vendorSlug);

  // ── Fetch + parse OpenAPI if a URL was supplied ────────────────────────────
  if (openapiUrl && !handCurated) {
    try {
      console.log(`[${vendorSlug}] Fetching OpenAPI from ${openapiUrl}...`);
      const { fetch } = await import("undici");
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 25000);
      const res = await fetch(openapiUrl, { signal: controller.signal });
      clearTimeout(timer);

      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      if (text.length > 8 * 1024 * 1024) {
        warnings.push(
          `OpenAPI spec is >8MB (${(text.length / 1024 / 1024).toFixed(1)}MB) — falling back to hand-curated stub.`
        );
        throw new Error("spec too large");
      }
      const doc = JSON.parse(text) as OpenAPIDoc;
      const result = generateFromOpenAPI(
        doc,
        vendorSlug,
        vendorDid,
        privacyZones,
        openapiUrl,
        opLimit
      );
      caps = result.caps;
      warnings.push(...result.warnings);
      fallback = "openapi";
      console.log(`[${vendorSlug}] Parsed ${caps.length} caps from OpenAPI.`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      warnings.push(
        `OpenAPI fetch/parse failed (${msg}) — falling back to hand-curated stub. ` +
          `Set STOA_SKIP_FETCH=1 to skip fetch entirely.`
      );
      fallback = "hand-curated";
    }
  } else if (handCurated) {
    caps = handCurated;
    fallback = "hand-curated";
  }

  // ── Build manifest ─────────────────────────────────────────────────────────
  const manifest: AdapterManifest = {
    $schema: "https://stoa.tryvext.com/spec/v0.1/manifest.schema.json",
    spec_version: "stoa-0.1",
    manifest_id: `${vendorSlug}-adapter-v0`,
    manifest_version: new Date().toISOString().slice(0, 10),
    vendor: {
      name: vendorName,
      slug: vendorSlug,
      homepage: vendorBaseUrl,
      verified: false,
    },
    auth: {
      kinds: ["bearer", "api_key"],
      documentation: `https://stoa.tryvext.com/docs/vendors/${vendorSlug}`,
    },
    rate_limits: { default_qps: 10, burst: 30 },
    conformance: {
      level: "core",
      tested_at: new Date().toISOString(),
      note:
        "Vext-attested third-party adapter. Vendor has not been tested against the Stoa conformance suite. " +
        "Run `stoa-conformance test` before marking verified.",
    },
    vendor_did: vendorDid as `did:${string}:${string}`,
    openapi_source_url: openapiUrl,
    attestation_kind: "third-party:vext.ai",
    generated_at: new Date().toISOString(),
    generator_version: "0.1.0",
    status,
    capabilities: caps as AdapterCapability[],
  };

  // ── Write files ────────────────────────────────────────────────────────────
  emitManifest(vendorDir, manifest);
  for (const cap of caps) {
    emitCapFile(vendorDir, cap, [...STOA_RESERVED_ERRORS]);
  }
  emitHandler(vendorDir, vendorSlug, caps, vendorBaseUrl);
  emitReadme(
    vendorDir,
    vendorSlug,
    vendorName,
    "third-party:vext.ai",
    openapiUrl,
    caps,
    fallback,
    status
  );

  console.log(
    `[${vendorSlug}] Generated ${caps.length} caps → ${vendorDir}`
  );

  return {
    manifest,
    capNodes: caps,
    warnings,
    fallback,
    vendor: vendorSlug,
    capCount: caps.length,
  };
}
