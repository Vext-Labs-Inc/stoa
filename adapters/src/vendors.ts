/**
 * adapters/src/vendors.ts
 *
 * Hand-curated capability definitions for vendors without a parseable public
 * OpenAPI spec (or where the spec is too large / structured to limit to the
 * most-relevant operations).
 *
 * Every node here is validated against CapabilityNodeSchema.
 */

import { CapabilityNode } from "./types.js";
import { deterministicEmbedding } from "./embed.js";

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

function ts(): string {
  return new Date().toISOString();
}

function vextAttestation() {
  return [{ by: "did:web:vext.ai", kind: "third-party:vext.ai", sig: "PLACEHOLDER", ts: ts() }];
}

function schema(vendor: string, cap: string) {
  return {
    // TODO: these don't resolve yet — stub URLs until schemas are published
    input_ref: `https://stoa.tryvext.com/specs/${vendor}/${cap}/input.json`,
    output_ref: `https://stoa.tryvext.com/specs/${vendor}/${cap}/output.json`,
  };
}

function reliability() {
  return { window_24h: 0.99, p50_latency_ms: 120, p95_latency_ms: 400, p99_latency_ms: 800, samples: 0 };
}

function price(kind: "read" | "create" | "update" | "delete" | "action") {
  // TODO: these are estimates — wire up a real price oracle per vendor agreement
  const cents: Record<string, number> = { read: 1, create: 5, update: 10, delete: 10, action: 10 };
  const c = cents[kind] ?? 5;
  return {
    oracle: "x402:price-feed-v1" as const,
    current_cents: c,
    stale_after: 300,
    tiers: [{ label: "per_request", unit: "per_request", amount_cents: c }],
  };
}

function cap(
  urn: string,
  vendor_did: string,
  summary: string,
  description: string,
  opts: {
    kind: "read" | "create" | "update" | "delete" | "action" | "query";
    side_effect_class: string;
    scopes_required: string[];
    compensation: string | null;
    privacy_zones?: string[];
    idempotency?: CapabilityNode["idempotency"];
    human_confirmation_class?: CapabilityNode["human_confirmation_class"];
    capSlug: string;
    vendor: string;
  }
): CapabilityNode {
  const pKind = (["create","update","delete","action"].includes(opts.kind) ? opts.kind : "read") as "read" | "create" | "update" | "delete" | "action";
  return {
    urn: urn as `urn:stoa:cap:${string}`,
    vendor_did: vendor_did as `did:${string}:${string}`,
    schema: schema(opts.vendor, opts.capSlug),
    embedding: deterministicEmbedding(`${urn}|${summary}`),
    attestations: vextAttestation(),
    price: price(pKind),
    reliability: reliability(),
    privacy_zones: opts.privacy_zones ?? ["US", "EU"],
    compensation: opts.compensation as `urn:stoa:cap:${string}` | null,
    side_effect_class: opts.side_effect_class,
    scopes_required: opts.scopes_required,
    deprecation: null,
    summary,
    description,
    human_confirmation_class: opts.human_confirmation_class ?? (opts.kind === "delete" ? "soft" : "none"),
    idempotency: opts.idempotency ?? (["read","query"].includes(opts.kind) ? "server-dedupe" : "client-key"),
    side_effect_kind: opts.kind as CapabilityNode["side_effect_kind"],
    updated_at: ts(),
  };
}

// ---------------------------------------------------------------------------
// GitHub — hand-curated 30 caps (real spec is >30MB; falls back here)
// repos, issues, pulls, contents, releases
// ---------------------------------------------------------------------------

