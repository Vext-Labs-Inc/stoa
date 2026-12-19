"""
Tests for stoa.plan — fluent Plan builder.

8+ test cases covering:
- Basic add_step construction
- fan_out attachment
- input_from JSON-Path parsing
- budget and on_failure flags
- to_declaration() shape
- Multiple steps and dependency tracking
- on_partial_success
- as_agent
"""

from __future__ import annotations

import pytest

from stoa.plan import Plan, _resolve_json_path
from stoa.types import OnFailurePolicy, PlanDeclaration


# ---------------------------------------------------------------------------
# Basic construction
# ---------------------------------------------------------------------------


def test_plan_default_id_generated() -> None:
    plan = Plan()
    decl = plan.to_declaration()
    assert decl.plan_id.startswith("plan_")
    assert len(decl.plan_id) > 5


def test_plan_custom_id() -> None:
    plan = Plan("my-plan-42")
    assert plan.to_declaration().plan_id == "my-plan-42"


def test_add_single_step() -> None:
    plan = Plan("p1").add_step(
        "urn:stoa:cap:hubspot.contacts.create@2.3.1",
        {"email": "a@b.com"},
    )
    decl = plan.to_declaration()
    assert len(decl.steps) == 1
    step = decl.steps[0]
    assert step.id == 1
    assert step.cap == "urn:stoa:cap:hubspot.contacts.create@2.3.1"
    assert step.input == {"email": "a@b.com"}
    assert step.input_from is None
    assert step.fan_out is None


def test_add_multiple_steps_sequential_ids() -> None:
    plan = (
        Plan("p2")
        .add_step("urn:stoa:cap:posthog.events.query@2.0.0", {"event": "signup"})
        .add_step("urn:stoa:cap:hubspot.contacts.create@2.3.1", {"name": "test"})
        .add_step("urn:stoa:cap:resend.email.send@1.4.0", {"subject": "hi"})
    )
    decl = plan.to_declaration()
    assert len(decl.steps) == 3
    ids = [s.id for s in decl.steps]
    assert ids == [1, 2, 3]


# ---------------------------------------------------------------------------
# fan_out
# ---------------------------------------------------------------------------


def test_fan_out_attached_to_next_step() -> None:
    plan = (
        Plan("p3")
        .add_step("urn:stoa:cap:posthog.events.query@2.0.0", {"event": "click"})
        .fan_out("$.steps[1].output.contacts")
        .add_step("urn:stoa:cap:hubspot.contacts.create@2.3.1", {})
    )
    decl = plan.to_declaration()
    assert decl.steps[0].fan_out is None
    assert decl.steps[1].fan_out == "$.steps[1].output.contacts"


def test_fan_out_pending_clears_after_attach() -> None:
    plan = (
        Plan("p4")
        .fan_out("$.steps[0].output.items")
        .add_step("urn:stoa:cap:resend.email.send@1.4.0", {})
        .add_step("urn:stoa:cap:hubspot.contacts.create@2.3.1", {})
    )
    decl = plan.to_declaration()
    # fan_out attached to step 1
    assert decl.steps[0].fan_out == "$.steps[0].output.items"
    # step 2 has no fan_out
    assert decl.steps[1].fan_out is None


# ---------------------------------------------------------------------------
# input_from JSON-Path
# ---------------------------------------------------------------------------


def test_input_from_stored_on_step() -> None:
    plan = Plan("p5").add_step(
        "urn:stoa:cap:resend.email.send@1.4.0",
        input_from={"to": "$.steps[1].output.email"},
    )
    decl = plan.to_declaration()
    assert decl.steps[0].input_from == {"to": "$.steps[1].output.email"}


def test_resolve_json_path_simple() -> None:
    context = {1: {"email": "a@b.com"}}
    val = _resolve_json_path("$.steps[1].output.email", context)
    assert val == "a@b.com"


