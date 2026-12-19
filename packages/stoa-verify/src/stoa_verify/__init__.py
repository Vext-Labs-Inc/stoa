"""stoa-verify: reference verifier for Stoa receipts.

Public surface:
    from stoa_verify import verify, VerifyResult

The :func:`verify` entry point accepts either a receipt id or a full
receipt URL and returns a :class:`VerifyResult` containing the verdict
(``valid: bool``) and the cryptographic chain detail.

The spec home is https://stoa.tryvext.com — Stoa is a neutral wire spec.
The default *receipt store* is https://theron.tryvext.com, one of many
implementations that emit Stoa-compliant receipts. Override the
implementation host with the ``STOA_BASE_URL`` environment variable or
the ``base_url`` keyword argument to :func:`verify`.
"""

from __future__ import annotations

from .verifier import (
    DEFAULT_BASE_URL,
    SPEC_HOME,
    VerifyError,
    VerifyResult,
    verify,
)

__all__ = [
    "DEFAULT_BASE_URL",
    "SPEC_HOME",
    "VerifyError",
    "VerifyResult",
    "verify",
]

__version__ = "0.1.0"
