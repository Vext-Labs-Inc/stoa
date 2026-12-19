#!/usr/bin/env node
/**
 * stoa-marketplace CLI
 *
 * Usage:
 *   stoa-marketplace match <intent.json> --bundle <bundle-path>
 *   stoa-marketplace submit-review <review.json> --key <private-jwk.json>
 *   stoa-marketplace get-reviews <cap_urn>
 */

import { Command } from "commander";
import { readFileSync } from "fs";
import {
  match,
  submitReview,
  getReviews,
  IntentSchema,
  ReviewSchema,
  STOA_MARKETPLACE_VERSION,
} from "../src/index.js";
import type { CapabilityDescriptor } from "../src/types.js";

const program = new Command();

program
  .name("stoa-marketplace")
  .description("Stoa marketplace CLI — intent matching and signed agent reviews")
  .version(STOA_MARKETPLACE_VERSION);

// ---------------------------------------------------------------------------
// match
// ---------------------------------------------------------------------------

program
  .command("match <intent_json>")
  .description("Match an intent against a capability bundle and return ranked results")
  .requiredOption("--bundle <path>", "Path to a JSON file containing a capability array")
  .option("--policy <policy>", "Ranking policy: balanced|cheapest|fastest|most_reliable|most_reviewed", "balanced")
  .option("--top-k <n>", "Number of results to return", "10")
  .action(async (intentJson: string, opts: { bundle: string; policy: string; topK: string }) => {
    let rawIntent: unknown;
    let rawBundle: unknown;

    try {
      rawIntent = JSON.parse(readFileSync(intentJson, "utf8"));
    } catch {
      console.error(`Could not read or parse intent file: ${intentJson}`);
      process.exit(1);
    }

    try {
      rawBundle = JSON.parse(readFileSync(opts.bundle, "utf8"));
    } catch {
      console.error(`Could not read or parse bundle file: ${opts.bundle}`);
      process.exit(1);
    }

    const parsed = IntentSchema.safeParse(rawIntent);
    if (!parsed.success) {
      console.error(`Invalid intent: ${parsed.error.message}`);
      process.exit(1);
    }

    if (!Array.isArray(rawBundle)) {
      console.error("Bundle file must be a JSON array of capability descriptors.");
      process.exit(1);
    }

    const topK = parseInt(opts.topK, 10);
    if (isNaN(topK) || topK < 1) {
      console.error("--top-k must be a positive integer.");
      process.exit(1);
    }

    try {
      const results = await match(
        parsed.data,
        { capabilities: rawBundle as CapabilityDescriptor[] },
        { policy: opts.policy as Parameters<typeof match>[2]["policy"], top_k: topK }
      );
      console.log(JSON.stringify(results, null, 2));
    } catch (err) {
      console.error(`Match failed: ${String(err)}`);
      process.exit(1);
    }
  });

// ---------------------------------------------------------------------------
// submit-review
// ---------------------------------------------------------------------------

program
  .command("submit-review <review_json>")
  .description("Sign and submit a capability review")
  .requiredOption("--key <path>", "Path to the reviewer's private JWK JSON file")
  .option("--kid <kid>", "Key ID to embed in the JWS header")
  .action(async (reviewJson: string, opts: { key: string; kid?: string }) => {
    let rawReview: unknown;
    let rawKey: unknown;

    try {
      rawReview = JSON.parse(readFileSync(reviewJson, "utf8"));
    } catch {
      console.error(`Could not read review file: ${reviewJson}`);
      process.exit(1);
    }

    try {
      rawKey = JSON.parse(readFileSync(opts.key, "utf8"));
    } catch {
      console.error(`Could not read key file: ${opts.key}`);
      process.exit(1);
    }

    const parsed = ReviewSchema.safeParse(rawReview);
    if (!parsed.success) {
      console.error(`Invalid review: ${parsed.error.message}`);
      process.exit(1);
    }

    const { importJWK } = await import("jose");
    try {
      const key = await importJWK(rawKey as Record<string, unknown>);
      const submitted = await submitReview(
        parsed.data,
        key as Parameters<typeof submitReview>[1],
        { kid: opts.kid }
      );
      console.log(JSON.stringify(submitted, null, 2));
    } catch (err) {
      console.error(`Submit review failed: ${String(err)}`);
      process.exit(1);
    }
  });

// ---------------------------------------------------------------------------
// get-reviews
// ---------------------------------------------------------------------------

program
  .command("get-reviews <cap_urn>")
  .description("Retrieve reviews and the weighted aggregate for a capability URN")
  .option("--limit <n>", "Max reviews to return", "20")
  .option("--since <unix>", "Only reviews after this Unix timestamp")
  .action(async (capUrn: string, opts: { limit: string; since?: string }) => {
    const limit = parseInt(opts.limit, 10);
    const since = opts.since ? parseInt(opts.since, 10) : undefined;

    try {
      const result = await getReviews(capUrn, { limit, since });
      console.log(JSON.stringify(result, null, 2));
    } catch (err) {
      console.error(`get-reviews failed: ${String(err)}`);
      process.exit(1);
    }
  });

program.parse(process.argv);
