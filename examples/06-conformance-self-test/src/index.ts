/**
 * 06-conformance-self-test — server that runs the conformance suite against
 * itself on every boot.
 *
 * Useful for CI: a vendor runs `npm test` and immediately sees their L0-L4
 * conformance score. If they're not at the target level, the process exits 1.
 *
 * What this demos:
 *   - createStoaServer() from ./lib/stoa-server.ts — a minimal conformant server
 *   - runConformanceSuite() from @stoa/conformance — the full L0-L4 test suite
 *   - emitReportJson() — serialize the report to JSON for CI artifacts
 *   - printReportSummary() — pretty-print for the terminal
 *   - Three test scenarios: passing (L2), broken discovery (L0 fail), omit side-effects (L1 fail)
 *
 * Run:  npm start         (shows all scenarios)
 *       npm test          (CI mode — exits 1 if not at expected level)
 */

import { writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import {
  runConformanceSuite,
  emitReportJson,
  printReportSummary,
  type ConformanceReport,
} from "@stoa/conformance";
import { createStoaServer } from "../lib/stoa-server.js";

// ---------------------------------------------------------------------------
// CLI options
// ---------------------------------------------------------------------------

const { values } = parseArgs({
  args: process.argv.slice(2),
  options: {
    ci: { type: "boolean", default: false },
    level: { type: "string", default: "L2" },
    "save-report": { type: "boolean", default: false },
    scenario: { type: "string", default: "all" },
    timeout: { type: "string", default: "15000" },
    help: { type: "boolean", default: false },
  },
});

if (values["help"]) {
  console.log(`
stoa-conformance-self-test

Usage:
  npm start                         Run all 3 scenarios (passing + 2 failure demos)
  npm test                          CI mode — runs passing scenario, exits 1 if not L2

Options:
  --ci                 Exit 1 if server does not reach the target conformance level
  --level <L>          Target level for CI check (L0-L4, default: L2)
  --scenario <name>    Run one scenario: passing | broken-discovery | omit-side-effects
  --save-report        Save JSON report to ./reports/
  --timeout <ms>       Per-test timeout (default: 15000)
  --help               Show this help
`);
  process.exit(0);
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const LEVEL_ORDER = ["L0", "L1", "L2", "L3", "L4"] as const;
type ConformanceLevel = (typeof LEVEL_ORDER)[number];

function levelAtLeast(achieved: string | null, target: string): boolean {
  if (!achieved) return false;
  return LEVEL_ORDER.indexOf(achieved as ConformanceLevel) >= LEVEL_ORDER.indexOf(target as ConformanceLevel);
}

async function runScenario(
  name: string,
  description: string,
  opts: {
    breakDiscovery?: boolean;
    omitSideEffects?: boolean;
    breakErrorEnvelope?: boolean;
  },
  port: number,
  timeoutMs: number,
  saveReport: boolean
): Promise<ConformanceReport> {
  console.log(`\n${"=".repeat(60)}`);
  console.log(`Scenario: ${name}`);
  console.log(`  ${description}`);
  console.log("=".repeat(60));

  // Start the server
  const serverInstance = await createStoaServer({ port, ...opts });
  console.log(`  Server started at ${serverInstance.baseUrl}`);

  let report: ConformanceReport;
  try {
    console.log(`  Running conformance suite (timeout: ${timeoutMs}ms per test)...`);
    report = await runConformanceSuite(serverInstance.baseUrl, {
      timeout_ms: timeoutMs,
    });
  } finally {
    await serverInstance.close();
  }

  // Print summary
  printReportSummary(report);

  // Save JSON report if requested
  if (saveReport) {
    mkdirSync(resolve("reports"), { recursive: true });
    const filename = `reports/conformance-${name}-${new Date().toISOString().slice(0, 19).replace(/:/g, "-")}.json`;
    writeFileSync(resolve(filename), emitReportJson(report), "utf-8");
    console.log(`\n  Report saved to: ${filename}`);
  }

  return report;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  const ci = values["ci"] as boolean;
  const targetLevel = (values["level"] as string).toUpperCase();
  const scenario = values["scenario"] as string;
  const saveReport = values["save-report"] as boolean;
  const timeoutMs = parseInt(values["timeout"] as string, 10);

  console.log("Stoa Conformance Self-Test");
  console.log(`  Target level : ${targetLevel}`);
  console.log(`  CI mode      : ${ci}`);
  console.log(`  Timeout      : ${timeoutMs}ms per test`);

  const reports: ConformanceReport[] = [];

  // -------------------------------------------------------------------------
  // Scenario 1: Passing server (should achieve L2)
  //
  // Full discovery doc, typed I/O with side_effects declared, typed error
  // envelopes with remediation hints, server-dedupe idempotency.
  // -------------------------------------------------------------------------

  if (scenario === "all" || scenario === "passing") {
    const report = await runScenario(
      "passing",
      "Full L2-conformant server. Expected: passes L0, L1, L2.",
      {},
      8800,
      timeoutMs,
      saveReport
    );
    reports.push(report);

    if (ci) {
      if (!levelAtLeast(report.level, targetLevel)) {
        console.error(
          `\nCI FAILED: Server achieved ${report.level ?? "null"}, expected ${targetLevel}+`
        );
        process.exit(1);
      }
      console.log(
        `\nCI PASSED: Server achieved ${report.level} (target: ${targetLevel}+)`
      );
      // In CI mode with --scenario passing, exit after first scenario
      if (scenario === "passing") process.exit(0);
    }
  }

  // -------------------------------------------------------------------------
  // Scenario 2: Broken discovery (should fail L0)
  //
  // The discovery document at /.well-known/stoa.json returns an invalid shape.
  // The conformance suite should detect this and report an L0 failure.
  // This simulates a vendor who misconfigured their discovery doc.
  // -------------------------------------------------------------------------

  if (scenario === "all" || scenario === "broken-discovery") {
    const report = await runScenario(
      "broken-discovery",
      "Discovery doc returns invalid shape. Expected: fails L0.",
      { breakDiscovery: true },
      8801,
      timeoutMs,
      saveReport
    );
    reports.push(report);
    console.log(
      `  Achieved level: ${report.level ?? "null"} (expected: null or L0 fail)`
    );
  }

  // -------------------------------------------------------------------------
  // Scenario 3: Missing side_effects (should fail L1)
  //
  // The capability manifest omits the side_effects annotation. L1 (Typed)
  // requires side_effects to be declared. This tests that the conformance
  // suite correctly gates on per-capability L1 requirements.
  // -------------------------------------------------------------------------

  if (scenario === "all" || scenario === "omit-side-effects") {
    const report = await runScenario(
      "omit-side-effects",
      "Capability manifest omits side_effects. Expected: passes L0, fails L1.",
      { omitSideEffects: true },
      8802,
      timeoutMs,
      saveReport
    );
    reports.push(report);
    console.log(
      `  Achieved level: ${report.level ?? "null"} (expected: L0 only, not L1)`
    );
  }

  // -------------------------------------------------------------------------
  // Summary across all scenarios
  // -------------------------------------------------------------------------

  if (scenario === "all" && reports.length > 1) {
    console.log(`\n${"=".repeat(60)}`);
    console.log("Cross-scenario summary:");
    console.log("=".repeat(60));

    const scenarioNames = ["passing", "broken-discovery", "omit-side-effects"];
    for (let i = 0; i < reports.length; i++) {
      const r = reports[i]!;
      const name = scenarioNames[i] ?? `scenario-${i}`;
      const level = r.level ?? "null";
      const pct = r.summary.total > 0
        ? ((r.summary.pass / r.summary.total) * 100).toFixed(1)
        : "0.0";
      console.log(
        `  ${name.padEnd(22)} level=${level.padEnd(4)} pass=${r.summary.pass}/${r.summary.total} (${pct}%)`
      );
    }

    console.log(
      "\nThe 'passing' scenario demonstrates a minimal L2-conformant server."
    );
    console.log(
      "The failure scenarios show what the suite catches — use them as a"
    );
    console.log("regression guard for vendor implementations.");
  }

  // -------------------------------------------------------------------------
  // Conformance report format note
  // -------------------------------------------------------------------------

  if (scenario === "all") {
    console.log(`\n${"=".repeat(60)}`);
    console.log("Publishing your conformance report");
    console.log("=".repeat(60));
    console.log(`
1. Run this self-test in CI on every deploy:
     npm test -- --ci --level L2

2. Save the JSON report:
     npm test -- --save-report

3. Host it at a stable URL (e.g. in your R2 bucket or GitHub Pages).

4. Reference it in your discovery doc:
     {
       "conformance": {
         "level": "L2",
         "tested_at": "2026-05-13T12:00:00Z",
         "report_url": "https://your-server.example.com/conformance-report.json"
       }
     }

5. When 5 independent vendors achieve L4, the foundation handoff trigger
   fires and Stoa transfers to a neutral foundation. Track progress at:
     https://stoa.tryvext.com/conformance/leaderboard
`);
  }

  console.log("Done.");
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
