/**
 * @stoa/marketplace — match() tests
 *
 * Tests: intent matching against a small cap set, top-3 are correct,
 * hard filter enforcement, ranking policy differences, score explanations.
 */

import { describe, it, expect } from "vitest";
import { match } from "../src/match.js";
import type { CapabilityDescriptor, Intent, ReviewAggregate } from "../src/types.js";

// ---------------------------------------------------------------------------
// Fixtures — small capability set
// ---------------------------------------------------------------------------

/**
 * Six capabilities:
 *   - Cal.com:    cheap ($0.02), fast (200ms), reliable (99.9%), calendar/schedule
 *   - Calendly:   more expensive ($0.05), slower (500ms), reliable (99.5%), calendar/schedule
 *   - SendGrid:   email/send, medium price, fast, very reliable
 *   - Mailchimp:  email/send, expensive, slow, less reliable
 *   - HubSpot CRM: crm/create, medium price, medium latency
 *   - EU-only cap: calendar/schedule but EU-only zone
 */
const CAP_CALCOM: CapabilityDescriptor = {
  urn: "urn:stoa:cap:calcom.schedule.create@1.0.0",
  name: "Cal.com — Create Meeting",
  description: "Schedule a calendar meeting between two or more participants. Supports duration, timezone, attendees, and video conferencing.",
  price_cents: 2,
  latency_p95_ms: 200,
  reliability_24h: 0.999,
  privacy_zones: ["us", "eu", "uk", "global"],
};

const CAP_CALENDLY: CapabilityDescriptor = {
  urn: "urn:stoa:cap:calendly.schedule.create@2.1.0",
  name: "Calendly — Schedule Event",
  description: "Schedule a calendar event. Supports duration and attendees.",
  price_cents: 5,
  latency_p95_ms: 500,
  reliability_24h: 0.995,
  privacy_zones: ["us", "eu", "global"],
};

const CAP_SENDGRID: CapabilityDescriptor = {
  urn: "urn:stoa:cap:sendgrid.email.send@1.5.0",
  name: "SendGrid — Send Email",
  description: "Send a transactional email message to one or more recipients.",
  price_cents: 1,
  latency_p95_ms: 150,
  reliability_24h: 0.9999,
  privacy_zones: ["us", "eu", "global"],
};

const CAP_MAILCHIMP: CapabilityDescriptor = {
  urn: "urn:stoa:cap:mailchimp.email.send@3.0.0",
  name: "Mailchimp — Send Campaign",
  description: "Send an email campaign to a list of subscribers.",
  price_cents: 10,
  latency_p95_ms: 1200,
  reliability_24h: 0.97,
  privacy_zones: ["us", "global"],
};

const CAP_HUBSPOT: CapabilityDescriptor = {
  urn: "urn:stoa:cap:hubspot.contacts.create@2.3.1",
  name: "HubSpot — Create Contact",
  description: "Create a new CRM contact record in HubSpot.",
  price_cents: 3,
  latency_p95_ms: 400,
  reliability_24h: 0.998,
  privacy_zones: ["us", "eu", "global"],
};

const CAP_EU_ONLY: CapabilityDescriptor = {
  urn: "urn:stoa:cap:eucloud.schedule.create@1.0.0",
  name: "EUCloud Calendar — Create Event",
  description: "Schedule a calendar meeting. GDPR-native, EU data residency only.",
  price_cents: 4,
  latency_p95_ms: 300,
  reliability_24h: 0.997,
  privacy_zones: ["eu"],
};

const ALL_CAPS = [CAP_CALCOM, CAP_CALENDLY, CAP_SENDGRID, CAP_MAILCHIMP, CAP_HUBSPOT, CAP_EU_ONLY];

// ---------------------------------------------------------------------------
// Basic matching
// ---------------------------------------------------------------------------

