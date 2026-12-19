/**
 * Stoa Pay — Rail registry.
 *
 * Central registry mapping rail IDs to their implementation classes.
 * Import from here rather than from individual rail files when you need
 * to look up a rail by the string identifier in a PaymentIntent.
 */

export { StripeRail } from "./stripe.js";
export type { StripeRailOptions, StripeAuthorizeResult } from "./stripe.js";

export { X402Rail } from "./x402.js";
export type {
  X402RailOptions,
  X402PaymentVoucher,
  X402RequiredHeaders,
} from "./x402.js";

export { ACHRail } from "./ach.js";
export type { ACHRailOptions, ACHDetailRecord } from "./ach.js";

export { PrepaidRail, PrepaidInsufficientFloatError } from "./prepaid.js";
export type { PrepaidRailOptions } from "./prepaid.js";

import type { SettlementRail } from "../types.js";

/**
 * Human-readable descriptions of each rail.
 * Useful for display in dashboards and clearing reports.
 */
export const RAIL_DESCRIPTIONS: Record<SettlementRail, string> = {
  stripe: "Stripe PaymentIntents (card, authorize/capture)",
  "stripe-connect": "Stripe Connect (platform splits, marketplace)",
  "x402-escrow": "HTTP 402 x402 protocol (escrow voucher)",
  ach: "ACH bank transfer (T+1–T+5 business days)",
  prepaid: "Foundation float (instant, sub-cent capable)",
  "vendor-invoice": "Net-30/60/90 invoice (high-value, infrequent)",
};

/**
 * Minimum viable payment amount for each rail.
 * Stripe has a $0.50 minimum; prepaid handles sub-cent.
 */
export const RAIL_MIN_CENTS: Record<SettlementRail, number> = {
  stripe: 50, // Stripe minimum is $0.50
  "stripe-connect": 50,
  "x402-escrow": 1,
  ach: 100, // $1.00 minimum (NACHA convention)
  prepaid: 1, // sub-cent in STOA token denomination
  "vendor-invoice": 100_00, // $100.00 — invoices for high-value only
};
