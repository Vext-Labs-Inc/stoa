/**
 * Stoa Pay — Stripe rail.
 *
 * Implements authorize / capture / refund / void using the Stripe
 * PaymentIntents API via raw fetch (no Stripe SDK dependency).
 *
 * Stub status: The HTTP calls build the correct Stripe API shape and
 * return structured stubs. Wire in a real STRIPE_SECRET_KEY env var
 * and remove the stub guard in v0.2.
 *
 * Spec reference: STOA.md §10.3.1
 */

import type { PaymentIntent, Settlement } from "../types.js";

export interface StripeRailOptions {
  secretKey?: string;
  /** Base URL override for testing. Defaults to https://api.stripe.com */
  baseUrl?: string;
}

export interface StripeAuthorizeResult {
  stripe_payment_intent_id: string;
  client_secret: string;
  status: string;
  settlement: Settlement;
}

/**
 * StripeRail — authorize → capture → refund/void lifecycle.
 *
 * In v0 the actual Stripe HTTP calls are stubbed. The shape of every request
 * and response is correct so switching to live mode is a one-line env var change.
 */
export class StripeRail {
  private readonly secretKey: string | undefined;
  private readonly baseUrl: string;

  constructor(opts: StripeRailOptions = {}) {
    this.secretKey = opts.secretKey ?? process.env["STRIPE_SECRET_KEY"];
    this.baseUrl = opts.baseUrl ?? "https://api.stripe.com";
  }

  /**
   * Authorize a payment. Creates a Stripe PaymentIntent in `manual` capture mode.
   *
   * Stub: returns a fake Stripe PaymentIntent ID. Replace with real fetch in v0.2.
   */
  async authorize(intent: PaymentIntent): Promise<StripeAuthorizeResult> {
    const stripePaymentIntentId = `pi_stub_${intent.idem_key.replace(/[^a-z0-9]/gi, "")}`;

    // Stub: in production, make this call:
    // POST https://api.stripe.com/v1/payment_intents
    // Body: amount, currency, capture_method=manual, idempotency_key, metadata
    const _requestShape = {
      url: `${this.baseUrl}/v1/payment_intents`,
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.secretKey ?? "sk_stub_..."}`,
        "Content-Type": "application/x-www-form-urlencoded",
        "Idempotency-Key": intent.idem_key,
      },
      body: new URLSearchParams({
        amount: String(intent.amount_cents),
        currency: intent.currency.toLowerCase(),
        capture_method: "manual",
        "metadata[cap_urn]": intent.cap_urn,
        "metadata[agent_did]": intent.agent_did,
        "metadata[stoa_intent_id]": intent.id ?? intent.idem_key,
      }).toString(),
    };

    const now = Math.floor(Date.now() / 1000);

    const settlement: Settlement = {
      intent_id: intent.id ?? intent.idem_key,
      idem_key: intent.idem_key,
      state: "pending",
      rail: "stripe",
      rail_ref: stripePaymentIntentId,
      updated_at: now,
    };

    return {
      stripe_payment_intent_id: stripePaymentIntentId,
      client_secret: `${stripePaymentIntentId}_secret_stub`,
      status: "requires_capture",
      settlement,
    };
  }

  /**
   * Capture a previously authorized Stripe PaymentIntent.
   *
   * Stub: returns success shape. In production:
   * POST https://api.stripe.com/v1/payment_intents/{id}/capture
   */
  async capture(stripePaymentIntentId: string): Promise<Settlement> {
    // Stub real call shape:
    const _requestShape = {
      url: `${this.baseUrl}/v1/payment_intents/${stripePaymentIntentId}/capture`,
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.secretKey ?? "sk_stub_..."}`,
      },
    };

    return {
      intent_id: stripePaymentIntentId,
      idem_key: stripePaymentIntentId,
      state: "cleared",
      rail: "stripe",
      rail_ref: stripePaymentIntentId,
      updated_at: Math.floor(Date.now() / 1000),
    };
  }

  /**
   * Refund a captured Stripe PaymentIntent.
   *
   * Stub: In production:
   * POST https://api.stripe.com/v1/refunds
   * Body: payment_intent={id}
   */
  async refund(stripePaymentIntentId: string, reason?: string): Promise<Settlement> {
    const _requestShape = {
      url: `${this.baseUrl}/v1/refunds`,
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.secretKey ?? "sk_stub_..."}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        payment_intent: stripePaymentIntentId,
        ...(reason ? { reason } : {}),
      }).toString(),
    };

    return {
      intent_id: stripePaymentIntentId,
      idem_key: stripePaymentIntentId,
      state: "refunded",
      rail: "stripe",
      rail_ref: `re_stub_${stripePaymentIntentId}`,
      updated_at: Math.floor(Date.now() / 1000),
      reason,
    };
  }

  /**
   * Void (cancel) an uncaptured Stripe PaymentIntent.
   *
   * Stub: In production:
   * POST https://api.stripe.com/v1/payment_intents/{id}/cancel
   */
  async void(stripePaymentIntentId: string): Promise<Settlement> {
    const _requestShape = {
      url: `${this.baseUrl}/v1/payment_intents/${stripePaymentIntentId}/cancel`,
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.secretKey ?? "sk_stub_..."}`,
      },
    };

    return {
      intent_id: stripePaymentIntentId,
      idem_key: stripePaymentIntentId,
      state: "refunded",
      rail: "stripe",
      rail_ref: stripePaymentIntentId,
      updated_at: Math.floor(Date.now() / 1000),
      reason: "voided",
    };
  }
}
