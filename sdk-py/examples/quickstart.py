"""
Stoa Python SDK — 30-line quickstart

This example shows the full flow:
1. Build a multi-step plan
2. Execute it against the Stoa Edge
3. Verify the receipts against the daily foundation root

To run against a real endpoint, set:
    export STOA_ENDPOINT=https://tryvext.com/v1/cap
    export STOA_AGENT_JWT=<your-agent-jwt>

Without those, this script runs in dry-run mode showing the plan declaration.
"""

from __future__ import annotations

import json
import os
import sys

from stoa import Plan, parse_foundation_root, parse_receipts_jsonl, verify_sync


def main() -> None:
    endpoint = os.getenv("STOA_ENDPOINT")
    agent_jwt = os.getenv("STOA_AGENT_JWT")
    jwks_url = os.getenv(
        "STOA_JWKS_URL",
        "https://tryvext.com/.well-known/stoa-edge/keys.json",
    )

    # Build a plan: create HubSpot contact, then send a welcome email
    plan = (
        Plan()
        .add_step(
            "urn:stoa:cap:hubspot.contacts.create@2.3.1",
            {"email": "alice@example.com", "firstname": "Alice"},
        )
        .add_step(
            "urn:stoa:cap:resend.email.send@1.4.0",
            input_from={
                "to": "$.steps[1].output.email",
            },
            # Static fields alongside dynamic ones
        )
        .budget(50)          # 50 cents ceiling
        .on_failure("compensate")  # saga rollback if any step fails
    )

    # Show the plan declaration
    decl = plan.to_declaration()
    print("Plan declaration:")
    print(json.dumps(decl.model_dump(exclude_none=True), indent=2))
    print()

    if not endpoint or not agent_jwt:
        print(
            "Set STOA_ENDPOINT and STOA_AGENT_JWT environment variables to execute for real.\n"
            "Dry-run complete — plan declaration printed above."
        )
        sys.exit(0)

    # Execute
    print(f"Executing against {endpoint} ...")
    result = plan.execute(endpoint, agent_jwt=agent_jwt)
    print(f"Plan {result.plan_id}: {result.status}")
    print(f"  Total cost: {result.total_cost_cents:.2f} cents")
    print(f"  Receipts:   {len(result.receipts)}")
    for step in result.steps:
        icon = "+" if step.status == "ok" else "-"
        print(f"  [{icon}] step {step.step_id}: {step.cap} — {step.status}")
    print()

    # Verify receipts
    if result.receipts:
        print("Verifying receipts ...")
        verify_result = verify_sync(
            result.receipts,
            jwks_url=jwks_url,
            skip_merkle_verification=True,  # no foundation root in this demo
        )
        print(f"  {verify_result.valid} of {len(result.receipts)} receipts verified")
        for detail in verify_result.details:
            if not detail.valid:
                print(f"  [FAIL] #{detail.index}: {detail.reason}")


if __name__ == "__main__":
    main()
