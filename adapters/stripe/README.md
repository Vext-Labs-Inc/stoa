# Stripe Stoa Adapter

| Field | Value |
|---|---|
| Vendor | Stripe |
| Attestation | `third-party:vext.ai` |
| Status | `preview` |
| Source | OpenAPI parse: https://raw.githubusercontent.com/stripe/openapi/master/openapi/spec3.json |
| Capabilities | 25 |
| Generator | stoa-adapters v0.1.0 |
| Generated | 2026-05-10T18:30:26.762Z |

## Capabilities (25)

| URN | Side Effect | Scope |
|---|---|---|
| `urn:stoa:cap:stripe.account.get@20260422.0.0` | read | `stripe:account:read` |
| `urn:stoa:cap:stripe.account_links.post@20260422.0.0` | create | `stripe:account_links:post` |
| `urn:stoa:cap:stripe.account_sessions.post@20260422.0.0` | create | `stripe:account_sessions:post` |
| `urn:stoa:cap:stripe.accounts.get@20260422.0.0` | read | `stripe:accounts:read` |
| `urn:stoa:cap:stripe.accounts.post@20260422.0.0` | create | `stripe:accounts:post` |
| `urn:stoa:cap:stripe.accounts.delete@20260422.0.0` | delete | `stripe:accounts:delete` |
| `urn:stoa:cap:stripe.bank_accounts.post@20260422.0.0` | create | `stripe:bank_accounts:post` |
| `urn:stoa:cap:stripe.bank_accounts.get@20260422.0.0` | read | `stripe:bank_accounts:read` |
| `urn:stoa:cap:stripe.bank_accounts.delete@20260422.0.0` | delete | `stripe:bank_accounts:delete` |
| `urn:stoa:cap:stripe.capabilities.get@20260422.0.0` | read | `stripe:capabilities:read` |
| `urn:stoa:cap:stripe.capabilities.post@20260422.0.0` | create | `stripe:capabilities:post` |
| `urn:stoa:cap:stripe.external_accounts.get@20260422.0.0` | read | `stripe:external_accounts:read` |
| `urn:stoa:cap:stripe.external_accounts.post@20260422.0.0` | create | `stripe:external_accounts:post` |
| `urn:stoa:cap:stripe.external_accounts.delete@20260422.0.0` | delete | `stripe:external_accounts:delete` |
| `urn:stoa:cap:stripe.login_links.post@20260422.0.0` | create | `stripe:login_links:post` |
| `urn:stoa:cap:stripe.people.get@20260422.0.0` | read | `stripe:people:read` |
| `urn:stoa:cap:stripe.people.post@20260422.0.0` | create | `stripe:people:post` |
| `urn:stoa:cap:stripe.people.delete@20260422.0.0` | delete | `stripe:people:delete` |
| `urn:stoa:cap:stripe.persons.get@20260422.0.0` | read | `stripe:persons:read` |
| `urn:stoa:cap:stripe.persons.post@20260422.0.0` | create | `stripe:persons:post` |
| `urn:stoa:cap:stripe.persons.delete@20260422.0.0` | delete | `stripe:persons:delete` |
| `urn:stoa:cap:stripe.reject.post@20260422.0.0` | create | `stripe:reject:post` |
| `urn:stoa:cap:stripe.domains.get@20260422.0.0` | read | `stripe:domains:read` |
| `urn:stoa:cap:stripe.domains.post@20260422.0.0` | create | `stripe:domains:post` |
| `urn:stoa:cap:stripe.domains.delete@20260422.0.0` | delete | `stripe:domains:delete` |

## Side-effect breakdown

- **read**: 8
- **create**: 11
- **delete**: 6

## Scope summary

```
stripe:account:read, stripe:account_links:post, stripe:account_sessions:post, stripe:accounts:read, stripe:accounts:post, stripe:accounts:delete, stripe:bank_accounts:post, stripe:bank_accounts:read, stripe:bank_accounts:delete, stripe:capabilities:read, stripe:capabilities:post, stripe:external_accounts:read, stripe:external_accounts:post, stripe:external_accounts:delete, stripe:login_links:post, stripe:people:read, stripe:people:post, stripe:people:delete, stripe:persons:read, stripe:persons:post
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
- [ ] Publish schemas to `https://stoa.tryvext.com/specs/stripe/`
- [ ] Run conformance suite: `stoa-conformance test https://stripe.stoa.tryvext.com`
- [ ] Set `vendor.verified = true` after passing conformance
- [ ] Add realistic price oracle data
