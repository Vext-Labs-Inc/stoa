# @stoa/server-fetch

Stoa/1 reference server — HTTP fetch with content extraction. L4-conformant, allowlist-gated.

## What it does

Exposes 4 Stoa capabilities for fetching external URLs. All requests are gated by an
explicit host allowlist (`STOA_FETCH_ALLOWED_HOSTS`). An empty allowlist means all
requests are forbidden — operators must configure which hosts agents may reach.

## Capabilities

| URN | Summary | Side effects |
|---|---|---|
| `urn:stoa:cap:fetch.get@1.0.0` | HTTP GET, return body + headers + status | external.web.read |
| `urn:stoa:cap:fetch.post@1.0.0` | HTTP POST, return body + headers + status | action |
| `urn:stoa:cap:fetch.head@1.0.0` | HTTP HEAD, return headers + status | external.web.read |
| `urn:stoa:cap:fetch.html_to_markdown@1.0.0` | Fetch URL, strip noise, convert to Markdown | external.web.read |

Privacy class: `PUBLIC` for all caps. Conformance level: L4 (full).

## Security design

- **Allowlist-gated**: `STOA_FETCH_ALLOWED_HOSTS` (comma-separated hostnames). Wildcards: `*.example.com`.
  Empty = all requests forbidden. This is the default — safe by default.
- **robots.txt**: `fetch.get` and `fetch.html_to_markdown` respect `robots.txt` when
  `STOA_FETCH_RESPECT_ROBOTS=true` (default ON). `fetch.post` and `fetch.head` skip robots.txt.
- **30s timeout** on all outbound requests.

## Deploy

```bash
# Local dev
wrangler dev

# Production
wrangler secret put STOA_FETCH_ALLOWED_HOSTS  # e.g. "example.com,api.acme.com"
wrangler secret put RECEIPT_PRIVATE_KEY_JWK
wrangler secret put RECEIPT_PUBLIC_KEY_JWK
wrangler deploy
```

## Environment variables

| Variable | Default | Purpose |
|---|---|---|
| `STOA_FETCH_ALLOWED_HOSTS` | `""` (all forbidden) | Comma-separated hostname allowlist |
| `STOA_FETCH_RESPECT_ROBOTS` | `"true"` | Whether to check robots.txt |
| `RECEIPT_PRIVATE_KEY_JWK` | ephemeral | ES256 signing key for receipts |
| `RECEIPT_PUBLIC_KEY_JWK` | ephemeral | Public key for JWKS endpoint |
| `VENDOR_DID` | `did:web:stoa-fetch.vext.ai` | Vendor DID in receipts |

## html_to_markdown extraction

The `fetch.html_to_markdown` cap uses an inline regex-based HTML-to-Markdown converter.
It strips `<script>`, `<style>`, `<nav>`, `<footer>`, `<header>`, `<aside>`, and extracts
content from `<main>`, `<article>`, or `<body>`. Converts headings, links, bold, italic,
code blocks, blockquotes, and lists.

For production use with complex pages, consider a full parser like:
- `linkedom` (Worker-compatible)
- `@mozilla/readability` (Node.js)

## Running tests

```bash
npm test
```
