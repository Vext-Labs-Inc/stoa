/**
 * Stoa Pay — Prepaid (foundation float) rail.
 *
 * Foundation float accounts are pre-funded by the hive operator.
 * Debits are instant (no authorization lag), and the foundation
 * batch-reconciles weekly against actual vendor receipts.
 *
 * This rail is the default for new hives (bootstrap tier) and for
 * sub-cent micropayments where Stripe interchange fees would exceed
 * the payment amount.
 *
 * Stub status: float balance is tracked in-process. In production,
 * float accounts live in the foundation's ledger service.
 *
 * Spec reference: STOA.md §10.3.5
 */

import type { PaymentIntent, Settlement } from "../types.js";

export interface PrepaidRailOptions {
  /** Foundation float account ID (e.g. "float_vext_hive_main"). */
  floatAccountId: string;
  /** Initial float balance in cents. */
  initialBalanceCents?: number;
}

export class PrepaidInsufficientFloatError extends Error {
  constructor(
    public readonly floatAccountId: string,
    public readonly requestedCents: number,
    public readonly availableCents: number
  ) {
    super(
      `Prepaid float account ${floatAccountId} has insufficient balance: ` +
        `requested ${requestedCents} cents, available ${availableCents} cents`
    );
    this.name = "PrepaidInsufficientFloatError";
  }
}

/**
 * PrepaidRail — instant debit from a pre-funded foundation float account.
 *
 * Best for:
 * - Micropayments under 1¢ (Stripe's $0.30 floor makes Stripe unviable)
 * - Bootstrap-tier hives without a Stripe account yet
 * - High-frequency capability calls where authorization lag matters
 */
export class PrepaidRail {
  private readonly floatAccountId: string;
  private balanceCents: number;

  /** Weekly settlement batch, accumulated across calls. */
  private weeklyLedger: Array<{ intent: PaymentIntent; settled_at: number }> = [];

  constructor(opts: PrepaidRailOptions) {
    this.floatAccountId = opts.floatAccountId;
    this.balanceCents = opts.initialBalanceCents ?? 0;
  }

  /**
   * Current float balance in cents.
   */
  get balance(): number {
    return this.balanceCents;
  }

  /**
   * Top up the float account (used by the foundation or hive operator).
   */
  topUp(amountCents: number): void {
    if (amountCents <= 0) {
      throw new Error("Top-up amount must be positive");
    }
    this.balanceCents += amountCents;
  }

  /**
   * Instantly settle an intent from the float balance.
   *
   * Throws PrepaidInsufficientFloatError if the float is too low.
   * Records the payment in the weekly ledger for reconciliation.
   */
  async settle(intent: PaymentIntent): Promise<Settlement> {
    if (intent.amount_cents > this.balanceCents) {
      throw new PrepaidInsufficientFloatError(
        this.floatAccountId,
        intent.amount_cents,
        this.balanceCents
      );
    }

    this.balanceCents -= intent.amount_cents;

    const now = Math.floor(Date.now() / 1000);
    this.weeklyLedger.push({ intent, settled_at: now });

    return {
      intent_id: intent.id ?? intent.idem_key,
      idem_key: intent.idem_key,
      state: "cleared",
      rail: "prepaid",
      rail_ref: `float_${this.floatAccountId}_${intent.idem_key}`,
      updated_at: now,
      settled_amount_cents: intent.amount_cents,
    };
  }

  /**
   * Flush the weekly ledger for reconciliation.
   *
   * Returns the ledger entries and resets the accumulator.
   * The foundation reconciles these against vendor receipts weekly.
   *
   * In production, this posts the ledger to the foundation's
   * reconciliation API, which triggers an ACH or Stripe transfer
   * to each vendor.
   */
  flushWeeklyLedger(): Array<{ intent: PaymentIntent; settled_at: number }> {
    const batch = this.weeklyLedger;
    this.weeklyLedger = [];
    return batch;
  }

  /**
   * Total amount of unsettled entries in the weekly ledger.
   */
  get pendingReconciliationCents(): number {
    return this.weeklyLedger.reduce(
      (sum, { intent }) => sum + intent.amount_cents,
      0
    );
  }
}
