/**
 * Stoa Pay — type definitions.
 *
 * Zod schemas for wallets, payment intents, settlements, receipts, and rail
 * configuration as specified in STOA.md §10.
 * All field names match the spec exactly.
 */

import { z } from "zod";

// ---------------------------------------------------------------------------
// Wallet address (STOA.md §10.1)
// ---------------------------------------------------------------------------

/**
 * Scope determines who owns and can debit this wallet.
 *   agent  — a single autonomous agent instance
 *   hive   — the hive as a whole (shared across agents in the hive)
 *   user   — a human user who delegated budget to an agent
 *   vendor — a capability vendor receiving settlement
 */
export const WalletScopeSchema = z.enum(["agent", "hive", "user", "vendor"]);
export type WalletScope = z.infer<typeof WalletScopeSchema>;

/**
 * A stable URN address for a Stoa wallet.
 * Pattern: urn:stoa:wallet:<scope>:<id>
 * Examples:
 *   urn:stoa:wallet:agent:cyber-7
 *   urn:stoa:wallet:hive:vext
 *   urn:stoa:wallet:vendor:hubspot
 */
export const WalletAddressSchema = z
  .string()
  .regex(/^urn:stoa:wallet:(agent|hive|user|vendor):[a-zA-Z0-9_\-:.]+$/, {
    message:
      "WalletAddress must match urn:stoa:wallet:<scope>:<id> where scope is agent|hive|user|vendor",
  });

export type WalletAddress = z.infer<typeof WalletAddressSchema>;

// ---------------------------------------------------------------------------
// Currency (ISO 4217 subset + crypto)
// ---------------------------------------------------------------------------

export const CurrencySchema = z.enum(["USD", "EUR", "GBP", "USDC", "STOA"]);
export type Currency = z.infer<typeof CurrencySchema>;

// ---------------------------------------------------------------------------
// Settlement rails (STOA.md §10.3)
// ---------------------------------------------------------------------------

export const StripeRailConfigSchema = z.object({
  rail: z.literal("stripe"),
  /** Stripe publishable key (for client-side flow) or secret key prefix hint. */
  account_id: z.string(),
  /** Whether to use Stripe Connect (platform-to-vendor splits). */
  connect: z.literal(false).default(false),
});

export const StripeConnectRailConfigSchema = z.object({
  rail: z.literal("stripe-connect"),
  /** Platform Stripe account ID. */
  platform_account_id: z.string(),
  /** Connected (vendor) Stripe account ID. */
  vendor_account_id: z.string(),
  /** Application fee as a fraction (0.0–1.0). */
  application_fee_fraction: z.number().min(0).max(1).default(0.05),
});

export const X402RailConfigSchema = z.object({
  rail: z.literal("x402-escrow"),
  /**
   * The x402 payment endpoint. Capabilities advertise this in their
   * HTTP 402 response `Payment-URL` header.
   */
  payment_url: z.string().url(),
  /** Escrow timeout in seconds. Default: 3600 (1h). */
  escrow_timeout_sec: z.number().int().positive().default(3600),
});

export const ACHRailConfigSchema = z.object({
  rail: z.literal("ach"),
  /** ABA routing number. */
  routing_number: z.string().regex(/^\d{9}$/),
  /** Account number (last-4 stored, full only in transit). */
  account_number_last4: z.string().regex(/^\d{4}$/),
  /** ACH settlement lag in days. Typically 1–3 business days. */
  settlement_days: z.number().int().min(1).max(5).default(3),
});

export const PrepaidRailConfigSchema = z.object({
  rail: z.literal("prepaid"),
  /**
   * The foundation float account this prepaid balance draws from.
   * Funded by the hive operator; settles weekly with the foundation.
   */
  float_account_id: z.string(),
  /** Current float balance in cents. */
  float_balance_cents: z.number().int().nonnegative(),
});

export const VendorInvoiceRailConfigSchema = z.object({
  rail: z.literal("vendor-invoice"),
  /** Net payment terms in days (e.g. 30 = net-30). */
  net_days: z.number().int().min(1).max(90).default(30),
  /** Invoice email address. */
  billing_email: z.string().email(),
  /** Currency for invoicing. */
  currency: CurrencySchema.default("USD"),
});

