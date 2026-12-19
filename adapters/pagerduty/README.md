# PagerDuty Stoa Adapter

| Field | Value |
|---|---|
| Vendor | PagerDuty |
| Attestation | `third-party:vext.ai` |
| Status | `preview` |
| Source | Hand-curated (no public OpenAPI) |
| Capabilities | 10 |
| Generator | stoa-adapters v0.1.0 |
| Generated | 2026-05-10T18:30:26.805Z |

## Capabilities (10)

| URN | Side Effect | Scope |
|---|---|---|
| `urn:stoa:cap:pagerduty.incidents.create@1.0.0` | create | `pagerduty:incidents:write` |
| `urn:stoa:cap:pagerduty.incidents.list@1.0.0` | read | `pagerduty:incidents:read` |
| `urn:stoa:cap:pagerduty.incidents.update@1.0.0` | update | `pagerduty:incidents:write` |
| `urn:stoa:cap:pagerduty.services.list@1.0.0` | read | `pagerduty:services:read` |
| `urn:stoa:cap:pagerduty.escalation-policies.list@1.0.0` | read | `pagerduty:escalation_policies:read` |
| `urn:stoa:cap:pagerduty.users.list@1.0.0` | read | `pagerduty:users:read` |
| `urn:stoa:cap:pagerduty.on-calls.list@1.0.0` | read | `pagerduty:on_calls:read` |
| `urn:stoa:cap:pagerduty.log-entries.list@1.0.0` | read | `pagerduty:log_entries:read` |
| `urn:stoa:cap:pagerduty.schedules.list@1.0.0` | read | `pagerduty:schedules:read` |
| `urn:stoa:cap:pagerduty.notifications.list@1.0.0` | read | `pagerduty:notifications:read` |

## Side-effect breakdown

- **create**: 1
- **read**: 8
- **update**: 1

## Scope summary

```
pagerduty:incidents:write, pagerduty:incidents:read, pagerduty:services:read, pagerduty:escalation_policies:read, pagerduty:users:read, pagerduty:on_calls:read, pagerduty:log_entries:read, pagerduty:schedules:read, pagerduty:notifications:read
```

## Compensation

No compensating capabilities declared (all irrevocable or read-only).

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
- [ ] Publish schemas to `https://stoa.tryvext.com/specs/pagerduty/`
- [ ] Run conformance suite: `stoa-conformance test https://pagerduty.stoa.tryvext.com`
- [ ] Set `vendor.verified = true` after passing conformance
- [ ] Add realistic price oracle data
