/**
 * 02-receipt-verify — standalone receipt verifier.
 *
 * Reads receipts.jsonl + a foundation root .sig file, verifies each receipt's
 * structure, JWS signature, and Merkle proof.
 *
 * Use this as a CI check: "verify all receipts an agent emitted yesterday."
 *
 * Run:  npm start
 *       npm start -- --root foundation_root_2026-05-13.sig receipts.jsonl
 *       npm run start:ci  (exits 1 if any receipt is invalid)
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { verify, parseReceiptsJsonl, parseFoundationRoot } from "@stoa/sdk";
import type { Receipt, VerifyDetail } from "@stoa/sdk";

// ---------------------------------------------------------------------------
// CLI argument parsing
// ---------------------------------------------------------------------------

const { values, positionals } = parseArgs({
  args: process.argv.slice(2),
  options: {
    root: { type: "string", short: "r" },
    "skip-sig": { type: "boolean", default: false },
    "skip-merkle": { type: "boolean", default: false },
    verbose: { type: "boolean", short: "v", default: false },
    "exit-code": { type: "boolean", default: false },
    help: { type: "boolean", short: "h", default: false },
  },
  allowPositionals: true,
});

if (values["help"]) {
  console.log(`
stoa-verify — verify Stoa receipts against a foundation daily root

Usage:
  npm start [options] [receipts.jsonl]

Options:
  -r, --root <path>   Path to the foundation root .sig file (default: foundation_root_<today>.sig)
  --skip-sig          Skip JWS signature verification (useful for offline testing)
  --skip-merkle       Skip Merkle proof verification
  -v, --verbose       Print per-receipt details even on success
  --exit-code         Exit 1 if any receipts are invalid (for CI)
  -h, --help          Show this help

Examples:
  npm start receipts.jsonl
  npm start -- --root foundation_root_2026-05-13.sig receipts.jsonl
  STOA_SKIP_SIG=true npm run start:ci
`);
  process.exit(0);
}

// ---------------------------------------------------------------------------
// Resolve file paths
// ---------------------------------------------------------------------------

const receiptsFile = positionals[0] ?? "receipts.jsonl";
const rootFileArg = values["root"];

// Default root file: foundation_root_YYYY-MM-DD.sig for today
const today = new Date().toISOString().slice(0, 10);
const defaultRootFile = `foundation_root_${today}.sig`;

// Fall back to the sample file in this directory if default not found
const rootFile = rootFileArg ?? (() => {
  try {
    readFileSync(resolve(defaultRootFile));
    return defaultRootFile;
  } catch {
    return "foundation_root_2026-05-13.sig";
  }
})();

// ---------------------------------------------------------------------------
// Load receipts
// ---------------------------------------------------------------------------

let receiptsContent: string;
try {
  receiptsContent = readFileSync(resolve(receiptsFile), "utf-8");
} catch {
  console.error(`Error: cannot read receipts file: ${receiptsFile}`);
  process.exit(1);
}

const receipts: Receipt[] = parseReceiptsJsonl(receiptsContent);

if (receipts.length === 0) {
  console.log("No receipts found. Nothing to verify.");
  process.exit(0);
}

// ---------------------------------------------------------------------------
// Load foundation root
// ---------------------------------------------------------------------------

let rootContent: string;
try {
  rootContent = readFileSync(resolve(rootFile), "utf-8");
} catch {
  console.error(`Error: cannot read foundation root file: ${rootFile}`);
  console.error(
    "  Download today's root with: stoa pull --root > foundation_root.sig"
  );
  process.exit(1);
}

const foundationRoot = parseFoundationRoot(rootContent);

// ---------------------------------------------------------------------------
// Print header
// ---------------------------------------------------------------------------

console.log("Stoa Receipt Verifier");
console.log("  Receipts :", receiptsFile, `(${receipts.length} receipts)`);
console.log("  Root     :", rootFile, `(date: ${foundationRoot.date})`);
console.log(
  "  Root hash:",
  foundationRoot.root.length > 48
    ? foundationRoot.root.slice(0, 48) + "..."
    : foundationRoot.root
);
console.log(
  "  Skip sig :",
  values["skip-sig"] ?? process.env["STOA_SKIP_SIG"] === "true" ? "yes" : "no"
);
console.log("");

// ---------------------------------------------------------------------------
// Verify
// ---------------------------------------------------------------------------

const skipSig =
  (values["skip-sig"] as boolean | undefined) ??
  process.env["STOA_SKIP_SIG"] === "true";
const skipMerkle = values["skip-merkle"] as boolean | undefined;
const verbose = values["verbose"] as boolean | undefined;
const exitCode = values["exit-code"] as boolean | undefined;

const result = await verify(receipts, foundationRoot, {
  skipSignatureVerification: skipSig,
  skipMerkleVerification: skipMerkle,
  verbose,
});

// ---------------------------------------------------------------------------
// Print summary
// ---------------------------------------------------------------------------

const validMark = result.valid > 0 ? `${result.valid} valid` : "";
const invalidMark = result.invalid > 0 ? `${result.invalid} INVALID` : "";
const summary = [validMark, invalidMark].filter(Boolean).join(", ");

console.log(`Results: ${summary}`);
console.log("");

// Per-receipt output
for (const detail of result.details) {
  const mark = detail.valid ? "PASS" : "FAIL";
  const cap = detail.receipt.cap.replace("urn:stoa:cap:", "");
  const vendor = detail.receipt.vendor_did.replace("did:web:", "");
  const ts = new Date(detail.receipt.ts * 1000).toISOString();
  const cost = detail.receipt.cost_actual_cents ?? 0;
  const traceId = detail.receipt.trace_id ?? "-";

  if (!detail.valid || verbose) {
    console.log(`[${mark}] #${detail.index + 1} ${cap}`);
    console.log(`       vendor : ${vendor}`);
    console.log(`       ts     : ${ts}`);
    console.log(`       cost   : ${cost} cents`);
    console.log(`       trace  : ${traceId}`);
    if (detail.reason) {
      console.log(`       reason : ${detail.reason}`);
    }
    console.log("");
  }
}

// ---------------------------------------------------------------------------
// Cost summary (useful for reconciliation)
// ---------------------------------------------------------------------------

const totalCents = receipts.reduce(
  (sum, r) => sum + (r.cost_actual_cents ?? 0),
  0
);
const validCents = result.details
  .filter((d: VerifyDetail) => d.valid)
  .reduce((sum: number, d: VerifyDetail) => sum + (d.receipt.cost_actual_cents ?? 0), 0);

console.log("Cost summary:");
console.log(`  Total receipts : ${receipts.length}`);
console.log(`  Valid receipts : ${result.valid} ($${(validCents / 100).toFixed(4)})`);
console.log(`  Invalid        : ${result.invalid}`);
console.log(`  Total cost     : $${(totalCents / 100).toFixed(4)}`);
console.log(
  `  Verified cost  : $${(validCents / 100).toFixed(4)} (invalid receipts excluded from reconciliation)`
);

// ---------------------------------------------------------------------------
// Vendor breakdown
// ---------------------------------------------------------------------------

const byVendor = new Map<string, { count: number; cents: number; invalid: number }>();
for (const detail of result.details) {
  const vendor = detail.receipt.vendor_did;
  const entry = byVendor.get(vendor) ?? { count: 0, cents: 0, invalid: 0 };
  entry.count++;
  if (detail.valid) {
    entry.cents += detail.receipt.cost_actual_cents ?? 0;
  } else {
    entry.invalid++;
  }
  byVendor.set(vendor, entry);
}

if (byVendor.size > 1) {
  console.log("\nBy vendor:");
  for (const [vendor, info] of byVendor.entries()) {
    const v = vendor.replace("did:web:", "");
    const invalid = info.invalid > 0 ? ` (${info.invalid} INVALID)` : "";
    console.log(
      `  ${v.padEnd(32)} ${info.count} receipts  $${(info.cents / 100).toFixed(4)}${invalid}`
    );
  }
}

// ---------------------------------------------------------------------------
// Exit code for CI
// ---------------------------------------------------------------------------

if (exitCode && result.invalid > 0) {
  console.error(`\nCI check failed: ${result.invalid} invalid receipt(s) detected.`);
  process.exit(1);
}

console.log("\nDone.");
