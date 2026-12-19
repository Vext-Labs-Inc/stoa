"""
Stoa CLI — ``stoa verify | pull | search | execute | sandbox``

Same commands as sdk-ts CLI. Entry point is ``stoa.cli:main``.

Usage::

    $ stoa verify receipts.jsonl --root foundation_root_2026-05-13.sig
    $ stoa pull https://caps.stoa.foundation/2026-05-10/full.tar.zst
    $ stoa search "schedule a demo with someone"
    $ stoa execute plan.yaml
    $ stoa sandbox plan.yaml --snapshot snapshots/2026-05-10.json
"""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

import click


# ---------------------------------------------------------------------------
# Main group
# ---------------------------------------------------------------------------


@click.group()
@click.version_option(package_name="stoa", prog_name="stoa")
def main() -> None:
    """Stoa SDK CLI — open substrate for agent-readable SaaS."""


# ---------------------------------------------------------------------------
# stoa verify
# ---------------------------------------------------------------------------


@main.command("verify")
@click.argument("receipts_file", type=click.Path(exists=True, dir_okay=False))
@click.option(
    "--root",
    "root_file",
    type=click.Path(exists=True, dir_okay=False),
    default=None,
    help="Path to a foundation root .sig file for Merkle verification.",
)
@click.option(
    "--jwks-url",
    default=None,
    help="JWKS endpoint URL for signature verification.",
)
@click.option(
    "--skip-sig",
    is_flag=True,
    default=False,
    help="Skip JWS signature checks (useful offline).",
)
@click.option(
    "--skip-merkle",
    is_flag=True,
    default=False,
    help="Skip Merkle proof checks.",
)
@click.option("--verbose", "-v", is_flag=True, default=False, help="Verbose output.")
@click.option(
    "--format",
    "output_format",
    type=click.Choice(["text", "json"]),
    default="text",
    show_default=True,
)
def cmd_verify(
    receipts_file: str,
    root_file: str | None,
    jwks_url: str | None,
    skip_sig: bool,
    skip_merkle: bool,
    verbose: bool,
    output_format: str,
) -> None:
    """Verify JSONL receipts against a foundation root.

    RECEIPTS_FILE: Path to a JSONL file, one receipt per line.
    """
    import asyncio

    from .verify import (
        FoundationRoot,
        parse_foundation_root,
        parse_receipts_jsonl,
        verify,
    )

    with open(receipts_file, encoding="utf-8") as fh:
        receipts = parse_receipts_jsonl(fh.read())

    if not receipts:
        click.echo("No receipts found.", err=True)
        sys.exit(1)

    foundation_root: FoundationRoot | None = None
    if root_file:
        with open(root_file, "rb") as fh:
            foundation_root = parse_foundation_root(fh.read())

    result = asyncio.run(
        verify(
            receipts,
            foundation_root,
            jwks_url=jwks_url,
            skip_signature_verification=skip_sig,
            skip_merkle_verification=skip_merkle,
            verbose=verbose,
        )
    )

    if output_format == "json":
        click.echo(json.dumps(result.model_dump(), indent=2))
    else:
        click.echo(f"Verified {result.valid} of {result.valid + result.invalid} receipt(s).")
        if result.invalid > 0:
            click.echo(f"  {result.invalid} invalid:")
            for detail in result.details:
                if not detail.valid:
                    click.echo(
                        f"    [#{detail.index}] {detail.receipt.cap} — {detail.reason or 'unknown'}"
                    )
        if verbose:
            for detail in result.details:
                status = "OK" if detail.valid else "FAIL"
                msg = f"  [{status}] #{detail.index} {detail.receipt.cap}"
                if detail.reason:
                    msg += f" — {detail.reason}"
                click.echo(msg)

    sys.exit(0 if result.invalid == 0 else 1)


# ---------------------------------------------------------------------------
# stoa pull
# ---------------------------------------------------------------------------


