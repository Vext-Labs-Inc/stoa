# @stoa/shield

Programmatic safety policies for Stoa capability calls. Compliance teams write policies in YAML; agents auto-conform at runtime. Every evaluation result is signed by the runtime and stored as an immutable audit receipt.

## Why MCP has no policy layer

The Model Context Protocol exposes tools and resources to agents, but it has no answer to the question: *who decides what an agent is allowed to do, and how is that decision audited?* Policies live in prompt text, if they exist at all. There is no structured evaluation, no signed result, no audit trail. When a financial agent charges a customer's card without authorization, there is no receipt proving the agent violated a policy — only logs, if someone thought to write them.

Shield is the missing layer.

## How policies compose with the runtime

A Stoa policy is a YAML document with three sections:

- **deny** — rules that block or gate a capability invocation.
- **allow** — explicit permissions, optionally rate-limited.
- **require** — pre-conditions (TEE attestation, 2FA) that must be satisfied before a capability executes.

The runtime evaluates every capability invocation through the active policy before dispatching it to the vendor. The evaluation result (`EvaluationResult`) is signed by the runtime's key — this means the result is independently verifiable, even after the policy document changes. If an agent attempts to charge $5,000 without authorization, the rejected attempt is stored with the policy rule that fired, the runtime signature, and a timestamp — a fully auditable record.

## YAML format

```yaml
policy: corporate-default
version: 1.0.0
description: Default policy for all agents.

deny:
  - cap_pattern: "urn:stoa:cap:*.payments.charge@*"
    where: "budget.amount_cents > 100000"
    require: human_confirmation
    description: "Prevent agents from charging more than $1,000 without approval."

  - cap_pattern: "urn:stoa:cap:*.*.delete@*"
    where: "side_effect_class CONTAINS \"external\""
    require: 2_hour_cooling_off_period

allow:
  - cap_pattern: "urn:stoa:cap:vext.code.review@*"
    rate: "100/hour"

require:
  - cap_pattern: "urn:stoa:cap:*.financial.*@*"
    model_attestation_class: TEE_rooted
```

### Cap pattern syntax

Cap patterns are URN globs. A `*` matches any single segment (no dots, no `@`):

| Pattern | Matches |
|---------|---------|
| `urn:stoa:cap:*.payments.charge@*` | Any vendor's `payments.charge` cap at any version |
| `urn:stoa:cap:vext.code.*@*` | Any action under `vext.code` |
| `urn:stoa:cap:*.*.delete@*` | Any vendor's delete cap |
| `urn:stoa:cap:stripe.payments.charge@1.0.0` | Exact match only |

### Expression language (`where:`)

The `where:` field is a typed expression over the `EvaluationContext`. It supports:

| Syntax | Example |
|--------|---------|
| Numeric comparison | `budget.amount_cents > 100000` |
| Equality | `privacy.zone == "us-hipaa"` |
| Inequality | `privacy.zone != "eu-gdpr"` |
| String ops | `side_effect_class CONTAINS "external"` |
| String prefix | `cap_urn STARTS_WITH "urn:stoa:cap:stripe"` |
| Boolean AND | `budget.amount_cents > 1000 AND privacy.record_count > 10` |
| Boolean OR | `privacy.zone == "eu" OR privacy.zone == "uk"` |
| NOT | `NOT privacy.zone == "us-hipaa"` |
| Nested parens | `(a > 1) AND (b CONTAINS "x")` |

Properties are dot-path accessors into the `EvaluationContext` (e.g. `budget.amount_cents`, `agent.model_attestation_class`, `privacy.record_count`).

### Rate limits

Rate limit strings use the format `<count>/<window>` where window is `minute`, `hour`, or `day`:

```yaml
allow:
  - cap_pattern: "urn:stoa:cap:vext.code.review@*"
    rate: "100/hour"
```

Implemented as a token-bucket per `(cap_pattern, agent_did)`. Swap to Redis/Durable Objects for multi-instance deployments.

