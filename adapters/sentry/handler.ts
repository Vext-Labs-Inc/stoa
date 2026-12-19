/**
 * adapters/sentry/handler.ts
 *
 * Auto-generated handler stubs for sentry adapter.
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

export async function sentry_organizations_list(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://sentry.io/api/0/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.SENTRY_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:sentry.organizations.list@1.0.0", input });
}

export async function sentry_projects_list(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://sentry.io/api/0/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.SENTRY_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:sentry.projects.list@1.0.0", input });
}

export async function sentry_issues_list(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://sentry.io/api/0/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.SENTRY_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:sentry.issues.list@1.0.0", input });
}

export async function sentry_issues_update(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://sentry.io/api/0/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.SENTRY_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:sentry.issues.update@1.0.0", input });
}

export async function sentry_events_list(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://sentry.io/api/0/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.SENTRY_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:sentry.events.list@1.0.0", input });
}

export async function sentry_releases_create(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://sentry.io/api/0/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.SENTRY_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:sentry.releases.create@1.0.0", input });
}

export async function sentry_alerts_create(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://sentry.io/api/0/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.SENTRY_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:sentry.alerts.create@1.0.0", input });
}

export async function sentry_teams_list(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://sentry.io/api/0/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.SENTRY_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:sentry.teams.list@1.0.0", input });
}

export async function sentry_members_list(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://sentry.io/api/0/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.SENTRY_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:sentry.members.list@1.0.0", input });
}

export async function sentry_sessions_list(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://sentry.io/api/0/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.SENTRY_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:sentry.sessions.list@1.0.0", input });
}

export async function sentry_organization_stats_get(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://sentry.io/api/0/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.SENTRY_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:sentry.organization-stats.get@1.0.0", input });
}

export async function sentry_project_stats_get(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://sentry.io/api/0/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.SENTRY_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:sentry.project-stats.get@1.0.0", input });
}

// ---------------------------------------------------------------------------
// Registry — maps URN → handler function
// ---------------------------------------------------------------------------

export const ADAPTER_REGISTRY: Record<string, AdapterFn> = {
  "urn:stoa:cap:sentry.organizations.list@1.0.0": sentry_organizations_list,
  // Version-less fallback
  "urn:stoa:cap:sentry.organizations.list": sentry_organizations_list,
  "urn:stoa:cap:sentry.projects.list@1.0.0": sentry_projects_list,
  // Version-less fallback
  "urn:stoa:cap:sentry.projects.list": sentry_projects_list,
  "urn:stoa:cap:sentry.issues.list@1.0.0": sentry_issues_list,
  // Version-less fallback
  "urn:stoa:cap:sentry.issues.list": sentry_issues_list,
  "urn:stoa:cap:sentry.issues.update@1.0.0": sentry_issues_update,
  // Version-less fallback
  "urn:stoa:cap:sentry.issues.update": sentry_issues_update,
  "urn:stoa:cap:sentry.events.list@1.0.0": sentry_events_list,
  // Version-less fallback
  "urn:stoa:cap:sentry.events.list": sentry_events_list,
  "urn:stoa:cap:sentry.releases.create@1.0.0": sentry_releases_create,
  // Version-less fallback
  "urn:stoa:cap:sentry.releases.create": sentry_releases_create,
  "urn:stoa:cap:sentry.alerts.create@1.0.0": sentry_alerts_create,
  // Version-less fallback
  "urn:stoa:cap:sentry.alerts.create": sentry_alerts_create,
  "urn:stoa:cap:sentry.teams.list@1.0.0": sentry_teams_list,
  // Version-less fallback
  "urn:stoa:cap:sentry.teams.list": sentry_teams_list,
  "urn:stoa:cap:sentry.members.list@1.0.0": sentry_members_list,
  // Version-less fallback
  "urn:stoa:cap:sentry.members.list": sentry_members_list,
  "urn:stoa:cap:sentry.sessions.list@1.0.0": sentry_sessions_list,
  // Version-less fallback
  "urn:stoa:cap:sentry.sessions.list": sentry_sessions_list,
  "urn:stoa:cap:sentry.organization-stats.get@1.0.0": sentry_organization_stats_get,
  // Version-less fallback
  "urn:stoa:cap:sentry.organization-stats.get": sentry_organization_stats_get,
  "urn:stoa:cap:sentry.project-stats.get@1.0.0": sentry_project_stats_get,
  // Version-less fallback
  "urn:stoa:cap:sentry.project-stats.get": sentry_project_stats_get,
};
