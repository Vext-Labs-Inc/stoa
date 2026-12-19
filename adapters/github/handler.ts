/**
 * adapters/github/handler.ts
 *
 * Auto-generated handler stubs for github adapter.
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

export async function github_repos_list(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.github.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.GITHUB_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:github.repos.list@1.0.0", input });
}

export async function github_repos_get(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.github.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.GITHUB_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:github.repos.get@1.0.0", input });
}

export async function github_repos_create(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.github.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.GITHUB_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:github.repos.create@1.0.0", input });
}

export async function github_repos_delete(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.github.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.GITHUB_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:github.repos.delete@1.0.0", input });
}

export async function github_repos_update(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.github.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.GITHUB_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:github.repos.update@1.0.0", input });
}

export async function github_repos_search(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.github.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.GITHUB_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:github.repos.search@1.0.0", input });
}

export async function github_repos_list_topics(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.github.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.GITHUB_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:github.repos.list-topics@1.0.0", input });
}

export async function github_repos_list_collaborators(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.github.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.GITHUB_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:github.repos.list-collaborators@1.0.0", input });
}

export async function github_issues_list(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.github.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.GITHUB_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:github.issues.list@1.0.0", input });
}

export async function github_issues_get(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.github.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.GITHUB_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:github.issues.get@1.0.0", input });
}

export async function github_issues_create(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.github.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.GITHUB_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:github.issues.create@1.0.0", input });
}

export async function github_issues_update(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.github.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.GITHUB_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:github.issues.update@1.0.0", input });
}

export async function github_issues_add_labels(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.github.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.GITHUB_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:github.issues.add-labels@1.0.0", input });
}

export async function github_issues_list_comments(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.github.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.GITHUB_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:github.issues.list-comments@1.0.0", input });
}

export async function github_pulls_list(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.github.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.GITHUB_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:github.pulls.list@1.0.0", input });
}

export async function github_pulls_get(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.github.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.GITHUB_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:github.pulls.get@1.0.0", input });
}

export async function github_pulls_create(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.github.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.GITHUB_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:github.pulls.create@1.0.0", input });
}

export async function github_pulls_update(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.github.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.GITHUB_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:github.pulls.update@1.0.0", input });
}

export async function github_pulls_merge(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.github.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.GITHUB_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:github.pulls.merge@1.0.0", input });
}

export async function github_pulls_list_reviews(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.github.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.GITHUB_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:github.pulls.list-reviews@1.0.0", input });
}

export async function github_contents_get(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.github.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.GITHUB_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:github.contents.get@1.0.0", input });
}

export async function github_contents_create(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.github.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.GITHUB_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:github.contents.create@1.0.0", input });
}

export async function github_contents_update(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.github.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.GITHUB_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:github.contents.update@1.0.0", input });
}

export async function github_contents_delete(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.github.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.GITHUB_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:github.contents.delete@1.0.0", input });
}

export async function github_contents_list_dir(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.github.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.GITHUB_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:github.contents.list-dir@1.0.0", input });
}

export async function github_releases_list(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.github.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.GITHUB_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:github.releases.list@1.0.0", input });
}

export async function github_releases_get(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.github.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.GITHUB_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:github.releases.get@1.0.0", input });
}

export async function github_releases_create(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.github.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.GITHUB_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:github.releases.create@1.0.0", input });
}

export async function github_releases_update(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.github.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.GITHUB_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:github.releases.update@1.0.0", input });
}

export async function github_releases_delete(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://api.github.com/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.GITHUB_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:github.releases.delete@1.0.0", input });
}

// ---------------------------------------------------------------------------
// Registry — maps URN → handler function
// ---------------------------------------------------------------------------

export const ADAPTER_REGISTRY: Record<string, AdapterFn> = {
  "urn:stoa:cap:github.repos.list@1.0.0": github_repos_list,
  // Version-less fallback
  "urn:stoa:cap:github.repos.list": github_repos_list,
  "urn:stoa:cap:github.repos.get@1.0.0": github_repos_get,
  // Version-less fallback
  "urn:stoa:cap:github.repos.get": github_repos_get,
  "urn:stoa:cap:github.repos.create@1.0.0": github_repos_create,
  // Version-less fallback
  "urn:stoa:cap:github.repos.create": github_repos_create,
  "urn:stoa:cap:github.repos.delete@1.0.0": github_repos_delete,
  // Version-less fallback
  "urn:stoa:cap:github.repos.delete": github_repos_delete,
  "urn:stoa:cap:github.repos.update@1.0.0": github_repos_update,
  // Version-less fallback
  "urn:stoa:cap:github.repos.update": github_repos_update,
  "urn:stoa:cap:github.repos.search@1.0.0": github_repos_search,
  // Version-less fallback
  "urn:stoa:cap:github.repos.search": github_repos_search,
  "urn:stoa:cap:github.repos.list-topics@1.0.0": github_repos_list_topics,
  // Version-less fallback
  "urn:stoa:cap:github.repos.list-topics": github_repos_list_topics,
  "urn:stoa:cap:github.repos.list-collaborators@1.0.0": github_repos_list_collaborators,
  // Version-less fallback
  "urn:stoa:cap:github.repos.list-collaborators": github_repos_list_collaborators,
  "urn:stoa:cap:github.issues.list@1.0.0": github_issues_list,
  // Version-less fallback
  "urn:stoa:cap:github.issues.list": github_issues_list,
  "urn:stoa:cap:github.issues.get@1.0.0": github_issues_get,
  // Version-less fallback
  "urn:stoa:cap:github.issues.get": github_issues_get,
  "urn:stoa:cap:github.issues.create@1.0.0": github_issues_create,
  // Version-less fallback
  "urn:stoa:cap:github.issues.create": github_issues_create,
  "urn:stoa:cap:github.issues.update@1.0.0": github_issues_update,
  // Version-less fallback
  "urn:stoa:cap:github.issues.update": github_issues_update,
  "urn:stoa:cap:github.issues.add-labels@1.0.0": github_issues_add_labels,
  // Version-less fallback
  "urn:stoa:cap:github.issues.add-labels": github_issues_add_labels,
  "urn:stoa:cap:github.issues.list-comments@1.0.0": github_issues_list_comments,
  // Version-less fallback
  "urn:stoa:cap:github.issues.list-comments": github_issues_list_comments,
  "urn:stoa:cap:github.pulls.list@1.0.0": github_pulls_list,
  // Version-less fallback
  "urn:stoa:cap:github.pulls.list": github_pulls_list,
  "urn:stoa:cap:github.pulls.get@1.0.0": github_pulls_get,
  // Version-less fallback
  "urn:stoa:cap:github.pulls.get": github_pulls_get,
  "urn:stoa:cap:github.pulls.create@1.0.0": github_pulls_create,
  // Version-less fallback
  "urn:stoa:cap:github.pulls.create": github_pulls_create,
  "urn:stoa:cap:github.pulls.update@1.0.0": github_pulls_update,
  // Version-less fallback
  "urn:stoa:cap:github.pulls.update": github_pulls_update,
  "urn:stoa:cap:github.pulls.merge@1.0.0": github_pulls_merge,
  // Version-less fallback
  "urn:stoa:cap:github.pulls.merge": github_pulls_merge,
  "urn:stoa:cap:github.pulls.list-reviews@1.0.0": github_pulls_list_reviews,
  // Version-less fallback
  "urn:stoa:cap:github.pulls.list-reviews": github_pulls_list_reviews,
  "urn:stoa:cap:github.contents.get@1.0.0": github_contents_get,
  // Version-less fallback
  "urn:stoa:cap:github.contents.get": github_contents_get,
  "urn:stoa:cap:github.contents.create@1.0.0": github_contents_create,
  // Version-less fallback
  "urn:stoa:cap:github.contents.create": github_contents_create,
  "urn:stoa:cap:github.contents.update@1.0.0": github_contents_update,
  // Version-less fallback
  "urn:stoa:cap:github.contents.update": github_contents_update,
  "urn:stoa:cap:github.contents.delete@1.0.0": github_contents_delete,
  // Version-less fallback
  "urn:stoa:cap:github.contents.delete": github_contents_delete,
  "urn:stoa:cap:github.contents.list-dir@1.0.0": github_contents_list_dir,
  // Version-less fallback
  "urn:stoa:cap:github.contents.list-dir": github_contents_list_dir,
  "urn:stoa:cap:github.releases.list@1.0.0": github_releases_list,
  // Version-less fallback
  "urn:stoa:cap:github.releases.list": github_releases_list,
  "urn:stoa:cap:github.releases.get@1.0.0": github_releases_get,
  // Version-less fallback
  "urn:stoa:cap:github.releases.get": github_releases_get,
  "urn:stoa:cap:github.releases.create@1.0.0": github_releases_create,
  // Version-less fallback
  "urn:stoa:cap:github.releases.create": github_releases_create,
  "urn:stoa:cap:github.releases.update@1.0.0": github_releases_update,
  // Version-less fallback
  "urn:stoa:cap:github.releases.update": github_releases_update,
  "urn:stoa:cap:github.releases.delete@1.0.0": github_releases_delete,
  // Version-less fallback
  "urn:stoa:cap:github.releases.delete": github_releases_delete,
};
