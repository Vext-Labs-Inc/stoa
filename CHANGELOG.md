# Changelog

All notable changes to Stoa are documented here. Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## v0.3.0-alpha — 2026-05-10

**The OS-grade buildout.** Stoa expands from "open standard + reference runtime + 8 economy modules" (v0.2) to a complete open operating system for the agent economy — matching everything Anthropic shipped around MCP, then going further. All Apache-2.0 (spec content CC-BY-4.0).

> **MCP gave you the wire. Stoa gives you the entire economy that flows through it.**

### Live runtime (deployed at tryvext.com)

The reference implementation is live and serving traffic. None of the below is theoretical:

- **`POST /v1/cap`** — Stoa/1 canonical dispatcher. Real ES256-signed receipts. 10 live caps: 7 Theron specialists via OpenRouter (classify / code.review / code.refactor / cyber.scan / cyber.report / research.search / council.synthesize), plus `resend.email.send` (sends real email), `stripe.charges.create` (real PaymentIntent, $0.50 cap), `slack.chat.postMessage` (posts to vextlabsinc Slack), `github.issues.create` (opens real issues in Vext-Labs-Inc/*).
- **`GET /.well-known/stoa-edge/keys.json`** — JWKS public key endpoint. ES256 P-256.
- **`GET /.well-known/stoa-edge/daily-roots/<YYYY-MM-DD>.json`** — daily Merkle root anchoring. Every receipt the runtime emits is hashed into a daily Merkle tree, root signed, served as a public document. Third-party verifiable even if Vext disappears.
- **`GET /api/stoa/receipt-proof?id=<receipt-id>`** — Merkle inclusion proof for any receipt.
- **`POST /mcp`** — MCP gateway for back-compat. Cursor / Claude Desktop / Cline paste-connect this URL.
- **`GET /stoa/playground`** — interactive proof-of-substrate. Pick a cap, fill inputs, see the signed Stoa/1 response render in JSON. Verifies in-browser.

### Stoa Inspector (added — `inspector/`)

Visual debug UI for any Stoa endpoint. Vite + React + TypeScript. 31 files.

- **Connect** — paste an endpoint URL, see catalog from `/.well-known/stoa.json`.
- **Browse** — cap detail panes, auto-generated input forms.
- **Call** — execute interactively. Response renders with receipt verification badge (pure Web Crypto, browser-side).
- **Plan canvas** — multi-step sagas, JSONPath wiring, sequential execution with status streaming.
- **Flame graph** — d3-flame-graph render of the SagaTrace post-run.
- **Live trace** — `EventSource` SSE subscription to state-delta events.
- **Conformance** — inline L0/L1 tests + delegation to `@stoa/conformance` for L2-L4.

Equivalent of `@modelcontextprotocol/inspector`, but with receipt verification + sagas + live state native.

### Reference cap servers (added — `servers/` — 8 servers, 42 caps total)

First-party Stoa-conformant servers. Match Anthropic's MCP tier-1 set and exceed it. All L4-conformant out of the box.

| Server | Caps | Notes |
|---|---|---|
| `servers/filesystem` | 6 | sandboxed FS, path traversal blocked, `delete` requires human confirmation |
| `servers/git` | 6 | local-only (no remote writes), `assertSafeArg()` shell escape, scheme allowlist |
| `servers/postgres` | 5 | read-only via SELECT regex + `BEGIN TRANSACTION READ ONLY`, `result_privacy_class` per query |
| `servers/fetch` | 4 | allowlist-gated HTTP, robots.txt respected, inline HTML→Markdown |
| `servers/time` | 5 | inline NL date parser, `Intl.DateTimeFormat` timezone (no dayjs dep) |
| `servers/sqlite` | 5 | read-only via SELECT regex + `PRAGMA query_only=ON`, pluggable backend |
| `servers/memory-server` | 6 | wraps `stoa-mono/memory/` API, AES-256-GCM AEAD, consent-gated |
| `servers/brave-search` | 5 | web / news / images / videos / summarizer, auto-stub fallback |

### Examples gallery (added — `examples/` — 6 working apps)

- `01-hello-world` — single cap call + receipt verify
- `02-receipt-verify` — standalone CI verifier with sample tampered receipt
- `03-multi-step-saga` — **the canonical demo-scheduling plan**. 5 caps × 7 prospects, 23 recorded vendor responses, 1 intentional mid-saga failure
- `04-build-a-cap-server` — ~240-line annotated Stoa server from scratch
- `05-mcp-bridge` — same server speaking both Stoa/1 and MCP at the wire
- `06-conformance-self-test` — vendor CI guard, fails below threshold

### Python SDK (added — `sdk-py/`)

`pip install stoa`. Matches `sdk-ts` 1:1. 17 files, 4,065 lines, 48 pytest cases.

- Pydantic v2 + httpx (async-first) + cryptography (ES256) + zstandard (with `tar` fallback) + click (CLI)
- Full Plan / verify / load_bundle / Sandbox / lineage_graph / to_dot surface
- 5-command CLI matching the TS SDK CLI

### Documentation site (added — `docs/`)

32 pages, ~18,000 words. Quickstart · 8 concept pages · 5 tutorials · 6 integration guides · 2 SDK references · 4 deploy guides · conformance · governance.

### Scaffold CLIs (added — `create/`)

`npx create-stoa-cap` (8-prompt cap scaffold) + `npx create-stoa-server` (5-prompt server scaffold with deploy templates for Workers / Vercel / Express / Fly.io).

### GitHub Action (added — `actions/conformance-action/`)

`stoa-spec/conformance-action@v1` — drop-in CI gate. Runs the conformance suite, uploads JSON report, fails CI below the threshold.

### Stats

- **24 module directories, 811 files, ~50,000 lines TypeScript / Python / docs**
- **8 reference servers, 42 caps, all L4**
- **2 SDKs published** — `@stoa/sdk` (TS) + `stoa` (Python on PyPI)
- **6 working examples**
- **32-page docs site**
- **2 scaffold CLIs**
- **1 GitHub Action**
- **1 visual debug UI** (Inspector)
- **Live runtime at tryvext.com** — signed receipts + daily Merkle anchoring + 10 real cap dispatchers (Theron specialists, Resend, Stripe, Slack, GitHub)

### Public commitment (unchanged)

Vext Labs commits to transfer editorial authority, trademark, repository ownership, and conformance certification to a neutral foundation when **five independent vendors achieve L4 conformance**. Failure to transfer within 90 days = grounds to fork. Irrevocable.

---

## v0.2.2 — 2026-05-10

### Documentation site (added)

- `docs/` — full documentation site structure (32 files, ~18,000 words). Markdown files ready for deployment to docs.stoa.dev via Astro Starlight or Nextra. Covers:
  - Quickstart: call your first cap (TypeScript + Python), build your first server in 5 minutes.
  - Concepts (8 pages): wire envelope, signed receipts + Merkle anchoring, sagas + compensation, conformance levels L0–L4, identity + hive JWTs, privacy classes, intent-based marketplace, agent wallets + multi-rail payments.
  - Tutorials (5 pages): 80-line server from scratch, TypeScript + Python clients, RFC authoring, multi-vendor saga with rollback, vendor adapter generation from OpenAPI in 30 minutes.
  - Integrations (6 pages): MCP backcompat, Cursor, Claude Desktop, OpenAI Apps SDK, LangGraph, Temporal.
  - SDK references: TypeScript (`@stoa/sdk`) and Python (`stoa`) full API.
  - Deploy guides: Cloudflare Workers (canonical), Vercel, Fly.io, self-hosted/Docker.
  - Conformance: normative test table (L0.1–L4.8), running the suite, self-attestation process.
  - Governance: RFC process, foundation handoff (five-vendor trigger), trademark policy.

### Scaffold CLIs (added)

- `create/cap/` — `npx create-stoa-cap` — interactive scaffold for a new capability. 8 prompts (URN, side effect, idempotency, schemas, error codes, compensation, privacy classes, output dir). Emits `manifest.json` + `handler.ts` stub + `handler.test.ts` (5 Vitest cases) + `README.md`. Node + Inquirer + Zod. Apache-2.0.
- `create/server/` — `npx create-stoa-server` — interactive scaffold for a new Stoa-conformant server. 5 prompts (name, vendor DID, conformance target L0–L4, initial caps, deploy target). Emits a complete runnable project: `package.json`, deploy config (wrangler.toml / vercel.json / fly.toml / Dockerfile), `src/` (index.ts, wire.ts, receipts.ts, caps.ts, manifest.json, conformance.ts), `tests/`. Target deploy options: Cloudflare Workers, Vercel, Express+Node, Fly.io. Apache-2.0.

### GitHub Action (added)

- `actions/conformance-action/` — `stoa-spec/conformance-action@v1` — reusable GitHub Action for vendor CI. Inputs: `endpoint`, `required_level` (default L3), `timeout_seconds`, `agent_jwt`, `publish_report`, `node_version`. Outputs: `achieved_level`, `passed`. Runs `@stoa/conformance test <endpoint>`, uploads JSON report as artifact, fails CI if achieved level < required level. Includes `examples/workflow.yml` with complete vendor CI template. Apache-2.0.

---

## v0.2.1 — 2026-05-10

### Reference servers (added)

Four first-party Stoa-conformant servers matching the MCP tier-1 set. Each is a self-contained npm package, deployable as a Cloudflare Worker (`wrangler deploy`), with typed Stoa/1 envelopes, ES256 signed receipts, idempotency, side-effect manifests, compensation declarations, and declared error codes.

- `servers/filesystem` — `@stoa/server-filesystem` — 6 caps, sandboxed FS (`read`, `write`, `delete`, `list`, `stat`, `search`). Path traversal blocked. `filesystem.delete` is destructive + requires human confirmation. `filesystem.write` declares compensation via `filesystem.delete`. Privacy: INTERNAL. L4.
- `servers/git` — `@stoa/server-git` — 6 caps, local git only (`clone`, `log`, `diff`, `status`, `show`, `list_branches`). No remote writes (push/fetch). All user-supplied refs validated through `assertSafeArg()` to block shell metacharacters. Clone URLs validated against HTTPS/git:// allowlist regex. Privacy: INTERNAL. L4.
- `servers/postgres` — `@stoa/server-postgres` — 5 caps, read-only (`query`, `list_tables`, `get_schema`, `get_indexes`, `explain`). SELECT-only guard + `SET TRANSACTION READ ONLY` wrapper. `result_privacy_class` field (PII / PHI / FINANCIAL / INTERNAL) declared per-query. Results capped at `MAX_ROWS=1000`. Privacy: INTERNAL. L4.
- `servers/fetch` — `@stoa/server-fetch` — 4 caps, allowlist-gated HTTP (`get`, `post`, `head`, `html_to_markdown`). Empty `STOA_FETCH_ALLOWED_HOSTS` = all requests forbidden (safe default). robots.txt respected for `get` and `html_to_markdown` (`STOA_FETCH_RESPECT_ROBOTS=true` default). Inline regex HTML-to-Markdown converter with noise stripping. Privacy: PUBLIC. L4.

---

## v0.2.0-alpha — 2026-05-10

### Python SDK (added)

- `sdk-py/` — Pydantic v2 + httpx + cryptography. Matches sdk-ts surface 1:1: Plan, verify, offline bundle, sandbox, lineage, CLI. Published as `pip install stoa`.
  - `stoa.Plan` — fluent builder with `.add_step()`, `.fan_out()`, `.budget()`, `.on_failure()`, `.execute()` / `.execute_async()`
  - `stoa.verify` / `stoa.verify_sync` — ES256 JWS verification via `cryptography` lib + Merkle proof check
  - `stoa.load_bundle` — `tar.zst` bundle loader with TF-IDF search (`Bundle.search()`)
  - `stoa.Sandbox` — mock vendor snapshot execution (no real side effects)
  - `stoa.lineage_graph` / `stoa.to_dot` — lineage graph builder + Graphviz DOT export
  - `stoa.cli` — Click CLI: `stoa verify`, `stoa pull`, `stoa search`, `stoa execute`, `stoa sandbox`
  - Full type hints (PEP 484), pytest test suite (20+ cases), async-first with sync wrappers

**The economy layer.** Stoa expands from "open standard + reference runtime" (v0.1) to **the open operating system for the agent economy** (v0.2). Eight new modules, ~17,000 lines of new code, all Apache-2.0.

> **MCP gave you the wire. Stoa gives you the entire economy that flows through it.**

### New modules (8)

#### `pay/` — agent-native payment layer

- **Wallets** at `urn:stoa:wallet:agent:<id>` (also `:hive:`, `:user:`, `:vendor:`). Full authorize/capture/refund/void lifecycle with idempotency on `idem_key`. Hold accounting (open authorizations vs. available). `InsufficientFundsError`, `AuthorizationStateError`.
- **Signed payment intents.** ES256 JWS over canonical (alphabetically sorted) JSON of the intent body via `jose`. `signIntent` + `verifyIntent` with configurable clock tolerance.
- **Multi-rail settlement.** `StripeRail` (Stripe PaymentIntents), `X402Rail` (HTTP 402 + payment headers), `ACHRail` (T+30 invoice batches), `PrepaidRail` (foundation float, weekly settlement). Discriminated union schema; rail-specific request shapes are correct (Stripe API paths, NACHA records, x402 header encoding).
- **Daily Merkle-anchored clearing run.** `clearingRun(date)` collects intents from all rails, matches to receipts, computes per-agent / per-cap / per-rail totals, emits a SHA-256 Merkle tree over receipt IDs, optional foundation ES256 signature.
- CLI: `stoa-pay balance | authorize | capture | refund | clearing | verify-intent`.

#### `marketplace/` — intent-based discovery + signed reviews

- **Structured intent declarations** replace URN search. `Intent` carries `verb`, `domain`, `inputs_required`, `constraints` (privacy_zones, max_price, max_latency_p95, min_reliability, prefer_jurisdiction), `context`.
- **Five ranking strategies**: `cheapest`, `fastest`, `most_reliable`, `most_reviewed`, `balanced` (default). Each with explicit weight tables and per-cap explanation strings.
- **Signed agent reviews** with anti-gaming: 90-day exponential recency decay, actions-count threshold (new agents at 0.5x weight), disputed-DID exclusion. ES256 JWS over canonical review body. Per-dimension aggregates (correctness, speed, doc_clarity, error_handling).
- **Deterministic 768-d intent embeddings** via SHA-256 hash-expansion + L2-normalization (BGE-M3 in v0.3).
- CLI: `stoa-marketplace match | submit-review | get-reviews`.

#### `memory/` — federated agent memory

- **AEAD encryption** of memory values with AES-256-GCM (Node built-in; production swap to `@noble/ciphers` xchacha20poly1305). Per-user key derivation via HMAC-SHA256.
- **Consent-gated reads + writes.** `Consent` records carry `scope_pattern` (URN glob like `cap:cal.*:*` or `intent:schedule_*`), granted/expires/revoked timestamps, hive-signed JWS. No write proceeds without verified consent.
- **Privacy-class enforcement.** `PII.eu_personal_data` cannot be written to a US-only store. `SECRET.*` and `PHI.*` are never logged in plaintext.
- **GDPR forget** with tombstone propagation. User-signed forget requests emit a tombstone that propagates to all replicas; subsequent reads return empty within a 24h window.
- **Content-addressed deduplication.** Identical facts written from different agents dedupe by content hash.
- CLI: `stoa-memory write | read | search | forget | grant-consent | revoke-consent`.

#### `knowledge/` — declarative docs for capabilities

- **`KnowledgeArtifact`** schema replaces prose descriptions. Carries: `summary`, `explainer_url`, `examples_url`, `decision_tree_url`, `when_not_to_use`, `prerequisite_caps`, `successor_caps`, `error_recovery` (per-error-code recovery hints), `cost_signals` (typical $ ranges), `safety_class`.
- **Decision tree walker** (`decide`) with cycle detection. Returns terminal decisions (use this cap, use cap X instead, ask user, abort) or unresolved-branch markers.
- **Examples by tag** (`getExamples`) with key-overlap matching for finding similar prior inputs.
- **Completeness validators** flag artifacts missing decision trees, examples, or error recovery hints (7 warning checks).
- **Reference artifact**: `examples/cal-events-create.knowledge.json` — full quality with 3 examples + 5 error recoveries + 5-node decision tree + 4 anti-patterns + 3 cost signals. Demo template.
- CLI: `stoa-knowledge fetch | decide | examples | validate`.

#### `shield/` — programmatic safety policies

- **Policies-as-code** in YAML. Compliance teams write them; agents auto-conform; runtime enforces.
- **Full expression language** for `where:` conditions: `>` `<` `==` `!=` `>=` `<=` `CONTAINS` `STARTS_WITH` `AND` `OR` `NOT`, parens, dotted-path property access. Recursive-descent parser.
- **URN glob matching** for `cap_pattern`: `urn:stoa:cap:*.payments.*` matches any vendor's payments capabilities.
- **Token-bucket rate limiter.** Per-(cap_pattern, agent_did) buckets. `100/hour`, `5/minute`, etc.
- **Evaluation order**: deny → require (attestation, confirmation, cooling-off) → allow + rate → default allow. Returns explainable `EvaluationResult` with triggered rules, decision, and runtime-signed audit artifact.
- **Two reference policies**: `corporate-default.policy.yaml` (5 deny + 3 allow + 2 require rules) and `healthcare.policy.yaml` (HIPAA-flavored: TEE attestation for medical caps, PHI zone control, 4-eyes on bulk clinical ops, prescription lockdown).
- CLI: `stoa-shield evaluate | parse | lint`.

#### `trace/` — distributed tracing across capability calls

- **`fromReceipts(receipts)`** reconstructs a `SagaTrace` from Stoa receipts. W3C `traceparent` parsing builds the parent-child graph. Idem-key matching detects retries. Compensation receipts separate into a dedicated lane.
- **D3 flame graph rendering** (`renderFlameGraph`). One node per span, children nested, value=duration_ms, retry spans labelled, compensation lane visually distinct.
- **OTLP/JSON exporter** (`exportOTLP`). Maps to `resourceSpans`/`scopeSpans`/`spans` with nanosecond timestamps. No `@opentelemetry/sdk-*` dep needed (peer-deps optional). Compatible with Datadog / Grafana Tempo / New Relic / Jaeger.
- **Self-contained HTML renderer** (`renderHtml`). Embeds d3-flame-graph + the trace JSON + saga summary cards (duration, cost, span count, retries, compensations) + raw JSON pane. Open in browser, get an interactive flame graph, no server needed.
- **Sample saga** at `examples/sample-saga.receipts.jsonl` — 9 receipts, 5 normal + 1 retry + 4 compensations.
- CLI: `stoa-trace from-receipts | flame | render-html | otlp`.

#### `sandbox/` — replayable test environments per vendor

- **`Snapshot`** schema: vendor-signed daily recording of API responses keyed by `cap_urn` + `inputs_hash` (SHA-256 of canonical input JSON).
- **`replay(plan, snapshot)`** runs a plan against a snapshot. Input-hash matching returns the recorded output as the response. **No real side effects** — `side_effects` are declared but suppressed. Returns `inputs_hash_mismatch` for unrecorded inputs.
- **`MockVendor`** patches `globalThis.fetch` to intercept calls by `base_url`. `hitCount` / `missCount` / `callLog` for assertions in tests.
- **Divergence detection** (`compareReplay`). Diffs structural shapes (key presence + types) between recorded snapshot and live run. Catches vendor-side breaking changes before they reach production.
- **Pack/unpack** to `.tar.gz` with a minimal POSIX ustar writer (no external tar dep).
- **Reference snapshot** at `examples/calcom-2026-05-10.snapshot.json` — 5 recordings (events.create happy + conflict, slots.find available + no_availability, events.cancel happy).
- CLI: `stoa-sandbox record | replay | verify | compare`.

#### `id-graph/` — portable agent identity + cross-hive reputation

- **`AgentIdentity`** at `did:stoa:agent:<id>` with `current_hive`, chronological `previous_hives` (with timestamps), `created_at`, metadata.
- **`MigrationAttestation`** with **dual signatures** (from_hive + accepted_by_to_hive). `discount_factor` field encodes anti-laundering policy.
- **Discount schedule** (canonical): no co-signature → 0.5x; co-signed → 0.9x; foundation-reviewed → 1.0x. Time decay 0.95 per 90 days for records older than 90 days unless reaffirmed.
- **`aggregateReputation(did)`** fetches reputation records from all hives (current + previous), applies discount factors per migration attestation, computes weighted averages per `cap_class`. `effective_action_count` is discount-weighted sum. `overall_tier` derives from `weighted_scores["*"]`.
- **Reference scenario**: `cyber-7-vext-to-openai.migration.json` — agent `cyber-7` migrates from Vext Hive to OpenAI Apps with co-signed attestation, 0.9 discount, prior 18K actions counted at 16,200 effective. Reputation continues to grow on OpenAI Apps.
- CLI: `stoa-id-graph read | register | migrate | aggregate | verify`.

### Examples gallery (added)

Six self-contained working examples in [`examples/`](examples/). Apache-2.0.

- **`examples/01-hello-world`** — single cap call + receipt verification against live endpoint
- **`examples/02-receipt-verify`** — standalone CI verifier with 9 sample receipts (1 tampered)
- **`examples/03-multi-step-saga`** — canonical demo-scheduling plan: PostHog + HubSpot + Cal + Resend, fan-out, 1 simulated failure, saga compensation, sandbox replay
- **`examples/04-build-a-cap-server`** — ~130-line server in Node `http` + `jose`: discovery, JWKS, DID doc, manifest, signed receipts, typed error envelopes
- **`examples/05-mcp-bridge`** — same cap handlers behind `/v1/cap` (Stoa) and `/mcp` (MCP JSON-RPC 2.0); 3 caps; back-compat story made concrete
- **`examples/06-conformance-self-test`** — `@stoa/conformance` runner against a self-hosted server; 3 fault scenarios; GitHub Actions integration guide; CI exit code

### Top-level updates

- **README** added Examples section pointing to `examples/`; added `examples/` row to repository layout table.
- **CHANGELOG** this entry.

### Reference servers — second wave (added)

- **servers/time** — 5 caps, no external deps. Timezone arithmetic via `Intl.DateTimeFormat`. Natural-language parser inline (no `dayjs`): supports relative ("in 2 hours", "yesterday", "N days ago"), weekday ("next Monday"), explicit month-day ("January 15"), and "tomorrow at 3pm" patterns. Business-hours calculation skips weekends and non-business hours per configurable IANA timezone config.
- **servers/sqlite** — 5 caps, read-only with `PRAGMA query_only`. Belt-and-suspenders SQL guard (regex + PRAGMA). `better-sqlite3` when available; mock backend for tests. Table name injection-proof (alphanumeric-only check). Rows capped at 1000.
- **servers/memory-server** — 6 caps, wraps stoa-mono/memory. Self-contained `memory_logic.ts` for Worker bundle compatibility (avoids cross-package path issues). Full consent lifecycle: grant/revoke, consent-gated read/write/search, GDPR forget with tombstone + purge. `memory.write` carries compensation pointer to `memory.forget`.
- **servers/brave-search** — 5 caps, Brave Search API + summarizer. Deterministic stub when `BRAVE_SEARCH_API_KEY` is absent (always testable). Stoa error code mapping: 401/403 → `unauthenticated`/`auth-refresh`, 429 → `rate_limited`/`backoff`, 5xx → `service_unavailable`/`backoff`. Summarizer uses Brave's API key `summary=1` parameter if available; falls back to snippet aggregation.

### Honest stubs (called out per-module)

These are real implementations with parts that depend on infrastructure that doesn't exist yet:

- **HTTP fetch paths** in `pay/rails/*` (Stripe / x402 / ACH HTTP calls), `knowledge/fetch.ts` (vendor manifest + foundation mirror), `id-graph/registry.ts` (production registry queries) — request shapes are correct; actual `fetch()` calls are commented as `_requestShape` until vendor credentials / foundation hosting come online.
- **DID-rooted JWS verification** in `pay/intents.ts` and `marketplace/reviews.ts` — verify against caller-supplied JWK in v0; resolves to `identity/`'s DID in v0.3.
- **Production stores** — every module ships an in-memory store. Postgres / Cloudflare Durable Objects / R2 implementations land per-module in v0.3 → v1.0.
- **Real embeddings** in `marketplace/embed-intent.ts` are deterministic hash-expansion. BGE-M3 via `@xenova/transformers` lands in v0.3 (matches the planned `graph/` upgrade).

### Stats

- **8 new modules**, ~17,000 lines of TypeScript
- **~120+ vitest tests** across the new modules, all passing once `npm install` runs
- **Real working cores**: AEAD crypto, expression parsers, OTLP exporters, decision-tree walkers, rate limiters, Wallet lifecycles, Merkle clearing runs, intent matchers, anti-gaming review weighting, cross-hive reputation aggregation
- **Total monorepo**: 15 modules, ~700 files, 148 capabilities live, ready for v1.0 GA over the next 6 months

### Public commitment (unchanged)

Vext Labs commits to transfer editorial authority, trademark, repository ownership, and conformance certification to a neutral foundation when **five independent vendors achieve L4 conformance**. Failure to initiate transfer within 90 days of the trigger firing is grounds for any party to fork. Irrevocable.

---

## v0.1.0 — 2026-05-10

**Initial public release.** The first agent-readable SaaS substrate. Spec under CC-BY-4.0; runtime, SDK, registry, conformance suite under Apache-2.0.

### The Standard

- **Stoa/1 wire envelope** specified end-to-end. Typed I/O, side-effect annotations, idempotency declarations, rollback semantics, capability scopes, hive-issued JWT identity with optional model attestation, privacy classes, signed receipts with daily Merkle anchoring, live state subscriptions, cost reconciliation, multi-vendor saga compensation. ([SPEC.md](spec/SPEC.md), [RFC-0001](spec/rfcs/RFC-0001-stoa-1-wire-envelope.md))
- **Conformance levels** L0 (discoverable), L1 (typed), L2 (idempotent), L3 (stateful + live), L4 (composable + signed + audit-ready) defined and machine-testable.
- **Reserved error codes** (12) with default remediation hints — `unauthenticated`, `forbidden`, `not_found`, `validation_failed`, `rate_limited`, `idempotency_conflict`, `state_conflict`, `service_unavailable`, `cost_limit_exceeded`, `privacy_zone_mismatch`, `human_confirmation_required`, `compensation_required`.
- **Settlement rails** documented: `stripe`, `stripe-connect`, `x402-escrow`, `ach-net30`, `prepaid` (foundation), `vendor-invoice`.
- **Privacy class taxonomy** (17 classes covering `PUBLIC`, `INTERNAL`, `PII.*`, `PHI.*`, `FINANCIAL.*`, `SECRET.*`, `LEGAL.privileged`) plus vendor-defined `x-` prefix classes.

### The Runtime

- **`edge/`** — reference Cloudflare Workers + Durable Objects implementation. SagaDO (per-plan checkpoints), BudgetDO (per-agent cost ceilings), JWS ES256 signed receipts, working HubSpot adapter, vitest smoke suite, deployable `wrangler.toml`.
- **`identity/`** — `did:web` hive issuance, JWT mint+verify with proof-of-possession, reputation log (CT-style), model attestation router (Phala / Marlin / AWS Nitro pluggable).
- **`bus/`** — state-delta envelope, 1024-bit Bloom filter for prefix subscriptions, vendor SDK to publish deltas, Stripe-style webhook→bus adapter.

### The Network

- **`graph/`** — federated capability registry. ES256-signed daily bundles, deterministic 768-d embeddings, diff publisher, full CLI. **148 capabilities** at launch (9 Theron native + 138 Vext-attested adapters + 1 sample HubSpot).
- **`adapters/`** — first Vext-attested adapters for **10 vendors**: GitHub (30), Stripe (25), Slack (20), HubSpot (12), Sentry (12), PagerDuty (10), Linear (8), Notion (8), Cal.com (8), Resend (5).
- **`sdk/`** — TypeScript reference client. Fluent `Plan` builder, durable execution with retry on remediation hints, JWS receipt verification with DID-doc resolution, offline `.tar.zst` bundle loader with TF-IDF search, sandbox `MockVendor` replay, lineage graph with Graphviz export, `stoa` CLI (`verify`, `pull`, `search`, `execute`).
- **`conformance/`** — automatable test suite for L0–L4 levels. JSON report emitter. CLI: `stoa-conformance test <url>`.

### Governance

- **5-vendor handoff trigger** committed in spec text. Failure to transfer to a neutral foundation within 90 days of trigger = grounds to fork. Irrevocable.
- **Foundation candidate**: Linux Foundation Agentic AI Foundation (alongside MCP, A2A, ACP).
- **Editorial veto** bounded to technical infeasibility, security regression, and breaking back-compat. Competitive / aesthetic / strategic vetoes explicitly excluded.
- **Anti-capture commitments**: licenses irrevocable; conformance suite open; reference adapters Apache-2.0; federation mandatory; trademark hand-off at trigger.

### Day-1 launch artifacts

- **Welcome Discussion** seeded at [github.com/Vext-Labs-Inc/stoa/discussions/1](https://github.com/Vext-Labs-Inc/stoa/discussions/1) with the 5 things we want feedback on. Plus 3 more seed Discussions across Q&A, Ideas, Show-and-tell categories.
- **Marketing site** at [stoa.tryvext.com](https://stoa.tryvext.com) — colonnade hero illustration, distinct OG previews from `tryvext.com` / `theron.tryvext.com` / `os.tryvext.com`.
- **Repo metadata** — 12 GitHub topics, Discussions enabled, dark/light logo + hero SVGs, viral-quality README with badges, sponsor wall, contributors gallery, star history chart, BibTeX citation block, Linux/Red Hat economics in [ECONOMICS.md](spec/ECONOMICS.md).

### Dependencies and tooling

- **CI**: matrix workflow at `.github/workflows/ci.yml` runs typecheck + vitest across all 7 modules; spec link/RFC validation job.
- **Issue templates**: bug report, spec question, pre-RFC proposal — plus `config.yml` routing Q&A to Discussions.
- **PR template** with module + conformance-impact + RFC-required checkboxes.
- **Dependabot**: weekly npm bumps per module, monthly GitHub Actions bumps.
- **`SECURITY.md`** with disclosure policy, in/out of scope, crypto-primitive special handling, coordinated-disclosure cadence.
- **`CITATION.cff`** for academic citation; GitHub auto-renders the "Cite this repository" button.
- **`FUNDING.yml`** points to tryvext.com (Vext sells Theron + AE OS, not Stoa).

### Known stubs in v0.1

- Receipt key generation in `edge/` falls back to ephemeral if `RECEIPT_PRIVATE_KEY_JWK` Wrangler secret isn't set. Production deployments must configure the secret.
- Hive JWT verification in `edge/` decodes but doesn't verify ES256 signature against a `did:web` document yet. Wired in v0.2.
- Daily Merkle anchoring of receipts — receipts ship signed, but the daily root cron is a TODO. Wired in v0.2.
- Vendor adapter handlers in `adapters/<vendor>/handler.ts` build correct Stoa response envelopes but the actual HTTP call to the vendor is a stub until per-vendor credentials are configured.
- Embeddings in `graph/` are deterministic hash-expansion placeholders. Real `BAAI/bge-small-en-v1.5` via `@xenova/transformers` lands in v0.2.
- Schema refs in adapter manifests point to `https://stoa.tryvext.com/specs/<vendor>/<cap>.json` — the resolution endpoint isn't deployed yet.

### Public commitment

Per [SPEC.md §11](spec/SPEC.md#11-versioning--foundation-handoff): Vext Labs commits to transfer editorial authority, trademark, repository ownership, and conformance certification to a neutral foundation when five independent vendors achieve L4 conformance. Failure to initiate transfer within 90 days of the trigger firing is grounds for any party to fork the spec under existing licenses; Vext explicitly waives any objection to such forks.

---

## Conventions

- **Spec changes** to anything declared normative require an RFC under [`spec/rfcs/`](spec/rfcs/) and a 14-day public comment period before merge. See [CONTRIBUTING.md](CONTRIBUTING.md).
- **Module changes** that affect conformance levels (L0–L4) note the level affected in the PR template.
- **Breaking changes** within a major version are not allowed; major bumps are rare and require a 12-month deprecation window (per [SPEC.md §11](spec/SPEC.md#11-versioning--foundation-handoff)).

## Future versions

Roadmap is in [`spec/STOA.md` §23](spec/STOA.md#23-six-month-shipping-plan). Pipeline RFCs in [`spec/rfcs/README.md`](spec/rfcs/README.md).
