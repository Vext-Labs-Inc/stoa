# adapters/

**First Vext-attested adapters for the SaaS vendors agents need.**

Stoa's adapter framework. Apache-2.0. Generates Stoa manifests + per-cap JSON files + handler stubs from any vendor's OpenAPI 3.x spec, or from hand-curated cap definitions for vendors that don't publish OpenAPI.

The strategic move: vendors don't have to write a Stoa manifest on day 1. We do it for them. They take ownership when they're ready by publishing their own `/.well-known/stoa.json`.

## What's here on day 1

138 capabilities across 10 vendors. All third-party Vext-attested.

| Vendor | Caps | OpenAPI source | Path |
|---|---|---|---|
| **GitHub** | 30 | hand-curated (full spec >30MB; subset of repos / issues / pulls / contents / releases) | [`github/`](github/) |
| **Stripe** | 25 | OpenAPI parse from [`stripe/openapi`](https://github.com/stripe/openapi) | [`stripe/`](stripe/) |
| **Slack** | 20 | OpenAPI parse from [`slackapi/slack-api-specs`](https://github.com/slackapi/slack-api-specs) | [`slack/`](slack/) |
| **HubSpot** | 12 | hand-curated (CRUD on contacts, companies, deals, search) | [`hubspot/`](hubspot/) |
| **Sentry** | 12 | hand-curated (orgs, projects, issues, events, releases, alerts, members, sessions, stats) | [`sentry/`](sentry/) |
| **PagerDuty** | 10 | hand-curated (incidents, services, escalation policies, schedules, on-calls, log entries) | [`pagerduty/`](pagerduty/) |
| **Linear** | 8 | hand-curated (GraphQL only — issues / comments / projects / teams / users.me) | [`linear/`](linear/) |
| **Notion** | 8 | hand-curated (no public OpenAPI — pages / databases / blocks / search) | [`notion/`](notion/) |
| **Cal.com** | 8 | hand-curated (events, availability, event-types, bookings, schedules) | [`calcom/`](calcom/) |
| **Resend** | 5 | hand-curated (emails, audiences, contacts, domains) | [`resend/`](resend/) |

Each vendor subdirectory contains:

- `manifest.json` — full Stoa manifest with capabilities, vendor DID, attestation
- `caps/<urn-slug>.json` — one file per capability, ready for indexing into [`../graph/caps/`](../graph/caps/)
- `handler.ts` — handler stubs that build correct Stoa response envelopes; the actual HTTP call to the vendor is `// TODO: real call when vendor key is configured`
- `README.md` — vendor-specific notes, scope summary, attestation level

## Adding a vendor

```bash
# From an OpenAPI URL:
pnpm stoa-adapters generate <vendor-slug> <openapi-url>

# Then publish the cap nodes into the federated graph:
pnpm stoa-adapters publish-to-graph <vendor-slug>
```

If the vendor doesn't publish a public OpenAPI spec (GraphQL-only, undocumented REST), drop a hand-curated definition into [`src/vendors.ts`](src/vendors.ts) and run the same `generate` flow against the vendor slug.

## CLI

```bash
pnpm stoa-adapters generate <vendor> <openapi-url>   # generate from OpenAPI
pnpm stoa-adapters list                              # list all adapters
pnpm stoa-adapters validate <vendor>                 # validate manifest against Zod
pnpm stoa-adapters publish-to-graph <vendor>         # copy caps into ../graph/caps/
```

## Heuristics the generator applies

For each OpenAPI operation it sees:

| OpenAPI signal | Stoa cap field |
|---|---|
| `GET /resource` | `urn:stoa:cap:<vendor>.<resource>.list@<v>`, `side_effects.kind: read`, `idempotency: none` |
| `GET /resource/{id}` | `urn:stoa:cap:<vendor>.<resource>.get@<v>`, `side_effects.kind: read` |
| `POST /resource` | `urn:stoa:cap:<vendor>.<resource>.create@<v>`, `side_effects.kind: create`, `idempotency: client-key`, `compensation` → `<resource>.delete` if it exists |
| `PUT/PATCH /resource/{id}` | `urn:stoa:cap:<vendor>.<resource>.update@<v>`, `side_effects.kind: update`, `idempotency: client-key` |
| `DELETE /resource/{id}` | `urn:stoa:cap:<vendor>.<resource>.delete@<v>`, `side_effects.kind: delete`, `idempotency: client-key`, `destructive: true` |
| Path includes `search` / `query` | `side_effects.kind: query` |
| Path includes `send` / `dispatch` / `notify` | `side_effects.kind: action` |

`scopes_required` is derived as `["<vendor>:<resource>:<verb>"]`. `errors` defaults to the 12 reserved Stoa error codes plus any responses declared in the OpenAPI for the operation. Pricing heuristics are estimates (read=$0.01, create=$0.05, update/delete/action=$0.10) — vendor takes ownership of pricing when they self-attest.

## What's a stub vs. what's working

| Piece | State |
|---|---|
| Cap manifest generation | **working** — round-trips OpenAPI → Stoa manifest with vitest coverage |
| `caps/*.json` emission | **working** — validates against the Zod schema in [`../graph/src/types.ts`](../graph/src/types.ts) |
| `publish-to-graph` | **working** — copies into `../graph/caps/` and the daily bundle picks them up |
| `handler.ts` HTTP execution | **stub** — builds the correct Stoa response envelope; `fetch()` to the vendor's API is a TODO until vendor credentials are configured |
| Real vendor pricing | **stub** — pricing heuristics are estimates; vendors override when they self-attest |
| Real schema URLs | **placeholder** — schema refs point to `https://stoa.tryvext.com/specs/<vendor>/<cap>.json` (the resolution endpoint isn't deployed yet; TODO) |

## License

Apache-2.0. Vendor-specific subdirectories carry the same license. Vendors who self-attest publish their own manifest at `/.well-known/stoa.json` on their domain — at that point this adapter becomes redundant for that vendor and we mark the directory `superseded_by: <vendor's manifest URL>` in the README.

## How vendors take ownership

When a vendor wants to publish their own self-attested manifest:

1. Read [`../spec/SPEC.md`](../spec/SPEC.md) and [`../spec/rfcs/RFC-0001-stoa-1-wire-envelope.md`](../spec/rfcs/RFC-0001-stoa-1-wire-envelope.md)
2. Publish `/.well-known/stoa.json` on your domain pointing to your manifest
3. Run [`../conformance/`](../conformance/) against your endpoint to certify L0–L4
4. Open a PR to this repo updating the relevant `<vendor>/README.md` with `attestation_kind: "self"` and a pointer to your manifest
5. We mark the Vext-attested adapter as deprecated; agents resolve to your self-attested manifest first

This is the path Stoa wants every vendor to take. The Vext-attested adapter is just the bootstrap.

## Contact

- Adapter bugs / new vendors: open an [Issue](https://github.com/Vext-Labs-Inc/stoa/issues)
- Vendor onboarding: juwel@vextlabs.ai
- Spec questions: [Discussions](https://github.com/Vext-Labs-Inc/stoa/discussions)