def test_resolve_json_path_nested() -> None:
    context = {2: {"contact": {"id": "ct_99"}}}
    val = _resolve_json_path("$.steps[2].output.contact.id", context)
    assert val == "ct_99"


def test_resolve_json_path_missing_step_returns_none() -> None:
    val = _resolve_json_path("$.steps[99].output.email", {})
    assert val is None


def test_resolve_json_path_unrecognised_returns_literal() -> None:
    val = _resolve_json_path("$.something.else", {})
    assert val == "$.something.else"


# ---------------------------------------------------------------------------
# Budget and on_failure
# ---------------------------------------------------------------------------


def test_budget_sets_ceiling() -> None:
    plan = Plan("p6").add_step("urn:stoa:cap:stripe.charge.create@3.0.0").budget(150)
    decl = plan.to_declaration()
    assert decl.budget_ceiling_cents == 150.0


def test_on_failure_abort() -> None:
    plan = Plan("p7").add_step("urn:stoa:cap:resend.email.send@1.4.0").on_failure("abort")
    decl = plan.to_declaration()
    assert decl.on_failure == "abort"


def test_on_failure_default_is_compensate() -> None:
    plan = Plan("p8").add_step("urn:stoa:cap:resend.email.send@1.4.0")
    decl = plan.to_declaration()
    assert decl.on_failure == "compensate"


def test_on_partial_success() -> None:
    plan = (
        Plan("p9")
        .add_step("urn:stoa:cap:resend.email.send@1.4.0")
        .on_partial_success("ignore")
    )
    decl = plan.to_declaration()
    assert decl.on_partial_success == "ignore"


def test_max_wall_seconds() -> None:
    plan = Plan("p10").add_step("urn:stoa:cap:resend.email.send@1.4.0").max_wall_seconds(30)
    decl = plan.to_declaration()
    assert decl.max_wall_seconds == 30.0


def test_as_agent_sets_agent_field() -> None:
    plan = (
        Plan("p11")
        .add_step("urn:stoa:cap:resend.email.send@1.4.0")
        .as_agent("did:web:agent.example.com")
    )
    decl = plan.to_declaration()
    assert decl.agent == "did:web:agent.example.com"


# ---------------------------------------------------------------------------
# Step policy
# ---------------------------------------------------------------------------


def test_step_policy_max_retry() -> None:
    plan = Plan("p12").add_step(
        "urn:stoa:cap:resend.email.send@1.4.0",
        max_retry=5,
        preferred_region="eu-west-1",
    )
    decl = plan.to_declaration()
    step = decl.steps[0]
    assert step.policy is not None
    assert step.policy.max_retry == 5
    assert step.policy.preferred_region == "eu-west-1"


def test_step_without_policy_has_none_policy() -> None:
    plan = Plan("p13").add_step("urn:stoa:cap:resend.email.send@1.4.0")
    decl = plan.to_declaration()
    assert decl.steps[0].policy is None


# ---------------------------------------------------------------------------
# to_declaration() round-trip
# ---------------------------------------------------------------------------


def test_to_declaration_roundtrip_via_pydantic() -> None:
    plan = (
        Plan("rt-plan")
        .add_step(
            "urn:stoa:cap:hubspot.contacts.create@2.3.1",
            {"email": "x@y.com"},
        )
        .add_step(
            "urn:stoa:cap:resend.email.send@1.4.0",
            input_from={"to": "$.steps[1].output.email"},
        )
        .budget(200)
        .on_failure("report_and_continue")
        .as_agent("did:web:my-agent.example.com")
    )
    decl = plan.to_declaration()
    # Re-validate through Pydantic
    reloaded = PlanDeclaration.model_validate(decl.model_dump())
    assert reloaded.plan_id == "rt-plan"
    assert len(reloaded.steps) == 2
    assert reloaded.budget_ceiling_cents == 200.0
    assert reloaded.on_failure == "report_and_continue"
    assert reloaded.agent == "did:web:my-agent.example.com"