/** Discriminated union of all supported rails. */
export const RailConfigSchema = z.discriminatedUnion("rail", [
  StripeRailConfigSchema,
  StripeConnectRailConfigSchema,
  X402RailConfigSchema,
  ACHRailConfigSchema,
  PrepaidRailConfigSchema,
  VendorInvoiceRailConfigSchema,
]);

export type RailConfig = z.infer<typeof RailConfigSchema>;
export type SettlementRail =
  | "stripe"
  | "stripe-connect"
  | "x402-escrow"
  | "ach"
  | "prepaid"
  | "vendor-invoice";

// ---------------------------------------------------------------------------
// Payment Intent (STOA.md §10.2)
// ---------------------------------------------------------------------------

/**
 * A signed payment authorization from an agent to a capability.
 *
 * The intent is created by the agent before invoking the capability.
 * The capability uses it to trigger settlement on the chosen rail.
 * Intents are idempotent (idem_key) and short-lived (exp).
 */
export const PaymentIntentSchema = z.object({
  /** Unique intent ID. Format: "pi_<ulid>". */
  id: z.string().regex(/^pi_[0-9A-Z]{26}$/).optional(),

  /** The DID of the agent authorizing this payment. */
  agent_did: z.string().regex(/^did:/),

  /**
   * The capability URN being invoked.
   * Pattern: urn:stoa:cap:<vendor>.<resource>.<action>@<version>
   */
  cap_urn: z.string().regex(/^urn:stoa:cap:/),

  /** Amount in the smallest unit of the currency (cents for USD). */
  amount_cents: z.number().int().positive(),

  /** ISO 4217 currency code or STOA stable token. */
  currency: CurrencySchema.default("USD"),

  /** The settlement rail the agent authorizes. */
  settlement_rail: z.enum([
    "stripe",
    "stripe-connect",
    "x402-escrow",
    "ach",
    "prepaid",
    "vendor-invoice",
  ]),

  /**
   * Idempotency key. The same idem_key from the same agent_did always
   * results in the same outcome — duplicate submits are no-ops.
   * Format: any string <= 64 chars, stable across retries.
   */
  idem_key: z.string().min(1).max(64),

  /** Unix timestamp of intent creation. */
  ts: z.number().int().positive(),

  /** Unix timestamp of intent expiry. Should be ts + 300 (5 minutes). */
  exp: z.number().int().positive(),

  /**
   * JWS compact serialization of this intent.
   * Set by signIntent(); absent on the pre-signing struct.
   */
  sig: z.string().optional(),

  /** Metadata passthrough to the vendor. */
  metadata: z.record(z.string()).optional(),
});

export type PaymentIntent = z.infer<typeof PaymentIntentSchema>;

// ---------------------------------------------------------------------------
// Settlement (STOA.md §10.4)
// ---------------------------------------------------------------------------

export const SettlementStateSchema = z.enum([
  "pending",
  "cleared",
  "refunded",
  "disputed",
]);
export type SettlementState = z.infer<typeof SettlementStateSchema>;

/**
 * Settlement record for a payment intent.
 * Created when an intent moves from authorized to cleared/refunded/disputed.
 */
export const SettlementSchema = z.object({
  /** The intent this settlement corresponds to. */
  intent_id: z.string(),

  /** Idempotency key, copied from intent. */
  idem_key: z.string(),

  /** Current settlement state. */
  state: SettlementStateSchema.default("pending"),

  /** Rail used for this settlement. */
  rail: z.enum([
    "stripe",
    "stripe-connect",
    "x402-escrow",
    "ach",
    "prepaid",
    "vendor-invoice",
  ]),

  /** Rail-specific reference (Stripe charge ID, ACH trace number, etc.). */
  rail_ref: z.string().optional(),

  /** Unix timestamp of last state change. */
  updated_at: z.number().int().positive(),

  /**
   * Reason string for disputed/refunded states.
   * Required when state is "disputed" or "refunded".
   */
  reason: z.string().optional(),

  /** Amount actually settled in cents (may differ from intent if partially refunded). */
  settled_amount_cents: z.number().int().nonnegative().optional(),
});

export type Settlement = z.infer<typeof SettlementSchema>;

