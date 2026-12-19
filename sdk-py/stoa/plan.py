"""
Plan builder — fluent API for constructing and executing multi-step Stoa plans.

Usage::

    from stoa import Plan

    result = (Plan()
        .add_step("urn:stoa:cap:hubspot.contacts.create@2.3.1", {"email": "a@b.com"})
        .add_step(
            "urn:stoa:cap:resend.email.send@1.4.0",
            input_from={"to": "$.steps[1].output.email"},
        )
        .budget(50)
        .on_failure("compensate")
        .execute(endpoint="https://tryvext.com/v1/cap", agent_jwt="..."))

Reference: STOA.md §15 (composition primitives), §9 (sagas & compensation).
"""

from __future__ import annotations

import asyncio
import logging
import uuid
from dataclasses import dataclass, field
from typing import Any

from .execute import ExecuteOptions, ExecuteResult, StoaExecutionError, execute_async
from .types import (
    Cost,
    LineageEdge,
    LineageGraph,
    LineageNode,
    OnFailurePolicy,
    PlanDeclaration,
    PlanResult,
    PlanStep,
    Receipt,
    StateDelta,
    StoaError,
    StepResult,
)

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Internal pending step dataclass
# ---------------------------------------------------------------------------


@dataclass
class _PendingStep:
    id: int
    cap: str
    input: dict[str, Any] | None = None
    input_from: dict[str, str] | None = None
    fan_out: str | None = None
    depends_on: list[int] | None = None
    max_retry: int | None = None
    require_human_confirmation: bool | None = None
    preferred_region: str | None = None


# ---------------------------------------------------------------------------
# JSONPath resolver
# ---------------------------------------------------------------------------


def _resolve_json_path(path: str, context: dict[int | str, Any]) -> Any:
    """Resolve a simple JSONPath expression against a step output context.

    Supports ``$.steps[N].output`` and ``$.steps[N].output.field.nested`` patterns.
    """
    import re

    match = re.match(r"^\$\.steps\[(\d+)\]\.output(\.(.+))?$", path)
    if match:
        step_id = int(match.group(1))
        field_path = match.group(3)
        step_out = context.get(step_id)
        if field_path is None:
            return step_out
        return _get_nested(step_out, field_path.split("."))
    # Unrecognized path: return as literal
    return path


def _get_nested(obj: Any, keys: list[str]) -> Any:
    cur = obj
    for key in keys:
        if cur is None:
            return None
        if isinstance(cur, dict):
            cur = cur.get(key)
        else:
            cur = getattr(cur, key, None)
    return cur


def _resolve_input(step: _PendingStep, outputs: dict[int | str, Any]) -> dict[str, Any]:
    base: dict[str, Any] = dict(step.input or {})
    if not step.input_from:
        return base
    for key, path in step.input_from.items():
        base[key] = _resolve_json_path(path, outputs)
    return base


# ---------------------------------------------------------------------------
# Lineage builder
# ---------------------------------------------------------------------------


def _build_lineage(step_results: list[StepResult]) -> LineageGraph:
    nodes: list[LineageNode] = []
    edges: list[LineageEdge] = []

    for step in step_results:
        if step.status != "ok" or step.state_delta is None:
            continue
        nodes.append(
            LineageNode(
                resource=step.state_delta.resource,
                produced_by=step.cap,
            )
        )

    for i in range(1, len(step_results)):
        prev = step_results[i - 1]
        curr = step_results[i]
        if (
            prev.status == "ok"
            and curr.status == "ok"
            and prev.state_delta is not None
            and curr.state_delta is not None
        ):
            edges.append(
                LineageEdge.model_validate(
                    {
                        "from": prev.state_delta.resource,
                        "to": curr.state_delta.resource,
                        "via": curr.cap,
                    }
                )
            )

    return LineageGraph(nodes=nodes, edges=edges)


# ---------------------------------------------------------------------------
# Compensation helper
# ---------------------------------------------------------------------------


def _compensate(step_results: list[StepResult]) -> None:
    """Mark completed steps as compensated (declarative — Edge handles rollback)."""
    completed = [s for s in step_results if s.status == "ok"]
    for step in reversed(completed):
        step.status = "compensated"
        logger.info(
            "[stoa plan] Compensation declared for step %s (%s). "
            "Stoa Edge will execute rollback via capability graph.",
            step.step_id,
            step.cap,
        )


# ---------------------------------------------------------------------------
# Plan class
# ---------------------------------------------------------------------------


