# Stoa Documentation

**docs.stoa.dev** — The official documentation for Stoa, the open substrate for agent-readable SaaS.

Stoa is a typed, signed, idempotent wire protocol plus runtime plus federated registry that gives autonomous agents a first-class way to call any SaaS vendor. Think of it as what MCP gave you at the wire layer, plus the entire economic and operational stack that flows through it: receipts, sagas, wallets, privacy enforcement, identity attestation, conformance certification.

These docs are authoritative. When they conflict with a blog post or a talk, these docs win. When they conflict with [spec/STOA.md](../spec/STOA.md) or [spec/SPEC.md](../spec/SPEC.md), the spec wins — file a correction issue and we will fix the docs.

---

## Navigation

| Section | What it covers | Start here if... |
|---|---|---|
| [Quickstart](quickstart/README.md) | 5-minute hands-on start | You want to run something now |
| [Concepts](concepts/01-wire-envelope.md) | How Stoa works — the mental model | You want to understand before building |
| [Tutorials](tutorials/01-build-a-server.md) | Step-by-step guided builds | You learn by doing, with explanation |
| [Integrations](integrations/01-mcp-backcompat.md) | Connect to Cursor, Claude Desktop, LangGraph | You're wiring Stoa into an existing stack |
| [SDK Reference](sdk/typescript.md) | `@stoa/sdk` and `stoa` (PyPI) API | You're writing agent code |
| [Deploy Guides](deploy/01-cloudflare-workers.md) | Cloudflare, Vercel, Fly.io, self-hosted | You're shipping a server |
| [Conformance](conformance/levels.md) | L0–L4 levels, test suite, self-attestation | You're a vendor proving compliance |
| [Governance](governance/rfc-process.md) | RFC process, foundation handoff, trademark | You want to contribute or fork |

---

## The five things you actually need to know

**1. The unit of Stoa is a capability (cap).**
Every action an agent takes is a `urn:stoa:cap:<vendor>.<domain>.<action>@<semver>` call. Caps have typed inputs, typed outputs, declared side effects, idempotency contracts, and privacy classes. The manifest for each cap lives in [graph/caps/](../graph/caps/).

**2. The wire envelope is Stoa/1.**
Every HTTP request to a Stoa server uses the same JSON envelope: `cap`, `version`, `inputs`, `idem_key`, `budget_usd`, `agent_jwt`, `trace_id`. Every response includes a signed `receipt`. The spec is [RFC-0001](../spec/rfcs/RFC-0001-stoa-1-wire-envelope.md).

**3. Conformance is a public, testable contract — not a badge.**
L0 is "speaks the wire." L4 is "full saga, receipts, privacy routing, identity verification." The [conformance test suite](../conformance/) runs against a live endpoint. Vendors self-attest and publish results. [See levels.](conformance/levels.md)

**4. MCP compatibility is built-in.**
Any Stoa server can expose a `/mcp` endpoint. Agents that only speak MCP work without modification. Agents that speak Stoa get idempotency, receipts, and sagas in addition. [See the integration guide.](integrations/01-mcp-backcompat.md)

**5. The standard is CC-BY-4.0; everything else is Apache-2.0.**
No license trap. No open-core gotcha. Foundation handoff at five independently-conformant vendors. [See governance.](governance/foundation-handoff.md)

---

## Quick links by role

**I'm building an agent that calls SaaS:**
- [Call your first cap](quickstart/client.md)
- [TypeScript SDK reference](sdk/typescript.md)
- [Python SDK reference](sdk/python.md)
- [Multi-step plans with saga rollback](tutorials/04-saga-with-rollback.md)

**I'm a SaaS vendor adding Stoa support:**
- [Build your first server](quickstart/server.md)
- [80-line Stoa server tutorial](tutorials/01-build-a-server.md)
- [Deploy to Cloudflare Workers](deploy/01-cloudflare-workers.md)
- [Run the conformance suite](conformance/suite.md)
- [Generate from your OpenAPI spec in 30 minutes](tutorials/05-add-a-vendor-adapter.md)
- [GitHub Action for CI conformance gating](../actions/conformance-action/README.md)

**I'm integrating Stoa into an AI product (Cursor, Claude Desktop, LangGraph):**
- [MCP compatibility](integrations/01-mcp-backcompat.md)
- [Cursor integration](integrations/02-cursor.md)
- [Claude Desktop](integrations/03-claude-desktop.md)
- [LangGraph workflows](integrations/05-langgraph.md)

**I want to contribute to the standard:**
- [How the RFC process works](governance/rfc-process.md)
- [Write an RFC tutorial](tutorials/03-write-an-rfc.md)
- [Contributing guide](../CONTRIBUTING.md)

---

## Canonical spec cross-references

These docs teach Stoa. The specs define it. Where depth or precision is needed, the docs link directly to spec sections:

| Topic | Spec reference |
|---|---|
| Wire envelope | [SPEC.md §3](../spec/SPEC.md#3-wire-envelope--stoa1), [RFC-0001](../spec/rfcs/RFC-0001-stoa-1-wire-envelope.md) |
| Capability manifest | [SPEC.md §4](../spec/SPEC.md#4-capability-manifest) |
| Conformance levels | [SPEC.md §10](../spec/SPEC.md#10-conformance), [STOA.md §19](../spec/STOA.md#19-conformance-levels) |
| Receipts + Merkle | [STOA.md §11](../spec/STOA.md#11-receipts--audit) |
| Sagas + compensation | [STOA.md §9](../spec/STOA.md#9-sagas--compensation) |
| Identity + DIDs | [STOA.md §8](../spec/STOA.md#8-identity--dids-hives-jwts-reputation) |
| Privacy classes | [STOA.md §13](../spec/STOA.md#13-privacy-classes) |
| Multi-rail payments | [STOA.md §10](../spec/STOA.md#10-cost--settlement--multi-rail) |
| Governance | [GOVERNANCE.md](../spec/GOVERNANCE.md) |
| Foundation handoff | [SPEC.md §11](../spec/SPEC.md#11-versioning--foundation-handoff) |

---

## Reporting issues in the docs

Open an issue at `github.com/Vext-Labs-Inc/stoa` with label `docs`. For substantive corrections to the spec itself, see [governance/rfc-process.md](governance/rfc-process.md).
