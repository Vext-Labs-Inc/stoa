/**
 * @stoa/shield — URN glob pattern matching.
 *
 * Cap URNs follow the pattern:
 *   `urn:stoa:cap:<vendor>.<resource>.<action>@<version>`
 *
 * Policy rules use glob patterns with `*` wildcards:
 *   `urn:stoa:cap:*.payments.charge@*`
 *   `urn:stoa:cap:vext.code.*@*`
 *   `urn:stoa:cap:*.*.delete@*`
 *
 * The `*` wildcard matches any single path segment (no dots, no `@`).
 * It does NOT match across segment boundaries.
 */

/**
 * Returns true when `urn` matches the glob `pattern`.
 *
 * Rules:
 * - `*` matches any non-empty sequence of characters that does NOT contain
 *   `.` or `@` (i.e., a single segment in the URN structure).
 * - All other characters are matched literally.
 * - Matching is case-sensitive.
 *
 * @example
 * matchUrnPattern("urn:stoa:cap:*.payments.charge@*", "urn:stoa:cap:stripe.payments.charge@1.0.0") // true
 * matchUrnPattern("urn:stoa:cap:*.payments.charge@*", "urn:stoa:cap:stripe.email.send@1.0.0")     // false
 * matchUrnPattern("urn:stoa:cap:vext.code.review@*", "urn:stoa:cap:vext.code.review@2.1.0")      // true
 */
export function matchUrnPattern(pattern: string, urn: string): boolean {
  // Convert the glob pattern to a RegExp.
  // Escape all regex special chars except `*`, then replace `*` with a
  // segment-safe wildcard (no dots, no @).
  const regexSource = pattern
    .split("*")
    .map(escapeLiteralForRegex)
    .join("[^.@]+");

  const regex = new RegExp(`^${regexSource}$`);
  return regex.test(urn);
}

/** Escape all regex metacharacters in a literal string segment. */
function escapeLiteralForRegex(s: string): string {
  return s.replace(/[.+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Returns true when the given `urn` matches ANY of the provided `patterns`.
 * Short-circuits on first match.
 */
export function matchAnyPattern(patterns: string[], urn: string): boolean {
  for (const pattern of patterns) {
    if (matchUrnPattern(pattern, urn)) return true;
  }
  return false;
}

/**
 * Parse a cap URN into its structured components.
 *
 * @example
 * parseCapUrn("urn:stoa:cap:stripe.payments.charge@1.0.0")
 * // => { vendor: "stripe", resource: "payments", action: "charge", version: "1.0.0" }
 *
 * Returns null when the URN does not match the expected structure.
 */
export function parseCapUrn(urn: string): {
  vendor: string;
  resource: string;
  action: string;
  version: string;
} | null {
  // Expected: urn:stoa:cap:<vendor>.<resource>.<action>@<version>
  const match = /^urn:stoa:cap:([^.]+)\.([^.]+)\.([^@]+)@(.+)$/.exec(urn);
  if (!match) return null;
  const [, vendor, resource, action, version] = match;
  // Zod-style: all guaranteed non-null by the regex groups above.
  if (!vendor || !resource || !action || !version) return null;
  return { vendor, resource, action, version };
}
