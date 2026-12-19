# Cal.com Stoa Adapter

| Field | Value |
|---|---|
| Vendor | Cal.com |
| Attestation | `third-party:vext.ai` |
| Status | `preview` |
| Source | Hand-curated (no public OpenAPI) |
| Capabilities | 8 |
| Generator | stoa-adapters v0.1.0 |
| Generated | 2026-05-10T18:30:26.812Z |

## Capabilities (8)

| URN | Side Effect | Scope |
|---|---|---|
| `urn:stoa:cap:calcom.events.create@1.0.0` | create | `calcom:event_types:write` |
| `urn:stoa:cap:calcom.events.update@1.0.0` | update | `calcom:event_types:write` |
| `urn:stoa:cap:calcom.events.delete@1.0.0` | delete | `calcom:event_types:write` |
| `urn:stoa:cap:calcom.availability.find@1.0.0` | read | `calcom:availability:read` |
| `urn:stoa:cap:calcom.event-types.list@1.0.0` | read | `calcom:event_types:read` |
| `urn:stoa:cap:calcom.bookings.create@1.0.0` | create | `calcom:bookings:write` |
| `urn:stoa:cap:calcom.bookings.list@1.0.0` | read | `calcom:bookings:read` |
| `urn:stoa:cap:calcom.schedules.list@1.0.0` | read | `calcom:schedules:read` |

## Side-effect breakdown

- **create**: 2
- **update**: 1
- **delete**: 1
- **read**: 4

## Scope summary

```
calcom:event_types:write, calcom:availability:read, calcom:event_types:read, calcom:bookings:write, calcom:bookings:read, calcom:schedules:read
```

## Compensation

- `urn:stoa:cap:calcom.events.create@1.0.0` → undo via `urn:stoa:cap:calcom.events.delete@1.0.0`
- `urn:stoa:cap:calcom.bookings.create@1.0.0` → undo via `urn:stoa:cap:calcom.bookings.cancel@1.0.0`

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
- [ ] Publish schemas to `https://stoa.tryvext.com/specs/calcom/`
- [ ] Run conformance suite: `stoa-conformance test https://calcom.stoa.tryvext.com`
- [ ] Set `vendor.verified = true` after passing conformance
- [ ] Add realistic price oracle data
