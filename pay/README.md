# @stoa/pay

Agent-native payment layer for the Stoa open substrate. Every agent has a wallet. Capabilities charge the wallet directly. Sub-cent micropayments. Cross-vendor settlement on a daily clearing run. Multi-rail support: Stripe, x402 escrow, ACH, and prepaid foundation credits.

Spec: [STOA.md §10 — Pay: agent wallets, payment intents, rails, clearing](https://github.com/stoa-spec/stoa-spec)

---

## Install

```bash
npm install @stoa/pay jose zod
```

---

## The wallet model

Each agent in a Stoa hive has a wallet identified by a URN:

```
urn:stoa:wallet:<scope>:<id>
```

Scopes:

| Scope | Who owns it | Example |
|---|---|---|
| `agent` | A single agent instance | `urn:stoa:wallet:agent:cyber-7` |
| `hive` | The hive as a whole | `urn:stoa:wallet:hive:vext` |
| `user` | A human user who delegated budget | `urn:stoa:wallet:user:u_01HK` |
| `vendor` | A capability vendor receiving payment | `urn:stoa:wallet:vendor:hubspot` |

The wallet lifecycle follows a strict authorize → capture → (refund | void) model to prevent double-spending and allow capability invocations to fail cleanly without leaking funds.

---

## Payment intents

A `PaymentIntent` is a signed authorization from an agent to pay for a capability invocation. The agent creates and signs the intent before calling the capability. The capability verifies the intent and, if satisfied, performs the action and triggers settlement.

```ts
import { signIntent } from "@stoa/pay";
import { generateKeyPair } from "jose";

const { privateKey } = await generateKeyPair("ES256");

const signed = await signIntent({
  agent_did: "did:web:hive.vext.ai",
  cap_urn: "urn:stoa:cap:hubspot.contacts.create@2.3.1",
  amount_cents: 3,
  currency: "USD",
  settlement_rail: "prepaid",
  idem_key: "run-42-action-7",
  ts: Math.floor(Date.now() / 1000),
  exp: Math.floor(Date.now() / 1000) + 300,
}, privateKey, { kid: "did:web:hive.vext.ai#key-1" });

console.log(signed.sig); // compact JWS: "eyJhbGci..."
```

Intents are signed as ES256 JWS over the canonical (alphabetically sorted) JSON of the intent body. The signature is in the `sig` field and can be verified by the capability vendor.

### Idempotency

Every intent carries an `idem_key`. Submitting the same `idem_key` from the same agent twice always produces the same result. This makes agent retries safe.

---

## The four rails

Vendors declare which rails they accept in their capability manifest. Agents select the rail that is cheapest and available for their wallet type.

### 1. Stripe (`stripe`, `stripe-connect`)

Card-backed PaymentIntents with manual capture. Best for:
- Payments over $0.50 (Stripe's minimum)
- Consumer-facing vendors with existing Stripe accounts
- Stripe Connect for marketplace-style platform splits

The rail uses manual capture mode: the agent authorizes first (holds funds), then captures after the capability succeeds. If the capability fails, the agent voids the authorization and the hold releases automatically.

### 2. x402 escrow (`x402-escrow`)

HTTP 402 Payment Required protocol. The capability returns a 402 response with `X-Payment-URL`, `X-Payment-Amount`, and `X-Payment-Schemes` headers. The agent wraps its Stoa payment intent as an x402 payment voucher in the `X-Payment` header and retries.

Best for:
- Capabilities with sub-second latency requirements (no Stripe roundtrip)
- Micropayments in the 1¢–$1.00 range
- Vendors that want to accept payments without a Stripe account

### 3. ACH (`ach`)

Invoice-style, batch-settled. Intents accumulate during a clearing window (daily) and are submitted as a NACHA ACH batch. Settlement lag is T+1 to T+5 business days.

Best for:
- High-value settlements (>$10) to corporate vendors
- Bulk payouts at end of month
- Vendors that require bank transfers over card rails

### 4. Prepaid foundation float (`prepaid`)

The agent's hive pre-funds a float account with the foundation. Debits are instant; the foundation batch-reconciles weekly against vendor receipts and covers the difference via ACH or Stripe to vendors.

Best for:
- Micropayments under 1¢ (where Stripe's $0.30 floor makes card rails unviable)
- Bootstrap-tier hives that haven't set up a Stripe account yet
- High-frequency capability calls where any authorization lag is unacceptable

### Choosing a rail

```
amount < $0.005   → prepaid (only viable option)
$0.005–$0.50      → prepaid or x402
$0.50–$10.00      → stripe or x402
>$10.00           → stripe-connect or ach
corporate billing → vendor-invoice (net-30)
```

---

## Wallet operations

```ts
import { Wallet } from "@stoa/pay";

const wallet = new Wallet("urn:stoa:wallet:agent:cyber-7");
await wallet.seed({ USD: 10_000 }); // $100.00 seed for development

// Check balance
const balance = await wallet.available();
// { balances: { USD: 10000 }, holds: {}, available: { USD: 10000 }, ... }

// Authorize (places a hold)
const auth = await wallet.authorize(intent);

// Capture (debit balance, release hold)
const captured = await wallet.capture(intent.idem_key);

// Refund (return funds to balance after capture)
const refunded = await wallet.refund(intent.idem_key);

// Void (release hold without debiting — use when capability fails)
const voided = await wallet.void(intent.idem_key);
```

The `Wallet` class is backed by a `WalletStore` interface. The default implementation is in-memory (`MemoryWalletStore`). Cloudflare Durable Objects and Postgres implementations ship in v0.3.

---

## The clearing run

Once per day the foundation runs a clearing job that:

1. Collects all cleared settlements across all rails.
2. Issues a signed receipt for each cleared intent.
3. Aggregates totals per agent, per capability, and per rail.
4. Computes a Merkle root over the receipt set.
5. Signs the report with the foundation's ES256 key.
6. Publishes the report to R2 and emits the Merkle root to the Stoa bus.

```ts
import { clearingRun } from "@stoa/pay";

const report = await clearingRun("2026-05-10", [
  { intent: intent1, settlement: settlement1 },
  { intent: intent2, settlement: settlement2 },
]);

console.log(report.merkle_root);           // "a4b2c..."
console.log(report.counts);               // { cleared: 2, refunded: 0, ... }
console.log(report.totals_by_rail);       // { prepaid: 6, stripe: 300 }
console.log(report.receipts[0].receipt_id); // "rcpt_01HZTEST..."
```

The report is itself an immutable artifact. Anyone can verify it by recomputing the Merkle root over the receipt IDs and checking it against the foundation signature.

---

## End-to-end example

Agent calls a cap → gets a receipt → intent settles via rail → daily clearing.

```ts
import { Wallet, signIntent, clearingRun } from "@stoa/pay";
import { PrepaidRail } from "@stoa/pay";
import { generateKeyPair } from "jose";

// --- Setup ---
const { privateKey } = await generateKeyPair("ES256");
const wallet = new Wallet("urn:stoa:wallet:agent:cyber-7");
await wallet.seed({ USD: 10_000 });

const rail = new PrepaidRail({ floatAccountId: "float_vext_main", initialBalanceCents: 10_000 });

// --- Build and sign intent ---
const now = Math.floor(Date.now() / 1000);
const intent = await signIntent({
  agent_did: "did:web:hive.vext.ai",
  cap_urn: "urn:stoa:cap:hubspot.contacts.create@2.3.1",
  amount_cents: 3,
  currency: "USD",
  settlement_rail: "prepaid",
  idem_key: "run-42-action-7",
  ts: now,
  exp: now + 300,
}, privateKey);

// --- Authorize on wallet ---
const auth = await wallet.authorize(intent);

// --- Call the capability (omitted) ---
// const result = await callCapability(intent);

// --- Settle via rail ---
const settlement = await rail.settle(intent);

// --- Capture on wallet ---
await wallet.capture(auth.intent_id);

// --- Daily clearing ---
const report = await clearingRun("2026-05-10", [{ intent, settlement }]);

console.log(report.receipts[0].receipt_id); // "rcpt_..."
console.log(report.totals_by_rail);         // { prepaid: 3 }
```

---

## CLI

```bash
# Check wallet balance (uses in-memory store — shows zero until backed by a real store)
stoa-pay balance urn:stoa:wallet:agent:cyber-7

# Authorize from a JSON file
stoa-pay authorize intent.json --wallet urn:stoa:wallet:agent:cyber-7

# Capture
stoa-pay capture <intent_id> --wallet urn:stoa:wallet:agent:cyber-7

# Refund
stoa-pay refund <intent_id> --wallet urn:stoa:wallet:agent:cyber-7

# Daily clearing (pipe settlements as JSON array on stdin)
echo '[{"intent":...,"settlement":...}]' | stoa-pay clearing 2026-05-10

# Verify a signed intent JWS
stoa-pay verify-intent <jws> --jwk public-key.json

# Sign an intent (dev helper)
stoa-pay sign-intent intent.json --key private-key.json
```

---

## Links

- Stoa spec: https://github.com/stoa-spec/stoa-spec
- STOA.md §10: Pay — agent wallets, intents, rails, clearing
- stoa-identity: ../identity (hive JWT and DID resolution)
- stoa-graph: ../graph (capability graph the clearing run integrates with)
- stoa-bus: ../bus (Merkle root publication after clearing)

---

## License

Apache-2.0. Copyright 2026 Vext Labs Inc.

The Stoa spec is CC-BY-4.0. This runtime package is Apache-2.0.
Everything is open source, forever. See [STOA.md §2](https://github.com/stoa-spec/stoa-spec).
