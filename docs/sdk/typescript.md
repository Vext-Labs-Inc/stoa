# TypeScript SDK Reference

**Package:** `@stoa/sdk` · **Source:** [sdk/](../../sdk/)

---

## Installation

```bash
npm install @stoa/sdk
```

Requires Node.js 20+. Works in Cloudflare Workers, Deno, and browser environments (with the `browser` export condition).

---

## `StoaClient`

The primary entry point for calling capabilities.

```typescript
import { StoaClient } from '@stoa/sdk';

const client = new StoaClient(options);
```

### Constructor options

| Option | Type | Required | Description |
|---|---|---|---|
| `endpoint` | `string` | Yes | Base URL of the Stoa server (e.g. `https://stoa.tryvext.com/v1/cap`) |
| `agentJwt` | `string` | At L3+ | JWT issued by your hive |
| `defaultBudgetUsd` | `number` | No | Default per-call budget ceiling |
| `timeout` | `number` | No | Request timeout in milliseconds (default: 30000) |
| `retryPolicy` | `RetryPolicy` | No | Default retry policy for transient errors |
| `fetch` | `typeof fetch` | No | Custom fetch implementation |

### `client.call(cap, inputs, options?)`

Call a single capability.

```typescript
const result = await client.call(
  'urn:stoa:cap:resend.email.send@1.4.0',
  { to: 'alice@example.com', subject: 'Test', html: '<p>Hi</p>' },
  {
    idemKey: '550e8400-e29b-41d4-a716-446655440000',
    budgetUsd: 0.01,
    traceId: '00-4bf9...-1',
  }
);

result.output   // typed output
result.receipt  // StoaReceipt
```

**Options:**

| Option | Type | Description |
|---|---|---|
| `idemKey` | `string` | Idempotency key |
| `budgetUsd` | `number` | Per-call budget ceiling (overrides default) |
| `traceId` | `string` | W3C traceparent |
| `planId` | `string` | Plan ID if this call is a saga step |
| `stepIndex` | `number` | Step index if this call is a saga step |

**Throws:** `StoaError` on all protocol-level errors.

### `client.fetchManifest(capUrn)`

Fetch the capability manifest from the graph.

```typescript
const manifest = await client.fetchManifest('urn:stoa:cap:hubspot.contacts.create@2.3.1');
manifest.urn
manifest.sideEffect
manifest.idempotency
manifest.compensation
manifest.privacyZones
```

### `client.fetchMerkleRoot(date?)`

Fetch the foundation-signed Merkle root for a date (default: today).

```typescript
const root = await client.fetchMerkleRoot('2026-05-10');
root.root       // sha256:... Merkle root hash
root.date       // ISO date
root.jws        // foundation ES256 signature
```

---

## `Plan`

Builder for multi-step saga plans.

```typescript
import { Plan } from '@stoa/sdk';

const result = await new Plan(options?)
  .addStep(capUrn, inputs, stepOptions?)
  .addParallelGroup(steps)
  .budget(amountUsd)
  .onFailure(strategy)
  .execute(executeOptions);
```

### `Plan` constructor options

| Option | Type | Description |
|---|---|---|
| `id` | `string` | Stable plan ID. Auto-generated if omitted. |
| `metadata` | `Record<string, unknown>` | Plan-level metadata, accessible as `$.plan.metadata.*` |

### `.addStep(capUrn, inputs, options?)`

Add a sequential step.

| Option | Type | Description |
|---|---|---|
| `idemKey` | `string` | Step-level idempotency key. Default: `<planId>-step-<index>` |
| `compensation` | `CompensationDecl` | Override the graph's compensation declaration |
| `budgetUsd` | `number` | Step-level budget ceiling |

`inputs` values may use `input_from` syntax to reference prior steps:

```typescript
{ input_from: { to: '$.steps[0].output.email' } }
```

### `.addParallelGroup(steps)`

Add a group of steps that run concurrently. All must complete before the plan advances.

