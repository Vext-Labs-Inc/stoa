/**
 * caps.ts — Time capability handlers for @stoa/server-time.
 *
 * All computations are pure — no external deps. Timezone arithmetic uses the
 * Intl.DateTimeFormat API (available in V8/CF Workers). Natural-language
 * parsing is handled by a small inline parser covering the most common
 * patterns without any library dependency.
 *
 * Caps:
 *   urn:stoa:cap:time.now@1.0.0
 *   urn:stoa:cap:time.convert@1.0.0
 *   urn:stoa:cap:time.parse@1.0.0
 *   urn:stoa:cap:time.duration@1.0.0
 *   urn:stoa:cap:time.business_hours@1.0.0
 */

import { sha256Hex } from "./hash";

// ---------------------------------------------------------------------------
// Shared adapter result types
// ---------------------------------------------------------------------------

export interface AdapterSuccess {
  ok: true;
  output: Record<string, unknown>;
  inputHash: string;
  outputHash: string;
  cost?: { actual_cents: number; breakdown: Array<{ kind: string; amount_cents: number }> };
  side_effects?: Array<{ kind: string; when?: string; undo?: string; undo_args?: Record<string, unknown> }>;
  lineage?: { consumed_resources: string[]; produced_resource?: string };
}

export interface AdapterFailure {
  ok: false;
  error: {
    code: string;
    message: string;
    remediation: {
      hint: string;
      next_capability?: string;
      retry_after_ms: number | null;
      compose_hint: string | null;
    };
    details?: Record<string, unknown>;
  };
}

export type AdapterResult = AdapterSuccess | AdapterFailure;
export type AdapterFn = (input: Record<string, unknown>) => Promise<AdapterResult>;

// ---------------------------------------------------------------------------
// Error helpers
// ---------------------------------------------------------------------------

function validationFailed(msg: string): AdapterFailure {
  return {
    ok: false,
    error: {
      code: "validation_failed",
      message: msg,
      remediation: { hint: "fix-input-and-retry", retry_after_ms: null, compose_hint: null },
    },
  };
}

function internalError(msg: string): AdapterFailure {
  return {
    ok: false,
    error: {
      code: "internal_error",
      message: msg,
      remediation: { hint: "retry", retry_after_ms: 1000, compose_hint: null },
    },
  };
}

// ---------------------------------------------------------------------------
// Timezone helpers (Intl — no external deps)
// ---------------------------------------------------------------------------

/**
 * Returns the current UTC offset of a timezone in minutes.
 * e.g. "America/New_York" in EST => -300
 */
function tzOffsetMinutes(tz: string, date: Date): number {
  // Get the local time parts in the target timezone and compare to UTC
  const utcMs = date.getTime();
  const tzFormatter = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const parts = tzFormatter.formatToParts(date);
  const get = (type: string) => parseInt(parts.find((p) => p.type === type)?.value ?? "0", 10);
  const year = get("year");
  const month = get("month") - 1;
  const day = get("day");
  const hour = get("hour") % 24; // 24 from hour12:false can appear as 24
  const minute = get("minute");
  const second = get("second");
  const localMs = Date.UTC(year, month, day, hour, minute, second);
  return Math.round((localMs - utcMs) / 60000);
}

/**
 * Convert a Date to ISO 8601 string expressed in the given IANA timezone.
 * Format: 2024-01-15T09:30:00+05:30
 */
function dateToISOInTz(date: Date, tz: string): string {
  const offsetMin = tzOffsetMinutes(tz, date);
  const sign = offsetMin >= 0 ? "+" : "-";
  const absMin = Math.abs(offsetMin);
  const hh = String(Math.floor(absMin / 60)).padStart(2, "0");
  const mm = String(absMin % 60).padStart(2, "0");
  const offsetStr = `${sign}${hh}:${mm}`;

  const localMs = date.getTime() + offsetMin * 60000;
  const local = new Date(localMs);
  const pad = (n: number) => String(n).padStart(2, "0");
  const YYYY = local.getUTCFullYear();
  const MM = pad(local.getUTCMonth() + 1);
  const DD = pad(local.getUTCDate());
  const HH = pad(local.getUTCHours());
  const Min = pad(local.getUTCMinutes());
  const SS = pad(local.getUTCSeconds());
  return `${YYYY}-${MM}-${DD}T${HH}:${Min}:${SS}${offsetStr}`;
}