export const githubCaps: CapabilityNode[] = [
  // Repos (8)
  cap("urn:stoa:cap:github.repos.list@1.0.0", "did:web:github.com",
    "List GitHub repositories for a user or org",
    "Returns repositories for the authenticated user or a specified user/org. Supports type, sort, direction, per_page, page filters.",
    { kind: "read", side_effect_class: "read.query", scopes_required: ["github:repos:read"],
      compensation: null, capSlug: "repos-list", vendor: "github" }),

  cap("urn:stoa:cap:github.repos.get@1.0.0", "did:web:github.com",
    "Get a GitHub repository",
    "Returns metadata for a single GitHub repository: name, description, topics, language, forks, stars, visibility, default_branch.",
    { kind: "read", side_effect_class: "read.query", scopes_required: ["github:repos:read"],
      compensation: null, capSlug: "repos-get", vendor: "github" }),

  cap("urn:stoa:cap:github.repos.create@1.0.0", "did:web:github.com",
    "Create a GitHub repository",
    "Creates a new repository for the authenticated user or an organization. Accepts name, description, private, auto_init, gitignore_template.",
    { kind: "create", side_effect_class: "external.github.write", scopes_required: ["github:repos:write"],
      compensation: "urn:stoa:cap:github.repos.delete@1.0.0", capSlug: "repos-create", vendor: "github" }),

  cap("urn:stoa:cap:github.repos.delete@1.0.0", "did:web:github.com",
    "Delete a GitHub repository",
    "Permanently deletes a GitHub repository. Requires admin permission. This action is irrevocable.",
    { kind: "delete", side_effect_class: "external.github.delete", scopes_required: ["github:repos:admin"],
      compensation: null, capSlug: "repos-delete", vendor: "github", human_confirmation_class: "hard" }),

  cap("urn:stoa:cap:github.repos.update@1.0.0", "did:web:github.com",
    "Update a GitHub repository",
    "Updates repository settings: name, description, private/public, default_branch, has_issues, has_wiki.",
    { kind: "update", side_effect_class: "external.github.write", scopes_required: ["github:repos:write"],
      compensation: null, capSlug: "repos-update", vendor: "github" }),

  cap("urn:stoa:cap:github.repos.search@1.0.0", "did:web:github.com",
    "Search GitHub repositories",
    "Searches public and private repositories by query string, language, stars, forks, topics. Returns paginated results.",
    { kind: "query", side_effect_class: "read.query", scopes_required: ["github:repos:read"],
      compensation: null, capSlug: "repos-search", vendor: "github" }),

  cap("urn:stoa:cap:github.repos.list-topics@1.0.0", "did:web:github.com",
    "List topics for a GitHub repository",
    "Returns all topics assigned to a repository.",
    { kind: "read", side_effect_class: "read.query", scopes_required: ["github:repos:read"],
      compensation: null, capSlug: "repos-list-topics", vendor: "github" }),

  cap("urn:stoa:cap:github.repos.list-collaborators@1.0.0", "did:web:github.com",
    "List collaborators for a GitHub repository",
    "Returns all collaborators for a repository with their permission levels.",
    { kind: "read", side_effect_class: "read.query", scopes_required: ["github:repos:read"],
      compensation: null, capSlug: "repos-list-collaborators", vendor: "github" }),

  // Issues (6)
  cap("urn:stoa:cap:github.issues.list@1.0.0", "did:web:github.com",
    "List GitHub issues",
    "Returns issues for a repository. Supports filters: state, labels, assignee, milestone, since, sort.",
    { kind: "read", side_effect_class: "read.query", scopes_required: ["github:issues:read"],
      compensation: null, capSlug: "issues-list", vendor: "github" }),

  cap("urn:stoa:cap:github.issues.get@1.0.0", "did:web:github.com",
    "Get a GitHub issue",
    "Returns a single issue by number including body, state, labels, assignees, milestone, comments count.",
    { kind: "read", side_effect_class: "read.query", scopes_required: ["github:issues:read"],
      compensation: null, capSlug: "issues-get", vendor: "github" }),

  cap("urn:stoa:cap:github.issues.create@1.0.0", "did:web:github.com",
    "Create a GitHub issue",
    "Creates an issue in a repository. Accepts title, body, assignees, labels, milestone.",
    { kind: "create", side_effect_class: "external.github.write", scopes_required: ["github:issues:write"],
      compensation: null, capSlug: "issues-create", vendor: "github" }),

  cap("urn:stoa:cap:github.issues.update@1.0.0", "did:web:github.com",
    "Update a GitHub issue",
    "Updates an issue's title, body, state (open/closed), assignees, labels, or milestone.",
    { kind: "update", side_effect_class: "external.github.write", scopes_required: ["github:issues:write"],
      compensation: null, capSlug: "issues-update", vendor: "github" }),

  cap("urn:stoa:cap:github.issues.add-labels@1.0.0", "did:web:github.com",
    "Add labels to a GitHub issue",
    "Adds one or more labels to an existing issue.",
    { kind: "update", side_effect_class: "external.github.write", scopes_required: ["github:issues:write"],
      compensation: null, capSlug: "issues-add-labels", vendor: "github" }),

  cap("urn:stoa:cap:github.issues.list-comments@1.0.0", "did:web:github.com",
    "List comments on a GitHub issue",
    "Returns all comments on an issue, sorted by created_at.",
    { kind: "read", side_effect_class: "read.query", scopes_required: ["github:issues:read"],
      compensation: null, capSlug: "issues-list-comments", vendor: "github" }),

  // Pull requests (6)
  cap("urn:stoa:cap:github.pulls.list@1.0.0", "did:web:github.com",
    "List GitHub pull requests",
    "Returns pull requests for a repository. Filters: state, head, base, sort, direction.",
    { kind: "read", side_effect_class: "read.query", scopes_required: ["github:pulls:read"],
      compensation: null, capSlug: "pulls-list", vendor: "github" }),

  cap("urn:stoa:cap:github.pulls.get@1.0.0", "did:web:github.com",
    "Get a GitHub pull request",
    "Returns a single pull request by number with merge status, reviewers, and diff stats.",
    { kind: "read", side_effect_class: "read.query", scopes_required: ["github:pulls:read"],
      compensation: null, capSlug: "pulls-get", vendor: "github" }),

  cap("urn:stoa:cap:github.pulls.create@1.0.0", "did:web:github.com",
    "Create a GitHub pull request",
    "Opens a new pull request. Accepts title, body, head branch, base branch, draft, maintainer_can_modify.",
    { kind: "create", side_effect_class: "external.github.write", scopes_required: ["github:pulls:write"],
      compensation: null, capSlug: "pulls-create", vendor: "github" }),

  cap("urn:stoa:cap:github.pulls.update@1.0.0", "did:web:github.com",
    "Update a GitHub pull request",
    "Updates a pull request's title, body, state (open/closed), or base branch.",
    { kind: "update", side_effect_class: "external.github.write", scopes_required: ["github:pulls:write"],
      compensation: null, capSlug: "pulls-update", vendor: "github" }),

  cap("urn:stoa:cap:github.pulls.merge@1.0.0", "did:web:github.com",
    "Merge a GitHub pull request",
    "Merges a pull request into its base branch. Accepts merge method (merge/squash/rebase), commit_title, commit_message.",
    { kind: "action", side_effect_class: "external.github.write", scopes_required: ["github:pulls:write"],
      compensation: null, capSlug: "pulls-merge", vendor: "github", human_confirmation_class: "soft" }),

  cap("urn:stoa:cap:github.pulls.list-reviews@1.0.0", "did:web:github.com",
    "List reviews on a GitHub pull request",
    "Returns all reviews submitted for a pull request.",
    { kind: "read", side_effect_class: "read.query", scopes_required: ["github:pulls:read"],
      compensation: null, capSlug: "pulls-list-reviews", vendor: "github" }),

  // Contents (5)
  cap("urn:stoa:cap:github.contents.get@1.0.0", "did:web:github.com",
    "Get file contents from a GitHub repo",
    "Returns the content of a file or directory at a path in a repository. Content is Base64-encoded for files.",
    { kind: "read", side_effect_class: "read.query", scopes_required: ["github:contents:read"],
      compensation: null, capSlug: "contents-get", vendor: "github" }),

  cap("urn:stoa:cap:github.contents.create@1.0.0", "did:web:github.com",
    "Create a file in a GitHub repo",
    "Creates a new file in a repository via the Contents API. Accepts path, message (commit message), content (Base64), branch.",
    { kind: "create", side_effect_class: "external.github.write", scopes_required: ["github:contents:write"],
      compensation: "urn:stoa:cap:github.contents.delete@1.0.0", capSlug: "contents-create", vendor: "github" }),

  cap("urn:stoa:cap:github.contents.update@1.0.0", "did:web:github.com",
    "Update a file in a GitHub repo",
    "Updates an existing file. Requires sha of the current file. Accepts new content (Base64), commit message, branch.",
    { kind: "update", side_effect_class: "external.github.write", scopes_required: ["github:contents:write"],
      compensation: null, capSlug: "contents-update", vendor: "github" }),

  cap("urn:stoa:cap:github.contents.delete@1.0.0", "did:web:github.com",
    "Delete a file from a GitHub repo",
    "Deletes a file from a repository. Requires sha of the file to delete. Creates a commit.",
    { kind: "delete", side_effect_class: "external.github.delete", scopes_required: ["github:contents:write"],
      compensation: null, capSlug: "contents-delete", vendor: "github", human_confirmation_class: "soft" }),

  cap("urn:stoa:cap:github.contents.list-dir@1.0.0", "did:web:github.com",
    "List directory contents in a GitHub repo",
    "Returns a directory listing at a given path in a repository at a ref.",
    { kind: "read", side_effect_class: "read.query", scopes_required: ["github:contents:read"],
      compensation: null, capSlug: "contents-list-dir", vendor: "github" }),

  // Releases (5)
  cap("urn:stoa:cap:github.releases.list@1.0.0", "did:web:github.com",
    "List GitHub releases",
    "Returns all releases for a repository, sorted by published_at descending.",
    { kind: "read", side_effect_class: "read.query", scopes_required: ["github:releases:read"],
      compensation: null, capSlug: "releases-list", vendor: "github" }),

  cap("urn:stoa:cap:github.releases.get@1.0.0", "did:web:github.com",
    "Get a GitHub release",
    "Returns a single release by id or tag name, including assets and release notes.",
    { kind: "read", side_effect_class: "read.query", scopes_required: ["github:releases:read"],
      compensation: null, capSlug: "releases-get", vendor: "github" }),

  cap("urn:stoa:cap:github.releases.create@1.0.0", "did:web:github.com",
    "Create a GitHub release",
    "Creates a new release. Accepts tag_name, target_commitish, name, body, draft, prerelease, generate_release_notes.",
    { kind: "create", side_effect_class: "external.github.write", scopes_required: ["github:releases:write"],
      compensation: "urn:stoa:cap:github.releases.delete@1.0.0", capSlug: "releases-create", vendor: "github" }),

  cap("urn:stoa:cap:github.releases.update@1.0.0", "did:web:github.com",
    "Update a GitHub release",
    "Updates a release's name, body, draft/prerelease status.",
    { kind: "update", side_effect_class: "external.github.write", scopes_required: ["github:releases:write"],
      compensation: null, capSlug: "releases-update", vendor: "github" }),

  cap("urn:stoa:cap:github.releases.delete@1.0.0", "did:web:github.com",
    "Delete a GitHub release",
    "Deletes a release. The tag associated with the release is not deleted.",
    { kind: "delete", side_effect_class: "external.github.delete", scopes_required: ["github:releases:write"],
      compensation: null, capSlug: "releases-delete", vendor: "github", human_confirmation_class: "soft" }),
];

