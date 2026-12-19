# spec/

The Stoa **standard**. Spec text, RFCs, governance, economics, founder essay, brand, positioning, launch kit. All under [CC-BY-4.0](../LICENSE).

## Read order

| File | What | Length |
|---|---|---|
| [STOA.md](STOA.md) | **Master architecture and manifesto.** 25 sections covering the wire envelope, edge runtime, federated capability graph, identity, sagas, cost, receipts, live state, privacy classes, offline bundles, composition, sandbox/replay, adapter framework, conformance levels, governance, economics, modules, 6-month plan, FAQ. **Start here.** | ~8K words |
| [SPEC.md](SPEC.md) | The Stoa v0.1 specification. Discovery, capability manifest, state envelope, error contracts, scopes, authentication, conformance, versioning, license. The normative reference. | ~5K words |
| [GOVERNANCE.md](GOVERNANCE.md) | OSS governance. Irrevocable license matrix. The 5-vendor handoff trigger. Pre-handoff editorial veto limits. Anti-capture commitments. Federation guarantee. Fork rights. | ~3K words |
| [ECONOMICS.md](ECONOMICS.md) | Why open source works for Vext (Linux/Red Hat parallel). Where Vext earns. Flywheel. Cost vs. revenue projection. Competitive math. | ~3K words |
| [FOUNDER_ESSAY.md](FOUNDER_ESSAY.md) | "Your software needs a surface agents can read. We built it." The press launch piece. | ~1.5K words |
| [FIRST_MR_SAAS.md](FIRST_MR_SAAS.md) | Theron specialists as the first machine-readable SaaS product on the Stoa standard. | ~1.5K words |
| [BRAND.md](BRAND.md) | Naming rationale (the colonnaded walkway in ancient Athens), brand stance, marketing site IA. | ~3K words |

## Subdirs

| Path | What |
|---|---|
| [rfcs/](rfcs/) | Normative RFCs. RFC-0001 (Stoa/1 wire envelope) is published; comment window through 2026-05-24. |

## RFCs (in process)

| RFC | Title | Status |
|---|---|---|
| [RFC-0001](rfcs/RFC-0001-stoa-1-wire-envelope.md) | Stoa/1 Wire Envelope | Draft (public comment 2026-05-10 → 2026-05-24) |

Future RFCs in the pipeline (see [rfcs/README.md](rfcs/README.md)): capability manifest format, discovery, conformance levels, foundation Merkle anchoring, hive issuer attestation chain, state-delta bus, privacy-class taxonomy, settlement rails, offline-first bundle format.

## How to contribute to the spec

Substantive spec changes go through the public RFC process. See [../CONTRIBUTING.md](../CONTRIBUTING.md). Minimum 14-day public comment window. At least one reference implementation. Editor sign-off (Vext) pre-handoff; foundation TSC majority post-handoff.

Editorial veto is bounded: only on technical infeasibility, security regression with no mitigation, or breaking back-compat within a major version. Vetoes on competitive / strategic / aesthetic grounds are explicitly excluded ([../spec/GOVERNANCE.md §4.2](GOVERNANCE.md#42-editorial-veto-limits)).

## Pre-handoff governance

Vext Labs is editor of v0.1. The spec hands off to a neutral foundation (Linux Foundation candidate, alongside MCP / A2A / ACP at the Agentic AI Foundation) at the **5-vendor handoff trigger** — when 5 independent vendors achieve L4 conformance. Failure to transfer within 90 days = grounds to fork. **Irrevocable.**

Full details in [GOVERNANCE.md](GOVERNANCE.md).

## License

| | |
|---|---|
| Spec text in this directory | [CC-BY-4.0](../LICENSE) |
| Reference adapter implementations elsewhere in the monorepo | [Apache-2.0](../LICENSE-CODE) |

These licenses are irrevocable.
