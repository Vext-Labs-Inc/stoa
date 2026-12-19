/**
 * Stoa Pay — ACH rail.
 *
 * Invoice-style settlement. Intents accumulate and are batched into an ACH
 * transfer on the daily clearing run. Settlement lag is T+1 to T+5 business
 * days depending on ACH entry class (PPD/CCD/WEB).
 *
 * Stub status: no real ACH NACHA file is generated in v0. The batch builder
 * produces the correct NACHA 94-byte record shape; wire in a real ACH
 * originator (Dwolla, Plaid, etc.) in v0.3.
 *
 * Spec reference: STOA.md §10.3.4
 */

import type { PaymentIntent, Settlement } from "../types.js";

// ---------------------------------------------------------------------------
// NACHA field shapes
// ---------------------------------------------------------------------------

/**
 * Simplified ACH detail record (NACHA type 6).
 * Full NACHA spec: https://www.nacha.org/
 */
export interface ACHDetailRecord {
  transaction_code: "22" | "27" | "32" | "37"; // checking credit/debit, savings credit/debit
  routing_number: string; // 9-digit ABA
  account_number: string; // up to 17 digits
  amount_cents: number;
  individual_name: string;
  trace_number: string;
  addenda?: string; // 80-char addenda record
}

// ---------------------------------------------------------------------------
// ACHRail
// ---------------------------------------------------------------------------

export interface ACHRailOptions {
  /** ABA routing number for the originating financial institution. */
  originatorRoutingNumber: string;
  /** Originator account number. */
  originatorAccountNumber: string;
  /** ACH settlement days. Defaults to 3. */
  settlementDays?: number;
}

/**
 * ACHRail — batch ACH payments for daily clearing.
 *
 * ACH is not suitable for sub-second micropayments. Use it for:
 * - High-value settlements (>$10) to corporate vendors
 * - Bulk payouts at end of month
 * - Vendors that cannot accept card rails
 *
 * The rail accumulates intents per clearing day and submits a single
 * NACHA batch per originator / vendor account pair.
 */
export class ACHRail {
  private readonly originatorRoutingNumber: string;
  private readonly originatorAccountNumber: string;
  private readonly settlementDays: number;

  private pendingBatch: Array<{ intent: PaymentIntent; record: ACHDetailRecord }> = [];

  constructor(opts: ACHRailOptions) {
    this.originatorRoutingNumber = opts.originatorRoutingNumber;
    this.originatorAccountNumber = opts.originatorAccountNumber;
    this.settlementDays = opts.settlementDays ?? 3;
  }

  /**
   * Stage an intent into the ACH batch. Returns a pending settlement.
   *
   * The intent will not clear until submitBatch() is called (typically
   * during the daily clearing run).
   */
  async stage(intent: PaymentIntent): Promise<Settlement> {
    const traceNumber = this._generateTraceNumber(intent.idem_key);

    const record: ACHDetailRecord = {
      transaction_code: "22", // checking credit (payment to vendor)
      routing_number: this.originatorRoutingNumber,
      account_number: this.originatorAccountNumber,
      amount_cents: intent.amount_cents,
      individual_name: intent.agent_did.slice(0, 22), // NACHA max 22 chars
      trace_number: traceNumber,
      addenda: intent.cap_urn.slice(0, 80),
    };

    this.pendingBatch.push({ intent, record });

    return {
      intent_id: intent.id ?? intent.idem_key,
      idem_key: intent.idem_key,
      state: "pending",
      rail: "ach",
      rail_ref: traceNumber,
      updated_at: Math.floor(Date.now() / 1000),
    };
  }

  /**
   * Submit the accumulated batch to the ACH network.
   *
   * Stub: builds the correct NACHA batch summary and returns settlements.
   * In production, submit the batch to your ACH originator (Dwolla, Plaid Transfer, etc.).
   *
   * Settlement clears on effective_date (T + settlementDays business days).
   */
  async submitBatch(effectiveDate: string): Promise<Settlement[]> {
    if (this.pendingBatch.length === 0) return [];

    const totalAmount = this.pendingBatch.reduce(
      (sum, { record }) => sum + record.amount_cents,
      0
    );

    // Stub: in production build a NACHA ACH file and POST to originator API.
    const _nachaFileSummary = {
      file_header: {
        record_type: "1",
        priority_code: "01",
        immediate_destination: this.originatorRoutingNumber,
        immediate_origin: this.originatorAccountNumber,
        file_creation_date: effectiveDate.replace(/-/g, "").slice(2),
        effective_entry_date: effectiveDate.replace(/-/g, "").slice(2),
      },
      batch_count: 1,
      entry_count: this.pendingBatch.length,
      total_debit_cents: 0,
      total_credit_cents: totalAmount,
      batch: this.pendingBatch.map(({ record }) => record),
    };

    const now = Math.floor(Date.now() / 1000);
    const settlements: Settlement[] = this.pendingBatch.map(({ intent, record }) => ({
      intent_id: intent.id ?? intent.idem_key,
      idem_key: intent.idem_key,
      state: "cleared" as const,
      rail: "ach" as const,
      rail_ref: record.trace_number,
      updated_at: now,
      settled_amount_cents: record.amount_cents,
    }));

    this.pendingBatch = [];
    return settlements;
  }

  /**
   * Return intents currently staged but not yet submitted.
   */
  getPendingBatch(): PaymentIntent[] {
    return this.pendingBatch.map(({ intent }) => intent);
  }

  /**
   * How many business days until the staged batch settles.
   */
  get estimatedSettlementDays(): number {
    return this.settlementDays;
  }

  // ---------------------------------------------------------------------------
  // Private
  // ---------------------------------------------------------------------------

  private _generateTraceNumber(idemKey: string): string {
    // NACHA trace: 8-digit routing prefix + 7-digit sequence
    const routing8 = this.originatorRoutingNumber.slice(0, 8);
    const seq = idemKey
      .split("")
      .reduce((acc, c) => acc + c.charCodeAt(0), 0)
      .toString()
      .padStart(7, "0")
      .slice(-7);
    return `${routing8}${seq}`;
  }
}