// ---------------------------------------------------------------------------
// Linear — GraphQL-only; hand-curated 8 caps
// ---------------------------------------------------------------------------

export const linearCaps: CapabilityNode[] = [
  cap("urn:stoa:cap:linear.issues.create@1.0.0", "did:web:linear.app",
    "Create a Linear issue",
    "Creates a new issue in a Linear team. Accepts title, description (markdown), priority, assignee, labels, estimate, and dueDate. Returns the new issue id and url. Idempotent on clientMutationId.",
    { kind: "create", side_effect_class: "external.linear.write", scopes_required: ["linear:issues:write"],
      compensation: "urn:stoa:cap:linear.issues.delete@1.0.0", capSlug: "issues-create", vendor: "linear" }),

  cap("urn:stoa:cap:linear.issues.update@1.0.0", "did:web:linear.app",
    "Update a Linear issue",
    "Updates an existing Linear issue by id. Accepts any subset of title, description, priority, status, assignee, labels, estimate, dueDate.",
    { kind: "update", side_effect_class: "external.linear.write", scopes_required: ["linear:issues:write"],
      compensation: null, capSlug: "issues-update", vendor: "linear" }),

  cap("urn:stoa:cap:linear.issues.search@1.0.0", "did:web:linear.app",
    "Search Linear issues",
    "Searches Linear issues by query string, team, status, assignee, priority, or label filters. Returns paginated issue list with id, title, priority, status, assignee.",
    { kind: "query", side_effect_class: "read.query", scopes_required: ["linear:issues:read"],
      compensation: null, capSlug: "issues-search", vendor: "linear" }),

  cap("urn:stoa:cap:linear.issues.delete@1.0.0", "did:web:linear.app",
    "Delete a Linear issue",
    "Archives (soft-deletes) a Linear issue by id. Returns success boolean.",
    { kind: "delete", side_effect_class: "external.linear.delete", scopes_required: ["linear:issues:write"],
      compensation: null, capSlug: "issues-delete", vendor: "linear", human_confirmation_class: "soft" }),

  cap("urn:stoa:cap:linear.comments.create@1.0.0", "did:web:linear.app",
    "Create a comment on a Linear issue",
    "Adds a markdown comment to a Linear issue. Accepts issueId, body, and optional parentId for threaded replies.",
    { kind: "create", side_effect_class: "external.linear.write", scopes_required: ["linear:comments:write"],
      compensation: null, capSlug: "comments-create", vendor: "linear" }),

  cap("urn:stoa:cap:linear.projects.list@1.0.0", "did:web:linear.app",
    "List Linear projects",
    "Returns a paginated list of projects in the workspace. Includes id, name, description, state, and team.",
    { kind: "read", side_effect_class: "read.query", scopes_required: ["linear:projects:read"],
      compensation: null, capSlug: "projects-list", vendor: "linear" }),

  cap("urn:stoa:cap:linear.teams.list@1.0.0", "did:web:linear.app",
    "List Linear teams",
    "Returns all teams in the Linear workspace the authenticated user has access to.",
    { kind: "read", side_effect_class: "read.query", scopes_required: ["linear:teams:read"],
      compensation: null, capSlug: "teams-list", vendor: "linear" }),

  cap("urn:stoa:cap:linear.users.me@1.0.0", "did:web:linear.app",
    "Get current Linear user",
    "Returns the profile of the currently authenticated Linear user: id, name, email, displayName, avatarUrl, teams.",
    { kind: "read", side_effect_class: "read.query", scopes_required: ["linear:users:read"],
      compensation: null, capSlug: "users-me", vendor: "linear" }),
];

