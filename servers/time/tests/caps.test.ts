/**
 * tests/caps.test.ts — Unit tests for @stoa/server-time capability handlers.
 */

import { describe, it, expect, beforeAll } from "vitest";
import {
  timeNow,
  timeConvert,
  timeParse,
  timeDuration,
  timeBusinessHours,
} from "../src/caps";

// Polyfill crypto.subtle for Node test environments
beforeAll(() => {
  if (typeof globalThis.crypto === "undefined") {
    const { webcrypto } = require("crypto");
    (globalThis as Record<string, unknown>).crypto = webcrypto;
  }
});

// ---------------------------------------------------------------------------
// time.now
// ---------------------------------------------------------------------------

describe("timeNow", () => {
  it("returns UTC time with no timezone arg", async () => {
    const result = await timeNow({});
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(typeof result.output["iso"]).toBe("string");
    expect(result.output["timezone"]).toBe("UTC");
    expect(typeof result.output["unix_ms"]).toBe("number");
  });

  it("returns time in America/Los_Angeles timezone", async () => {
    const result = await timeNow({ timezone: "America/Los_Angeles" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.output["timezone"]).toBe("America/Los_Angeles");
    const iso = result.output["iso"] as string;
    // Should have a timezone offset in the string
    expect(iso).toMatch(/[+-]\d{2}:\d{2}$/);
  });

  it("rejects invalid timezone", async () => {
    const result = await timeNow({ timezone: "Not/ATimezone" });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("validation_failed");
  });

  it("returns consistent unix_ms close to Date.now()", async () => {
    const before = Date.now();
    const result = await timeNow({});
    const after = Date.now();
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const unixMs = result.output["unix_ms"] as number;
    expect(unixMs).toBeGreaterThanOrEqual(before);
    expect(unixMs).toBeLessThanOrEqual(after + 100);
  });
});

// ---------------------------------------------------------------------------
// time.convert
// ---------------------------------------------------------------------------

describe("timeConvert", () => {
  it("converts UTC to Asia/Tokyo", async () => {
    const result = await timeConvert({
      timestamp: "2024-06-01T12:00:00Z",
      from_timezone: "UTC",
      to_timezone: "Asia/Tokyo",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // Tokyo is UTC+9
    const converted = result.output["converted"] as string;
    expect(converted).toMatch(/2024-06-01T21:00:00/);
  });

  it("returns validation_failed for missing to_timezone", async () => {
    const result = await timeConvert({ timestamp: "2024-01-01T00:00:00Z" });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("validation_failed");
  });

  it("returns validation_failed for invalid timestamp", async () => {
    const result = await timeConvert({ timestamp: "not-a-date", to_timezone: "UTC" });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("validation_failed");
  });
});

// ---------------------------------------------------------------------------
// time.parse
// ---------------------------------------------------------------------------

describe("timeParse", () => {
  const ref = "2024-03-15T10:00:00Z"; // a Friday

  it("parses 'tomorrow' relative to reference", async () => {
    const result = await timeParse({ text: "tomorrow", timezone: "UTC", reference_time: ref });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const iso = result.output["iso"] as string;
    expect(iso).toContain("2024-03-16");
    expect(result.output["confidence"]).toBe("high");
  });

  it("parses 'in 2 hours' relative to reference", async () => {
    const result = await timeParse({ text: "in 2 hours", timezone: "UTC", reference_time: ref });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const unixMs = result.output["unix_ms"] as number;
    const refMs = new Date(ref).getTime();
    expect(unixMs).toBe(refMs + 2 * 3600000);
  });

  it("parses 'next Monday' relative to a Friday", async () => {
    const result = await timeParse({ text: "next Monday", timezone: "UTC", reference_time: ref });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const iso = result.output["iso"] as string;
    expect(iso).toContain("2024-03-18"); // next Monday from Friday March 15
  });

  it("returns parse_failed for unrecognized text", async () => {
    const result = await timeParse({ text: "the day after the apocalypse", timezone: "UTC" });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("parse_failed");
  });

  it("parses explicit date 'January 15' relative to reference year", async () => {
    const result = await timeParse({ text: "January 15", timezone: "UTC", reference_time: ref });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const iso = result.output["iso"] as string;
    expect(iso).toContain("2024-01-15");
  });
});

// ---------------------------------------------------------------------------
// time.duration
// ---------------------------------------------------------------------------

describe("timeDuration", () => {
  it("calculates 2-day duration", async () => {
    const result = await timeDuration({
      start: "2024-01-01T00:00:00Z",
      end: "2024-01-03T00:00:00Z",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.output["duration_ms"]).toBe(172800000);
    expect(result.output["duration_iso8601"]).toBe("P2D");
    expect(result.output["duration_human"]).toBe("2d");
    expect(result.output["is_negative"]).toBe(false);
  });

  it("handles negative duration (end before start)", async () => {
    const result = await timeDuration({
      start: "2024-01-03T00:00:00Z",
      end: "2024-01-01T00:00:00Z",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.output["is_negative"]).toBe(true);
    const human = result.output["duration_human"] as string;
    expect(human).toMatch(/^-/);
  });

  it("returns validation_failed for invalid timestamps", async () => {
    const result = await timeDuration({ start: "not-a-date", end: "2024-01-01T00:00:00Z" });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("validation_failed");
  });

  it("formats mixed duration correctly", async () => {
    const result = await timeDuration({
      start: "2024-01-01T00:00:00Z",
      end: "2024-01-03T04:12:30Z",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const human = result.output["duration_human"] as string;
    expect(human).toMatch(/2d/);
    expect(human).toMatch(/4h/);
    expect(human).toMatch(/12m/);
  });
});

// ---------------------------------------------------------------------------
// time.business_hours
// ---------------------------------------------------------------------------

describe("timeBusinessHours", () => {
  it("adds 8 business hours starting Monday 9am (Mon-Fri 9-17 UTC)", async () => {
    const result = await timeBusinessHours({
      start: "2024-03-18T09:00:00Z", // Monday 9am UTC
      duration_business_hours: 8,
      config: {
        timezone: "UTC",
        weekdays: [1, 2, 3, 4, 5],
        day_start_hour: 9,
        day_start_minute: 0,
        day_end_hour: 17,
        day_end_minute: 0,
      },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // 8 hours from 9am = 5pm, same day
    const end = result.output["end"] as string;
    expect(end).toContain("2024-03-18");
    expect(end).toMatch(/17:00/);
  });

  it("rolls over weekend when adding hours across Friday", async () => {
    const result = await timeBusinessHours({
      start: "2024-03-15T15:00:00Z", // Friday 3pm UTC
      duration_business_hours: 4,
      config: {
        timezone: "UTC",
        weekdays: [1, 2, 3, 4, 5],
        day_start_hour: 9,
        day_start_minute: 0,
        day_end_hour: 17,
        day_end_minute: 0,
      },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // 2h left on Friday (15:00-17:00), then 2h Monday morning = 11:00
    const end = result.output["end"] as string;
    expect(end).toContain("2024-03-18"); // Monday
    expect(end).toMatch(/11:00/);
  });

  it("uses default Mon-Fri 9-17 New York config when config omitted", async () => {
    const result = await timeBusinessHours({
      start: "2024-03-18T14:00:00Z",
      duration_business_hours: 0,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.output["config"]).toBeDefined();
    const cfg = result.output["config"] as Record<string, unknown>;
    expect(cfg["timezone"]).toBe("America/New_York");
  });

  it("returns validation_failed for negative duration", async () => {
    const result = await timeBusinessHours({
      start: "2024-03-18T09:00:00Z",
      duration_business_hours: -1,
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("validation_failed");
  });
});
