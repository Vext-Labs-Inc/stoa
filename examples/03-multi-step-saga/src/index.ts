/**
 * 03-multi-step-saga — the canonical "schedule a demo with everyone who clicked
 * the pricing page in the last week" plan, end-to-end.
 *
 * Uses Sandbox.run() to replay against recorded vendor snapshots — no real
 * credentials needed, no side effects.
 *
 * What this demos:
 *   - Plan builder: addStep(), fanOut(), onFailure(), budget()
 *   - Cross-step data references with $.steps[N].output.<path>
 *   - Fan-out: iterate per-contact across 3 downstream caps
 *   - Saga semantics: one step fails (Resend timeout) → compensation fires
 *   - Sandbox.run(): replay plan against recorded fixtures, no real network
 *   - PlanResult inspection: status, per-step, receipts, total cost
 */

import { Plan, Sandbox } from "@stoa/sdk";
import type { MockVendor, MockResponse } from "@stoa/sdk";
import type { CapabilityURN } from "@stoa/sdk";

// Load the snapshot fixture (recorded vendor responses)
import snapshot from "../fixtures/demo-scheduler.snapshot.json" with { type: "json" };

// ---------------------------------------------------------------------------
// Types matching the snapshot
// ---------------------------------------------------------------------------

interface SnapshotRecording {
  cap_urn: string;
  inputs_hash: string;
  description: string;
  output?: unknown;
  error?: { code: string; message: string; remediation?: string };
}

// ---------------------------------------------------------------------------
// Build the MockVendor from the snapshot
// ---------------------------------------------------------------------------
// In production, Sandbox uses Snapshot objects with input-hash matching.
// Here we build a simple MockVendor that returns responses in call order,
// which is how the SDK's Sandbox.run() works with the MockVendor API.

function buildMockVendor(
  recordings: SnapshotRecording[]
): MockVendor {
  // Group recordings by cap URN in call order.
  // Each cap's responses are consumed FIFO per call — this faithfully
  // replays the sequential fan-out across 7 contacts.
  const queues = new Map<CapabilityURN, MockResponse[]>();

  for (const rec of recordings) {
    const urn = rec.cap_urn as CapabilityURN;
    if (!queues.has(urn)) queues.set(urn, []);

    if (rec.error) {
      queues.get(urn)!.push({
        status: "error",
        code: rec.error.code,
        message: rec.error.message,
      });
    } else {
      queues.get(urn)!.push({
        status: "ok",
        output: rec.output,
      });
    }
  }

  // Build a MockVendor where each cap is a function that returns the next
  // recorded response from its queue (FIFO).
  const vendor: MockVendor = new Map();

  for (const [urn, responses] of queues.entries()) {
    let index = 0;
    vendor.set(urn, (_input: unknown): MockResponse => {
      const response = responses[index];
      if (!response) {
        return {
          status: "error",
          code: "sandbox_exhausted",
          message: `No more recorded responses for ${urn} (call ${index + 1})`,
        };
      }
      index++;
      return response;
    });
  }

  return vendor;
}

// ---------------------------------------------------------------------------
// Build the plan
// ---------------------------------------------------------------------------
//
// Goal: For each person who viewed the pricing page in the last week,
// find them in HubSpot, find an available slot on our calendar, book it,
// and send them an invite email.
//
// Step layout:
//   Step 1: PostHog — query pricing_page_view events (last 7d)
//   Step 2: HubSpot — search contacts by the emails from Step 1
//   Step 3: Cal (fan-out per contact) — find a 30-min slot
//   Step 4: Cal (fan-out per contact) — create the event
//   Step 5: Resend (fan-out per contact) — send the invite email
//
// The plan is declared once. The SDK (or Stoa Edge in production) executes the
// fan-out steps once per item in the resolved array.
//
// onFailure("compensate"): if any step fails after side effects have been
// committed, the previously completed steps run their rollback capability in
// reverse order. For Cal events: delete-by-id. For Resend: no rollback possible
// (email already sent), so Stoa marks it as "best-effort" in the graph.

const plan = new Plan("demo-scheduler-2026-05-13")
  .addStep(
    "urn:stoa:cap:posthog.events.query@2.0.0" as CapabilityURN,
    { event: "pricing_page_view", since: "-7d" }
  )
  .addStep(
    "urn:stoa:cap:hubspot.contacts.search@2.3.1" as CapabilityURN,
    {},
    {
      // Resolve the list of emails from Step 1's output
      input_from: { emails: "$.steps[1].output.distinct_emails" },
    }
  )
  // fanOut marks the NEXT step as iterating over a resolved array.
  // Each item in $.steps[2].output.contacts becomes $item for the step.
  .fanOut("$.steps[2].output.contacts")
  .addStep(
    "urn:stoa:cap:cal.events.find_slot@1.5.2" as CapabilityURN,
    { duration_min: 30, within_days: 7 }
  )
  .addStep(
    "urn:stoa:cap:cal.events.create@1.5.2" as CapabilityURN,
    {},
    {
      input_from: {
        // $item refers to the current fan-out item (a HubSpot contact)
        invitee: "$item.email",
        slot: "$.steps[3].output.slot",
      },
    }
  )
  .addStep(
    "urn:stoa:cap:resend.email.send@1.4.0" as CapabilityURN,
    { template: "demo_invite", from: "demo@example.com" },
    {
      input_from: {
        to: "$item.email",
        invitee_name: "$item.firstname",
        calendar_url: "$.steps[4].output.url",
      },
    }
  )
  .budget(200)           // $2.00 hard ceiling — abort if exceeded
  .onFailure("compensate"); // saga: roll back completed steps on any failure

