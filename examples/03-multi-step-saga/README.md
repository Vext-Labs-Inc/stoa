# 03 — Multi-Step Saga

The canonical Stoa demo: "schedule a demo with everyone who clicked the pricing
page in the last week." Five caps, seven contacts, fan-out, one simulated
failure, saga compensation.

Runs entirely against the included `fixtures/demo-scheduler.snapshot.json` —
no real credentials, no network calls, no side effects.

**What this demos:**

- `Plan` builder: `addStep()`, `fanOut()`, `onFailure()`, `budget()`
- Cross-step data references: `$.steps[N].output.<path>` and `$item.<field>`
- Fan-out: iterate per-contact across three downstream caps
- Saga semantics: one Resend timeout triggers compensation of the Cal event
- `Sandbox.run()`: replay a plan against recorded fixtures
- `MockVendor`: per-cap function-based mock responses (FIFO per call)

---

## How to run

```bash
cd examples/03-multi-step-saga
npm install
npm start
```

Verbose mode (prints every step's status):

```bash
SAGA_VERBOSE=true npm start
```

---

## Expected output

```
Stoa multi-step saga example
  Plan     : demo-scheduler-2026-05-13
  Mode     : Sandbox (no real network calls)
  Snapshot : fixtures/demo-scheduler.snapshot.json
  Contacts : 7 prospects who viewed pricing page in last week
  Expected : 1 Resend timeout (eve@echo.ai) → compensation fires

Plan demo-scheduler-2026-05-13  status=PARTIAL
  Steps completed : 18 of 23
  Compensated     : 1
  Errors          : 1
  Total cost      : $0.0000 (sandbox — all $0)
  Receipts        : 18

Booking outcomes:
  Demos scheduled : 5
    SENT  alice@acme.com
    SENT  bob@beta.io
    SENT  carol@corp.com
    SENT  dave@delta.co
    SENT  frank@foxtrot.dev
  Failed to send  : 1
    FAIL  eve@echo.ai

Saga compensation:
  1 step(s) were compensated (rolled back) because a downstream step failed.
  The Stoa Edge executes compensation in reverse step order:
    Roll back step 4 (cal.events.create@1.5.2)
  Resend has no rollback (email already not sent) — marked best-effort.

Sandbox call log: 23 cap invocations
  1x  posthog.events.query@2.0.0
  1x  hubspot.contacts.search@2.3.1
  7x  cal.events.find_slot@1.5.2
  7x  cal.events.create@1.5.2
  7x  resend.email.send@1.4.0

Done.
```

---

## Saga semantics explained

### The happy path

Each of the 7 contacts goes through three caps:

```
find_slot → create_event → send_email
```

All three have side effects. `cal.events.create` is idempotent via `natural-key`
(the invitee email + slot). `resend.email.send` is not idempotent — once sent,
it cannot be unsent.

### The failure

Prospect #5 (eve@echo.ai) hits a Resend API timeout. The snapshot records this
as an error response for the `resend.email.send` call:

```json
{
  "code": "upstream_timeout",
  "message": "Resend API timed out after 10s. The email was not sent."
}
```

### Compensation

Because `onFailure("compensate")` is set, the Plan declares compensation for
every completed step in reverse order. The Stoa Edge executes the appropriate
rollback capability for each step:

| Step | Cap | Rollback |
|---|---|---|
| `cal.events.create` | `cal.events.create@1.5.2` | `cal.events.cancel` (delete-by-id) |
| `cal.events.find_slot` | `cal.events.find_slot@1.5.2` | read-only, no rollback |

The Cal event for eve@echo.ai is cancelled. The `resend.email.send` step never
completed (it errored), so there is nothing to roll back for email.

### Why grace@gamma.io still gets a demo

`onFailure("compensate")` applies at the step level within the plan, not at the
fan-out batch level. The other 6 contacts complete successfully. Only eve's slot
is compensated.

If you want batch-all-or-nothing semantics, use `onFailure("abort")` — this
stops the entire plan at the first failure and does not process remaining
contacts.

---

## The plan declaration

```typescript
const plan = new Plan("demo-scheduler-2026-05-13")
  .addStep("urn:stoa:cap:posthog.events.query@2.0.0",
           { event: "pricing_page_view", since: "-7d" })
  .addStep("urn:stoa:cap:hubspot.contacts.search@2.3.1", {},
           { input_from: { emails: "$.steps[1].output.distinct_emails" } })
  .fanOut("$.steps[2].output.contacts")
  .addStep("urn:stoa:cap:cal.events.find_slot@1.5.2",
           { duration_min: 30, within_days: 7 })
  .addStep("urn:stoa:cap:cal.events.create@1.5.2", {},
           { input_from: { invitee: "$item.email", slot: "$.steps[3].output.slot" } })
  .addStep("urn:stoa:cap:resend.email.send@1.4.0",
           { template: "demo_invite", from: "demo@example.com" },
           { input_from: { to: "$item.email", calendar_url: "$.steps[4].output.url" } })
  .budget(200)
  .onFailure("compensate");
```

`$.steps[N].output.<path>` resolves data from a prior step's output.
`$item.<field>` resolves a field from the current fan-out item.

---

## Running against a live endpoint

Replace `Sandbox.run()` with `plan.execute()`:

```typescript
const result = await plan.execute({
  endpoint: "https://tryvext.com/v1/cap",
  authToken: process.env.STOA_AUTH_TOKEN,
});
```

The plan declaration is identical. The Stoa Edge executes the fan-out steps
in parallel (one per contact) and handles compensation server-side.
