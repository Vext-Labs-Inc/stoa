# @stoa/memory

Federated agent memory across sessions and vendors. Consent-gated, AEAD-encrypted at rest, privacy-class-enforced. Every memory entry is a signed, content-addressed artifact — duplicate facts deduplicate on write; forgotten facts propagate tombstones to all replicas.

---

## Why MCP has no memory primitive

The Model Context Protocol defines tool calls and result envelopes but has no built-in notion of persistent state between sessions. Every time an agent calls `cal.events.create` for user X, it starts from scratch — no awareness of what X prefers, what worked last time, what to avoid.

The consequence: agents feel stateless. An AI assistant that asks for your timezone every call is not an assistant; it is a sophisticated form fill.

Stoa Memory solves this by adding a federated, consent-gated memory layer keyed by `(user_did, cap_urn, intent_class)`. When an agent completes a `cal.events.create` call, it writes what it learned — preferences, defaults, patterns — into the memory store. The next time any Stoa-conformant agent calls the same capability for the same user, it reads that context first.

---

## Consent model

Every memory read and write is gated by a consent record the user explicitly signs.

```
User ──signs──► Consent { user_did, agent_did, scope_pattern, privacy_classes, expires_at, sig }
                    │
                    └──► grantConsent(consent) → consent_ref
                                                     │
                    Agent writes ────────────────────┘
                    Agent reads  ────────────────────┘
```

Consent records are:

- **Scoped**: `scope_pattern` limits which capabilities and intent classes are covered. `"cap:cal.*:schedule_*"` grants access only to cal.* caps with schedule_* intents.
- **Privacy-class-filtered**: `privacy_classes` limits which data classes the agent can store. `["PREF.*"]` allows preference data but not PII.
- **Time-bounded**: `expires_at` enforces an upper TTL. Without it the grant is indefinite.
- **Revocable at any time**: `revokeConsent(ref, user_did)` takes effect immediately.

No valid consent → write/read refused. There is no fallback.

---

## Federated key derivation

Memory values are encrypted with per-user keys derived from a single master key:

```
masterKey (32 bytes, stored in secrets manager)
    │
    └── HMAC-SHA256("stoa:mem:v1:" + user_did) ──► userKey (32 bytes)
```

- Compromise of one user key does not expose other users' memory.
- The master key never leaves the server; agents send write requests to the memory API, not raw ciphertext.
- In production: replace the HMAC-based derivation with HKDF (RFC 5869) and a hardware HSM for the master key.

---

## Encryption

XChaCha20-Poly1305 AEAD (via `@noble/ciphers`). The skeleton uses AES-256-GCM (Node built-in) so the module is testable without installing `@noble/ciphers`. Swap the two lines in `crypto.ts` for the production cipher.

Ciphertext format (base64url):

```
[ 16-byte IV ][ ciphertext bytes ][ 16-byte Poly1305 MAC ]
```

The MAC authenticates the entire ciphertext. Any bit-flip in transit or storage is detected at decrypt time and causes an error rather than returning corrupt data.

---

## Privacy class enforcement

Privacy classes are hierarchical strings: `DOMAIN` or `DOMAIN.subfield`.

```
"PREF.scheduling"   — scheduling preferences (non-PII)
"PII.email"         — email address (regulated in EU)
"FINANCIAL"         — payment info (regulated)
"BEHAVIORAL"        — usage patterns
```

Enforcement rules:

1. **Consent coverage**: the consent's `privacy_classes` must cover the entry's `value_class`. `"PREF.*"` covers `"PREF.scheduling"`; `"BEHAVIORAL"` does not.
2. **Zone restrictions**: certain classes are restricted to geographic zones. `"PII.email"` may not be written to a US-only store; it requires `storeZone: "EU"` or `"GLOBAL"`.

The enforcement runs in `privacy-enforce.ts` as the last guard before every store write.

---

## GDPR forget flow

`forget(request)` implements a two-phase deletion:

1. **Tombstone**: write a tombstone entry (`{ tombstone: true }`) for each matching entry. Tombstones propagate to all replicas via the normal replication mechanism, telling them "this data was deleted."
2. **Purge**: hard-delete the underlying entries from this store.

