"""
Core Pydantic v2 models for Stoa v0.1.

Shapes align with STOA.md §5 (wire), §11 (receipts), §14 (offline bundles),
§15 (composition primitives), §16 (sandbox/replay/lineage).

Mirrors sdk/src/types.ts 1:1.
"""

from __future__ import annotations

from typing import Annotated, Any, Literal

from pydantic import BaseModel, Field, field_validator

# ---------------------------------------------------------------------------
# Capability URN type alias
# ---------------------------------------------------------------------------

CapabilityURN = Annotated[str, Field(pattern=r"^urn:stoa:cap:.+")]
ResourceURN = Annotated[str, Field(pattern=r"^urn:stoa:.+")]

# ---------------------------------------------------------------------------
# Side effects
# ---------------------------------------------------------------------------

SideEffectKind = Literal["read", "create", "update", "delete", "action", "query"]
IdempotencyKind = Literal["none", "client-key", "natural-key", "server-dedupe"]
# RollbackKind is open-ended to allow compensating-action:<urn> patterns
RollbackKind = str  # "none" | "delete-by-id" | "update-with-prior-state" | "compensating-action:<urn>"

# ---------------------------------------------------------------------------
# Remediation hints
# ---------------------------------------------------------------------------

RemediationHint = Literal[
    "fix-input-and-retry",
    "backoff",
    "auth-refresh",
    "escalate-to-user",
    "permanent-failure",
    "search-then-update",
    "search-then-merge",
    "wait-and-poll",
    "compose-different-capabilities",
    "request-budget-increase",
    "route-to-compliant-vendor",
]

# ---------------------------------------------------------------------------
# Receipt
# ---------------------------------------------------------------------------


class Receipt(BaseModel):
    """Signed execution receipt emitted by a Stoa-conformant vendor."""

    alg: str
    sig: str
    vendor_did: str
    agent_co_sig: str | None = None
    ts: int
    cap: str  # CapabilityURN — plain str to avoid annotation-in-model issues
    input_hash: str
    output_hash: str
    state_delta_hash: str | None = None
    cost_actual_cents: float | None = None
    settlement_ref: str | None = None
    trace_id: str | None = None
    merkle_root: str
    merkle_proof: list[str]

    @field_validator("cap")
    @classmethod
    def cap_must_be_stoa_urn(cls, v: str) -> str:
        if not v.startswith("urn:stoa:cap:"):
            raise ValueError(f"cap must start with 'urn:stoa:cap:'; got {v!r}")
        return v

    @field_validator("vendor_did")
    @classmethod
    def vendor_did_must_be_did(cls, v: str) -> str:
        if not v.startswith("did:"):
            raise ValueError(f"vendor_did must start with 'did:'; got {v!r}")
        return v


# ---------------------------------------------------------------------------
# State delta
# ---------------------------------------------------------------------------


class StateChangeOp(BaseModel):
    op: Literal["create", "replace", "remove", "add"]
    path: str
    value_hash: str | None = None
    old_hash: str | None = None
    new_hash: str | None = None


class StateDelta(BaseModel):
    resource: str  # ResourceURN
    version: int
    etag: str | None = None
    changeset: list[StateChangeOp]


# ---------------------------------------------------------------------------
# Cost
# ---------------------------------------------------------------------------


class CostBreakdownItem(BaseModel):
    kind: str
    amount_cents: float


class Cost(BaseModel):
    actual_cents: float
    breakdown: list[CostBreakdownItem]
    settlement_ref: str | None = None


# ---------------------------------------------------------------------------
# Capability manifest types
# ---------------------------------------------------------------------------


class CapabilityError(BaseModel):
    code: str
    remediation: RemediationHint


class SideEffects(BaseModel):
    kind: SideEffectKind
    idempotency: IdempotencyKind
    rollback: str | None = None
    destructive: bool | None = None
    requires_confirmation: bool | None = None
    rate_class: str | None = None


class CompensationRef(BaseModel):
    cap: str
    key_path: str
    constraints: list[dict[str, Any]] | None = None


class Capability(BaseModel):
    id: str
    summary: str
    inputs: dict[str, Any] | None = None
    outputs: dict[str, Any] | None = None
    side_effects: SideEffects | None = None
    scopes: list[str] | None = None
    errors: list[CapabilityError] | None = None
    openapi_path: str | None = None
    openapi_method: str | None = None
    compensation: CompensationRef | None = None


class CapabilityManifest(BaseModel):
    spec_version: str
    manifest_id: str | None = None
    manifest_version: str | None = None
    vendor: str
    capabilities: list[Capability]
    components: dict[str, Any] | None = None


