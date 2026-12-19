# Foundation Handoff

**Reference:** [spec/GOVERNANCE.md](../../spec/GOVERNANCE.md) · [spec/SPEC.md §11](../../spec/SPEC.md#11-versioning--foundation-handoff)

Vext Labs is the editor of Stoa v0.1. The spec hands off to a neutral foundation at the five-vendor trigger. This page explains the trigger, the handoff process, and the timeline.

---

## The commitment

> *Vext Labs commits to transfer editorial authority, trademark, repository ownership, and conformance certification to a neutral foundation when five independent vendors achieve L4 conformance. Failure to initiate transfer within 90 days of the trigger firing is grounds for any party to fork the spec under existing licenses; Vext explicitly waives any objection to such forks.*

This commitment is in [SPEC.md §11](../../spec/SPEC.md#11-versioning--foundation-handoff). It is irrevocable.

---

## The five-vendor trigger

The trigger fires when five organizations, each independent of Vext Labs and of each other, have:

1. Published a signed L4 conformance attestation in `conformance/attested/`.
2. Had the attestation verified (JWS signature validates against their DID document).
3. Had their endpoint re-verified by the repository's CI (live endpoint passes the L4 suite).

"Independent" means: not a subsidiary of Vext Labs, not co-owned, not an affiliate. Two vendors from the same parent company count as one. The foundation's Technical Steering Committee adjudicates disputes about independence.

Track the current count at [conformance/attested/README.md](../../conformance/attested/).

---

## What transfers

| Asset | Current holder | Post-handoff holder |
|---|---|---|
| `stoa-spec/stoa` GitHub repository | Vext Labs | Foundation |
| `stoa` NPM organization | Vext Labs | Foundation |
| `@stoa/*` NPM packages | Vext Labs | Foundation |
| Stoa trademark ("Stoa" wordmark + colonnade glyph) | Vext Labs | Foundation |
| `stoa.dev` domain | Vext Labs | Foundation |
| Conformance certification authority | Vext Labs | Foundation TSC |
| Editorial authority over spec versions | Vext Labs | Foundation TSC |

The foundation does **not** get:
- Vext Labs' commercial products (Theron, AE OS, Hive Pro).
- The `tryvext.com` domain or any Vext Labs infrastructure.
- Rights over the Apache-2.0 code or CC-BY-4.0 spec text (those are already irrevocably public).

---

## The foundation candidate

Vext Labs has identified the Linux Foundation (specifically the LF AI & Data umbrella, alongside the Agentic AI Foundation) as the candidate host. The Agentic AI Foundation already hosts MCP, A2A, and ACP — Stoa joining the same umbrella is the logical choice for ecosystem consistency.

Alternative candidates: IETF (slower, but maximum credibility), Apache Software Foundation (strong IP policy), OpenSSF.

The final choice is made by the Technical Steering Committee (see below) with input from the five founding vendors.

---

## Technical Steering Committee

At handoff, a Technical Steering Committee (TSC) is established. Initial composition:

- One representative from each of the five triggering L4 vendors.
- One representative from Vext Labs (non-voting, advisory, for one year).
- One representative appointed by the host foundation.

Subsequent TSC members are elected by existing TSC members per the foundation's standard governance rules.

The TSC controls:
- Spec versioning (major and minor releases).
- RFC acceptance.
- Conformance certification.
- Budget for the foundation's Stoa program.

---

## Timeline after trigger fires

| Day | Action |
|---|---|
| 0 | Trigger fires (five independent L4 attestations in registry) |
| 1 | Vext Labs publicly acknowledges trigger; announces 90-day clock |
| 30 | Foundation host selected and announced |
| 60 | TSC initial composition agreed; IP transfer paperwork initiated |
| 90 | Repository, domain, trademark, NPM org transferred to foundation |
| 90+ | Vext Labs has no further editorial control |

If Vext Labs fails to initiate transfer by day 90, any party may fork under the existing licenses (CC-BY-4.0 / Apache-2.0). Vext explicitly waives any legal objection to such forks in [SPEC.md §11](../../spec/SPEC.md#11-versioning--foundation-handoff).

---

## Why this structure is right

The foundation handoff is not a concession — it is the strategy. The spec is only worth something if vendors trust it will remain stable and neutral. No vendor will build on a standard that one company can revoke. The handoff makes Stoa's long-term stability credible.

Vext's value is Theron (the model fleet) and AE OS (the OS surface) — both of which earn revenue regardless of who controls the spec. Making the spec genuinely public removes every incentive for competitors to fork it.

For the full economics rationale, see [spec/ECONOMICS.md](../../spec/ECONOMICS.md).

---

## See also

- [spec/GOVERNANCE.md](../../spec/GOVERNANCE.md) — full governance document
- [governance/rfc-process.md](rfc-process.md) — RFC process
- [conformance/self-attestation.md](../conformance/self-attestation.md) — how to contribute to the five-vendor trigger