Tombstones must persist indefinitely — they are the proof that the deletion happened and prevent re-creation of the same fact.

The forget request is user-signed:

```ts
await forget({
  user_did: "did:web:alice.example.com",
  query: { user_did: "did:web:alice.example.com", intent_class: "schedule_*", limit: 200 },
  user_sig: "<JWS signed by alice's key>",
  requested_at: Math.floor(Date.now() / 1000),
});
```

In v0 the signature is validated structurally (non-empty string, correct user_did). Production must verify the JWS against the user's DID document key.

---

## Install

```bash
npm install @stoa/memory zod jose @noble/ciphers
```

---

## Usage

### Configure

```ts
import { configure } from "@stoa/memory";

configure({
  masterKeyHex: process.env.STOA_MEMORY_KEY!, // 64-char hex, 32 bytes
  storeZone: "EU",
});
```

### Grant consent

```ts
import { grantConsent } from "@stoa/memory";

const consent_ref = grantConsent({
  user_did: "did:web:alice.example.com",
  agent_did: "did:web:hive.vext.ai",
  scope_pattern: "cap:cal.*:schedule_*",
  privacy_classes: ["PREF.scheduling"],
  granted_at: Math.floor(Date.now() / 1000),
  sig: "<user-signed JWS>",
});
```

### Write memory

```ts
import { write } from "@stoa/memory";

await write(
  {
    user_did: "did:web:alice.example.com",
    agent_did: "did:web:hive.vext.ai",
    cap_urn: "urn:stoa:cap:cal.events.create@1.5.2",
    intent_class: "schedule_demo",
    value: { preferred_duration_min: 30, timezone: "America/New_York" },
    value_class: "PREF.scheduling",
    consent_ref,
  },
  consent_ref
);
```

### Read before a capability call

```ts
import { search } from "@stoa/memory";

// Before calling cal.events.find_slot, check what we know about Alice's preferences
const memories = await search(
  "did:web:alice.example.com",
  "urn:stoa:cap:cal.events.create@1.5.2",
  "schedule_*",
  consent_ref,
  "did:web:hive.vext.ai"
);

// memories[0].value => { preferred_duration_min: 30, timezone: "America/New_York" }
// Agent uses this to default the find_slot request without asking Alice again
```

### Forget (GDPR)

```ts
import { forget } from "@stoa/memory";

await forget({
  user_did: "did:web:alice.example.com",
  query: {
    user_did: "did:web:alice.example.com",
    intent_class: "schedule_*",
    limit: 200,
  },
  user_sig: "<alice's signed request>",
  requested_at: Math.floor(Date.now() / 1000),
});
// => { tombstoned: 5, purged: 5 }
```

---

## CLI

```bash
# Set your master key
export STOA_MEMORY_KEY=<64-char hex>

# Grant consent
stoa-memory grant-consent consent.json

# Write a memory entry
stoa-memory write entry.json --consent urn:stoa:consent:abc123

# Read entries
stoa-memory read query.json --consent urn:stoa:consent:abc123 --agent did:web:hive.vext.ai

# Search
stoa-memory search did:web:alice.example.com \
  --cap urn:stoa:cap:cal.events.create@1.5.2 \
  --intent "schedule_*" \
  --consent urn:stoa:consent:abc123 \
  --agent did:web:hive.vext.ai

# Forget (GDPR)
stoa-memory forget did:web:alice.example.com --signed-request forget-req.json
```

---

## Store backends

v0 ships with `InMemoryStore` — not durable across process restarts. Swap it for a production backend:

```ts
import { setDefaultStore } from "@stoa/memory";
import { PostgresMemoryStore } from "@stoa/memory-postgres"; // v0.3

setDefaultStore(new PostgresMemoryStore({ connectionString: process.env.DATABASE_URL! }));
```

Planned backends: Postgres, Cloudflare Durable Objects, IPFS/Ceramic.

---

## Spec

[STOA.md §15 — Federated agent memory](https://github.com/stoa-spec/stoa-spec)

---

## License

Apache-2.0