# ---------------------------------------------------------------------------
# Plan types
# ---------------------------------------------------------------------------

OnFailurePolicy = Literal["compensate", "abort", "report_and_continue", "ignore"]


class StepPolicy(BaseModel):
    max_retry: int | None = None
    require_human_confirmation: bool | None = None
    preferred_region: str | None = None


class PlanStep(BaseModel):
    id: int | str
    cap: str  # CapabilityURN
    input: dict[str, Any] | None = None
    input_from: dict[str, str] | None = None
    fan_out: str | None = None
    depends_on: list[int | str] | None = None
    idem: str | None = None
    policy: StepPolicy | None = None


class PlanDeclaration(BaseModel):
    plan_id: str
    agent: str | None = None
    budget_ceiling_cents: float | None = None
    max_wall_seconds: float | None = None
    steps: list[PlanStep]
    on_failure: OnFailurePolicy = "compensate"
    on_partial_success: OnFailurePolicy = "report_and_continue"


# ---------------------------------------------------------------------------
# Error type
# ---------------------------------------------------------------------------


class RemediationInfo(BaseModel):
    hint: RemediationHint
    next_capability: str | None = None  # CapabilityURN
    retry_after_ms: int | None = None
    compose_hint: str | None = None


class StoaError(BaseModel):
    code: str
    message: str
    remediation: RemediationInfo | None = None
    trace_id: str | None = None
    details: dict[str, Any] | None = None


# ---------------------------------------------------------------------------
# Step + Plan results
# ---------------------------------------------------------------------------


class StepResult(BaseModel):
    step_id: int | str
    cap: str
    status: Literal["ok", "error", "skipped", "compensated"]
    output: Any | None = None
    receipt: Receipt | None = None
    state_delta: StateDelta | None = None
    cost: Cost | None = None
    error: StoaError | None = None


class LineageNode(BaseModel):
    resource: str
    produced_by: str | None = None  # CapabilityURN
    consumed_by: list[str] | None = None  # list[CapabilityURN]
    ts: int | None = None


class LineageEdge(BaseModel):
    from_: str = Field(alias="from")
    to: str
    via: str  # CapabilityURN

    model_config = {"populate_by_name": True}


class LineageGraph(BaseModel):
    nodes: list[LineageNode]
    edges: list[LineageEdge]


class PlanResult(BaseModel):
    plan_id: str
    status: Literal["ok", "partial", "failed", "compensated"]
    steps: list[StepResult]
    receipts: list[Receipt]
    total_cost_cents: float
    lineage: LineageGraph


# ---------------------------------------------------------------------------
# Offline bundle
# ---------------------------------------------------------------------------


class BundleManifestEntry(BaseModel):
    urn: str
    file: str
    content_hash: str
    embedding_offset: int | None = None
    embedding_dim: int | None = None


class BundleManifestRoot(BaseModel):
    issuer: str
    sig: str
    algorithm: str


class BundleManifest(BaseModel):
    date: str
    registry: str
    capabilities: list[BundleManifestEntry]
    roots: list[BundleManifestRoot] = Field(default_factory=list)


class BundleCapabilitySchema(BaseModel):
    input_ref: str | None = None
    output_ref: str | None = None
    schema_hash: str | None = None


class BundleCapabilityPrice(BaseModel):
    current_cents: float | None = None
    stale_after: int | None = None


class BundleCapabilityReliability(BaseModel):
    window_24h: float | None = None
    p50_latency_ms: float | None = None
    p99_latency_ms: float | None = None
    samples: int | None = None


class BundleCapabilityEntry(BaseModel):
    urn: str
    vendor_did: str
    summary: str | None = None
    schema: BundleCapabilitySchema | None = None
    embedding: list[float] | None = None
    price: BundleCapabilityPrice | None = None
    reliability: BundleCapabilityReliability | None = None
    privacy_zones: list[str] | None = None
    compensation: str | None = None
    side_effect_class: str | None = None
    scopes_required: list[str] | None = None


# ---------------------------------------------------------------------------
# Verify result
# ---------------------------------------------------------------------------


class VerifyDetail(BaseModel):
    index: int
    receipt: Receipt
    valid: bool
    reason: str | None = None


class VerifyResult(BaseModel):
    valid: int
    invalid: int
    details: list[VerifyDetail]


# ---------------------------------------------------------------------------
# Runtime
# ---------------------------------------------------------------------------


class StoaRuntime(BaseModel):
    endpoint: str
    auth_token: str | None = None
    agent_jwt: str | None = None
    agent_did: str | None = None
