# Tutorial: Add a Vendor Adapter in 30 Minutes

This tutorial generates a Stoa adapter from an OpenAPI 3.1 spec, adds compensation declarations, and publishes it to the capability graph. No manual JSON authoring required.

---

## Prerequisites

```bash
npm install -g @stoa/adapters-cli
```

---

## Step 1: Fetch the vendor's OpenAPI spec

```bash
curl -o vendor-openapi.json https://api.example.com/.well-known/openapi.json
# or
stoa-adapters fetch acme https://api.example.com/.well-known/openapi.json
```

---

## Step 2: Generate the adapter skeleton

```bash
stoa-adapters generate acme vendor-openapi.json \
  --vendor-did did:web:api.acme.com \
  --output adapters/acme/
```

This produces:

```
adapters/acme/
├── manifest.json           # vendor metadata
├── caps/
│   ├── acme.contacts.create.json
│   ├── acme.contacts.list.json
│   ├── acme.contacts.delete.json
│   └── ... (one per OpenAPI operation)
├── src/
│   ├── adapter.ts          # HTTP mapping: Stoa inputs → vendor API call → Stoa output
│   └── types.ts            # Generated TypeScript types from OpenAPI schemas
└── tests/
    └── adapter.test.ts     # Smoke tests for each cap
```

---

## Step 3: Review and enrich the generated caps

The generator creates correct structure but cannot infer everything. Open each cap JSON and fill in:

### Side effects

The generator infers side effects from HTTP method:
- `GET` → `read`
- `POST` → `create`
- `PUT`/`PATCH` → `update`
- `DELETE` → `delete`

Review these and correct cases where a `POST` is actually an `action` (not a resource create).

### Idempotency class

```json
{
  "urn": "urn:stoa:cap:acme.contacts.create@1.0.0",
  "idempotency": {
    "class": "client-key",
    "key_field": "idem_key",
    "window_seconds": 86400
  }
}
```

Options: `none` | `client-key` | `natural-key` | `server-dedupe`. Most `create` operations should be `client-key`.

### Compensation declarations

```json
{
  "urn": "urn:stoa:cap:acme.contacts.create@1.0.0",
  "compensation": {
    "cap": "urn:stoa:cap:acme.contacts.delete@1.0.0",
    "inputs_from_output": {
      "contact_id": "$.id"
    }
  }
}
```

Add compensation declarations for all `create`, `update`, and `delete` caps.

### Privacy classes

Annotate any field that carries personal data:

```json
{
  "inputs_schema": {
    "properties": {
      "email": {
        "type": "string",
        "format": "email",
        "privacy_class": "PII.email",
        "jurisdiction_zones": ["EU", "US"]
      }
    }
  }
}
```

---

## Step 4: Implement the adapter handler

The generator stubs `adapter.ts` with the correct structure. Fill in the actual HTTP call:

```typescript
// adapters/acme/src/adapter.ts
import { z } from 'zod';

export const contactsCreate = {
  inputsSchema: z.object({
    email: z.string().email(),
    name: z.string().optional(),
    tags: z.array(z.string()).optional(),
  }),

  handler: async (inputs: { email: string; name?: string; tags?: string[] }) => {
    const resp = await fetch('https://api.acme.com/v2/contacts', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${process.env.ACME_API_KEY}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': inputs._idem_key,  // passed through by the runtime
      },
      body: JSON.stringify({
        email: inputs.email,
        display_name: inputs.name,
        tags: inputs.tags ?? [],
      }),
    });

    if (!resp.ok) {
      const body = await resp.json();
      throw new StoaVendorError({
        code: 'STOA_VENDOR_ERROR',
        vendorCode: body.error_code,
        vendorMessage: body.message,
        hint: body.error_code === 'DUPLICATE_EMAIL'
          ? 'A contact with this email already exists. Use acme.contacts.list to find them.'
          : undefined,
      });
    }

    const contact = await resp.json();
    return {
      id: contact.id,
      email: contact.email,
      created_at: contact.created_at,
    };
  },
};
```

---

## Step 5: Run the tests

```bash
cd adapters/acme
npx vitest run
```

The generated tests cover: valid inputs, invalid inputs (schema rejection), vendor error surfacing, and idempotency. Add test cases for any edge cases specific to this vendor.

---

## Step 6: Validate and lint the caps

```bash
stoa-adapters validate adapters/acme/caps/
```

This checks:
- All required fields present in every cap JSON.
- Compensation caps declared for all non-read caps.
- Privacy class annotations on all PII/PHI fields.
- Idempotency class declared.
- JSON Schema valid.

Fix any warnings before submitting.

---

## Step 7: Submit to the graph

Open a PR against `Vext-Labs-Inc/stoa`:

```bash
# Copy caps to graph/caps/
cp adapters/acme/caps/*.json graph/caps/acme/

# Sign the bundle (requires STOA_VENDOR_KEY env var — your ES256 private key)
stoa-adapters sign graph/caps/acme/ --vendor-did did:web:api.acme.com

git add graph/caps/acme/ adapters/acme/
git commit -m "feat(adapters): add Acme adapter — N caps"
```

The PR review checklist:
- [ ] All caps have side_effect declared.
- [ ] All non-read caps have compensation declarations.
- [ ] Privacy class annotations present on PII/PHI fields.
- [ ] Idempotency class declared.
- [ ] At least one working test per cap.
- [ ] Vendor's DID document is published and resolves.
- [ ] No sensitive data (API keys, tokens) in committed files.

Adapter PRs are typically reviewed within 3 business days. Once merged, the caps appear in the daily graph bundle and are searchable via `stoa search`.

---

## See also

- [adapters/README.md](../../adapters/README.md) — adapter framework docs
- [integrations/05-langgraph.md](../integrations/05-langgraph.md) — using the adapter from LangGraph
- [conformance/levels.md](../conformance/levels.md) — L4 compensation requirements