function isValidIANATz(tz: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Cap: time.now
// ---------------------------------------------------------------------------

export async function timeNow(input: Record<string, unknown>): Promise<AdapterResult> {
  const tz = (input["timezone"] as string | undefined) ?? "UTC";
  if (!isValidIANATz(tz)) {
    return validationFailed(`input.timezone is not a valid IANA timezone: ${tz}`);
  }
  const now = new Date();
  const iso = dateToISOInTz(now, tz);
  const output: Record<string, unknown> = {
    iso: iso,
    timezone: tz,
    unix_ms: now.getTime(),
    utc: now.toISOString(),
  };
  const inputHash = await sha256Hex(input);
  const outputHash = await sha256Hex(output);
  return {
    ok: true,
    output,
    inputHash,
    outputHash,
    cost: { actual_cents: 0, breakdown: [{ kind: "stoa.runtime", amount_cents: 0 }] },
    side_effects: [{ kind: "read" }],
  };
}

// ---------------------------------------------------------------------------
// Cap: time.convert
// ---------------------------------------------------------------------------

export async function timeConvert(input: Record<string, unknown>): Promise<AdapterResult> {
  const timestamp = input["timestamp"];
  const fromTz = (input["from_timezone"] as string | undefined) ?? "UTC";
  const toTz = input["to_timezone"];

  if (typeof timestamp !== "string" || !timestamp) {
    return validationFailed("input.timestamp must be a non-empty ISO 8601 string");
  }
  if (typeof toTz !== "string" || !toTz) {
    return validationFailed("input.to_timezone must be a non-empty IANA timezone string");
  }
  if (!isValidIANATz(fromTz)) {
    return validationFailed(`input.from_timezone is not a valid IANA timezone: ${fromTz}`);
  }
  if (!isValidIANATz(toTz)) {
    return validationFailed(`input.to_timezone is not a valid IANA timezone: ${toTz}`);
  }

  // Parse the timestamp. If it has no offset info, treat it as from_timezone local time.
  let date: Date;
  const hasOffset = /[+-]\d{2}:\d{2}$/.test(timestamp) || timestamp.endsWith("Z");
  if (hasOffset) {
    date = new Date(timestamp);
  } else {
    // Treat as local time in from_timezone: compute UTC equivalent
    const provisional = new Date(timestamp + "Z"); // treat as UTC first
    const offset = tzOffsetMinutes(fromTz, provisional);
    date = new Date(provisional.getTime() - offset * 60000);
  }

  if (isNaN(date.getTime())) {
    return validationFailed(`input.timestamp could not be parsed as ISO 8601: ${timestamp}`);
  }

  const converted = dateToISOInTz(date, toTz);
  const output: Record<string, unknown> = {
    original: timestamp,
    from_timezone: fromTz,
    to_timezone: toTz,
    converted: converted,
    utc: date.toISOString(),
    unix_ms: date.getTime(),
  };
  const inputHash = await sha256Hex(input);
  const outputHash = await sha256Hex(output);
  return {
    ok: true,
    output,
    inputHash,
    outputHash,
    cost: { actual_cents: 0, breakdown: [{ kind: "stoa.runtime", amount_cents: 0 }] },
    side_effects: [{ kind: "read" }],
  };
}

// ---------------------------------------------------------------------------
// Natural-language time parser — inline, no external deps
// ---------------------------------------------------------------------------

interface ParsedTime {
  iso: string;
  unix_ms: number;
  confidence: "high" | "medium" | "low";
  interpretation: string;
}

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTHS = [
  "january", "february", "march", "april", "may", "june",
  "july", "august", "september", "october", "november", "december",
];

function parseNaturalTime(text: string, referenceDate: Date, tz: string): ParsedTime | null {
  const s = text.trim().toLowerCase();

  // --- Relative: "now", "today", "tomorrow", "yesterday" ---
  if (s === "now") {
    return { iso: dateToISOInTz(referenceDate, tz), unix_ms: referenceDate.getTime(), confidence: "high", interpretation: "current moment" };
  }
  if (s === "today") {
    const d = new Date(referenceDate);
    d.setUTCHours(0, 0, 0, 0);
    return { iso: dateToISOInTz(d, tz), unix_ms: d.getTime(), confidence: "high", interpretation: "start of today" };
  }
  if (s === "tomorrow") {
    const d = new Date(referenceDate);
    d.setUTCDate(d.getUTCDate() + 1);
    d.setUTCHours(0, 0, 0, 0);
    return { iso: dateToISOInTz(d, tz), unix_ms: d.getTime(), confidence: "high", interpretation: "start of tomorrow" };
  }
  if (s === "yesterday") {
    const d = new Date(referenceDate);
    d.setUTCDate(d.getUTCDate() - 1);
    d.setUTCHours(0, 0, 0, 0);
    return { iso: dateToISOInTz(d, tz), unix_ms: d.getTime(), confidence: "high", interpretation: "start of yesterday" };
  }

  // --- "in N minutes/hours/days/weeks" ---
  const inMatch = s.match(/^in (\d+)\s*(minute|hour|day|week)s?$/);
  if (inMatch) {
    const n = parseInt(inMatch[1]!, 10);
    const unit = inMatch[2]!;
    const ms = n * ({ minute: 60000, hour: 3600000, day: 86400000, week: 604800000 } as Record<string, number>)[unit]!;
    const d = new Date(referenceDate.getTime() + ms);
    return { iso: dateToISOInTz(d, tz), unix_ms: d.getTime(), confidence: "high", interpretation: `${n} ${unit}(s) from now` };
  }

  // --- "N minutes/hours/days/weeks ago" ---
  const agoMatch = s.match(/^(\d+)\s*(minute|hour|day|week)s?\s+ago$/);
  if (agoMatch) {
    const n = parseInt(agoMatch[1]!, 10);
    const unit = agoMatch[2]!;
    const ms = n * ({ minute: 60000, hour: 3600000, day: 86400000, week: 604800000 } as Record<string, number>)[unit]!;
    const d = new Date(referenceDate.getTime() - ms);
    return { iso: dateToISOInTz(d, tz), unix_ms: d.getTime(), confidence: "high", interpretation: `${n} ${unit}(s) ago` };
  }

  // --- "next Monday" / "last Friday" ---
  const nextLastMatch = s.match(/^(next|last)\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday)$/);
  if (nextLastMatch) {
    const dir = nextLastMatch[1]!;
    const targetDay = WEEKDAYS.indexOf(nextLastMatch[2]!);
    const refDay = referenceDate.getUTCDay();
    let delta = targetDay - refDay;
    if (dir === "next") {
      if (delta <= 0) delta += 7;
    } else {
      if (delta >= 0) delta -= 7;
    }
    const d = new Date(referenceDate);
    d.setUTCDate(d.getUTCDate() + delta);
    d.setUTCHours(0, 0, 0, 0);
    return { iso: dateToISOInTz(d, tz), unix_ms: d.getTime(), confidence: "high", interpretation: `${dir} ${nextLastMatch[2]}` };
  }

  // --- "tomorrow at 3pm" / "today at 14:30" ---
  const atMatch = s.match(/^(today|tomorrow|yesterday)\s+at\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/);
  if (atMatch) {
    const base = atMatch[1]!;
    let hour = parseInt(atMatch[2]!, 10);
    const minute = atMatch[3] ? parseInt(atMatch[3], 10) : 0;
    const meridiem = atMatch[4];
    if (meridiem === "pm" && hour < 12) hour += 12;
    if (meridiem === "am" && hour === 12) hour = 0;
    const d = new Date(referenceDate);
    if (base === "tomorrow") d.setUTCDate(d.getUTCDate() + 1);
    if (base === "yesterday") d.setUTCDate(d.getUTCDate() - 1);
    // Adjust for timezone: set the hour in the target tz
    const offsetMin = tzOffsetMinutes(tz, d);
    d.setUTCHours(hour - Math.floor(offsetMin / 60), minute - (offsetMin % 60), 0, 0);
    return { iso: dateToISOInTz(d, tz), unix_ms: d.getTime(), confidence: "high", interpretation: `${base} at ${hour}:${String(minute).padStart(2, "0")}` };
  }

  // --- "January 15" / "15 January" / "Jan 15, 2024" ---
  const monthDayMatch = s.match(/^([a-z]+)\s+(\d{1,2})(?:,?\s*(\d{4}))?$/) ??
                        s.match(/^(\d{1,2})\s+([a-z]+)(?:,?\s*(\d{4}))?$/);
  if (monthDayMatch) {
    // Detect order
    let monthStr: string, dayStr: string, yearStr: string | undefined;
    if (/^\d/.test(monthDayMatch[1]!)) {
      dayStr = monthDayMatch[1]!;
      monthStr = monthDayMatch[2]!;
      yearStr = monthDayMatch[3];
    } else {
      monthStr = monthDayMatch[1]!;
      dayStr = monthDayMatch[2]!;
      yearStr = monthDayMatch[3];
    }
    const monthIdx = MONTHS.findIndex((m) => m.startsWith(monthStr.slice(0, 3)));
    if (monthIdx >= 0) {
      const day = parseInt(dayStr, 10);
      const year = yearStr ? parseInt(yearStr, 10) : referenceDate.getUTCFullYear();
      const d = new Date(Date.UTC(year, monthIdx, day, 0, 0, 0));
      if (!isNaN(d.getTime())) {
        return { iso: dateToISOInTz(d, tz), unix_ms: d.getTime(), confidence: "high", interpretation: `${monthStr} ${day}, ${year}` };
      }
    }
  }

  // --- "next Monday at 3pm" ---
  const nextDayAt = s.match(/^(next|last)\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\s+at\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/);
  if (nextDayAt) {
    const dir = nextDayAt[1]!;
    const targetDay = WEEKDAYS.indexOf(nextDayAt[2]!);
    const refDay = referenceDate.getUTCDay();
    let delta = targetDay - refDay;
    if (dir === "next") { if (delta <= 0) delta += 7; }
    else { if (delta >= 0) delta -= 7; }
    let hour = parseInt(nextDayAt[3]!, 10);
    const minute = nextDayAt[4] ? parseInt(nextDayAt[4], 10) : 0;
    const meridiem = nextDayAt[5];
    if (meridiem === "pm" && hour < 12) hour += 12;
    if (meridiem === "am" && hour === 12) hour = 0;
    const d = new Date(referenceDate);
    d.setUTCDate(d.getUTCDate() + delta);
    const offsetMin = tzOffsetMinutes(tz, d);
    d.setUTCHours(hour - Math.floor(offsetMin / 60), minute - (offsetMin % 60), 0, 0);
    return { iso: dateToISOInTz(d, tz), unix_ms: d.getTime(), confidence: "medium", interpretation: `${dir} ${nextDayAt[2]} at ${hour}:${String(minute).padStart(2, "0")}` };
  }

  return null;
}

