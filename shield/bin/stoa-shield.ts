#!/usr/bin/env node
/**
 * stoa-shield CLI
 *
 * Commands:
 *   evaluate <policy.yaml> --context <env.json>   Evaluate a context against a policy
 *   parse <policy.yaml>                            Parse and validate only
 *   lint <policy.yaml>                             Lint for unreachable/conflicting rules
 */

import { Command } from "commander";
import { readFileSync } from "fs";
import { parsePolicy, lintPolicy, evaluate } from "../src/index.js";
import type { EvaluationContext } from "../src/index.js";

const program = new Command();

program
  .name("stoa-shield")
  .description("Stoa safety policy CLI — evaluate, parse, and lint YAML policies")
  .version("0.1.0");

// ---------------------------------------------------------------------------
// evaluate
// ---------------------------------------------------------------------------

program
  .command("evaluate <policy>")
  .description("Evaluate an EvaluationContext JSON against a policy YAML")
  .requiredOption("--context <context.json>", "Path to the EvaluationContext JSON file")
  .option("--agent-did <did>", "Override agent DID in context")
  .action((policyPath: string, opts: { context: string; agentDid?: string }) => {
    let policyText: string;
    let contextJson: string;
    try {
      policyText = readFileSync(policyPath, "utf8");
    } catch {
      console.error(`Error: cannot read policy file '${policyPath}'`);
      process.exit(1);
    }
    try {
      contextJson = readFileSync(opts.context, "utf8");
    } catch {
      console.error(`Error: cannot read context file '${opts.context}'`);
      process.exit(1);
    }

    let ctx: EvaluationContext;
    try {
      ctx = JSON.parse(contextJson) as EvaluationContext;
    } catch (e) {
      console.error(`Error: context JSON is invalid: ${String(e)}`);
      process.exit(1);
    }

    if (opts.agentDid) {
      ctx = { ...ctx, agent: { ...(ctx.agent ?? {}), did: opts.agentDid } };
    }

    let policy;
    let warnings: string[];
    try {
      ({ policy, warnings } = parsePolicy(policyText));
    } catch (e) {
      console.error(`Policy parse error: ${String(e)}`);
      process.exit(1);
    }

    for (const w of warnings) console.warn(`[warn] ${w}`);

    const result = evaluate(policy, ctx);
    console.log(JSON.stringify(result, null, 2));

    // Exit code: 0 = allow, 1 = deny/rate_limited/require_*
    if (result.decision !== "allow") process.exit(1);
  });

// ---------------------------------------------------------------------------
// parse
// ---------------------------------------------------------------------------

program
  .command("parse <policy>")
  .description("Parse and validate a policy YAML file (schema check only)")
  .action((policyPath: string) => {
    let policyText: string;
    try {
      policyText = readFileSync(policyPath, "utf8");
    } catch {
      console.error(`Error: cannot read '${policyPath}'`);
      process.exit(1);
    }

    try {
      const { policy, warnings } = parsePolicy(policyText);
      for (const w of warnings) console.warn(`[warn] ${w}`);
      console.log(`OK — policy '${policy.id ?? policy.policy ?? "unnamed"}' parsed successfully.`);
      console.log(`  deny:    ${policy.deny.length} rule(s)`);
      console.log(`  allow:   ${policy.allow.length} rule(s)`);
      console.log(`  require: ${policy.require.length} rule(s)`);
    } catch (e) {
      console.error(`Parse error: ${String(e)}`);
      process.exit(1);
    }
  });

// ---------------------------------------------------------------------------
// lint
// ---------------------------------------------------------------------------

program
  .command("lint <policy>")
  .description("Lint a policy YAML for unreachable rules, conflicts, and footguns")
  .action((policyPath: string) => {
    let policyText: string;
    try {
      policyText = readFileSync(policyPath, "utf8");
    } catch {
      console.error(`Error: cannot read '${policyPath}'`);
      process.exit(1);
    }

    let policy;
    let parseWarnings: string[];
    try {
      ({ policy, warnings: parseWarnings } = parsePolicy(policyText));
    } catch (e) {
      console.error(`Parse error: ${String(e)}`);
      process.exit(1);
    }

    for (const w of parseWarnings) console.warn(`[parse] ${w}`);

    const lintWarnings = lintPolicy(policy);
    if (lintWarnings.length === 0) {
      console.log("OK — no lint issues found.");
    } else {
      for (const w of lintWarnings) {
        console.warn(`[lint] ${w.message} (cap_pattern: '${w.rule.cap_pattern}')`);
      }
      process.exit(1);
    }
  });

program.parse(process.argv);
