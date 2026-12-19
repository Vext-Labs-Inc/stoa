"""
Execution engine — POST to a Stoa/1 endpoint.

Handles:
- Idempotency key generation
- Exponential backoff retry on transient errors
- Typed error surfacing with remediation hints
- Acting-As header propagation

Reference: STOA.md §5, §6.
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import time
from dataclasses import dataclass, field
from typing import Any

import httpx

from .types import Cost, Receipt, RemediationInfo, StateDelta

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Error class
# ---------------------------------------------------------------------------


class StoaExecutionError(Exception):
    """Raised when a Stoa capability call fails."""

    def __init__(
        self,
        code: str,
        message: str,
        *,
        remediation: RemediationInfo | None = None,
        trace_id: str | None = None,
        details: dict[str, Any] | None = None,
        status: int | None = None,
    ) -> None:
        super().__init__(message)
        self.code = code
        self.remediation = remediation
        self.trace_id = trace_id
        self.details = details
        self.status = status

    def __repr__(self) -> str:
        return (
            f"StoaExecutionError(code={self.code!r}, message={str(self)!r}, "
            f"status={self.status})"
        )


# ---------------------------------------------------------------------------
# Execute options and result
# ---------------------------------------------------------------------------


@dataclass
class ExecuteOptions:
    """Options controlling retry behaviour and audit headers."""

    max_retry: int = 3
    """Maximum retry attempts on transient errors (default 3)."""
    retry_delay_ms: int = 500
    """Initial retry delay in ms; doubles each attempt (default 500)."""
    acting_as: dict[str, str] | None = None
    """Acting-As header fields: user_id, agent_id, session_id, trace_id."""
    strict_mode: bool = False
    """If True, raise on partial non-ok responses."""


@dataclass
class ExecuteResult:
    output: Any
    receipt: Receipt | None = None
    state_delta: StateDelta | None = None
    cost: Cost | None = None
    warnings: list[dict[str, Any]] = field(default_factory=list)
    continuation: str | None = None


# ---------------------------------------------------------------------------
# Idem key helper
# ---------------------------------------------------------------------------


def _idem_key(*parts: str) -> str:
    """Generate a deterministic idempotency key from parts."""
    return ":".join(parts)


def _hash_json(obj: Any) -> str:
    canonical = json.dumps(obj, sort_keys=True, separators=(",", ":"))
    return "sha256:0x" + hashlib.sha256(canonical.encode()).hexdigest()


# ---------------------------------------------------------------------------
# Core execute function
# ---------------------------------------------------------------------------


async def execute_async(
    endpoint: str,
    cap: str,
    input_data: dict[str, Any],
    *,
    auth_token: str | None = None,
    agent_jwt: str | None = None,
    agent_did: str | None = None,
    idem: str | None = None,
    plan_id: str | None = None,
    step_id: int | str | None = None,
    budget_ceiling_cents: float | None = None,
    policy: dict[str, Any] | None = None,
    options: ExecuteOptions | None = None,
) -> ExecuteResult:
    """Execute a single Stoa/1 capability call (async).

    Args:
        endpoint: The Stoa Edge endpoint URL (e.g. ``https://tryvext.com/v1/cap``).
        cap: Capability URN (e.g. ``urn:stoa:cap:hubspot.contacts.create@2.3.1``).
        input_data: Input payload dict.
        auth_token: Bearer auth token.
        agent_jwt: Agent JWT (X-Stoa-Agent-JWT header).
        agent_did: Agent DID (included in request envelope).
        idem: Idempotency key; auto-generated from plan/step if absent.
        plan_id: Plan ID for trace context.
        step_id: Step ID for trace context.
        budget_ceiling_cents: Hard budget ceiling in USD cents.
        policy: Step-level policy overrides.
        options: :class:`ExecuteOptions` for retry/backoff/acting-as.

    Returns:
        :class:`ExecuteResult` on success.

    Raises:
        :class:`StoaExecutionError` on non-retryable failure or exhausted retries.
    """
    opts = options or ExecuteOptions()

    # Build idempotency key
    resolved_idem = idem
    if not resolved_idem and (plan_id or step_id):
        agent = agent_did or "agent"
        resolved_idem = _idem_key(agent, plan_id or "plan", str(step_id or "0"))

    # Build request envelope
    envelope: dict[str, Any] = {
        "stoa": "1",
        "cap": cap,
        "input": input_data,
    }
    if resolved_idem:
        envelope["idem"] = resolved_idem
    if agent_jwt or agent_did:
        envelope["agent"] = {
            k: v
            for k, v in {"jwt": agent_jwt, "issuer": agent_did}.items()
            if v is not None
        }
    if plan_id or step_id is not None:
        envelope["trace"] = {
            k: v
            for k, v in {"plan": plan_id, "step": step_id}.items()
            if v is not None
        }
    if budget_ceiling_cents is not None:
        envelope["budget"] = {"ceiling_cents": budget_ceiling_cents}
    if policy:
        envelope["policy"] = policy

    # Build headers
    headers: dict[str, str] = {
        "Content-Type": "application/json",
        "Accept": "application/json",
    }
    if auth_token:
        headers["Authorization"] = f"Bearer {auth_token}"
    if agent_jwt:
        headers["X-Stoa-Agent-JWT"] = agent_jwt
    if resolved_idem:
        headers["Idempotency-Key"] = resolved_idem

    if opts.acting_as:
        parts = [f"{k}={v}" for k, v in opts.acting_as.items() if v]
        if parts:
            headers["Acting-As"] = "; ".join(parts)

    # Retry loop
    attempt = 0
    last_error: StoaExecutionError | None = None

    while attempt <= opts.max_retry:
        try:
            result = await _do_request(endpoint, envelope, headers)
            return result
        except StoaExecutionError as exc:
            last_error = exc
            hint = exc.remediation.hint if exc.remediation else None
            is_retryable = (
                hint == "backoff"
                or exc.code in ("service_unavailable", "rate_limited", "network_error")
            )
            if not is_retryable or attempt >= opts.max_retry:
                raise

            retry_after_ms: float
            if exc.remediation and exc.remediation.retry_after_ms is not None:
                retry_after_ms = float(exc.remediation.retry_after_ms)
            else:
                retry_after_ms = opts.retry_delay_ms * (2**attempt)

            logger.debug(
                "[stoa execute] Retrying in %.0fms (attempt %d/%d) — %s",
                retry_after_ms,
                attempt + 1,
                opts.max_retry,
                exc.code,
            )
            await asyncio.sleep(retry_after_ms / 1000.0)
            attempt += 1
        except Exception as exc:
            raise StoaExecutionError(
                "network_error", str(exc)
            ) from exc

    raise last_error or StoaExecutionError("unknown_error", "Execution failed")


async def _do_request(
    endpoint: str,
    envelope: dict[str, Any],
    headers: dict[str, str],
) -> ExecuteResult:
    """Perform a single HTTP POST to the Stoa endpoint."""
    try:
        async with httpx.AsyncClient(timeout=60.0) as client:
            resp = await client.post(endpoint, json=envelope, headers=headers)
    except httpx.HTTPError as exc:
        raise StoaExecutionError("network_error", str(exc)) from exc

    try:
        body = resp.json()
    except Exception:
        raise StoaExecutionError(
            "parse_error",
            f"Server returned non-JSON response (HTTP {resp.status_code})",
            status=resp.status_code,
        )

    if not isinstance(body, dict) or body.get("stoa") != "1":
        raise StoaExecutionError(
            "protocol_error",
            f"Response does not conform to Stoa/1 envelope (HTTP {resp.status_code})",
            status=resp.status_code,
        )

    status = body.get("status")

    if status == "error":
        err_obj = body.get("error", {})
        remediation: RemediationInfo | None = None
        if "remediation" in err_obj:
            try:
                remediation = RemediationInfo.model_validate(err_obj["remediation"])
            except Exception:
                pass
        raise StoaExecutionError(
            code=err_obj.get("code", "unknown_error"),
            message=err_obj.get("message", "Unknown error"),
            remediation=remediation,
            trace_id=err_obj.get("trace_id"),
            details=err_obj.get("details"),
            status=resp.status_code,
        )

    if status != "ok":
        raise StoaExecutionError(
            "protocol_error",
            f"Unexpected status in Stoa/1 response: {status!r}",
            status=resp.status_code,
        )

    # Parse optional fields
    receipt: Receipt | None = None
    if "receipt" in body:
        try:
            receipt = Receipt.model_validate(body["receipt"])
        except Exception as exc:
            logger.warning("[stoa execute] Could not parse receipt: %s", exc)

    state_delta: StateDelta | None = None
    if "state_delta" in body:
        from .types import StateDelta as SD

        try:
            state_delta = SD.model_validate(body["state_delta"])
        except Exception as exc:
            logger.warning("[stoa execute] Could not parse state_delta: %s", exc)

    cost: Cost | None = None
    if "cost" in body:
        try:
            cost = Cost.model_validate(body["cost"])
        except Exception as exc:
            logger.warning("[stoa execute] Could not parse cost: %s", exc)

    return ExecuteResult(
        output=body.get("output"),
        receipt=receipt,
        state_delta=state_delta,
        cost=cost,
        warnings=body.get("warnings", []),
        continuation=body.get("continuation"),
    )


def execute(
    endpoint: str,
    cap: str,
    input_data: dict[str, Any],
    **kwargs: Any,
) -> ExecuteResult:
    """Synchronous wrapper around :func:`execute_async`.

    All keyword arguments are forwarded to :func:`execute_async`.
    """
    return asyncio.run(execute_async(endpoint, cap, input_data, **kwargs))