// ---------------------------------------------------------------------------
// Cap: time.parse
// ---------------------------------------------------------------------------

export async function timeParse(input: Record<string, unknown>): Promise<AdapterResult> {
  const text = input["text"];
  const tz = (input["timezone"] as string | undefined) ?? "UTC";
  const referenceIso = (input["reference_time"] as string | undefined);

  if (typeof text !== "string" || !text.trim()) {
    return validationFailed("input.text must be a non-empty string");
  }
  if (!isValidIANATz(tz)) {
    return validationFailed(`input.timezone is not a valid IANA timezone: ${tz}`);
  }

  let referenceDate: Date;
  if (referenceIso) {
    referenceDate = new Date(referenceIso);
    if (isNaN(referenceDate.getTime())) {
      return validationFailed(`input.reference_time could not be parsed: ${referenceIso}`);
    }
  } else {
    referenceDate = new Date();
  }

  const parsed = parseNaturalTime(text, referenceDate, tz);
  if (!parsed) {
    return {
      ok: false,
      error: {
        code: "parse_failed",
        message: `Could not parse natural-language time expression: "${text}"`,
        remediation: {
          hint: "use-explicit-ISO-8601-or-try-time.convert",
          next_capability: "urn:stoa:cap:time.convert@1.0.0",
          retry_after_ms: null,
          compose_hint: "Provide an explicit ISO 8601 timestamp instead",
        },
      },
    };
  }

  const output: Record<string, unknown> = {
    text,
    timezone: tz,
    iso: parsed.iso,
    unix_ms: parsed.unix_ms,
    utc: new Date(parsed.unix_ms).toISOString(),
    confidence: parsed.confidence,
    interpretation: parsed.interpretation,
  };
  const inputHash = await sha256Hex(input);
  const outputHash = await sha256Hex(output);
  return {
    ok: true,
    output,
    inputHash,
    outputHash,
    cost: { actual_cents: 0, breakdown: [{ kind: "stoa.runtime", amount_cents: 0 }] },
    side_effects: [{ kind: "read" }],
  };
}

