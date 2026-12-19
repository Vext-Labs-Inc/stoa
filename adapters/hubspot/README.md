# HubSpot Stoa Adapter

| Field | Value |
|---|---|
| Vendor | HubSpot |
| Attestation | `third-party:vext.ai` |
| Status | `preview` |
| Source | Hand-curated (no public OpenAPI) |
| Capabilities | 12 |
| Generator | stoa-adapters v0.1.0 |
| Generated | 2026-05-10T18:30:26.797Z |

## Capabilities (12)

| URN | Side Effect | Scope |
|---|---|---|
| `urn:stoa:cap:hubspot.contacts.create@1.0.0` | create | `hubspot:contacts:write` |
| `urn:stoa:cap:hubspot.contacts.get@1.0.0` | read | `hubspot:contacts:read` |
| `urn:stoa:cap:hubspot.contacts.update@1.0.0` | update | `hubspot:contacts:write` |
| `urn:stoa:cap:hubspot.contacts.delete@1.0.0` | delete | `hubspot:contacts:write` |
| `urn:stoa:cap:hubspot.companies.create@1.0.0` | create | `hubspot:companies:write` |
| `urn:stoa:cap:hubspot.companies.get@1.0.0` | read | `hubspot:companies:read` |
| `urn:stoa:cap:hubspot.companies.update@1.0.0` | update | `hubspot:companies:write` |
| `urn:stoa:cap:hubspot.companies.delete@1.0.0` | delete | `hubspot:companies:write` |
| `urn:stoa:cap:hubspot.deals.create@1.0.0` | create | `hubspot:deals:write` |
| `urn:stoa:cap:hubspot.deals.update@1.0.0` | update | `hubspot:deals:write` |
| `urn:stoa:cap:hubspot.deals.delete@1.0.0` | delete | `hubspot:deals:write` |
| `urn:stoa:cap:hubspot.search.query@1.0.0` | query | `hubspot:crm:read` |

## Side-effect breakdown

- **create**: 3
- **read**: 2
- **update**: 3
- **delete**: 3
- **query**: 1

## Scope summary

```
hubspot:contacts:write, hubspot:contacts:read, hubspot:companies:write, hubspot:companies:read, hubspot:deals:write, hubspot:crm:read
```

## Compensation

- `urn:stoa:cap:hubspot.contacts.create@1.0.0` → undo via `urn:stoa:cap:hubspot.contacts.delete@1.0.0`
- `urn:stoa:cap:hubspot.companies.create@1.0.0` → undo via `urn:stoa:cap:hubspot.companies.delete@1.0.0`
- `urn:stoa:cap:hubspot.deals.create@1.0.0` → undo via `urn:stoa:cap:hubspot.deals.delete@1.0.0`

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
- [ ] Publish schemas to `https://stoa.tryvext.com/specs/hubspot/`
- [ ] Run conformance suite: `stoa-conformance test https://hubspot.stoa.tryvext.com`
- [ ] Set `vendor.verified = true` after passing conformance
- [ ] Add realistic price oracle data
