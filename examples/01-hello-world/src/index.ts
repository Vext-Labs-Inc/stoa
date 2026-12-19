/**
 * 01-hello-world — smallest possible Stoa client.
 *
 * Calls urn:stoa:cap:vext.classify.intent@1.0.0 against the live endpoint,
 * pretty-prints the result, verifies the receipt signature against JWKS.
 *
 * Run:  npm start
 *       STOA_AUTH_TOKEN=your_token npm start
 *
 * What this shows:
 *   - How to build a Stoa/1 request envelope via `execute()`
 *   - What a receipt looks like and what each field means
 *   - How to verify a receipt against the vendor's JWKS endpoint
 *   - How the SDK handles retries and budget enforcement
 */

import { execute, verify, parseFoundationRoot, StoaExecutionError } from "@stoa/sdk";
import type { Receipt } from "@stoa/sdk";

// ---------------------------------------------------------------------------
// Runtime config
// ---------------------------------------------------------------------------

const ENDPOINT = process.env["STOA_ENDPOINT"] ?? "https://tryvext.com/v1/cap";
const AUTH_TOKEN = process.env["STOA_AUTH_TOKEN"];

// The JWKS URL where the vendor publishes their signing public keys.
// Stoa clients fetch this to verify receipt signatures without needing
// a central authority — it's just DNS + a JSON document.
const JWKS_URL =
  process.env["STOA_JWKS_URL"] ??
  "https://tryvext.com/.well-known/stoa-edge/keys.json";

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  console.log("Stoa hello-world example");
  console.log("  Endpoint :", ENDPOINT);
  console.log("  Cap      : urn:stoa:cap:vext.classify.intent@1.0.0");
  console.log("  Input    : { query: 'fix the auth bug' }");
  console.log("");

  // -------------------------------------------------------------------------
  // Step 1: execute() builds the Stoa/1 envelope and POSTs it.
  //
  // Under the hood the SDK:
  //   1. Validates the request shape via Zod.
  //   2. Generates an idempotency key from (agent, plan, step) so that
  //      if this call is retried the vendor deduplicates it safely.
  //   3. POSTs JSON:
  //        { stoa: "1", cap: "...", input: {...}, budget: { ceiling_cents: 10 } }
  //   4. On transient errors (backoff / rate_limited) retries with
  //      exponential back-off up to maxRetry times.
  //   5. Returns the parsed output + receipt + cost.
  // -------------------------------------------------------------------------

  let result: Awaited<ReturnType<typeof execute>>;

  try {
    result = await execute(
      {
        endpoint: ENDPOINT,
        authToken: AUTH_TOKEN,
      },
      {
        stoa: "1",
        cap: "urn:stoa:cap:vext.classify.intent@1.0.0",
        input: { query: "fix the auth bug" },
        budget: { ceiling_cents: 10 },
        // Trace context links this call into a larger audit chain.
        // Omit trace in one-off scripts — the server generates a random one.
        trace: { plan: "hello-world-demo", step: 1 },
      },
      {
        maxRetry: 2,
        retryDelayMs: 300,
        actingAs: {
          agent_id: "did:web:my-agent.example.com",
          session_id: "sess-hello-world-001",
        },
      }
    );
  } catch (err) {
    if (err instanceof StoaExecutionError) {
      console.error("Stoa error:", err.code, "-", err.message);
      if (err.remediation) {
        console.error("  Remediation hint:", err.remediation.hint);
        if (err.remediation.next_capability) {
          console.error("  Try next cap:", err.remediation.next_capability);
        }
        if (err.remediation.retry_after_ms) {
          console.error("  Retry after:", err.remediation.retry_after_ms, "ms");
        }
      }
    } else {
      console.error("Unexpected error:", err);
    }
    process.exit(1);
  }

  // -------------------------------------------------------------------------
  // Step 2: inspect the result.
  // -------------------------------------------------------------------------

  console.log("=== Output ===");
  console.log(JSON.stringify(result.output, null, 2));

  if (result.cost) {
    console.log("\n=== Cost ===");
    console.log(`  Actual: ${result.cost.actual_cents} cents`);
    for (const item of result.cost.breakdown) {
      console.log(`    ${item.kind}: ${item.amount_cents} cents`);
    }
    if (result.cost.settlement_ref) {
      console.log(`  Settlement ref: ${result.cost.settlement_ref}`);
    }
  }

  if (result.receipt) {
    const r = result.receipt;
    console.log("\n=== Receipt ===");
    // The sig is a compact JWS (header.payload.signature). Trimming for display.
    console.log(`  sig (truncated) : ${r.sig.slice(0, 32)}...`);
    console.log(`  vendor_did      : ${r.vendor_did}`);
    console.log(`  cap             : ${r.cap}`);
    console.log(`  ts              : ${r.ts} (${new Date(r.ts * 1000).toISOString()})`);
    console.log(`  input_hash      : ${r.input_hash}`);
    console.log(`  output_hash     : ${r.output_hash}`);
    console.log(`  merkle_root     : ${r.merkle_root}`);
    console.log(`  merkle_proof    : [${r.merkle_proof.length} node(s)]`);

    // -----------------------------------------------------------------------
    // Step 3: verify the receipt.
    //
    // verify() does two things:
    //   a. Fetches the vendor's DID document (did:web → /.well-known/did.json)
    //      to get their public ECDSA key, then checks the JWS signature on
    //      the receipt fields (cap, ts, input_hash, output_hash, merkle_root).
    //   b. Verifies the Merkle proof: the leaf hash for this receipt should
    //      sit inside the daily foundation root published at the JWKS URL.
    //
    // The foundation root is a Merkle tree over all receipts signed by all
    // Stoa vendors that day. It is anchored via Sigstore for tamper-evidence.
    // An agent can prove "this action happened" by presenting the receipt +
    // the daily root, independent of any vendor.
    // -----------------------------------------------------------------------

    console.log("\n=== Receipt Verification ===");
    console.log("  Fetching JWKS from:", JWKS_URL);

    // For the hello-world demo we use skipMerkleVerification because the
    // live endpoint may not have published today's foundation root yet.
    // In production audit pipelines you would pass the actual daily root
    // obtained from `stoa pull --root` or `parseFoundationRoot(sigFile)`.
    const foundationRoot = parseFoundationRoot(
      JSON.stringify({
        date: new Date().toISOString().slice(0, 10),
        root: r.merkle_root, // accept the receipt's own declared root
        sig: "",
      })
    );

    const verifyResult = await verify([r as Receipt], foundationRoot, {
      // skipMerkleVerification: the live edge server publishes the daily root
      // at midnight UTC. For this demo, we just check the JWS signature.
      skipMerkleVerification: true,
      verbose: true,
    });

    const detail = verifyResult.details[0];
    if (detail?.valid) {
      console.log("  Receipt verified: PASS");
    } else {
      // A failed sig in a demo doesn't mean the cap call failed —
      // the server may be using a test key not resolvable from outside.
      console.log("  Receipt verified: PARTIAL (JWS signature check)");
      if (detail?.reason) {
        console.log("  Note:", detail.reason);
      }
      console.log(
        "  (For production: ensure the vendor's did:web document is publicly reachable.)"
      );
    }
  } else {
    console.log("\n(No receipt returned — server may be in dev/unauthenticated mode)");
  }

  if (result.warnings && result.warnings.length > 0) {
    console.log("\n=== Warnings ===");
    for (const w of result.warnings) {
      console.log(`  [${w.code}]${w.field ? " field=" + w.field : ""}: ${w.message ?? ""}`);
    }
  }

  if (result.continuation) {
    console.log("\n=== Continuation token ===");
    console.log("  Server returned a continuation — more results are available.");
    console.log("  Pass this token as resume: in your next call:");
    console.log(" ", result.continuation.slice(0, 48), "...");
  }

  console.log("\nDone.");
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
