# create-stoa-cap

Interactive scaffold for a new Stoa capability.

```bash
npx create-stoa-cap
```

## What it generates

```
my-cap/
├── manifest.json     # Stoa cap manifest — publish to graph/caps/
├── handler.ts        # TypeScript handler stub with correct Stoa/1 shape
├── handler.test.ts   # 5 Vitest test cases
└── README.md         # Next steps
```

## Interactive prompts

1. **Cap URN** — `vendor.domain.action@semver` format, validated by regex.
2. **Side effect class** — `read | create | update | delete | action`.
3. **Idempotency** — `none | client-key | natural-key | server-dedupe`.
4. **Inputs schema** — JSON Schema 2020-12, editable in prompt.
5. **Outputs schema** — same.
6. **Error codes** — multi-select from reserved + custom.
7. **Compensation cap URN** — optional, for saga rollback.
8. **Privacy classes** — `PII | PHI | FINANCIAL | INTERNAL | PUBLIC`, multi-select.

## After generation

```bash
cd my-cap
# 1. Implement handler.ts
# 2. npx vitest run
# 3. Wire into your server (see handler.ts comments)
# 4. cp manifest.json ../../graph/caps/<vendor>/
```

## License

Apache-2.0. See [LICENSE-CODE](../../LICENSE-CODE).
