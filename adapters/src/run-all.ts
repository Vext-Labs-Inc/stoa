/**
 * adapters/src/run-all.ts
 *
 * Generates all 10 Vext-attested vendor adapters and publishes their cap
 * nodes into graph/caps/.
 *
 * Run with: tsx adapters/src/run-all.ts
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { generate } from "./generate.js";
import {
  githubCaps,
  linearCaps,
  hubspotCaps,
  notionCaps,
  resendCaps,
  pagerdutyCaps,
  sentryCaps,
  calcomCaps,
} from "./vendors.js";
import type { CapabilityNode } from "./types.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ADAPTERS_ROOT = path.resolve(__dirname, "..");
const GRAPH_CAPS_DIR = path.resolve(ADAPTERS_ROOT, "..", "graph", "caps");

// ---------------------------------------------------------------------------
// Vendor configs
// ---------------------------------------------------------------------------

interface VendorConfig {
  slug: string;
  name: string;
  did: string;
  baseUrl: string;
  openapiUrl?: string;
  opLimit?: number;
  privacyZones?: string[];
  handCurated?: CapabilityNode[];
  status?: "active" | "preview" | "preview-graphql" | "deprecated";
}

const VENDORS: VendorConfig[] = [
  // 1. GitHub — hand-curated 30 caps (real spec is ~30MB and takes >25s to fetch)
  {
    slug: "github",
    name: "GitHub",
    did: "did:web:github.com",
    baseUrl: "https://api.github.com",
    handCurated: githubCaps,
    privacyZones: ["US", "EU"],
    status: "preview",
  },
  // 2. Stripe — real OpenAPI (limit to 25)
  {
    slug: "stripe",
    name: "Stripe",
    did: "did:web:stripe.com",
    baseUrl: "https://api.stripe.com",
    openapiUrl:
      "https://raw.githubusercontent.com/stripe/openapi/master/openapi/spec3.json",
    opLimit: 25,
    privacyZones: ["US", "EU"],
    status: "preview",
  },
  // 3. Slack — real OpenAPI (limit to 20)
  {
    slug: "slack",
    name: "Slack",
    did: "did:web:slack.com",
    baseUrl: "https://slack.com/api",
    openapiUrl:
      "https://raw.githubusercontent.com/slackapi/slack-api-specs/master/web-api/slack_web_openapi_v2.json",
    opLimit: 20,
    privacyZones: ["US", "EU"],
    status: "preview",
  },
  // 4. Linear — GraphQL only; hand-curated
  {
    slug: "linear",
    name: "Linear",
    did: "did:web:linear.app",
    baseUrl: "https://api.linear.app/graphql",
    handCurated: linearCaps,
    privacyZones: ["US", "EU"],
    status: "preview-graphql",
  },
  // 5. HubSpot — hand-curated 12 caps
  {
    slug: "hubspot",
    name: "HubSpot",
    did: "did:web:hubspot.com",
    baseUrl: "https://api.hubapi.com",
    handCurated: hubspotCaps,
    privacyZones: ["US", "EU"],
    status: "preview",
  },
  // 6. Notion — no public OpenAPI; hand-curated
  {
    slug: "notion",
    name: "Notion",
    did: "did:web:notion.so",
    baseUrl: "https://api.notion.com",
    handCurated: notionCaps,
    privacyZones: ["US", "EU"],
    status: "preview",
  },
  // 7. Resend — hand-curated 5 caps
  {
    slug: "resend",
    name: "Resend",
    did: "did:web:resend.com",
    baseUrl: "https://api.resend.com",
    handCurated: resendCaps,
    privacyZones: ["US", "EU"],
    status: "preview",
  },
  // 8. PagerDuty — hand-curated 10 caps
  {
    slug: "pagerduty",
    name: "PagerDuty",
    did: "did:web:pagerduty.com",
    baseUrl: "https://api.pagerduty.com",
    handCurated: pagerdutyCaps,
    privacyZones: ["US", "EU"],
    status: "preview",
  },
  // 9. Sentry — hand-curated 12 caps
  {
    slug: "sentry",
    name: "Sentry",
    did: "did:web:sentry.io",
    baseUrl: "https://sentry.io/api/0",
    handCurated: sentryCaps,
    privacyZones: ["US", "EU"],
    status: "preview",
  },
  // 10. Cal.com — hand-curated 8 caps
  {
    slug: "calcom",
    name: "Cal.com",
    did: "did:web:cal.com",
    baseUrl: "https://api.cal.com/v1",
    handCurated: calcomCaps,
    privacyZones: ["US", "EU"],
    status: "preview",
  },
];

// ---------------------------------------------------------------------------
// Run
// ---------------------------------------------------------------------------

async function main() {
  console.log("=== Stoa Adapter Generator — 10 vendors ===\n");

  const summary: Array<{
    vendor: string;
    caps: number;
    fallback: string;
    warnings: number;
  }> = [];

  for (const v of VENDORS) {
    console.log(`--- ${v.name} ---`);
    try {
      const result = await generate({
        vendorSlug: v.slug,
        vendorName: v.name,
        vendorDid: v.did,
        vendorBaseUrl: v.baseUrl,
        openapiUrl: v.openapiUrl,
        privacyZones: v.privacyZones,
        opLimit: v.opLimit,
        outDir: ADAPTERS_ROOT,
        handCurated: v.handCurated,
        status: v.status,
      });

      // Publish to graph/caps/
      const vendorCapsDir = path.join(ADAPTERS_ROOT, v.slug, "caps");
      if (fs.existsSync(vendorCapsDir)) {
        fs.mkdirSync(GRAPH_CAPS_DIR, { recursive: true });
        const capFiles = fs
          .readdirSync(vendorCapsDir)
          .filter((f) => f.endsWith(".json"));
        for (const f of capFiles) {
          fs.copyFileSync(
            path.join(vendorCapsDir, f),
            path.join(GRAPH_CAPS_DIR, f)
          );
        }
        console.log(
          `  Published ${capFiles.length} caps to graph/caps/\n`
        );
      }

      summary.push({
        vendor: v.slug,
        caps: result.capCount,
        fallback: result.fallback,
        warnings: result.warnings.length,
      });
    } catch (err) {
      console.error(`  ERROR generating ${v.slug}:`, err);
      summary.push({ vendor: v.slug, caps: 0, fallback: "error", warnings: 1 });
    }
  }

  // Final summary
  console.log("\n=== Summary ===\n");
  let totalAdapterCaps = 0;
  for (const s of summary) {
    console.log(
      `  ${s.vendor.padEnd(15)} ${String(s.caps).padStart(3)} caps  [${s.fallback}]${
        s.warnings > 0 ? `  ⚠ ${s.warnings} warning(s)` : ""
      }`
    );
    totalAdapterCaps += s.caps;
  }

  // Count existing Theron caps in graph/caps/ (before our additions)
  const theronCaps = 9; // vext.* caps that were already there
  const hubspotExistingCap = 1; // hubspot.contacts.create@2.3.1 already in graph
  console.log(`\n  Adapter caps total:        ${totalAdapterCaps}`);
  console.log(
    `  Pre-existing Theron caps:  ${theronCaps + hubspotExistingCap}`
  );
  console.log(
    `  Grand total in graph/caps: ~${
      totalAdapterCaps + theronCaps + hubspotExistingCap
    }`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
