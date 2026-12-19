# OpenAI Apps SDK Integration

Use Stoa capabilities as tools in OpenAI's Responses API or Assistants API. The `@stoa/sdk/openai` adapter converts Stoa cap manifests to OpenAI tool definitions.

---

## Installation

```bash
npm install @stoa/sdk openai
```

---

## Convert Stoa caps to OpenAI tools

```typescript
import OpenAI from 'openai';
import { StoaClient, loadCaps } from '@stoa/sdk';
import { toOpenAITools, handleOpenAIToolCalls } from '@stoa/sdk/openai';

const openai = new OpenAI();
const stoa = new StoaClient({
  endpoint: 'https://stoa.tryvext.com/v1/cap',
  agentJwt: process.env.STOA_AGENT_JWT,
});

// Load cap definitions from the graph
const caps = await loadCaps([
  'urn:stoa:cap:hubspot.contacts.create@2.3.1',
  'urn:stoa:cap:resend.email.send@1.4.0',
  'urn:stoa:cap:github.issues.create@1.0.0',
]);

// Convert to OpenAI tool format
const tools = toOpenAITools(caps);
// tools[0] = { type: 'function', function: { name: 'hubspot__contacts__create', description: '...', parameters: { ... } } }

// Run a conversation
const messages: OpenAI.ChatCompletionMessageParam[] = [
  { role: 'user', content: 'Create a contact for alice@example.com and send her a welcome email.' }
];

while (true) {
  const response = await openai.chat.completions.create({
    model: 'gpt-4o',
    messages,
    tools,
    tool_choice: 'auto',
  });

  const choice = response.choices[0];
  messages.push(choice.message);

  if (choice.finish_reason === 'tool_calls') {
    // Execute all tool calls via Stoa
    const toolResults = await handleOpenAIToolCalls(choice.message.tool_calls!, stoa);
    // toolResults is an array of { tool_call_id, content, stoa_receipt }
    messages.push(...toolResults.map(r => ({
      role: 'tool' as const,
      tool_call_id: r.tool_call_id,
      content: r.content,
    })));
  } else {
    // Done
    console.log(choice.message.content);
    break;
  }
}
```

---

## Accessing receipts from tool calls

```typescript
const toolResults = await handleOpenAIToolCalls(choice.message.tool_calls!, stoa);

for (const result of toolResults) {
  if (result.stoa_receipt) {
    console.log('Receipt:', result.stoa_receipt.receipt_id);
    console.log('Verified:', result.stoa_receipt_verified);
  }
}
```

---

## Responses API (streaming)

```typescript
const stream = await openai.responses.create({
  model: 'gpt-4o',
  input: 'Create a HubSpot contact for bob@example.com',
  tools,
  stream: true,
});

for await (const event of stream) {
  if (event.type === 'tool_use') {
    const result = await stoa.call(
      // tool name back to URN
      openAIToolNameToUrn(event.name),
      JSON.parse(event.input),
    );
    // feed result back into the stream
    await stream.submitToolOutput(event.call_id, JSON.stringify(result.output));
  }
}
```

---

## See also

- [integrations/05-langgraph.md](05-langgraph.md) — LangGraph integration
- [sdk/typescript.md](../sdk/typescript.md) — `StoaClient` and `loadCaps`
