"""
stoa — Python SDK for the Stoa open agent-readable SaaS substrate.

Stoa is the open standard, runtime, and federated registry that lets any agent
call any SaaS as a typed, signed, idempotent, cost-governed, audit-trailed
capability instead of clicking through a UI.

Spec: https://github.com/stoa-spec/stoa-spec
Runtime: https://github.com/Vext-Labs-Inc/stoa-edge
License: Apache-2.0

Quickstart::

    from stoa import Plan, verify

    result = (Plan()
        .add_step("urn:stoa:cap:hubspot.contacts.create@2.3.1", {"email": "a@b.com"})
        .add_step(
            "urn:stoa:cap:resend.email.send@1.4.0",
            input_from={"to": "$.steps[1].output.email"},
        )
        .budget(50)
        .on_failure("compensate")
        .execute(endpoint="https://tryvext.com/v1/cap", agent_jwt="..."))

    verified = verify(result.receipts,
                      jwks_url="https://tryvext.com/.well-known/stoa-edge/keys.json")
"""

from __future__ import annotations

# ---------------------------------------------------------------------------
# Version
# ---------------------------------------------------------------------------

SDK_VERSION = "0.2.0a0"
STOA_SPEC_VERSION = "stoa-0.1"

# ---------------------------------------------------------------------------
# Types
# ---------------------------------------------------------------------------

from .types import (
    BundleCapabilityEntry,
    BundleManifest,
    Capability,
    CapabilityError,
    CapabilityManifest,
    Cost,
    CostBreakdownItem,
    IdempotencyKind,
    LineageEdge,
    LineageGraph,
    LineageNode,
    OnFailurePolicy,
    PlanDeclaration,
    PlanResult,
    PlanStep,
    Receipt,
    RemediationHint,
    RemediationInfo,
    ResourceURN,
    RollbackKind,
    SideEffectKind,
    SideEffects,
    StateChangeOp,
    StateDelta,
    StepResult,
    StoaError,
    StoaRuntime,
    VerifyDetail,
    VerifyResult,
)

# ---------------------------------------------------------------------------
# Plan builder
# ---------------------------------------------------------------------------

from .plan import Plan

# ---------------------------------------------------------------------------
# Execution engine
# ---------------------------------------------------------------------------

from .execute import ExecuteOptions, ExecuteResult, StoaExecutionError, execute, execute_async

# ---------------------------------------------------------------------------
# Verification
# ---------------------------------------------------------------------------

from .verify import (
    FoundationRoot,
    parse_foundation_root,
    parse_receipts_jsonl,
    verify,
    verify_sync,
)

# ---------------------------------------------------------------------------
# Offline bundles
# ---------------------------------------------------------------------------

from .offline import Bundle, load_bundle, load_bundle_async

# ---------------------------------------------------------------------------
# Sandbox
# ---------------------------------------------------------------------------

from .sandbox import MockVendor, Sandbox, SandboxResult

# ---------------------------------------------------------------------------
# Lineage
# ---------------------------------------------------------------------------

from .lineage import (
    ReceiptWithLineage,
    find_ancestors,
    find_descendants,
    lineage_graph,
    to_dot,
)

# ---------------------------------------------------------------------------
# JWKS
# ---------------------------------------------------------------------------

from .jwks import clear_cache, fetch_jwks, fetch_jwks_sync, resolve_did_web

# ---------------------------------------------------------------------------
# Public API surface
# ---------------------------------------------------------------------------

__all__ = [
    # Version
    "SDK_VERSION",
    "STOA_SPEC_VERSION",
    # Types
    "BundleCapabilityEntry",
    "BundleManifest",
    "Capability",
    "CapabilityError",
    "CapabilityManifest",
    "Cost",
    "CostBreakdownItem",
    "IdempotencyKind",
    "LineageEdge",
    "LineageGraph",
    "LineageNode",
    "OnFailurePolicy",
    "PlanDeclaration",
    "PlanResult",
    "PlanStep",
    "Receipt",
    "RemediationHint",
    "RemediationInfo",
    "ResourceURN",
    "RollbackKind",
    "SideEffectKind",
    "SideEffects",
    "StateChangeOp",
    "StateDelta",
    "StepResult",
    "StoaError",
    "StoaRuntime",
    "VerifyDetail",
    "VerifyResult",
    # Plan builder
    "Plan",
    # Execution engine
    "ExecuteOptions",
    "ExecuteResult",
    "StoaExecutionError",
    "execute",
    "execute_async",
    # Verification
    "FoundationRoot",
    "parse_foundation_root",
    "parse_receipts_jsonl",
    "verify",
    "verify_sync",
    # Offline bundles
    "Bundle",
    "load_bundle",
    "load_bundle_async",
    # Sandbox
    "MockVendor",
    "Sandbox",
    "SandboxResult",
    # Lineage
    "ReceiptWithLineage",
    "find_ancestors",
    "find_descendants",
    "lineage_graph",
    "to_dot",
    # JWKS
    "clear_cache",
    "fetch_jwks",
    "fetch_jwks_sync",
    "resolve_did_web",
]
