# @stoa/knowledge

Declarative capability knowledge for agent reasoning. Every Stoa-conformant capability declares a knowledge artifact — a structured document containing a decision tree, concrete examples, error recovery hints, cost signals, and anti-patterns. Agents fetch these artifacts before calling a capability so they reason about the decision rather than guessing from English summaries.

---

## Why prose descriptions break agent reasoning

Most agent frameworks today describe capabilities with strings like:

> "Creates a calendar event."

An agent reading this has no structured way to answer:

- Should I use `cal.events.create` or `cal.events.update`?
- Do I need to call `cal.auth.connect` first?
- What happens if the slot is occupied?
- Is this a $0 call or a $5 call?
- What does a typical 30-minute-call request look like?

When agents get this wrong — calling create instead of update, skipping auth, ignoring slot conflicts — they fail silently or produce hard-to-debug errors. The root cause is that prose descriptions are unstructured: agents cannot traverse them algorithmically.

`@stoa/knowledge` replaces prose with a typed artifact that a decision engine can walk.

---

## The artifact shape

A `KnowledgeArtifact` carries everything needed for pre-call reasoning:

| Field | Purpose |
|-------|---------|
| `summary` | 1–3 sentence disambiguation. Used for fast cap selection. |
| `when_not_to_use` | Explicit anti-patterns. Surfaced as warnings before the call. |
| `prerequisite_caps` | Caps that must run first (e.g. auth). |
| `successor_caps` | Caps that typically run after (e.g. notify). |
| `error_recovery` | Per-error-code recovery steps + fallback caps. |
| `cost_signals` | Typical $ ranges by use case. |
| `safety_class` | `low` / `medium` / `high` / `irreversible` — governs user confirmation. |
| `examples` | Concrete input/output pairs for pattern-matching. |
| `decision_tree` | Structured tree the agent walks to decide "use / skip / ask_user". |

---

## The decision tree pattern

Instead of asking an LLM "should I call this capability?", the agent walks a typed decision tree:

```
root
 ├── event_exists? → check_update_intent
 └── otherwise    → check_auth

check_auth
 ├── auth_connected?        → check_slot
 ├── auth_refresh_possible? → use:cal.auth.refresh
 └── otherwise              → use:cal.auth.connect

check_slot
 ├── slot_confirmed?           → use  (call the cap)
 ├── user_explicitly_chose?    → use
 └── otherwise                 → use:cal.events.find_slot
```

Each node has a natural-language `question` and ordered `branches`. The agent evaluates conditions against its working context. Branches can be terminal (`use`, `skip`, `ask_user`) or redirect to another cap (`use:<cap_urn>`).

This beats prose reasoning because:

1. **Deterministic** — the same context always produces the same decision.
2. **Auditable** — agents can explain which branch they followed.
3. **Composable** — decision trees reference each other via cap URNs.
4. **LLM-evaluable** — conditions are natural language, so an LLM can evaluate them against rich context.

---

## How this composes with `graph/`

The cap manifest in `@stoa/graph` declares `knowledge_url` pointing to a `KnowledgeArtifact`. Agents fetch the graph bundle, enumerate candidate caps by embedding similarity, then fetch each candidate's knowledge artifact before making the final selection.

```
graph bundle
  └── cap: urn:stoa:cap:cal.events.create@1.5.2
       ├── summary: "Creates a calendar event"       ← text embedding for search
       ├── knowledge_url: https://...                 ← link to artifact
       └── schema: { input_ref, output_ref }

agent reasoning:
  1. embed("schedule a 30-min demo for next Tuesday")
  2. cosine-search graph bundle → [cal.events.create, cal.events.update, calendly.events.create]
  3. fetchArtifact(cap_urn) for each candidate
  4. decide(artifact.decision_tree, context) → "use" or "skip" or redirect
  5. call the selected cap
```

Without knowledge artifacts, step 4 is a coin toss based on English summaries. With them, it is a structured traversal.

---

## Agent example: Cal.com vs Calendly

An agent needs to book a demo call. Two candidate caps:

- `urn:stoa:cap:cal.events.create@1.5.2` — Cal.com
- `urn:stoa:cap:calendly.events.create@2.1.0` — Calendly

