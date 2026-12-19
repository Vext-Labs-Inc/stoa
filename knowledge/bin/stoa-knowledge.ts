#!/usr/bin/env node
/**
 * stoa-knowledge CLI
 *
 * Commands:
 *   fetch <cap_urn>                    — fetch and print a knowledge artifact
 *   decide <tree.json> --context <ctx.json> — walk a decision tree
 *   examples <cap_urn> [--tag <tag>]   — list examples for a capability
 *   validate <artifact.json>           — validate a knowledge artifact
 */

import { readFileSync } from "node:fs";
import { Command } from "commander";
import {
  fetchArtifact,
  registerArtifact,
  decide,
  defaultEvaluator,
  getExamples,
  validateArtifact,
  validateDecisionTree,
  isUnresolved,
} from "../src/index.js";
import type { KnowledgeArtifact, DecisionTree } from "../src/types.js";
import type { DecisionContext } from "../src/decide.js";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function readJson<T>(path: string): T {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as T;
  } catch (err) {
    console.error(`[stoa-knowledge] Failed to read JSON from ${path}: ${String(err)}`);
    process.exit(1);
  }
}

function printJson(obj: unknown): void {
  console.log(JSON.stringify(obj, null, 2));
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

const program = new Command("stoa-knowledge")
  .description("Stoa capability knowledge — fetch artifacts, walk decision trees, validate")
  .version("0.1.0");

// ---------------------------------------------------------------------------
// fetch
// ---------------------------------------------------------------------------

program
  .command("fetch <cap_urn>")
  .description("Fetch and print the knowledge artifact for a capability URN")
  .option("--artifact <path>", "Path to a local artifact JSON file to register before fetching")
  .option("--fresh", "Bypass cache and re-fetch", false)
  .action(async (cap_urn: string, opts: { artifact?: string; fresh: boolean }) => {
    if (opts.artifact !== undefined) {
      const a = readJson<KnowledgeArtifact>(opts.artifact);
      try {
        registerArtifact(a);
      } catch (err) {
        console.error(`Invalid artifact: ${String(err)}`);
        process.exit(1);
      }
    }

    const artifact = await fetchArtifact(cap_urn, { fresh: opts.fresh });
    if (artifact === null) {
      console.error(`No knowledge artifact found for: ${cap_urn}`);
      process.exit(1);
    }
    printJson(artifact);
  });

// ---------------------------------------------------------------------------
// decide
// ---------------------------------------------------------------------------

program
  .command("decide <tree.json>")
  .description("Walk a decision tree with a given context")
  .requiredOption("--context <ctx.json>", "Path to a JSON context file")
  .action((treePath: string, opts: { context: string }) => {
    const tree = readJson<DecisionTree>(treePath);
    const context = readJson<DecisionContext>(opts.context);

    const result = decide(tree, context, defaultEvaluator);

    if (isUnresolved(result)) {
      console.log(JSON.stringify({
        decision: "unresolved",
        node_id: result.node_id,
        question: result.question,
        branches: result.branches,
      }, null, 2));
      process.exit(2); // exit code 2 = unresolved
    } else {
      console.log(JSON.stringify({ decision: result }, null, 2));
    }
  });

// ---------------------------------------------------------------------------
// examples
// ---------------------------------------------------------------------------

program
  .command("examples <cap_urn>")
  .description("List examples for a capability")
  .option("--artifact <path>", "Path to a local artifact JSON file")
  .option("--tag <tag>", "Filter by tag (e.g. common, edge-case, error)")
  .option("--limit <n>", "Max examples to return", "10")
  .action(async (cap_urn: string, opts: { artifact?: string; tag?: string; limit: string }) => {
    if (opts.artifact !== undefined) {
      const a = readJson<KnowledgeArtifact>(opts.artifact);
      registerArtifact(a);
    }

    const tags = opts.tag !== undefined ? [opts.tag] : undefined;
    const examples = await getExamples(cap_urn, {
      tags,
      limit: parseInt(opts.limit, 10),
    });

    if (examples.length === 0) {
      console.error(`No examples found for ${cap_urn}`);
      process.exit(1);
    }

    printJson(examples);
  });

// ---------------------------------------------------------------------------
// validate
// ---------------------------------------------------------------------------

program
  .command("validate <artifact.json>")
  .description("Validate a knowledge artifact (Zod schema + completeness checks)")
  .option("--strict", "Exit non-zero if there are warnings", false)
  .action((artifactPath: string, opts: { strict: boolean }) => {
    const artifact = readJson<unknown>(artifactPath);
    const result = validateArtifact(artifact);

    printJson(result);

    if (!result.valid) {
      console.error(`\nValidation FAILED: ${result.errors.length} error(s)`);
      process.exit(1);
    }

    if (opts.strict && result.warnings.length > 0) {
      console.error(`\nStrict mode: ${result.warnings.length} warning(s) — exiting`);
      process.exit(1);
    }

    console.error(
      `\nValidation PASSED${result.warnings.length > 0 ? ` (${result.warnings.length} warning(s))` : ""}`
    );
  });

// ---------------------------------------------------------------------------
// validate-tree
// ---------------------------------------------------------------------------

program
  .command("validate-tree <tree.json>")
  .description("Validate a decision tree for structural integrity")
  .action((treePath: string) => {
    const tree = readJson<unknown>(treePath);
    const result = validateDecisionTree(tree);
    printJson(result);
    if (!result.valid) {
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
