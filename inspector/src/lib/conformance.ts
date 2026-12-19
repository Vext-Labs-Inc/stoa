/**
 * Stoa Inspector — inline conformance tests (L0/L1 subset).
 *
 * Ships 4 inline tests that run in the browser against the connected endpoint:
 *   1. discovery.well-known-resolves (L0)
 *   2. discovery.schema-valid (L0)
 *   3. idempotency.declared (L1/L2 gate — checks declaration, not behavior)
 *   4. error-envelope.declared (L1)
 *
 * L2/L3/L4 tests require a live sandbox with real cap invocations;
 * those are delegated to the @stoa/conformance CLI.
 */

import type { CapabilityEntry, TestResult, ConformanceReport, ConformanceLevel } from "./types.js";
import { fetchDiscovery, hostRoot } from "./discovery.js";

async function fetchWithTimeout(url: string, ms: number): Promise<Response> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { signal: ctrl.signal });
  } finally {
    clearTimeout(t);
  }
}

// ---------------------------------------------------------------------------
// Test 1 + 2: Discovery
// ---------------------------------------------------------------------------

async function testDiscovery(
  endpointUrl: string,
  timeout: number
): Promise<TestResult[]> {
  const results: TestResult[] = [];
  const root = hostRoot(endpointUrl);
  const url = `${root}/.well-known/stoa.json`;

  // 1a — HTTP 200
  const t0 = Date.now();
  let doc: unknown = null;
  let httpStatus = 0;

  try {
    const res = await fetchWithTimeout(url, timeout);
    httpStatus = res.status;
    if (!res.ok) {
      results.push({
        test_id: "discovery.well-known-resolves",
        description: "GET /.well-known/stoa.json returns HTTP 200",
        spec_ref: "STOA.md §19.1 #1",
        level: "L0",
        status: "fail",
        note: `HTTP ${res.status}`,
        http_status: res.status,
        duration_ms: Date.now() - t0,
        capability_id: null,
      });
      return results;
    }
    doc = await res.json();
  } catch (err) {
    results.push({
      test_id: "discovery.well-known-resolves",
      description: "GET /.well-known/stoa.json returns HTTP 200",
      spec_ref: "STOA.md §19.1 #1",
      level: "L0",
      status: "fail",
      note: String(err),
      duration_ms: Date.now() - t0,
      capability_id: null,
    });
    return results;
  }

  results.push({
    test_id: "discovery.well-known-resolves",
    description: "GET /.well-known/stoa.json returns HTTP 200",
    spec_ref: "STOA.md §19.1 #1",
    level: "L0",
    status: "pass",
    http_status: httpStatus,
    duration_ms: Date.now() - t0,
    capability_id: null,
  });

  // 1b — schema valid
  const t1 = Date.now();
  const d = doc as Record<string, unknown>;
  const hasVendor = d && typeof d === "object" && "vendor" in d;
  const hasSpecVersion = d && "spec_version" in d;
  results.push({
    test_id: "discovery.schema-valid",
    description: "Discovery document has vendor and spec_version fields",
    spec_ref: "STOA.md §19.1 #1",
    level: "L0",
    status: hasVendor && hasSpecVersion ? "pass" : "fail",
    note:
      hasVendor && hasSpecVersion
        ? undefined
        : "Missing required fields: vendor, spec_version",
    duration_ms: Date.now() - t1,
    capability_id: null,
  });

  // 1c — spec_version format
  const t2 = Date.now();
  const sv = typeof d?.["spec_version"] === "string" ? d["spec_version"] : "";
  const svOk = /^stoa-\d+\.\d+$/.test(sv as string);
  results.push({
    test_id: "discovery.spec-version",
    description: "spec_version matches stoa-N.N format",
    spec_ref: "STOA.md §19.1 #1",
    level: "L0",
    status: svOk ? "pass" : "warn",
    note: svOk ? undefined : `Got "${sv}" — expected stoa-N.N`,
    duration_ms: Date.now() - t2,
    capability_id: null,
  });

  return results;
}

