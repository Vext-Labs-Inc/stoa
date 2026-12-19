# Notion Stoa Adapter

| Field | Value |
|---|---|
| Vendor | Notion |
| Attestation | `third-party:vext.ai` |
| Status | `preview` |
| Source | Hand-curated (no public OpenAPI) |
| Capabilities | 8 |
| Generator | stoa-adapters v0.1.0 |
| Generated | 2026-05-10T18:30:26.800Z |

## Capabilities (8)

| URN | Side Effect | Scope |
|---|---|---|
| `urn:stoa:cap:notion.pages.create@1.0.0` | create | `notion:pages:write` |
| `urn:stoa:cap:notion.pages.update@1.0.0` | update | `notion:pages:write` |
| `urn:stoa:cap:notion.pages.retrieve@1.0.0` | read | `notion:pages:read` |
| `urn:stoa:cap:notion.pages.delete@1.0.0` | delete | `notion:pages:write` |
| `urn:stoa:cap:notion.databases.query@1.0.0` | query | `notion:databases:read` |
| `urn:stoa:cap:notion.databases.retrieve@1.0.0` | read | `notion:databases:read` |
| `urn:stoa:cap:notion.blocks.append@1.0.0` | create | `notion:blocks:write` |
| `urn:stoa:cap:notion.search.query@1.0.0` | query | `notion:search:read` |

## Side-effect breakdown

- **create**: 2
- **update**: 1
- **read**: 2
- **delete**: 1
- **query**: 2

## Scope summary

```
notion:pages:write, notion:pages:read, notion:databases:read, notion:blocks:write, notion:search:read
```

## Compensation

- `urn:stoa:cap:notion.pages.create@1.0.0` → undo via `urn:stoa:cap:notion.pages.delete@1.0.0`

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
- [ ] Publish schemas to `https://stoa.tryvext.com/specs/notion/`
- [ ] Run conformance suite: `stoa-conformance test https://notion.stoa.tryvext.com`
- [ ] Set `vendor.verified = true` after passing conformance
- [ ] Add realistic price oracle data
