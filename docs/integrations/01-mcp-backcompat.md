# MCP Backwards Compatibility

Stoa-conformant servers can expose a `/mcp` endpoint that speaks the Model Context Protocol wire format. Any agent that only speaks MCP connects without modification. Agents that speak Stoa get idempotency, receipts, and saga compensation in addition.

---

## The compatibility surface

Stoa is the upper stack MCP did not ship. MCP gave the world a wire format for tool calling — Stoa adds everything that makes tool calling production-safe: typed errors, idempotency contracts, signed receipts, multi-vendor sagas, cost governance, privacy routing, identity attestation.

MCP compatibility in Stoa works in both directions:

**Stoa server → MCP client:** The server exposes `/mcp` using the MCP wire format. Each Stoa cap is presented as an MCP tool. The client calls the tool, gets a result. The Stoa receipt is embedded in the MCP response metadata (MCP clients that don't understand it ignore it).

**MCP server → Stoa client:** The [adapters/](../../adapters/) framework provides a `McpAdapter` that wraps any MCP server endpoint in a Stoa capability. The Stoa client calls the MCP server as if it were a Stoa cap, with idempotency and budget enforcement layered on top.

---

## Connecting via MCP URL

The Stoa reference runtime exposes:

```
mcp connect https://stoa.tryvext.com/mcp
```

This URL works in any MCP-compatible client:

- Cursor: paste in MCP server settings
- Claude Desktop: add to `mcpServers` in `claude_desktop_config.json`
- Continue: add to `.continue/config.json`
- Cline, Zed, Aider: follow their MCP configuration docs

All 148 capabilities in the graph are available as MCP tools at this URL.

---

## Adding `/mcp` to your own Stoa server

```typescript
import { createMcpHandler } from '@stoa/sdk/mcp';
import { CAPS } from './caps';

// In your HTTP server:
if (req.method === 'POST' && req.url === '/mcp') {
  const mcpHandler = createMcpHandler({ caps: CAPS, vendorDid: VENDOR_DID });
  const response = await mcpHandler(req);
  sendJSON(res, response.status, response.body);
  return;
}
```

The `createMcpHandler` function:
1. Translates the MCP `tools/call` request to a Stoa/1 envelope.
2. Runs the capability handler.
3. Issues a Stoa receipt.
4. Translates the Stoa response back to MCP format.
5. Embeds the receipt in `_stoa_receipt` in the MCP response metadata.

Agents that understand Stoa read `_stoa_receipt` for verification. Agents that only understand MCP get the tool result and ignore the metadata.

---

## Capability listing at `/mcp`

The MCP `/mcp` endpoint responds to `tools/list` with the full capability list formatted as MCP tools:

```json
{
  "tools": [
    {
      "name": "hubspot__contacts__create",
      "description": "Create a new HubSpot contact. Idempotent with idem_key. Side effect: create.",
      "inputSchema": {
        "type": "object",
        "properties": {
          "email": { "type": "string", "format": "email" },
          "first_name": { "type": "string" }
        },
        "required": ["email"]
      }
    }
  ]
}
```

Cap URN dots and colons are replaced with double underscores for MCP tool name compatibility. The mapping is deterministic and reversible.

---

## Limitations of the MCP compatibility layer

Agents using the MCP endpoint miss out on:
- **Idempotency enforcement:** The `idem_key` is passed as a tool input field, but MCP clients that don't know about it won't supply one. The server cannot enforce idempotency without it.
- **Multi-step saga:** MCP has no saga primitive. Multi-step compensation is not available through `/mcp`.
- **Budget enforcement:** `budget_usd` is not in the MCP tool schema. Budget limits are not enforced for MCP callers.
- **Full typed error codes:** MCP error responses are less structured than Stoa's error envelope.

For production agent systems, prefer Stoa clients over MCP clients. MCP compatibility is for ecosystem integration — getting Stoa capabilities accessible to the existing MCP client ecosystem, not for building new agent systems.

---

## See also

- [integrations/02-cursor.md](02-cursor.md) — Cursor-specific integration
- [integrations/03-claude-desktop.md](03-claude-desktop.md) — Claude Desktop
- [sdk/typescript.md](../sdk/typescript.md) — `createMcpHandler` API
