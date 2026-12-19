# Agent Wallets and Multi-Rail Payments

**Reference:** [pay/](../../pay/) · [spec/STOA.md §10](../../spec/STOA.md#10-cost--settlement--multi-rail)

Stoa ships payment as a first-class protocol primitive. Every capability call has a declared cost. Every agent has a wallet. Multi-step plans enforce a budget ceiling. Settlement runs on multiple rails — Stripe, x402, ACH, and prepaid float — with a daily Merkle-anchored clearing run.

---

## Agent wallets

Every agent, hive, user, and vendor in Stoa can hold a wallet:

```
urn:stoa:wallet:agent:<did>        — per-agent spending wallet
urn:stoa:wallet:hive:<did>         — hive-level budget pool
urn:stoa:wallet:user:<did>         — user-funded wallet (end customer)
urn:stoa:wallet:vendor:<did>       — vendor earnings wallet
```

The wallet lifecycle follows a standard authorize/capture/refund/void pattern with hold accounting:

```typescript
import { StoaPayClient } from '@stoa/sdk/pay';

const pay = new StoaPayClient({ endpoint: 'https://stoa.tryvext.com/v1/pay' });

// 1. Authorize: place a hold on funds
const auth = await pay.authorize({
  wallet: 'urn:stoa:wallet:agent:did:web:agent.acme.com#cyber-7',
  amount_usd: 0.05,
  cap: 'urn:stoa:cap:stripe.charges.create@3.1.0',
  idem_key: 'auth-550e8400',
});
// auth.authorization_id — stable ID for this hold
// auth.held_amount — funds now reserved

// 2. Capture: settle after successful cap execution
const capture = await pay.capture({
  authorization_id: auth.authorization_id,
  final_amount_usd: 0.032,   // actual cost, may be less than authorized
});

// 3. Refund: return funds after failed execution
const refund = await pay.refund({
  authorization_id: auth.authorization_id,
  reason: 'cap_execution_failed',
});
```

---

## The price oracle

Each cap manifest includes cost signals:

```json
{
  "urn": "urn:stoa:cap:stripe.charges.create@3.1.0",
  "cost_signals": {
    "base_cost_usd": 0.029,
    "variable_rate": "0.029 * inputs.amount_usd",
    "p50_latency_ms": 180,
    "p95_latency_ms": 450,
    "reliability_30d": 0.9997
  }
}
```

The `budget_usd` field in the request envelope enforces a per-call ceiling against the oracle's estimated cost. If the estimated cost exceeds `budget_usd`, the server returns `STOA_BUDGET_EXCEEDED` before calling the vendor's API — so no charge occurs.

For plans using the `Plan` builder, the `.budget()` ceiling spans all steps. The `BudgetDO` tracks cumulative spend and halts the plan if the ceiling is reached mid-execution.

---

## Settlement rails

| Rail | Use case | Settlement timing |
|---|---|---|
| `stripe` | Card-funded wallets, B2B invoicing | T+2 days |
| `x402` | Agent-to-agent micropayments, HTTP 402 escrow | Near-instant |
| `ach` | High-volume B2B, NACHA wire | T+3 days |
| `prepaid` | Foundation float, weekly batch settlement | Weekly |

The default rail for agent wallets is `prepaid` (foundation float), which provides the smoothest UX for automated calls. For agent-to-agent payment (one agent paying another for a specialized service), `x402` is the appropriate rail — it uses HTTP 402 as an escrow signal and settles peer-to-peer.

---

## Daily clearing

Every 24 hours, the `clearingRun` process:

1. Collects all `captured` payment intents across all rails.
2. Matches each intent to its Stoa receipt.
3. Computes per-agent, per-cap, and per-rail totals.
4. Emits a SHA-256 Merkle tree over receipt IDs.
5. Signs the clearing report with the foundation's ES256 key.

```json
{
  "date": "2026-05-10",
  "total_cleared_usd": 148923.42,
  "intents_count": 892341,
  "per_rail": {
    "stripe": 87234.10,
    "x402": 41293.20,
    "ach": 15000.00,
    "prepaid": 5396.12
  },
  "merkle_root": "sha256:d4e5f6...",
  "foundation_jws": "eyJhbGciOiJFUzI1NiJ9..."
}
```

This clearing report is published at `https://stoa.tryvext.com/v1/clearing/<YYYY-MM-DD>` and included in the daily Merkle anchor process.

---

## See also

- [pay/](../../pay/) — wallet implementation, rail adapters, clearing
- [spec/STOA.md §10](../../spec/STOA.md#10-cost--settlement--multi-rail) — full architecture
- [concepts/03-sagas.md](03-sagas.md) — how budget enforcement works in multi-step plans
