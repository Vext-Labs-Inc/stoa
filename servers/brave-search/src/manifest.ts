/**
 * manifest.ts — Stoa capability manifest for @stoa/server-brave-search.
 */

export const MANIFEST = {
  spec_version: "stoa-0.1",
  manifest_id: "stoa-server-brave-search",
  manifest_version: "1.0.0",
  vendor: {
    name: "Stoa Reference Server — Brave Search",
    homepage: "https://github.com/Vext-Labs-Inc/stoa",
    support_email: "juwel@vextlabs.ai",
    did: "did:web:stoa-brave-search.vext.ai",
    verified: false,
  },
  capabilities: [
    {
      id: "brave_search.web",
      urn: "urn:stoa:cap:brave_search.web@1.0.0",
      summary: "Web search via Brave Search API. Returns list of results with url, title, and snippet. Falls back to deterministic mock results when BRAVE_SEARCH_API_KEY is absent.",
      privacy_class: "PUBLIC",
      side_effects: {
        kind: "read",
        idempotency: "server-dedupe",
        destructive: false,
        requires_confirmation: false,
        rate_class: "read",
      },
      inputs: {
        query: { type: "string", description: "Search query string." },
        count: { type: "integer", default: 10, maximum: 20, description: "Number of results to return." },
        offset: { type: "integer", default: 0, description: "Result offset for pagination." },
        country: { type: "string", description: "2-letter ISO country code for localization (optional)." },
        lang: { type: "string", description: "Search language (optional)." },
      },
      outputs: {
        query: { type: "string" },
        results: {
          type: "array",
          items: {
            type: "object",
            properties: {
              url: { type: "string" },
              title: { type: "string" },
              snippet: { type: "string" },
              published_date: { type: "string" },
              source: { type: "string" },
            },
          },
        },
        count: { type: "integer" },
        offset: { type: "integer" },
        is_stub: { type: "boolean", description: "True if BRAVE_SEARCH_API_KEY is absent and mock results were returned." },
      },
      errors: [
        { code: "validation_failed", remediation: "fix-input-and-retry" },
        { code: "unauthenticated", remediation: "auth-refresh" },
        { code: "rate_limited", remediation: "backoff" },
        { code: "service_unavailable", remediation: "backoff" },
      ],
    },
    {
      id: "brave_search.news",
      urn: "urn:stoa:cap:brave_search.news@1.0.0",
      summary: "News search via Brave Search API. Returns recent articles with publish_date.",
      privacy_class: "PUBLIC",
      side_effects: {
        kind: "read",
        idempotency: "server-dedupe",
        destructive: false,
        requires_confirmation: false,
        rate_class: "read",
      },
      inputs: {
        query: { type: "string", description: "News search query." },
        count: { type: "integer", default: 10, maximum: 20 },
        country: { type: "string", description: "2-letter ISO country code (optional)." },
      },
      outputs: {
        query: { type: "string" },
        articles: {
          type: "array",
          items: {
            type: "object",
            properties: {
              url: { type: "string" },
              title: { type: "string" },
              snippet: { type: "string" },
              publish_date: { type: "string", format: "date-time" },
              source: { type: "string" },
              thumbnail: { type: "string" },
            },
          },
        },
        count: { type: "integer" },
        is_stub: { type: "boolean" },
      },
      errors: [
        { code: "validation_failed", remediation: "fix-input-and-retry" },
        { code: "unauthenticated", remediation: "auth-refresh" },
        { code: "rate_limited", remediation: "backoff" },
        { code: "service_unavailable", remediation: "backoff" },
      ],
    },
    {
      id: "brave_search.images",
      urn: "urn:stoa:cap:brave_search.images@1.0.0",
      summary: "Image search via Brave Search API. Returns images with url, thumbnail, title, and source.",
      privacy_class: "PUBLIC",
      side_effects: {
        kind: "read",
        idempotency: "server-dedupe",
        destructive: false,
        requires_confirmation: false,
        rate_class: "read",
      },
      inputs: {
        query: { type: "string" },
        count: { type: "integer", default: 10, maximum: 20 },
        country: { type: "string" },
      },
      outputs: {
        query: { type: "string" },
        images: {
          type: "array",
          items: {
            type: "object",
            properties: {
              url: { type: "string" },
              title: { type: "string" },
              thumbnail: { type: "string" },
              source: { type: "string" },
              width: { type: "integer" },
              height: { type: "integer" },
            },
          },
        },
        count: { type: "integer" },
        is_stub: { type: "boolean" },
      },
      errors: [
        { code: "validation_failed", remediation: "fix-input-and-retry" },
        { code: "unauthenticated", remediation: "auth-refresh" },
        { code: "rate_limited", remediation: "backoff" },
        { code: "service_unavailable", remediation: "backoff" },
      ],
    },
    {
      id: "brave_search.videos",
      urn: "urn:stoa:cap:brave_search.videos@1.0.0",
      summary: "Video search via Brave Search API. Returns videos with url, title, description, duration, and thumbnail.",
      privacy_class: "PUBLIC",
      side_effects: {
        kind: "read",
        idempotency: "server-dedupe",
        destructive: false,
        requires_confirmation: false,
        rate_class: "read",
      },
      inputs: {
        query: { type: "string" },
        count: { type: "integer", default: 10, maximum: 20 },
        country: { type: "string" },
      },
      outputs: {
        query: { type: "string" },
        videos: {
          type: "array",
          items: {
            type: "object",
            properties: {
              url: { type: "string" },
              title: { type: "string" },
              description: { type: "string" },
              publish_date: { type: "string" },
              thumbnail: { type: "string" },
              duration: { type: "string" },
              source: { type: "string" },
            },
          },
        },
        count: { type: "integer" },
        is_stub: { type: "boolean" },
      },
      errors: [
        { code: "validation_failed", remediation: "fix-input-and-retry" },
        { code: "unauthenticated", remediation: "auth-refresh" },
        { code: "rate_limited", remediation: "backoff" },
        { code: "service_unavailable", remediation: "backoff" },
      ],
    },
    {
      id: "brave_search.summarizer",
      urn: "urn:stoa:cap:brave_search.summarizer@1.0.0",
      summary: "Brave Search summarizer. Uses Brave's summarizer API if available on the plan; otherwise aggregates top web result snippets. Returns a summary string and source list.",
      privacy_class: "PUBLIC",
      side_effects: {
        kind: "read",
        idempotency: "server-dedupe",
        destructive: false,
        requires_confirmation: false,
        rate_class: "read",
      },
      inputs: {
        query: { type: "string", description: "Search query to summarize." },
        count: { type: "integer", default: 5, maximum: 10, description: "Number of sources to aggregate from." },
      },
      outputs: {
        query: { type: "string" },
        summary: { type: "string", description: "Summarized answer or aggregated snippets." },
        sources: { type: "array", items: { type: "object" }, description: "Source pages used for the summary." },
        source_count: { type: "integer" },
        is_stub: { type: "boolean" },
      },
      errors: [
        { code: "validation_failed", remediation: "fix-input-and-retry" },
        { code: "unauthenticated", remediation: "auth-refresh" },
        { code: "rate_limited", remediation: "backoff" },
        { code: "service_unavailable", remediation: "backoff" },
      ],
    },
  ],
  conformance: {
    level: "full",
    spec: "https://github.com/Vext-Labs-Inc/stoa-spec",
  },
  rate_limits: {
    default_qps: 10,
    burst: 50,
  },
};
