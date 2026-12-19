# @stoa/sandbox

Replayable vendor API snapshots for agent workflow testing. Zero real side effects.

Spec: [STOA.md — Sandbox & Replay](https://github.com/stoa-spec/stoa-spec)

---

## The problem

Testing agent workflows against real APIs is the number-one friction in agent development today.

The issues compound fast:

- **Side effects fire.** A 30-step "book a demo" plan creates real calendar events, sends real emails, charges real payment methods. Even with test accounts, the state bleeds.
- **Flakiness.** Vendor staging is slow, rate-limited, and occasionally down. Your CI is only as reliable as a third-party sandbox you don't control.
- **Non-determinism.** A slot that was available this morning is gone by afternoon. Snapshot your test cases or your assertions drift.
- **Cost.** 30-step plans × 50 CI runs × 5 engineers = thousands of API calls per day before you ship anything.

The current workaround — mock at the HTTP layer in every test — works for single-service unit tests but breaks down for multi-step agentic plans that compose capabilities from 5+ vendors in sequence. You end up maintaining a handwritten mock library per vendor that inevitably drifts from reality.

---

## The model: vendors publish daily snapshots

Every Stoa-conformant vendor runs a recorder against their staging environment once per day and publishes the result:

```
https://sandbox.cal.com/2026-05-10/full.tar.zst
```

The archive is a signed `Snapshot` — a bundle of `Recording` objects, one per capability call. Each recording captures:

- The canonical SHA-256 hash of the call inputs (the lookup key)
- The full output the vendor returned on the recording date
- Side effects that *would* fire in production (declared but suppressed in sandbox)
- State deltas (for auditing, not applied during replay)
- Error cases explicitly tagged as such

---

## How replay works

```ts
import { replay, verify } from "@stoa/sandbox";
import calcomSnapshot from "./calcom-2026-05-10.snapshot.json" assert { type: "json" };

// Verify the vendor signature before trusting the snapshot
await verify(calcomSnapshot);

// Replay your plan against the snapshot — no network, no side effects
const results = await replay(myPlan, calcomSnapshot);

for (const r of results) {
  if (r.matched) {
    console.log(`${r.cap_urn}: HIT — got mock response`);
  } else {
    console.warn(`${r.cap_urn}: MISS (${r.miss_reason})`);
    // miss_reason: "cap_not_in_snapshot" | "inputs_hash_mismatch"
  }
}
```

For each plan step, `replay()` computes `sha256(canonical_json(inputs))` and looks up the matching `Recording`. If found, it returns the recorded output verbatim. If not found, it reports a miss — which means your test case needs a new recording, or the snapshot needs to be regenerated.

**No real network calls are made. No side effects fire.**

---

## Input-hash matching

The lookup key is a canonical SHA-256 hash of the step inputs. Keys are sorted before hashing so input field order never affects matching:

```ts
import { hashInputs } from "@stoa/sandbox";

const hash = hashInputs({ title: "Product Demo", duration_min: 30 });
// sha256:a3f1c8e2...
```

When a plan step's inputs change (because a previous step's output changed the context), the hash changes and the recording misses. This is by design — it surfaces the fact that the new input combination hasn't been recorded yet.

---

## Using MockVendor in tests

For unit and integration tests, `MockVendor` patches `globalThis.fetch` to intercept all calls to a vendor's base URL and return canned responses from a snapshot:

```ts
import { MockVendor } from "@stoa/sandbox";
import calcomSnapshot from "./calcom-2026-05-10.snapshot.json" assert { type: "json" };

const vendor = new MockVendor(calcomSnapshot, {
  base_url: "https://api.cal.com",
});

vendor.install();             // patches fetch

await runAgentPlan(myPlan);   // agent code calls fetch normally

vendor.restore();             // un-patches fetch

// Inspect what was intercepted
console.log(vendor.hitCount);  // recordings matched
console.log(vendor.missCount); // calls with no recording
console.log(vendor.callLog);   // full trace
```

---

## Divergence detection

`compareReplay()` runs your plan twice — once against the snapshot (baseline), once against the live vendor — and reports which capability response shapes diverged:

```ts
import { compareReplay } from "@stoa/sandbox";

// Live results from a real run (in a safe test environment)
const live = await executeLiveRun(myPlan);

const report = await compareReplay(calcomSnapshot, myPlan, live);

if (report.divergences.length > 0) {
  console.error("Vendor breaking changes detected!");
  for (const d of report.divergences) {
    console.error(`  ${d.cap_urn} — path: ${d.path}, type: ${d.diff_type}`);
    // e.g. "cal.events.create — path: meeting_url, type: added"
    //      vendor added a new field you weren't expecting
  }
}
```

Run this in CI after every daily snapshot update. If a vendor drops or renames a field, you catch it before it silently breaks your agent's downstream steps.

---

## Snapshot format

Snapshots are distributed as `.tar.gz` archives:

```
calcom-2026-05-10.snapshot.tar.gz
  ├── snapshot.json    # full Snapshot (signed)
  └── manifest.json   # lightweight index (vendor, date, count, sha256)
```

```ts
import { packSnapshot, unpackSnapshot } from "@stoa/sandbox";
import { readFileSync, writeFileSync } from "node:fs";

// Pack to .tar.gz
const buf = await packSnapshot(snapshot);
writeFileSync("calcom-2026-05-10.snapshot.tar.gz", buf);

// Unpack
const loaded = await unpackSnapshot(readFileSync("calcom-2026-05-10.snapshot.tar.gz"));
```

---

## Recording your own snapshots

Vendors run `record()` against staging to produce snapshots. The function executes the plan step by step, captures every request/response, and packages the result:

```ts
import { record } from "@stoa/sandbox";
import { calcomClient } from "./my-stoa-client.js";

const snapshot = await record(calcomClient, demoPlan, {
  vendor_did: "did:web:cal.com",
  cap_urn_pattern: "urn:stoa:cap:cal.*",
  recorded_at: "2026-05-10",
});
```

---

## CLI

```bash
# Record a plan against real vendor (vendor runs this on staging)
stoa-sandbox record plan.json \
  --vendor did:web:cal.com \
  --pattern "urn:stoa:cap:cal.*" \
  --output calcom-2026-05-10.snapshot.tar.gz

# Replay a plan against a snapshot (agents use this in dev/CI)
stoa-sandbox replay plan.json \
  --against calcom-2026-05-10.snapshot.tar.gz

# Verify snapshot signature and structure
stoa-sandbox verify calcom-2026-05-10.snapshot.tar.gz

# Compare snapshot to live run, report divergences
stoa-sandbox compare calcom-2026-05-10.snapshot.tar.gz live-receipts.jsonl
```

---

## Example: 30-step demo-scheduling plan

An agent runs a plan that:

1. `cal.slots.find` — finds available 30-minute slots for the next week
2. `cal.events.create` — books the best slot
3. `crm.contacts.upsert` — logs the booking to HubSpot
4. `email.send` — sends the prospect a confirmation

Against a real API:
- 4 real vendor calls fire per run
- A real calendar event is created
- A real email goes to the prospect
- If anything fails, the state is inconsistent across 3 systems

Against the Cal.com 2026-05-10 snapshot:
- All 4 calls are served from local memory
- No calendar event is created
- No email is sent
- The plan runs in ~5ms instead of ~2s
- The result is deterministic across every run and every engineer's machine

When the plan passes sandbox, the agent promotes it to production with one flag. The same plan, same inputs, against the live vendor. No surprises.

---

## Install

```bash
npm install @stoa/sandbox zod jose tar commander
```

---

## License

Apache-2.0
