# create-stoa-server

Interactive scaffold for a new Stoa-conformant server.

```bash
npx create-stoa-server
```

## What it generates

```
my-server/
├── package.json
├── wrangler.toml      # if Cloudflare Workers
├── vercel.json        # if Vercel
├── fly.toml           # if Fly.io
├── Dockerfile         # if Fly.io / self-hosted
├── src/
│   ├── index.ts       # Main fetch handler
│   ├── wire.ts        # Stoa/1 envelope types
│   ├── receipts.ts    # ES256 signed receipt issuance
│   ├── caps.ts        # Capability registry
│   ├── manifest.json  # /.well-known/stoa.json content
│   └── conformance.ts # Self-test runner
├── tests/
│   ├── receipts.test.ts
│   └── conformance.test.ts
└── README.md
```

## Interactive prompts

1. **Server name** — npm package name.
2. **Vendor DID** — `did:web:<host>`.
3. **Conformance target** — L0 through L4.
4. **Initial caps** — paste URNs or leave blank.
5. **Deploy target** — Cloudflare Workers | Vercel | Express | Fly.io.

## The scaffold is runnable

After `npm install` and setting `STOA_SIGNING_KEY`, the server starts and passes the conformance suite at the declared level.

```bash
cd my-server
npm install
export STOA_SIGNING_KEY="$(cat signing-key.pem)"
npm run dev
npx @stoa/conformance test http://localhost:3000 --level L1
```

## Add capabilities

```bash
cd my-server
npx create-stoa-cap
# Wire the generated handler into src/caps.ts
```

## License

Apache-2.0. See [LICENSE-CODE](../../LICENSE-CODE).
