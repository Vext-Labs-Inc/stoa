"""
Sandbox — execute a plan against recorded vendor-response snapshots.

No real side effects. Accepts a ``MockVendor`` mapping capability URNs to
canned responses (or callables returning responses).

Reference: STOA.md §16 (sandbox, replay, lineage).
"""

from __future__ import annotations

import hashlib
import json
import logging
import math
import time
from dataclasses import dataclass, field
from typing import Any, Callable, Union
from unittest.mock import AsyncMock, MagicMock, patch

from .execute import ExecuteOptions, ExecuteResult, StoaExecutionError
from .plan import Plan
from .types import Cost, CostBreakdownItem, PlanResult, Receipt

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Mock vendor types
# ---------------------------------------------------------------------------

MockResponseOk = dict  # {"status": "ok", "output": ..., "receipt": ...}
MockResponseErr = dict  # {"status": "error", "code": ..., "message": ...}
MockResponse = Union[MockResponseOk, MockResponseErr]
MockVendorFn = Callable[[dict[str, Any]], MockResponse]
MockVendor = dict[str, Union[MockResponse, MockVendorFn]]


def _hash_json(obj: Any) -> str:
    canonical = json.dumps(obj, sort_keys=True, separators=(",", ":"))
    return "sha256:0x" + hashlib.sha256(canonical.encode()).hexdigest()


# ---------------------------------------------------------------------------
# SandboxResult
# ---------------------------------------------------------------------------


@dataclass
class SandboxResult:
    plan_result: PlanResult
    call_log: list[dict[str, Any]] = field(default_factory=list)
    snapshot_date: str = ""


# ---------------------------------------------------------------------------
# Sandbox class
# ---------------------------------------------------------------------------


class Sandbox:
    """Execute a :class:`~stoa.plan.Plan` against a recorded MockVendor snapshot.

    Example::

        from stoa import Plan, Sandbox

        mock: MockVendor = {
            "urn:stoa:cap:hubspot.contacts.create@2.3.1": {
                "status": "ok",
                "output": {"contact_id": "ct_123", "email": "a@b.com"},
            },
        }

        result = await Sandbox.run(
            Plan().add_step("urn:stoa:cap:hubspot.contacts.create@2.3.1", {"email": "a@b.com"}),
            snapshot_date="2026-05-10",
            vendor=mock,
        )
        assert result.plan_result.status == "ok"
    """

    @staticmethod
    async def run(
        plan: Plan,
        snapshot_date: str,
        vendor: MockVendor,
    ) -> SandboxResult:
        """Execute *plan* against *vendor* snapshots.

        Args:
            plan: A built :class:`~stoa.plan.Plan` instance.
            snapshot_date: ISO date string for the snapshot (e.g. ``"2026-05-10"``).
            vendor: Mapping of capability URN to :data:`MockResponse` or
                callable that accepts input and returns :data:`MockResponse`.

        Returns:
            :class:`SandboxResult` with the :class:`PlanResult` and call log.
        """
        call_log: list[dict[str, Any]] = []

        async def _fake_execute_async(
            endpoint: str,
            cap: str,
            input_data: dict[str, Any],
            **kwargs: Any,
        ) -> ExecuteResult:
            mock_entry = vendor.get(cap)
            if mock_entry is None:
                raise StoaExecutionError(
                    "not_found",
                    f"No mock registered for capability {cap}",
                )

            response: MockResponse
            if callable(mock_entry):
                response = mock_entry(input_data)
            else:
                response = mock_entry

            call_log.append({"cap": cap, "input": input_data, "output": response})

            if response.get("status") == "error":
                raise StoaExecutionError(
                    code=response.get("code", "sandbox_error"),
                    message=response.get("message", "Sandbox error"),
                )

            # Build synthetic receipt
            ts = int(time.time())
            receipt_overrides = response.get("receipt", {}) or {}
            synthetic_receipt = Receipt(
                alg="ES256",
                sig="sandbox-sig",
                vendor_did="did:web:sandbox.stoa.internal",
                ts=ts,
                cap=cap,
                input_hash=_hash_json(input_data),
                output_hash=_hash_json(response.get("output")),
                merkle_root=f"sandbox-root-{snapshot_date}",
                merkle_proof=[],
                **{
                    k: v
                    for k, v in receipt_overrides.items()
                    if k
                    in (
                        "agent_co_sig",
                        "state_delta_hash",
                        "cost_actual_cents",
                        "settlement_ref",
                        "trace_id",
                    )
                },
            )

            return ExecuteResult(
                output=response.get("output"),
                receipt=synthetic_receipt,
                cost=Cost(
                    actual_cents=0.0,
                    breakdown=[
                        CostBreakdownItem(kind="sandbox.simulated", amount_cents=0.0)
                    ],
                ),
            )

        # Patch execute_async inside the plan module for the duration of this call
        with patch("stoa.plan.execute_async", side_effect=_fake_execute_async):
            plan_result = await plan.execute_async(
                endpoint="https://sandbox.stoa.internal/v1/execute",
                options=ExecuteOptions(max_retry=0),
            )

        return SandboxResult(
            plan_result=plan_result,
            call_log=call_log,
            snapshot_date=snapshot_date,
        )

    @staticmethod
    def run_sync(
        plan: Plan,
        snapshot_date: str,
        vendor: MockVendor,
    ) -> SandboxResult:
        """Synchronous wrapper around :meth:`run`."""
        import asyncio

        return asyncio.run(Sandbox.run(plan, snapshot_date, vendor))
