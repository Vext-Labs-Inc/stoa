/**
 * manifest.ts — Stoa capability manifest for @stoa/server-fetch.
 */

export const MANIFEST = {
  spec_version: "stoa-0.1",
  manifest_id: "stoa-server-fetch",
  manifest_version: "1.0.0",
  vendor: {
    name: "Stoa Reference Server — Fetch",
    homepage: "https://github.com/Vext-Labs-Inc/stoa",
    support_email: "juwel@vextlabs.ai",
    did: "did:web:stoa-fetch.vext.ai",
    verified: false,
  },
  capabilities: [
    {
      id: "fetch.get",
      urn: "urn:stoa:cap:fetch.get@1.0.0",
      summary: "HTTP GET a URL and return the response body + headers + status. Allowlist-gated. Respects robots.txt when configured.",
      privacy_class: "PUBLIC",
      side_effects: {
        kind: "read",
        idempotency: "server-dedupe",
        side_effect_class: "external.web.read",
        destructive: false,
        requires_confirmation: false,
        rate_class: "read",
      },
      inputs: {
        url: { type: "string", description: "Full URL to fetch. Host must be in STOA_FETCH_ALLOWED_HOSTS." },
        headers: { type: "object", description: "Optional request headers." },
      },
      outputs: {
        url: { type: "string" },
        status: { type: "integer" },
        headers: { type: "object" },
        body: { type: "string" },
        size_bytes: { type: "integer" },
      },
      errors: [
        { code: "forbidden", remediation: "configure-STOA_FETCH_ALLOWED_HOSTS" },
        { code: "service_unavailable", remediation: "check-url-and-retry" },
        { code: "validation_failed", remediation: "fix-input-and-retry" },
      ],
    },
    {
      id: "fetch.post",
      urn: "urn:stoa:cap:fetch.post@1.0.0",
      summary: "HTTP POST to a URL. Allowlist-gated. Robots.txt not consulted (robots.txt governs crawlers, not API calls).",
      privacy_class: "PUBLIC",
      side_effects: {
        kind: "action",
        idempotency: "none",
        destructive: false,
        requires_confirmation: false,
        rate_class: "write",
      },
      inputs: {
        url: { type: "string" },
        body: { type: "string", description: "Request body (string — JSON-encode first if needed)." },
        content_type: { type: "string", default: "application/json" },
        headers: { type: "object" },
      },
      outputs: {
        url: { type: "string" },
        status: { type: "integer" },
        headers: { type: "object" },
        body: { type: "string" },
        size_bytes: { type: "integer" },
      },
      errors: [
        { code: "forbidden", remediation: "configure-STOA_FETCH_ALLOWED_HOSTS" },
        { code: "service_unavailable", remediation: "check-url-and-retry" },
        { code: "validation_failed", remediation: "fix-input-and-retry" },
      ],
    },
    {
      id: "fetch.head",
      urn: "urn:stoa:cap:fetch.head@1.0.0",
      summary: "HTTP HEAD — return response headers + status without downloading the body.",
      privacy_class: "PUBLIC",
      side_effects: {
        kind: "read",
        idempotency: "server-dedupe",
        destructive: false,
        requires_confirmation: false,
        rate_class: "read",
      },
      inputs: {
        url: { type: "string" },
      },
      outputs: {
        url: { type: "string" },
        status: { type: "integer" },
        headers: { type: "object" },
      },
      errors: [
        { code: "forbidden", remediation: "configure-STOA_FETCH_ALLOWED_HOSTS" },
        { code: "service_unavailable", remediation: "check-url-and-retry" },
        { code: "validation_failed", remediation: "fix-input-and-retry" },
      ],
    },
    {
      id: "fetch.html_to_markdown",
      urn: "urn:stoa:cap:fetch.html_to_markdown@1.0.0",
      summary: "Fetch a URL, extract the main content, and convert it to Markdown. Strips nav/footer/script noise. Allowlist-gated.",
      privacy_class: "PUBLIC",
      side_effects: {
        kind: "read",
        idempotency: "server-dedupe",
        side_effect_class: "external.web.read",
        destructive: false,
        requires_confirmation: false,
        rate_class: "read",
      },
      inputs: {
        url: { type: "string" },
      },
      outputs: {
        url: { type: "string" },
        status: { type: "integer" },
        title: { type: "string" },
        markdown: { type: "string" },
        size_chars: { type: "integer" },
      },
      errors: [
        { code: "forbidden", remediation: "configure-STOA_FETCH_ALLOWED_HOSTS" },
        { code: "service_unavailable", remediation: "check-url-and-retry" },
        { code: "validation_failed", remediation: "fix-input-and-retry" },
      ],
    },
  ],
  conformance: { level: "full", spec: "https://github.com/Vext-Labs-Inc/stoa-spec" },
  rate_limits: { default_qps: 10, burst: 30 },
};
