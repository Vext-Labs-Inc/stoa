/**
 * manifest.ts — Stoa capability manifest for @stoa/server-git.
 */

export const MANIFEST = {
  spec_version: "stoa-0.1",
  manifest_id: "stoa-server-git",
  manifest_version: "1.0.0",
  vendor: {
    name: "Stoa Reference Server — Git",
    homepage: "https://github.com/Vext-Labs-Inc/stoa",
    support_email: "juwel@vextlabs.ai",
    did: "did:web:stoa-git.vext.ai",
    verified: false,
  },
  capabilities: [
    {
      id: "git.clone",
      urn: "urn:stoa:cap:git.clone@1.0.0",
      summary: "Clone a public git repository URL into the sandbox. HTTPS/git:// only; no SSH push.",
      privacy_class: "INTERNAL",
      side_effects: {
        kind: "create",
        idempotency: "client-key",
        side_effect_class: "external.git.clone",
        destructive: false,
        requires_confirmation: false,
        rate_class: "write",
      },
      inputs: {
        url: { type: "string", description: "Public HTTPS or git:// clone URL." },
        dest: { type: "string", description: "Relative destination directory name within the sandbox." },
      },
      outputs: {
        url: { type: "string" },
        dest: { type: "string" },
        repo_path: { type: "string" },
        cloned_at: { type: "string", format: "date-time" },
      },
      errors: [
        { code: "forbidden", remediation: "use-a-safe-https-or-git-url" },
        { code: "service_unavailable", remediation: "check-url-and-retry" },
        { code: "validation_failed", remediation: "fix-input-and-retry" },
      ],
    },
    {
      id: "git.log",
      urn: "urn:stoa:cap:git.log@1.0.0",
      summary: "Get git commit log. Optionally filter by branch, file path, or since date.",
      privacy_class: "INTERNAL",
      side_effects: { kind: "read", idempotency: "server-dedupe", destructive: false, rate_class: "read" },
      inputs: {
        repo: { type: "string", description: "Relative repo directory name within the sandbox." },
        branch: { type: "string", description: "Branch or ref to log. Defaults to HEAD." },
        path: { type: "string", description: "Filter commits touching this path." },
        since: { type: "string", description: "ISO-8601 date; only commits after this date." },
        limit: { type: "integer", default: 50, maximum: 200 },
      },
      outputs: {
        repo: { type: "string" },
        commits: { type: "array", items: { type: "object", properties: { hash: { type: "string" }, author: { type: "string" }, date: { type: "string" }, message: { type: "string" } } } },
        count: { type: "integer" },
      },
      errors: [
        { code: "not_found", remediation: "check-repo-path-with-git.status" },
        { code: "validation_failed", remediation: "fix-input-and-retry" },
      ],
    },
    {
      id: "git.diff",
      urn: "urn:stoa:cap:git.diff@1.0.0",
      summary: "Compute git diff between two refs.",
      privacy_class: "INTERNAL",
      side_effects: { kind: "read", idempotency: "server-dedupe", destructive: false, rate_class: "read" },
      inputs: {
        repo: { type: "string" },
        from_ref: { type: "string", description: "Base ref (commit hash, branch, tag)." },
        to_ref: { type: "string", description: "Head ref." },
        path: { type: "string", description: "Restrict diff to this path." },
      },
      outputs: {
        repo: { type: "string" },
        from_ref: { type: "string" },
        to_ref: { type: "string" },
        diff: { type: "string" },
        size_chars: { type: "integer" },
      },
      errors: [
        { code: "not_found", remediation: "check-repo-path-with-git.status" },
        { code: "validation_failed", remediation: "fix-input-and-retry" },
      ],
    },
    {
      id: "git.status",
      urn: "urn:stoa:cap:git.status@1.0.0",
      summary: "Get working-tree status of a repo.",
      privacy_class: "INTERNAL",
      side_effects: { kind: "read", idempotency: "server-dedupe", destructive: false, rate_class: "read" },
      inputs: {
        repo: { type: "string" },
      },
      outputs: {
        repo: { type: "string" },
        files: { type: "array", items: { type: "object", properties: { status: { type: "string" }, path: { type: "string" } } } },
        count: { type: "integer" },
        clean: { type: "boolean" },
      },
      errors: [
        { code: "not_found", remediation: "check-repo-path-or-clone-first" },
        { code: "validation_failed", remediation: "fix-input-and-retry" },
      ],
    },
    {
      id: "git.show",
      urn: "urn:stoa:cap:git.show@1.0.0",
      summary: "Show file contents at a specific git ref.",
      privacy_class: "INTERNAL",
      side_effects: { kind: "read", idempotency: "server-dedupe", destructive: false, rate_class: "read" },
      inputs: {
        repo: { type: "string" },
        ref: { type: "string", description: "Commit hash, branch, tag, etc." },
        path: { type: "string", description: "File path within the repo tree." },
      },
      outputs: {
        repo: { type: "string" },
        ref: { type: "string" },
        path: { type: "string" },
        content: { type: "string" },
        size_chars: { type: "integer" },
      },
      errors: [
        { code: "not_found", remediation: "check-ref-with-git.log" },
        { code: "validation_failed", remediation: "fix-input-and-retry" },
      ],
    },
    {
      id: "git.list_branches",
      urn: "urn:stoa:cap:git.list_branches@1.0.0",
      summary: "List all local branches in a repo.",
      privacy_class: "INTERNAL",
      side_effects: { kind: "read", idempotency: "server-dedupe", destructive: false, rate_class: "read" },
      inputs: {
        repo: { type: "string" },
      },
      outputs: {
        repo: { type: "string" },
        branches: { type: "array", items: { type: "string" } },
        count: { type: "integer" },
      },
      errors: [
        { code: "not_found", remediation: "check-repo-path-or-clone-first" },
        { code: "validation_failed", remediation: "fix-input-and-retry" },
      ],
    },
  ],
  conformance: { level: "full", spec: "https://github.com/Vext-Labs-Inc/stoa-spec" },
  rate_limits: { default_qps: 20, burst: 60 },
};
