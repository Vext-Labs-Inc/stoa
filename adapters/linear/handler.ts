/**
 * adapters/linear/handler.ts
 *
 * Auto-generated handler stubs for linear adapter.
 * Each function builds the correct Stoa wire envelope but makes NO real API call.
 * Replace the TODO sections with real undici fetch calls once vendor keys are configured.
 *
 * Shape matches edge/src/adapters/index.ts AdapterFn.
 */

import { request } from "undici";

export interface AdapterResult {
  ok: boolean;
  output?: Record<string, unknown>;
  inputHash?: string;
  outputHash?: string;
  error?: {
    code: string;
    message: string;
    remediation: { hint: string; retry_after_ms: number | null };
  };
}

export type AdapterFn = (input: Record<string, unknown>) => Promise<AdapterResult>;

// ---------------------------------------------------------------------------
// Stub helpers
// ---------------------------------------------------------------------------

function stubOk(output: Record<string, unknown>): AdapterResult {
  return { ok: true, output, inputHash: "stub", outputHash: "stub" };
}

// ---------------------------------------------------------------------------
// Per-capability handlers
// ---------------------------------------------------------------------------

export async function linear_issues_create(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.linear.app/graphql/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.LINEAR_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:linear.issues.create@1.0.0", input });
}

export async function linear_issues_update(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.linear.app/graphql/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.LINEAR_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:linear.issues.update@1.0.0", input });
}

export async function linear_issues_search(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.linear.app/graphql/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.LINEAR_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:linear.issues.search@1.0.0", input });
}

export async function linear_issues_delete(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.linear.app/graphql/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.LINEAR_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:linear.issues.delete@1.0.0", input });
}

export async function linear_comments_create(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.linear.app/graphql/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.LINEAR_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:linear.comments.create@1.0.0", input });
}

export async function linear_projects_list(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.linear.app/graphql/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.LINEAR_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:linear.projects.list@1.0.0", input });
}

export async function linear_teams_list(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.linear.app/graphql/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.LINEAR_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:linear.teams.list@1.0.0", input });
}

export async function linear_users_me(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.linear.app/graphql/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.LINEAR_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:linear.users.me@1.0.0", input });
}

// ---------------------------------------------------------------------------
// Registry — maps URN → handler function
// ---------------------------------------------------------------------------

export const ADAPTER_REGISTRY: Record<string, AdapterFn> = {
  "urn:stoa:cap:linear.issues.create@1.0.0": linear_issues_create,
  // Version-less fallback
  "urn:stoa:cap:linear.issues.create": linear_issues_create,
  "urn:stoa:cap:linear.issues.update@1.0.0": linear_issues_update,
  // Version-less fallback
  "urn:stoa:cap:linear.issues.update": linear_issues_update,
  "urn:stoa:cap:linear.issues.search@1.0.0": linear_issues_search,
  // Version-less fallback
  "urn:stoa:cap:linear.issues.search": linear_issues_search,
  "urn:stoa:cap:linear.issues.delete@1.0.0": linear_issues_delete,
  // Version-less fallback
  "urn:stoa:cap:linear.issues.delete": linear_issues_delete,
  "urn:stoa:cap:linear.comments.create@1.0.0": linear_comments_create,
  // Version-less fallback
  "urn:stoa:cap:linear.comments.create": linear_comments_create,
  "urn:stoa:cap:linear.projects.list@1.0.0": linear_projects_list,
  // Version-less fallback
  "urn:stoa:cap:linear.projects.list": linear_projects_list,
  "urn:stoa:cap:linear.teams.list@1.0.0": linear_teams_list,
  // Version-less fallback
  "urn:stoa:cap:linear.teams.list": linear_teams_list,
  "urn:stoa:cap:linear.users.me@1.0.0": linear_users_me,
  // Version-less fallback
  "urn:stoa:cap:linear.users.me": linear_users_me,
};
