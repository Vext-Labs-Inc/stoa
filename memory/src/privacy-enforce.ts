/**
 * Stoa Memory — privacy class enforcement.
 *
 * Prevents memory writes when:
 * 1. The `value_class` is not covered by the consent's `privacy_classes`.
 * 2. The write would cross a geographic zone boundary (e.g. EU PII written to
 *    a US-only store).
 *
 * This module is the last guard before a write hits the store. It is called
 * by write() in api.ts after consent has been verified. Having it as a
 * separate module makes it easy to audit and replace with a more sophisticated
 * policy engine in production.
 */

// ---------------------------------------------------------------------------
// Zone registry
// ---------------------------------------------------------------------------

/**
 * Privacy zones control where data can be replicated.
 * A store declares its zone; writes of EU-restricted classes are blocked
 * on US-only stores.
 *
 * In production this would come from the store's metadata or a policy config.
 */
export type PrivacyZone = "EU" | "US" | "APAC" | "GLOBAL";

/**
 * Which zones each privacy class restricts replication to.
 * Classes not in this map are zone-unrestricted.
 */
const ZONE_RESTRICTIONS: Record<string, PrivacyZone[]> = {
  "PII.email": ["EU", "GLOBAL"],
  "PII.name": ["EU", "GLOBAL"],
  "PII.phone": ["EU", "GLOBAL"],
  "PII.address": ["EU", "GLOBAL"],
  "PII.biometric": ["EU", "GLOBAL"],
  FINANCIAL: ["US", "EU", "GLOBAL"],
};

// ---------------------------------------------------------------------------
// Enforcement result
// ---------------------------------------------------------------------------

export interface EnforcementResult {
  allowed: boolean;
  reason?: string;
}

// ---------------------------------------------------------------------------
// Main enforcement function
// ---------------------------------------------------------------------------

/**
 * Enforce privacy rules before a memory write.
 *
 * @param value_class      - The privacy class of the value being written
 * @param consent_classes  - The privacy classes granted by the consent record
 * @param store_zone       - The geographic zone of the target memory store
 * @returns EnforcementResult — allowed or refused with reason
 */
export function enforcePrivacy(
  value_class: string,
  consent_classes: string[],
  store_zone: PrivacyZone
): EnforcementResult {
  // 1. Check that the value_class is covered by consent_classes
  if (!_classIsCovered(value_class, consent_classes)) {
    return {
      allowed: false,
      reason:
        `Privacy class "${value_class}" is not covered by the consent's ` +
        `granted classes: [${consent_classes.join(", ")}]. ` +
        `Update the consent to include "${value_class}" or a parent class.`,
    };
  }

  // 2. Check zone restrictions
  const allowedZones = _allowedZones(value_class);
  if (allowedZones !== null && !allowedZones.includes(store_zone)) {
    return {
      allowed: false,
      reason:
        `Privacy class "${value_class}" is restricted to zones: [${allowedZones.join(", ")}]. ` +
        `The target store is in zone "${store_zone}". ` +
        `Use a store in an allowed zone or a less restrictive value_class.`,
    };
  }

  return { allowed: true };
}

/**
 * Enforce privacy on a read operation.
 *
 * Reads are more permissive than writes: we only check that the requested
 * privacy class is covered by the consent. Zone restrictions do not apply
 * to reads — if the data is already stored, the agent is allowed to read it
 * if it has consent.
 *
 * @param value_class     - The privacy class of the entries being queried
 * @param consent_classes - The privacy classes granted by the consent record
 */
export function enforcePrivacyRead(
  value_class: string,
  consent_classes: string[]
): EnforcementResult {
  if (!_classIsCovered(value_class, consent_classes)) {
    return {
      allowed: false,
      reason:
        `Read refused: privacy class "${value_class}" not in consent ` +
        `[${consent_classes.join(", ")}].`,
    };
  }
  return { allowed: true };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Check whether a value_class is covered by the granted list.
 * Matching rules (ordered, first match wins):
 * 1. Exact match: "PII.email" === "PII.email"
 * 2. Glob match: "PII.*" covers "PII.email"
 * 3. Wildcard: "*" covers everything
 */
function _classIsCovered(value_class: string, granted: string[]): boolean {
  for (const g of granted) {
    if (g === "*") return true;
    if (g.endsWith(".*")) {
      const prefix = g.slice(0, -2);
      if (value_class === prefix || value_class.startsWith(`${prefix}.`)) {
        return true;
      }
    }
    if (g === value_class) return true;
  }
  return false;
}

/**
 * Return the allowed zones for a privacy class, or null if unrestricted.
 * Checks exact match first, then parent classes.
 */
function _allowedZones(value_class: string): PrivacyZone[] | null {
  // Exact match
  if (value_class in ZONE_RESTRICTIONS) {
    return ZONE_RESTRICTIONS[value_class] ?? null;
  }

  // Parent match: "PII.email.hash" → check "PII.email", "PII"
  const parts = value_class.split(".");
  for (let i = parts.length - 1; i >= 1; i--) {
    const parent = parts.slice(0, i).join(".");
    if (parent in ZONE_RESTRICTIONS) {
      return ZONE_RESTRICTIONS[parent] ?? null;
    }
  }

  return null; // unrestricted
}
