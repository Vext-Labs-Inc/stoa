/**
 * @stoa/pay — public API surface
 *
 * Agent-native payment layer for the Stoa open substrate.
 * Every agent has a wallet. Capabilities charge the wallet directly.
 * Sub-cent micropayments. Cross-vendor settlement on a daily clearing run.
 * Multi-rail: Stripe, x402, ACH, prepaid foundation credits.
 *
 * Spec reference: STOA.md §10 (Pay — agent wallets, intents, rails, clearing)
 *
 * @example
 * ```ts
 * import { Wallet, signIntent, clearingRun } from "@stoa/pay";
 *
 * // Create an agent wallet with $100 seed balance
 * const wallet = new Wallet("urn:stoa:wallet:agent:cyber-7", { seed: { USD: 10_000 } });
 * await wallet.seed({ USD: 10_000 }); // awaitable alternative
 *
 * // Build and sign a payment intent
 * const intent = await signIntent({
 *   agent_did: "did:web:hive.vext.ai",
 *   cap_urn: "urn:stoa:cap:hubspot.contacts.create@2.3.1",
 *   amount_cents: 3,
 *   currency: "USD",
 *   settlement_rail: "prepaid",
 *   idem_key: "run-42-action-7",
 *   ts: Math.floor(Date.now() / 1000),
 *   exp: Math.floor(Date.now() / 1000) + 300,
 * }, privateKey);
 *
 * // Authorize on the wallet
 * const auth = await wallet.authorize(intent);
 *
 * // ... capability call succeeds ...
 *
 * // Capture
 * await wallet.capture(intent.idem_key);
 *
 * // Daily clearing
 * const report = await clearingRun("2026-05-10", [{ intent, settlement }]);
 * console.log(report.merkle_root);
 * ```
 */

// Types — re-export all public types and schemas
export type {
  WalletScope,
  WalletAddress,
  Currency,
  RailConfig,
  SettlementRail,
  PaymentIntent,
  SettlementState,
  Settlement,
  Receipt,
  WalletBalance,
  Authorization,
  ClearingReport,
} from "./types.js";

export {
  WalletScopeSchema,
  WalletAddressSchema,
  CurrencySchema,
  RailConfigSchema,
  StripeRailConfigSchema,
  StripeConnectRailConfigSchema,
  X402RailConfigSchema,
  ACHRailConfigSchema,
  PrepaidRailConfigSchema,
  VendorInvoiceRailConfigSchema,
  PaymentIntentSchema,
  SettlementStateSchema,
  SettlementSchema,
  ReceiptSchema,
  WalletBalanceSchema,
  AuthorizationSchema,
  ClearingReportSchema,
} from "./types.js";

// Wallet
export type { WalletStore, WalletOptions } from "./wallet.js";
export {
  Wallet,
  MemoryWalletStore,
  InsufficientFundsError,
  AuthorizationNotFoundError,
  AuthorizationStateError,
} from "./wallet.js";

// Intents
export type { SignIntentOptions, VerifyIntentOptions, VerifyIntentResult } from "./intents.js";
export { signIntent, verifyIntent } from "./intents.js";

// Clearing
export type { ClearingInput, ClearingRunOptions } from "./clearing.js";
export { clearingRun } from "./clearing.js";

// Rails
export {
  StripeRail,
  X402Rail,
  ACHRail,
  PrepaidRail,
  PrepaidInsufficientFloatError,
  RAIL_DESCRIPTIONS,
  RAIL_MIN_CENTS,
} from "./rails/index.js";

export type {
  StripeRailOptions,
  StripeAuthorizeResult,
  X402RailOptions,
  X402PaymentVoucher,
  X402RequiredHeaders,
  ACHRailOptions,
  ACHDetailRecord,
  PrepaidRailOptions,
} from "./rails/index.js";

// ---------------------------------------------------------------------------
// Package metadata
// ---------------------------------------------------------------------------

export const STOA_PAY_VERSION = "0.1.0";
export const SPEC_VERSION = "stoa-0.1";
