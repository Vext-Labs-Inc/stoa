/**
 * Stoa Pay — Wallet
 *
 * The Wallet class manages the full lifecycle of an agent wallet:
 * authorization, capture, refund, and void. It is backed by a WalletStore
 * interface so the same class works with in-memory (default), Durable
 * Objects (v0.3), and Postgres (v0.3) backends.
 *
 * Spec reference: STOA.md §10.1
 */

import type {
  WalletAddress,
  WalletBalance,
  PaymentIntent,
  Authorization,
  Currency,
} from "./types.js";

// ---------------------------------------------------------------------------
// WalletStore interface — pluggable persistence
// ---------------------------------------------------------------------------

/**
 * Implement this interface to back a Wallet with a real database.
 *
 * The in-memory implementation (MemoryWalletStore) ships in this package
 * and is suitable for tests and local development. Durable Objects and
 * Postgres implementations ship in v0.3.
 */
export interface WalletStore {
  getBalance(address: WalletAddress): Promise<WalletBalance | undefined>;
  setBalance(balance: WalletBalance): Promise<void>;
  getAuthorization(intentId: string): Promise<Authorization | undefined>;
  setAuthorization(auth: Authorization): Promise<void>;
  listAuthorizations(address: WalletAddress): Promise<Authorization[]>;
}

// ---------------------------------------------------------------------------
// In-memory WalletStore (ships with the package)
// ---------------------------------------------------------------------------

export class MemoryWalletStore implements WalletStore {
  private balances = new Map<WalletAddress, WalletBalance>();
  private authorizations = new Map<string, Authorization>();

  async getBalance(address: WalletAddress): Promise<WalletBalance | undefined> {
    return this.balances.get(address);
  }

  async setBalance(balance: WalletBalance): Promise<void> {
    this.balances.set(balance.address, balance);
  }

  async getAuthorization(intentId: string): Promise<Authorization | undefined> {
    return this.authorizations.get(intentId);
  }

  async setAuthorization(auth: Authorization): Promise<void> {
    this.authorizations.set(auth.intent_id, auth);
  }

  async listAuthorizations(address: WalletAddress): Promise<Authorization[]> {
    return [...this.authorizations.values()].filter(
      (a) => a.wallet === address
    );
  }
}

// ---------------------------------------------------------------------------
// Wallet errors
// ---------------------------------------------------------------------------

export class InsufficientFundsError extends Error {
  constructor(
    public readonly wallet: WalletAddress,
    public readonly requested: number,
    public readonly available: number,
    public readonly currency: Currency
  ) {
    super(
      `Wallet ${wallet} has insufficient ${currency} funds: requested ${requested} cents, available ${available} cents`
    );
    this.name = "InsufficientFundsError";
  }
}

export class AuthorizationNotFoundError extends Error {
  constructor(public readonly intentId: string) {
    super(`Authorization not found for intent ${intentId}`);
    this.name = "AuthorizationNotFoundError";
  }
}

export class AuthorizationStateError extends Error {
  constructor(
    public readonly intentId: string,
    public readonly currentState: string,
    public readonly requiredState: string
  ) {
    super(
      `Authorization ${intentId} is in state '${currentState}', expected '${requiredState}'`
    );
    this.name = "AuthorizationStateError";
  }
}

// ---------------------------------------------------------------------------
// Wallet class
// ---------------------------------------------------------------------------

export interface WalletOptions {
  store?: WalletStore;
  /** Initial seed balance in cents per currency. Used in tests. */
  seed?: Partial<Record<Currency, number>>;
}

/**
 * Agent wallet — manages the balance and authorization lifecycle for one wallet address.
 *
 * @example
 * ```ts
 * const wallet = new Wallet("urn:stoa:wallet:agent:cyber-7", { seed: { USD: 10_000 } });
 *
 * const auth = await wallet.authorize(intent);
 * // ... capability call ...
 * const receipt = await wallet.capture(intent.id);
 * ```
 */
export class Wallet {
  private readonly store: WalletStore;
  private readonly address: WalletAddress;

  constructor(address: WalletAddress, opts: WalletOptions = {}) {
    this.address = address;
    this.store = opts.store ?? new MemoryWalletStore();

    if (opts.seed) {
      // Eagerly seed the balance (sync-ish — we call setBalance async but don't await here)
      // Callers using seed should await wallet.seed(opts.seed) after construction if exact ordering matters.
      void this._applySeed(opts.seed);
    }
  }

  private async _applySeed(seed: Partial<Record<Currency, number>>): Promise<void> {
    const now = Math.floor(Date.now() / 1000);
    const existing = await this.store.getBalance(this.address);
    const balances: Record<string, number> = existing?.balances ?? {};
    const holds: Record<string, number> = existing?.holds ?? {};

    for (const [currency, amount] of Object.entries(seed)) {
      balances[currency] = (balances[currency] ?? 0) + (amount ?? 0);
    }

    await this.store.setBalance({
      address: this.address,
      balances,
      holds,
      available: this._computeAvailable(balances, holds),
      as_of: now,
    });
  }

  /**
   * Manually seed balance (awaitable version). Use in tests.
   */
  async seed(amounts: Partial<Record<Currency, number>>): Promise<void> {
    await this._applySeed(amounts);
  }

  /**
   * Return the current balance state for this wallet.
   * Creates a zero balance if the wallet has never been used.
   */
  async available(): Promise<WalletBalance> {
    const now = Math.floor(Date.now() / 1000);
    const existing = await this.store.getBalance(this.address);
    if (existing) return existing;

    const zero: WalletBalance = {
      address: this.address,
      balances: {},
      holds: {},
      available: {},
      as_of: now,
    };
    await this.store.setBalance(zero);
    return zero;
  }

