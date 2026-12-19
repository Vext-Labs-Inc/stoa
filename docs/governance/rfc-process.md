# RFC Process

The Stoa spec evolves via Request for Comments (RFCs). Any community member can author an RFC. This page describes the governance rules. For the hands-on tutorial, see [tutorials/03-write-an-rfc.md](../tutorials/03-write-an-rfc.md).

---

## Principles

- **Any contributor can propose.** There is no editorial veto on who may author an RFC — only on whether the RFC is accepted.
- **Normative requirements must be testable.** If a proposed requirement cannot be expressed as a conformance test case, the RFC will be returned for revision.
- **Backwards compatibility is first-order.** Breaking changes to the Stoa/1 wire format require a major version bump and a two-year deprecation window.
- **Post-handoff, no single organization has veto power.** The TSC votes; a simple majority of quorum accepts an RFC.

---

## Roles

**Author**: Writes and champions the RFC. Responsible for incorporating review feedback.

**Reviewer**: Any community member. Reviews are public on the PR.

**Editor** (pre-handoff, Vext Labs): Has merge authority. Does not have unilateral veto — blocking an RFC that the community broadly supports requires a written rationale.

**Technical Steering Committee** (post-handoff): Votes to accept. Five voting members at handoff; grows to seven within one year.

---

## RFC states

| State | Description |
|---|---|
| `DRAFT` | PR open. Author is incorporating feedback. |
| `ACCEPTED` | Two or more independent implementations confirmed. No blocking objections. Editor/TSC has merged. |
| `FINAL` | Incorporated into a numbered Stoa spec release. |
| `WITHDRAWN` | Author withdrew the RFC. PR closed by author. |
| `REJECTED` | Editor/TSC closed with a written rationale. Author may revise and reopen. |

---

## Acceptance criteria

An RFC moves from DRAFT to ACCEPTED when all of the following are true:

1. At least **two independent implementations** in different codebases have confirmed the RFC is implementable (comment on the PR with implementation link).
2. **Security considerations** section is complete (reviewed by at least one contributor with a security background).
3. **Privacy considerations** section is complete.
4. **No unresolved blocking objections** remain open in the PR thread (all objections have either been addressed or marked `[RESOLVED: not a blocker]` with agreement).
5. The RFC has been open for at least **14 calendar days** (allows community review time).
6. The editor (or TSC post-handoff) has reviewed and indicated acceptance.

---

## Versioning

RFC acceptance targets a specific Stoa spec version (e.g., `Target version: Stoa/1.1`). Minor changes (new optional fields, clarifications) target minor versions. Breaking changes target major versions.

The current spec version is **Stoa/1** (covering Stoa/1.0 through 1.x). A breaking change proposal would target **Stoa/2** and must include a migration guide.

---

## The fast path: editorial clarifications

For non-normative changes (typos, example corrections, clarifications that do not change behavior), the editor can merge directly without the full RFC process. These changes are marked `editorial` in the PR.

---

## See also

- [tutorials/03-write-an-rfc.md](../tutorials/03-write-an-rfc.md) — hands-on tutorial
- [CONTRIBUTING.md](../../CONTRIBUTING.md) — general contribution guide
- [spec/rfcs/](../../spec/rfcs/) — existing RFCs
- [governance/foundation-handoff.md](foundation-handoff.md) — post-handoff TSC governance
