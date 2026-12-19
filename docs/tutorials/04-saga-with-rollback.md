# Tutorial: Multi-Step Saga with Rollback

This tutorial builds a realistic multi-vendor workflow — a SaaS signup flow touching HubSpot, Stripe, Mailchimp, and Resend — with full saga compensation when any step fails. By the end you will understand how to design, execute, and observe saga compensation in Stoa.

---

## The scenario

When a user signs up for a Pro subscription:

1. Create a contact in HubSpot.
2. Add them to the "Pro Subscribers" Mailchimp audience.
3. Create a Stripe subscription (card charge).
4. Send a welcome email via Resend.

If step 3 (Stripe) fails because the card is declined:
- The Mailchimp audience entry (step 2) must be removed.
- The HubSpot contact (step 1) must be deleted.
- Step 4 (Resend) never ran and needs no compensation.

---

## Designing for compensation

Before writing code, check the cap manifests to confirm compensation is declared. In `graph/caps/`:

```json
// graph/caps/hubspot/contacts.create.json
{
  "urn": "urn:stoa:cap:hubspot.contacts.create@2.3.1",
  "compensation": {
    "cap": "urn:stoa:cap:hubspot.contacts.delete@2.3.1",
    "inputs_from_output": {
      "contact_id": "$.contact_id"
    }
  }
}

// graph/caps/mailchimp/audiences.add_member.json
{
  "urn": "urn:stoa:cap:mailchimp.audiences.add_member@1.2.0",
  "compensation": {
    "cap": "urn:stoa:cap:mailchimp.audiences.remove_member@1.2.0",
    "inputs_from_output": {
      "audience_id": "$.audience_id",
      "subscriber_hash": "$.subscriber_hash"
    }
  }
}
```

Both steps have compensation caps with `inputs_from_output` mappings. The saga executor will use these at rollback time.

---

## Building the plan

```typescript
import { Plan } from '@stoa/sdk';
import { randomUUID } from 'node:crypto';

async function signupUserForPro(params: {
  email: string;
  firstName: string;
  stripePriceId: string;
}) {
  const planId = `signup-pro-${randomUUID()}`;

  const result = await new Plan({ id: planId })
    // Step 0: Create HubSpot contact
    .addStep('urn:stoa:cap:hubspot.contacts.create@2.3.1', {
      email: params.email,
      first_name: params.firstName,
      lifecycle_stage: 'customer',
    })
    // Step 1: Add to Mailchimp audience
    .addStep('urn:stoa:cap:mailchimp.audiences.add_member@1.2.0', {
      audience_id: 'pro-subscribers-audience-id',
      input_from: { email_address: '$.steps[0].output.email' },
      status: 'subscribed',
      tags: ['pro'],
    })
    // Step 2: Charge via Stripe
    .addStep('urn:stoa:cap:stripe.subscriptions.create@3.1.0', {
      input_from: { customer_email: '$.steps[0].output.email' },
      price_id: params.stripePriceId,
      payment_behavior: 'error_if_incomplete',
    })
    // Step 3: Welcome email
    .addStep('urn:stoa:cap:resend.email.send@1.4.0', {
      input_from: { to: '$.steps[0].output.email' },
      subject: 'Welcome to Pro — you are all set',
      html: '<p>Your subscription is active. Thank you.</p>',
    })
    .budget(15.00)                // $15 ceiling for the whole plan
    .onFailure('compensate')      // auto-rollback on any failure
    .execute({
      endpoint: 'https://stoa.tryvext.com/v1/cap',
      agentJwt: process.env.STOA_AGENT_JWT,
    });

  return result;
}
```

---

## Handling the result

