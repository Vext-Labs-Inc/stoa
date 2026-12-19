# Privacy Classes

**Reference:** [spec/STOA.md §13](../../spec/STOA.md#13-privacy-classes)

Stoa declares privacy classes at the field level in capability manifests. The edge runtime enforces routing rules — a cap that processes EU personal data cannot be routed through a US-only server without explicit consent. This is not advisory metadata; it is enforced at the protocol layer.

---

## The five privacy classes

| Class | Label | Examples |
|---|---|---|
| Personal Identifiable Information | `PII.*` | Name, email, phone, IP address, device ID |
| Protected Health Information | `PHI.*` | Medical records, diagnoses, prescriptions, HIPAA-regulated data |
| Financial | `FINANCIAL.*` | Card numbers, bank accounts, transaction history |
| Internal | `INTERNAL.*` | Trade secrets, unpublished code, internal documents |
| Public | `PUBLIC` | Anything freely available without restriction |

Privacy classes are hierarchical: `PII.eu_personal_data` is a subclass of `PII`. A policy that blocks `PII.*` blocks all PII including EU-specific data.

---

## Declaring privacy classes in a cap manifest

```json
{
  "urn": "urn:stoa:cap:hubspot.contacts.create@2.3.1",
  "inputs_schema": {
    "type": "object",
    "properties": {
      "email": {
        "type": "string",
        "privacy_class": "PII.email",
        "jurisdiction_zones": ["EU", "US"]
      },
      "first_name": {
        "type": "string",
        "privacy_class": "PII.name"
      },
      "medical_notes": {
        "type": "string",
        "privacy_class": "PHI.clinical_notes",
        "jurisdiction_zones": ["EU"]
      }
    }
  },
  "privacy_zones": ["EU", "US"],
  "requires_consent": ["PII.email", "PHI.*"]
}
```

`privacy_class` on an input field: the server must enforce that the field's data is not routed to a region outside the declared `jurisdiction_zones`.

`privacy_zones` on the cap: the entire cap can only be invoked by agents operating in these zones.

`requires_consent`: before processing these fields, the server must verify that the calling agent's JWT includes a valid consent record for the data subject's DID. See [memory/](../../memory/) for the consent system.

---

## Jurisdiction zones

Stoa defines four built-in zones:

| Zone | What it covers |
|---|---|
| `EU` | European Union member states (GDPR applies) |
| `US` | United States (CCPA, HIPAA, etc.) |
| `GLOBAL` | No jurisdiction restriction |
| `PRIVATE` | Data must not leave the calling agent's trust boundary |

Vendors declare their server's zone in `/.well-known/stoa.json`:

```json
{
  "vendor_did": "did:web:api.hubspot.com",
  "jurisdiction_zones": ["EU", "US"],
  "data_residency": "US-EAST"
}
```

If an agent calls a cap with `PII.eu_personal_data` on a server that declares only `["US"]`, the edge runtime blocks the call with `STOA_PRIVACY_ZONE_VIOLATION` (HTTP 451 — Unavailable For Legal Reasons).

---

## Privacy routing in practice

The edge runtime's privacy routing logic:

```
For each field F in inputs where F has privacy_class PC:
  zones_required = manifest.inputs_schema[F].jurisdiction_zones
  server_zones   = /.well-known/stoa.json.jurisdiction_zones

  if not all z in zones_required: z in server_zones:
    REJECT with STOA_PRIVACY_ZONE_VIOLATION
```

This runs before the JWT scope check, before the capability handler, and before any data is transmitted to the vendor's backend.

---

## Logging restrictions

Privacy classes also control what the edge runtime logs:

- `PUBLIC` fields: logged in plaintext in trace and receipt metadata.
- `PII.*` and `INTERNAL.*` fields: the `inputs_hash` in the receipt is `sha256:<hash-of-value>` — never the raw value.
- `PHI.*` and `FINANCIAL.*` fields: neither the value nor the hash is logged. The receipt records only that a field of this class was present.
- `PRIVATE` fields: never logged, never included in any receipt field.

The SDK enforces these rules on the client side before sending. The server enforces them before writing any log.

---

## Consent verification

For caps declaring `requires_consent`, the server checks the agent's JWT for a `consent_token` claim, or verifies a consent record in the [memory/](../../memory/) system. The consent record must:

1. Have been issued by a principal with authority over the data subject's DID.
2. Cover the specific privacy class being accessed.
3. Not be revoked.
4. Not be expired.

```json
{
  "consent_token": "<compact-JWS>",
  "consented_scopes": ["PII.email", "PII.name"],
  "data_subject": "did:web:alice.example.com",
  "granted_by": "did:web:alice.example.com",
  "granted_at": "2026-01-01T00:00:00Z",
  "expires_at": "2027-01-01T00:00:00Z"
}
```

A GDPR forget request deletes all consent records for a data subject DID and propagates a tombstone to all Stoa servers that received calls for that DID within the past 30 days.

---

## Shield policies for privacy enforcement

The [shield/](../../shield/) module lets compliance teams write YAML policies that restrict cap access by privacy class:

```yaml
# healthcare.policy.yaml — example HIPAA policy
name: HIPAA Compliance
rules:
  - id: phi_requires_tee
    effect: require
    cap_pattern: "urn:stoa:cap:*"
    where: "inputs.privacy_class CONTAINS 'PHI'"
    require: model_attestation
    message: "PHI caps require TEE-attested model"

  - id: phi_us_only
    effect: deny
    cap_pattern: "urn:stoa:cap:*"
    where: "inputs.privacy_class CONTAINS 'PHI' AND server.jurisdiction NOT CONTAINS 'US'"
    message: "PHI must stay in US jurisdiction"
```

Policies are evaluated before the capability handler runs. A `deny` evaluation returns `STOA_POLICY_DENIED` (HTTP 403). A `require` evaluation checks the attestation before proceeding.

---

## See also

- [spec/STOA.md §13](../../spec/STOA.md#13-privacy-classes) — architecture and data taxonomy
- [shield/](../../shield/) — policy enforcement
- [memory/](../../memory/) — consent management
- [concepts/05-identity.md](05-identity.md) — identity verification
