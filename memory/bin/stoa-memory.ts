#!/usr/bin/env node
/**
 * stoa-memory CLI
 *
 * Commands:
 *   write <entry.json> --consent <ref>
 *   read <query.json> --consent <ref> --agent <did>
 *   search <user_did> [--cap <urn>] [--intent <class>] --consent <ref> --agent <did>
 *   forget <user_did> --consent <ref> --signed-request <request.json>
 *   grant-consent <consent.json>
 *   revoke-consent <ref> --user <did>
 */

import { readFileSync } from "node:fs";
import { Command } from "commander";
import {
  configure,
  write,
  read,
  search,
  forget,
  grantConsent,
  revokeConsent,
} from "../src/api.js";
import type { MemoryWriteRequest, MemoryQuery, ForgetRequest } from "../src/types.js";
import type { Consent } from "../src/types.js";

// ---------------------------------------------------------------------------
// Bootstrap
// ---------------------------------------------------------------------------

configure({
  masterKeyHex: process.env["STOA_MEMORY_KEY"] ?? "0".repeat(64),
  storeZone: (process.env["STOA_MEMORY_ZONE"] as "EU" | "US" | "GLOBAL") ?? "GLOBAL",
});

function readJson<T>(path: string): T {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as T;
  } catch (err) {
    console.error(`[stoa-memory] Failed to read JSON from ${path}: ${String(err)}`);
    process.exit(1);
  }
}

function printJson(obj: unknown): void {
  console.log(JSON.stringify(obj, null, 2));
}

// ---------------------------------------------------------------------------
// CLI definition
// ---------------------------------------------------------------------------

const program = new Command("stoa-memory")
  .description("Stoa federated agent memory — read, write, search, forget")
  .version("0.1.0");

// ---------------------------------------------------------------------------
// grant-consent
// ---------------------------------------------------------------------------

program
  .command("grant-consent <consent.json>")
  .description("Register a user-signed consent record")
  .action((consentPath: string) => {
    const consent = readJson<Consent>(consentPath);
    try {
      const ref = grantConsent(consent);
      console.log(`Consent granted: ${ref}`);
    } catch (err) {
      console.error(`Error: ${String(err)}`);
      process.exit(1);
    }
  });

// ---------------------------------------------------------------------------
// revoke-consent
// ---------------------------------------------------------------------------

program
  .command("revoke-consent <ref>")
  .description("Revoke a consent record")
  .requiredOption("--user <did>", "DID of the user revoking their consent")
  .action((ref: string, opts: { user: string }) => {
    try {
      revokeConsent(ref, opts.user);
      console.log(`Consent revoked: ${ref}`);
    } catch (err) {
      console.error(`Error: ${String(err)}`);
      process.exit(1);
    }
  });

// ---------------------------------------------------------------------------
// write
// ---------------------------------------------------------------------------

program
  .command("write <entry.json>")
  .description("Write a memory entry (value will be encrypted)")
  .requiredOption("--consent <ref>", "Consent record URN authorising this write")
  .action(async (entryPath: string, opts: { consent: string }) => {
    const req = readJson<MemoryWriteRequest>(entryPath);
    try {
      const stored = await write(req, opts.consent);
      printJson(stored);
    } catch (err) {
      console.error(`Error: ${String(err)}`);
      process.exit(1);
    }
  });

// ---------------------------------------------------------------------------
// read
// ---------------------------------------------------------------------------

program
  .command("read <query.json>")
  .description("Read memory entries matching a query (values decrypted)")
  .requiredOption("--consent <ref>", "Consent record URN")
  .requiredOption("--agent <did>", "DID of the calling agent")
  .action(async (queryPath: string, opts: { consent: string; agent: string }) => {
    const query = readJson<MemoryQuery>(queryPath);
    try {
      const entries = await read(query, opts.consent, opts.agent);
      printJson(entries);
    } catch (err) {
      console.error(`Error: ${String(err)}`);
      process.exit(1);
    }
  });

// ---------------------------------------------------------------------------
// search
// ---------------------------------------------------------------------------

program
  .command("search <user_did>")
  .description("Search memory by user_did + optional cap/intent filters")
  .requiredOption("--consent <ref>", "Consent record URN")
  .requiredOption("--agent <did>", "DID of the calling agent")
  .option("--cap <urn>", "Filter by capability URN")
  .option("--intent <class>", "Filter by intent class (supports trailing *)")
  .option("--limit <n>", "Max results", "20")
  .action(
    async (
      user_did: string,
      opts: { consent: string; agent: string; cap?: string; intent?: string; limit: string }
    ) => {
      try {
        const results = await search(
          user_did,
          opts.cap,
          opts.intent,
          opts.consent,
          opts.agent,
          parseInt(opts.limit, 10)
        );
        printJson(results);
      } catch (err) {
        console.error(`Error: ${String(err)}`);
        process.exit(1);
      }
    }
  );

// ---------------------------------------------------------------------------
// forget
// ---------------------------------------------------------------------------

program
  .command("forget <user_did>")
  .description("GDPR forget: tombstone + purge memory entries (requires signed request)")
  .requiredOption("--signed-request <request.json>", "Path to a user-signed ForgetRequest JSON")
  .action(async (_user_did: string, opts: { signedRequest: string }) => {
    const req = readJson<ForgetRequest>(opts.signedRequest);
    try {
      const result = await forget(req);
      console.log(
        `Forget complete: ${result.tombstoned} tombstoned, ${result.purged} purged`
      );
    } catch (err) {
      console.error(`Error: ${String(err)}`);
      process.exit(1);
    }
  });

// ---------------------------------------------------------------------------
// Run
// ---------------------------------------------------------------------------

program.parseAsync(process.argv).catch((err: unknown) => {
  console.error(String(err));
  process.exit(1);
});