class Plan:
    """Fluent builder for multi-step Stoa capability plans.

    Example::

        result = (Plan("my-plan")
            .add_step("urn:stoa:cap:posthog.events.query@2.0.0", {"event": "signup"})
            .fan_out("$.steps[1].output.contacts")
            .add_step("urn:stoa:cap:hubspot.contacts.create@2.3.1",
                      input_from={"email": "$.steps[1].output.email"})
            .budget(100)
            .on_failure("compensate")
            .execute(endpoint="https://tryvext.com/v1/cap", agent_jwt="..."))
    """

    def __init__(self, plan_id: str | None = None) -> None:
        self._plan_id: str = plan_id or f"plan_{uuid.uuid4().hex[:8]}"
        self._steps: list[_PendingStep] = []
        self._on_failure: OnFailurePolicy = "compensate"
        self._on_partial_success: OnFailurePolicy = "report_and_continue"
        self._budget_ceiling_cents: float | None = None
        self._max_wall_seconds: float | None = None
        self._agent_did: str | None = None
        self._pending_fan_out: str | None = None

    # ------------------------------------------------------------------
    # Builder methods
    # ------------------------------------------------------------------

    def add_step(
        self,
        cap: str,
        input: dict[str, Any] | None = None,  # noqa: A002
        *,
        input_from: dict[str, str] | None = None,
        depends_on: list[int] | None = None,
        max_retry: int | None = None,
        require_human_confirmation: bool | None = None,
        preferred_region: str | None = None,
    ) -> "Plan":
        """Add a capability step to the plan.

        Args:
            cap: Capability URN (e.g. ``urn:stoa:cap:hubspot.contacts.create@2.3.1``).
            input: Static input resolved at build time.
            input_from: JSONPath references into prior step outputs.
                Keys are input field names; values are JSONPath strings like
                ``"$.steps[1].output.email"``.
            depends_on: Step IDs this step depends on (for parallel plans).
            max_retry: Override maximum retry count for this step.
            require_human_confirmation: Require human confirmation before execution.
            preferred_region: Preferred execution region.
        """
        step_id = len(self._steps) + 1
        step = _PendingStep(
            id=step_id,
            cap=cap,
            input=input,
            input_from=input_from,
            depends_on=depends_on,
            max_retry=max_retry,
            require_human_confirmation=require_human_confirmation,
            preferred_region=preferred_region,
        )
        if self._pending_fan_out is not None:
            step.fan_out = self._pending_fan_out
            self._pending_fan_out = None
        self._steps.append(step)
        return self

    def fan_out(self, json_path: str) -> "Plan":
        """Apply a fan-out JSONPath to the **next** step added.

        The next step will iterate over items at the given path in the
        prior step's output. The Stoa Edge handles parallelism server-side.

        Args:
            json_path: JSONPath expression e.g. ``"$.steps[1].output.contacts"``.
        """
        self._pending_fan_out = json_path
        return self

    def on_failure(self, policy: OnFailurePolicy) -> "Plan":
        """Set the failure policy for the plan.

        Options: ``"compensate"``, ``"abort"``, ``"report_and_continue"``, ``"ignore"``.
        """
        self._on_failure = policy
        return self

    def on_partial_success(self, policy: OnFailurePolicy) -> "Plan":
        """Set the partial success policy."""
        self._on_partial_success = policy
        return self

    def budget(self, ceiling_cents: float) -> "Plan":
        """Set a hard budget ceiling in USD cents."""
        self._budget_ceiling_cents = ceiling_cents
        return self

    def max_wall_seconds(self, seconds: float) -> "Plan":
        """Set the maximum wall-clock time in seconds."""
        self._max_wall_seconds = seconds
        return self

    def as_agent(self, did: str) -> "Plan":
        """Set the agent DID included in the plan declaration."""
        self._agent_did = did
        return self

    # ------------------------------------------------------------------
    # Export
    # ------------------------------------------------------------------

    def to_declaration(self) -> PlanDeclaration:
        """Export the plan as a :class:`PlanDeclaration`."""
        steps: list[PlanStep] = []
        for s in self._steps:
            policy = None
            has_policy = any(
                v is not None
                for v in [s.max_retry, s.require_human_confirmation, s.preferred_region]
            )
            if has_policy:
                from .types import StepPolicy

                policy = StepPolicy(
                    max_retry=s.max_retry,
                    require_human_confirmation=s.require_human_confirmation,
                    preferred_region=s.preferred_region,
                )
            steps.append(
                PlanStep(
                    id=s.id,
                    cap=s.cap,
                    input=s.input,
                    input_from=s.input_from,
                    fan_out=s.fan_out,
                    depends_on=s.depends_on,
                    policy=policy,
                )
            )
        return PlanDeclaration(
            plan_id=self._plan_id,
            agent=self._agent_did,
            budget_ceiling_cents=self._budget_ceiling_cents,
            max_wall_seconds=self._max_wall_seconds,
            steps=steps,
            on_failure=self._on_failure,
            on_partial_success=self._on_partial_success,
        )

    # ------------------------------------------------------------------
    # Execute
    # ------------------------------------------------------------------

    async def execute_async(
        self,
        endpoint: str,
        *,
        auth_token: str | None = None,
        agent_jwt: str | None = None,
        options: ExecuteOptions | None = None,
    ) -> PlanResult:
        """Execute the plan against a Stoa runtime (async).

        Steps run sequentially in order. Fan-out and parallel execution are
        declared but parallelism is handled server-side by the Stoa Edge.

        Args:
            endpoint: The Stoa Edge endpoint URL.
            auth_token: Bearer auth token.
            agent_jwt: Agent JWT for X-Stoa-Agent-JWT header.
            options: Retry/backoff/acting-as options.

        Returns:
            :class:`PlanResult` with per-step results, receipts, and lineage.
        """
        step_results: list[StepResult] = []
        all_receipts: list[Receipt] = []
        total_cost = 0.0
        plan_status: PlanResult.model_fields["status"].annotation = "ok"  # type: ignore[assignment]
        step_outputs: dict[int | str, Any] = {}

        for step in self._steps:
            resolved_input = _resolve_input(step, step_outputs)
            try:
                result: ExecuteResult = await execute_async(
                    endpoint=endpoint,
                    cap=step.cap,
                    input_data=resolved_input,
                    auth_token=auth_token,
                    agent_jwt=agent_jwt,
                    agent_did=self._agent_did,
                    idem=f"{self._agent_did or 'agent'}:{self._plan_id}:step_{step.id}",
                    plan_id=self._plan_id,
                    step_id=step.id,
                    budget_ceiling_cents=self._budget_ceiling_cents,
                    policy={
                        k: v
                        for k, v in {
                            "max_retry": step.max_retry,
                            "require_human_confirmation": step.require_human_confirmation,
                            "preferred_region": step.preferred_region,
                        }.items()
                        if v is not None
                    }
                    or None,
                    options=options,
                )

                step_outputs[step.id] = result.output

                sr = StepResult(
                    step_id=step.id,
                    cap=step.cap,
                    status="ok",
                    output=result.output,
                    receipt=result.receipt,
                    state_delta=result.state_delta,
                    cost=result.cost,
                )
                step_results.append(sr)

                if result.receipt:
                    all_receipts.append(result.receipt)
                if result.cost:
                    total_cost += result.cost.actual_cents

            except StoaExecutionError as exc:
                err = StoaError(
                    code=exc.code,
                    message=str(exc),
                    remediation=exc.remediation,
                    trace_id=exc.trace_id,
                    details=exc.details,
                )
                sr = StepResult(
                    step_id=step.id,
                    cap=step.cap,
                    status="error",
                    error=err,
                )
                step_results.append(sr)

                if self._on_failure == "abort":
                    plan_status = "failed"
                    break
                elif self._on_failure == "compensate":
                    _compensate(step_results)
                    plan_status = "compensated"
                    break
                elif self._on_failure == "report_and_continue":
                    plan_status = "partial"
                # "ignore" continues

        lineage = _build_lineage(step_results)

        return PlanResult(
            plan_id=self._plan_id,
            status=plan_status,  # type: ignore[arg-type]
            steps=step_results,
            receipts=all_receipts,
            total_cost_cents=total_cost,
            lineage=lineage,
        )

    def execute(
        self,
        endpoint: str,
        *,
        auth_token: str | None = None,
        agent_jwt: str | None = None,
        options: ExecuteOptions | None = None,
    ) -> PlanResult:
        """Synchronous wrapper around :meth:`execute_async`.

        All keyword arguments are forwarded.
        """
        return asyncio.run(
            self.execute_async(
                endpoint,
                auth_token=auth_token,
                agent_jwt=agent_jwt,
                options=options,
            )
        )
