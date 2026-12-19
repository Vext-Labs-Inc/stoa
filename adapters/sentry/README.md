# Sentry Stoa Adapter

| Field | Value |
|---|---|
| Vendor | Sentry |
| Attestation | `third-party:vext.ai` |
| Status | `preview` |
| Source | Hand-curated (no public OpenAPI) |
| Capabilities | 12 |
| Generator | stoa-adapters v0.1.0 |
| Generated | 2026-05-10T18:30:26.809Z |

## Capabilities (12)

| URN | Side Effect | Scope |
|---|---|---|
| `urn:stoa:cap:sentry.organizations.list@1.0.0` | read | `sentry:org:read` |
| `urn:stoa:cap:sentry.projects.list@1.0.0` | read | `sentry:project:read` |
| `urn:stoa:cap:sentry.issues.list@1.0.0` | read | `sentry:issue:read` |
| `urn:stoa:cap:sentry.issues.update@1.0.0` | update | `sentry:issue:write` |
| `urn:stoa:cap:sentry.events.list@1.0.0` | read | `sentry:event:read` |
| `urn:stoa:cap:sentry.releases.create@1.0.0` | create | `sentry:release:write` |
| `urn:stoa:cap:sentry.alerts.create@1.0.0` | create | `sentry:alerts:write` |
| `urn:stoa:cap:sentry.teams.list@1.0.0` | read | `sentry:team:read` |
| `urn:stoa:cap:sentry.members.list@1.0.0` | read | `sentry:member:read` |
| `urn:stoa:cap:sentry.sessions.list@1.0.0` | read | `sentry:release:read` |
| `urn:stoa:cap:sentry.organization-stats.get@1.0.0` | read | `sentry:org:read` |
| `urn:stoa:cap:sentry.project-stats.get@1.0.0` | read | `sentry:project:read` |

## Side-effect breakdown

- **read**: 9
- **update**: 1
- **create**: 2

## Scope summary

```
sentry:org:read, sentry:project:read, sentry:issue:read, sentry:issue:write, sentry:event:read, sentry:release:write, sentry:alerts:write, sentry:team:read, sentry:member:read, sentry:release:read
```

## Compensation

- `urn:stoa:cap:sentry.alerts.create@1.0.0` → undo via `urn:stoa:cap:sentry.alerts.delete@1.0.0`

> Note: capabilities without a compensation URN are either read-only or
> irrevocable (e.g., `chat.send`). These require human confirmation before
> execution in saga contexts.

## License

Apache-2.0. Spec CC-BY-4.0. See [../../LICENSE-CODE](../../LICENSE-CODE).

## Integration

- Graph registry: [`../../graph/caps/`](../../graph/caps/)
- Spec: [`../../spec/STOA.md §17`](../../spec/STOA.md#17-adapter-framework--for-non-native-vendors)
- Edge runtime: [`../../edge/src/adapters/`](../../edge/src/adapters/)

## TODO

- [ ] Replace handler stubs with real undici calls once vendor API keys are configured
- [ ] Publish schemas to `https://stoa.tryvext.com/specs/sentry/`
- [ ] Run conformance suite: `stoa-conformance test https://sentry.stoa.tryvext.com`
- [ ] Set `vendor.verified = true` after passing conformance
- [ ] Add realistic price oracle data