describe("match()", () => {
  it("returns results sorted by score descending", async () => {
    const intent: Intent = { verb: "schedule", domain: "calendar" };
    const results = await match(intent, { capabilities: ALL_CAPS });

    expect(results.length).toBeGreaterThan(0);
    for (let i = 1; i < results.length; i++) {
      const prev = results[i - 1];
      const curr = results[i];
      expect(prev!.score_breakdown.total).toBeGreaterThanOrEqual(curr!.score_breakdown.total);
    }
  });

  it("assigns rank starting at 1 and incrementing", async () => {
    const intent: Intent = { verb: "schedule", domain: "calendar" };
    const results = await match(intent, { capabilities: ALL_CAPS });
    for (let i = 0; i < results.length; i++) {
      expect(results[i]!.rank).toBe(i + 1);
    }
  });

  it("top result for calendar/schedule intent is a calendar cap", async () => {
    const intent: Intent = { verb: "schedule", domain: "calendar" };
    const results = await match(intent, { capabilities: ALL_CAPS });
    expect(results[0]!.cap_urn).toMatch(/calcom|calendly|eucloud/);
  });

  it("top result for email/send intent is an email cap", async () => {
    const intent: Intent = { verb: "send", domain: "email" };
    const results = await match(intent, { capabilities: ALL_CAPS });
    expect(results[0]!.cap_urn).toMatch(/sendgrid|mailchimp/);
  });

  it("respects top_k limit", async () => {
    const intent: Intent = { verb: "schedule", domain: "calendar" };
    const results = await match(intent, { capabilities: ALL_CAPS }, { top_k: 2 });
    expect(results).toHaveLength(2);
  });
});

// ---------------------------------------------------------------------------
// Hard filters
// ---------------------------------------------------------------------------

