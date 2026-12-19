#!/usr/bin/env node
/**
 * stoa-pay CLI
 *
 * Usage:
 *   stoa-pay balance <wallet_urn>
 *   stoa-pay authorize <intent.json>
 *   stoa-pay capture <intent_id>
 *   stoa-pay refund <intent_id>
 *   stoa-pay clearing <date>          # date: YYYY-MM-DD
 *   stoa-pay verify-intent <jws>
 */

import { Command } from "commander";
import { readFileSync } from "fs";
import {
  Wallet,
  signIntent,
  verifyIntent,
  clearingRun,
  WalletAddressSchema,
  PaymentIntentSchema,
  STOA_PAY_VERSION,
} from "../src/index.js";

const program = new Command();

program
  .name("stoa-pay")
  .description("Stoa agent-native payment layer CLI")
  .version(STOA_PAY_VERSION);

// ---------------------------------------------------------------------------
// balance
// ---------------------------------------------------------------------------

program
  .command("balance <wallet_urn>")
  .description("Show the current balance for a wallet address")
  .action(async (walletUrn: string) => {
    const parsed = WalletAddressSchema.safeParse(walletUrn);
    if (!parsed.success) {
      console.error(`Invalid wallet address: ${walletUrn}`);
      console.error(`Expected: urn:stoa:wallet:<scope>:<id>`);
      process.exit(1);
    }

    // Note: in production, the Wallet would be backed by a real store.
    // The in-memory store is empty on CLI startup, so this shows zero for now.
    const wallet = new Wallet(parsed.data);
    const balance = await wallet.available();

    console.log(JSON.stringify(balance, null, 2));
  });

// ---------------------------------------------------------------------------
// authorize
// ---------------------------------------------------------------------------

program
  .command("authorize <intent_json>")
  .description("Authorize a payment intent from a JSON file (places a hold)")
  .option("--wallet <urn>", "Wallet URN to authorize against")
  .action(async (intentJson: string, opts: { wallet?: string }) => {
    let raw: unknown;
    try {
      raw = JSON.parse(readFileSync(intentJson, "utf8"));
    } catch {
      console.error(`Could not read or parse intent file: ${intentJson}`);
      process.exit(1);
    }

    const parsed = PaymentIntentSchema.safeParse(raw);
    if (!parsed.success) {
      console.error(`Invalid payment intent: ${parsed.error.message}`);
      process.exit(1);
    }

    const intent = parsed.data;

    // Derive wallet from intent agent_did if not provided
    const walletUrn =
      opts.wallet ??
      `urn:stoa:wallet:agent:${intent.agent_did.replace(/[^a-zA-Z0-9_\-.]/g, "-")}`;

    const walletParsed = WalletAddressSchema.safeParse(walletUrn);
    if (!walletParsed.success) {
      console.error(`Invalid wallet URN: ${walletUrn}`);
      process.exit(1);
    }

    const wallet = new Wallet(walletParsed.data);
    try {
      const auth = await wallet.authorize(intent);
      console.log(JSON.stringify(auth, null, 2));
    } catch (err) {
      console.error(`Authorization failed: ${String(err)}`);
      process.exit(1);
    }
  });

// ---------------------------------------------------------------------------
// capture
// ---------------------------------------------------------------------------

program
  .command("capture <intent_id>")
  .description("Capture a previously authorized payment intent")
  .requiredOption("--wallet <urn>", "Wallet URN")
  .action(async (intentId: string, opts: { wallet: string }) => {
    const walletParsed = WalletAddressSchema.safeParse(opts.wallet);
    if (!walletParsed.success) {
      console.error(`Invalid wallet URN: ${opts.wallet}`);
      process.exit(1);
    }

    const wallet = new Wallet(walletParsed.data);
    try {
      const auth = await wallet.capture(intentId);
      console.log(JSON.stringify(auth, null, 2));
    } catch (err) {
      console.error(`Capture failed: ${String(err)}`);
      process.exit(1);
    }
  });

// ---------------------------------------------------------------------------
// refund
// ---------------------------------------------------------------------------