```typescript
.addParallelGroup([
  { cap: 'urn:stoa:cap:slack.messages.send@2.1.0', inputs: { channel: '#ops', text: 'ok' } },
  { cap: 'urn:stoa:cap:pagerduty.incidents.create@1.0.0', inputs: { title: 'Alert' } },
])
```

### `.budget(amountUsd)`

Set the total budget ceiling for all steps in the plan.

### `.onFailure(strategy)`

| Strategy | Behavior |
|---|---|
| `'compensate'` | Run compensation caps for completed steps in reverse order |
| `'abort'` | Stop; leave completed steps as-is |
| `{ strategy: 'retry', maxAttempts, backoffMs, fallback }` | Retry the failed step before falling back |

### `.execute(options)`

Execute the plan.

| Option | Type | Required | Description |
|---|---|---|---|
| `endpoint` | `string` | Yes | Stoa server URL |
| `agentJwt` | `string` | At L3+ | Agent JWT |
| `timeout` | `number` | No | Per-step timeout in ms |

**Returns:** `PlanResult`

```typescript
interface PlanResult {
  outcome: 'succeeded' | 'compensated' | 'compensation_failed';
  sagaId: string;
  planId: string;
  steps: Array<{ cap: string; output: unknown; receiptId: string }>;
  receipts: StoaReceipt[];
  failedAtStep?: number;      // present if outcome !== 'succeeded'
  failedCap?: string;
  failureError?: StoaError;
  compensatedSteps?: number[];
  compensationReceipts?: StoaReceipt[];
}
```

---

## `verify`

Verify a Stoa receipt against the vendor's public key and the foundation Merkle root.

```typescript
import { verify } from '@stoa/sdk';

const result = await verify(receipt, options);
```

### Options

| Option | Type | Description |
|---|---|---|
| `foundationRoot` | `MerkleRoot` | Pre-fetched Merkle root |
| `fetchFoundationRoot` | `boolean` | Fetch the root automatically (default: false) |
| `clockSkewSeconds` | `number` | Allowed clock skew (default: 30) |

### Return value

```typescript
interface VerifyResult {
  valid: boolean;
  reasons: string[];           // non-empty if !valid
  cap: string;
  anchored_at?: string;        // ISO timestamp of Merkle root signing
  merkle_included?: boolean;   // true if receipt is in the Merkle tree
}
```

---

## `loadCaps`

Load cap manifests from the graph for use with LangChain/OpenAI adapter utilities.

```typescript
import { loadCaps } from '@stoa/sdk';

const caps = await loadCaps([
  'urn:stoa:cap:hubspot.contacts.create@2.3.1',
  'urn:stoa:cap:resend.email.send@1.4.0',
]);
```

---

## `StoaError`

Thrown on all protocol-level errors.

```typescript
import { StoaError } from '@stoa/sdk';

try {
  await client.call('urn:stoa:cap:missing@1.0.0', {});
} catch (err) {
  if (err instanceof StoaError) {
    err.code          // 'STOA_CAP_NOT_FOUND'
    err.message       // human-readable
    err.hint          // optional remediation hint
    err.vendorCode    // upstream vendor error code
    err.vendorMessage // upstream vendor error message
    err.httpStatus    // HTTP status code from the server
    err.details       // extra structured data (e.g. Zod validation issues)
  }
}
```

---

## CLI

The SDK ships a CLI:

```bash
npx stoa verify <receipt-file>         # Verify a receipt file (NDJSON or single JSON)
npx stoa pull <cap-urn>                # Pull a cap manifest from the graph
npx stoa search <query>                # Search caps by keyword or intent
npx stoa execute <cap-urn> --inputs '{"key":"value"}'  # Execute a cap from the CLI
```

---

## See also

- [sdk/python.md](python.md) — Python SDK reference
- [quickstart/client.md](../quickstart/client.md) — 5-minute getting started
- [tutorials/02-build-a-client.md](../tutorials/02-build-a-client.md) — hands-on client tutorial
