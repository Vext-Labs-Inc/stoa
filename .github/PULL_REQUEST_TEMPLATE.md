<!-- Stoa monorepo PR template. -->

## What

<!-- One or two sentences: what does this change? -->

## Module

<!-- Which subdir does this touch? (spec / edge / graph / identity / bus / sdk / conformance / adapters / .github / cross-module) -->

## Why

<!-- The motivation. Link to the issue / discussion / RFC if applicable. -->

## Conformance impact

<!-- For spec or runtime changes: does this affect L0–L4 conformance? Which level? -->
- [ ] No conformance impact
- [ ] Affects L0 (discovery)
- [ ] Affects L1 (typed I/O)
- [ ] Affects L2 (idempotency + typed errors)
- [ ] Affects L3 (state envelope + live state)
- [ ] Affects L4 (signed receipts + compensation + privacy + identity)

## Tests

<!-- What did you add / change in tests? -->

## RFC requirement

<!-- Per CONTRIBUTING.md, substantive spec changes need an RFC. -->
- [ ] No RFC required (typo / clarification / non-normative)
- [ ] RFC: <link>
- [ ] RFC pending — opening this PR as the implementation reference

## Backward compatibility

- [ ] Backward-compatible within the current major version
- [ ] Breaking change (requires major version bump + 12-month deprecation window)

## License

By submitting this PR I agree the changes are licensed under the same license as the file(s) modified — CC-BY-4.0 for spec content, Apache-2.0 for code.