// ---------------------------------------------------------------------------
// Test 3: Idempotency declared
// ---------------------------------------------------------------------------

function testIdempotencyDeclared(
  caps: CapabilityEntry[]
): TestResult[] {
  const results: TestResult[] = [];
  const t0 = Date.now();

  const writeCaps = caps.filter(
    (c) => c.side_effects?.kind === "create" || c.side_effects?.kind === "update"
  );

  if (writeCaps.length === 0) {
    results.push({
      test_id: "idempotency.write-caps-exist",
      description: "At least one create/update cap declares idempotency",
      spec_ref: "STOA.md §19.1 #3",
      level: "L2",
      status: "skip",
      note: "No create/update capabilities found in manifest.",
      duration_ms: Date.now() - t0,
      capability_id: null,
    });
    return results;
  }

  for (const cap of writeCaps) {
    const t = Date.now();
    const declared = cap.side_effects?.idempotency;
    results.push({
      test_id: `idempotency.declared.${cap.id}`,
      description: `Cap "${cap.id}" declares an idempotency strategy`,
      spec_ref: "STOA.md §19.1 #3",
      level: "L2",
      status: declared && declared !== "none" ? "pass" : "warn",
      note:
        declared && declared !== "none"
          ? undefined
          : `Cap "${cap.id}" is a ${cap.side_effects?.kind ?? "write"} but declares idempotency="${declared ?? "none"}"`,
      duration_ms: Date.now() - t,
      capability_id: cap.id,
    });
  }

  return results;
}

// ---------------------------------------------------------------------------
// Test 4: Error envelope declared
// ---------------------------------------------------------------------------

function testErrorsDeclared(caps: CapabilityEntry[]): TestResult[] {
  const results: TestResult[] = [];

  for (const cap of caps) {
    const t0 = Date.now();
    const hasErrors = cap.errors && cap.errors.length > 0;
    results.push({
      test_id: `error-envelope.declared.${cap.id}`,
      description: `Cap "${cap.id}" declares at least one typed error with remediation`,
      spec_ref: "STOA.md §19.1 #2 / §7",
      level: "L1",
      status: hasErrors ? "pass" : "warn",
      note: hasErrors
        ? undefined
        : `Cap "${cap.id}" declares no typed errors — required for L1.`,
      duration_ms: Date.now() - t0,
      capability_id: cap.id,
    });
  }

  return results;
}

// ---------------------------------------------------------------------------
// Main: runInlineConformance
// ---------------------------------------------------------------------------

/**
 * Run the inline L0/L1 conformance suite against the connected endpoint.
 * Returns a ConformanceReport. Use the @stoa/conformance CLI for full L2-L4.
 */
export async function runInlineConformance(
  endpointUrl: string,
  caps: CapabilityEntry[],
  vendorName: string
): Promise<ConformanceReport> {
  const started = Date.now();

  const discoveryResults = await testDiscovery(endpointUrl, 10_000);
  const idempotencyResults = testIdempotencyDeclared(caps);
  const errorResults = testErrorsDeclared(caps);

  const allResults = [...discoveryResults, ...idempotencyResults, ...errorResults];

  const summary = {
    total: allResults.length,
    pass: allResults.filter((r) => r.status === "pass").length,
    fail: allResults.filter((r) => r.status === "fail").length,
    warn: allResults.filter((r) => r.status === "warn").length,
    skip: allResults.filter((r) => r.status === "skip").length,
  };

  // Determine highest achieved level.
  const l0Pass = discoveryResults.filter((r) => r.level === "L0" && r.status === "fail").length === 0;
  const l1Pass = l0Pass && errorResults.filter((r) => r.status === "fail").length === 0;
  let level: ConformanceLevel | null = null;
  if (l0Pass) level = "L0";
  if (l1Pass) level = "L1";

  return {
    target_url: endpointUrl,
    vendor_name: vendorName,
    tested_at: new Date().toISOString(),
    level,
    suite_results: allResults,
    summary,
    duration_ms: Date.now() - started,
  };
}