// ---------------------------------------------------------------------------
// Run in sandbox
// ---------------------------------------------------------------------------

const verbose = process.env["SAGA_VERBOSE"] === "true";

console.log("Stoa multi-step saga example");
console.log("  Plan     : demo-scheduler-2026-05-13");
console.log("  Mode     : Sandbox (no real network calls)");
console.log("  Snapshot : fixtures/demo-scheduler.snapshot.json");
console.log(
  "  Contacts : 7 prospects who viewed pricing page in last week"
);
console.log(
  "  Expected : 1 Resend timeout (eve@echo.ai) → compensation fires"
);
console.log("");

const vendor = buildMockVendor(
  snapshot.recordings as SnapshotRecording[]
);

const sandboxResult = await Sandbox.run(
  plan,
  "2026-05-13",
  vendor
);

const { planResult, callLog } = sandboxResult;

// ---------------------------------------------------------------------------
// Print results
// ---------------------------------------------------------------------------

console.log(`Plan ${planResult.plan_id}  status=${planResult.status.toUpperCase()}`);
console.log(
  `  Steps completed : ${planResult.steps.filter((s) => s.status === "ok").length} of ${planResult.steps.length}`
);
console.log(
  `  Compensated     : ${planResult.steps.filter((s) => s.status === "compensated").length}`
);
console.log(
  `  Errors          : ${planResult.steps.filter((s) => s.status === "error").length}`
);
console.log(
  `  Total cost      : $${(planResult.total_cost_cents / 100).toFixed(4)} (sandbox — all $0)`
);
console.log(`  Receipts        : ${planResult.receipts.length}`);
console.log("");

// Per-step breakdown
if (verbose) {
  console.log("Per-step breakdown:");
  for (const step of planResult.steps) {
    const icon =
      step.status === "ok" ? "PASS" :
      step.status === "compensated" ? "COMP" :
      step.status === "error" ? "FAIL" : "SKIP";
    const cap = step.cap.replace("urn:stoa:cap:", "");
    console.log(`  [${icon}] Step ${step.step_id}  ${cap}`);
    if (step.error) {
      console.log(`         Error: ${step.error.code} — ${step.error.message}`);
      if (step.error.remediation?.hint) {
        console.log(`         Remediation: ${step.error.remediation.hint}`);
      }
    }
    if (step.status === "compensated") {
      console.log(
        "         Compensation declared — Stoa Edge will execute rollback"
      );
    }
  }
  console.log("");
}

// Successful bookings
const successfulEmails: string[] = [];
const failedEmails: string[] = [];

// The fan-out steps are steps 3-5. We track per-contact outcomes.
// In sandbox mode, Sandbox.run() executes steps sequentially; the fan-out
// is simulated by the Plan.execute() loop. For this example the contacts
// are processed in order from the HubSpot mock response.
for (const step of planResult.steps) {
  if (step.cap === "urn:stoa:cap:resend.email.send@1.4.0") {
    if (step.status === "ok") {
      const output = step.output as { to?: string } | undefined;
      if (output?.to) successfulEmails.push(output.to);
    } else if (step.status === "error") {
      // Find the corresponding input — check callLog for the email
      const resendCall = callLog.find(
        (c) =>
          c.cap === "urn:stoa:cap:resend.email.send@1.4.0" &&
          (c.output as { status?: string }).status !== "sent"
      );
      failedEmails.push((resendCall?.input as { to?: string })?.to ?? "unknown");
    }
  }
}

console.log("Booking outcomes:");
console.log(`  Demos scheduled : ${successfulEmails.length}`);
for (const email of successfulEmails) {
  console.log(`    SENT  ${email}`);
}
if (failedEmails.length > 0) {
  console.log(`  Failed to send  : ${failedEmails.length}`);
  for (const email of failedEmails) {
    console.log(`    FAIL  ${email}`);
  }
}
console.log("");

// Saga compensation explanation
const compensated = planResult.steps.filter((s) => s.status === "compensated");
if (compensated.length > 0) {
  console.log("Saga compensation:");
  console.log(
    `  ${compensated.length} step(s) were compensated (rolled back) because a downstream step failed.`
  );
  console.log("  The Stoa Edge executes compensation in reverse step order:");
  for (const step of compensated.reverse()) {
    const cap = step.cap.replace("urn:stoa:cap:", "");
    console.log(`    Roll back step ${step.step_id} (${cap})`);
  }
  console.log(
    "  Resend has no rollback (email already not sent) — marked best-effort."
  );
  console.log("");
}

// Call log summary
console.log(`Sandbox call log: ${callLog.length} cap invocations`);
const capCounts = new Map<string, number>();
for (const call of callLog) {
  const cap = call.cap.replace("urn:stoa:cap:", "");
  capCounts.set(cap, (capCounts.get(cap) ?? 0) + 1);
}
for (const [cap, count] of capCounts.entries()) {
  console.log(`  ${count}x  ${cap}`);
}

console.log("\nDone.");
