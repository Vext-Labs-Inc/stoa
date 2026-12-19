# Slack Stoa Adapter

| Field | Value |
|---|---|
| Vendor | Slack |
| Attestation | `third-party:vext.ai` |
| Status | `preview` |
| Source | OpenAPI parse: https://raw.githubusercontent.com/slackapi/slack-api-specs/master/web-api/slack_web_openapi_v2.json |
| Capabilities | 20 |
| Generator | stoa-adapters v0.1.0 |
| Generated | 2026-05-10T18:30:26.788Z |

## Capabilities (20)

| URN | Side Effect | Scope |
|---|---|---|
| `urn:stoa:cap:slack.admin-apps-approve.create@1.7.0` | create | `slack:admin.apps.approve:create` |
| `urn:stoa:cap:slack.admin-apps-approved-list.list@1.7.0` | read | `slack:admin.apps.approved.list:read` |
| `urn:stoa:cap:slack.admin-apps-requests-list.list@1.7.0` | read | `slack:admin.apps.requests.list:read` |
| `urn:stoa:cap:slack.admin-apps-restrict.create@1.7.0` | create | `slack:admin.apps.restrict:create` |
| `urn:stoa:cap:slack.admin-apps-restricted-list.list@1.7.0` | read | `slack:admin.apps.restricted.list:read` |
| `urn:stoa:cap:slack.admin-conversations-archive.create@1.7.0` | create | `slack:admin.conversations.archive:create` |
| `urn:stoa:cap:slack.admin-conversations-converttoprivate.create@1.7.0` | create | `slack:admin.conversations.convertToPrivate:create` |
| `urn:stoa:cap:slack.admin-conversations-create.create@1.7.0` | create | `slack:admin.conversations.create:create` |
| `urn:stoa:cap:slack.admin-conversations-delete.create@1.7.0` | create | `slack:admin.conversations.delete:create` |
| `urn:stoa:cap:slack.admin-conversations-disconnectshared.create@1.7.0` | create | `slack:admin.conversations.disconnectShared:create` |
| `urn:stoa:cap:slack.admin-conversations-ekm-listoriginalconnectedchannelinfo.list@1.7.0` | read | `slack:admin.conversations.ekm.listOriginalConnectedChannelInfo:read` |
| `urn:stoa:cap:slack.admin-conversations-getconversationprefs.list@1.7.0` | read | `slack:admin.conversations.getConversationPrefs:read` |
| `urn:stoa:cap:slack.admin-conversations-getteams.list@1.7.0` | read | `slack:admin.conversations.getTeams:read` |
| `urn:stoa:cap:slack.admin-conversations-invite.create@1.7.0` | create | `slack:admin.conversations.invite:create` |
| `urn:stoa:cap:slack.admin-conversations-rename.create@1.7.0` | create | `slack:admin.conversations.rename:create` |
| `urn:stoa:cap:slack.admin-conversations-restrictaccess-addgroup.create@1.7.0` | create | `slack:admin.conversations.restrictAccess.addGroup:create` |
| `urn:stoa:cap:slack.admin-conversations-restrictaccess-listgroups.list@1.7.0` | read | `slack:admin.conversations.restrictAccess.listGroups:read` |
| `urn:stoa:cap:slack.admin-conversations-restrictaccess-removegroup.create@1.7.0` | create | `slack:admin.conversations.restrictAccess.removeGroup:create` |
| `urn:stoa:cap:slack.admin-conversations-search.list@1.7.0` | read | `slack:admin.conversations.search:read` |
| `urn:stoa:cap:slack.admin-conversations-setconversationprefs.create@1.7.0` | create | `slack:admin.conversations.setConversationPrefs:create` |

## Side-effect breakdown

- **create**: 12
- **read**: 8

## Scope summary

```
slack:admin.apps.approve:create, slack:admin.apps.approved.list:read, slack:admin.apps.requests.list:read, slack:admin.apps.restrict:create, slack:admin.apps.restricted.list:read, slack:admin.conversations.archive:create, slack:admin.conversations.convertToPrivate:create, slack:admin.conversations.create:create, slack:admin.conversations.delete:create, slack:admin.conversations.disconnectShared:create, slack:admin.conversations.ekm.listOriginalConnectedChannelInfo:read, slack:admin.conversations.getConversationPrefs:read, slack:admin.conversations.getTeams:read, slack:admin.conversations.invite:create, slack:admin.conversations.rename:create, slack:admin.conversations.restrictAccess.addGroup:create, slack:admin.conversations.restrictAccess.listGroups:read, slack:admin.conversations.restrictAccess.removeGroup:create, slack:admin.conversations.search:read, slack:admin.conversations.setConversationPrefs:create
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
- [ ] Publish schemas to `https://stoa.tryvext.com/specs/slack/`
- [ ] Run conformance suite: `stoa-conformance test https://slack.stoa.tryvext.com`
- [ ] Set `vendor.verified = true` after passing conformance
- [ ] Add realistic price oracle data