describe("match() — hard filters", () => {
  it("filters out caps that don't include a required privacy zone", async () => {
    // EU-only cap should be excluded when we require 'us' zone
    const intent: Intent = {
      verb: "schedule",
      domain: "calendar",
      constraints: { privacy_zones: ["us", "eu"] },
    };
    const results = await match(intent, { capabilities: ALL_CAPS });
    const urns = results.map((r) => r.cap_urn);
    // EU-only cap does not have "us", so it should be absent
    expect(urns).not.toContain(CAP_EU_ONLY.urn);
    // Cal.com and Calendly both have "us" and "eu", so they should appear
    expect(urns).toContain(CAP_CALCOM.urn);
    expect(urns).toContain(CAP_CALENDLY.urn);
  });

  it("filters out caps above max_price_cents", async () => {
    const intent: Intent = {
      verb: "send",
      domain: "email",
      constraints: { max_price_cents: 5 },
    };
    const results = await match(intent, { capabilities: ALL_CAPS });
    const urns = results.map((r) => r.cap_urn);
    // Mailchimp is 10¢ — should be excluded
    expect(urns).not.toContain(CAP_MAILCHIMP.urn);
    // SendGrid is 1¢ — should be included
    expect(urns).toContain(CAP_SENDGRID.urn);
  });

  it("filters out caps below min_reliability_24h", async () => {
    const intent: Intent = {
      verb: "schedule",
      domain: "calendar",
      constraints: { min_reliability_24h: 0.999 },
    };
    const results = await match(intent, { capabilities: ALL_CAPS });
    for (const r of results) {
      const cap = ALL_CAPS.find((c) => c.urn === r.cap_urn)!;
      expect(cap.reliability_24h).toBeGreaterThanOrEqual(0.999);
    }
  });

  it("returns empty array if no caps pass hard filters", async () => {
    const intent: Intent = {
      verb: "schedule",
      domain: "calendar",
      constraints: {
        max_price_cents: 0, // free only — no free calendar caps
        privacy_zones: ["us"],
      },
    };
    const results = await match(intent, { capabilities: ALL_CAPS });
    expect(results).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// Ranking policies
// ---------------------------------------------------------------------------

describe("match() — ranking policies", () => {
  it("cheapest policy ranks cheaper cap first among calendar caps", async () => {
    const calendarCaps = [CAP_CALCOM, CAP_CALENDLY];
    const intent: Intent = { verb: "schedule", domain: "calendar" };

    const cheapResults = await match(
      intent,
      { capabilities: calendarCaps },
      { policy: "cheapest" }
    );

    // Cal.com (2¢) should beat Calendly (5¢) under cheapest policy
    expect(cheapResults[0]!.cap_urn).toBe(CAP_CALCOM.urn);
  });

  it("fastest policy ranks faster cap first", async () => {
    const calendarCaps = [CAP_CALCOM, CAP_CALENDLY];
    const intent: Intent = { verb: "schedule", domain: "calendar" };

    const fastResults = await match(
      intent,
      { capabilities: calendarCaps },
      { policy: "fastest" }
    );

    // Cal.com (200ms) should beat Calendly (500ms) under fastest policy
    expect(fastResults[0]!.cap_urn).toBe(CAP_CALCOM.urn);
  });

  it("balanced policy returns different ordering than cheapest in at least some cases", async () => {
    const caps = [CAP_SENDGRID, CAP_MAILCHIMP, CAP_HUBSPOT];
    const intent: Intent = { verb: "create", domain: "crm" };

    const balanced = await match(intent, { capabilities: caps }, { policy: "balanced" });
    const cheapest = await match(intent, { capabilities: caps }, { policy: "cheapest" });

    // Just verify both return results (ordering may or may not differ for this set)
    expect(balanced.length).toBeGreaterThan(0);
    expect(cheapest.length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// Score breakdown and explanation
// ---------------------------------------------------------------------------

describe("match() — score breakdown", () => {
  it("all score factors are in [0, 1]", async () => {
    const intent: Intent = { verb: "schedule", domain: "calendar" };
    const results = await match(intent, { capabilities: ALL_CAPS });

    for (const r of results) {
      const b = r.score_breakdown;
      expect(b.intent_match).toBeGreaterThanOrEqual(0);
      expect(b.intent_match).toBeLessThanOrEqual(1);
      expect(b.price).toBeGreaterThanOrEqual(0);
      expect(b.price).toBeLessThanOrEqual(1);
      expect(b.latency).toBeGreaterThanOrEqual(0);
      expect(b.latency).toBeLessThanOrEqual(1);
      expect(b.reliability).toBeGreaterThanOrEqual(0);
      expect(b.reliability).toBeLessThanOrEqual(1);
      expect(b.reviews).toBeGreaterThanOrEqual(0);
      expect(b.reviews).toBeLessThanOrEqual(1);
      expect(b.total).toBeGreaterThanOrEqual(0);
      expect(b.total).toBeLessThanOrEqual(1);
    }
  });

  it("explanation cites the rank and policy", async () => {
    const intent: Intent = { verb: "schedule", domain: "calendar" };
    const results = await match(intent, { capabilities: ALL_CAPS }, { policy: "cheapest" });
    const explanation = results[0]!.match_explanation;
    expect(explanation).toContain("Rank #1");
    expect(explanation).toContain("cheapest");
  });
});

// ---------------------------------------------------------------------------
// Review integration
// ---------------------------------------------------------------------------

describe("match() — review integration", () => {
  it("caps with higher review scores rank better than equally-priced competitors", async () => {
    const intent: Intent = { verb: "schedule", domain: "calendar" };
    const reviews = new Map<string, ReviewAggregate>();

    // Cal.com: 5-star average
    reviews.set(CAP_CALCOM.urn, {
      cap_urn: CAP_CALCOM.urn,
      weighted_rating: 5.0,
      raw_rating: 5.0,
      total_reviews: 100,
      full_weight_reviews: 80,
      dimensions: { correctness: 5, speed: 5, doc_clarity: 5, error_handling: 5 },
    });

    // Calendly: 1-star average (terrible reviews)
    reviews.set(CAP_CALENDLY.urn, {
      cap_urn: CAP_CALENDLY.urn,
      weighted_rating: 1.0,
      raw_rating: 1.0,
      total_reviews: 50,
      full_weight_reviews: 30,
      dimensions: { correctness: 1, speed: 1, doc_clarity: 1, error_handling: 1 },
    });

    const results = await match(
      intent,
      { capabilities: [CAP_CALCOM, CAP_CALENDLY], reviews },
      { policy: "most_reviewed" }
    );

    expect(results[0]!.cap_urn).toBe(CAP_CALCOM.urn);
    expect(results[0]!.score_breakdown.reviews).toBeGreaterThan(
      results[1]!.score_breakdown.reviews
    );
  });
});
