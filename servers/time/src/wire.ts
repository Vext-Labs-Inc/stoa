/**
 * wire.ts — Zod schemas for the Stoa/1 request and response envelopes.
 * Copied from edge/src/wire.ts — kept local so each server is a self-contained package.
 * Implements §5.1 (request) and §5.2 (response) from STOA.md.
 */

import { z } from "zod";

// ---------------------------------------------------------------------------
// §5.1 — Request envelope
// ---------------------------------------------------------------------------

export const AgentSchema = z.object({
  jwt: z.string(),
  issuer: z.string(),
  reputation_hint: z.string().optional(),
});

export const TraceSchema = z.object({
  parent: z.string().optional(),
  plan: z.string(),
  step: z.number().int().nonnegative(),
});

export const BudgetSchema = z.object({
  ceiling_cents: z.number().int().positive(),
  currency: z.string().default("USD"),
  settlement: z.string().optional(),
});

export const PrivacySchema = z.object({
  input_classes: z.array(z.string()).optional(),
  output_classes: z.array(z.string()).optional(),
  jurisdiction: z.string().optional(),
});

export const CompensationSchema = z.object({
  on_undo: z.string(),
  key_path: z.string(),
});

export const PolicySchema = z.object({
  require_human_confirmation: z.boolean().default(false),
  max_retry: z.number().int().nonnegative().default(3),
  preferred_region: z.string().optional(),
});

export const StoaRequestSchema = z.object({
  stoa: z.literal("1"),
  cap: z.string().regex(/^urn:stoa:cap:/, "cap must be a urn:stoa:cap: URN"),
  idem: z.string().min(1),
  agent: AgentSchema,
  trace: TraceSchema,
  budget: BudgetSchema.optional(),
  privacy: PrivacySchema.optional(),
  resume: z.string().nullable().optional(),
  input: z.record(z.unknown()),
  compensation: CompensationSchema.optional(),
  policy: PolicySchema.optional(),
});

export type StoaRequest = z.infer<typeof StoaRequestSchema>;

// ---------------------------------------------------------------------------
// §5.2 — Response envelope
// ---------------------------------------------------------------------------

export const ReceiptSchema = z.object({
  alg: z.enum(["ES256", "EdDSA"]),
  sig: z.string(),
  vendor_did: z.string(),
  merkle_root: z.string().optional(),
  merkle_proof: z.string().optional(),
  ts: z.number().int(),
  input_hash: z.string(),
  output_hash: z.string(),
  state_delta_hash: z.string().optional(),
});

export const StateDeltaChangesetEntrySchema = z.object({
  op: z.enum(["create", "update", "delete", "patch"]),
  path: z.string(),
  value_hash: z.string().optional(),
});

export const StateDeltaSchema = z.object({
  resource: z.string(),
  version: z.number().int().nonnegative(),
  etag: z.string().optional(),
  changeset: z.array(StateDeltaChangesetEntrySchema),
});

export const CostBreakdownEntrySchema = z.object({
  kind: z.string(),
  amount_cents: z.number().int().nonnegative(),
});

export const CostSchema = z.object({
  actual_cents: z.number().int().nonnegative(),
  breakdown: z.array(CostBreakdownEntrySchema),
  settlement_ref: z.string().optional(),
});

export const SideEffectSchema = z.object({
  kind: z.string(),
  when: z.string().optional(),
  undo: z.string().optional(),
  undo_args: z.record(z.unknown()).optional(),
});

export const WarningSchema = z.object({
  code: z.string(),
  field: z.string().optional(),
  removal: z.string().optional(),
  message: z.string().optional(),
});

export const LineageSchema = z.object({
  consumed_resources: z.array(z.string()),
  produced_resource: z.string().optional(),
});

export const StoaResponseSchema = z.object({
  stoa: z.literal("1"),
  status: z.enum(["ok", "error", "partial"]),
  receipt: ReceiptSchema,
  state_delta: StateDeltaSchema.optional(),
  continuation: z.string().nullable().optional(),
  cost: CostSchema.optional(),
  side_effects: z.array(SideEffectSchema).optional(),
  warnings: z.array(WarningSchema).optional(),
  lineage: LineageSchema.optional(),
  output: z.record(z.unknown()).optional(),
  error: z
    .object({
      code: z.string(),
      message: z.string(),
      remediation: z.object({
        hint: z.string(),
        next_capability: z.string().optional(),
        retry_after_ms: z.number().nullable().optional(),
        compose_hint: z.string().nullable().optional(),
      }),
      trace_id: z.string().optional(),
      details: z.record(z.unknown()).optional(),
    })
    .optional(),
});

export type Receipt = z.infer<typeof ReceiptSchema>;
export type StateDelta = z.infer<typeof StateDeltaSchema>;
export type StoaResponse = z.infer<typeof StoaResponseSchema>;
export type Cost = z.infer<typeof CostSchema>;
export type SideEffect = z.infer<typeof SideEffectSchema>;