Both have similar summaries. Without knowledge artifacts, the agent guesses. With them:

```ts
import { fetchArtifact, decide } from "@stoa/knowledge";

const calArtifact = await fetchArtifact("urn:stoa:cap:cal.events.create@1.5.2");
const calendlyArtifact = await fetchArtifact("urn:stoa:cap:calendly.events.create@2.1.0");

const context = {
  auth_connected: true,      // user has Cal.com connected
  slot_confirmed: true,      // user picked a time
  conferencing_requested: true,
};

const calDecision = decide(calArtifact!.decision_tree!, context);
// => "use" — slot confirmed, auth connected, proceed

const calendlyDecision = decide(calendlyArtifact!.decision_tree!, context);
// => "skip" — Calendly not authenticated for this user

// Agent picks Cal.com based on structured reasoning, not English similarity.
```

---

## Install

```bash
npm install @stoa/knowledge zod
```

---

## Usage

### Register an artifact (offline / test)

```ts
import { registerArtifact } from "@stoa/knowledge";
import artifact from "./examples/cal-events-create.knowledge.json" assert { type: "json" };

registerArtifact(artifact);
```

### Fetch in production (HTTP)

```ts
import { fetchArtifact } from "@stoa/knowledge";

const artifact = await fetchArtifact("urn:stoa:cap:cal.events.create@1.5.2");
```

### Walk a decision tree

```ts
import { decide, isUnresolved, extractAltCap } from "@stoa/knowledge";

const result = decide(artifact.decision_tree, {
  auth_connected: true,
  slot_confirmed: true,
  event_exists: false,
});

if (result === "use") {
  // call the capability
} else if (result === "skip") {
  // try another cap
} else if (result === "ask_user") {
  // prompt the user before proceeding
} else if (typeof result === "string" && result.startsWith("use:")) {
  const altCap = extractAltCap(result);
  // redirect to altCap
} else if (isUnresolved(result)) {
  // no branch matched — safe fallback: ask the user
  console.warn("unresolved at", result.node_id, result.question);
}
```

### Fetch examples

```ts
import { getExamples } from "@stoa/knowledge";

const examples = await getExamples("urn:stoa:cap:cal.events.create@1.5.2", {
  tags: ["common"],
  limit: 3,
});
// Use examples to pattern-match on the user's request before constructing input.
```

### Validate an artifact

```ts
import { validateArtifact } from "@stoa/knowledge";

const result = validateArtifact(artifact);
// { valid: true, errors: [], warnings: ["No cost_signals.", ...] }
```

---

## CLI

```bash
# Fetch an artifact (register a local file first)
stoa-knowledge fetch urn:stoa:cap:cal.events.create@1.5.2 \
  --artifact examples/cal-events-create.knowledge.json

# Walk a decision tree
stoa-knowledge decide tree.json --context context.json

# List examples
stoa-knowledge examples urn:stoa:cap:cal.events.create@1.5.2 \
  --artifact examples/cal-events-create.knowledge.json \
  --tag common

# Validate an artifact
stoa-knowledge validate artifact.json
stoa-knowledge validate artifact.json --strict  # exit 1 on warnings too

# Validate a decision tree structure
stoa-knowledge validate-tree tree.json
```

---

## Reference artifact

`examples/cal-events-create.knowledge.json` is a complete, reference-quality knowledge artifact for `urn:stoa:cap:cal.events.create@1.5.2`. It includes:

- 3 examples (common call, all-day event blocker, slot-conflict error)
- 5 error recovery entries (SLOT_CONFLICT, AUTH_EXPIRED, ATTENDEE_NOT_FOUND, QUOTA_EXCEEDED, DURATION_TOO_SHORT)
- 3 cost signals (free tier, with-conferencing, batch)
- 4 when_not_to_use entries
- A 5-node decision tree covering auth, slot, update vs create, and conferencing

Use this as a template when writing knowledge artifacts for new capabilities.

---

## Spec

[STOA.md §11 — Knowledge artifacts](https://github.com/stoa-spec/stoa-spec)

---

## License

Apache-2.0
