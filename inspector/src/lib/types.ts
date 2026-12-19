/**
 * Stoa Inspector — wire types.
 *
 * Mirrors edge/src/wire.ts and conformance/src/types.ts without importing
 * those packages (inspector is a standalone SPA). Kept in sync by hand;
 * the spec is the source of truth.
 */

import { z } from "zod";

// ---------------------------------------------------------------------------
// Discovery document — /.well-known/stoa.json
// ---------------------------------------------------------------------------

export const StoaDiscoveryDocSchema = z.object({
  spec_version: z.string(),
  vendor: z.object({
    name: z.string(),
    homepage: z.string().url().optional(),
    support_email: z.string().email().optional(),
    verified: z.boolean().optional(),
  }),
  manifest_url: z.string().url().optional(),
  openapi_url: z.string().url().optional(),
  mcp_url: z.string().url().optional(),
  auth: z
    .object({
      kinds: z.array(z.string()),
      oauth2_well_known: z.string().url().optional(),
    })
    .optional(),
  rate_limits: z
    .object({
      default_qps: z.number().positive(),
      burst: z.number().positive().optional(),
    })
    .optional(),
  conformance: z
    .object({
      level: z.string(),
      tested_at: z.string().datetime().optional(),
      report_url: z.string().url().optional(),
    })
    .optional(),
});

export type StoaDiscoveryDoc = z.infer<typeof StoaDiscoveryDocSchema>;

// ---------------------------------------------------------------------------
// Capability entry (from manifest)
// ---------------------------------------------------------------------------

export const CapabilityEntrySchema = z.object({
  id: z.string(),
  urn: z.string().optional(),
  summary: z.string(),
  side_effects: z
    .object({
      kind: z.enum(["read", "create", "update", "delete", "action", "query"]),
      idempotency: z
        .enum(["none", "client-key", "natural-key", "server-dedupe"])
        .optional(),
      rollback: z.string().optional(),
      destructive: z.boolean().optional(),
      requires_confirmation: z.boolean().optional(),
    })
    .optional(),
  scopes: z.array(z.string()).optional(),
  errors: z
    .array(
      z.object({
        code: z.string(),
        remediation: z.string(),
      })
    )
    .optional(),
  inputs: z.record(z.unknown()).optional(),
  compensation_urn: z.string().optional(),
  knowledge_url: z.string().optional(),
  decision_tree_summary: z.string().optional(),
});

export type CapabilityEntry = z.infer<typeof CapabilityEntrySchema>;

// ---------------------------------------------------------------------------
// Stoa/1 request envelope
// ---------------------------------------------------------------------------

export interface StoaRequest {
  stoa: "1";
  cap: string;
  idem: string;
  agent: {
    jwt: string;
    issuer: string;
    reputation_hint?: string;
  };
  trace: {
    parent?: string;
    plan: string;
    step: number;
  };
  budget?: {
    ceiling_cents: number;
    currency?: string;
  };
  input: Record<string, unknown>;
  policy?: {
    require_human_confirmation?: boolean;
    max_retry?: number;
  };
  compensation?: {
    on_undo: string;
    key_path: string;
  };
}

// ---------------------------------------------------------------------------
// Stoa/1 response envelope
// ---------------------------------------------------------------------------

export interface Receipt {
  alg: "ES256" | "EdDSA";
  sig: string;
  vendor_did: string;
  merkle_root?: string;
  ts: number;
  input_hash: string;
  output_hash: string;
  state_delta_hash?: string;
}

export interface StateDelta {
  resource: string;
  version: number;
  etag?: string;
  changeset: Array<{
    op: "create" | "update" | "delete" | "patch";
    path: string;
    value_hash?: string;
  }>;
}

export interface StoaResponse {
  stoa: "1";
  status: "ok" | "error" | "partial";
  receipt: Receipt;
  state_delta?: StateDelta;
  continuation?: string | null;
  cost?: {
    actual_cents: number;
    breakdown: Array<{ kind: string; amount_cents: number }>;
    settlement_ref?: string;
  };
  side_effects?: Array<{ kind: string; when?: string; undo?: string }>;
  warnings?: Array<{ code: string; field?: string; message?: string }>;
  output?: Record<string, unknown>;
  error?: {
    code: string;
    message: string;
    remediation: {
      hint: string;
      next_capability?: string;
      retry_after_ms?: number | null;
    };
    trace_id?: string;
    details?: Record<string, unknown>;
  };
}

// ---------------------------------------------------------------------------
// Plan step (for plan canvas)
// ---------------------------------------------------------------------------

export interface PlanStep {
  id: string;
  cap_id: string;
  cap_urn: string;
  label: string;
  input_mapping: Record<string, string>; // field -> JSONPath from prev step output
  static_input: Record<string, unknown>;
  compensation_urn?: string;
  fan_out?: number;
}

export interface Plan {
  id: string;
  steps: PlanStep[];
}

// ---------------------------------------------------------------------------
// Plan execution result
// ---------------------------------------------------------------------------

export interface StepResult {
  step_index: number;
  cap_urn: string;
  idem_key: string;
  status: "pending" | "running" | "ok" | "error";
  request?: StoaRequest;
  response?: StoaResponse;
  receipt_verified?: boolean | null;
  duration_ms?: number;
  error?: string;
}

// ---------------------------------------------------------------------------
// Live trace event (SSE state-delta)
// ---------------------------------------------------------------------------

export interface LiveTraceEvent {
  id: string;
  ts: number;
  resource: string;
  version: number;
  agent_did?: string;
  ops: Array<{
    op: string;
    path: string;
    value?: unknown;
    value_hash?: string;
  }>;
  raw: string;
}

// ---------------------------------------------------------------------------
// Conformance test result (inline subset)
// ---------------------------------------------------------------------------

export type TestStatus = "pass" | "fail" | "warn" | "skip";
export type ConformanceLevel = "L0" | "L1" | "L2" | "L3" | "L4";

export interface TestResult {
  test_id: string;
  description: string;
  spec_ref: string;
  level: ConformanceLevel;
  status: TestStatus;
  note?: string;
  http_status?: number;
  duration_ms: number;
  capability_id: string | null;
}

export interface ConformanceReport {
  target_url: string;
  vendor_name: string;
  tested_at: string;
  level: ConformanceLevel | null;
  suite_results: TestResult[];
  summary: {
    total: number;
    pass: number;
    fail: number;
    warn: number;
    skip: number;
  };
  duration_ms: number;
}
