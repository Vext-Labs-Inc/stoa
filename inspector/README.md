# @stoa/inspector

Visual debug UI for Stoa-conformant endpoints. Comparable to the MCP Inspector but purpose-built for Stoa: it understands signed receipts, sagas, flame graphs, and live state-delta streams natively.

## Why use this

- **Discovery**: paste any Stoa endpoint URL and instantly see the full capability catalog — URNs, side-effect classes, idempotency declarations, scopes, declared errors, compensation links.
- **Debugging**: call caps from a generated form or raw JSON, see the full Stoa/1 response, and get a cryptographic receipt verification badge on every response — no server roundtrip, pure Web Crypto.
- **Conformance checking**: run the inline L0/L1 test suite against any endpoint in the browser. Get a per-test pass/fail/warn report scored against the Stoa spec. Escalate to the `@stoa/conformance` CLI for L2-L4.
- **Audit verification**: every receipt signature is verified client-side using ECDSA P-256 + Web Crypto. The JWKS is fetched from `/.well-known/stoa-edge/keys.json` and cached per session. You can audit any response independently of the vendor.

## Install and run

```bash
cd inspector
npm install
npm run dev
# Open http://localhost:5173
```

To build for static hosting:

```bash
npm run build
# Outputs to dist/ — host anywhere (S3, R2, Vercel, Cloudflare Pages)
```

## First call in 5 steps

1. Paste a Stoa endpoint URL into the Connect tab (e.g. `https://tryvext.com/v1/cap`).
2. The inspector fetches `/.well-known/stoa.json` and the capability manifest. You are taken to the Browse tab automatically.
3. Click a capability in the left panel to open the detail pane: URN, side-effect class, idempotency, scopes, declared errors, compensation URN.
4. Fill in the generated input form (or switch to Raw JSON) and click "Call cap".
5. The response renders with a "Receipt verified" badge or "Signature invalid" with details. The full JSON is available below.

## Tabs

### Connect

Paste a Stoa endpoint URL. The inspector fetches `/.well-known/stoa.json` from the host root, validates the discovery document, then fetches the manifest from `manifest_url`. Displays vendor metadata, conformance level, and capability count. Accepts an optional agent JWT for authenticated calls.

### Browse

Searchable list of all capabilities from the manifest. Select a cap to see: URN, summary, side_effect_class, idempotency, scopes_required, declared errors with remediation hints, compensation URN, knowledge artifact link, and decision tree summary if declared. Fill the auto-generated form and call the cap. The response viewer shows status, receipt fields, output, state delta, cost breakdown, and side effects. Export any response as JSON.

### Plan

Build a multi-step saga plan by clicking caps from the left panel. Each step row shows the cap ID, a static input field (JSON), and an input mapping field for wiring previous-step output fields via dot-path notation (e.g. `contact_id=$.id`). Hit "Run plan" to execute steps sequentially, watch live status updates, and see the flame graph rendered from the collected receipts.

### Trace

Subscribe to a resource via the Stoa bus (`GET /v1/subscribe?res=<urn>&since=<v>`). Incoming state-delta events appear in a scrolling list with timestamps, resource URN, version number, op list, and optional agent DID. Expand any event to see the raw JSON payload.

### Conformance

Run the inline L0/L1 conformance suite against the connected endpoint. Tests run in the browser via `fetch` — no server proxy required. Results display as a per-test pass/fail/warn report with spec clause references. The L2-L4 suite (idempotency behavior, state envelope, receipts, compensation) requires live cap invocations and is delegated to the `@stoa/conformance` CLI:

```bash
npx @stoa/conformance test --url https://your-endpoint.com/v1/cap
```

## Architecture

Single-page app — no server, no backend proxy. All network calls go directly from the browser to the Stoa endpoint (CORS must be enabled on the vendor side). Receipt verification is pure Web Crypto (`crypto.subtle.verify`, ECDSA P-256). The JWKS is fetched once per session and cached in memory.

The plan executor runs steps sequentially. Each step's output is available for input mapping to the next step via simple dot-path notation (`$.field.subfield`). Fan-out execution is reserved for a future release.

## Note on CORS

Because the inspector is a static SPA, it makes fetch requests directly from the browser. The Stoa endpoint must respond with appropriate `Access-Control-Allow-Origin` headers. For local development, run your Stoa server on the same origin or configure CORS explicitly.

## This is the canonical debug UI for Stoa

The @stoa/inspector serves the same role for Stoa that the MCP Inspector serves for MCP — a browser-based tool for exploring any conformant endpoint. The key differences are native support for signed receipt verification, multi-step saga plans with flame graph visualization, and live state-delta streaming, all of which are first-class Stoa concepts with no MCP equivalent.

## License

Apache-2.0
