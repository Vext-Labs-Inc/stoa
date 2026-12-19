#!/usr/bin/env node
/**
 * stoa-id-graph CLI
 *
 * Commands:
 *   read      <agent_did>                     — print identity record
 *   register  <identity.json>                 — register a new agent
 *   migrate   <agent_did> --to <hive_did>     — migrate to a new hive (requires attestation)
 *   aggregate <agent_did>                     — print full weighted reputation
 *   verify    <attestation.json>              — verify a migration attestation
 */

import { Command } from "commander";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const program = new Command();

program
  .name("stoa-id-graph")
  .description(
    "Stoa Identity Graph CLI — portable agent identity and cross-hive reputation"
  )
  .version("0.1.0");

// ---------------------------------------------------------------------------
// read
// ---------------------------------------------------------------------------

program
  .command("read <agent_did>")
  .description("Read an agent's identity record from the registry.")
  .action(async (agent_did: string) => {
    const { read } = await import("../src/index.js");
    try {
      const identity = await read(agent_did);
      console.log(JSON.stringify(identity, null, 2));
    } catch (err) {
      console.error(`Error: ${String(err)}`);
      process.exit(1);
    }
  });

// ---------------------------------------------------------------------------
// register
// ---------------------------------------------------------------------------

program
  .command("register <identity_json>")
  .description(
    "Register a new agent identity. Provide path to a JSON file matching AgentIdentity schema."
  )
  .option("--hive-sig <sig>", "JWS signature from the registering hive (optional in v0)")
  .action(async (identityPath: string, opts: { hiveSig?: string }) => {
    const { register } = await import("../src/index.js");
    let identityRaw: unknown;
    try {
      identityRaw = JSON.parse(readFileSync(resolve(identityPath), "utf8"));
    } catch {
      console.error(`Could not read identity file: ${identityPath}`);
      process.exit(1);
    }

    try {
      const registered = await register(identityRaw as Parameters<typeof register>[0], {
        hive_sig: opts.hiveSig,
      });
      console.log("Registered successfully:");
      console.log(JSON.stringify(registered, null, 2));
    } catch (err) {
      console.error(`Registration failed: ${String(err)}`);
      process.exit(1);
    }
  });

// ---------------------------------------------------------------------------
// migrate
// ---------------------------------------------------------------------------

program
  .command("migrate <agent_did>")
  .description(
    "Register a hive migration for an agent. Requires a co-signed attestation JSON file."
  )
  .requiredOption("--attestation <file>", "Path to a signed MigrationAttestation JSON")
  .action(async (agent_did: string, opts: { attestation: string }) => {
    const { migrate } = await import("../src/index.js");
    let attestation: unknown;
    try {
      attestation = JSON.parse(readFileSync(resolve(opts.attestation), "utf8"));
    } catch {
      console.error(`Could not read attestation file: ${opts.attestation}`);
      process.exit(1);
    }

    try {
      const updated = await migrate(agent_did, {
        attestation: attestation as Parameters<typeof migrate>[1]["attestation"],
      });
      console.log("Migration registered:");
      console.log(JSON.stringify(updated, null, 2));
    } catch (err) {
      console.error(`Migration failed: ${String(err)}`);
      process.exit(1);
    }
  });

// ---------------------------------------------------------------------------
// aggregate
// ---------------------------------------------------------------------------

program
  .command("aggregate <agent_did>")
  .description(
    "Aggregate reputation across all hives for an agent and print weighted scores."
  )
  .option("--no-decay", "Skip time decay on reputation records")
  .action(async (agent_did: string, opts: { decay: boolean }) => {
    const { aggregateReputation } = await import("../src/index.js");
    try {
      const rep = await aggregateReputation(agent_did, {
        apply_time_decay: opts.decay,
      });

      console.log(`Agent: ${rep.agent_did}`);
      console.log(`Overall tier: ${rep.overall_tier}`);
      console.log(`Effective action count: ${rep.effective_action_count}`);
      console.log(`Aggregated at: ${rep.aggregated_at}`);
      console.log("\nWeighted scores by cap class:");
      for (const [capClass, score] of Object.entries(rep.weighted_scores)) {
        console.log(`  ${capClass.padEnd(20)} ${(score * 100).toFixed(2)}%`);
      }
      console.log("\nPer-hive breakdown:");
      for (const hive of rep.per_hive) {
        const tag = hive.is_current ? " (current)" : "";
        console.log(
          `  ${hive.hive_did}${tag}  discount=${hive.discount_factor}  records=${hive.records.length}`
        );
      }
    } catch (err) {
      console.error(`Aggregation failed: ${String(err)}`);
      process.exit(1);
    }
  });

// ---------------------------------------------------------------------------
// verify
// ---------------------------------------------------------------------------

program
  .command("verify <attestation_json>")
  .description("Verify a migration attestation (structure + signatures).")
  .action(async (attestationPath: string) => {
    const { verifyMigration } = await import("../src/index.js");
    let attestation: unknown;
    try {
      attestation = JSON.parse(readFileSync(resolve(attestationPath), "utf8"));
    } catch {
      console.error(`Could not read attestation file: ${attestationPath}`);
      process.exit(1);
    }

    try {
      const result = await verifyMigration(
        attestation as Parameters<typeof verifyMigration>[0]
      );

      console.log(`Valid:              ${result.valid}`);
      console.log(`from_hive sig:      ${result.from_hive_sig_valid}`);
      console.log(`to_hive sig:        ${result.to_hive_sig_valid}`);
      console.log(`Discount factor:    ${result.discount_factor}`);

      if (result.errors.length > 0) {
        console.error("\nErrors:");
        for (const e of result.errors) {
          console.error(`  - ${e}`);
        }
        process.exit(1);
      }
    } catch (err) {
      console.error(`Verification error: ${String(err)}`);
      process.exit(1);
    }
  });

program.parse();
