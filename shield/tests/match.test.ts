/**
 * @stoa/shield — URN glob matching tests.
 */

import { describe, it, expect } from "vitest";
import { matchUrnPattern, matchAnyPattern, parseCapUrn } from "../src/match.js";

describe("matchUrnPattern", () => {
  // Positive cases — should match
  it("matches single-segment wildcard at vendor position", () => {
    expect(
      matchUrnPattern(
        "urn:stoa:cap:*.payments.charge@*",
        "urn:stoa:cap:stripe.payments.charge@1.0.0"
      )
    ).toBe(true);
  });

  it("matches wildcard version", () => {
    expect(
      matchUrnPattern(
        "urn:stoa:cap:vext.code.review@*",
        "urn:stoa:cap:vext.code.review@2.1.0"
      )
    ).toBe(true);
  });

  it("matches all-wildcard delete pattern", () => {
    expect(
      matchUrnPattern(
        "urn:stoa:cap:*.*.delete@*",
        "urn:stoa:cap:hubspot.contacts.delete@1.0.0"
      )
    ).toBe(true);
  });

  it("matches exact URN (no wildcards)", () => {
    expect(
      matchUrnPattern(
        "urn:stoa:cap:stripe.payments.charge@1.0.0",
        "urn:stoa:cap:stripe.payments.charge@1.0.0"
      )
    ).toBe(true);
  });

  it("matches medical wildcard", () => {
    expect(
      matchUrnPattern(
        "urn:stoa:cap:*.medical.*@*",
        "urn:stoa:cap:epic.medical.read@3.0.0"
      )
    ).toBe(true);
  });

  it("matches financial wildcard", () => {
    expect(
      matchUrnPattern(
        "urn:stoa:cap:*.financial.*@*",
        "urn:stoa:cap:plaid.financial.transfer@1.0.0"
      )
    ).toBe(true);
  });

  // Negative cases — should NOT match
  it("does not match different action", () => {
    expect(
      matchUrnPattern(
        "urn:stoa:cap:*.payments.charge@*",
        "urn:stoa:cap:stripe.email.send@1.0.0"
      )
    ).toBe(false);
  });

  it("does not match across segment boundary with single wildcard", () => {
    // * should NOT match 'payments.charge' (two segments)
    expect(
      matchUrnPattern(
        "urn:stoa:cap:*@*",
        "urn:stoa:cap:stripe.payments.charge@1.0.0"
      )
    ).toBe(false);
  });

  it("does not match wrong namespace prefix", () => {
    expect(
      matchUrnPattern(
        "urn:stoa:cap:*.payments.charge@*",
        "urn:OTHER:cap:stripe.payments.charge@1.0.0"
      )
    ).toBe(false);
  });

  it("does not match different resource segment", () => {
    expect(
      matchUrnPattern(
        "urn:stoa:cap:vext.code.review@*",
        "urn:stoa:cap:vext.billing.review@1.0.0"
      )
    ).toBe(false);
  });

  it("does not match different version exactly when no wildcard on version", () => {
    expect(
      matchUrnPattern(
        "urn:stoa:cap:stripe.payments.charge@1.0.0",
        "urn:stoa:cap:stripe.payments.charge@2.0.0"
      )
    ).toBe(false);
  });
});

describe("matchAnyPattern", () => {
  it("returns true when any pattern matches", () => {
    expect(
      matchAnyPattern(
        ["urn:stoa:cap:*.email.send@*", "urn:stoa:cap:*.payments.charge@*"],
        "urn:stoa:cap:sendgrid.payments.charge@1.0.0"
      )
    ).toBe(true);
  });

  it("returns false when no pattern matches", () => {
    expect(
      matchAnyPattern(
        ["urn:stoa:cap:*.email.send@*", "urn:stoa:cap:*.crm.read@*"],
        "urn:stoa:cap:stripe.payments.charge@1.0.0"
      )
    ).toBe(false);
  });

  it("returns false for empty pattern list", () => {
    expect(matchAnyPattern([], "urn:stoa:cap:stripe.payments.charge@1.0.0")).toBe(false);
  });
});

describe("parseCapUrn", () => {
  it("parses a well-formed cap URN", () => {
    const parsed = parseCapUrn("urn:stoa:cap:stripe.payments.charge@1.0.0");
    expect(parsed).toEqual({
      vendor: "stripe",
      resource: "payments",
      action: "charge",
      version: "1.0.0",
    });
  });

  it("parses vext code review URN", () => {
    const parsed = parseCapUrn("urn:stoa:cap:vext.code.review@2.1.0");
    expect(parsed).toEqual({
      vendor: "vext",
      resource: "code",
      action: "review",
      version: "2.1.0",
    });
  });

  it("returns null for a malformed URN", () => {
    expect(parseCapUrn("urn:stoa:cap:invalid")).toBeNull();
  });

  it("returns null for a non-cap URN", () => {
    expect(parseCapUrn("urn:stoa:res:hubspot.contact:84021")).toBeNull();
  });
});
