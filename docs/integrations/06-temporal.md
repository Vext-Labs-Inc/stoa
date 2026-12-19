# Temporal as Saga Executor

For long-running sagas (minutes to days), Stoa's built-in `SagaDO` may not be the right executor — its default timeout is tuned for sub-minute capability chains. Temporal provides durable workflow execution with retry policies, signals, and queries over arbitrarily long time windows. This guide shows how to use Temporal as the saga executor for Stoa capability chains.

---

## When to use Temporal

Use the `SagaDO` when:
- Steps complete in under 60 seconds each.
- The total plan completes in under 30 minutes.
- You are running on Cloudflare Workers or a compatible edge runtime.

Use Temporal when:
- Steps involve human approval gates (could be hours or days).
- Steps call slow APIs (batch jobs, report generation, export pipelines).
- You need Temporal's signal/query primitives for mid-saga state inspection.
- You want to decouple the orchestration runtime from the edge runtime.

---

## Installation

```bash
npm install @temporalio/worker @temporalio/client @temporalio/workflow @stoa/sdk
```

---

## Workflow definition

```typescript
// workflows/signup-pro.ts
import { proxyActivities } from '@temporalio/workflow';
import type { StoaActivities } from './activities';

const { callCap, compensateCap } = proxyActivities<StoaActivities>({
  startToCloseTimeout: '5 minutes',
  retry: { maximumAttempts: 3, initialInterval: '1s', backoffCoefficient: 2 },
});

export async function signupProWorkflow(params: {
  email: string;
  stripePriceId: string;
}): Promise<{ sagaId: string; receipts: string[] }> {
  const receipts: string[] = [];
  const completed: Array<{ cap: string; output: unknown }> = [];

  const steps = [
    {
      cap: 'urn:stoa:cap:hubspot.contacts.create@2.3.1',
      inputs: { email: params.email, first_name: params.email.split('@')[0] },
    },
    {
      cap: 'urn:stoa:cap:stripe.subscriptions.create@3.1.0',
      inputs: { customer_email: params.email, price_id: params.stripePriceId },
    },
    {
      cap: 'urn:stoa:cap:resend.email.send@1.4.0',
      inputs: { to: params.email, subject: 'Welcome to Pro', html: '<p>You are in.</p>' },
    },
  ];

  for (const step of steps) {
    try {
      const { output, receiptId } = await callCap({ cap: step.cap, inputs: step.inputs });
      receipts.push(receiptId);
      completed.push({ cap: step.cap, output });
    } catch (err) {
      // Compensate in reverse order
      for (const done of [...completed].reverse()) {
        try {
          await compensateCap({ cap: done.cap, output: done.output });
        } catch (compErr) {
          // Log and continue — best-effort compensation
          console.error('Compensation failed for', done.cap, compErr);
        }
      }
      throw err;
    }
  }

  return { sagaId: `temporal-saga-${Date.now()}`, receipts };
}
```

---

## Activities

```typescript
// workflows/activities.ts
import { StoaClient } from '@stoa/sdk';

const stoa = new StoaClient({
  endpoint: process.env.STOA_ENDPOINT!,
  agentJwt: process.env.STOA_AGENT_JWT!,
});

export interface StoaActivities {
  callCap(params: { cap: string; inputs: unknown }): Promise<{ output: unknown; receiptId: string }>;
  compensateCap(params: { cap: string; output: unknown }): Promise<void>;
}

export const activities: StoaActivities = {
  async callCap({ cap, inputs }) {
    const result = await stoa.call(cap, inputs as Record<string, unknown>);
    return { output: result.output, receiptId: result.receipt.receipt_id };
  },

  async compensateCap({ cap, output }) {
    const manifest = await stoa.fetchManifest(cap);
    if (!manifest.compensation) return;  // no compensation declared

    const compInputs = resolveInputsFromOutput(manifest.compensation.inputs_from_output, output);
    await stoa.call(manifest.compensation.cap, compInputs);
  },
};

function resolveInputsFromOutput(mapping: Record<string, string>, output: unknown): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, jsonPath] of Object.entries(mapping)) {
    // Simple JSONPath: $.field or $.nested.field
    const path = jsonPath.replace(/^\$\./, '').split('.');
    let value: unknown = output;
    for (const segment of path) {
      value = (value as Record<string, unknown>)[segment];
    }
    result[key] = value;
  }
  return result;
}
```

---

## Worker

```typescript
// worker.ts
import { Worker } from '@temporalio/worker';
import { activities } from './workflows/activities';

const worker = await Worker.create({
  workflowsPath: require.resolve('./workflows/signup-pro'),
  activities,
  taskQueue: 'stoa-sagas',
});

await worker.run();
```

---

## Starting a workflow

```typescript
import { Client } from '@temporalio/client';
import { signupProWorkflow } from './workflows/signup-pro';

const client = new Client();

const handle = await client.workflow.start(signupProWorkflow, {
  taskQueue: 'stoa-sagas',
  workflowId: `signup-pro-${email}`,
  args: [{ email: 'alice@example.com', stripePriceId: 'price_monthly_pro' }],
});

const result = await handle.result();
console.log('Saga complete:', result.sagaId);
```

---

## See also

- [concepts/03-sagas.md](../concepts/03-sagas.md) — Stoa's built-in SagaDO
- [tutorials/04-saga-with-rollback.md](../tutorials/04-saga-with-rollback.md) — saga patterns
- [integrations/05-langgraph.md](05-langgraph.md) — LangGraph workflows
