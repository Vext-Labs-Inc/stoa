/**
 * @stoa/pay — Wallet tests
 *
 * Tests cover the full authorize → capture → refund lifecycle,
 * idempotency guarantees, void mechanics, and balance accounting.
 */

import { describe, it, expect, beforeEach } from "vitest";
import {
  Wallet,
  MemoryWalletStore,
  InsufficientFundsError,
  AuthorizationNotFoundError,
  AuthorizationStateError,
} from "../src/wallet.js";
import type { PaymentIntent } from "../src/types.js";

// ---------------------------------------------------------------------------
// Test fixtures
// ---------------------------------------------------------------------------

function makeIntent(overrides: Partial<PaymentIntent> = {}): PaymentIntent {
  const base: PaymentIntent = {
    id: "pi_01HZTEST00000000000000001",
    agent_did: "did:web:hive.vext.ai",
    cap_urn: "urn:stoa:cap:hubspot.contacts.create@2.3.1",
    amount_cents: 100,
    currency: "USD",
    settlement_rail: "prepaid",
    idem_key: "test-idem-key-001",
    ts: Math.floor(Date.now() / 1000) - 10,
    exp: Math.floor(Date.now() / 1000) + 290,
  };
  return { ...base, ...overrides };
}

let store: MemoryWalletStore;
let wallet: Wallet;

beforeEach(async () => {
  store = new MemoryWalletStore();
  wallet = new Wallet("urn:stoa:wallet:agent:cyber-7", { store });
  // Seed $200.00
  await wallet.seed({ USD: 20_000 });
});

// ---------------------------------------------------------------------------
// Available balance
// ---------------------------------------------------------------------------

describe("Wallet.available()", () => {
  it("returns zero balance for a fresh wallet with no seed", async () => {
    const empty = new Wallet("urn:stoa:wallet:agent:fresh", { store });
    const bal = await empty.available();
    expect(bal.balances).toEqual({});
    expect(bal.holds).toEqual({});
    expect(bal.available).toEqual({});
  });

  it("reflects seeded balance", async () => {
    const bal = await wallet.available();
    expect(bal.balances["USD"]).toBe(20_000);
    expect(bal.holds["USD"] ?? 0).toBe(0);
    expect(bal.available["USD"]).toBe(20_000);
  });
});

// ---------------------------------------------------------------------------
// Authorize
// ---------------------------------------------------------------------------

describe("Wallet.authorize()", () => {
  it("places a hold and reduces available balance", async () => {
    const intent = makeIntent({ amount_cents: 300 });
    await wallet.authorize(intent);

    const bal = await wallet.available();
    expect(bal.holds["USD"]).toBe(300);
    expect(bal.available["USD"]).toBe(20_000 - 300);
    expect(bal.balances["USD"]).toBe(20_000); // balance itself not debited yet
  });

  it("returns idempotent result on duplicate idem_key", async () => {
    const intent = makeIntent();
    const first = await wallet.authorize(intent);
    const second = await wallet.authorize(intent);
    expect(first.intent_id).toBe(second.intent_id);
    expect(first.state).toBe("open");

    // Balance not double-held
    const bal = await wallet.available();
    expect(bal.holds["USD"]).toBe(intent.amount_cents);
  });

  it("throws InsufficientFundsError when funds are too low", async () => {
    const bigIntent = makeIntent({ amount_cents: 99_999 });
    await expect(wallet.authorize(bigIntent)).rejects.toThrow(
      InsufficientFundsError
    );
  });

  it("allows multiple concurrent authorizations up to balance limit", async () => {
    const i1 = makeIntent({ idem_key: "a", id: "pi_01HZTEST00000000000000001", amount_cents: 10_000 });
    const i2 = makeIntent({ idem_key: "b", id: "pi_01HZTEST00000000000000002", amount_cents: 10_000 });
    await wallet.authorize(i1);
    await wallet.authorize(i2);

    const i3 = makeIntent({ idem_key: "c", id: "pi_01HZTEST00000000000000003", amount_cents: 1 });
    await expect(wallet.authorize(i3)).rejects.toThrow(InsufficientFundsError);
  });
});

// ---------------------------------------------------------------------------
// Capture
// ---------------------------------------------------------------------------

