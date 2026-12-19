/**
 * adapters/src/types.ts
 *
 * Zod schemas for the AdapterManifest — a Stoa manifest with extra generator
 * metadata: vendor_did, openapi_source_url, attestation_kind, generated_at,
 * and generator_version.
 *
 * Imports CapabilityNodeSchema from the graph package to ensure every cap
 * node emitted by the generator is valid against the canonical schema.
 */

import { z } from "zod";

// ---------------------------------------------------------------------------
// Re-export graph types we need locally (to avoid cross-package imports at
// runtime when the package isn't installed — inline the primitives we need).
// ---------------------------------------------------------------------------

export const UrnSchema = z
  .string()
  .regex(
    /^urn:stoa:cap:[a-z0-9]+(\.[a-z0-9_-]+){1,4}@\d+\.\d+\.\d+$/,
    "Must be urn:stoa:cap:<vendor>.<resource>.<action>@<semver>"
  );

export const DidSchema = z
  .string()
  .regex(/^did:(web|key|plc):.+/, "Must be a valid DID");

export const AttestationSchema = z.object({
  by: DidSchema,
  kind: z.string(),
  sig: z.string(),
  ts: z.string().datetime().optional(),
});

export const PriceTierSchema = z.object({
  label: z.string(),
  unit: z.string(),
  amount_cents: z.number().nonnegative(),
  applies_after: z.number().nonnegative().optional(),
});

export const PriceSchema = z.object({
  oracle: z.string().default("x402:price-feed-v1"),
  current_cents: z.number().nonnegative(),
  stale_after: z.number().int().positive().default(300),
  tiers: z.array(PriceTierSchema).optional(),
});

export const ReliabilitySchema = z.object({
  window_24h: z.number().min(0).max(1),
  p50_latency_ms: z.number().nonnegative(),
  p95_latency_ms: z.number().nonnegative(),
  p99_latency_ms: z.number().nonnegative(),
  samples: z.number().int().nonnegative(),
});

export const SchemaRefSchema = z.object({
  input_ref: z.string().url(),
  output_ref: z.string().url(),
  schema_hash: z.string().optional(),
});

/**
 * Canonical capability node schema — mirrors graph/src/types.ts CapabilityNodeSchema.
 * Must be kept in sync if that schema evolves.
 */
export const CapabilityNodeSchema = z.object({
  urn: UrnSchema,
  vendor_did: DidSchema,
  schema: SchemaRefSchema,
  embedding: z.array(z.number()).length(768),
  attestations: z.array(AttestationSchema).min(1),
  price: PriceSchema,
  reliability: ReliabilitySchema,
  privacy_zones: z.array(z.string()).min(1),
  compensation: z.union([UrnSchema, z.null()]),
  side_effect_class: z.string(),
  scopes_required: z.array(z.string()),
  deprecation: z
    .object({
      sunset_at: z.string().datetime(),
      reason: z.string(),
      replacement: UrnSchema.optional(),
    })
    .nullable(),
  summary: z.string().optional(),
  description: z.string().optional(),
  human_confirmation_class: z.enum(["none", "soft", "hard"]).default("none"),
  idempotency: z
    .enum(["none", "client-key", "natural-key", "server-dedupe"])
    .default("client-key"),
  side_effect_kind: z
    .enum(["read", "create", "update", "delete", "action", "query"])
    .default("action"),
  updated_at: z.string().datetime().optional(),
});

export type CapabilityNode = z.infer<typeof CapabilityNodeSchema>;
export type Attestation = z.infer<typeof AttestationSchema>;

// ---------------------------------------------------------------------------
// Adapter-specific: AdapterManifest
// ---------------------------------------------------------------------------

/**
 * The 12 reserved Stoa error codes that every cap node must include.
 */
export const STOA_RESERVED_ERRORS = [
  { code: "validation_failed",   remediation: "fix-input-and-retry" },
  { code: "unauthorized",        remediation: "fix-auth-and-retry" },
  { code: "forbidden",           remediation: "request-scope-escalation" },
  { code: "not_found",           remediation: "verify-resource-id" },
  { code: "conflict",            remediation: "resolve-conflict-and-retry" },
  { code: "rate_limited",        remediation: "backoff" },
  { code: "quota_exceeded",      remediation: "upgrade-plan-or-wait" },
  { code: "service_unavailable", remediation: "backoff" },
  { code: "upstream_error",      remediation: "backoff" },
  { code: "timeout",             remediation: "backoff" },
  { code: "scope_missing",       remediation: "add-required-scope" },
  { code: "compensation_failed", remediation: "manual-rollback-required" },
] as const;

export const AdapterCapabilitySchema = CapabilityNodeSchema.extend({
  errors: z
    .array(z.object({ code: z.string(), remediation: z.string() }))
    .optional()
    .describe("12 reserved Stoa error codes + any vendor-specific ones"),
  openapi_operation_id: z.string().optional(),
  openapi_path: z.string().optional(),
  openapi_method: z.string().optional(),
});

export type AdapterCapability = z.infer<typeof AdapterCapabilitySchema>;

/**
 * AdapterManifest — the full Stoa manifest produced by the generator,
 * carrying extra provenance metadata.
 */
export const AdapterManifestSchema = z.object({
  $schema: z.literal("https://stoa.tryvext.com/spec/v0.1/manifest.schema.json"),
  spec_version: z.literal("stoa-0.1"),
  manifest_id: z.string(),
  manifest_version: z.string(),
  vendor: z.object({
    name: z.string(),
    slug: z.string(),
    homepage: z.string().optional(),
    support_email: z.string().optional(),
    verified: z.boolean().default(false),
  }),
  auth: z.object({
    kinds: z.array(z.string()),
    header: z.string().optional(),
    documentation: z.string().optional(),
  }),
  rate_limits: z.object({
    default_qps: z.number().positive(),
    burst: z.number().positive(),
  }),
  conformance: z.object({
    level: z.enum(["planned", "core", "typed-errors", "typed-state", "full"]),
    tested_at: z.string(),
    note: z.string(),
  }),
  /** Extra adapter provenance fields */
  vendor_did: DidSchema,
  openapi_source_url: z.string().optional().describe("URL of the OpenAPI spec used, if any"),
  attestation_kind: z
    .string()
    .default("third-party:vext.ai")
    .describe("Attestation kind applied to all caps in this manifest"),
  generated_at: z.string().datetime(),
  generator_version: z.string().default("0.1.0"),
  status: z
    .enum(["active", "preview", "preview-graphql", "deprecated"])
    .default("preview")
    .describe("Adapter maturity status"),
  capabilities: z.array(AdapterCapabilitySchema),
});

export type AdapterManifest = z.infer<typeof AdapterManifestSchema>;

// ---------------------------------------------------------------------------
// Generator output
// ---------------------------------------------------------------------------

export interface GeneratorResult {
  manifest: AdapterManifest;
  capNodes: CapabilityNode[];
  warnings: string[];
  fallback: "openapi" | "hand-curated";
  vendor: string;
  capCount: number;
}
