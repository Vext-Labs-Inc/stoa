/**
 * Stoa Pay — x402 rail.
 *
 * HTTP 402 Payment Required protocol. The capability returns a 402 response
 * with payment headers; the agent creates an x402 payment voucher from the
 * Stoa payment intent and retries the request with a `X-Payment` header.
 *
 * x402 draft: https://x402.org/
 *
 * Stub status: the voucher shape and header format are correct per the x402
 * draft spec. Actual HTTP round-trip to the capability endpoint is stubbed.
 *
 * Spec reference: STOA.md §10.3.3
 */

import type { PaymentIntent, Settlement } from "../types.js";

// ---------------------------------------------------------------------------
// x402 payment header shape
// ---------------------------------------------------------------------------

/**
 * The `X-Payment` header value sent on the retry request.
 * Base64url-encoded JSON.
 */
export interface X402PaymentVoucher {
  /** x402 protocol version. */
  x402Version: 1;
  /** Payment scheme. "stoa-intent" wraps a Stoa payment intent JWS. */
  scheme: "stoa-intent";
  /** The full signed Stoa payment intent (with sig field set). */
  payload: PaymentIntent;
  /** The URL this payment is authorized for. */
  resource: string;
  /** Unix expiry timestamp matching the intent.exp. */
  expires: number;
}

/**
 * The 402 response headers from a capability that accepts x402.
 */
export interface X402RequiredHeaders {
  /** The payment amount in USD cents. */
  "x-payment-amount": string;
  /** The payment URL. */
  "x-payment-url": string;
  /** Accepted payment schemes, comma-separated. */
  "x-payment-schemes": string;
  /** ISO 4217 currency code. */
  "x-payment-currency": string;
}

// ---------------------------------------------------------------------------
// X402Rail
// ---------------------------------------------------------------------------

export interface X402RailOptions {
  /** Base URL of the capability being paid for. */
  capabilityUrl: string;
}

/**
 * X402Rail — wrap a Stoa payment intent as an x402 payment voucher.
 *
 * Usage:
 *  1. Call the capability endpoint — receive 402 with payment headers.
 *  2. Create a Stoa payment intent and sign it.
 *  3. Call x402Rail.buildVoucher(intent, url) → X402PaymentVoucher.
 *  4. Encode the voucher as base64url and send as `X-Payment` header.
 *  5. Retry the original request with the payment header.
 *
 * @example
 * ```ts
 * const rail = new X402Rail({ capabilityUrl: "https://cal.tryvext.com/api/schedule" });
 * const voucher = rail.buildVoucher(signedIntent, "https://cal.tryvext.com/api/schedule");
 * const header = rail.encodeVoucher(voucher);
 * // headers: { "X-Payment": header }
 * ```
 */
export class X402Rail {
  private readonly capabilityUrl: string;

  constructor(opts: X402RailOptions) {
    this.capabilityUrl = opts.capabilityUrl;
  }

  /**
   * Parse the 402 response headers into a structured object.
   * Throws if required headers are missing.
   */
  parseRequiredHeaders(headers: Record<string, string>): X402RequiredHeaders {
    const required: Array<keyof X402RequiredHeaders> = [
      "x-payment-amount",
      "x-payment-url",
      "x-payment-schemes",
      "x-payment-currency",
    ];

    for (const key of required) {
      if (!headers[key]) {
        throw new Error(
          `x402: missing required header '${key}' in 402 response`
        );
      }
    }

    return headers as X402RequiredHeaders;
  }

  /**
   * Build an x402 payment voucher from a signed Stoa payment intent.
   *
   * The intent must already be signed (intent.sig set) before calling this.
   */
  buildVoucher(intent: PaymentIntent, resource: string): X402PaymentVoucher {
    if (!intent.sig) {
      throw new Error(
        "x402: payment intent must be signed before building a voucher (call signIntent first)"
      );
    }

    if (!intent.exp) {
      throw new Error("x402: payment intent must have an exp field");
    }

    return {
      x402Version: 1,
      scheme: "stoa-intent",
      payload: intent,
      resource,
      expires: intent.exp,
    };
  }

  /**
   * Encode the voucher as a base64url string for the X-Payment header.
   */
  encodeVoucher(voucher: X402PaymentVoucher): string {
    const json = JSON.stringify(voucher);
    return Buffer.from(json).toString("base64url");
  }

  /**
   * Decode an X-Payment header value back into a voucher.
   * Used on the capability/vendor side to verify the payment.
   */
  decodeVoucher(header: string): X402PaymentVoucher {
    try {
      const json = Buffer.from(header, "base64url").toString("utf8");
      return JSON.parse(json) as X402PaymentVoucher;
    } catch {
      throw new Error("x402: could not decode X-Payment header value");
    }
  }

  /**
   * Stub: submit the payment and return a settlement.
   * In production this posts the voucher to the x-payment-url.
   */
  async settle(intent: PaymentIntent): Promise<Settlement> {
    const now = Math.floor(Date.now() / 1000);

    // Stub: in production, POST to the capability's payment_url with the voucher
    const _requestShape = {
      url: this.capabilityUrl,
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Payment": this.encodeVoucher(
          this.buildVoucher(intent, this.capabilityUrl)
        ),
      },
    };

    return {
      intent_id: intent.id ?? intent.idem_key,
      idem_key: intent.idem_key,
      state: "cleared",
      rail: "x402-escrow",
      rail_ref: `x402_stub_${intent.idem_key}`,
      updated_at: now,
    };
  }
}