// ---------------------------------------------------------------------------
// Cap: time.duration
// ---------------------------------------------------------------------------

function formatDuration(ms: number): { iso8601: string; human: string } {
  const totalSec = Math.floor(Math.abs(ms) / 1000);
  const sign = ms < 0 ? "-" : "";
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;

  // ISO 8601 duration: P1DT2H3M4S
  let iso = `${sign}P`;
  if (days) iso += `${days}D`;
  if (hours || minutes || seconds) {
    iso += "T";
    if (hours) iso += `${hours}H`;
    if (minutes) iso += `${minutes}M`;
    if (seconds) iso += `${seconds}S`;
  }
  if (iso === `${sign}P`) iso = `${sign}PT0S`;

  // Human string
  const parts: string[] = [];
  if (days) parts.push(`${days}d`);
  if (hours) parts.push(`${hours}h`);
  if (minutes) parts.push(`${minutes}m`);
  if (seconds || parts.length === 0) parts.push(`${seconds}s`);
  const human = `${sign}${parts.join(" ")}`;

  return { iso8601: iso, human };
}

export async function timeDuration(input: Record<string, unknown>): Promise<AdapterResult> {
  const startStr = input["start"];
  const endStr = input["end"];

  if (typeof startStr !== "string" || !startStr) {
    return validationFailed("input.start must be a non-empty ISO 8601 string");
  }
  if (typeof endStr !== "string" || !endStr) {
    return validationFailed("input.end must be a non-empty ISO 8601 string");
  }

  const start = new Date(startStr);
  const end = new Date(endStr);
  if (isNaN(start.getTime())) return validationFailed(`input.start is not a valid ISO 8601 timestamp: ${startStr}`);
  if (isNaN(end.getTime())) return validationFailed(`input.end is not a valid ISO 8601 timestamp: ${endStr}`);

  const diffMs = end.getTime() - start.getTime();
  const { iso8601, human } = formatDuration(diffMs);

  const output: Record<string, unknown> = {
    start: startStr,
    end: endStr,
    duration_ms: diffMs,
    duration_iso8601: iso8601,
    duration_human: human,
    is_negative: diffMs < 0,
  };
  const inputHash = await sha256Hex(input);
  const outputHash = await sha256Hex(output);
  return {
    ok: true,
    output,
    inputHash,
    outputHash,
    cost: { actual_cents: 0, breakdown: [{ kind: "stoa.runtime", amount_cents: 0 }] },
    side_effects: [{ kind: "read" }],
  };
}

