# Identity: Hive JWTs and Model Attestation

**Reference:** [spec/STOA.md §8](../../spec/STOA.md#8-identity--dids-hives-jwts-reputation)

Stoa identity answers three questions for every capability call:

1. **Who is calling?** — The agent's DID.
2. **Who vouches for them?** — The hive (identity provider) that issued the JWT.
3. **What model is making decisions?** — Model attestation from a TEE (optional at L4).

---

## DIDs in Stoa

Every identity in Stoa — agent, hive, vendor — is identified by a Decentralized Identifier (DID). Stoa uses two DID methods:

### `did:web`

A DID that resolves to a DID document hosted at a well-known URL. For `did:web:agent.acme.com`, the DID document is at `https://agent.acme.com/.well-known/did.json`.

This is the primary method for vendors and hives. It ties identity to DNS ownership, which is a well-understood trust model. Stoa servers verify the DID document's `verificationMethod` entries when checking JWT signatures.

```json
{
  "@context": ["https://www.w3.org/ns/did/v1"],
  "id": "did:web:api.hubspot.com",
  "verificationMethod": [
    {
      "id": "did:web:api.hubspot.com#key-1",
      "type": "JsonWebKey2020",
      "controller": "did:web:api.hubspot.com",
      "publicKeyJwk": {
        "kty": "EC",
        "crv": "P-256",
        "x": "f83OJ3D2xF1Bg8vub9tLe1gHMzV76e8Tus9uPHvRVEU",
        "y": "x_FEzRu9m36HLN_tue659LNpXW6pCyStikYjKIWI5a0"
      }
    }
  ]
}
```

### `did:key`

A self-certifying DID derived from a public key. No DNS resolution required. Primarily used for ephemeral agent identities in development and testing.

```
did:key:z6MkhaXgBZDvotDkL5257faiztiGiC2QtKLGpbnnEGta2doK
```

In production, agent DIDs are typically `did:web` anchored to the hive's domain.

---

## Hives: identity providers for agents

A **hive** is an entity that issues JWTs to agents. In Stoa's model, a hive is responsible for:

1. Registering agents with stable DIDs.
2. Issuing short-lived JWTs that scope each agent's capability access.
3. Publishing a DID document with the hive's verification keys.
4. Revoking JWTs when an agent is decommissioned.

Vext Labs operates the Vext Hive at `did:web:hive.tryvext.com`. Any organization running agents can operate its own hive — the hive spec is open.

### What a hive JWT looks like

```json
{
  "header": {
    "alg": "ES256",
    "typ": "JWT",
    "kid": "hive-key-2026"
  },
  "payload": {
    "iss": "did:web:hive.tryvext.com",
    "sub": "did:web:agent.acme.com#cyber-7",
    "aud": "did:web:api.hubspot.com",
    "iat": 1746888000,
    "exp": 1746891600,
    "scope": "cap:hubspot.contacts.create cap:hubspot.contacts.read cap:resend.email.*",
    "hive_version": "1",
    "model_attestation": "https://hive.tryvext.com/attestations/cyber-7/latest"
  }
}
```

Key fields:

- `iss` — the hive's DID. The server fetches the hive's DID document to get the verification key.
- `sub` — the agent's DID (the `#cyber-7` fragment identifies a specific agent within the hive).
- `aud` — the vendor server's DID. The server checks this matches its own DID.
- `exp` — expiry, maximum 1 hour from `iat`. Servers reject expired tokens.
- `scope` — space-separated capability scopes. Glob syntax: `cap:hubspot.*` authorizes all HubSpot caps. `cap:hubspot.contacts.*` authorizes all HubSpot Contacts caps.
- `model_attestation` — optional URL pointing to the model attestation report for the agent.

### JWT verification flow at L3+

```
1. Parse the JWT header to get kid.
2. Resolve the hive DID from iss (fetch https://hive.tryvext.com/.well-known/did.json).
3. Find the verification key matching kid in verificationMethod.
4. Verify the JWT signature using ES256 + that key.
5. Check aud matches the server's vendor_did.
6. Check exp > now (with ≤30s clock skew tolerance).
7. Check that the requested cap URN is within scope.
8. Proceed to capability execution.
```

Any failure in steps 1–7 returns HTTP 401 or 403. The server does not proceed to execution.

---

## Scope syntax

Scopes use a URN-based glob syntax:

| Scope string | Grants |
|---|---|
| `cap:hubspot.contacts.create` | Exactly that one capability |
| `cap:hubspot.contacts.*` | All caps under `hubspot.contacts.*` |
| `cap:hubspot.*` | All HubSpot caps |
| `cap:*` | All caps on this server (admin token) |

Scopes are checked with longest-match-first semantics. A token with `cap:hubspot.contacts.* cap:stripe.charges.create` grants access to all HubSpot Contacts caps and the Stripe charge creation cap.

Servers MUST NOT grant access to caps outside the declared scope, even if the token has `cap:*` scope but the server's policy restricts the cap to specific DIDs.

---

## Acting-As: delegated identity

An agent may call a capability on behalf of a human user or another agent. The `Acting-As` header carries the delegated identity:

```
POST /v1/cap
agent_jwt: <agent JWT for did:web:agent.acme.com#cyber-7>
X-Stoa-Acting-As: did:web:alice.example.com
```

The receipt records both the agent's DID (`agent`) and the acting-as DID (`acting_as`). This is first-class in the receipt schema and in the audit log. An agent MUST have the `act-as:<target-did>` scope in its JWT to use Acting-As for a given target.

This is how multi-tenant agents work: the hive issues a JWT with `act-as:did:web:alice.example.com` scope, and the receipt clearly shows "this action was taken by cyber-7 on behalf of alice."

---

## Model attestation (optional at L4)

For high-assurance use cases (medical records, financial transactions, legal documents), Stoa supports **model attestation**: a cryptographic proof that a specific model binary made the decision to call a capability.

The attestation is produced by a Trusted Execution Environment (TEE):

- **Phala Network** — Intel SGX-based confidential compute.
- **Marlin Protocol** — Nitro Enclave-based.
- **AWS Nitro Enclaves** — for agents running on AWS.

The attestation document is a signed JSON blob that includes:
- The model's SHA-256 binary hash (proves which model binary ran).
- The inference request (proves the model saw the exact inputs).
- The TEE's remote attestation quote (proves the TEE is genuine, not emulated).

```json
{
  "model_hash": "sha256:3f7a8b9c2d1e4f5a...",
  "model_name": "theron-cyber-v71a",
  "inference_hash": "sha256:a1b2c3d4e5f6...",
  "tee_provider": "phala",
  "attestation_quote": "AQIDBA...",
  "issued_at": "2026-05-10T14:23:00Z",
  "attestation_jws": "eyJhbGciOiJFUzI1NiJ9..."
}
```

The hive includes the URL of the attestation document in the JWT's `model_attestation` field. The vendor server may fetch and verify this document for L4+ high-assurance routes (e.g., caps marked `requires_model_attestation: true` in their manifest).

For the full attestation router implementation, see [identity/](../../identity/).

---

## Reputation

Each agent DID accumulates a reputation score in the federated identity graph (`id-graph/`). The reputation is computed from:

- Number of successful capability calls (with signed receipts).
- Fraction of calls with valid model attestation.
- Absence of GDPR violation receipts.
- Age of the DID (newer DIDs start at 0.5x weight).
- Cross-hive migration trust (see below).

Reputation is not a gate in the current spec — it is advisory metadata that vendors can use for rate limiting or capability access policies. A vendor might require `reputation_score >= 0.7` for caps marked `high_risk`.

### Cross-hive migration

An agent that migrates from Hive A to Hive B can carry its reputation via a **dual-signed MigrationAttestation** — signed by both hives. The agent's new DID receives a trust multiplier of 0.9x (versus 0.5x for unilateral migration). Foundation-reviewed migrations receive 1.0x. Time decay applies: reputation decays at 0.95x per 90 days of inactivity.

For the full id-graph implementation, see [id-graph/](../../id-graph/).

---

## See also

- [spec/STOA.md §8](../../spec/STOA.md#8-identity--dids-hives-jwts-reputation) — full architecture
- [identity/](../../identity/) — reference hive implementation
- [id-graph/](../../id-graph/) — cross-hive identity and reputation
- [concepts/06-privacy.md](06-privacy.md) — privacy classes and routing
- [conformance/levels.md](../conformance/levels.md) — L3 identity requirements
