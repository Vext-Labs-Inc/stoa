# Stoa Examples

Six self-contained working apps that demonstrate every major Stoa capability.
Each example has its own `package.json` and can be run independently.

---

## Feature matrix

| Example | Single cap call | Receipt verify | Plan builder | Fan-out | Saga compensation | Sandbox replay | Build a server | MCP bridge | Conformance suite |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| [01-hello-world](01-hello-world/) | YES | YES | | | | | | | |
| [02-receipt-verify](02-receipt-verify/) | | YES | | | | | | | |
| [03-multi-step-saga](03-multi-step-saga/) | | | YES | YES | YES | YES | | | |
| [04-build-a-cap-server](04-build-a-cap-server/) | | | | | | | YES | | |
| [05-mcp-bridge](05-mcp-bridge/) | | | | | | | YES | YES | |
| [06-conformance-self-test](06-conformance-self-test/) | | | | | | | YES | | YES |

---

## Quick start

```bash
cd examples/<name>
npm install
npm start
```

All examples are Apache-2.0. Fork freely.

---

## 01 — Hello World

[`01-hello-world/`](01-hello-world/)

The smallest possible Stoa client. Calls `urn:stoa:cap:vext.classify.intent@1.0.0`
against the live endpoint, pretty-prints the output, cost, and receipt, then
verifies the receipt signature against JWKS.

**Shows:** `execute()`, receipt fields, `verify()`, budget enforcement, retry config.

```bash
cd 01-hello-world && npm install && npm start
# With auth: STOA_AUTH_TOKEN=sk_... npm start
# Against local server (example 04): STOA_ENDPOINT=http://localhost:8787/v1/cap npm start
```

---

## 02 — Receipt Verify

[`02-receipt-verify/`](02-receipt-verify/)

Standalone receipt verifier. Reads `receipts.jsonl` + a foundation root `.sig`
file and verifies every receipt's structure, JWS signature, and Merkle proof
inclusion. Includes 9 sample receipts (8 valid, 1 deliberately tampered).

**Shows:** `parseReceiptsJsonl()`, `parseFoundationRoot()`, `verify()`, CI `--exit-code` mode.

```bash
cd 02-receipt-verify && npm install && npm start
# CI mode (exits 1 on any invalid receipt):
npm run start:ci
```

---

## 03 — Multi-Step Saga

[`03-multi-step-saga/`](03-multi-step-saga/)

The canonical Stoa demo: "schedule a demo with everyone who clicked the pricing
page in the last week." Five caps, seven contacts, fan-out across three
downstream caps per contact, one simulated Resend timeout triggers saga
compensation. Runs entirely against the included snapshot fixture.

**Shows:** `Plan`, `addStep()`, `fanOut()`, `onFailure("compensate")`, `budget()`, `Sandbox.run()`, `MockVendor`.

```bash
cd 03-multi-step-saga && npm install && npm start
# Verbose (shows every step): SAGA_VERBOSE=true npm start
```

---

## 04 — Build a Cap Server

[`04-build-a-cap-server/`](04-build-a-cap-server/)

The smallest possible Stoa-conformant server — ~130 lines of TypeScript. Uses
only Node.js built-in `http` and `crypto` plus `jose`. Implements discovery,
JWKS, DID document, capability manifest, and the `/v1/cap` dispatcher. Signs
receipts with ES256.

**Shows:** Discovery doc, JWKS endpoint, DID document, Stoa/1 dispatcher, receipt signing, typed error envelopes.

```bash
cd 04-build-a-cap-server && npm install && npm start
# Test: curl -s http://localhost:8787/.well-known/stoa.json | jq .
# Test: curl -s -X POST http://localhost:8787/v1/cap \
#            -H "Content-Type: application/json" \
#            -d '{"stoa":"1","cap":"urn:stoa:cap:demo.echo@1.0.0","input":{"hello":"world"}}' | jq .
```

---

## 05 — MCP Bridge

[`05-mcp-bridge/`](05-mcp-bridge/)

A Stoa server that also speaks MCP JSON-RPC 2.0 at `/mcp`. Same capability
handlers used by both endpoints. Any MCP client (Cursor, Claude Desktop, Cline,
Continue, Zed, Aider) can connect to `/mcp` and use the same caps as a
Stoa-aware agent connecting to `/v1/cap`.

**Shows:** Shared `dispatchCap()`, MCP `initialize`/`tools/list`/`tools/call`, cap-to-tool mapping, `_stoa` extensions in MCP responses.

```bash
cd 05-mcp-bridge && npm install && npm start
# MCP: curl -s -X POST http://localhost:8787/mcp \
#           -H "Content-Type: application/json" \
#           -d '{"jsonrpc":"2.0","method":"tools/list","id":1}' | jq .
# Or paste http://localhost:8787/mcp into Cursor's MCP settings.
```

---

## 06 — Conformance Self-Test

[`06-conformance-self-test/`](06-conformance-self-test/)

A Stoa server that runs `@stoa/conformance`'s L0-L4 suite against itself on
every boot. Three scenarios: passing (L2), broken discovery (L0 fail), missing
`side_effects` (L1 fail). Shows how to integrate into GitHub Actions and how to
publish the conformance report URL in your discovery doc.

**Shows:** `runConformanceSuite()`, `emitReportJson()`, `printReportSummary()`, CI exit codes, three fault scenarios.

```bash
cd 06-conformance-self-test && npm install && npm start     # all 3 scenarios
npm test                                                      # CI mode (exits 1 if not L2)
```

---

## SDK surface covered

| SDK export | Example |
|---|---|
| `execute()` | 01 |
| `verify()`, `parseFoundationRoot()`, `parseReceiptsJsonl()` | 01, 02 |
| `Plan`, `Plan.addStep()`, `Plan.fanOut()`, `Plan.onFailure()`, `Plan.budget()` | 03 |
| `Sandbox.run()`, `MockVendor`, `MockResponse` | 03 |
| `StoaExecutionError` | 01 |
| `Receipt`, `VerifyResult`, `VerifyDetail` | 01, 02 |
| `@stoa/conformance`: `runConformanceSuite`, `emitReportJson`, `printReportSummary` | 06 |
| Node `http` + `jose` (server impl) | 04, 05, 06 |

---

## License

Apache-2.0. All examples are in the public domain within that license.
Fork freely. Attribution appreciated but not required.