// ---------------------------------------------------------------------------
// Cap: time.business_hours
// ---------------------------------------------------------------------------

interface BizConfig {
  timezone: string;
  weekdays: number[]; // 0=Sun, 1=Mon, ..., 6=Sat
  day_start_hour: number; // 0-23
  day_start_minute: number; // 0-59
  day_end_hour: number;
  day_end_minute: number;
}

function defaultBizConfig(): BizConfig {
  return {
    timezone: "America/New_York",
    weekdays: [1, 2, 3, 4, 5],
    day_start_hour: 9,
    day_start_minute: 0,
    day_end_hour: 17,
    day_end_minute: 0,
  };
}

function parseBizConfig(raw: unknown): BizConfig | string {
  if (raw === undefined || raw === null) return defaultBizConfig();
  if (typeof raw !== "object" || Array.isArray(raw)) return "business_hours_config must be an object";
  const obj = raw as Record<string, unknown>;
  const cfg = defaultBizConfig();
  if (obj["timezone"] !== undefined) {
    if (typeof obj["timezone"] !== "string") return "business_hours_config.timezone must be a string";
    cfg.timezone = obj["timezone"];
  }
  if (obj["weekdays"] !== undefined) {
    if (!Array.isArray(obj["weekdays"])) return "business_hours_config.weekdays must be an array";
    cfg.weekdays = (obj["weekdays"] as unknown[]).map((d) => Number(d));
  }
  if (obj["day_start_hour"] !== undefined) cfg.day_start_hour = Number(obj["day_start_hour"]);
  if (obj["day_start_minute"] !== undefined) cfg.day_start_minute = Number(obj["day_start_minute"]);
  if (obj["day_end_hour"] !== undefined) cfg.day_end_hour = Number(obj["day_end_hour"]);
  if (obj["day_end_minute"] !== undefined) cfg.day_end_minute = Number(obj["day_end_minute"]);
  return cfg;
}

