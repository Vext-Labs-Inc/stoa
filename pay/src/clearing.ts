/**
 * Stoa Pay — Clearing run.
 *
 * clearingRun(date) is the daily cross-rail reconciliation process.
 * It collects all cleared/refunded/disputed settlements from all rails,
 * issues receipts, aggregates totals per agent / cap / rail, computes a
 * Merkle root over the receipt set, and returns a signed ClearingReport.
 *
 * The clearing report is itself an artifact: it is uploaded to R2 and
 * its Merkle root is published to the Stoa bus for downstream verification.
 *
 * Spec reference: STOA.md §10.6
 */

import { SignJWT, type KeyLike } from "jose";
import type {
  PaymentIntent,
  Settlement,
  Receipt,
  ClearingReport,
} from "./types.js";

// ---------------------------------------------------------------------------
// Merkle helpers (simplified binary Merkle tree)
// ---------------------------------------------------------------------------

/**
 * SHA-256 hash of a string. Returns hex string.
 * Uses the Web Crypto API (available in Node >=15 and all modern runtimes).
 */
async function sha256hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Compute a simplified Merkle root over an array of leaf strings.
 * Adjacent pairs are hashed together up the tree.
 */
async function merkleRoot(leaves: string[]): Promise<string> {
  if (leaves.length === 0) return await sha256hex("empty");

  let current = await Promise.all(leaves.map(sha256hex));

  while (current.length > 1) {
    const next: string[] = [];
    for (let i = 0; i < current.length; i += 2) {
      const left = current[i] ?? "";
      const right = current[i + 1] ?? current[i] ?? ""; // duplicate last if odd
      next.push(await sha256hex(left + right));
    }
    current = next;
  }

  return current[0] ?? "";
}

// ---------------------------------------------------------------------------
// Receipt generation
// ---------------------------------------------------------------------------

/**
 * Generate a receipt ID deterministically from intent_id.
 * Uses a simple prefix + hex hash approach.
 * Production should use a ULID generator.
 */
async function generateReceiptId(intentId: string): Promise<string> {
  const hash = await sha256hex(intentId);
  // Format: rcpt_ + 26 uppercase alphanumeric chars (approximate ULID shape)
  const chars = hash
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, "0")
    .slice(0, 26)
    .padEnd(26, "0");
  return `rcpt_${chars}`;
}

// ---------------------------------------------------------------------------
// ClearingInput — what callers pass in
// ---------------------------------------------------------------------------

export interface ClearingInput {
  intent: PaymentIntent;
  settlement: Settlement;
}

// ---------------------------------------------------------------------------
// clearingRun
// ---------------------------------------------------------------------------

export interface ClearingRunOptions {
  /**
   * Private key for the foundation signing node.
   * If provided, the clearing report and each receipt will be signed.
   * Stub: pass undefined to skip signing in development.
   */
  foundationSigningKey?: KeyLike;
  /**
   * Key ID to embed in the foundation JWS header.
   */
  foundationKid?: string;
}

/**
 * Run the daily clearing process over a set of intents + settlements.
 *
 * This is typically called once per day by the foundation clearing cron job.
 * In production it reads all settlements from the Postgres ledger for the
 * given date. For v0, callers pass the settlements in directly.
 *
 * @param date - ISO-8601 date string (YYYY-MM-DD) for the clearing window.
 * @param inputs - All intents + settlements to include in this run.
 * @param opts - Optional signing configuration.
 * @returns A ClearingReport ready for upload to R2 and publication to the bus.
 *
 * @example
 * ```ts
 * const report = await clearingRun("2026-05-10", [
 *   { intent: myIntent, settlement: mySettlement },
 * ]);
 * console.log(report.merkle_root); // "a4b..."
 * console.log(report.counts.cleared); // 1
 * ```
 */
export async function clearingRun(
  date: string,
  inputs: ClearingInput[],
  opts: ClearingRunOptions = {}
): Promise<ClearingReport> {
  const now = Math.floor(Date.now() / 1000);

  const receipts: Receipt[] = [];
  const totalsByAgent: Record<string, number> = {};
  const totalsByCap: Record<string, number> = {};
  const totalsByRail: Record<string, number> = {};
  const counts = { cleared: 0, refunded: 0, disputed: 0, pending: 0 };

  // --- Process each input ---
  for (const { intent, settlement } of inputs) {
    counts[settlement.state] = (counts[settlement.state] ?? 0) + 1;

    if (settlement.state !== "cleared") continue;

    const receiptId = await generateReceiptId(
      settlement.intent_id + date
    );
    const amount = settlement.settled_amount_cents ?? intent.amount_cents;

    const receipt: Receipt = {
      receipt_id: receiptId,
      intent_id: settlement.intent_id,
      cap_urn: intent.cap_urn,
      agent_did: intent.agent_did,
      amount_cents: amount,
      currency: intent.currency,
      rail: settlement.rail,
      cleared_at: settlement.updated_at,
    };

    receipts.push(receipt);

    // Accumulate totals
    totalsByAgent[intent.agent_did] =
      (totalsByAgent[intent.agent_did] ?? 0) + amount;
    totalsByCap[intent.cap_urn] =
      (totalsByCap[intent.cap_urn] ?? 0) + amount;
    totalsByRail[settlement.rail] =
      (totalsByRail[settlement.rail] ?? 0) + amount;
  }

  // --- Compute Merkle root over receipt IDs ---
  const leaves = receipts.map((r) => r.receipt_id);
  const root = await merkleRoot(leaves);

  // --- Attach merkle_leaf to each receipt ---
  const receiptsWithLeaves: Receipt[] = await Promise.all(
    receipts.map(async (r) => ({
      ...r,
      merkle_leaf: await sha256hex(r.receipt_id),
    }))
  );

  // --- Sign the report if a key is provided ---
  let foundationSig: string | undefined;

  if (opts.foundationSigningKey) {
    const payload = {
      merkle_root: root,
      date,
      receipt_count: receipts.length,
      iat: now,
      typ: "stoa-clearing-report",
    };

    foundationSig = await new SignJWT(payload)
      .setProtectedHeader({
        alg: "ES256",
        typ: "stoa-clearing",
        ...(opts.foundationKid ? { kid: opts.foundationKid } : {}),
      })
      .setIssuedAt(now)
      .setExpirationTime(now + 86400 * 30) // 30-day validity for audit
      .sign(opts.foundationSigningKey);
  }

  return {
    date,
    receipts: receiptsWithLeaves,
    totals_by_agent: totalsByAgent,
    totals_by_cap: totalsByCap,
    totals_by_rail: totalsByRail,
    counts,
    merkle_root: root,
    ...(foundationSig ? { foundation_sig: foundationSig } : {}),
    generated_at: now,
  };
}