@main.command("pull")
@click.argument("url_or_path")
@click.option(
    "--out",
    "output_dir",
    default=".",
    show_default=True,
    help="Directory to write the downloaded bundle.",
)
@click.option("--list", "list_caps", is_flag=True, default=False, help="List capabilities after pull.")
def cmd_pull(url_or_path: str, output_dir: str, list_caps: bool) -> None:
    """Download (or load) a Stoa capability bundle.

    URL_OR_PATH: Remote URL or local path to a .tar.zst bundle.
    """
    from .offline import load_bundle

    click.echo(f"Loading bundle from {url_or_path} ...")
    bundle = load_bundle(url_or_path)
    click.echo(
        f"Bundle loaded: {len(bundle.list())} capabilities "
        f"(date: {bundle.manifest.date}, registry: {bundle.manifest.registry})"
    )

    if list_caps:
        for urn in sorted(bundle.list()):
            entry = bundle.get(urn)
            summary = (entry.summary or "") if entry else ""
            click.echo(f"  {urn}")
            if summary:
                click.echo(f"      {summary}")


# ---------------------------------------------------------------------------
# stoa search
# ---------------------------------------------------------------------------


@main.command("search")
@click.argument("query")
@click.option(
    "--bundle",
    "bundle_path",
    required=True,
    help="Path or URL to a .tar.zst capability bundle.",
)
@click.option("--top", "top_k", default=10, show_default=True, help="Number of results.")
@click.option("--min-score", default=0.0, show_default=True, help="Minimum score (0-1).")
@click.option(
    "--format",
    "output_format",
    type=click.Choice(["text", "json"]),
    default="text",
    show_default=True,
)
def cmd_search(
    query: str,
    bundle_path: str,
    top_k: int,
    min_score: float,
    output_format: str,
) -> None:
    """Search a capability bundle for matching capabilities.

    QUERY: Natural language query (e.g. "schedule a demo with someone").
    """
    from .offline import load_bundle

    bundle = load_bundle(bundle_path)
    results = bundle.search(query, top_k=top_k, min_score=min_score)

    if output_format == "json":
        click.echo(
            json.dumps(
                [
                    {
                        "urn": r["urn"],
                        "score": r["score"],
                        "summary": r["entry"].summary,
                    }
                    for r in results
                ],
                indent=2,
            )
        )
    else:
        if not results:
            click.echo("No capabilities matched that query.")
            return
        click.echo(f"Top {len(results)} result(s) for {query!r}:\n")
        for i, r in enumerate(results, start=1):
            entry = r["entry"]
            click.echo(f"  {i}. {r['urn']} (score={r['score']:.3f})")
            if entry.summary:
                click.echo(f"     {entry.summary}")


# ---------------------------------------------------------------------------
# stoa execute
# ---------------------------------------------------------------------------


@main.command("execute")
@click.argument("plan_file", type=click.Path(exists=True, dir_okay=False))
@click.option("--endpoint", required=True, help="Stoa Edge endpoint URL.")
@click.option("--token", default=None, help="Bearer auth token.")
@click.option("--agent-jwt", default=None, help="Agent JWT.")
@click.option(
    "--format",
    "output_format",
    type=click.Choice(["text", "json"]),
    default="text",
    show_default=True,
)
def cmd_execute(
    plan_file: str,
    endpoint: str,
    token: str | None,
    agent_jwt: str | None,
    output_format: str,
) -> None:
    """Execute a plan from a YAML or JSON file.

    PLAN_FILE: Path to a plan declaration file (.yaml or .json).
    """
    import asyncio

    from .plan import Plan
    from .types import PlanDeclaration

    path = Path(plan_file)
    if path.suffix in (".yaml", ".yml"):
        try:
            import yaml

            with open(path, encoding="utf-8") as fh:
                raw = yaml.safe_load(fh)
        except ImportError:
            click.echo("PyYAML not installed. Run: pip install pyyaml", err=True)
            sys.exit(1)
    else:
        with open(path, encoding="utf-8") as fh:
            raw = json.load(fh)

    declaration = PlanDeclaration.model_validate(raw)

    # Reconstruct the Plan from the declaration
    plan = Plan(declaration.plan_id)
    if declaration.budget_ceiling_cents is not None:
        plan.budget(declaration.budget_ceiling_cents)
    if declaration.max_wall_seconds is not None:
        plan.max_wall_seconds(declaration.max_wall_seconds)
    plan.on_failure(declaration.on_failure)
    plan.on_partial_success(declaration.on_partial_success)
    if declaration.agent:
        plan.as_agent(declaration.agent)

    for step in declaration.steps:
        plan.add_step(
            step.cap,
            step.input,
            input_from=step.input_from,
            depends_on=[int(d) for d in (step.depends_on or [])],
            max_retry=step.policy.max_retry if step.policy else None,
            require_human_confirmation=step.policy.require_human_confirmation
            if step.policy
            else None,
            preferred_region=step.policy.preferred_region if step.policy else None,
        )

    result = asyncio.run(
        plan.execute_async(endpoint, auth_token=token, agent_jwt=agent_jwt)
    )

    if output_format == "json":
        click.echo(json.dumps(result.model_dump(), indent=2))
    else:
        click.echo(f"Plan {result.plan_id}: {result.status.upper()}")
        click.echo(f"  Steps: {len(result.steps)}")
        click.echo(f"  Total cost: {result.total_cost_cents:.2f} cents")
        click.echo(f"  Receipts: {len(result.receipts)}")
        for step in result.steps:
            icon = "+" if step.status == "ok" else "x"
            click.echo(f"  [{icon}] step {step.step_id}: {step.cap} — {step.status}")
            if step.error:
                click.echo(f"       error: {step.error.code}: {step.error.message}")

    sys.exit(0 if result.status in ("ok", "partial") else 1)