// ---------------------------------------------------------------------------
// HubSpot — hand-curate 12 caps (contacts/companies/deals CRUD + search)
// ---------------------------------------------------------------------------

export const hubspotCaps: CapabilityNode[] = [
  cap("urn:stoa:cap:hubspot.contacts.create@1.0.0", "did:web:hubspot.com",
    "Create a HubSpot contact",
    "Creates a contact record in HubSpot CRM. Accepts email, firstname, lastname, phone, company, jobtitle, plus any custom properties. Idempotent on email.",
    { kind: "create", side_effect_class: "external.crm.write", scopes_required: ["hubspot:contacts:write"],
      compensation: "urn:stoa:cap:hubspot.contacts.delete@1.0.0", capSlug: "contacts-create", vendor: "hubspot" }),

  cap("urn:stoa:cap:hubspot.contacts.get@1.0.0", "did:web:hubspot.com",
    "Get a HubSpot contact by ID",
    "Retrieves a single HubSpot contact by its record ID or email address.",
    { kind: "read", side_effect_class: "read.query", scopes_required: ["hubspot:contacts:read"],
      compensation: null, capSlug: "contacts-get", vendor: "hubspot" }),

  cap("urn:stoa:cap:hubspot.contacts.update@1.0.0", "did:web:hubspot.com",
    "Update a HubSpot contact",
    "Updates properties on an existing HubSpot contact by record ID.",
    { kind: "update", side_effect_class: "external.crm.write", scopes_required: ["hubspot:contacts:write"],
      compensation: null, capSlug: "contacts-update", vendor: "hubspot" }),

  cap("urn:stoa:cap:hubspot.contacts.delete@1.0.0", "did:web:hubspot.com",
    "Delete a HubSpot contact",
    "Archives (soft-deletes) a HubSpot contact by record ID.",
    { kind: "delete", side_effect_class: "external.crm.delete", scopes_required: ["hubspot:contacts:write"],
      compensation: null, capSlug: "contacts-delete", vendor: "hubspot", human_confirmation_class: "soft" }),

  cap("urn:stoa:cap:hubspot.companies.create@1.0.0", "did:web:hubspot.com",
    "Create a HubSpot company",
    "Creates a company record in HubSpot CRM. Accepts name, domain, industry, phone, city, country, plus custom properties.",
    { kind: "create", side_effect_class: "external.crm.write", scopes_required: ["hubspot:companies:write"],
      compensation: "urn:stoa:cap:hubspot.companies.delete@1.0.0", capSlug: "companies-create", vendor: "hubspot" }),

  cap("urn:stoa:cap:hubspot.companies.get@1.0.0", "did:web:hubspot.com",
    "Get a HubSpot company by ID",
    "Retrieves a single HubSpot company by record ID.",
    { kind: "read", side_effect_class: "read.query", scopes_required: ["hubspot:companies:read"],
      compensation: null, capSlug: "companies-get", vendor: "hubspot" }),

  cap("urn:stoa:cap:hubspot.companies.update@1.0.0", "did:web:hubspot.com",
    "Update a HubSpot company",
    "Updates properties on an existing HubSpot company by record ID.",
    { kind: "update", side_effect_class: "external.crm.write", scopes_required: ["hubspot:companies:write"],
      compensation: null, capSlug: "companies-update", vendor: "hubspot" }),

  cap("urn:stoa:cap:hubspot.companies.delete@1.0.0", "did:web:hubspot.com",
    "Delete a HubSpot company",
    "Archives a HubSpot company by record ID.",
    { kind: "delete", side_effect_class: "external.crm.delete", scopes_required: ["hubspot:companies:write"],
      compensation: null, capSlug: "companies-delete", vendor: "hubspot", human_confirmation_class: "soft" }),

  cap("urn:stoa:cap:hubspot.deals.create@1.0.0", "did:web:hubspot.com",
    "Create a HubSpot deal",
    "Creates a deal in HubSpot CRM pipeline. Accepts dealname, amount, dealstage, closedate, pipeline, plus associations to contacts and companies.",
    { kind: "create", side_effect_class: "external.crm.write", scopes_required: ["hubspot:deals:write"],
      compensation: "urn:stoa:cap:hubspot.deals.delete@1.0.0", capSlug: "deals-create", vendor: "hubspot" }),

  cap("urn:stoa:cap:hubspot.deals.update@1.0.0", "did:web:hubspot.com",
    "Update a HubSpot deal",
    "Updates properties on an existing HubSpot deal by record ID.",
    { kind: "update", side_effect_class: "external.crm.write", scopes_required: ["hubspot:deals:write"],
      compensation: null, capSlug: "deals-update", vendor: "hubspot" }),

  cap("urn:stoa:cap:hubspot.deals.delete@1.0.0", "did:web:hubspot.com",
    "Delete a HubSpot deal",
    "Archives a HubSpot deal by record ID.",
    { kind: "delete", side_effect_class: "external.crm.delete", scopes_required: ["hubspot:deals:write"],
      compensation: null, capSlug: "deals-delete", vendor: "hubspot", human_confirmation_class: "soft" }),

  cap("urn:stoa:cap:hubspot.search.query@1.0.0", "did:web:hubspot.com",
    "Search HubSpot CRM objects",
    "Searches contacts, companies, or deals using HubSpot's CRM search API. Accepts object type, filter groups, sorts, and properties to return. Returns paginated results.",
    { kind: "query", side_effect_class: "read.query", scopes_required: ["hubspot:crm:read"],
      compensation: null, capSlug: "search-query", vendor: "hubspot" }),
];

