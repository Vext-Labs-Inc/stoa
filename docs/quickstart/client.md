# Call Your First Cap

This guide walks you from zero to a verified Stoa capability call in under five minutes, in TypeScript and Python.

---

## TypeScript

### Install the SDK

```bash
npm install @stoa/sdk
```

### Call a cap

```typescript
import { StoaClient } from '@stoa/sdk';

const client = new StoaClient({
  endpoint: 'https://stoa.tryvext.com/v1/cap',
  agentJwt: process.env.STOA_AGENT_JWT,   // get one at stoa.tryvext.com/tokens
});

const result = await client.call('urn:stoa:cap:resend.email.send@1.4.0', {
  to: 'alice@example.com',
  subject: 'Hello from Stoa',
  html: '<p>It works.</p>',
});

console.log(result.output.message_id);   // msg_01XY...
console.log(result.receipt.receipt_id);  // rcpt_...
```

That is the complete call. `result.output` is the typed response from Resend's API. `result.receipt` is a signed JWS receipt that proves the call happened.

### Verify the receipt

```typescript
import { verify } from '@stoa/sdk';

const verified = await verify(result.receipt, {
  // foundationRoot is published daily at https://stoa.tryvext.com/v1/merkle/latest
  foundationRoot: await client.fetchMerkleRoot(),
});

console.log(verified.valid);          // true
console.log(verified.cap);            // urn:stoa:cap:resend.email.send@1.4.0
console.log(verified.anchored_at);    // ISO timestamp when Merkle root was signed
```

### Add idempotency

```typescript
import { randomUUID } from 'node:crypto';

// Safe to retry — the email sends exactly once.
const result = await client.call('urn:stoa:cap:resend.email.send@1.4.0', {
  to: 'alice@example.com',
  subject: 'Hello from Stoa',
  html: '<p>It works.</p>',
}, {
  idemKey: randomUUID(),   // store this if you might retry
});
```

If you resend the same `idemKey` within the server's deduplication window (typically 24 hours), the server returns the original response without re-executing the action. The receipt on a replayed response has `outcome: "deduplicated"`.

### Multi-step plan with budget cap

```typescript
import { Plan } from '@stoa/sdk';

const result = await new Plan()
  .addStep('urn:stoa:cap:hubspot.contacts.create@2.3.1', {
    email: 'alice@example.com',
    first_name: 'Alice',
  })
  .addStep('urn:stoa:cap:resend.email.send@1.4.0', {
    // Reference output from step 0 via JSON Path
    input_from: { to: '$.steps[0].output.email' },
    subject: 'Welcome to the platform',
    html: '<p>You are in.</p>',
  })
  .budget(0.10)              // $0.10 ceiling; plan aborts if exceeded
  .onFailure('compensate')   // auto-rollback if any step fails
  .execute({
    endpoint: 'https://stoa.tryvext.com/v1/cap',
    agentJwt: process.env.STOA_AGENT_JWT,
  });

// result.steps[0].output — HubSpot contact ID
// result.steps[1].output — Resend message ID
// result.receipts          — one signed receipt per step
// result.sagaId            — stable ID for the entire plan execution
```

If the email send fails, the `compensate` strategy automatically calls `urn:stoa:cap:hubspot.contacts.delete@*` with the contact ID from step 0. Rollback is declared in the capability graph — your code does not hard-code the compensation logic.

---

## Python

### Install the SDK

```bash
pip install stoa
```

### Call a cap

```python
import asyncio
import os
from stoa import StoaClient

async def main():
    async with StoaClient(
        endpoint="https://stoa.tryvext.com/v1/cap",
        agent_jwt=os.environ["STOA_AGENT_JWT"],
    ) as client:
        result = await client.call(
            "urn:stoa:cap:resend.email.send@1.4.0",
            inputs={
                "to": "alice@example.com",
                "subject": "Hello from Stoa",
                "html": "<p>It works.</p>",
            },
        )
        print(result.output["message_id"])   # msg_01XY...
        print(result.receipt["receipt_id"])  # rcpt_...

asyncio.run(main())
```

### Verify the receipt

```python
from stoa import verify_receipt

verified = await verify_receipt(
    result.receipt,
    foundation_root=await client.fetch_merkle_root(),
)
assert verified.valid
print(verified.cap)            # urn:stoa:cap:resend.email.send@1.4.0
print(verified.anchored_at)    # ISO timestamp
```

### Multi-step plan

```python
from stoa import Plan

result = await (
    Plan()
    .add_step("urn:stoa:cap:hubspot.contacts.create@2.3.1", {
        "email": "alice@example.com",
        "first_name": "Alice",
    })
    .add_step("urn:stoa:cap:resend.email.send@1.4.0", {
        "input_from": {"to": "$.steps[0].output.email"},
        "subject": "Welcome",
        "html": "<p>You are in.</p>",
    })
    .budget(0.10)
    .on_failure("compensate")
    .execute(
        endpoint="https://stoa.tryvext.com/v1/cap",
        agent_jwt=os.environ["STOA_AGENT_JWT"],
    )
)
```

---

## What happens under the hood

Every call hits the Stoa edge runtime at `POST /v1/cap`. The request body is a Stoa/1 envelope:

```json
{
  "stoa_version": "1",
  "cap": "urn:stoa:cap:resend.email.send@1.4.0",
  "inputs": {
    "to": "alice@example.com",
    "subject": "Hello from Stoa",
    "html": "<p>It works.</p>"
  },
  "idem_key": "a3f8...",
  "agent_jwt": "eyJ...",
  "trace_id": "00-4bf9...-1"
}
```

The edge runtime:

1. Verifies `agent_jwt` against the issuing hive's DID document.
2. Checks the agent has the `cap:resend.email.send` scope.
3. Checks the budget `BudgetDO` — is there remaining budget for this plan?
4. Looks up the deduplication key in the idempotency store — already seen?
5. Routes the validated inputs to the Resend adapter.
6. On success, issues an ES256 JWS receipt and logs it to the receipt stream.
7. Every 24 hours, the daily Merkle run anchors all receipts into a signed root.

The receipt you get back is immediately verifiable against the vendor's public key in their DID document. The Merkle root provides cross-call tamper evidence — changing any receipt would invalidate the root hash for the day.

---

## Common errors

| Error code | Meaning | Remediation |
|---|---|---|
| `STOA_SCOPE_DENIED` | Agent JWT lacks the required cap scope | Add `cap:resend.email.*` to your token request |
| `STOA_BUDGET_EXCEEDED` | Plan budget ceiling hit | Increase `.budget()` or split the plan |
| `STOA_IDEM_CONFLICT` | Same idem_key used with different inputs | Use a fresh idem_key for each distinct call |
| `STOA_CAP_NOT_FOUND` | URN does not exist in the registry | Check spelling; run `stoa search resend.email.send` |
| `STOA_VENDOR_ERROR` | Downstream vendor returned a non-2xx | See `error.vendor_code` and `error.hint` in the response |
| `STOA_SCHEMA_INVALID` | Inputs failed Zod/JSON Schema validation | Check the cap's `inputs_schema` in `graph/caps/` |

---

## Next steps

- [Multi-step saga with rollback — tutorial](../tutorials/04-saga-with-rollback.md)
- [TypeScript SDK full reference](../sdk/typescript.md)
- [Python SDK full reference](../sdk/python.md)
- [Wire envelope explained](../concepts/01-wire-envelope.md)
- [Build your own server](server.md)
