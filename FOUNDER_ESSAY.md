# Founder Essay

> *In the colonnaded walkway of ancient Athens, philosophers and merchants
> worked under one roof. Ideas became contracts. Contracts became commerce.
> The στοά was the substrate of how Athens did business with itself. Stoa
> is what we call the substrate of how the world does business with agents.*

A longer-form companion to [`spec/FOUNDER_ESSAY.md`](./spec/FOUNDER_ESSAY.md).

---

## The wager

Today's autonomous agents drive software built for humans. They click
pixels, scrape DOMs, parse rendered HTML, and hallucinate when a button
moves. The industry response has been *"make the agent smarter."* That
is the wrong direction.

The right direction is to make the substrate agent-shaped: typed I/O,
signed receipts, idempotent retries, declared side-effects, cost
ceilings, deterministic state envelopes, machine-readable
remediation hints, capability discovery by intent. The infrastructure
the human web took twenty years to grow needs to grow in months for
agents, because the work agents do does not wait.

## Why MCP is not enough

MCP won the wire layer. It does not ship idempotency, typed errors,
signed receipts, multi-vendor sagas, cost reconciliation, hive identity
attestation, privacy classes, or live state subscriptions. The April
2026 OX Security report on MCP's RCE-by-design class and Julien
Simon's critique of *"MCP's disregard for forty years of RPC best
practices"* are two angles on the same gap. Stoa is the upper-stack
layer MCP refused to ship. A Stoa-conformant server can speak MCP at
the wire layer for backwards compatibility.

## The three pillars

```
   ┌────────────────────────────────────────────┐
   │          THE STANDARD  (CC-BY-4.0)         │   spec/
   │  Stoa/1 wire envelope, capability manifest │
   │  typed I/O, side-effects, idempotency,     │
   │  rollback, scopes, errors, conformance     │
   └────────────────────────────────────────────┘
                     │
   ┌─────────────────┴──────────────────────────┐
   │          THE RUNTIME   (Apache-2.0)        │   edge/  identity/  bus/
   │  Edge workers, Saga DO, Budget DO,         │
   │  signed receipts, identity verification,   │
   │  live state-delta bus                      │
   └────────────────────────────────────────────┘
                     │
   ┌─────────────────┴──────────────────────────┐
   │          THE NETWORK   (Apache-2.0)        │   graph/  sdk/  conformance/
   │  Federated capability graph: signed Merkle │
   │  tree, embeddings, attestations, price     │
   │  oracle, daily bundles, no choke point     │
   └────────────────────────────────────────────┘
```

## What Stoa adds beyond MCP and OpenAPI

| Characteristic | Browser scraping | OpenAPI 3.1 | MCP | Stoa |
|---|---|---|---|---|
| Stability under UI redesign | broken | unaffected | unaffected | unaffected |
| Idempotency contract | no | partial | no | yes (declared, mandatory at L2+) |
| Pagination determinism | no | partial | no | yes (opaque continuations) |
| Typed errors w/ remediation | no | code only | prose only | yes (enum + hints + next_capability URN) |
| Capability discovery | DOM-walk | path-based | keyword over prose | URN + embedding + structural query |
| Cost predictability | no | no | no | yes (price oracle, per-capability) |
| Multi-vendor sagas | manual | manual | manual | declared in graph; auto-compensation |
| Signed receipts | n/a | n/a | n/a | JWS + daily Merkle root anchoring |
| Live state subscriptions | manual webhook | manual webhook | manual | state-delta bus, prefix subs |
| Privacy classes (PII / PHI) | manual | manual | manual | declared at field level; routing enforced |
| Agent identity attestation | n/a | n/a | n/a | hive-issued JWT + model attestation |
| Audit trail (Acting-As) | manual | manual | manual | first-class |
| Conformance attestation | n/a | none | none | open test suite, 5 levels |

## Governance

Vext Labs is the editor of v0.1. The spec passes to a foundation
(Linux Foundation, OpenInfra, or equivalent) when five independent
vendors publish full-conformance receipts. The handoff trigger and
the editor's responsibilities are in
[`spec/GOVERNANCE.md`](./spec/GOVERNANCE.md).

The decision to disclaim long-term ownership at the editor level is
deliberate. Substrate layers (TCP/IP, HTTP, OpenAPI, MCP) never
monetize at the protocol layer. They become valuable to everyone by
belonging to nobody. Vext Labs monetizes Theron, Hive, and AE OS;
Vext Labs does not monetize Stoa.

## Read next

- [README.md](./README.md) — the runnable verifier and the vendor scoreboard
- [spec/STOA.md](./spec/STOA.md) — the v0.1 wire spec
- [spec/SPEC.md](./spec/SPEC.md) — the implementer's reference
- [spec/GOVERNANCE.md](./spec/GOVERNANCE.md) — the handoff plan
- [packages/stoa-verify/README.md](./packages/stoa-verify/README.md) — verify a receipt