// ---------------------------------------------------------------------------
// Notion — no public OpenAPI; hand-curate 8 caps
// ---------------------------------------------------------------------------

export const notionCaps: CapabilityNode[] = [
  cap("urn:stoa:cap:notion.pages.create@1.0.0", "did:web:notion.so",
    "Create a Notion page",
    "Creates a new page in a Notion workspace. Accepts parent (page or database), title, icon, cover, and initial block content.",
    { kind: "create", side_effect_class: "external.notion.write", scopes_required: ["notion:pages:write"],
      compensation: "urn:stoa:cap:notion.pages.delete@1.0.0", capSlug: "pages-create", vendor: "notion" }),

  cap("urn:stoa:cap:notion.pages.update@1.0.0", "did:web:notion.so",
    "Update a Notion page",
    "Updates properties, title, icon, cover, or archived state of an existing Notion page.",
    { kind: "update", side_effect_class: "external.notion.write", scopes_required: ["notion:pages:write"],
      compensation: null, capSlug: "pages-update", vendor: "notion" }),

  cap("urn:stoa:cap:notion.pages.retrieve@1.0.0", "did:web:notion.so",
    "Retrieve a Notion page",
    "Retrieves a Notion page by its ID. Returns all properties, title, icon, cover, and parent reference.",
    { kind: "read", side_effect_class: "read.query", scopes_required: ["notion:pages:read"],
      compensation: null, capSlug: "pages-retrieve", vendor: "notion" }),

  cap("urn:stoa:cap:notion.pages.delete@1.0.0", "did:web:notion.so",
    "Archive a Notion page",
    "Archives (soft-deletes) a Notion page by setting archived=true.",
    { kind: "delete", side_effect_class: "external.notion.delete", scopes_required: ["notion:pages:write"],
      compensation: null, capSlug: "pages-delete", vendor: "notion", human_confirmation_class: "soft" }),

  cap("urn:stoa:cap:notion.databases.query@1.0.0", "did:web:notion.so",
    "Query a Notion database",
    "Queries a Notion database with filters, sorts, and pagination. Returns a list of page objects matching the query.",
    { kind: "query", side_effect_class: "read.query", scopes_required: ["notion:databases:read"],
      compensation: null, capSlug: "databases-query", vendor: "notion" }),

  cap("urn:stoa:cap:notion.databases.retrieve@1.0.0", "did:web:notion.so",
    "Retrieve a Notion database",
    "Retrieves a Notion database schema by ID, including all property definitions.",
    { kind: "read", side_effect_class: "read.query", scopes_required: ["notion:databases:read"],
      compensation: null, capSlug: "databases-retrieve", vendor: "notion" }),

  cap("urn:stoa:cap:notion.blocks.append@1.0.0", "did:web:notion.so",
    "Append blocks to a Notion page",
    "Appends one or more block objects (paragraph, heading, todo, code, etc.) to a Notion page or block.",
    { kind: "create", side_effect_class: "external.notion.write", scopes_required: ["notion:blocks:write"],
      compensation: null, capSlug: "blocks-append", vendor: "notion" }),

  cap("urn:stoa:cap:notion.search.query@1.0.0", "did:web:notion.so",
    "Search Notion workspace",
    "Searches pages and databases in the connected Notion workspace by query text, filter by type, and sort by last_edited_time.",
    { kind: "query", side_effect_class: "read.query", scopes_required: ["notion:search:read"],
      compensation: null, capSlug: "search-query", vendor: "notion" }),
];