/**
 * Add N business hours to a starting date using the supplied config.
 * Returns the resulting Date.
 */
function addBusinessHours(start: Date, hours: number, cfg: BizConfig): Date {
  if (hours < 0) throw new Error("hours must be non-negative");
  const dayStartMin = cfg.day_start_hour * 60 + cfg.day_start_minute;
  const dayEndMin = cfg.day_end_hour * 60 + cfg.day_end_minute;
  const bizMinPerDay = dayEndMin - dayStartMin;
  if (bizMinPerDay <= 0) throw new Error("day_end must be after day_start");

  let cursor = new Date(start.getTime());
  let remainingMin = Math.round(hours * 60);

  // If start is outside business hours, snap forward to next open moment
  const snapToOpen = (d: Date): Date => {
    let attempts = 0;
    while (attempts++ < 30) {
      const offsetMin = tzOffsetMinutes(cfg.timezone, d);
      const localMs = d.getTime() + offsetMin * 60000;
      const localDate = new Date(localMs);
      const dow = localDate.getUTCDay();
      const timeMin = localDate.getUTCHours() * 60 + localDate.getUTCMinutes();
      if (!cfg.weekdays.includes(dow) || timeMin < dayStartMin) {
        // Not open — move to next day start
        localDate.setUTCDate(localDate.getUTCDate() + 1);
        localDate.setUTCHours(cfg.day_start_hour, cfg.day_start_minute, 0, 0);
        const newMs = localDate.getTime() - tzOffsetMinutes(cfg.timezone, localDate) * 60000;
        d = new Date(newMs);
      } else if (timeMin >= dayEndMin) {
        // Past end of day — move to next day start
        localDate.setUTCDate(localDate.getUTCDate() + 1);
        localDate.setUTCHours(cfg.day_start_hour, cfg.day_start_minute, 0, 0);
        const newMs = localDate.getTime() - tzOffsetMinutes(cfg.timezone, localDate) * 60000;
        d = new Date(newMs);
      } else {
        break;
      }
    }
    return d;
  };

  cursor = snapToOpen(cursor);

  while (remainingMin > 0) {
    const offsetMin = tzOffsetMinutes(cfg.timezone, cursor);
    const localMs = cursor.getTime() + offsetMin * 60000;
    const localDate = new Date(localMs);
    const timeMin = localDate.getUTCHours() * 60 + localDate.getUTCMinutes();
    const minutesUntilEod = dayEndMin - timeMin;
    if (remainingMin <= minutesUntilEod) {
      cursor = new Date(cursor.getTime() + remainingMin * 60000);
      remainingMin = 0;
    } else {
      remainingMin -= minutesUntilEod;
      // Move to next business day start
      localDate.setUTCDate(localDate.getUTCDate() + 1);
      localDate.setUTCHours(cfg.day_start_hour, cfg.day_start_minute, 0, 0);
      const newMs = localDate.getTime() - tzOffsetMinutes(cfg.timezone, localDate) * 60000;
      cursor = snapToOpen(new Date(newMs));
    }
  }

  return cursor;
}

