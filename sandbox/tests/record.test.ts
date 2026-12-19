/**
 * Tests for sandbox record().
 */

import { describe, it, expect, vi } from "vitest";
import { record } from "../src/record.js";
import type { RecordClient, PlanLike } from "../src/record.js";
import { SnapshotSchema } from "../src/types.js";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const TEST_PLAN: PlanLike = {
  plan_id: "plan_record_test_001",
  steps: [
    {
      id: 1,
      cap: "urn:stoa:cap:cal.events.create@1.0.0",
      inputs: { title: "Test Demo", duration_min: 30, attendees: ["test@example.com"] },
    },
    {
      id: 2,
      cap: "urn:stoa:cap:cal.events.cancel@1.0.0",
      inputs: { event_id: "evt_001", reason: "Test cancellation" },
    },
  ],
};

const MOCK_CLIENT: RecordClient = {
  async execute(cap_urn, inputs) {
    if (cap_urn === "urn:stoa:cap:cal.events.create@1.0.0") {
      return {
        output: {
          event_id: "evt_recorded_001",
          status: "confirmed",
          title: (inputs["title"] as string) ?? "Demo",
        },
        cost_cents: 0,
        state_delta: {
          urn: "urn:stoa:res:cal.event:evt_recorded_001",
          changed_paths: ["/status"],
          new_version: 1,
        },
        side_effects: [
          { kind: "email.send", description: "Invite sent" },
        ],
      };
    }
    return {
      output: { status: "cancelled", event_id: inputs["event_id"] },
      cost_cents: 0,
    };
  },
};

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("record()", () => {
  it("returns a valid Snapshot", async () => {
    const snapshot = await record(MOCK_CLIENT, TEST_PLAN, {
      vendor_did: "did:web:cal.com",
      cap_urn_pattern: "urn:stoa:cap:cal.*",
      recorded_at: "2026-05-10",
    });

    const result = SnapshotSchema.safeParse(snapshot);
    expect(result.success, result.success ? "" : JSON.stringify(result.error?.format())).toBe(true);
  });

  it("captures one recording per plan step", async () => {
    const snapshot = await record(MOCK_CLIENT, TEST_PLAN, {
      vendor_did: "did:web:cal.com",
      cap_urn_pattern: "urn:stoa:cap:cal.*",
    });

    expect(snapshot.recordings).toHaveLength(TEST_PLAN.steps.length);
  });

  it("stores the correct cap_urn on each recording", async () => {
    const snapshot = await record(MOCK_CLIENT, TEST_PLAN, {
      vendor_did: "did:web:cal.com",
      cap_urn_pattern: "urn:stoa:cap:cal.*",
    });

    expect(snapshot.recordings[0]?.cap_urn).toBe("urn:stoa:cap:cal.events.create@1.0.0");
    expect(snapshot.recordings[1]?.cap_urn).toBe("urn:stoa:cap:cal.events.cancel@1.0.0");
  });

  it("stores a sha256 inputs_hash on each recording", async () => {
    const snapshot = await record(MOCK_CLIENT, TEST_PLAN, {
      vendor_did: "did:web:cal.com",
      cap_urn_pattern: "urn:stoa:cap:cal.*",
    });

    for (const recording of snapshot.recordings) {
      expect(recording.inputs_hash).toMatch(/^sha256:[0-9a-f]{64}$/);
    }
  });

  it("captures side_effects from the client", async () => {
    const snapshot = await record(MOCK_CLIENT, TEST_PLAN, {
      vendor_did: "did:web:cal.com",
      cap_urn_pattern: "urn:stoa:cap:cal.*",
    });

    const createRecording = snapshot.recordings[0];
    expect(createRecording?.side_effects).toHaveLength(1);
    expect(createRecording?.side_effects[0]?.kind).toBe("email.send");
  });

  it("captures state_delta from the client", async () => {
    const snapshot = await record(MOCK_CLIENT, TEST_PLAN, {
      vendor_did: "did:web:cal.com",
      cap_urn_pattern: "urn:stoa:cap:cal.*",
    });

    const createRecording = snapshot.recordings[0];
    expect(createRecording?.state_delta?.urn).toBe(
      "urn:stoa:res:cal.event:evt_recorded_001"
    );
  });

  it("captures error recordings when the client throws", async () => {
    const errorClient: RecordClient = {
      async execute() {
        throw new Error("RATE_LIMIT_EXCEEDED");
      },
    };

    const snapshot = await record(
      errorClient,
      { plan_id: "plan_err", steps: [{ id: 1, cap: "urn:stoa:cap:cal.events.create@1.0.0", inputs: {} }] },
      { vendor_did: "did:web:cal.com", cap_urn_pattern: "urn:stoa:cap:cal.*" }
    );

    const rec = snapshot.recordings[0];
    expect(rec?.error).toBeDefined();
    expect(rec?.error?.code).toBe("VENDOR_ERROR");
    expect(rec?.tags).toContain("error");
  });

  it("applies default_tags to all recordings", async () => {
    const snapshot = await record(MOCK_CLIENT, TEST_PLAN, {
      vendor_did: "did:web:cal.com",
      cap_urn_pattern: "urn:stoa:cap:cal.*",
      default_tags: ["ci", "staging"],
    });

    for (const recording of snapshot.recordings) {
      expect(recording.tags).toContain("ci");
      expect(recording.tags).toContain("staging");
    }
  });

  it("uses today's UTC date when recorded_at is not provided", async () => {
    const today = new Date().toISOString().slice(0, 10);
    const snapshot = await record(MOCK_CLIENT, TEST_PLAN, {
      vendor_did: "did:web:cal.com",
      cap_urn_pattern: "urn:stoa:cap:cal.*",
    });

    expect(snapshot.recorded_at).toBe(today);
  });

  it("sets signed_by to vendor_did by default", async () => {
    const snapshot = await record(MOCK_CLIENT, TEST_PLAN, {
      vendor_did: "did:web:cal.com",
      cap_urn_pattern: "urn:stoa:cap:cal.*",
    });

    expect(snapshot.signed_by).toBe("did:web:cal.com");
  });
});
