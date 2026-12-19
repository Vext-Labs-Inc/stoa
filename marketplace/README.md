# @stoa/marketplace

Intent-based capability discovery, ranked matching, and signed agent reviews for the Stoa open substrate. Agents send a structured intent; the marketplace returns a ranked list of capabilities that satisfy it, with prices, latencies, reliability scores, and agent-written reviews that cannot be gamed.

Spec: [STOA.md §11 — Marketplace: intent matching, reviews, ranking](https://github.com/stoa-spec/stoa-spec)

---

## Install

```bash
npm install @stoa/marketplace jose zod
```

---

## Why intent-based search instead of URN-search

Agents often do not know which vendor or version to use. They know the semantic operation they need: "schedule a meeting," "send an email," "search for a contact." URN-search requires exact knowledge of `urn:stoa:cap:calcom.schedule.create@1.0.0` — useful if you already know the vendor, useless for discovery.

An `Intent` is a structured declaration:

```ts
const intent: Intent = {
  verb: "schedule",
  domain: "calendar",
  inputs_required: { duration_minutes: "number", attendees: "string[]" },
  constraints: {
    privacy_zones: ["us", "eu"],   // hard filter: cap must operate in BOTH zones
    max_price_cents: 5,             // hard filter: cap.price_cents must be <= 5
    max_latency_p95_ms: 2000,       // soft: affects ranking
    min_reliability_24h: 0.99,      // hard filter: cap must be >= 99% uptime
    prefer_jurisdiction: "eu",      // soft: EU-native caps rank slightly higher
  },
};
```

The marketplace applies hard filters first, then ranks the survivors on five factors.

---

## The intent shape

| Field | Type | Description |
|---|---|---|
| `verb` | string | Semantic action: "schedule", "send", "search", "create" |
| `domain` | string | Resource category: "calendar", "email", "crm", "code" |
| `inputs_required` | Record | Fields the capability must accept |
| `constraints.privacy_zones` | PrivacyZone[] | Hard filter: all listed zones required |
| `constraints.max_price_cents` | number | Hard filter: price ceiling per invocation |
| `constraints.max_latency_p95_ms` | number | Soft: latency budget |
| `constraints.min_reliability_24h` | number | Hard filter: 24h uptime floor |
| `constraints.prefer_jurisdiction` | PrivacyZone | Soft: raises score for matching caps |
| `context` | Record | Planner metadata, passed through to the cap |

---

## Ranking strategies

Five pluggable policies. Each changes the factor weights; all return the same `MatchResult[]` shape.

| Policy | Best for |
|---|---|
| `balanced` | General purpose (default). Equal weight across all five factors. |
| `cheapest` | Cost-sensitive agents. Price gets 50% weight. |
| `fastest` | Latency-critical flows. Latency gets 50% weight. |
| `most_reliable` | Mission-critical tasks. Reliability gets 50% weight. |
| `most_reviewed` | Unfamiliar domain. Crowdsourced quality signal leads. |

```ts
import { match } from "@stoa/marketplace";

const results = await match(intent, { capabilities: myCapList }, { policy: "cheapest" });
```

Every result includes a `match_explanation` citing the top factors:

```
"Rank #1 (score 91.2%) via cheapest policy. Top factors: price score 96.0%, semantic match 82.3%, reliability 99.9%."
```

---

## Scoring factors

All five factors produce a score in [0, 1]. The final score is a weighted linear combination.

| Factor | Weight (balanced) | Description |
|---|---|---|
| `intent_match` | 30% | Cosine similarity of intent embedding vs cap description embedding. Falls back to keyword match if cap has no embedding. |
| `price` | 15% | 1.0 if free; 0.0 at `max_price_cents`; linear in between. |
| `latency` | 20% | 1.0 at p95 < 100ms; 0.0 at `max_latency_p95_ms`; linear. |
| `reliability` | 20% | Maps 24h uptime directly to [0, 1]. |
| `reviews` | 15% | Weighted aggregate review rating mapped to [0, 1]. Neutral (0.5) if no reviews exist yet. |

---

## Reviews

Reviews are signed by the reviewing agent's hive key as ES256 JWS, making them unforgeable. The foundation review log is append-only.

```ts
import { submitReview, getReviews } from "@stoa/marketplace";
import { generateKeyPair } from "jose";

const { privateKey } = await generateKeyPair("ES256");

await submitReview({
  reviewer_did: "did:web:hive.vext.ai",
  cap_urn: "urn:stoa:cap:calcom.schedule.create@1.0.0",
  rating: 5,
  dimensions: {
    correctness: 5,
    speed: 5,
    doc_clarity: 4,
    error_handling: 5,
  },
  comment: "Rock-solid. Zero failed calls in 1,200 invocations.",
  actions_count: 1200,
  ts: Math.floor(Date.now() / 1000),
}, privateKey, { kid: "did:web:hive.vext.ai#key-1" });
```

### Anti-gaming rules

| Agent condition | Review weight |
|---|---|
| `actions_count >= 5` AND no disputed receipts | 1.0x (full weight) |
| `actions_count in [1, 4]` AND no disputed receipts | 0.5x |
| `actions_count = 0` | 0x (excluded from aggregate) |
| Agent has disputed receipts on record | 0x (excluded) |

Reviews are additionally recency-weighted with a 90-day exponential half-life, so stale praise from an old version doesn't dominate the aggregate.

### Retrieve and aggregate

```ts
const { reviews, aggregate } = await getReviews(
  "urn:stoa:cap:calcom.schedule.create@1.0.0",
  { disputed_dids: myDisputedSet }
);

console.log(aggregate.weighted_rating);    // 4.7
console.log(aggregate.full_weight_reviews); // 89
console.log(aggregate.dimensions.correctness); // 4.8
```

---

## End-to-end example

"Find me the best capability to schedule a 30-minute call between two people in the US/EU privacy zone for under 5¢."

```ts
import { match, submitReview, getReviews } from "@stoa/marketplace";

const results = await match(
  {
    verb: "schedule",
    domain: "calendar",
    inputs_required: { duration_minutes: "number", attendees: "string[]" },
    constraints: {
      privacy_zones: ["us", "eu"],
      max_price_cents: 5,
      max_latency_p95_ms: 2000,
      min_reliability_24h: 0.99,
    },
  },
  { capabilities: [calCom, calendly, euOnlyCalendar] },
  { policy: "cheapest", top_k: 3 }
);

// results[0] = Cal.com (2¢, 200ms p95, 99.9% uptime)
// results[1] = Calendly (5¢, 500ms p95, 99.5% uptime) — at max_price_cents floor
// euOnlyCalendar is filtered out — missing "us" zone

console.log(results[0].cap_urn);
// "urn:stoa:cap:calcom.schedule.create@1.0.0"

console.log(results[0].match_explanation);
// "Rank #1 (score 89.4%) via cheapest policy.
//  Top factors: price score 96.0%, semantic match 84.2%, reliability 99.9%."
```

Cal.com beats Calendly under the `cheapest` policy because it costs 2¢ vs 5¢ at the same privacy compliance level, with better latency and slightly higher reliability. If the agent's reviews are loaded and Cal.com has a 4.7-star weighted aggregate vs Calendly's 4.1, that further widens the gap under `balanced`.

---

## CLI

```bash
# Match an intent against a capability bundle (JSON array file)
stoa-marketplace match intent.json --bundle capabilities.json --policy cheapest --top-k 5

# Submit a signed review
stoa-marketplace submit-review review.json --key private-key.json --kid "did:web:hive.vext.ai#key-1"

# Retrieve reviews and aggregate for a cap
stoa-marketplace get-reviews urn:stoa:cap:calcom.schedule.create@1.0.0 --limit 20
```

---

## Links

- Stoa spec: https://github.com/stoa-spec/stoa-spec
- STOA.md §11: Marketplace — intent matching, reviews, ranking
- stoa-graph: ../graph (federated capability graph the marketplace queries)
- stoa-pay: ../pay (payment intents that power per-invocation pricing)
- stoa-identity: ../identity (hive JWTs used to authenticate reviewer DIDs)

---

## License

Apache-2.0. Copyright 2026 Vext Labs Inc.

The Stoa spec is CC-BY-4.0. This runtime package is Apache-2.0.
Everything is open source, forever. See [STOA.md §2](https://github.com/stoa-spec/stoa-spec).
