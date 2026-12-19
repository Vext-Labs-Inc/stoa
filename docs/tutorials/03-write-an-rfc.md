# Tutorial: Write an RFC

RFCs are how the Stoa spec evolves. Any community member can author an RFC. This tutorial walks you through the process from idea to merged RFC.

---

## When to write an RFC vs. an issue

**Write an RFC when:**
- You want to add a new field to the Stoa/1 envelope.
- You want to define a new conformance level (L5 or modifying L0–L4).
- You want to change how receipts, sagas, privacy classes, or identity work.
- You want to add a new error code to the closed error enum.
- Any change that requires two or more implementations to update.

**Open an issue when:**
- You found a bug in the spec text (incorrect description, broken example).
- You want to discuss an idea before writing an RFC.
- You want to request a new feature without yet designing it.

---

## RFC lifecycle

```
IDEA (Discussion) → DRAFT (PR) → ACCEPTED → FINAL
                                          ↓
                               WITHDRAWN / REJECTED
```

- **DRAFT**: PR opened with `rfcs/RFC-XXXX-<slug>.md`. Status: `DRAFT`.
- **ACCEPTED**: Two or more independent implementations confirm the RFC is implementable and desirable. Status changes to `ACCEPTED`. The spec editor (currently Vext Labs) merges.
- **FINAL**: Incorporated into a numbered Stoa spec version. Status: `FINAL`.
- **WITHDRAWN**: Author withdraws before acceptance.
- **REJECTED**: The editor closes the PR with reasons. The author may address concerns and reopen.

---

## RFC template

Create `spec/rfcs/RFC-XXXX-your-slug.md`:

```markdown
# RFC-XXXX: Title

**Status:** DRAFT
**Author:** Your Name <you@example.com>
**Created:** YYYY-MM-DD
**Target version:** Stoa/1.x

## Abstract

One paragraph. What is this RFC proposing and why?

## Motivation

What problem exists today? What use cases does this RFC enable?
Be specific. Include examples of what is broken or impossible without this RFC.

## Design

The full technical design. This section is normative — language like MUST, SHOULD, MAY.

### New fields / behavior

Describe every addition to the wire envelope, cap manifest, receipt, or conformance test suite.

### Backwards compatibility

Is this backwards-compatible? If not, what is the migration path?

### Security considerations

Does this RFC introduce any new attack surface? Does it change trust assumptions?

### Privacy considerations

Does this RFC affect how PII/PHI is handled?

## Examples

Working code examples. Not pseudo-code — real TypeScript or Python that a reader can run.

## Alternatives considered

What other designs were considered and why were they rejected?

## Open questions

List unresolved issues. Mark them [RESOLVED] as discussion progresses.

## Acknowledgments

Credit collaborators and prior art.
```

---

## Step-by-step: from idea to merged RFC

### 1. Open a Discussion first

Before writing an RFC, open a GitHub Discussion in the "RFC Ideas" category. Describe the problem in two paragraphs. Get a feel for whether the community thinks it's worth pursuing. This saves writing a full RFC that gets immediately rejected.

### 2. Fork and create the RFC file

```bash
git clone https://github.com/Vext-Labs-Inc/stoa.git
cd stoa
git checkout -b rfc-your-slug
```

Find the next RFC number by checking `spec/rfcs/`:

```bash
ls spec/rfcs/ | sort | tail -1
# RFC-0004-live-state-bus.md → next is RFC-0005
```

Create `spec/rfcs/RFC-0005-your-slug.md` using the template above.

### 3. Open the PR

```bash
git add spec/rfcs/RFC-0005-your-slug.md
git commit -m "RFC-0005: Your title"
git push origin rfc-your-slug
```

Open a PR against `main`. Title: `RFC-0005: Your title`. Add label `rfc`. Link to the Discussion.

The spec editor will assign a reviewer within 7 days.

### 4. Collect implementation feedback

An RFC moves from DRAFT to ACCEPTED when:
- At least two independent implementations (in different codebases) confirm the RFC is implementable.
- No blocking objections remain from the community.
- The security and privacy considerations sections are complete.

You are responsible for seeking implementation feedback. Post in the PR thread tagging relevant adapter maintainers.

### 5. Incorporate review feedback

Update the RFC in place (do not create a new file). Keep the change history in the PR diff — the RFC's evolution is preserved in git history.

When you believe the RFC is ready for acceptance, comment `@stoa/editors: ready for acceptance vote`.

### 6. Acceptance

The spec editor (currently Vext Labs) votes. Post-foundation-handoff, the Technical Steering Committee votes. One LGTM from a core editor + no blocking objections = accepted.

Change `**Status:** DRAFT` to `**Status:** ACCEPTED` and merge.

### 7. Integration into the spec

The editor incorporates the accepted RFC into `spec/SPEC.md` in the next spec release. The RFC status changes to `FINAL`.

---

## Style guide for RFCs

- Write in plain English. No jargon that isn't defined in the RFC or in the existing spec.
- Use normative language correctly: MUST (absolute requirement), SHOULD (recommended), MAY (optional). Avoid "should" (lowercase) — it is ambiguous.
- Every normative statement must be testable. If you cannot write a conformance test for it, it is not a good normative statement.
- Prefer tables for structured comparisons, not prose lists.
- Include error codes for every new failure case.
- Code examples must be complete and runnable — no `// ...` elisions in critical sections.

---

## See also

- [governance/rfc-process.md](../governance/rfc-process.md) — governance rules
- [CONTRIBUTING.md](../../CONTRIBUTING.md) — general contribution guide
- [spec/rfcs/RFC-0001](../../spec/rfcs/RFC-0001-stoa-1-wire-envelope.md) — the reference RFC
