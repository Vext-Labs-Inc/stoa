/**
 * adapters/slack/handler.ts
 *
 * Auto-generated handler stubs for slack adapter.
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

export async function slack_admin_apps_approve_create(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://slack.com/api/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.SLACK_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:slack.admin-apps-approve.create@1.7.0", input });
}

export async function slack_admin_apps_approved_list_list(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://slack.com/api/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.SLACK_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:slack.admin-apps-approved-list.list@1.7.0", input });
}

export async function slack_admin_apps_requests_list_list(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://slack.com/api/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.SLACK_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:slack.admin-apps-requests-list.list@1.7.0", input });
}

export async function slack_admin_apps_restrict_create(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://slack.com/api/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.SLACK_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:slack.admin-apps-restrict.create@1.7.0", input });
}

export async function slack_admin_apps_restricted_list_list(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://slack.com/api/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.SLACK_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:slack.admin-apps-restricted-list.list@1.7.0", input });
}

export async function slack_admin_conversations_archive_create(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://slack.com/api/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.SLACK_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:slack.admin-conversations-archive.create@1.7.0", input });
}

export async function slack_admin_conversations_converttoprivate_create(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://slack.com/api/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.SLACK_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:slack.admin-conversations-converttoprivate.create@1.7.0", input });
}

export async function slack_admin_conversations_create_create(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://slack.com/api/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.SLACK_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:slack.admin-conversations-create.create@1.7.0", input });
}

export async function slack_admin_conversations_delete_create(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://slack.com/api/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.SLACK_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:slack.admin-conversations-delete.create@1.7.0", input });
}

export async function slack_admin_conversations_disconnectshared_create(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://slack.com/api/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.SLACK_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:slack.admin-conversations-disconnectshared.create@1.7.0", input });
}

export async function slack_admin_conversations_ekm_listoriginalconnectedchannelinfo_list(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://slack.com/api/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.SLACK_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:slack.admin-conversations-ekm-listoriginalconnectedchannelinfo.list@1.7.0", input });
}

export async function slack_admin_conversations_getconversationprefs_list(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://slack.com/api/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.SLACK_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:slack.admin-conversations-getconversationprefs.list@1.7.0", input });
}

export async function slack_admin_conversations_getteams_list(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://slack.com/api/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.SLACK_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:slack.admin-conversations-getteams.list@1.7.0", input });
}

export async function slack_admin_conversations_invite_create(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://slack.com/api/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.SLACK_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:slack.admin-conversations-invite.create@1.7.0", input });
}

export async function slack_admin_conversations_rename_create(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://slack.com/api/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.SLACK_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:slack.admin-conversations-rename.create@1.7.0", input });
}

export async function slack_admin_conversations_restrictaccess_addgroup_create(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://slack.com/api/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.SLACK_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:slack.admin-conversations-restrictaccess-addgroup.create@1.7.0", input });
}

export async function slack_admin_conversations_restrictaccess_listgroups_list(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://slack.com/api/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.SLACK_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:slack.admin-conversations-restrictaccess-listgroups.list@1.7.0", input });
}

export async function slack_admin_conversations_restrictaccess_removegroup_create(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://slack.com/api/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.SLACK_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:slack.admin-conversations-restrictaccess-removegroup.create@1.7.0", input });
}

export async function slack_admin_conversations_search_list(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://slack.com/api/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.SLACK_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:slack.admin-conversations-search.list@1.7.0", input });
}

export async function slack_admin_conversations_setconversationprefs_create(
  input: Record<string, unknown>,
): Promise<AdapterResult> {
  // TODO: real call when vendor key is configured
  // const res = await request("https://slack.com/api/...", {
  //   method: "POST",
  //   headers: { Authorization: `Bearer ${process.env.SLACK_API_KEY}` },
  //   body: JSON.stringify(input),
  // });
  // const body = await res.body.json();
  return stubOk({ stub: true, urn: "urn:stoa:cap:slack.admin-conversations-setconversationprefs.create@1.7.0", input });
}

// ---------------------------------------------------------------------------
// Registry — maps URN → handler function
// ---------------------------------------------------------------------------

export const ADAPTER_REGISTRY: Record<string, AdapterFn> = {
  "urn:stoa:cap:slack.admin-apps-approve.create@1.7.0": slack_admin_apps_approve_create,
  // Version-less fallback
  "urn:stoa:cap:slack.admin-apps-approve.create": slack_admin_apps_approve_create,
  "urn:stoa:cap:slack.admin-apps-approved-list.list@1.7.0": slack_admin_apps_approved_list_list,
  // Version-less fallback
  "urn:stoa:cap:slack.admin-apps-approved-list.list": slack_admin_apps_approved_list_list,
  "urn:stoa:cap:slack.admin-apps-requests-list.list@1.7.0": slack_admin_apps_requests_list_list,
  // Version-less fallback
  "urn:stoa:cap:slack.admin-apps-requests-list.list": slack_admin_apps_requests_list_list,
  "urn:stoa:cap:slack.admin-apps-restrict.create@1.7.0": slack_admin_apps_restrict_create,
  // Version-less fallback
  "urn:stoa:cap:slack.admin-apps-restrict.create": slack_admin_apps_restrict_create,
  "urn:stoa:cap:slack.admin-apps-restricted-list.list@1.7.0": slack_admin_apps_restricted_list_list,
  // Version-less fallback
  "urn:stoa:cap:slack.admin-apps-restricted-list.list": slack_admin_apps_restricted_list_list,
  "urn:stoa:cap:slack.admin-conversations-archive.create@1.7.0": slack_admin_conversations_archive_create,
  // Version-less fallback
  "urn:stoa:cap:slack.admin-conversations-archive.create": slack_admin_conversations_archive_create,
  "urn:stoa:cap:slack.admin-conversations-converttoprivate.create@1.7.0": slack_admin_conversations_converttoprivate_create,
  // Version-less fallback
  "urn:stoa:cap:slack.admin-conversations-converttoprivate.create": slack_admin_conversations_converttoprivate_create,
  "urn:stoa:cap:slack.admin-conversations-create.create@1.7.0": slack_admin_conversations_create_create,
  // Version-less fallback
  "urn:stoa:cap:slack.admin-conversations-create.create": slack_admin_conversations_create_create,
  "urn:stoa:cap:slack.admin-conversations-delete.create@1.7.0": slack_admin_conversations_delete_create,
  // Version-less fallback
  "urn:stoa:cap:slack.admin-conversations-delete.create": slack_admin_conversations_delete_create,
  "urn:stoa:cap:slack.admin-conversations-disconnectshared.create@1.7.0": slack_admin_conversations_disconnectshared_create,
  // Version-less fallback
  "urn:stoa:cap:slack.admin-conversations-disconnectshared.create": slack_admin_conversations_disconnectshared_create,
  "urn:stoa:cap:slack.admin-conversations-ekm-listoriginalconnectedchannelinfo.list@1.7.0": slack_admin_conversations_ekm_listoriginalconnectedchannelinfo_list,
  // Version-less fallback
  "urn:stoa:cap:slack.admin-conversations-ekm-listoriginalconnectedchannelinfo.list": slack_admin_conversations_ekm_listoriginalconnectedchannelinfo_list,
  "urn:stoa:cap:slack.admin-conversations-getconversationprefs.list@1.7.0": slack_admin_conversations_getconversationprefs_list,
  // Version-less fallback
  "urn:stoa:cap:slack.admin-conversations-getconversationprefs.list": slack_admin_conversations_getconversationprefs_list,
  "urn:stoa:cap:slack.admin-conversations-getteams.list@1.7.0": slack_admin_conversations_getteams_list,
  // Version-less fallback
  "urn:stoa:cap:slack.admin-conversations-getteams.list": slack_admin_conversations_getteams_list,
  "urn:stoa:cap:slack.admin-conversations-invite.create@1.7.0": slack_admin_conversations_invite_create,
  // Version-less fallback
  "urn:stoa:cap:slack.admin-conversations-invite.create": slack_admin_conversations_invite_create,
  "urn:stoa:cap:slack.admin-conversations-rename.create@1.7.0": slack_admin_conversations_rename_create,
  // Version-less fallback
  "urn:stoa:cap:slack.admin-conversations-rename.create": slack_admin_conversations_rename_create,
  "urn:stoa:cap:slack.admin-conversations-restrictaccess-addgroup.create@1.7.0": slack_admin_conversations_restrictaccess_addgroup_create,
  // Version-less fallback
  "urn:stoa:cap:slack.admin-conversations-restrictaccess-addgroup.create": slack_admin_conversations_restrictaccess_addgroup_create,
  "urn:stoa:cap:slack.admin-conversations-restrictaccess-listgroups.list@1.7.0": slack_admin_conversations_restrictaccess_listgroups_list,
  // Version-less fallback
  "urn:stoa:cap:slack.admin-conversations-restrictaccess-listgroups.list": slack_admin_conversations_restrictaccess_listgroups_list,
  "urn:stoa:cap:slack.admin-conversations-restrictaccess-removegroup.create@1.7.0": slack_admin_conversations_restrictaccess_removegroup_create,
  // Version-less fallback
  "urn:stoa:cap:slack.admin-conversations-restrictaccess-removegroup.create": slack_admin_conversations_restrictaccess_removegroup_create,
  "urn:stoa:cap:slack.admin-conversations-search.list@1.7.0": slack_admin_conversations_search_list,
  // Version-less fallback
  "urn:stoa:cap:slack.admin-conversations-search.list": slack_admin_conversations_search_list,
  "urn:stoa:cap:slack.admin-conversations-setconversationprefs.create@1.7.0": slack_admin_conversations_setconversationprefs_create,
  // Version-less fallback
  "urn:stoa:cap:slack.admin-conversations-setconversationprefs.create": slack_admin_conversations_setconversationprefs_create,
};
