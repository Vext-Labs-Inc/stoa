# 05 — MCP Bridge

A Stoa server that ALSO speaks MCP JSON-RPC 2.0 at `/mcp`. Same capability
handlers, two envelope formats. Backwards-compatible with every MCP client
(Cursor, Claude Desktop, Cline, Continue, Zed, Aider, Smithery, Composio).

**What this demos:**

- `POST /v1/cap` — Stoa/1 envelope with receipts, cost, idempotency
- `POST /mcp` — MCP JSON-RPC 2.0: `initialize`, `tools/list`, `tools/call`
- Shared dispatch logic: `dispatchCap()` called by both endpoints
- Converting Stoa cap definitions to MCP tool shapes
- The `_stoa` extensions in MCP responses (Stoa-aware clients can opt in)
- Three caps: `demo.echo`, `demo.reverse`, `demo.sha256`

---

## How to run

```bash
cd examples/05-mcp-bridge
npm install
npm start
```

---

## Test the Stoa endpoint

```bash
# Echo cap via Stoa
curl -s -X POST http://localhost:8787/v1/cap \
     -H "Content-Type: application/json" \
     -d '{"stoa":"1","cap":"urn:stoa:cap:demo.echo@1.0.0","input":{"hello":"world"}}' | jq .

# Reverse cap via Stoa
curl -s -X POST http://localhost:8787/v1/cap \
     -H "Content-Type: application/json" \
     -d '{"stoa":"1","cap":"urn:stoa:cap:demo.reverse@1.0.0","input":{"text":"hello stoa"}}' | jq .
```

---

## Test the MCP endpoint

```bash
# MCP initialize handshake
curl -s -X POST http://localhost:8787/mcp \
     -H "Content-Type: application/json" \
     -d '{"jsonrpc":"2.0","method":"initialize","params":{"protocolVersion":"2024-11-05","clientInfo":{"name":"test","version":"1.0"}},"id":1}' | jq .

# MCP tools/list — see all caps as MCP tools
curl -s -X POST http://localhost:8787/mcp \
     -H "Content-Type: application/json" \
     -d '{"jsonrpc":"2.0","method":"tools/list","id":2}' | jq .

# MCP tools/call — invoke the echo tool
curl -s -X POST http://localhost:8787/mcp \
     -H "Content-Type: application/json" \
     -d '{"jsonrpc":"2.0","method":"tools/call","params":{"name":"demo_echo","arguments":{"hello":"world"}},"id":3}' | jq .

# MCP tools/call — invoke the reverse tool
curl -s -X POST http://localhost:8787/mcp \
     -H "Content-Type: application/json" \
     -d '{"jsonrpc":"2.0","method":"tools/call","params":{"name":"demo_reverse","arguments":{"text":"stoa is the future"}},"id":4}' | jq .

# MCP tools/call — invoke the sha256 tool
curl -s -X POST http://localhost:8787/mcp \
     -H "Content-Type: application/json" \
     -d '{"jsonrpc":"2.0","method":"tools/call","params":{"name":"demo_sha256","arguments":{"input":"hello world"}},"id":5}' | jq .
```

---

## Connect from Cursor

1. Open Cursor Settings > MCP
2. Add a new MCP server
3. URL: `http://localhost:8787/mcp`
4. The tools (`demo_echo`, `demo_reverse`, `demo_sha256`) appear in the Cursor
   tool picker immediately

The same works for Claude Desktop, Cline, Continue, Zed, and any other
MCP-compatible client.

---

## Expected MCP tools/list output

```json
{
  "jsonrpc": "2.0",
  "id": 2,
  "result": {
    "tools": [
      {
        "name": "demo_echo",
        "description": "Echoes back its input unchanged, plus server version and timestamp...",
        "inputSchema": { "type": "object", "additionalProperties": true },
        "_stoa_urn": "urn:stoa:cap:demo.echo@1.0.0",
        "_stoa_side_effects": { "kind": "read", "idempotency": "server-dedupe" }
      },
      {
        "name": "demo_reverse",
        "description": "Reverses a string...",
        "inputSchema": {
          "type": "object",
          "properties": { "text": { "type": "string" } },
          "required": ["text"]
        },
        "_stoa_urn": "urn:stoa:cap:demo.reverse@1.0.0",
        "_stoa_side_effects": { "kind": "read", "idempotency": "natural-key" }
      }
    ]
  }
}
```

---

## How it works

### The back-compat story

> Stoa-conformant servers can speak MCP at the wire layer for backwards
> compatibility. — STOA.md §4

Every Stoa server should offer both endpoints. MCP clients can discover and use
all caps immediately without any Stoa knowledge. Stoa-aware agents get the full
envelope (signed receipts, budget enforcement, idempotency, typed errors with
remediation hints).

### Shared dispatch

The key architectural choice: `dispatchCap(urn, input)` is called by both
handlers. There is no duplication of business logic.

```
POST /v1/cap  →  parse Stoa envelope  →  dispatchCap()  →  sign receipt  →  Stoa/1 response
POST /mcp     →  parse JSON-RPC       →  dispatchCap()  →  wrap in MCP   →  JSON-RPC response
```

### Cap name mapping

MCP tools have flat string names (`demo_echo`). Stoa caps have URNs
(`urn:stoa:cap:demo.echo@1.0.0`). The `CapDef` struct holds both. The
`CAP_BY_MCP_NAME` map resolves MCP tool calls back to the URN for dispatch.

### MCP Stoa extensions

MCP responses carry `_stoa_urn` and `_stoa_cost_cents` fields. MCP clients that
don't know Stoa ignore them. Stoa-aware clients can use them to:
- Link MCP tool calls back into the Stoa receipt graph
- Track cost attribution even when routing through the MCP envelope

### Discovery

The Stoa discovery doc (`/.well-known/stoa.json`) includes `mcp_url` pointing to
`/mcp`. Stoa registries publish this, so Stoa-aware clients know this server
also speaks MCP, and MCP-catalog tools (Smithery, Composio) can discover Stoa
servers via `mcp_url`.

---

## Adding a new cap

Add one entry to `CAPS`:

```typescript
{
  urn: "urn:stoa:cap:demo.uuid@1.0.0",
  mcp_name: "demo_uuid",
  description: "Generates a random UUID v4.",
  inputSchema: { type: "object" },
  side_effects: { kind: "read", idempotency: "none" },
}
```

And one case in `dispatchCap()`:

```typescript
case "urn:stoa:cap:demo.uuid@1.0.0":
  return { uuid: crypto.randomUUID() };
```

Both the MCP endpoint and the Stoa endpoint immediately expose the new cap.
