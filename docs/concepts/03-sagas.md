# Sagas and Multi-Vendor Compensation

**Reference:** [spec/STOA.md §9](../../spec/STOA.md#9-sagas--compensation)

A **saga** is a sequence of capability calls that must either all succeed or all compensate. Stoa ships multi-vendor saga compensation as a first-class primitive — declared in the capability graph, executed by the `SagaDO` Durable Object, with one signed receipt per step and one saga receipt for the overall plan.

---

## The problem

Agents routinely orchestrate multi-step workflows that span multiple vendors:

1. Create a HubSpot contact.
2. Add the contact to a Mailchimp audience.
3. Charge a Stripe subscription.
4. Send a Resend welcome email.

Step 3 fails because the card is declined. What happens to steps 1 and 2?

In traditional orchestration, the answer is "whatever the developer coded." In practice, that means nothing — the HubSpot contact and Mailchimp audience entry exist forever as orphaned records.

Stoa's answer is declarative compensation: each capability declares its compensation capability in the graph. If step 3 fails, the saga executor automatically calls the compensation caps for steps 1 and 2 in reverse order, with the outputs of those steps as inputs to their compensations.

---

## Declaring compensation in a cap manifest

```json
{
  "urn": "urn:stoa:cap:hubspot.contacts.create@2.3.1",
  "side_effect": "create",
  "idempotency": "server-dedupe",
  "compensation": {
    "cap": "urn:stoa:cap:hubspot.contacts.delete@2.3.1",
    "inputs_from_output": {
      "contact_id": "$.contact_id"
    }
  }
}
```

The `compensation.inputs_from_output` field is a JSON Path mapping from the successful step's output to the compensation cap's inputs. No hard-coding in orchestration code — the graph declares it.

When the saga executor needs to compensate step N, it:
1. Reads the compensation cap URN and input mapping from the cap manifest.
2. Extracts the required inputs from the step's stored output using the JSON Path expressions.
3. Calls the compensation cap with those inputs.
4. Issues a `compensated` receipt.

---

## Writing a saga with the Plan builder

```typescript
import { Plan } from '@stoa/sdk';

const result = await new Plan()
  .addStep('urn:stoa:cap:hubspot.contacts.create@2.3.1', {
    email: 'alice@example.com',
    first_name: 'Alice',
  })
  .addStep('urn:stoa:cap:mailchimp.audiences.add_member@1.2.0', {
    audience_id: 'abc123',
    input_from: { email_address: '$.steps[0].output.email' },
    status: 'subscribed',
  })
  .addStep('urn:stoa:cap:stripe.subscriptions.create@3.1.0', {
    input_from: { customer_email: '$.steps[0].output.email' },
    price_id: 'price_monthly_pro',
  })
  .addStep('urn:stoa:cap:resend.email.send@1.4.0', {
    input_from: { to: '$.steps[0].output.email' },
    subject: 'Welcome to Pro',
    html: '<p>Your subscription is live.</p>',
  })
  .budget(2.00)
  .onFailure('compensate')
  .execute({
    endpoint: 'https://stoa.tryvext.com/v1/cap',
    agentJwt: process.env.STOA_AGENT_JWT,
  });
```

If step 2 (Stripe) fails:

1. `SagaDO` records the failure.
2. In reverse order: compensate step 1 (Mailchimp remove member), then compensate step 0 (HubSpot contact delete).
3. Step 3 (Resend) was never called — no compensation needed.
4. The plan result has `outcome: "compensated"`, with a saga receipt summarizing the compensation.

The receipts array contains one receipt per step executed (including compensation steps), plus a saga-level receipt:

```json
{
  "saga_receipt_id": "saga_01JVKQ7ZXYZ",
  "plan_id": "plan_01JVKQ7ZXYZ",
  "outcome": "compensated",
  "failed_at_step": 2,
  "failed_cap": "urn:stoa:cap:stripe.subscriptions.create@3.1.0",
  "compensated_steps": [1, 0],
  "step_receipts": ["rcpt_...", "rcpt_...", "rcpt_...", "rcpt_..."],
  "jws": "eyJhbGciOiJFUzI1NiJ9..."
}
```

---

## Failure modes and recovery strategies

The `onFailure` parameter accepts one of three strategies:

### `compensate` (default for multi-step plans)

Runs compensation caps for all successfully completed steps in reverse order. If a compensation cap also fails, the saga is left in a `COMPENSATION_FAILED` state and emits an alert receipt. Manual intervention is required.

```typescript
.onFailure('compensate')
```

### `abort`

Stops execution at the failed step. No compensation. Leaves previously completed steps as-is. Use this when compensation is not appropriate (e.g., read-only steps, or idempotent creates that are acceptable to leave).

```typescript
.onFailure('abort')
```

### `retry`

Retries the failed step up to N times with exponential backoff before falling back to the default strategy. The `idem_key` for each retry is the original `idem_key` with a `-retry-N` suffix, ensuring exactly-once semantics when the vendor supports `idem_key`.

```typescript
.onFailure({ strategy: 'retry', maxAttempts: 3, backoffMs: 1000, fallback: 'compensate' })
```

---

## SagaDO: how the executor works

`SagaDO` is a Cloudflare Durable Object (or equivalent stateful singleton in other runtimes) that maintains the state of an in-flight plan. Each plan gets its own `SagaDO` instance, keyed by `plan_id`.

State machine:

```
PENDING → RUNNING (step 0)
  → RUNNING (step 1)
  → ...
  → SUCCEEDED        (all steps ok)
  → FAILED           (step N failed, onFailure=abort)
  → COMPENSATING     (step N failed, onFailure=compensate, running compensation steps)
  → COMPENSATED      (all compensations succeeded)
  → COMPENSATION_FAILED (a compensation step also failed)
```

The `SagaDO` durably stores the current state and step outputs before advancing. If the `SagaDO` crashes mid-execution, it resumes from its last durable checkpoint when the next heartbeat arrives. This ensures the plan makes forward progress even under edge worker restarts.

For the full `SagaDO` implementation, see [edge/src/saga-do.ts](../../edge/src/saga-do.ts).

---

## Step dependencies

Within a plan, steps can reference prior steps' outputs using JSON Path expressions in `input_from`:

```typescript
.addStep('urn:stoa:cap:resend.email.send@1.4.0', {
  input_from: {
    to: '$.steps[0].output.email',            // from step 0
    from: '$.steps[1].output.sender_address', // from step 1
  },
  subject: 'Your account is ready',
})
```

The `input_from` syntax:
- `$.steps[N].output.<field>` — reference a field from step N's output
- `$.steps[N].output` — the entire step N output object
- `$.plan.metadata.<field>` — reference plan-level metadata (passed at plan creation)

Fields not in `input_from` are treated as literal values. You can mix literal and `input_from` fields in the same step.

Step N cannot reference step M where M >= N (no forward references). The `Plan` builder validates this at construction time.

---

## Parallel steps

Not all multi-cap workflows are sequential. Steps with no dependencies between them can run in parallel:

```typescript
const result = await new Plan()
  .addParallelGroup([
    // These three run concurrently
    { cap: 'urn:stoa:cap:stripe.charges.create@3.1.0', inputs: { amount: 1000 } },
    { cap: 'urn:stoa:cap:slack.messages.send@2.1.0', inputs: { channel: '#ops', text: 'New order' } },
    { cap: 'urn:stoa:cap:pagerduty.incidents.create@1.0.0', inputs: { title: 'High-value order' } },
  ])
  .addStep('urn:stoa:cap:resend.email.send@1.4.0', {
    input_from: { to: '$.steps[0].output.customer_email' },
    subject: 'Order confirmed',
    html: '<p>All steps completed.</p>',
  })
  .onFailure('compensate')
  .execute({ endpoint: '...', agentJwt: '...' });
```

Compensation for parallel groups runs all compensation caps concurrently as well. The saga receipt records the parallel group as a single logical step with sub-receipts.

---

## Idempotency in sagas

Sagas interact with idempotency in two ways:

1. **Step-level idempotency.** Each step in a plan gets an `idem_key` derived from `plan_id` and `step_index`: `<plan_id>-step-<index>`. This means if the `SagaDO` retries a step (due to a transient failure), the step is idempotent — the vendor sees the same `idem_key` and deduplicates.

2. **Plan-level idempotency.** If you call `Plan.execute()` twice with the same `plan_id`, the second call returns the result of the first without re-executing. This is useful for orchestrators that might dispatch the same plan multiple times.

---

## Compensation cap requirements

Not all caps declare compensation caps. The graph only requires compensation declarations for caps with `side_effect` of `create`, `update`, or `delete`. Read-only caps (`side_effect: "read"`) are inherently idempotent and do not require compensation.

When a step's cap has no declared compensation and the saga needs to compensate it, the `SagaDO` has three options (configured per-plan):

1. `skip` (default) — log a warning, skip the compensation, continue compensating other steps.
2. `fail` — fail the entire saga with `COMPENSATION_FAILED`.
3. `custom` — call a plan-provided compensation handler.

Vendors adding Stoa support should declare compensation caps for all non-read capabilities. This is a conformance requirement at L3+. See [conformance/levels.md](../conformance/levels.md).

---

## See also

- [spec/STOA.md §9](../../spec/STOA.md#9-sagas--compensation) — architecture and rationale
- [edge/src/saga-do.ts](../../edge/src/saga-do.ts) — reference implementation
- [tutorials/04-saga-with-rollback.md](../tutorials/04-saga-with-rollback.md) — hands-on tutorial
- [concepts/02-receipts.md](02-receipts.md) — receipt structure and verification
- [sdk/typescript.md](../sdk/typescript.md) — `Plan` builder API