// ---------------------------------------------------------------------------
// Resend — hand-curate 5 caps
// ---------------------------------------------------------------------------

export const resendCaps: CapabilityNode[] = [
  cap("urn:stoa:cap:resend.emails.send@1.0.0", "did:web:resend.com",
    "Send a transactional email via Resend",
    "Sends an email via Resend. Accepts from, to, subject, html/text body, reply_to, cc, bcc, headers, attachments, tags. Returns email id.",
    // Note: compensation null — sending an email is irrevocable (best-effort cancel within ~2s window via API but not guaranteed)
    { kind: "action", side_effect_class: "external.email.send", scopes_required: ["resend:emails:send"],
      compensation: null, capSlug: "emails-send", vendor: "resend", human_confirmation_class: "soft" }),

  cap("urn:stoa:cap:resend.emails.get@1.0.0", "did:web:resend.com",
    "Get a Resend email by ID",
    "Retrieves details of a previously sent email including status (queued, sent, delivered, bounced), timestamps, and metadata.",
    { kind: "read", side_effect_class: "read.query", scopes_required: ["resend:emails:read"],
      compensation: null, capSlug: "emails-get", vendor: "resend" }),

  cap("urn:stoa:cap:resend.audiences.create@1.0.0", "did:web:resend.com",
    "Create a Resend audience",
    "Creates a new contact audience (list) in Resend. Accepts name. Returns audience id.",
    { kind: "create", side_effect_class: "external.resend.write", scopes_required: ["resend:audiences:write"],
      compensation: "urn:stoa:cap:resend.audiences.delete@1.0.0", capSlug: "audiences-create", vendor: "resend" }),

  cap("urn:stoa:cap:resend.contacts.create@1.0.0", "did:web:resend.com",
    "Add a contact to a Resend audience",
    "Adds an email contact to a Resend audience. Accepts audience_id, email, first_name, last_name, unsubscribed. Idempotent on email per audience.",
    { kind: "create", side_effect_class: "external.resend.write", scopes_required: ["resend:contacts:write"],
      compensation: "urn:stoa:cap:resend.contacts.delete@1.0.0", capSlug: "contacts-create", vendor: "resend" }),

  cap("urn:stoa:cap:resend.domains.list@1.0.0", "did:web:resend.com",
    "List Resend sending domains",
    "Returns all sending domains registered in the Resend account with their verification status.",
    { kind: "read", side_effect_class: "read.query", scopes_required: ["resend:domains:read"],
      compensation: null, capSlug: "domains-list", vendor: "resend" }),
];

// ---------------------------------------------------------------------------
// PagerDuty — hand-curate 10 caps
// ---------------------------------------------------------------------------

export const pagerdutyCaps: CapabilityNode[] = [
  cap("urn:stoa:cap:pagerduty.incidents.create@1.0.0", "did:web:pagerduty.com",
    "Create a PagerDuty incident",
    "Creates an incident in PagerDuty. Accepts title, service (id), urgency, body, assignments, and escalation_policy.",
    { kind: "create", side_effect_class: "external.pagerduty.write", scopes_required: ["pagerduty:incidents:write"],
      compensation: null, capSlug: "incidents-create", vendor: "pagerduty" }),

  cap("urn:stoa:cap:pagerduty.incidents.list@1.0.0", "did:web:pagerduty.com",
    "List PagerDuty incidents",
    "Returns a paginated list of PagerDuty incidents. Supports filters: statuses, service_ids, team_ids, urgencies, date range, sort_by.",
    { kind: "read", side_effect_class: "read.query", scopes_required: ["pagerduty:incidents:read"],
      compensation: null, capSlug: "incidents-list", vendor: "pagerduty" }),

  cap("urn:stoa:cap:pagerduty.incidents.update@1.0.0", "did:web:pagerduty.com",
    "Update a PagerDuty incident",
    "Updates the status, title, urgency, assignments, or escalation_policy of an existing PagerDuty incident.",
    { kind: "update", side_effect_class: "external.pagerduty.write", scopes_required: ["pagerduty:incidents:write"],
      compensation: null, capSlug: "incidents-update", vendor: "pagerduty" }),

  cap("urn:stoa:cap:pagerduty.services.list@1.0.0", "did:web:pagerduty.com",
    "List PagerDuty services",
    "Returns all services in the PagerDuty account with their integration endpoints and escalation policies.",
    { kind: "read", side_effect_class: "read.query", scopes_required: ["pagerduty:services:read"],
      compensation: null, capSlug: "services-list", vendor: "pagerduty" }),

  cap("urn:stoa:cap:pagerduty.escalation-policies.list@1.0.0", "did:web:pagerduty.com",
    "List PagerDuty escalation policies",
    "Returns all escalation policies in the account with their rules and team associations.",
    { kind: "read", side_effect_class: "read.query", scopes_required: ["pagerduty:escalation_policies:read"],
      compensation: null, capSlug: "escalation-policies-list", vendor: "pagerduty" }),

  cap("urn:stoa:cap:pagerduty.users.list@1.0.0", "did:web:pagerduty.com",
    "List PagerDuty users",
    "Returns all users in the PagerDuty account with their contact methods and notification rules.",
    { kind: "read", side_effect_class: "read.query", scopes_required: ["pagerduty:users:read"],
      compensation: null, capSlug: "users-list", vendor: "pagerduty" }),

  cap("urn:stoa:cap:pagerduty.on-calls.list@1.0.0", "did:web:pagerduty.com",
    "List PagerDuty on-call shifts",
    "Returns the on-call schedule for escalation policies or users over a given time window.",
    { kind: "read", side_effect_class: "read.query", scopes_required: ["pagerduty:on_calls:read"],
      compensation: null, capSlug: "on-calls-list", vendor: "pagerduty" }),

  cap("urn:stoa:cap:pagerduty.log-entries.list@1.0.0", "did:web:pagerduty.com",
    "List PagerDuty log entries",
    "Returns audit log entries for an incident or service. Useful for post-incident analysis and timeline reconstruction.",
    { kind: "read", side_effect_class: "read.query", scopes_required: ["pagerduty:log_entries:read"],
      compensation: null, capSlug: "log-entries-list", vendor: "pagerduty" }),

  cap("urn:stoa:cap:pagerduty.schedules.list@1.0.0", "did:web:pagerduty.com",
    "List PagerDuty schedules",
    "Returns all on-call rotation schedules in the account.",
    { kind: "read", side_effect_class: "read.query", scopes_required: ["pagerduty:schedules:read"],
      compensation: null, capSlug: "schedules-list", vendor: "pagerduty" }),

  cap("urn:stoa:cap:pagerduty.notifications.list@1.0.0", "did:web:pagerduty.com",
    "List PagerDuty notifications",
    "Returns notifications sent for incidents over a given time window. Includes channel (email/sms/push) and delivery status.",
    { kind: "read", side_effect_class: "read.query", scopes_required: ["pagerduty:notifications:read"],
      compensation: null, capSlug: "notifications-list", vendor: "pagerduty" }),
];