// ---------------------------------------------------------------------------
// Receipt (STOA.md §10.5)
// ---------------------------------------------------------------------------

/**
 * An immutable receipt issued after a cleared settlement.
 * The receipt is signed by the foundation clearing node and serves as
 * proof of payment for both agent and vendor.
 */
export const ReceiptSchema = z.object({
  /** Receipt ID. Format: "rcpt_<ulid>". */
  receipt_id: z.string().regex(/^rcpt_[0-9A-Z]{26}$/),

  /** Original intent ID. */
  intent_id: z.string(),

  /** Capability URN that was invoked. */
  cap_urn: z.string().regex(/^urn:stoa:cap:/),

  /** Agent DID that authorized the payment. */
  agent_did: z.string().regex(/^did:/),

  /** Amount settled in cents. */
  amount_cents: z.number().int().positive(),

  /** Currency. */
  currency: CurrencySchema,

  /** Rail used. */
  rail: z.string(),

  /** Unix timestamp of clearing. */
  cleared_at: z.number().int().positive(),

  /**
   * Merkle leaf hash of this receipt in the daily clearing report.
   * Set by clearingRun().
   */
  merkle_leaf: z.string().optional(),

  /**
   * Foundation JWS signature over the receipt.
   * Set after clearing; absent for pending receipts.
   */
  foundation_sig: z.string().optional(),
});

export type Receipt = z.infer<typeof ReceiptSchema>;

// ---------------------------------------------------------------------------
// Wallet balance (STOA.md §10.1)
// ---------------------------------------------------------------------------

/**
 * Current balance state for a wallet.
 *
 * available = total - holds
 */
export const WalletBalanceSchema = z.object({
  /** Wallet URN. */
  address: WalletAddressSchema,

  /**
   * Per-currency balance in cents.
   * Only currencies with non-zero balance appear here.
   */
  balances: z.record(z.number().int()),

  /**
   * Open authorizations (holds) not yet captured or voided.
   * Deducted from available for purposes of limit enforcement.
   */
  holds: z.record(z.number().int()),

  /**
   * Available balance = balances - holds.
   * Computed field; do not persist directly.
   */
  available: z.record(z.number().int()),

  /** Unix timestamp of the last balance update. */
  as_of: z.number().int().positive(),
});

export type WalletBalance = z.infer<typeof WalletBalanceSchema>;

// ---------------------------------------------------------------------------
// Authorization record (internal ledger entry)
// ---------------------------------------------------------------------------

export const AuthorizationStateSchema = z.enum([
  "open",
  "captured",
  "voided",
  "refunded",
]);

export const AuthorizationSchema = z.object({
  intent_id: z.string(),
  idem_key: z.string(),
  wallet: WalletAddressSchema,
  amount_cents: z.number().int().positive(),
  currency: CurrencySchema,
  state: AuthorizationStateSchema.default("open"),
  created_at: z.number().int().positive(),
  updated_at: z.number().int().positive(),
});

export type Authorization = z.infer<typeof AuthorizationSchema>;

// ---------------------------------------------------------------------------
// Clearing report (STOA.md §10.6)
// ---------------------------------------------------------------------------

export const ClearingReportSchema = z.object({
  /** ISO-8601 date string (YYYY-MM-DD) for the clearing run. */
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),

  /** All receipts included in this run. */
  receipts: z.array(ReceiptSchema),

  /** Total cleared amount per agent DID. */
  totals_by_agent: z.record(z.number().int()),

  /** Total cleared amount per capability URN. */
  totals_by_cap: z.record(z.number().int()),

  /** Total cleared amount per rail. */
  totals_by_rail: z.record(z.number().int()),

  /** Count of settled intents per state. */
  counts: z.object({
    cleared: z.number().int().nonnegative(),
    refunded: z.number().int().nonnegative(),
    disputed: z.number().int().nonnegative(),
    pending: z.number().int().nonnegative(),
  }),

  /** Merkle root over all receipt hashes (hex string). */
  merkle_root: z.string(),

  /** Foundation JWS over the merkle_root + date. */
  foundation_sig: z.string().optional(),

  /** Unix timestamp when the clearing run completed. */
  generated_at: z.number().int().positive(),
});

export type ClearingReport = z.infer<typeof ClearingReportSchema>;
