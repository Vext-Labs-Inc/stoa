# Signed Receipts and Merkle Anchoring

**Reference:** [spec/STOA.md §11](../../spec/STOA.md#11-receipts--audit)

Every successful Stoa capability call produces a **signed receipt** — a JWS-encoded proof of what ran, when it ran, what inputs it received, and what it returned. Receipts accumulate into a daily **Merkle tree** anchored with a foundation-signed root. Together they provide a tamper-evident audit trail that any party can verify offline, without contacting the server that issued the receipts.

---

## Why receipts matter

Consider an agent that charges a customer $500 via Stripe. Three questions arise immediately:

1. Did it actually happen? (Did the API call succeed?)
2. What exactly did it call? (Were the inputs what the orchestrator intended?)
3. Can you prove it later? (If the agent is gone, can you reconstruct the audit log?)

Traditional API calls answer question 1 (200 OK) but not 2 or 3. The server's own logs are the only record, and they're mutable.

Stoa receipts answer all three. The receipt is cryptographically signed at the moment of execution. The signature is over the exact inputs hash and outputs hash, not just a "success" boolean. The daily Merkle anchor means you can prove that receipt R existed at date D without trusting the server's current state.

---

## Receipt structure

```json
{
  "receipt_id": "rcpt_01JVKQ8HABC",
  "cap": "urn:stoa:cap:stripe.charges.create@3.1.0",
  "outcome": "ok",
  "inputs_hash": "sha256:a3f8d7e9c2b1f4a5...",
  "output_hash": "sha256:b7c1e2f3a4d5b6c7...",
  "issued_at": "2026-05-10T14:23:00.412Z",
  "vendor": "did:web:api.stripe.com",
  "agent": "did:web:agent.acme.com",
  "idem_key": "550e8400-e29b-41d4-a716-446655440000",
  "plan_id": "plan_01JVKQ7ZXYZ",
  "step_index": 2,
  "trace_id": "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01",
  "jws": "eyJhbGciOiJFUzI1NiIsImtpZCI6InN0cmlwZS1rZXktMjAyNiJ9..."
}
```

### The `jws` field

The JWS is an ES256 compact serialization. The protected header contains:

```json
{
  "alg": "ES256",
  "kid": "stripe-key-2026"
}
```

The payload is the receipt object with the `jws` field removed, then JSON-canonicalized (RFC 8785 — alphabetical key order, no extra whitespace). This means the signature is over the exact bytes of the receipt data, not a summary.

To verify offline:

```typescript
import { compactVerify } from 'jose';
import { fetchVendorPublicKey } from '@stoa/sdk';

const vendorPublicKey = await fetchVendorPublicKey('did:web:api.stripe.com');
const { payload } = await compactVerify(receipt.jws, vendorPublicKey);
const receiptData = JSON.parse(new TextDecoder().decode(payload));

// receiptData matches the receipt object (minus jws)
assert(receiptData.receipt_id === receipt.receipt_id);
assert(receiptData.inputs_hash === receipt.inputs_hash);
```

The vendor's public key is fetched from their DID document at `https://api.stripe.com/.well-known/did.json`. Once you have the public key, verification is entirely offline — no network call to Stripe required.

---

## The `inputs_hash` and `output_hash` fields

These are `sha256:` hashes of the canonical JSON serialization of the `inputs` object and the `output` object respectively. "Canonical" means RFC 8785 JSON canonicalization: keys sorted alphabetically, no extra whitespace, Unicode escaping normalized.

Why hash and not include the full data?

1. Receipts may be stored in logs, replicated, and made public. Including raw inputs would leak PII.
2. The hashes let you prove tamper-evidence without storing the data twice.
3. You can verify "did this specific input produce this specific output" by independently computing the hash of the data you have and comparing.

To verify a specific call:

```typescript
import { createHash } from 'node:crypto';
import { canonicalize } from 'json-canonicalize';

const inputsHash = 'sha256:' + createHash('sha256')
  .update(canonicalize(inputs))
  .digest('hex');

assert(inputsHash === receipt.inputs_hash, 'Inputs were tampered with');
```

---

## Daily Merkle anchoring

Individual receipts are verifiable against the vendor's public key. But that only proves the vendor signed something at some time — it doesn't prevent the vendor from issuing a backdated receipt or revoking a genuine one.

The Merkle anchor solves this. Every 24 hours (at 00:00 UTC), the Stoa foundation runs a clearing process:

1. Collect all receipts issued in the previous 24 hours from all participating vendors (via their signed receipt streams).
2. Build a Merkle tree over the receipt IDs, using SHA-256 as the hash function.
3. Sign the Merkle root with the foundation's ES256 key.
4. Publish the signed root at `https://stoa.tryvext.com/v1/merkle/<YYYY-MM-DD>`.

```json
{
  "date": "2026-05-10",
  "root": "sha256:d4e5f6a7b8c9d0e1...",
  "receipt_count": 148923,
  "vendor_count": 47,
  "jws": "eyJhbGciOiJFUzI1NiIsImtpZCI6ImZvdW5kYXRpb24ta2V5LTIwMjYifQ..."
}
```

### What the Merkle anchor proves

Given a receipt R and a Merkle proof P for date D:

- R existed on date D (it was included in the tree).
- No receipts included in the D tree have been removed (removing any receipt changes the root).
- The foundation signed the root on date D (not retroactively).

This means: if a vendor tries to deny that a capability executed, they must explain why the receipt ID is in the Merkle tree for that day. If they try to forge a receipt, they cannot get it into a past tree (the foundation has already signed a different root).

### Inclusion proof

The SDK provides Merkle proof retrieval and verification:

```typescript
import { fetchMerkleProof, verifyMerkleInclusion } from '@stoa/sdk';

const proof = await fetchMerkleProof(receipt.receipt_id, '2026-05-10');
const root = await fetch('https://stoa.tryvext.com/v1/merkle/2026-05-10')
  .then(r => r.json());

const included = verifyMerkleInclusion(receipt.receipt_id, proof, root.root);
assert(included === true);
```

The proof is a list of sibling hashes along the path from the leaf to the root — standard binary Merkle proof construction.

---

## Receipt streams

Servers publish receipts to a receipt stream. The stream is a newline-delimited JSON file (NDJSON) available at `GET /v1/receipts/stream?from=<ISO timestamp>`. The foundation ingests these streams to build the daily Merkle tree.

For high-volume vendors (>10K calls/day), the stream can be delivered via signed bundle to an R2-compatible storage endpoint. See [spec/SPEC.md §6](../../spec/SPEC.md#6-receipts--audit) for the bundle format.

---

## Receipt lifecycle: states

| Outcome | When | Meaning |
|---|---|---|
| `ok` | Successful execution | Cap ran; output is valid |
| `deduplicated` | Same `idem_key` seen before | Server returned stored response; no re-execution |
| `compensated` | Saga rollback ran this cap | The compensation cap for a failed step executed |
| `failed` | Execution attempted but failed | `error` object present; no `output` |

Note: `failed` receipts are still signed and still included in the Merkle tree. The receipt proves the attempt happened, even if the attempt failed. This is important for audit — "we tried and it failed" is different from "we never tried."

---

## GDPR and data minimization

Receipts are stored indefinitely by default (Merkle anchoring requires they exist for at least 30 days post-anchoring to serve proofs). However:

- The receipt itself contains only hashes of inputs/outputs, not the raw data.
- The vendor's internal receipt store may contain raw data; that store is subject to the vendor's GDPR policy.
- Stoa provides a `GDPR-Forget: <receipt_id>` header for requests. This signals the server to exclude the receipt from future Merkle trees and to delete raw inputs from its internal store. The receipt ID remains in the tree for past anchored dates (you cannot retroactively alter a signed Merkle tree), but no new data about the deleted receipt is created.

See [concepts/06-privacy.md](06-privacy.md) for the privacy class system and routing enforcement.

---

## Verifying receipts in the SDK

```typescript
import { verify } from '@stoa/sdk';

// Verify a single receipt
const result = await verify(receipt, {
  fetchFoundationRoot: true,  // automatically fetches the daily root
});
console.log(result.valid);          // true or false
console.log(result.reasons);        // [] if valid; array of failure reasons if not
console.log(result.anchored_at);    // ISO timestamp of the Merkle root signing

// Verify a batch of receipts from a multi-step plan
const batchResult = await verify(receipts, {
  foundationRoot: rootFromCache,    // or fetchFoundationRoot: true
});
console.log(batchResult.all_valid); // true only if every receipt is valid
console.log(batchResult.results);   // per-receipt results
```

---

## See also

- [spec/STOA.md §11](../../spec/STOA.md#11-receipts--audit) — architecture decision and rationale
- [concepts/03-sagas.md](03-sagas.md) — how receipts chain in multi-vendor sagas
- [sdk/typescript.md](../sdk/typescript.md) — `verify()` API reference
- [conformance/levels.md](../conformance/levels.md) — what receipt features are required at each level
