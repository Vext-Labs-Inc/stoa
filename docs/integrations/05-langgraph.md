# LangGraph Integration

Use Stoa capabilities as LangGraph tools. The `@stoa/sdk/langchain` adapter provides `StoaToolkit` — a drop-in toolkit that converts cap manifests to LangChain/LangGraph `StructuredTool` instances.

---

## Installation

```bash
npm install @stoa/sdk langchain @langchain/langgraph @langchain/openai
```

---

## Basic agent with Stoa tools

```typescript
import { ChatOpenAI } from '@langchain/openai';
import { createReactAgent } from '@langchain/langgraph/prebuilt';
import { StoaToolkit } from '@stoa/sdk/langchain';
import { StoaClient } from '@stoa/sdk';

const stoa = new StoaClient({
  endpoint: 'https://stoa.tryvext.com/v1/cap',
  agentJwt: process.env.STOA_AGENT_JWT,
});

const toolkit = await StoaToolkit.fromUrns(stoa, [
  'urn:stoa:cap:hubspot.contacts.create@2.3.1',
  'urn:stoa:cap:hubspot.contacts.search@2.3.1',
  'urn:stoa:cap:resend.email.send@1.4.0',
  'urn:stoa:cap:slack.messages.send@2.1.0',
]);

const llm = new ChatOpenAI({ model: 'gpt-4o', temperature: 0 });

const agent = createReactAgent({
  llm,
  tools: toolkit.getTools(),
});

const result = await agent.invoke({
  messages: [{ role: 'user', content: 'Find the contact for alice@example.com and send her a Slack DM.' }],
});

console.log(result.messages.at(-1)?.content);
```

---

## Accessing receipts from tool execution

```typescript
import { StoaReceiptCallbackHandler } from '@stoa/sdk/langchain';

const receiptHandler = new StoaReceiptCallbackHandler();

const result = await agent.invoke(
  { messages: [{ role: 'user', content: 'Create a HubSpot contact for bob@example.com.' }] },
  { callbacks: [receiptHandler] }
);

console.log('Receipts collected:', receiptHandler.receipts.length);
for (const receipt of receiptHandler.receipts) {
  console.log(receipt.cap, receipt.outcome, receipt.receipt_id);
}
```

---

## Multi-step plan as a LangGraph node

For workflows where you know the steps upfront (rather than LLM-driven tool selection), use the `Plan` builder directly as a LangGraph node:

```typescript
import { StateGraph, END } from '@langchain/langgraph';
import { Plan } from '@stoa/sdk';

const workflow = new StateGraph({
  channels: {
    email: { value: null },
    planResult: { value: null },
  },
});

workflow.addNode('signup', async (state) => {
  const result = await new Plan()
    .addStep('urn:stoa:cap:hubspot.contacts.create@2.3.1', { email: state.email })
    .addStep('urn:stoa:cap:stripe.subscriptions.create@3.1.0', {
      input_from: { customer_email: '$.steps[0].output.email' },
      price_id: 'price_monthly_pro',
    })
    .budget(5.00)
    .onFailure('compensate')
    .execute({ endpoint: stoa.endpoint, agentJwt: stoa.agentJwt });

  return { planResult: result };
});

workflow.addEdge('signup', END);
workflow.setEntryPoint('signup');

const app = workflow.compile();
const result = await app.invoke({ email: 'alice@example.com' });
```

---

## Intent-based tool discovery

Rather than specifying URNs upfront, you can use the marketplace to discover caps dynamically:

```typescript
import { StoaToolkit } from '@stoa/sdk/langchain';
import { matchIntent } from '@stoa/sdk/marketplace';

const matches = await matchIntent({
  intent: { verb: 'create', domain: 'crm_contact', inputs_required: ['email'] },
  strategy: 'most_reliable',
  limit: 3,
});

const toolkit = await StoaToolkit.fromUrns(
  stoa,
  matches.map(m => m.cap_urn)
);
```

---

## See also

- [integrations/06-temporal.md](06-temporal.md) — Temporal as saga executor
- [tutorials/04-saga-with-rollback.md](../tutorials/04-saga-with-rollback.md) — saga patterns
- [sdk/typescript.md](../sdk/typescript.md) — `StoaClient` reference
