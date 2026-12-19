"""Command-line entry point for ``stoa-verify``.

Examples
--------
::

    $ stoa-verify https://theron.tryvext.com/api/stoa/receipt/abc123
    [OK] Verified receipt abc123... signed by did:web:stoa.tryvext.com
      host:    https://theron.tryvext.com
      spec:    https://stoa.tryvext.com
      [ok] fetch_receipt: fetched receipt abc123... from theron.tryvext.com
      [ok] verify_signature: ES256 signature valid under kid=stoa-edge-1
      [ok] check_leaf: leaf hash matches receipt body sha256(jws)
      [ok] check_anchor: replayed Merkle root matches published daily anchor
      -> signature chain intact; daily anchor matches; receipt is authentic.

Pass ``--json`` to emit a machine-readable result.
"""

from __future__ import annotations

import argparse
import dataclasses
import json
import sys
from typing import Sequence

from . import __version__
from .verifier import DEFAULT_BASE_URL, SPEC_HOME, VerifyError, verify


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="stoa-verify",
        description=(
            "Verify a Stoa receipt by id or URL. Stoa is the neutral spec "
            f"at {SPEC_HOME}; receipts are emitted by each implementing "
            f"vendor (default: {DEFAULT_BASE_URL})."
        ),
    )
    parser.add_argument(
        "receipt",
        help=(
            "A receipt id (sha256-hex) or full URL such as "
            "https://theron.tryvext.com/api/stoa/receipt/<id>"
        ),
    )
    parser.add_argument(
        "--base-url",
        default=None,
        help=(
            "Override the implementation host. Defaults to STOA_BASE_URL "
            f"env var, then {DEFAULT_BASE_URL}. Ignored when receipt is a "
            "full URL."
        ),
    )
    parser.add_argument(
        "--timeout",
        type=float,
        default=10.0,
        help="HTTP timeout in seconds (default: 10.0)",
    )
    parser.add_argument(
        "--json",
        action="store_true",
        help="Emit a JSON result instead of human-readable text.",
    )
    parser.add_argument(
        "--version",
        action="version",
        version=f"stoa-verify {__version__}",
    )
    return parser


def main(argv: Sequence[str] | None = None) -> int:
    parser = _build_parser()
    args = parser.parse_args(argv)

    try:
        result = verify(
            args.receipt,
            base_url=args.base_url,
            timeout_seconds=args.timeout,
        )
    except VerifyError as exc:
        if args.json:
            print(json.dumps({"valid": False, "error": str(exc)}))
        else:
            print(f"[FAIL] {exc}", file=sys.stderr)
        return 2

    if args.json:
        payload = {
            "valid": result.valid,
            "verdict": result.verdict,
            "receipt_id": result.receipt_id,
            "vendor_did": result.vendor_did,
            "base_url": result.base_url,
            "spec_home": SPEC_HOME,
            "chain": [dataclasses.asdict(step) for step in result.chain],
        }
        print(json.dumps(payload, indent=2))
    else:
        print(result.render())

    return 0 if result.valid else 1


if __name__ == "__main__":  # pragma: no cover
    sys.exit(main())