  /**
   * Authorize a payment. Places a hold on the wallet for the intent amount.
   *
   * - Idempotent: calling with the same idem_key returns the existing authorization.
   * - Throws InsufficientFundsError if available funds are too low.
   *
   * @returns The authorization record.
   */
  async authorize(intent: PaymentIntent): Promise<Authorization> {
    const intentId = intent.id ?? intent.idem_key;
    const now = Math.floor(Date.now() / 1000);

    // Idempotency check — return existing if same idem_key was already authorized
    const existing = await this.store.getAuthorization(intentId);
    if (existing) return existing;

    const balance = await this.available();
    const currency = intent.currency;
    const currentAvailable = balance.available[currency] ?? 0;

    if (currentAvailable < intent.amount_cents) {
      throw new InsufficientFundsError(
        this.address,
        intent.amount_cents,
        currentAvailable,
        currency
      );
    }

    // Place the hold
    const newHolds = { ...balance.holds };
    newHolds[currency] = (newHolds[currency] ?? 0) + intent.amount_cents;

    const updatedBalance: WalletBalance = {
      ...balance,
      holds: newHolds,
      available: this._computeAvailable(balance.balances, newHolds),
      as_of: now,
    };
    await this.store.setBalance(updatedBalance);

    const auth: Authorization = {
      intent_id: intentId,
      idem_key: intent.idem_key,
      wallet: this.address,
      amount_cents: intent.amount_cents,
      currency,
      state: "open",
      created_at: now,
      updated_at: now,
    };
    await this.store.setAuthorization(auth);
    return auth;
  }

  /**
   * Capture a previously authorized payment.
   *
   * - Idempotent: capturing an already-captured intent is a no-op.
   * - Throws AuthorizationStateError if the intent is voided or refunded.
   */
  async capture(intentId: string): Promise<Authorization> {
    const auth = await this._requireAuth(intentId);

    if (auth.state === "captured") return auth; // idempotent

    if (auth.state !== "open") {
      throw new AuthorizationStateError(intentId, auth.state, "open");
    }

    const now = Math.floor(Date.now() / 1000);
    const balance = await this.available();
    const currency = auth.currency;

    // Release hold and debit balance
    const newHolds = { ...balance.holds };
    newHolds[currency] = Math.max(0, (newHolds[currency] ?? 0) - auth.amount_cents);

    const newBalances = { ...balance.balances };
    newBalances[currency] = (newBalances[currency] ?? 0) - auth.amount_cents;

    await this.store.setBalance({
      ...balance,
      balances: newBalances,
      holds: newHolds,
      available: this._computeAvailable(newBalances, newHolds),
      as_of: now,
    });

    const updated: Authorization = { ...auth, state: "captured", updated_at: now };
    await this.store.setAuthorization(updated);
    return updated;
  }

  /**
   * Refund a captured payment. Returns funds to the wallet balance.
   *
   * - Only callable on captured authorizations.
   * - Idempotent: refunding an already-refunded intent is a no-op.
   */
  async refund(intentId: string): Promise<Authorization> {
    const auth = await this._requireAuth(intentId);

    if (auth.state === "refunded") return auth; // idempotent

    if (auth.state !== "captured") {
      throw new AuthorizationStateError(intentId, auth.state, "captured");
    }

    const now = Math.floor(Date.now() / 1000);
    const balance = await this.available();
    const currency = auth.currency;

    const newBalances = { ...balance.balances };
    newBalances[currency] = (newBalances[currency] ?? 0) + auth.amount_cents;

    await this.store.setBalance({
      ...balance,
      balances: newBalances,
      available: this._computeAvailable(newBalances, balance.holds),
      as_of: now,
    });

    const updated: Authorization = { ...auth, state: "refunded", updated_at: now };
    await this.store.setAuthorization(updated);
    return updated;
  }

  /**
   * Void an open authorization. Releases the hold without debiting.
   *
   * - Only callable on open authorizations.
   * - Idempotent: voiding an already-voided intent is a no-op.
   */
  async void(intentId: string): Promise<Authorization> {
    const auth = await this._requireAuth(intentId);

    if (auth.state === "voided") return auth; // idempotent

    if (auth.state !== "open") {
      throw new AuthorizationStateError(intentId, auth.state, "open");
    }

    const now = Math.floor(Date.now() / 1000);
    const balance = await this.available();
    const currency = auth.currency;

    const newHolds = { ...balance.holds };
    newHolds[currency] = Math.max(0, (newHolds[currency] ?? 0) - auth.amount_cents);

    await this.store.setBalance({
      ...balance,
      holds: newHolds,
      available: this._computeAvailable(balance.balances, newHolds),
      as_of: now,
    });

    const updated: Authorization = { ...auth, state: "voided", updated_at: now };
    await this.store.setAuthorization(updated);
    return updated;
  }

  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------

  private async _requireAuth(intentId: string): Promise<Authorization> {
    const auth = await this.store.getAuthorization(intentId);
    if (!auth) throw new AuthorizationNotFoundError(intentId);
    return auth;
  }

  private _computeAvailable(
    balances: Record<string, number>,
    holds: Record<string, number>
  ): Record<string, number> {
    const available: Record<string, number> = {};
    const allCurrencies = new Set([
      ...Object.keys(balances),
      ...Object.keys(holds),
    ]);
    for (const cur of allCurrencies) {
      available[cur] = (balances[cur] ?? 0) - (holds[cur] ?? 0);
    }
    return available;
  }
}
