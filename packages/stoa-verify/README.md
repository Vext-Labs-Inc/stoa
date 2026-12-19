# stoa-verify

Reference verifier for Stoa receipts. JWS-ES256 signature check, Merkle
inclusion-proof replay, and daily-anchor reconciliation in one command.

Stoa is the wire spec for agent-readable SaaS. Every action emitted by a
Stoa-implementing vendor is a JWS-signed receipt anchored to a daily
Merkle root that anyone can re-verify offline. This package is the
reference verifier.

- Neutral spec home: [stoa.tryvext.com](https://stoa.tryvext.com)
- Default receipt store: `https://theron.tryvext.com` (Theron is one of
  many implementations of Stoa; override with `--base-url` or
  `STOA_BASE_URL` to point at another vendor.)

## Install

```
pip install stoa-verify
```

Python 3.9 or newer. Pure stdlib + `requests` + `cryptography`.

## 30-second usage

```
stoa-verify https://theron.tryvext.com/api/stoa/receipt/<id>
```

Output:

```
[OK] Verified receipt 9c3a8f1d4b6e... signed by did:web:stoa.tryvext.com
  host:    https://theron.tryvext.com
  spec:    https://stoa.tryvext.com
  [ok] fetch_receipt: fetched receipt 9c3a8f1d4b6e... from theron.tryvext.com
  [ok] verify_signature: ES256 signature valid under kid=stoa-edge-1
  [ok] check_leaf:       leaf hash matches receipt body sha256(jws)
  [ok] check_anchor:     replayed Merkle root matches published daily anchor
  -> signature chain intact; daily anchor matches; receipt is authentic.
```

Exit code is `0` for valid receipts, `1` for invalid, `2` for usage errors.

Pass a receipt id directly if you have one:

```
stoa-verify 9c3a8f1d4b6e... --base-url https://theron.tryvext.com
```

Machine-readable output:

```
stoa-verify <id> --json
```

## Python API

```python
from stoa_verify import verify

result = verify("https://theron.tryvext.com/api/stoa/receipt/9c3a8f1d...")
print(result.valid)        # True
print(result.vendor_did)   # did:web:stoa.tryvext.com
print(result.render())     # full human-readable chain
```

## What the verifier checks

1. **fetch_receipt** — pulls the receipt envelope from
   `<base>/api/stoa/receipt/<id>`. The host must return a Stoa receipt
   envelope containing the JWS and an inclusion proof.
2. **verify_signature** — pulls JWKS from
   `<base>/.well-known/stoa-edge/keys.json`, validates the ES256
   signature on the JWS.
3. **check_leaf** — re-derives `sha256(jws)` and compares it against
   the leaf hash in the inclusion proof.
4. **check_anchor** — replays the sibling path up to the daily Merkle
   root and reconciles against the published anchor at
   `<base>/.well-known/stoa-edge/daily-roots/<date>.json`.

Today's receipts are sealed at the leaf but the daily root is not
published until the next anchor cron run. The verifier reports a sealed-
leaf success in that case (see `check_anchor` step detail).

## How this relates to the Stoa spec

- The spec is at [stoa.tryvext.com](https://stoa.tryvext.com).
- Theron (by Vext Labs) at [theron.tryvext.com](https://theron.tryvext.com)
  is one Stoa implementation. It emits receipts every time an agent
  hits a `vext.*` capability.
- Any vendor can implement Stoa. `stoa-verify` works against any host
  that exposes `/api/stoa/receipt/<id>`, `/.well-known/stoa-edge/keys.json`,
  and `/.well-known/stoa-edge/daily-roots/<date>.json`.

## License

Apache 2.0. See [LICENSE](./LICENSE).

## Contributing

Source lives in the public Stoa repo:
[github.com/Vext-Labs-Inc/stoa](https://github.com/Vext-Labs-Inc/stoa).
File issues + PRs against `packages/stoa-verify/`.
