#!/usr/bin/env tsx
/**
 * adapters/bin/stoa-adapters.ts
 *
 * CLI for the Stoa adapter generator.
 *
 * Commands:
 *   stoa-adapters generate <vendor> <openapi-url>   — generate a full adapter
 *   stoa-adapters list                              — list generated adapters
 *   stoa-adapters validate <vendor>                 — validate manifest vs Zod
 *   stoa-adapters publish-to-graph <vendor>         — copy caps into ../graph/caps/
 */

import { Command } from "commander";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { generate } from "../src/generate.js";
import { AdapterManifestSchema, CapabilityNodeSchema } from "../src/types.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ADAPTERS_ROOT = path.resolve(__dirname, "..");
const GRAPH_CAPS_DIR = path.resolve(ADAPTERS_ROOT, "..", "graph", "caps");

const program = new Command();

program
  .name("stoa-adapters")
  .description("Stoa adapter generator — generate, validate, and publish Vext-attested adapters")
  .version("0.1.0");

// ---------------------------------------------------------------------------
// generate <vendor> <openapi-url>
// ---------------------------------------------------------------------------

program
  .command("generate <vendor> <openapi-url>")
  .description("Generate a full Stoa adapter for a vendor from an OpenAPI spec URL")
  .option("--vendor-name <name>", "Human-readable vendor name (defaults to slug)")
  .option("--vendor-did <did>", "Vendor DID (defaults to did:web:<vendor>.com)")
  .option("--base-url <url>", "Vendor API base URL")
  .option("--op-limit <n>", "Max operations to include", "50")
  .option("--privacy-zones <zones>", "Comma-separated privacy zones", "US,EU")
  .option("--status <status>", "Adapter status: active|preview|preview-graphql|deprecated", "preview")
  .action(
    async (
      vendor: string,
      openapiUrl: string,
      opts: {
        vendorName?: string;
        vendorDid?: string;
        baseUrl?: string;
        opLimit?: string;
        privacyZones?: string;
        status?: string;
      }
    ) => {
      const vendorSlug = vendor.toLowerCase().replace(/[^a-z0-9-]/g, "-");
      const result = await generate({
        vendorSlug,
        vendorName: opts.vendorName ?? vendorSlug,
        vendorDid: opts.vendorDid ?? `did:web:${vendorSlug}.com`,
        vendorBaseUrl: opts.baseUrl ?? `https://api.${vendorSlug}.com`,
        openapiUrl,
        privacyZones: (opts.privacyZones ?? "US,EU").split(","),
        opLimit: parseInt(opts.opLimit ?? "50", 10),
        outDir: ADAPTERS_ROOT,
        status: (opts.status as "active" | "preview" | "preview-graphql" | "deprecated") ?? "preview",
      });
      console.log(`\nDone: ${result.capCount} caps for ${result.vendor} (${result.fallback})`);
      if (result.warnings.length > 0) {
        console.log("Warnings:");
        for (const w of result.warnings) console.log(`  - ${w}`);
      }
    }
  );

// ---------------------------------------------------------------------------
// list
// ---------------------------------------------------------------------------

program
  .command("list")
  .description("List all generated adapters")
  .action(() => {
    if (!fs.existsSync(ADAPTERS_ROOT)) {
      console.log("No adapters directory found.");
      return;
    }
    const entries = fs
      .readdirSync(ADAPTERS_ROOT, { withFileTypes: true })
      .filter(
        (e) =>
          e.isDirectory() &&
          !["src", "bin", "tests", "node_modules", "dist"].includes(e.name)
      );

    if (entries.length === 0) {
      console.log("No vendor adapters found yet. Run `stoa-adapters generate` to create one.");
      return;
    }

    console.log("Generated adapters:\n");
    let totalCaps = 0;
    for (const entry of entries) {
      const manifestPath = path.join(ADAPTERS_ROOT, entry.name, "manifest.json");
      if (!fs.existsSync(manifestPath)) continue;
      const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
      const capCount = manifest.capabilities?.length ?? 0;
      totalCaps += capCount;
      console.log(
        `  ${entry.name.padEnd(20)} ${String(capCount).padStart(3)} caps  [${manifest.status ?? "unknown"}]  ${manifest.attestation_kind}`
      );
    }
    console.log(`\n  Total: ${entries.length} vendors, ${totalCaps} capabilities`);
  });

// ---------------------------------------------------------------------------
// validate <vendor>
// ---------------------------------------------------------------------------

program
  .command("validate <vendor>")
  .description("Validate a generated adapter manifest and cap nodes against Zod schemas")
  .action((vendor: string) => {
    const vendorDir = path.join(ADAPTERS_ROOT, vendor);
    const manifestPath = path.join(vendorDir, "manifest.json");

    if (!fs.existsSync(manifestPath)) {
      console.error(`No manifest found at ${manifestPath}`);
      process.exit(1);
    }

    console.log(`Validating ${vendor}...`);
    let errors = 0;

    // Validate manifest
    const rawManifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const manifestResult = AdapterManifestSchema.safeParse(rawManifest);
    if (!manifestResult.success) {
      console.error("manifest.json FAILED:");
      for (const issue of manifestResult.error.issues) {
        console.error(`  ${issue.path.join(".")}: ${issue.message}`);
        errors++;
      }
    } else {
      console.log("  manifest.json OK");
    }

    // Validate individual cap nodes
    const capsDir = path.join(vendorDir, "caps");
    if (fs.existsSync(capsDir)) {
      const capFiles = fs.readdirSync(capsDir).filter((f) => f.endsWith(".json"));
      for (const f of capFiles) {
        const raw = JSON.parse(fs.readFileSync(path.join(capsDir, f), "utf8"));
        const capResult = CapabilityNodeSchema.safeParse(raw);
        if (!capResult.success) {
          console.error(`  caps/${f} FAILED:`);
          for (const issue of capResult.error.issues) {
            console.error(`    ${issue.path.join(".")}: ${issue.message}`);
            errors++;
          }
        }
      }
      console.log(`  ${capFiles.length} cap files checked`);
    }

    if (errors === 0) {
      console.log(`\n${vendor}: all checks passed.`);
    } else {
      console.error(`\n${vendor}: ${errors} validation error(s). Fix before publishing.`);
      process.exit(1);
    }
  });

// ---------------------------------------------------------------------------
// publish-to-graph <vendor>
// ---------------------------------------------------------------------------

program
  .command("publish-to-graph <vendor>")
  .description("Copy vendor cap JSONs into graph/caps/ for inclusion in the daily bundle")
  .action((vendor: string) => {
    const vendorCapsDir = path.join(ADAPTERS_ROOT, vendor, "caps");
    if (!fs.existsSync(vendorCapsDir)) {
      console.error(`No caps directory found at ${vendorCapsDir}. Run generate first.`);
      process.exit(1);
    }

    fs.mkdirSync(GRAPH_CAPS_DIR, { recursive: true });

    const files = fs.readdirSync(vendorCapsDir).filter((f) => f.endsWith(".json"));
    let copied = 0;
    for (const f of files) {
      const src = path.join(vendorCapsDir, f);
      const dest = path.join(GRAPH_CAPS_DIR, f);
      fs.copyFileSync(src, dest);
      copied++;
    }
    console.log(`${vendor}: published ${copied} caps to graph/caps/`);
  });

program.parse(process.argv);
