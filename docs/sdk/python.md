# Python SDK Reference

**Package:** `stoa` · **Source:** [sdk-py/](../../sdk-py/) · **Requires:** Python 3.11+

---

## Installation

```bash
pip install stoa
# or
uv add stoa
```

---

## `StoaClient`

```python
from stoa import StoaClient

async with StoaClient(
    endpoint="https://stoa.tryvext.com/v1/cap",
    agent_jwt=os.environ["STOA_AGENT_JWT"],
    default_budget_usd=1.00,
    timeout=30.0,
) as client:
    result = await client.call(...)
```

### Constructor parameters

| Parameter | Type | Default | Description |
|---|---|---|---|
| `endpoint` | `str` | required | Stoa server URL |
| `agent_jwt` | `str \| None` | `None` | Agent JWT (required at L3+) |
| `default_budget_usd` | `float \| None` | `None` | Default per-call budget |
| `timeout` | `float` | `30.0` | Request timeout in seconds |
| `session` | `aiohttp.ClientSession \| None` | `None` | Custom HTTP session |

### `await client.call(cap, inputs, **options)`

```python
result = await client.call(
    "urn:stoa:cap:resend.email.send@1.4.0",
    inputs={"to": "alice@example.com", "subject": "Test", "html": "<p>Hi</p>"},
    idem_key="550e8400-e29b-41d4-a716-446655440000",
    budget_usd=0.01,
    trace_id="00-4bf9...-1",
)

result.output    # dict
result.receipt   # StoaReceipt (dataclass)
```

### `await client.fetch_manifest(cap_urn)`

```python
manifest = await client.fetch_manifest("urn:stoa:cap:hubspot.contacts.create@2.3.1")
manifest.urn
manifest.side_effect
manifest.compensation
```

### `await client.fetch_merkle_root(date=None)`

```python
root = await client.fetch_merkle_root("2026-05-10")
root.root         # sha256:...
root.date         # "2026-05-10"
root.jws          # foundation ES256 signature
```

---

## `Plan`

```python
from stoa import Plan

result = await (
    Plan(id="my-plan-id")
    .add_step("urn:stoa:cap:hubspot.contacts.create@2.3.1", {
        "email": "alice@example.com",
        "first_name": "Alice",
    })
    .add_step("urn:stoa:cap:stripe.subscriptions.create@3.1.0", {
        "input_from": {"customer_email": "$.steps[0].output.email"},
        "price_id": "price_monthly_pro",
    })
    .budget(5.00)
    .on_failure("compensate")
    .execute(
        endpoint="https://stoa.tryvext.com/v1/cap",
        agent_jwt=os.environ["STOA_AGENT_JWT"],
    )
)

if result.outcome == "succeeded":
    print(result.saga_id)
    for step in result.steps:
        print(step.cap, step.output)
elif result.outcome == "compensated":
    print(f"Failed at step {result.failed_at_step}: {result.failed_cap}")
```

### `Plan` methods

| Method | Description |
|---|---|
| `.add_step(cap, inputs, **options)` | Add a sequential step |
| `.add_parallel_group(steps)` | Add concurrent steps |
| `.budget(amount_usd)` | Set total budget ceiling |
| `.on_failure(strategy)` | Set failure strategy: `"compensate"`, `"abort"`, or dict with `strategy`, `max_attempts`, `backoff_ms`, `fallback` |
| `.execute(**options)` | Execute and return `PlanResult` |

---

## `verify_receipt`

```python
from stoa import verify_receipt

verified = await verify_receipt(
    receipt,
    fetch_foundation_root=True,   # or: foundation_root=pre_fetched_root
    clock_skew_seconds=30,
)

verified.valid           # bool
verified.reasons         # list[str] — non-empty if not valid
verified.cap             # str
verified.anchored_at     # str | None — ISO timestamp
verified.merkle_included # bool | None
```

---

## `StoaError`

```python
from stoa import StoaError

try:
    await client.call("urn:stoa:cap:missing@1.0.0", inputs={})
except StoaError as e:
    e.code           # "STOA_CAP_NOT_FOUND"
    e.message        # str
    e.hint           # str | None
    e.vendor_code    # str | None
    e.vendor_message # str | None
    e.http_status    # int
    e.details        # dict | None
```

---

## Synchronous wrapper

For scripts and non-async contexts:

```python
from stoa.sync import StoaClientSync

with StoaClientSync(endpoint="...", agent_jwt="...") as client:
    result = client.call("urn:stoa:cap:resend.email.send@1.4.0", inputs={...})
```

---

## Django / FastAPI integration

```python
# FastAPI example — share a single client across requests
from contextlib import asynccontextmanager
from fastapi import FastAPI
from stoa import StoaClient

stoa: StoaClient | None = None

@asynccontextmanager
async def lifespan(app: FastAPI):
    global stoa
    stoa = StoaClient(endpoint=settings.STOA_ENDPOINT, agent_jwt=settings.STOA_JWT)
    yield
    await stoa.close()

app = FastAPI(lifespan=lifespan)

@app.post("/signup")
async def signup(email: str):
    result = await stoa.call("urn:stoa:cap:hubspot.contacts.create@2.3.1", {"email": email})
    return {"contact_id": result.output["contact_id"]}
```

---

## See also

- [sdk/typescript.md](typescript.md) — TypeScript SDK
- [quickstart/client.md](../quickstart/client.md) — getting started
- [tutorials/02-build-a-client.md](../tutorials/02-build-a-client.md) — hands-on tutorial
