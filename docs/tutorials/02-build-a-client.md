# Tutorial: Build a Stoa Client

This tutorial builds production-ready Stoa clients in TypeScript and Python. You will handle retries, verify receipts, and build multi-step plans with saga compensation.

---

## TypeScript client

### Installation

```bash
npm install @stoa/sdk
```

### Basic call

```typescript
import { StoaClient } from '@stoa/sdk';

const client = new StoaClient({
  endpoint: 'https://stoa.tryvext.com/v1/cap',
  agentJwt: process.env.STOA_AGENT_JWT,
});

const { output, receipt } = await client.call(
  'urn:stoa:cap:resend.email.send@1.4.0',
  { to: 'alice@example.com', subject: 'Test', html: '<p>Hello</p>' }
);
```

### Retry with idempotency

```typescript
import { randomUUID } from 'node:crypto';

const idemKey = randomUUID();

async function callWithRetry(attempts = 3) {
  for (let i = 0; i < attempts; i++) {
    try {
      return await client.call(
        'urn:stoa:cap:resend.email.send@1.4.0',
        { to: 'alice@example.com', subject: 'Test', html: '<p>Hello</p>' },
        { idemKey }   // same key on every retry → exactly-once delivery
      );
    } catch (err: any) {
      if (i === attempts - 1 || err.code === 'STOA_IDEM_CONFLICT') throw err;
      await new Promise(r => setTimeout(r, 1000 * 2 ** i)); // exponential backoff
    }
  }
}
```

### Receipt verification

```typescript
import { verify } from '@stoa/sdk';

const { receipt } = await client.call('urn:stoa:cap:stripe.charges.create@3.1.0', {
  amount: 5000,
  currency: 'usd',
  customer_email: 'alice@example.com',
});

const verified = await verify(receipt, { fetchFoundationRoot: true });

if (!verified.valid) {
  console.error('Receipt invalid:', verified.reasons);
  throw new Error('Receipt verification failed — do not trust this call succeeded');
}

console.log('Receipt verified. Anchored at:', verified.anchored_at);
```

### Multi-step plan

```typescript
import { Plan } from '@stoa/sdk';

const result = await new Plan()
  .addStep('urn:stoa:cap:hubspot.contacts.create@2.3.1', {
    email: 'bob@example.com',
    first_name: 'Bob',
  })
  .addStep('urn:stoa:cap:stripe.subscriptions.create@3.1.0', {
    input_from: { customer_email: '$.steps[0].output.email' },
    price_id: 'price_monthly_pro',
  })
  .addStep('urn:stoa:cap:resend.email.send@1.4.0', {
    input_from: { to: '$.steps[0].output.email' },
    subject: 'Welcome to Pro',
    html: '<p>Your subscription is active.</p>',
  })
  .budget(5.00)
  .onFailure('compensate')
  .execute({
    endpoint: 'https://stoa.tryvext.com/v1/cap',
    agentJwt: process.env.STOA_AGENT_JWT,
  });

if (result.outcome === 'compensated') {
  console.log('Plan failed at step', result.failedAtStep);
  console.log('Compensated steps:', result.compensatedSteps);
} else {
  console.log('Plan succeeded. Saga ID:', result.sagaId);
  result.receipts.forEach((r, i) => console.log(`Step ${i}:`, r.receipt_id));
}
```

### Error handling

```typescript
import { StoaError } from '@stoa/sdk';

try {
  await client.call('urn:stoa:cap:stripe.charges.create@3.1.0', { amount: -1 });
} catch (err) {
  if (err instanceof StoaError) {
    switch (err.code) {
      case 'STOA_SCHEMA_INVALID':
        console.error('Bad inputs:', err.details);
        break;
      case 'STOA_BUDGET_EXCEEDED':
        console.error('Budget exceeded. Estimated cost:', err.estimatedCost);
        break;
      case 'STOA_SCOPE_DENIED':
        console.error('Agent JWT lacks scope for this cap');
        break;
      case 'STOA_VENDOR_ERROR':
        console.error('Vendor error:', err.vendorCode, err.vendorMessage);
        break;
      default:
        console.error('Stoa error:', err.code, err.message);
    }
  }
}
```

---

## Python client

### Installation

```bash
pip install stoa
```

### Basic call

```python
import asyncio, os
from stoa import StoaClient

async def main():
    async with StoaClient(
        endpoint="https://stoa.tryvext.com/v1/cap",
        agent_jwt=os.environ["STOA_AGENT_JWT"],
    ) as client:
        result = await client.call(
            "urn:stoa:cap:resend.email.send@1.4.0",
            inputs={"to": "alice@example.com", "subject": "Test", "html": "<p>Hi</p>"},
        )
        print(result.output["message_id"])
        print(result.receipt["receipt_id"])

asyncio.run(main())
```

### Retry with idempotency

```python
import uuid
from stoa import StoaClient, StoaError

async def send_email_idempotent(client: StoaClient, to: str) -> dict:
    idem_key = str(uuid.uuid4())
    for attempt in range(3):
        try:
            return await client.call(
                "urn:stoa:cap:resend.email.send@1.4.0",
                inputs={"to": to, "subject": "Test", "html": "<p>Hi</p>"},
                idem_key=idem_key,
            )
        except StoaError as e:
            if e.code == "STOA_IDEM_CONFLICT":
                raise  # different inputs for same key — do not retry
            if attempt == 2:
                raise
            await asyncio.sleep(2 ** attempt)
```

### Multi-step plan

```python
from stoa import Plan

result = await (
    Plan()
    .add_step("urn:stoa:cap:hubspot.contacts.create@2.3.1", {
        "email": "bob@example.com",
        "first_name": "Bob",
    })
    .add_step("urn:stoa:cap:stripe.subscriptions.create@3.1.0", {
        "input_from": {"customer_email": "$.steps[0].output.email"},
        "price_id": "price_monthly_pro",
    })
    .budget(5.00)
    .on_failure("compensate")
    .execute(
        endpoint="https://stoa.tryvext.com/v1/cap",
        agent_jwt=os.environ["STOA_AGENT_JWT"],
    )
)

if result.outcome == "compensated":
    print(f"Failed at step {result.failed_at_step}")
else:
    print(f"Success. Saga: {result.saga_id}")
```

### Receipt verification

```python
from stoa import verify_receipt

verified = await verify_receipt(
    result.receipt,
    fetch_foundation_root=True,
)
assert verified.valid, f"Receipt invalid: {verified.reasons}"
print("Anchored at:", verified.anchored_at)
```

---

## See also

- [sdk/typescript.md](../sdk/typescript.md) — full TypeScript SDK reference
- [sdk/python.md](../sdk/python.md) — full Python SDK reference
- [tutorials/04-saga-with-rollback.md](04-saga-with-rollback.md) — saga patterns in depth
