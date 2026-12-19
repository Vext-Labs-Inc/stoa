#!/usr/bin/env node
/**
 * stoa-sandbox CLI
 *
 * Commands:
 *   record  <plan.json> --vendor <did:web:...> --pattern <urn:stoa:cap:...> --output <file>
 *   replay  <plan.json> --against <snapshot.json|.tar.gz>
 *   verify  <snapshot.json|.tar.gz>
 *   compare <snapshot.json> <live-receipts.jsonl>
 */

import { Command } from "commander";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const program = new Command();

program
  .name("stoa-sandbox")
  .description("Stoa Sandbox CLI — record, replay and verify vendor snapshots")
  .version("0.1.0");

// ---------------------------------------------------------------------------
// record
// ---------------------------------------------------------------------------

program
  .command("record <plan>")
  .description(
    "Run a plan against the real vendor and capture a Snapshot. " +
    "Vendors run this against staging to publish daily snapshots."
  )
  .requiredOption("--vendor <did>", "Vendor DID (e.g. did:web:cal.com)")
  .requiredOption(
    "--pattern <urn>",
    "Cap URN pattern covered (e.g. urn:stoa:cap:cal.*)"
  )
  .option(
    "--output <file>",
    "Output file path (.tar.gz or .json)",
    "snapshot.tar.gz"
  )
  .option("--date <YYYY-MM-DD>", "Recording date (defaults to today UTC)")
  .action(async (planPath: string, opts: { vendor: string; pattern: string; output: string; date?: string }) => {
    const { record, packSnapshot } = await import("../src/index.js");

    const plan = JSON.parse(readFileSync(resolve(planPath), "utf8")) as {
      plan_id: string;
      steps: Array<{ id: number; cap: string; inputs: Record<string, unknown> }>;
    };

    // Stub client — in production, wire to the real Stoa SDK execute()
    const stubClient = {
      async execute(cap_urn: string, inputs: Record<string, unknown>) {
        console.error(
          `[stoa-sandbox record] WARN: stub client called for ${cap_urn}. ` +
            "Wire a real client for production recordings."
        );
        return {
          output: { _stub: true, cap_urn, inputs },
          cost_cents: 0,
        };
      },
    };

    const snapshot = await record(stubClient, plan, {
      vendor_did: opts.vendor,
      cap_urn_pattern: opts.pattern,
      recorded_at: opts.date,
    });

    const outPath = resolve(opts.output);

    if (outPath.endsWith(".tar.gz") || outPath.endsWith(".tgz")) {
      const buf = await packSnapshot(snapshot);
      writeFileSync(outPath, buf);
      console.log(`Snapshot written to ${outPath} (${buf.length} bytes)`);
    } else {
      writeFileSync(outPath, JSON.stringify(snapshot, null, 2));
      console.log(`Snapshot written to ${outPath}`);
    }
  });

// ---------------------------------------------------------------------------
// replay
// ---------------------------------------------------------------------------

program
  .command("replay <plan>")
  .description("Replay a plan against a Snapshot — no real network calls.")
  .requiredOption("--against <file>", "Snapshot file (.tar.gz or .json)")
  .option("--strict", "Exit 1 on any miss", false)
  .action(async (planPath: string, opts: { against: string; strict: boolean }) => {
    const { replay, unpackSnapshot } = await import("../src/index.js");

    const plan = JSON.parse(readFileSync(resolve(planPath), "utf8")) as {
      plan_id: string;
      steps: Array<{ id: number; cap: string; inputs: Record<string, unknown> }>;
    };

    const snapshotPath = resolve(opts.against);
    let snapshot;

    if (snapshotPath.endsWith(".tar.gz") || snapshotPath.endsWith(".tgz")) {
      const buf = readFileSync(snapshotPath);
      snapshot = await unpackSnapshot(buf);
    } else {
      snapshot = JSON.parse(readFileSync(snapshotPath, "utf8"));
    }

    const results = await replay(plan, snapshot, { strict: opts.strict });

    for (const r of results) {
      const status = r.matched ? "HIT " : `MISS (${r.miss_reason})`;
      console.log(`${status}  ${r.cap_urn}`);
    }

    const hits = results.filter((r) => r.matched).length;
    const misses = results.length - hits;
    console.log(`\n${hits}/${results.length} matched, ${misses} misses`);

    if (opts.strict && misses > 0) process.exit(1);
  });