```typescript
const result = await signupUserForPro({
  email: 'alice@example.com',
  firstName: 'Alice',
  stripePriceId: 'price_pro_monthly',
});

switch (result.outcome) {
  case 'succeeded':
    console.log('Signup complete. Saga:', result.sagaId);
    console.log('Receipts:', result.receipts.map(r => r.receipt_id));
    // Step outputs:
    const hubspotContact = result.steps[0].output;   // { contact_id, email, ... }
    const subscription   = result.steps[2].output;   // { subscription_id, status, ... }
    break;

  case 'compensated':
    console.warn('Signup failed and was rolled back.');
    console.warn(`Failed at step ${result.failedAtStep}: ${result.failedCap}`);
    console.warn(`Compensation error:`, result.failureError);
    // result.compensatedSteps — which steps were rolled back [1, 0]
    // result.compensationReceipts — receipts for each compensation call
    break;

  case 'compensation_failed':
    // This is serious: the rollback itself failed. Manual intervention required.
    console.error('SAGA COMPENSATION FAILED. Manual cleanup required.');
    console.error('Saga ID (for support):', result.sagaId);
    // Alert your on-call here
    break;
}
```

---

## Observing the receipts

A failed plan with compensation produces receipts for every executed step (including compensation):

```
rcpt_step0_ok           — HubSpot contact created (outcome: ok)
rcpt_step1_ok           — Mailchimp member added (outcome: ok)
rcpt_step2_failed       — Stripe charge failed (outcome: failed)
rcpt_comp_step1_ok      — Mailchimp member removed (outcome: compensated)
rcpt_comp_step0_ok      — HubSpot contact deleted (outcome: compensated)
saga_rcpt_compensated   — saga-level receipt (outcome: compensated)
```

All receipts are ES256 signed and included in the daily Merkle anchor. This is a complete audit trail: you can prove exactly what ran, in what order, and what each step produced.

---

## Testing saga compensation locally

Use the [sandbox/](../../sandbox/) module to replay plans against vendor-published recordings without real side effects:

```typescript
import { StoaClient } from '@stoa/sdk';
import { createSandboxReplay } from '@stoa/sdk/sandbox';

// Load Stripe's sandbox recording
const stripe = await createSandboxReplay('urn:stoa:vendor:stripe', '2026-05-10');

// Inject a failure at step 2 (Stripe)
stripe.injectError(
  'urn:stoa:cap:stripe.subscriptions.create@3.1.0',
  { code: 'card_declined', message: 'Your card was declined.' }
);

const client = new StoaClient({
  endpoint: 'https://stoa.tryvext.com/v1/cap',
  agentJwt: 'test-token',
  // Override Stripe calls to use the sandbox
  adapterOverrides: { 'urn:stoa:vendor:stripe': stripe },
});

const result = await new Plan()
  .addStep('urn:stoa:cap:hubspot.contacts.create@2.3.1', { ... })
  .addStep('urn:stoa:cap:stripe.subscriptions.create@3.1.0', { ... })
  .onFailure('compensate')
  .execute({ endpoint: client.endpoint, agentJwt: client.agentJwt });

assert(result.outcome === 'compensated');
assert(result.failedAtStep === 1);
assert(result.compensatedSteps.includes(0));
```

---

## Custom compensation (when the cap manifest has none)

If a cap does not declare a compensation cap, you can provide one in the plan:

```typescript
new Plan()
  .addStep('urn:stoa:cap:legacy.crm.create_contact@1.0.0', { email: '...' }, {
    // Manual compensation — called on rollback with the step's output
    compensation: {
      cap: 'urn:stoa:cap:legacy.crm.delete_contact@1.0.0',
      inputs_from_output: { id: '$.id' },
    },
  })
```

This is useful when integrating older adapters that predate Stoa's compensation declarations.

---

## See also

- [concepts/03-sagas.md](../concepts/03-sagas.md) — saga design and SagaDO internals
- [tutorials/02-build-a-client.md](02-build-a-client.md) — client patterns in TypeScript and Python
- [sdk/typescript.md](../sdk/typescript.md) — `Plan` builder full API
- [sandbox/](../../sandbox/) — replayable test environments