// ---------------------------------------------------------------------------
// Sentry — hand-curate 12 caps
// ---------------------------------------------------------------------------

export const sentryCaps: CapabilityNode[] = [
  cap("urn:stoa:cap:sentry.organizations.list@1.0.0", "did:web:sentry.io",
    "List Sentry organizations",
    "Returns all organizations the authenticated user belongs to.",
    { kind: "read", side_effect_class: "read.query", scopes_required: ["sentry:org:read"],
      compensation: null, capSlug: "organizations-list", vendor: "sentry" }),

  cap("urn:stoa:cap:sentry.projects.list@1.0.0", "did:web:sentry.io",
    "List Sentry projects",
    "Returns all projects in a Sentry organization. Includes name, slug, platform, and date created.",
    { kind: "read", side_effect_class: "read.query", scopes_required: ["sentry:project:read"],
      compensation: null, capSlug: "projects-list", vendor: "sentry" }),

  cap("urn:stoa:cap:sentry.issues.list@1.0.0", "did:web:sentry.io",
    "List Sentry issues",
    "Returns issues (error groups) for a Sentry project. Supports query, sort, limit, cursor pagination.",
    { kind: "read", side_effect_class: "read.query", scopes_required: ["sentry:issue:read"],
      compensation: null, capSlug: "issues-list", vendor: "sentry" }),

  cap("urn:stoa:cap:sentry.issues.update@1.0.0", "did:web:sentry.io",
    "Update a Sentry issue",
    "Updates an issue status (resolved, ignored, unresolved), assignee, or merge/unmerge. Accepts isPublic, hasSeen, isBookmarked.",
    { kind: "update", side_effect_class: "external.sentry.write", scopes_required: ["sentry:issue:write"],
      compensation: null, capSlug: "issues-update", vendor: "sentry" }),

  cap("urn:stoa:cap:sentry.events.list@1.0.0", "did:web:sentry.io",
    "List events for a Sentry issue",
    "Returns raw error events for a Sentry issue, including stack traces, breadcrumbs, and context.",
    { kind: "read", side_effect_class: "read.query", scopes_required: ["sentry:event:read"],
      compensation: null, capSlug: "events-list", vendor: "sentry" }),

  cap("urn:stoa:cap:sentry.releases.create@1.0.0", "did:web:sentry.io",
    "Create a Sentry release",
    "Creates a release in Sentry for version tracking. Accepts version, projects, dateReleased, refs (commit SHAs).",
    { kind: "create", side_effect_class: "external.sentry.write", scopes_required: ["sentry:release:write"],
      compensation: null, capSlug: "releases-create", vendor: "sentry" }),

  cap("urn:stoa:cap:sentry.alerts.create@1.0.0", "did:web:sentry.io",
    "Create a Sentry alert rule",
    "Creates a metric or performance alert rule for a Sentry project. Accepts name, dataset, query, aggregate, timeWindow, triggers, actions.",
    { kind: "create", side_effect_class: "external.sentry.write", scopes_required: ["sentry:alerts:write"],
      compensation: "urn:stoa:cap:sentry.alerts.delete@1.0.0", capSlug: "alerts-create", vendor: "sentry" }),

  cap("urn:stoa:cap:sentry.teams.list@1.0.0", "did:web:sentry.io",
    "List Sentry teams",
    "Returns all teams in a Sentry organization.",
    { kind: "read", side_effect_class: "read.query", scopes_required: ["sentry:team:read"],
      compensation: null, capSlug: "teams-list", vendor: "sentry" }),

  cap("urn:stoa:cap:sentry.members.list@1.0.0", "did:web:sentry.io",
    "List Sentry organization members",
    "Returns all members of a Sentry organization with their roles and team memberships.",
    { kind: "read", side_effect_class: "read.query", scopes_required: ["sentry:member:read"],
      compensation: null, capSlug: "members-list", vendor: "sentry" }),

  cap("urn:stoa:cap:sentry.sessions.list@1.0.0", "did:web:sentry.io",
    "List Sentry release health sessions",
    "Returns session data for crash-free rate and adoption tracking. Accepts project, environment, field, groupBy, interval.",
    { kind: "read", side_effect_class: "read.query", scopes_required: ["sentry:release:read"],
      compensation: null, capSlug: "sessions-list", vendor: "sentry" }),

  cap("urn:stoa:cap:sentry.organization-stats.get@1.0.0", "did:web:sentry.io",
    "Get Sentry organization stats",
    "Returns aggregated event stats for a Sentry organization by project, outcome, or category over a time range.",
    { kind: "read", side_effect_class: "read.query", scopes_required: ["sentry:org:read"],
      compensation: null, capSlug: "organization-stats-get", vendor: "sentry" }),

  cap("urn:stoa:cap:sentry.project-stats.get@1.0.0", "did:web:sentry.io",
    "Get Sentry project stats",
    "Returns per-project event volume, error rates, and transaction stats over a configurable time window.",
    { kind: "read", side_effect_class: "read.query", scopes_required: ["sentry:project:read"],
      compensation: null, capSlug: "project-stats-get", vendor: "sentry" }),
];