// ---------------------------------------------------------------------------
// verify
// ---------------------------------------------------------------------------

program
  .command("verify <snapshot>")
  .description("Verify snapshot signature and structure.")
  .action(async (snapshotPath: string) => {
    const { SnapshotSchema, unpackSnapshot } = await import("../src/index.js");

    const fullPath = resolve(snapshotPath);
    let raw: unknown;

    if (fullPath.endsWith(".tar.gz") || fullPath.endsWith(".tgz")) {
      const buf = readFileSync(fullPath);
      raw = await unpackSnapshot(buf);
    } else {
      raw = JSON.parse(readFileSync(fullPath, "utf8"));
    }

    const result = SnapshotSchema.safeParse(raw);
    if (!result.success) {
      console.error("INVALID snapshot schema:");
      console.error(result.error.format());
      process.exit(1);
    }

    const snap = result.data;
    console.log(`OK  vendor_did:       ${snap.vendor_did}`);
    console.log(`OK  cap_urn_pattern:  ${snap.cap_urn_pattern}`);
    console.log(`OK  recorded_at:      ${snap.recorded_at}`);
    console.log(`OK  recordings:       ${snap.recordings.length}`);
    console.log(`OK  signed_by:        ${snap.signed_by}`);

    // Signature check (v0: detect unsigned stubs)
    if (snap.sig.startsWith("stoa-sandbox-unsigned.")) {
      console.warn(
        "WARN  Snapshot is unsigned (development/staging use only). " +
          "Sign with vendor DID key before distributing."
      );
    } else {
      console.log("OK  sig:              present");
    }
  });

// ---------------------------------------------------------------------------
// compare
// ---------------------------------------------------------------------------

program
  .command("compare <snapshot> <live>")
  .description(
    "Compare a snapshot against live receipts (.jsonl) to find divergences."
  )
  .action(async (snapshotPath: string, livePath: string) => {
    const { compareReplay, unpackSnapshot } = await import("../src/index.js");

    const fullSnap = resolve(snapshotPath);
    let snapshot;

    if (fullSnap.endsWith(".tar.gz") || fullSnap.endsWith(".tgz")) {
      snapshot = await unpackSnapshot(readFileSync(fullSnap));
    } else {
      snapshot = JSON.parse(readFileSync(fullSnap, "utf8"));
    }

    const liveLines = readFileSync(resolve(livePath), "utf8")
      .split("\n")
      .filter(Boolean);
    const live_results = liveLines.map((line) => JSON.parse(line) as { cap_urn: string; output: Record<string, unknown> });

    // Build a synthetic plan from snapshot recordings
    const plan = {
      plan_id: "compare-plan",
      steps: snapshot.recordings.map(
        (r: { cap_urn: string; inputs: Record<string, unknown> }, i: number) => ({
          id: i + 1,
          cap: r.cap_urn,
          inputs: r.inputs ?? {},
        })
      ),
    };

    const report = await compareReplay(snapshot, plan, live_results);

    console.log(`Compared at: ${report.compared_at}`);
    console.log(
      `Total: ${report.summary.total_caps} caps | ` +
        `Agreed: ${report.summary.agreed} | ` +
        `Diverged: ${report.summary.diverged}`
    );

    if (report.divergences.length === 0) {
      console.log("No divergences detected.");
    } else {
      console.error("\nDivergences:");
      for (const d of report.divergences) {
        console.error(
          `  ${d.cap_urn}  path=${d.path}  type=${d.diff_type}  ` +
            `snapshot=${JSON.stringify(d.snapshot_shape)}  live=${JSON.stringify(d.live_shape)}`
        );
      }
      process.exit(1);
    }
  });

program.parse();
