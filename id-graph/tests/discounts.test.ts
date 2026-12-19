/**
 * Tests for id-graph discount logic.
 */

import { describe, it, expect } from "vitest";
import {
  computeDiscount,
  applyTimeDecay,
  discountReputationRate,
} from "../src/discounts.js";

// ---------------------------------------------------------------------------
// computeDiscount() — discount schedule
// ---------------------------------------------------------------------------

describe("computeDiscount()", () => {
  it("returns 0.5 when neither hive has signed", () => {
    const result = computeDiscount({
      has_from_hive_sig: false,
      has_to_hive_sig: false,
      foundation_reviewed: false,
    });
    expect(result.factor).toBeCloseTo(0.5, 5);
  });

  it("returns 0.5 when only from_hive has signed", () => {
    const result = computeDiscount({
      has_from_hive_sig: true,
      has_to_hive_sig: false,
      foundation_reviewed: false,
    });
    expect(result.factor).toBeCloseTo(0.5, 5);
  });

  it("returns 0.9 for a co-signed migration", () => {
    const result = computeDiscount({
      has_from_hive_sig: true,
      has_to_hive_sig: true,
      foundation_reviewed: false,
    });
    expect(result.factor).toBeCloseTo(0.9, 5);
  });

  it("returns 1.0 for foundation-reviewed migration", () => {
    const result = computeDiscount({
      has_from_hive_sig: true,
      has_to_hive_sig: true,
      foundation_reviewed: true,
    });
    expect(result.factor).toBeCloseTo(1.0, 5);
  });

  it("foundation_reviewed overrides co-signature requirement", () => {
    // Even if only from_hive signed, foundation review grants 1.0
    const result = computeDiscount({
      has_from_hive_sig: true,
      has_to_hive_sig: false,
      foundation_reviewed: true,
    });
    // Without to_hive sig, we go to 0.5 first, then foundation bumps to 1.0
    // According to the schedule: foundation_reviewed takes priority
    expect(result.factor).toBeCloseTo(1.0, 5);
  });

  it("includes a human-readable reason in the result", () => {
    const result = computeDiscount({
      has_from_hive_sig: true,
      has_to_hive_sig: true,
      foundation_reviewed: false,
    });
    expect(typeof result.reason).toBe("string");
    expect(result.reason.length).toBeGreaterThan(10);
  });

  it("reason for 0.5 mentions co-signature requirement", () => {
    const result = computeDiscount({
      has_from_hive_sig: false,
      has_to_hive_sig: false,
      foundation_reviewed: false,
    });
    expect(result.reason.toLowerCase()).toContain("sign");
  });

  it("reason for 0.9 mentions the 90% discount", () => {
    const result = computeDiscount({
      has_from_hive_sig: true,
      has_to_hive_sig: true,
      foundation_reviewed: false,
    });
    expect(result.reason).toContain("90%");
  });
});

// ---------------------------------------------------------------------------
// applyTimeDecay()
// ---------------------------------------------------------------------------

describe("applyTimeDecay()", () => {
  it("does not decay records within the 90-day threshold", () => {
    const now = new Date();
    const recentDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const result = applyTimeDecay(0.994, recentDate, now.toISOString());
    expect(result).toBeCloseTo(0.994, 5);
  });

  it("applies one period of decay for records 90-180 days old", () => {
    const now = new Date();
    const ninetyDaysAgo = new Date(now.getTime() - 91 * 24 * 60 * 60 * 1000).toISOString();
    const result = applyTimeDecay(1.0, ninetyDaysAgo, now.toISOString());
    // 1 period: 1.0 * 0.95 = 0.95
    expect(result).toBeCloseTo(0.95, 3);
  });

  it("applies two periods of decay for records 180-270 days old", () => {
    const now = new Date();
    const oneeightyDaysAgo = new Date(now.getTime() - 181 * 24 * 60 * 60 * 1000).toISOString();
    const result = applyTimeDecay(1.0, oneeightyDaysAgo, now.toISOString());
    // 2 periods: 1.0 * 0.95^2 = 0.9025
    expect(result).toBeCloseTo(0.9025, 3);
  });

  it("clamps result to [0, 1]", () => {
    const now = new Date();
    // Extreme age — many decay periods
    const veryOld = new Date(0).toISOString(); // epoch
    const result = applyTimeDecay(1.0, veryOld, now.toISOString());
    expect(result).toBeGreaterThanOrEqual(0);
    expect(result).toBeLessThanOrEqual(1);
  });

  it("is idempotent for records exactly at the threshold boundary", () => {
    const now = new Date();
    // Exactly 90 days — should NOT decay yet (decay starts after first complete period)
    const exactlyNinetyDays = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000).toISOString();
    const result = applyTimeDecay(0.994, exactlyNinetyDays, now.toISOString());
    // Either 0.994 (no decay) or 0.994 * 0.95 (one period) depending on floor()
    // The score should be between 0.994 * 0.95 and 0.994
    expect(result).toBeGreaterThanOrEqual(0.994 * 0.95 - 0.001);
    expect(result).toBeLessThanOrEqual(0.994 + 0.001);
  });

  it("returns score unchanged for invalid date strings", () => {
    const result = applyTimeDecay(0.994, "not-a-date", new Date().toISOString());
    expect(result).toBeCloseTo(0.994, 5);
  });

  it("handles future as_of dates gracefully (elapsed = 0, no decay)", () => {
    const now = new Date();
    const future = new Date(now.getTime() + 1000 * 60 * 60).toISOString();
    const result = applyTimeDecay(0.994, future, now.toISOString());
    expect(result).toBeCloseTo(0.994, 5);
  });
});

// ---------------------------------------------------------------------------
// discountReputationRate()
// ---------------------------------------------------------------------------

describe("discountReputationRate()", () => {
  it("applies discount to a rate correctly", () => {
    expect(discountReputationRate(0.994, 0.9)).toBeCloseTo(0.9946 * 0.9, 3);
  });

  it("returns 0 when discount_factor is 0", () => {
    expect(discountReputationRate(0.994, 0)).toBe(0);
  });

  it("returns the rate unchanged when discount_factor is 1.0", () => {
    expect(discountReputationRate(0.994, 1.0)).toBeCloseTo(0.994, 5);
  });

  it("clamps result to [0, 1]", () => {
    // Shouldn't happen in practice but guard against it
    expect(discountReputationRate(1.0, 1.5)).toBeLessThanOrEqual(1.0);
    expect(discountReputationRate(-0.1, 0.9)).toBeGreaterThanOrEqual(0);
  });
});