program
  .command("refund <intent_id>")
  .description("Refund a captured payment intent")
  .requiredOption("--wallet <urn>", "Wallet URN")
  .action(async (intentId: string, opts: { wallet: string }) => {
    const walletParsed = WalletAddressSchema.safeParse(opts.wallet);
    if (!walletParsed.success) {
      console.error(`Invalid wallet URN: ${opts.wallet}`);
      process.exit(1);
    }

    const wallet = new Wallet(walletParsed.data);
    try {
      const auth = await wallet.refund(intentId);
      console.log(JSON.stringify(auth, null, 2));
    } catch (err) {
      console.error(`Refund failed: ${String(err)}`);
      process.exit(1);
    }
  });

// ---------------------------------------------------------------------------
// clearing
// ---------------------------------------------------------------------------

program
  .command("clearing <date>")
  .description("Run daily clearing for a given date (YYYY-MM-DD). Pass settlements via stdin as JSON array.")
  .action(async (date: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      console.error(`Invalid date format: ${date}. Expected YYYY-MM-DD.`);
      process.exit(1);
    }

    let inputs: unknown;
    try {
      const stdin = readFileSync("/dev/stdin", "utf8");
      inputs = JSON.parse(stdin);
    } catch {
      console.error(
        "Could not read clearing inputs from stdin. Pipe a JSON array of { intent, settlement } objects."
      );
      process.exit(1);
    }

    if (!Array.isArray(inputs)) {
      console.error("Clearing inputs must be a JSON array.");
      process.exit(1);
    }

    try {
      const report = await clearingRun(date, inputs as Parameters<typeof clearingRun>[1]);
      console.log(JSON.stringify(report, null, 2));
    } catch (err) {
      console.error(`Clearing run failed: ${String(err)}`);
      process.exit(1);
    }
  });

// ---------------------------------------------------------------------------
// verify-intent
// ---------------------------------------------------------------------------

program
  .command("verify-intent <jws>")
  .description("Verify a signed payment intent JWS string")
  .requiredOption("--jwk <path>", "Path to the verifier public JWK JSON file")
  .action(async (jws: string, opts: { jwk: string }) => {
    let jwk: unknown;
    try {
      jwk = JSON.parse(readFileSync(opts.jwk, "utf8"));
    } catch {
      console.error(`Could not read JWK file: ${opts.jwk}`);
      process.exit(1);
    }

    // Reconstruct a minimal intent with sig = jws for verifyIntent
    // In practice the caller passes the full intent JSON — we accept the JWS directly here
    // and the intent body is decoded from the JWS payload.
    try {
      // Decode JWS payload to get intent body
      const parts = jws.split(".");
      if (parts.length !== 3) throw new Error("Not a compact JWS");
      const raw = Buffer.from(parts[1] ?? "", "base64url").toString("utf8");
      const intentBody = JSON.parse(raw) as Record<string, unknown>;
      const intentWithSig = { ...intentBody, sig: jws };

      const result = await verifyIntent(intentWithSig as Parameters<typeof verifyIntent>[0], {
        verifierJwk: jwk as Record<string, unknown>,
      });
      console.log("Verification successful");
      console.log(JSON.stringify(result.intent, null, 2));
    } catch (err) {
      console.error(`Verification failed: ${String(err)}`);
      process.exit(1);
    }
  });

// ---------------------------------------------------------------------------
// sign-intent (dev helper)
// ---------------------------------------------------------------------------

program
  .command("sign-intent <intent_json>")
  .description("Sign a payment intent JSON file (dev helper — requires private JWK via --key)")
  .requiredOption("--key <path>", "Path to the private JWK JSON file")
  .action(async (intentJson: string, opts: { key: string }) => {
    let raw: unknown;
    let keyJwk: unknown;
    try {
      raw = JSON.parse(readFileSync(intentJson, "utf8"));
      keyJwk = JSON.parse(readFileSync(opts.key, "utf8"));
    } catch {
      console.error("Could not read intent or key file.");
      process.exit(1);
    }

    const parsed = PaymentIntentSchema.safeParse(raw);
    if (!parsed.success) {
      console.error(`Invalid payment intent: ${parsed.error.message}`);
      process.exit(1);
    }

    const { importJWK } = await import("jose");
    try {
      const key = await importJWK(keyJwk as Record<string, unknown>);
      const signed = await signIntent(parsed.data, key as Parameters<typeof signIntent>[1]);
      console.log(JSON.stringify(signed, null, 2));
    } catch (err) {
      console.error(`Signing failed: ${String(err)}`);
      process.exit(1);
    }
  });

program.parse(process.argv);