### Required actions

| Value | Meaning |
|-------|---------|
| `human_confirmation` | A human must approve in real time before the cap executes |
| `2fa` | Agent must present a fresh 2FA token |
| `2_hour_cooling_off_period` | Must wait 2 hours since last same-class action |
| `cooling_off:PT4H` | ISO-8601 duration cooling-off period |

### Model attestation classes

| Class | Rank | Meaning |
|-------|------|---------|
| `TEE_rooted` | 4 | Verifiable TEE attestation (Phala, Marlin, AWS Nitro) |
| `hardware_signed` | 3 | Hardware-signed, not full TEE |
| `self_attested` | 2 | Agent signs its own claim |
| `none` | 1 | No attestation |

Require rules use `>=` rank comparison — `TEE_rooted` satisfies `hardware_signed` requirements.

## The audit trail

Every `EvaluationResult` includes:

```ts
{
  decision: "require_confirmation",
  triggered_rules: [{ cap_pattern: "urn:stoa:cap:*.payments.charge@*", ... }],
  explanation: "Capability requires human confirmation (rule fired: budget.amount_cents > 100000).",
  signed_by_runtime: "did:web:runtime.stoa.ai",
  evaluated_at: "2026-05-10T14:32:01.000Z",
  cap_urn: "urn:stoa:cap:stripe.payments.charge@1.0.0",
  policy_id: "corporate-default"
}
```

The runtime signs this result so it cannot be repudiated later. Store it alongside the capability receipt in the Stoa receipt log.

## Example: blocked payment

A corporate finance team writes this policy rule:

```yaml
deny:
  - cap_pattern: "urn:stoa:cap:*.payments.charge@*"
    where: "budget.amount_cents > 100000"
    require: human_confirmation
```

An autonomous agent attempts to charge a vendor $1,200. The evaluator fires:

```
decision: require_confirmation
explanation: Capability 'urn:stoa:cap:stripe.payments.charge@1.0.0' requires human
  confirmation (rule: '*.payments.charge@*' where 'budget.amount_cents > 100000'
  evaluated to true).
```

The agent's attempt is rejected. The receipt of the rejection — including the rule that fired, the exact amount, and the runtime signature — is stored permanently. The compliance team can query all rejected payment attempts by policy rule, agent DID, or time range. The $1,200 charge never happens; the audit trail proves it was caught.

## API

```ts
import { parsePolicy, evaluate, RateLimiter, matchUrnPattern } from "@stoa/shield";

// Parse
const { policy, warnings } = parsePolicy(yamlString);

// Evaluate
const result = evaluate(policy, {
  cap_urn: "urn:stoa:cap:stripe.payments.charge@1.0.0",
  agent: { did: "did:web:hive.vext.ai", model_attestation_class: "self_attested" },
  budget: { amount_cents: 250000 },
  side_effect_class: "external",
});

// result.decision: "require_confirmation"
// result.explanation: "..."
// result.signed_by_runtime: "did:web:runtime.stoa.ai"

// URN matching
matchUrnPattern("urn:stoa:cap:*.payments.charge@*", "urn:stoa:cap:stripe.payments.charge@1.0.0");
// => true

// Rate limiter (custom instance)
const limiter = new RateLimiter();
limiter.check({ cap_pattern: "...", agent_did: "did:web:...", rate: "100/hour" });
```

## CLI

```bash
# Evaluate a context against a policy
stoa-shield evaluate corporate-default.policy.yaml --context context.json

# Parse and validate only
stoa-shield parse healthcare.policy.yaml

# Lint for unreachable rules and conflicts
stoa-shield lint corporate-default.policy.yaml
```

The `evaluate` command exits with code 0 on `allow`, code 1 on any other decision. Pipe into CI to enforce policies in automated workflows.

## Installation

```bash
npm install @stoa/shield
```

## License

Apache-2.0
