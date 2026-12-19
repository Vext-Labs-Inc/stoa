# @stoa/id-graph

Portable agent identity and cross-hive reputation for the Stoa open substrate.

Spec: [STOA.md §8 — Identity, DIDs, hives, reputation](https://github.com/stoa-spec/stoa-spec)

---

## The problem: your agent's identity is rented

Today, if `agent:cyber-7` lives on Vext Hive, Vext Hive owns that identity. If Vext shuts down, changes terms, or the agent operator wants to move, the identity — and every piece of reputation attached to it — is gone.

Vendors have no way to verify reputation claims from a brand-new hive. A hive could spin up overnight, grant itself tier-3 reputation, and claim 10,000 successful prior actions. Without cross-hive attestation, vendors are flying blind.

This creates a structural problem: agent operators are trapped on their originating hive, because reputation portability doesn't exist.

---

## The model: reputation belongs to the agent, not the hive

`@stoa/id-graph` implements portable agent identity with three primitives:

1. **AgentIdentity** — the canonical DID record anchored at the foundation registry. Tracks the current hive and full migration history.
2. **ReputationRecord** — per-hive, per-capability-class reputation snapshots. Signed by the issuing hive and published to the foundation registry.
3. **MigrationAttestation** — a co-signed record of a hive transfer. Both the departing hive and the receiving hive sign the attestation. The receiving hive credits prior reputation at a discount (anti-laundering).

---

## How portable identity works

```ts
import { read, aggregateReputation } from "@stoa/id-graph";

// Read the agent's current identity from the foundation registry
const identity = await read("did:stoa:agent:cyber-7");

console.log(identity.current_hive);       // did:web:apps.openai.com
console.log(identity.previous_hives[0]);  // { hive_did: "did:web:hive.vext.ai", left_at: "2026-05-10..." }
console.log(identity.version);            // 2 (incremented on each migration)
```

```ts
// Aggregate reputation across all hives — current and prior
const rep = await aggregateReputation("did:stoa:agent:cyber-7");

console.log(rep.weighted_scores["cyber.*"]);  // 0.994
console.log(rep.weighted_scores["*"]);        // 0.992 (global)
console.log(rep.effective_action_count);      // 16200 (18K * 0.9 discount)
console.log(rep.overall_tier);               // "tier-3"
```

---

## Migration flow

When `cyber-7` moves from Vext Hive to OpenAI Apps:

```ts
import { attestMigration } from "@stoa/id-graph";

// Step 1: from_hive signs the prior reputation snapshot
// (this happens at Vext Hive's side — they provide the signed record)
const vextRecord = await fetchSignedReputationRecord("did:stoa:agent:cyber-7");

// Step 2: both hives co-sign the attestation
const attestation = await attestMigration({
  agent_did: "did:stoa:agent:cyber-7",
  from_hive: "did:web:hive.vext.ai",
  to_hive: "did:web:apps.openai.com",
  effective_at: new Date().toISOString(),
  prior_reputation_snapshot: vextRecord,
  prior_actions_inherited: true,
  to_hive_signing_key: openAiHiveKey,
});

// attestation.discount_factor = 0.9 (co-signed)
// attestation.accepted_by_to_hive = JWS signature from OpenAI Apps

// Step 3: submit to the foundation registry
await migrate("did:stoa:agent:cyber-7", { attestation });
```

After migration:

```ts
const rep = await aggregateReputation("did:stoa:agent:cyber-7");
// Prior 18,000 actions from Vext Hive are credited at 90%
// = 16,200 effective actions at OpenAI Apps from day one
// Success rate: 0.994 (unmodified — the rate is not discounted, only the weight)
```

---

## Anti-laundering: the discount schedule

The discount factor controls how much weight a new hive gives to prior reputation:

| Migration type | Discount | Requirement |
|---|---|---|
| No co-signature | 0.5 | from_hive signed only |
| Co-signed | 0.9 | Both hives signed |
| Foundation-reviewed | 1.0 | Co-signed + foundation audit |

```ts
import { computeDiscount } from "@stoa/id-graph";

const { factor, reason } = computeDiscount({
  has_from_hive_sig: true,
  has_to_hive_sig: true,
  foundation_reviewed: false,
});
// factor = 0.9
// reason = "Co-signed by both from_hive and to_hive. Prior reputation at 90%."
```

A hive that co-signs a migration attestation is staking their own reputation that the prior record is legitimate. Lying incurs reputation consequences for the co-signing hive, not just the agent.

---

## Time decay

Reputation records older than 90 days decay at 0.95x per 90-day period unless the issuing hive reaffirms them:

```ts
import { applyTimeDecay } from "@stoa/id-graph";

const decayed = applyTimeDecay(
  0.994,                    // original score
  "2025-10-01T00:00:00Z",  // record date (221 days ago at time of writing)
  "2026-05-10T00:00:00Z"   // reference timestamp
);
// 2 complete 90-day periods: 0.994 * 0.95 * 0.95 ≈ 0.897
```

Active agents whose hive reaffirms their reputation records daily are unaffected. Dormant reputation from years-old records cannot be imported at full weight.

---

## Verifying attestations

```ts
import { verifyMigration } from "@stoa/id-graph";

const result = await verifyMigration(attestation);

if (!result.valid) {
  console.error("Invalid migration attestation:", result.errors);
  // e.g. "from_hive signature invalid"
  //      "to_hive has not co-signed (pending migration)"
}

console.log(result.discount_factor); // 0.9
```

---

## The cyber-7 example

`agent:cyber-7` starts at Vext Hive on 2025-01-01.

Over 16 months, it accrues:
- 18,000 capability actions
- 42 disputed, 3 refunded
- 99.4% lifetime success rate across `cyber.*`, `web.*`, `recon.*`
- Tier-3 status (top tier for autonomous agents)

On 2026-05-10, the operator decides to migrate `cyber-7` to OpenAI Apps.

1. Vext Hive signs the final reputation snapshot.
2. OpenAI Apps reviews the snapshot and co-signs the attestation.
3. The attestation is submitted to the foundation registry.
4. `cyber-7` is now at OpenAI Apps with:
   - `effective_action_count = 16,200` (18,000 × 0.9 discount)
   - `weighted_scores["cyber.*"] = 0.997`
   - `overall_tier = "tier-3"`

The reputation continues to grow at OpenAI Apps. Every new action accrues at `discount_factor = 1.0` (current hive). Within weeks, the discount no longer matters — the agent has rebuilt its effective count from scratch.

Reputation is the agent's, not the hive's.

---

## CLI

```bash
# Read identity
stoa-id-graph read did:stoa:agent:cyber-7

# Register a new agent
stoa-id-graph register identity.json

# Migrate to a new hive (requires pre-signed attestation JSON)
stoa-id-graph migrate did:stoa:agent:cyber-7 \
  --attestation cyber-7-vext-to-openai.migration.json

# Aggregate reputation across all hives
stoa-id-graph aggregate did:stoa:agent:cyber-7

# Verify a migration attestation
stoa-id-graph verify cyber-7-vext-to-openai.migration.json
```

---

## DID format

| Entity | DID pattern | Example |
|---|---|---|
| Agent | `did:stoa:agent:<name>` | `did:stoa:agent:cyber-7` |
| Hive | `did:web:<host>` | `did:web:hive.vext.ai` |
| Foundation | `did:web:registry.stoa.foundation` | — |

---

## Install

```bash
npm install @stoa/id-graph zod jose commander
```

---

## License

Apache-2.0