describe("Wallet.capture()", () => {
  it("debits balance and releases hold after capture", async () => {
    const intent = makeIntent({ amount_cents: 500 });
    const auth = await wallet.authorize(intent);
    await wallet.capture(auth.intent_id);

    const bal = await wallet.available();
    expect(bal.balances["USD"]).toBe(20_000 - 500);
    expect(bal.holds["USD"] ?? 0).toBe(0);
    expect(bal.available["USD"]).toBe(20_000 - 500);
  });

  it("is idempotent — double capture returns same state", async () => {
    const intent = makeIntent();
    const auth = await wallet.authorize(intent);
    const first = await wallet.capture(auth.intent_id);
    const second = await wallet.capture(auth.intent_id);
    expect(first.state).toBe("captured");
    expect(second.state).toBe("captured");

    // Balance not double-debited
    const bal = await wallet.available();
    expect(bal.balances["USD"]).toBe(20_000 - intent.amount_cents);
  });

  it("throws AuthorizationNotFoundError for unknown intent_id", async () => {
    await expect(wallet.capture("unknown-intent-id")).rejects.toThrow(
      AuthorizationNotFoundError
    );
  });

  it("throws AuthorizationStateError if already voided", async () => {
    const intent = makeIntent({ idem_key: "void-then-capture" });
    const auth = await wallet.authorize(intent);
    await wallet.void(auth.intent_id);
    await expect(wallet.capture(auth.intent_id)).rejects.toThrow(
      AuthorizationStateError
    );
  });
});

// ---------------------------------------------------------------------------
// Refund
// ---------------------------------------------------------------------------

describe("Wallet.refund()", () => {
  it("returns funds to balance after refund", async () => {
    const intent = makeIntent({ amount_cents: 750 });
    const auth = await wallet.authorize(intent);
    await wallet.capture(auth.intent_id);

    const balAfterCapture = await wallet.available();
    expect(balAfterCapture.balances["USD"]).toBe(20_000 - 750);

    await wallet.refund(auth.intent_id);

    const balAfterRefund = await wallet.available();
    expect(balAfterRefund.balances["USD"]).toBe(20_000);
  });

  it("is idempotent — double refund is a no-op", async () => {
    const intent = makeIntent({ idem_key: "refund-idem" });
    const auth = await wallet.authorize(intent);
    await wallet.capture(auth.intent_id);
    const r1 = await wallet.refund(auth.intent_id);
    const r2 = await wallet.refund(auth.intent_id);
    expect(r1.state).toBe("refunded");
    expect(r2.state).toBe("refunded");

    // Balance not double-credited
    const bal = await wallet.available();
    expect(bal.balances["USD"]).toBe(20_000);
  });

  it("throws AuthorizationStateError if not captured", async () => {
    const intent = makeIntent({ idem_key: "open-refund-fail" });
    const auth = await wallet.authorize(intent);
    await expect(wallet.refund(auth.intent_id)).rejects.toThrow(
      AuthorizationStateError
    );
  });
});

// ---------------------------------------------------------------------------
// Void
// ---------------------------------------------------------------------------

describe("Wallet.void()", () => {
  it("releases hold without debiting balance", async () => {
    const intent = makeIntent({ amount_cents: 200 });
    const auth = await wallet.authorize(intent);

    const balBeforeVoid = await wallet.available();
    expect(balBeforeVoid.holds["USD"]).toBe(200);
    expect(balBeforeVoid.available["USD"]).toBe(20_000 - 200);

    await wallet.void(auth.intent_id);

    const balAfterVoid = await wallet.available();
    expect(balAfterVoid.holds["USD"] ?? 0).toBe(0);
    expect(balAfterVoid.balances["USD"]).toBe(20_000); // not debited
    expect(balAfterVoid.available["USD"]).toBe(20_000);
  });

  it("is idempotent — double void is a no-op", async () => {
    const intent = makeIntent({ idem_key: "double-void" });
    const auth = await wallet.authorize(intent);
    await wallet.void(auth.intent_id);
    const second = await wallet.void(auth.intent_id);
    expect(second.state).toBe("voided");
  });

  it("throws AuthorizationStateError if already captured", async () => {
    const intent = makeIntent({ idem_key: "capture-then-void" });
    const auth = await wallet.authorize(intent);
    await wallet.capture(auth.intent_id);
    await expect(wallet.void(auth.intent_id)).rejects.toThrow(
      AuthorizationStateError
    );
  });
});
