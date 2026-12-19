# GitHub Stoa Adapter

| Field | Value |
|---|---|
| Vendor | GitHub |
| Attestation | `third-party:vext.ai` |
| Status | `preview` |
| Source | Hand-curated (no public OpenAPI) |
| Capabilities | 30 |
| Generator | stoa-adapters v0.1.0 |
| Generated | 2026-05-10T18:30:26.534Z |

## Capabilities (30)

| URN | Side Effect | Scope |
|---|---|---|
| `urn:stoa:cap:github.repos.list@1.0.0` | read | `github:repos:read` |
| `urn:stoa:cap:github.repos.get@1.0.0` | read | `github:repos:read` |
| `urn:stoa:cap:github.repos.create@1.0.0` | create | `github:repos:write` |
| `urn:stoa:cap:github.repos.delete@1.0.0` | delete | `github:repos:admin` |
| `urn:stoa:cap:github.repos.update@1.0.0` | update | `github:repos:write` |
| `urn:stoa:cap:github.repos.search@1.0.0` | query | `github:repos:read` |
| `urn:stoa:cap:github.repos.list-topics@1.0.0` | read | `github:repos:read` |
| `urn:stoa:cap:github.repos.list-collaborators@1.0.0` | read | `github:repos:read` |
| `urn:stoa:cap:github.issues.list@1.0.0` | read | `github:issues:read` |
| `urn:stoa:cap:github.issues.get@1.0.0` | read | `github:issues:read` |
| `urn:stoa:cap:github.issues.create@1.0.0` | create | `github:issues:write` |
| `urn:stoa:cap:github.issues.update@1.0.0` | update | `github:issues:write` |
| `urn:stoa:cap:github.issues.add-labels@1.0.0` | update | `github:issues:write` |
| `urn:stoa:cap:github.issues.list-comments@1.0.0` | read | `github:issues:read` |
| `urn:stoa:cap:github.pulls.list@1.0.0` | read | `github:pulls:read` |
| `urn:stoa:cap:github.pulls.get@1.0.0` | read | `github:pulls:read` |
| `urn:stoa:cap:github.pulls.create@1.0.0` | create | `github:pulls:write` |
| `urn:stoa:cap:github.pulls.update@1.0.0` | update | `github:pulls:write` |
| `urn:stoa:cap:github.pulls.merge@1.0.0` | action | `github:pulls:write` |
| `urn:stoa:cap:github.pulls.list-reviews@1.0.0` | read | `github:pulls:read` |
| `urn:stoa:cap:github.contents.get@1.0.0` | read | `github:contents:read` |
| `urn:stoa:cap:github.contents.create@1.0.0` | create | `github:contents:write` |
| `urn:stoa:cap:github.contents.update@1.0.0` | update | `github:contents:write` |
| `urn:stoa:cap:github.contents.delete@1.0.0` | delete | `github:contents:write` |
| `urn:stoa:cap:github.contents.list-dir@1.0.0` | read | `github:contents:read` |
| `urn:stoa:cap:github.releases.list@1.0.0` | read | `github:releases:read` |
| `urn:stoa:cap:github.releases.get@1.0.0` | read | `github:releases:read` |
| `urn:stoa:cap:github.releases.create@1.0.0` | create | `github:releases:write` |
| `urn:stoa:cap:github.releases.update@1.0.0` | update | `github:releases:write` |
| `urn:stoa:cap:github.releases.delete@1.0.0` | delete | `github:releases:write` |

## Side-effect breakdown

- **read**: 14
- **create**: 5
- **delete**: 3
- **update**: 6
- **query**: 1
- **action**: 1

## Scope summary

```
github:repos:read, github:repos:write, github:repos:admin, github:issues:read, github:issues:write, github:pulls:read, github:pulls:write, github:contents:read, github:contents:write, github:releases:read, github:releases:write
```

## Compensation

- `urn:stoa:cap:github.repos.create@1.0.0` → undo via `urn:stoa:cap:github.repos.delete@1.0.0`
- `urn:stoa:cap:github.contents.create@1.0.0` → undo via `urn:stoa:cap:github.contents.delete@1.0.0`
- `urn:stoa:cap:github.releases.create@1.0.0` → undo via `urn:stoa:cap:github.releases.delete@1.0.0`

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
- [ ] Publish schemas to `https://stoa.tryvext.com/specs/github/`
- [ ] Run conformance suite: `stoa-conformance test https://github.stoa.tryvext.com`
- [ ] Set `vendor.verified = true` after passing conformance
- [ ] Add realistic price oracle data