// ---------------------------------------------------------------------------
// Cal.com — hand-curate 8 caps
// ---------------------------------------------------------------------------

export const calcomCaps: CapabilityNode[] = [
  cap("urn:stoa:cap:calcom.events.create@1.0.0", "did:web:cal.com",
    "Create a Cal.com event type",
    "Creates a new event type in Cal.com. Accepts title, slug, length (minutes), description, locations, and scheduling settings.",
    { kind: "create", side_effect_class: "external.calcom.write", scopes_required: ["calcom:event_types:write"],
      compensation: "urn:stoa:cap:calcom.events.delete@1.0.0", capSlug: "events-create", vendor: "calcom" }),

  cap("urn:stoa:cap:calcom.events.update@1.0.0", "did:web:cal.com",
    "Update a Cal.com event type",
    "Updates an existing Cal.com event type by ID. Accepts any subset of title, slug, length, description, hidden, requiresConfirmation.",
    { kind: "update", side_effect_class: "external.calcom.write", scopes_required: ["calcom:event_types:write"],
      compensation: null, capSlug: "events-update", vendor: "calcom" }),

  cap("urn:stoa:cap:calcom.events.delete@1.0.0", "did:web:cal.com",
    "Delete a Cal.com event type",
    "Deletes an event type from Cal.com by ID.",
    { kind: "delete", side_effect_class: "external.calcom.delete", scopes_required: ["calcom:event_types:write"],
      compensation: null, capSlug: "events-delete", vendor: "calcom", human_confirmation_class: "soft" }),

  cap("urn:stoa:cap:calcom.availability.find@1.0.0", "did:web:cal.com",
    "Find available booking slots on Cal.com",
    "Returns available time slots for an event type within a date range. Accepts eventTypeId, startTime, endTime, timeZone.",
    { kind: "read", side_effect_class: "read.query", scopes_required: ["calcom:availability:read"],
      compensation: null, capSlug: "availability-find", vendor: "calcom" }),

  cap("urn:stoa:cap:calcom.event-types.list@1.0.0", "did:web:cal.com",
    "List Cal.com event types",
    "Returns all event types for the authenticated user or team.",
    { kind: "read", side_effect_class: "read.query", scopes_required: ["calcom:event_types:read"],
      compensation: null, capSlug: "event-types-list", vendor: "calcom" }),

  cap("urn:stoa:cap:calcom.bookings.create@1.0.0", "did:web:cal.com",
    "Create a Cal.com booking",
    "Creates a booking for an event type. Accepts eventTypeId, start, end, name, email, timeZone, metadata, and custom responses.",
    { kind: "create", side_effect_class: "external.calcom.write", scopes_required: ["calcom:bookings:write"],
      compensation: "urn:stoa:cap:calcom.bookings.cancel@1.0.0", capSlug: "bookings-create", vendor: "calcom" }),

  cap("urn:stoa:cap:calcom.bookings.list@1.0.0", "did:web:cal.com",
    "List Cal.com bookings",
    "Returns bookings for the authenticated user. Supports filters: status (upcoming/past/cancelled), eventTypeId, attendeeEmail, dateRange.",
    { kind: "read", side_effect_class: "read.query", scopes_required: ["calcom:bookings:read"],
      compensation: null, capSlug: "bookings-list", vendor: "calcom" }),

  cap("urn:stoa:cap:calcom.schedules.list@1.0.0", "did:web:cal.com",
    "List Cal.com schedules",
    "Returns all availability schedules for the authenticated user, including working hours and date overrides.",
    { kind: "read", side_effect_class: "read.query", scopes_required: ["calcom:schedules:read"],
      compensation: null, capSlug: "schedules-list", vendor: "calcom" }),
];