# ---------------------------------------------------------------------------
# stoa sandbox
# ---------------------------------------------------------------------------


@main.command("sandbox")
@click.argument("plan_file", type=click.Path(exists=True, dir_okay=False))
@click.option(
    "--snapshot",
    "snapshot_file",
    required=True,
    type=click.Path(exists=True, dir_okay=False),
    help="Path to a JSON snapshot file (urn → mock response mapping).",
)
@click.option(
    "--date",
    "snapshot_date",
    default="unknown",
    show_default=True,
    help="Snapshot date string (e.g. 2026-05-10).",
)
@click.option(
    "--format",
    "output_format",
    type=click.Choice(["text", "json"]),
    default="text",
    show_default=True,
)
def cmd_sandbox(
    plan_file: str,
    snapshot_file: str,
    snapshot_date: str,
    output_format: str,
) -> None:
    """Execute a plan against recorded vendor snapshots (no real side effects).

    PLAN_FILE: Path to a plan declaration file (.yaml or .json).
    """
    import asyncio

    from .plan import Plan
    from .sandbox import Sandbox
    from .types import PlanDeclaration

    path = Path(plan_file)
    if path.suffix in (".yaml", ".yml"):
        try:
            import yaml

            with open(path, encoding="utf-8") as fh:
                raw = yaml.safe_load(fh)
        except ImportError:
            click.echo("PyYAML not installed. Run: pip install pyyaml", err=True)
            sys.exit(1)
    else:
        with open(path, encoding="utf-8") as fh:
            raw = json.load(fh)

    declaration = PlanDeclaration.model_validate(raw)

    with open(snapshot_file, encoding="utf-8") as fh:
        vendor: dict[str, Any] = json.load(fh)

    # Reconstruct the Plan
    plan = Plan(declaration.plan_id)
    plan.on_failure(declaration.on_failure)
    for step in declaration.steps:
        plan.add_step(step.cap, step.input, input_from=step.input_from)

    result = asyncio.run(Sandbox.run(plan, snapshot_date, vendor))

    if output_format == "json":
        click.echo(json.dumps(result.plan_result.model_dump(), indent=2))
    else:
        click.echo(f"Sandbox result — Plan {result.plan_result.plan_id}: {result.plan_result.status.upper()}")
        click.echo(f"  Calls intercepted: {len(result.call_log)}")
        for entry in result.call_log:
            click.echo(f"  -> {entry['cap']}")
        for step in result.plan_result.steps:
            icon = "+" if step.status == "ok" else "x"
            click.echo(f"  [{icon}] step {step.step_id}: {step.cap} — {step.status}")
