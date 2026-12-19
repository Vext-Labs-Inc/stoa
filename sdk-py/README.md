# stoa — Python SDK

**Python SDK for the [Stoa](https://stoa.tryvext.com) open agent-readable SaaS substrate.**

[![PyPI](https://img.shields.io/pypi/v/stoa)](https://pypi.org/project/stoa/)
[![Python](https://img.shields.io/pypi/pyversions/stoa)](https://pypi.org/project/stoa/)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue)](../LICENSE-CODE)

Stoa lets any agent call any SaaS as a typed, signed, idempotent, cost-governed, audit-trailed capability — instead of clicking through a UI. This is the idiomatic Python SDK.

For the TypeScript SDK see [`sdk/`](../sdk/).

---

## Install

```bash
pip install stoa
```

Requires Python 3.10+. Dependencies: `pydantic>=2`, `httpx`, `cryptography`, `zstandard`, `click`.

---

## Quickstart

```python
from stoa import Plan, verify_sync, parse_foundation_root

# Build and execute a plan
result = (Plan()
    .add_step("urn:stoa:cap:hubspot.contacts.create@2.3.1", {"email": "a@b.com"})
    .add_step(
        "urn:stoa:cap:resend.email.send@1.4.0",
        input_from={"to": "$.steps[1].output.email"},
    )
    .budget(50)               # 50-cent ceiling
    .on_failure("compensate") # saga rollback if any step fails
    .execute(
        endpoint="https://tryvext.com/v1/cap",
        agent_jwt="<your-agent-jwt>",
    ))

print(result.status, result.total_cost_cents)

# Verify receipts
verified = verify_sync(
    result.receipts,
    jwks_url="https://tryvext.com/.well-known/stoa-edge/keys.json",
)
print(f"{verified.valid} of {len(result.receipts)} receipts verified")
```

---

## Verify receipts standalone

```python
from stoa import parse_receipts_jsonl, parse_foundation_root, verify_sync

receipts = parse_receipts_jsonl(open("receipts.jsonl").read())
root = parse_foundation_root(open("foundation_root_2026-05-13.sig", "rb").read())
result = verify_sync(receipts, foundation_root=root)
print(f"{result.valid} of {result.valid + result.invalid} verified")
```

---

## Offline bundle search

```python
from stoa import load_bundle

bundle = load_bundle("https://caps.stoa.foundation/2026-05-10/full.tar.zst")
# or: load_bundle("/path/to/local.tar.zst")

results = bundle.search("schedule a demo with someone", top_k=5)
for r in results:
    print(r["urn"], r["score"], r["entry"].summary)
```

---

## Sandbox (no real side effects)

```python
from stoa import Plan, Sandbox

mock = {
    "urn:stoa:cap:hubspot.contacts.create@2.3.1": {
        "status": "ok",
        "output": {"contact_id": "ct_123", "email": "a@b.com"},
    },
    "urn:stoa:cap:resend.email.send@1.4.0": {
        "status": "ok",
        "output": {"message_id": "msg_456"},
    },
}

plan = (Plan()
    .add_step("urn:stoa:cap:hubspot.contacts.create@2.3.1", {"email": "a@b.com"})
    .add_step("urn:stoa:cap:resend.email.send@1.4.0",
              input_from={"to": "$.steps[1].output.email"}))

result = Sandbox.run_sync(plan, snapshot_date="2026-05-10", vendor=mock)
print(result.plan_result.status)  # "ok"
print(result.call_log)            # intercepted calls
```

---

## Lineage

```python
from stoa import lineage_graph, to_dot, ReceiptWithLineage
from stoa.lineage import ReceiptLineageInfo

receipts_with_lineage = [
    ReceiptWithLineage(
        receipt=result.receipts[0],
        lineage=ReceiptLineageInfo(
            consumed_resources=[],
            produced_resource="urn:stoa:res:hubspot.contact:ct_123",
        ),
    ),
]

graph = lineage_graph(receipts_with_lineage)
print(to_dot(graph))  # Graphviz DOT format
```

---

## CLI

```bash
# Verify receipts
stoa verify receipts.jsonl --root foundation_root_2026-05-13.sig

# Download a bundle
stoa pull https://caps.stoa.foundation/2026-05-10/full.tar.zst

# Search a bundle
stoa search "schedule a demo" --bundle ./full.tar.zst

# Execute a plan from YAML
stoa execute plan.yaml --endpoint https://tryvext.com/v1/cap --token <jwt>

# Sandbox a plan
stoa sandbox plan.yaml --snapshot snapshots/2026-05-10.json --date 2026-05-10
```

---

## Async support

All network operations have async variants:

```python
import asyncio
from stoa import Plan, verify, load_bundle_async

async def main():
    plan = Plan().add_step("urn:stoa:cap:hubspot.contacts.create@2.3.1", {"email": "x@y.com"})
    result = await plan.execute_async(endpoint="https://tryvext.com/v1/cap", agent_jwt="...")
    verified = await verify(result.receipts, skip_signature_verification=True)
    bundle = await load_bundle_async("https://caps.stoa.foundation/2026-05-10/full.tar.zst")
    return result, verified, bundle

asyncio.run(main())
```

---

## Comparison with sdk-ts

| Feature | TypeScript (`@stoa/sdk`) | Python (`stoa`) |
|---|---|---|
| Plan builder | `new Plan().addStep(...)` | `Plan().add_step(...)` |
| Execute | `plan.execute(runtime)` | `plan.execute(endpoint, ...)` |
| Verify | `verify(receipts, root)` | `verify_sync(receipts, root)` |
| Offline bundle | `loadBundle(path)` | `load_bundle(path)` |
| Sandbox | `Sandbox.run(plan, date, vendor)` | `Sandbox.run_sync(plan, date, vendor)` |
| Lineage | `lineageGraph(receipts)` | `lineage_graph(receipts)` |
| Schema validation | Zod | Pydantic v2 |
| HTTP client | native fetch | httpx (async + sync) |
| JWS verification | jose | cryptography (ES256) |

---

## Development

```bash
pip install -e ".[dev]"
pytest tests/
```

---

## License

Apache-2.0. See [`LICENSE-CODE`](../LICENSE-CODE).
