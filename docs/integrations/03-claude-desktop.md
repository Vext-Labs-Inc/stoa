# Claude Desktop Integration

Add the Stoa capability graph as an MCP server in Claude Desktop. Claude will discover all available tools and can call them during conversations.

---

## Configuration

Locate (or create) `claude_desktop_config.json`:

- macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`
- Windows: `%APPDATA%\Claude\claude_desktop_config.json`

Add the Stoa MCP server:

```json
{
  "mcpServers": {
    "stoa": {
      "command": "npx",
      "args": ["-y", "@stoa/mcp-server"],
      "env": {
        "STOA_ENDPOINT": "https://stoa.tryvext.com/v1/cap",
        "STOA_AGENT_JWT": "<your-stoa-agent-jwt>"
      }
    }
  }
}
```

Restart Claude Desktop. Claude will show a tools icon in the input bar when Stoa tools are available.

---

## Alternatively: direct MCP URL (if Claude Desktop supports it)

Some Claude Desktop versions support direct HTTP MCP servers:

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

---

## What Claude can do with Stoa tools

Once connected, Claude can call any capability in the graph. Example prompts:

- "Create a HubSpot contact for alice@example.com."
- "Search GitHub for open issues in Vext-Labs-Inc/stoa."
- "Send a Slack message to #general saying the deploy is complete."
- "Create a Linear issue for the bug we just found."

Claude composes multi-step workflows using the tools, but does not have native saga/receipt support at the MCP surface. For production orchestration with receipts and compensation, use the TypeScript or Python SDK.

---

## See also

- [integrations/01-mcp-backcompat.md](01-mcp-backcompat.md) — MCP surface details
- [integrations/02-cursor.md](02-cursor.md) — Cursor setup
- [integrations/04-openai-apps.md](04-openai-apps.md) — OpenAI Apps SDK
