/**
 * manifest.ts — Stoa capability manifest for @stoa/server-time.
 * Published at /.well-known/stoa.json (discovery + manifest combined at this scale).
 */

export const MANIFEST = {
  spec_version: "stoa-0.1",
  manifest_id: "stoa-server-time",
  manifest_version: "1.0.0",
  vendor: {
    name: "Stoa Reference Server — Time",
    homepage: "https://github.com/Vext-Labs-Inc/stoa",
    support_email: "juwel@vextlabs.ai",
    did: "did:web:stoa-time.vext.ai",
    verified: false,
  },
  capabilities: [
    {
      id: "time.now",
      urn: "urn:stoa:cap:time.now@1.0.0",
      summary: "Return the current time in ISO 8601, optionally in a given IANA timezone.",
      privacy_class: "PUBLIC",
      side_effects: {
        kind: "read",
        idempotency: "server-dedupe",
        destructive: false,
        requires_confirmation: false,
        rate_class: "read",
      },
      inputs: {
        timezone: { type: "string", description: "IANA timezone name (e.g. 'America/New_York'). Defaults to 'UTC'.", default: "UTC" },
      },
      outputs: {
        iso: { type: "string", description: "ISO 8601 timestamp in the requested timezone." },
        timezone: { type: "string" },
        unix_ms: { type: "integer", description: "Unix epoch milliseconds." },
        utc: { type: "string", description: "UTC ISO 8601 timestamp." },
      },
      errors: [
        { code: "validation_failed", remediation: "fix-input-and-retry" },
      ],
    },
    {
      id: "time.convert",
      urn: "urn:stoa:cap:time.convert@1.0.0",
      summary: "Convert an ISO 8601 timestamp from one IANA timezone to another.",
      privacy_class: "PUBLIC",
      side_effects: {
        kind: "read",
        idempotency: "server-dedupe",
        destructive: false,
        requires_confirmation: false,
        rate_class: "read",
      },
      inputs: {
        timestamp: { type: "string", description: "ISO 8601 timestamp to convert." },
        from_timezone: { type: "string", description: "Source IANA timezone. Defaults to 'UTC'.", default: "UTC" },
        to_timezone: { type: "string", description: "Target IANA timezone." },
      },
      outputs: {
        original: { type: "string" },
        from_timezone: { type: "string" },
        to_timezone: { type: "string" },
        converted: { type: "string", description: "ISO 8601 in the target timezone." },
        utc: { type: "string" },
        unix_ms: { type: "integer" },
      },
      errors: [
        { code: "validation_failed", remediation: "fix-input-and-retry" },
      ],
    },
    {
      id: "time.parse",
      urn: "urn:stoa:cap:time.parse@1.0.0",
      summary: "Parse a natural-language time expression ('tomorrow at 3pm in Tokyo', 'next Monday', 'in 2 hours') into ISO 8601. Supports relative, weekday, and explicit date patterns. Inline parser — no external deps.",
      privacy_class: "PUBLIC",
      side_effects: {
        kind: "read",
        idempotency: "server-dedupe",
        destructive: false,
        requires_confirmation: false,
        rate_class: "read",
      },
      inputs: {
        text: { type: "string", description: "Natural-language time expression." },
        timezone: { type: "string", description: "IANA timezone for interpretation. Defaults to 'UTC'.", default: "UTC" },
        reference_time: { type: "string", description: "ISO 8601 anchor for relative expressions. Defaults to server now." },
      },
      outputs: {
        text: { type: "string" },
        timezone: { type: "string" },
        iso: { type: "string", description: "Parsed ISO 8601 in the requested timezone." },
        unix_ms: { type: "integer" },
        utc: { type: "string" },
        confidence: { type: "string", enum: ["high", "medium", "low"] },
        interpretation: { type: "string", description: "Human-readable description of what was parsed." },
      },
      errors: [
        { code: "validation_failed", remediation: "fix-input-and-retry" },
        { code: "parse_failed", remediation: "use-explicit-ISO-8601-or-try-time.convert" },
      ],
    },
    {
      id: "time.duration",
      urn: "urn:stoa:cap:time.duration@1.0.0",
      summary: "Calculate the duration between two ISO 8601 timestamps. Returns ISO 8601 duration and a human-readable string.",
      privacy_class: "PUBLIC",
      side_effects: {
        kind: "read",
        idempotency: "server-dedupe",
        destructive: false,
        requires_confirmation: false,
        rate_class: "read",
      },
      inputs: {
        start: { type: "string", description: "ISO 8601 start timestamp." },
        end: { type: "string", description: "ISO 8601 end timestamp." },
      },
      outputs: {
        start: { type: "string" },
        end: { type: "string" },
        duration_ms: { type: "integer", description: "Duration in milliseconds (negative if end < start)." },
        duration_iso8601: { type: "string", description: "ISO 8601 duration string (e.g. P1DT4H)." },
        duration_human: { type: "string", description: "Human-readable duration (e.g. '2d 4h 12m')." },
        is_negative: { type: "boolean" },
      },
      errors: [
        { code: "validation_failed", remediation: "fix-input-and-retry" },
      ],
    },
    {
      id: "time.business_hours",
      urn: "urn:stoa:cap:time.business_hours@1.0.0",
      summary: "Given a duration in business hours and a starting timestamp, compute the ending timestamp, skipping non-business days and hours per config.",
      privacy_class: "PUBLIC",
      side_effects: {
        kind: "read",
        idempotency: "server-dedupe",
        destructive: false,
        requires_confirmation: false,
        rate_class: "read",
      },
      inputs: {
        start: { type: "string", description: "ISO 8601 starting timestamp." },
        duration_business_hours: { type: "number", description: "Duration in business hours to add. Must be >= 0." },
        config: {
          type: "object",
          description: "Business-hours configuration. Defaults to Mon-Fri 09:00-17:00 America/New_York.",
          properties: {
            timezone: { type: "string", description: "IANA timezone for business-hours computation." },
            weekdays: { type: "array", items: { type: "integer" }, description: "Active weekdays (0=Sun, 6=Sat). Default [1,2,3,4,5]." },
            day_start_hour: { type: "integer", description: "Hour the business day starts (0-23). Default 9." },
            day_start_minute: { type: "integer", description: "Minute the business day starts. Default 0." },
            day_end_hour: { type: "integer", description: "Hour the business day ends. Default 17." },
            day_end_minute: { type: "integer", description: "Minute the business day ends. Default 0." },
          },
        },
      },
      outputs: {
        start: { type: "string" },
        duration_business_hours: { type: "number" },
        end: { type: "string", description: "Ending timestamp in the config timezone." },
        end_utc: { type: "string", description: "Ending timestamp in UTC." },
        config: { type: "object", description: "Resolved config used for computation." },
      },
      errors: [
        { code: "validation_failed", remediation: "fix-input-and-retry" },
        { code: "internal_error", remediation: "retry" },
      ],
    },
  ],
  conformance: {
    level: "full",
    spec: "https://github.com/Vext-Labs-Inc/stoa-spec",
  },
  rate_limits: {
    default_qps: 100,
    burst: 400,
  },
};