export async function timeBusinessHours(input: Record<string, unknown>): Promise<AdapterResult> {
  const startStr = input["start"];
  const durationHours = input["duration_business_hours"];
  const rawConfig = input["config"];

  if (typeof startStr !== "string" || !startStr) {
    return validationFailed("input.start must be a non-empty ISO 8601 string");
  }
  if (typeof durationHours !== "number" || durationHours < 0) {
    return validationFailed("input.duration_business_hours must be a non-negative number");
  }

  const start = new Date(startStr);
  if (isNaN(start.getTime())) return validationFailed(`input.start is not a valid ISO 8601 timestamp: ${startStr}`);

  const cfgOrError = parseBizConfig(rawConfig);
  if (typeof cfgOrError === "string") return validationFailed(cfgOrError);
  const cfg = cfgOrError;

  if (!isValidIANATz(cfg.timezone)) return validationFailed(`config.timezone is not a valid IANA timezone: ${cfg.timezone}`);

  let end: Date;
  try {
    end = addBusinessHours(start, durationHours, cfg);
  } catch (e) {
    return internalError(`Business hours calculation failed: ${(e as Error).message}`);
  }

  const output: Record<string, unknown> = {
    start: startStr,
    duration_business_hours: durationHours,
    end: dateToISOInTz(end, cfg.timezone),
    end_utc: end.toISOString(),
    config: {
      timezone: cfg.timezone,
      weekdays: cfg.weekdays,
      day_start: `${String(cfg.day_start_hour).padStart(2, "0")}:${String(cfg.day_start_minute).padStart(2, "0")}`,
      day_end: `${String(cfg.day_end_hour).padStart(2, "0")}:${String(cfg.day_end_minute).padStart(2, "0")}`,
    },
  };
  const inputHash = await sha256Hex(input);
  const outputHash = await sha256Hex(output);
  return {
    ok: true,
    output,
    inputHash,
    outputHash,
    cost: { actual_cents: 0, breakdown: [{ kind: "stoa.runtime", amount_cents: 0 }] },
    side_effects: [{ kind: "read" }],
  };
}

// ---------------------------------------------------------------------------
// Cap registry
// ---------------------------------------------------------------------------

export const CAP_HANDLERS: Record<string, AdapterFn> = {
  "urn:stoa:cap:time.now@1.0.0": timeNow,
  "urn:stoa:cap:time.convert@1.0.0": timeConvert,
  "urn:stoa:cap:time.parse@1.0.0": timeParse,
  "urn:stoa:cap:time.duration@1.0.0": timeDuration,
  "urn:stoa:cap:time.business_hours@1.0.0": timeBusinessHours,
};

export function lookupCap(capUrn: string): AdapterFn | null {
  if (CAP_HANDLERS[capUrn]) return CAP_HANDLERS[capUrn] ?? null;
  const base = capUrn.replace(/@[^@]+$/, "");
  return CAP_HANDLERS[base] ?? null;
}

export function listCaps(): string[] {
  return Object.keys(CAP_HANDLERS);
}
