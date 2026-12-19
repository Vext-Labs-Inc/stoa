# Resend Stoa Adapter

| Field | Value |
|---|---|
| Vendor | Resend |
| Attestation | `third-party:vext.ai` |
| Status | `preview` |
| Source | Hand-curated (no public OpenAPI) |
| Capabilities | 5 |
| Generator | stoa-adapters v0.1.0 |
| Generated | 2026-05-10T18:30:26.802Z |

## Capabilities (5)

| URN | Side Effect | Scope |
|---|---|---|
| `urn:stoa:cap:resend.emails.send@1.0.0` | action | `resend:emails:send` |
| `urn:stoa:cap:resend.emails.get@1.0.0` | read | `resend:emails:read` |
| `urn:stoa:cap:resend.audiences.create@1.0.0` | create | `resend:audiences:write` |
| `urn:stoa:cap:resend.contacts.create@1.0.0` | create | `resend:contacts:write` |
| `urn:stoa:cap:resend.domains.list@1.0.0` | read | `resend:domains:read` |

## Side-effect breakdown

- **action**: 1
- **read**: 2
- **create**: 2

## Scope summary

```
resend:emails:send, resend:emails:read, resend:audiences:write, resend:contacts:write, resend:domains:read
```

## Compensation

- `urn:stoa:cap:resend.audiences.create@1.0.0` → undo via `urn:stoa:cap:resend.audiences.delete@1.0.0`
- `urn:stoa:cap:resend.contacts.create@1.0.0` → undo via `urn:stoa:cap:resend.contacts.delete@1.0.0`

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
- [ ] Publish schemas to `https://stoa.tryvext.com/specs/resend/`
- [ ] Run conformance suite: `stoa-conformance test https://resend.stoa.tryvext.com`
- [ ] Set `vendor.verified = true` after passing conformance
- [ ] Add realistic price oracle data
