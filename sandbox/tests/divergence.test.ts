/**
 * Tests for sandbox compareReplay() / divergence detection.
 */

import { describe, it, expect } from "vitest";
import { compareReplay } from "../src/divergence.js";
import { hashInputs } from "../src/replay.js";
import type { Snapshot } from "../src/types.js";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const INPUTS_A = { event_id: "evt_001", include_attendees: true };
const INPUTS_B = { title: "Demo", duration_min: 30 };

function makeBaseSnapshot(): Snapshot {
  return {
    vendor_did: "did:web:cal.com",
    cap_urn_pattern: "urn:stoa:cap:cal.*",
    recorded_at: "2026-05-10",
    version: "1.0",
    signed_by: "did:web:cal.com",
    sig: "stoa-sandbox-unsigned.dGVzdA",
    recordings: [
      {
        cap_urn: "urn:stoa:cap:cal.events.get@1.0.0",
        inputs_hash: hashInputs(INPUTS_A),
        inputs: INPUTS_A,
        output: {
          event_id: "evt_001",
          title: "Product Demo",
          status: "confirmed",
          attendees: [{ email: "alice@example.com" }],
        },
        cost_cents: 0,
        side_effects: [],
        tags: ["happy-path"],
        privacy_class: "public",
      },
      {
        cap_urn: "urn:stoa:cap:cal.events.create@1.0.0",
        inputs_hash: hashInputs(INPUTS_B),
        inputs: INPUTS_B,
        output: {
          event_id: "evt_new_001",
          status: "confirmed",
        },
        cost_cents: 0,
        side_effects: [],
        tags: ["happy-path"],
        privacy_class: "public",
      },
    ],
  };
}

const BASE_PLAN = {
  plan_id: "plan_diverge_test",
  steps: [
    { id: 1, cap: "urn:stoa:cap:cal.events.get@1.0.0", inputs: INPUTS_A },
    { id: 2, cap: "urn:stoa:cap:cal.events.create@1.0.0", inputs: INPUTS_B },
  ],
};

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("compareReplay()", () => {
  it("reports no divergences when live matches snapshot shape exactly", async () => {
    const snapshot = makeBaseSnapshot();

    // Live returns same shapes
    const live = [
      {
        cap_urn: "urn:stoa:cap:cal.events.get@1.0.0",
        output: {
          event_id: "evt_001",
          title: "Product Demo (live)",   // value differs but shape is same
          status: "confirmed",
          attendees: [{ email: "bob@example.com" }],
        },
      },
      {
        cap_urn: "urn:stoa:cap:cal.events.create@1.0.0",
        output: {
          event_id: "evt_live_999",
          status: "confirmed",
        },
      },
    ];

    const report = await compareReplay(snapshot, BASE_PLAN, live);
    expect(report.divergences).toHaveLength(0);
    expect(report.agreements.length).toBeGreaterThan(0);
    expect(report.summary.diverged).toBe(0);
  });

  it("detects a removed field in the live response", async () => {
    const snapshot = makeBaseSnapshot();

    const live = [
      {
        cap_urn: "urn:stoa:cap:cal.events.get@1.0.0",
        output: {
          event_id: "evt_001",
          title: "Product Demo",
          // status field removed — vendor dropped it
          attendees: [{ email: "alice@example.com" }],
        },
      },
    ];

    const report = await compareReplay(snapshot, BASE_PLAN, live);
    const statusDiff = report.divergences.find((d) => d.path === "status");
    expect(statusDiff).toBeDefined();
    expect(statusDiff?.diff_type).toBe("removed");
  });

  it("detects an added field in the live response", async () => {
    const snapshot = makeBaseSnapshot();

    const live = [
      {
        cap_urn: "urn:stoa:cap:cal.events.get@1.0.0",
        output: {
          event_id: "evt_001",
          title: "Product Demo",
          status: "confirmed",
          attendees: [{ email: "alice@example.com" }],
          // New field the vendor added
          meeting_url: "https://cal.com/meet/live-abc",
        },
      },
    ];

    const report = await compareReplay(snapshot, BASE_PLAN, live);
    const urlDiff = report.divergences.find((d) => d.path === "meeting_url");
    expect(urlDiff).toBeDefined();
    expect(urlDiff?.diff_type).toBe("added");
  });

  it("detects a type change from string to object", async () => {
    const snapshot = makeBaseSnapshot();

    const live = [
      {
        cap_urn: "urn:stoa:cap:cal.events.get@1.0.0",
        output: {
          event_id: "evt_001",
          title: "Product Demo",
          status: "confirmed",
          // attendees changed from array of objects to array of strings
          attendees: ["alice@example.com"],
        },
      },
    ];

    const report = await compareReplay(snapshot, BASE_PLAN, live);
    // The first attendee's shape changed — should be detected
    expect(report.divergences.length).toBeGreaterThan(0);
  });

  it("includes cap_urn in every divergence entry", async () => {
    const snapshot = makeBaseSnapshot();

    const live = [
      {
        cap_urn: "urn:stoa:cap:cal.events.get@1.0.0",
        output: { event_id: "evt_001" }, // missing title, status, attendees
      },
    ];

    const report = await compareReplay(snapshot, BASE_PLAN, live);
    for (const d of report.divergences) {
      expect(d.cap_urn).toBe("urn:stoa:cap:cal.events.get@1.0.0");
    }
  });

  it("correctly populates summary counts", async () => {
    const snapshot = makeBaseSnapshot();

    const live = [
      {
        cap_urn: "urn:stoa:cap:cal.events.get@1.0.0",
        output: { event_id: "evt_001" }, // diverged
      },
      {
        cap_urn: "urn:stoa:cap:cal.events.create@1.0.0",
        output: { event_id: "evt_new_001", status: "confirmed" }, // agreed
      },
    ];

    const report = await compareReplay(snapshot, BASE_PLAN, live);
    expect(report.summary.diverged).toBeGreaterThan(0);
    expect(report.summary.agreed).toBe(1);
    expect(report.summary.total_caps).toBe(2);
  });

  it("includes the plan_id in the report", async () => {
    const snapshot = makeBaseSnapshot();
    const report = await compareReplay(snapshot, BASE_PLAN, []);
    expect(report.plan_id).toBe("plan_diverge_test");
  });

  it("compared_at is an ISO-8601 datetime", async () => {
    const snapshot = makeBaseSnapshot();
    const report = await compareReplay(snapshot, BASE_PLAN, []);
    expect(() => new Date(report.compared_at)).not.toThrow();
    expect(report.compared_at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });
});
