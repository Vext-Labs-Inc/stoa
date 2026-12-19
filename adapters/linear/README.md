# Linear Stoa Adapter

| Field | Value |
|---|---|
| Vendor | Linear |
| Attestation | `third-party:vext.ai` |
| Status | `preview-graphql` |
| Source | Hand-curated (no public OpenAPI) |
| Capabilities | 8 |
| Generator | stoa-adapters v0.1.0 |
| Generated | 2026-05-10T18:30:26.793Z |

## Capabilities (8)

| URN | Side Effect | Scope |
|---|---|---|
| `urn:stoa:cap:linear.issues.create@1.0.0` | create | `linear:issues:write` |
| `urn:stoa:cap:linear.issues.update@1.0.0` | update | `linear:issues:write` |
| `urn:stoa:cap:linear.issues.search@1.0.0` | query | `linear:issues:read` |
| `urn:stoa:cap:linear.issues.delete@1.0.0` | delete | `linear:issues:write` |
| `urn:stoa:cap:linear.comments.create@1.0.0` | create | `linear:comments:write` |
| `urn:stoa:cap:linear.projects.list@1.0.0` | read | `linear:projects:read` |
| `urn:stoa:cap:linear.teams.list@1.0.0` | read | `linear:teams:read` |
| `urn:stoa:cap:linear.users.me@1.0.0` | read | `linear:users:read` |

## Side-effect breakdown

- **create**: 2
- **update**: 1
- **query**: 1
- **delete**: 1
- **read**: 3

## Scope summary

```
linear:issues:write, linear:issues:read, linear:comments:write, linear:projects:read, linear:teams:read, linear:users:read
```

## Compensation

- `urn:stoa:cap:linear.issues.create@1.0.0` → undo via `urn:stoa:cap:linear.issues.delete@1.0.0`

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
- [ ] Publish schemas to `https://stoa.tryvext.com/specs/linear/`
- [ ] Run conformance suite: `stoa-conformance test https://linear.stoa.tryvext.com`
- [ ] Set `vendor.verified = true` after passing conformance
- [ ] Add realistic price oracle data
