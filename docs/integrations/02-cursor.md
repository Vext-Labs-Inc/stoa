# Cursor Integration

Connect Cursor to the Stoa capability graph via the MCP compatibility endpoint. Once connected, your Cursor agent can call any of the 148+ capabilities directly from the IDE.

---

## Quick setup

1. Open Cursor Settings (`Cmd+,` on macOS, `Ctrl+,` on Linux/Windows).
2. Go to **Features** → **MCP**.
3. Click **Add MCP Server**.
4. Enter the URL:
   ```
   https://stoa.tryvext.com/mcp
   ```
5. Click **Save**.

Cursor immediately discovers all available tools. Ask Cursor to create a HubSpot contact:

```
Create a HubSpot contact for alice@example.com named Alice Lund.
```

Cursor will call `hubspot__contacts__create` via the MCP endpoint.

---

## With authentication

For capabilities that require agent identity (L3+ servers), generate a token at [stoa.tryvext.com/tokens](https://stoa.tryvext.com/tokens) and add it to the MCP server config:

```json
{
  "mcpServers": {
    "stoa": {
      "url": "https://stoa.tryvext.com/mcp",
      "headers": {
        "Authorization": "Bearer <your-stoa-agent-jwt>"
      }
    }
  }
}
```

In Cursor's MCP settings, use the "Custom Headers" field to add the `Authorization` header.

---

## Pointing Cursor at your own Stoa server

If you're running a local or private Stoa server, substitute its URL:

```
http://localhost:3000/mcp
```

or

```
https://your-server.example.com/mcp
```

---

## Limitations

The MCP endpoint exposes all capabilities as flat MCP tools. Multi-step saga plans and receipt verification are Stoa-specific features not accessible via the MCP surface. For orchestrating multi-step workflows, use the Stoa TypeScript SDK directly in Cursor's code generation, not the MCP tool-call interface.

---

## See also

- [integrations/01-mcp-backcompat.md](01-mcp-backcompat.md) — how the MCP surface works
- [integrations/03-claude-desktop.md](03-claude-desktop.md) — Claude Desktop setup
