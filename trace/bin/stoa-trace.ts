#!/usr/bin/env node
/**
 * stoa-trace CLI
 *
 * Commands:
 *   from-receipts <receipts.jsonl>                 Reconstruct a SagaTrace from receipts
 *   flame <trace.json>                             Convert trace to d3-flame-graph JSON
 *   render-html <trace.json> -o <output.html>      Render interactive HTML flame graph
 *   otlp <trace.json> --endpoint <url>             Export trace via OTLP/HTTP
 */

import { Command } from "commander";
import { readFileSync, writeFileSync, createReadStream } from "fs";
import * as readline from "readline";
import { fromReceipts, renderFlameGraph, renderHtml, exportOTLP } from "../src/index.js";
import type { ReceiptStub, SagaTrace } from "../src/index.js";

const program = new Command();

program
  .name("stoa-trace")
  .description("Stoa saga trace CLI — reconstruct, visualise, and export distributed traces")
  .version("0.1.0");

// ---------------------------------------------------------------------------
// from-receipts
// ---------------------------------------------------------------------------

program
  .command("from-receipts <receipts.jsonl>")
  .description("Reconstruct a SagaTrace from a JSONL receipts file")
  .option("-o, --output <trace.json>", "Write trace JSON to this file (default: stdout)")
  .action(async (receiptsPath: string, opts: { output?: string }) => {
    const receipts: ReceiptStub[] = [];
    try {
      const rl = readline.createInterface({
        input: createReadStream(receiptsPath),
        crlfDelay: Infinity,
      });
      for await (const line of rl) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        receipts.push(JSON.parse(trimmed) as ReceiptStub);
      }
    } catch (e) {
      console.error(`Error reading receipts: ${String(e)}`);
      process.exit(1);
    }

    let trace: SagaTrace;
    try {
      trace = fromReceipts(receipts);
    } catch (e) {
      console.error(`Error reconstructing trace: ${String(e)}`);
      process.exit(1);
    }

    const json = JSON.stringify(trace, null, 2);
    if (opts.output) {
      writeFileSync(opts.output, json, "utf8");
      console.log(`Trace written to ${opts.output}`);
      console.log(`  spans: ${trace.spans.length}, compensations: ${trace.compensation_spans.length}`);
      console.log(`  status: ${trace.status}, duration: ${trace.total_duration_ms}ms, cost: $${(trace.total_cost_cents / 100).toFixed(2)}`);
    } else {
      process.stdout.write(json + "\n");
    }
  });

// ---------------------------------------------------------------------------
// flame
// ---------------------------------------------------------------------------

program
  .command("flame <trace.json>")
  .description("Render a d3-flame-graph compatible JSON from a SagaTrace")
  .option("-o, --output <flame.json>", "Write flame graph JSON to file (default: stdout)")
  .action((tracePath: string, opts: { output?: string }) => {
    let trace: SagaTrace;
    try {
      trace = JSON.parse(readFileSync(tracePath, "utf8")) as SagaTrace;
    } catch (e) {
      console.error(`Error reading trace: ${String(e)}`);
      process.exit(1);
    }

    const flame = renderFlameGraph(trace);
    const json = JSON.stringify(flame, null, 2);

    if (opts.output) {
      writeFileSync(opts.output, json, "utf8");
      console.log(`Flame graph written to ${opts.output}`);
    } else {
      process.stdout.write(json + "\n");
    }
  });

// ---------------------------------------------------------------------------
// render-html
// ---------------------------------------------------------------------------

program
  .command("render-html <trace.json>")
  .description("Render a self-contained interactive HTML flame graph")
  .requiredOption("-o, --output <trace.html>", "Output HTML file path")
  .action((tracePath: string, opts: { output: string }) => {
    let trace: SagaTrace;
    try {
      trace = JSON.parse(readFileSync(tracePath, "utf8")) as SagaTrace;
    } catch (e) {
      console.error(`Error reading trace: ${String(e)}`);
      process.exit(1);
    }

    const html = renderHtml(trace);
    writeFileSync(opts.output, html, "utf8");
    console.log(`HTML flame graph written to ${opts.output}`);
    console.log(`Open with: open ${opts.output}`);
  });

// ---------------------------------------------------------------------------
// otlp
// ---------------------------------------------------------------------------

program
  .command("otlp <trace.json>")
  .description("Export a SagaTrace via OTLP/HTTP")
  .requiredOption("--endpoint <url>", "OTLP/HTTP endpoint (e.g. http://localhost:4318/v1/traces)")
  .option("--header <kv...>", "Additional headers as key=value (e.g. api-key=abc123)")
  .action(async (tracePath: string, opts: { endpoint: string; header?: string[] }) => {
    let trace: SagaTrace;
    try {
      trace = JSON.parse(readFileSync(tracePath, "utf8")) as SagaTrace;
    } catch (e) {
      console.error(`Error reading trace: ${String(e)}`);
      process.exit(1);
    }

    // Parse --header key=value pairs.
    const headers: Record<string, string> = {};
    for (const h of opts.header ?? []) {
      const idx = h.indexOf("=");
      if (idx === -1) { console.warn(`Ignoring malformed header: '${h}'`); continue; }
      headers[h.slice(0, idx)] = h.slice(idx + 1);
    }

    console.log(`Exporting ${trace.spans.length + trace.compensation_spans.length} spans to ${opts.endpoint}...`);
    const result = await exportOTLP(trace, opts.endpoint, headers);

    if (result.ok) {
      console.log(`OK — exported ${result.spans_sent} spans.`);
    } else {
      console.error(`Export failed (HTTP ${result.status ?? "?"}): ${result.message ?? "unknown"}`);
      process.exit(1);
    }
  });

program.parseAsync(process.argv);
