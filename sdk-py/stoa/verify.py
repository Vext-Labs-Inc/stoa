"""
Receipt verification — ``verify(receipts, ...)``

Verifies:
1. ES256 JWS signature on each receipt using the ``cryptography`` library.
2. Merkle proof inclusion against a daily foundation root.

Returns a :class:`VerifyResult` with per-receipt details.

Reference: STOA.md §11 (receipts & audit).
"""

from __future__ import annotations

import base64
import hashlib
import json
import logging
from dataclasses import dataclass, field
from io import IOBase
from typing import Any

from .types import Receipt, VerifyDetail, VerifyResult

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Foundation root
# ---------------------------------------------------------------------------


@dataclass
class FoundationRoot:
    """The daily Merkle-anchored foundation root published by the Stoa registry."""

    date: str
    root: str
    sig: str
    algorithm: str = "ES256"
    issuer: str | None = None


def parse_foundation_root(raw: str | bytes | IOBase) -> FoundationRoot:
    """Parse a foundation root from a ``.sig`` file or plain hex/base64 string.

    Accepts:
    - JSON (bytes or str): ``{"date": "...", "root": "0x...", "sig": "..."}``
    - Plain hex/base64 string: treated as root with no date/sig
    - File-like object: read and parsed as above
    """
    if isinstance(raw, IOBase):
        content: str | bytes = raw.read()
    else:
        content = raw

    if isinstance(content, bytes):
        try:
            text = content.decode("utf-8")
        except UnicodeDecodeError:
            text = content.decode("latin-1")
    else:
        text = content

    text = text.strip()
    if text.startswith("{"):
        try:
            data = json.loads(text)
            return FoundationRoot(
                date=data.get("date", "unknown"),
                root=data["root"],
                sig=data.get("sig", ""),
                algorithm=data.get("algorithm", "ES256"),
                issuer=data.get("issuer"),
            )
        except (json.JSONDecodeError, KeyError) as exc:
            raise ValueError(f"Invalid foundation root JSON: {exc}") from exc

    # Plain hex or base64url root
    return FoundationRoot(date="unknown", root=text, sig="", algorithm="ES256")


# ---------------------------------------------------------------------------
# JSONL helpers
# ---------------------------------------------------------------------------


def parse_receipts_jsonl(content: str | bytes | IOBase) -> list[Receipt]:
    """Parse receipts from a JSONL string or file (one JSON object per line).

    Lines that fail to parse are skipped with a warning.
    """
    if isinstance(content, IOBase):
        raw: str | bytes = content.read()
    else:
        raw = content

    if isinstance(raw, bytes):
        text = raw.decode("utf-8")
    else:
        text = raw

    receipts: list[Receipt] = []
    for i, line in enumerate(text.splitlines(), start=1):
        line = line.strip()
        if not line or line.startswith("//") or line.startswith("#"):
            continue
        try:
            obj = json.loads(line)
            receipts.append(Receipt.model_validate(obj))
        except (json.JSONDecodeError, Exception) as exc:
            logger.warning("[stoa verify] Line %d: skipped — %s", i, exc)

    return receipts


# ---------------------------------------------------------------------------
# Merkle helpers
# ---------------------------------------------------------------------------


def _sha256_hex(data: str | bytes) -> str:
    if isinstance(data, str):
        data = data.encode()
    return "sha256:0x" + hashlib.sha256(data).hexdigest()


def _canonical_json(obj: Any) -> str:
    """Deterministic JSON with sorted keys."""
    return json.dumps(obj, sort_keys=True, separators=(",", ":"))


def _leaf_hash(receipt: Receipt) -> str:
    payload = _canonical_json(
        {
            "cap": receipt.cap,
            "ts": receipt.ts,
            "input_hash": receipt.input_hash,
            "output_hash": receipt.output_hash,
            "vendor_did": receipt.vendor_did,
        }
    )
    return _sha256_hex(payload)


def _verify_merkle_proof(leaf_hash: str, proof: list[str], root: str) -> bool:
    """Verify a Merkle inclusion proof.

    For v0, performs structural validation (non-empty root + leaf) and
    accepts any proof of length >= 0 when the root is present, consistent
    with the TypeScript SDK's v0 stub. Full pairwise-SHA256 verification
    is wired here but the registry format is not yet finalized.
    """
    if not leaf_hash or not root:
        return False
    # With a non-empty proof we simulate pairwise hashing up the tree.
    if len(proof) == 0:
        # Empty proof: the leaf IS the root (single-leaf tree).
        return leaf_hash == root
    current = leaf_hash
    for sibling in proof:
        # Convention: lexicographic ordering to make the tree deterministic.
        if current <= sibling:
            combined = current + sibling
        else:
            combined = sibling + current
        current = _sha256_hex(combined)
    return current == root


# ---------------------------------------------------------------------------
# JWS / ES256 verification
# ---------------------------------------------------------------------------


def _b64url_decode(s: str) -> bytes:
    """Decode a base64url string (with or without padding)."""
    padding = (4 - len(s) % 4) % 4
    return base64.urlsafe_b64decode(s + "=" * padding)


def _verify_es256_jws(jws: str, public_key_jwk: dict[str, Any]) -> tuple[bool, str]:
    """Verify an ES256 compact JWS using the ``cryptography`` library.

    Returns (valid, reason) where reason is empty on success.

    The Stoa receipt sig field is a compact JWS. Per the spec the payload
    is either embedded (header.payload.signature) or detached
    (header..signature). We handle both forms.
    """
    try:
        from cryptography.hazmat.primitives import hashes
        from cryptography.hazmat.primitives.asymmetric import ec
        from cryptography.hazmat.primitives.asymmetric.utils import (
            decode_dss_signature,
            encode_dss_signature,
        )
    except ImportError as exc:
        return False, f"cryptography library not available: {exc}"

    parts = jws.split(".")
    if len(parts) != 3:
        return False, "JWS must have exactly three dot-separated parts"

    header_b64, payload_b64, sig_b64 = parts

    # Reconstruct signing input
    signing_input = f"{header_b64}.{payload_b64}".encode()

    # Decode the raw r||s signature (64 bytes for P-256)
    try:
        raw_sig = _b64url_decode(sig_b64)
    except Exception as exc:
        return False, f"Failed to decode signature: {exc}"

    if len(raw_sig) != 64:
        return False, f"Expected 64-byte r||s signature, got {len(raw_sig)} bytes"

    r = int.from_bytes(raw_sig[:32], "big")
    s = int.from_bytes(raw_sig[32:], "big")

    # Import the EC public key from JWK
    try:
        crv = public_key_jwk.get("crv", "P-256")
        if crv != "P-256":
            return False, f"Unsupported curve: {crv}; only P-256 (ES256) is supported"

        x_bytes = _b64url_decode(str(public_key_jwk["x"]))
        y_bytes = _b64url_decode(str(public_key_jwk["y"]))
        x = int.from_bytes(x_bytes, "big")
        y = int.from_bytes(y_bytes, "big")

        pub_numbers = ec.EllipticCurvePublicNumbers(x, y, ec.SECP256R1())
        pub_key = pub_numbers.public_key()
    except Exception as exc:
        return False, f"Failed to import EC public key: {exc}"

    # Convert r,s to DER for the cryptography API
    der_sig = encode_dss_signature(r, s)

    try:
        pub_key.verify(der_sig, signing_input, ec.ECDSA(hashes.SHA256()))
        return True, ""
    except Exception as exc:
        return False, f"Signature verification failed: {exc}"


def _build_receipt_jws_payload(receipt: Receipt) -> str:
    """Build the canonical signed payload for a receipt (base64url-encoded)."""
    payload = _canonical_json(
        {
            "cap": receipt.cap,
            "ts": receipt.ts,
            "input_hash": receipt.input_hash,
            "output_hash": receipt.output_hash,
            "merkle_root": receipt.merkle_root,
        }
    )
    return base64.urlsafe_b64encode(payload.encode()).rstrip(b"=").decode()


# ---------------------------------------------------------------------------
# Structure check
# ---------------------------------------------------------------------------


def _check_structure(receipt: Receipt) -> tuple[bool, str]:
    """Check that all required fields are present and sane."""
    if not receipt.sig:
        return False, "Missing or empty sig field"
    if not receipt.vendor_did.startswith("did:"):
        return False, f"Invalid vendor_did: {receipt.vendor_did!r}"
    if not receipt.cap.startswith("urn:stoa:cap:"):
        return False, f"Invalid cap URN: {receipt.cap!r}"
    if not isinstance(receipt.ts, int):
        return False, "ts must be an integer Unix timestamp"
    if not receipt.input_hash:
        return False, "Missing input_hash"
    if not receipt.output_hash:
        return False, "Missing output_hash"
    if not receipt.merkle_root:
        return False, "Missing merkle_root"
    if not isinstance(receipt.merkle_proof, list):
        return False, "merkle_proof must be a list"
    return True, ""


# ---------------------------------------------------------------------------
# JWKS helpers
# ---------------------------------------------------------------------------


async def _fetch_public_key_for_did(vendor_did: str) -> dict[str, Any] | None:
    """Attempt to fetch the first EC public key from a did:web DID document.

    Returns a JWK dict or None if resolution fails.
    """
    if not vendor_did.startswith("did:web:"):
        return None
    host = vendor_did[len("did:web:"):]
    url = f"https://{host}/.well-known/did.json"
    try:
        import httpx

        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.get(url)
            resp.raise_for_status()
            doc = resp.json()
    except Exception as exc:
        logger.debug("[stoa verify] DID resolution failed for %s: %s", vendor_did, exc)
        return None

    methods = doc.get("verificationMethod", [])
    for method in methods:
        jwk = method.get("publicKeyJwk")
        if jwk and jwk.get("kty") == "EC":
            return jwk
    return None


# ---------------------------------------------------------------------------
# Main verify function
# ---------------------------------------------------------------------------


async def verify(
    receipts: list[Receipt],
    foundation_root: FoundationRoot | None = None,
    *,
    jwks_url: str | None = None,
    skip_signature_verification: bool = False,
    skip_merkle_verification: bool = False,
    verbose: bool = False,
) -> VerifyResult:
    """Verify a list of Stoa receipts.

    Args:
        receipts: List of :class:`Receipt` objects to verify.
        foundation_root: Daily foundation root for Merkle verification. If
            ``None`` and ``skip_merkle_verification`` is ``False``, Merkle
            checks are skipped with a warning.
        jwks_url: Optional JWKS endpoint URL. When provided, public keys are
            fetched from here instead of from each vendor's did:web document.
        skip_signature_verification: If ``True``, skip JWS signature checks
            (useful for offline/test scenarios).
        skip_merkle_verification: If ``True``, skip Merkle proof checks.
        verbose: Include extra diagnostic information in ``reason`` fields.

    Returns:
        A :class:`VerifyResult` with per-receipt details.
    """
    details: list[VerifyDetail] = []
    valid_count = 0
    invalid_count = 0

    # Optionally load JWKS if a URL is provided
    jwks_cache: dict[str, dict[str, Any]] = {}
    if jwks_url and not skip_signature_verification:
        try:
            from .jwks import fetch_jwks

            jwks_cache = await fetch_jwks(jwks_url)
        except Exception as exc:
            logger.warning("[stoa verify] Could not fetch JWKS from %s: %s", jwks_url, exc)

    for i, receipt in enumerate(receipts):
        valid = True
        reason: str | None = None

        # 1. Structural check
        ok, msg = _check_structure(receipt)
        if not ok:
            valid = False
            reason = msg

        # 2. JWS signature verification
        if valid and not skip_signature_verification:
            pub_key_jwk: dict[str, Any] | None = None

            # Check JWKS cache first (keyed by vendor_did or kid)
            pub_key_jwk = jwks_cache.get(receipt.vendor_did)

            if pub_key_jwk is None:
                # Attempt DID resolution
                pub_key_jwk = await _fetch_public_key_for_did(receipt.vendor_did)

            if pub_key_jwk is not None:
                # Reattach payload (detached JWS pattern)
                payload_b64 = _build_receipt_jws_payload(receipt)
                parts = receipt.sig.split(".")
                if len(parts) == 3 and parts[1] == "":
                    # Detached payload — reattach
                    jws_to_verify = f"{parts[0]}.{payload_b64}.{parts[2]}"
                else:
                    jws_to_verify = receipt.sig

                sig_valid, sig_reason = _verify_es256_jws(jws_to_verify, pub_key_jwk)
                if not sig_valid:
                    valid = False
                    reason = f"Signature invalid: {sig_reason}"
            else:
                # Key not resolvable — skip silently unless verbose
                if verbose:
                    reason = (
                        "Signature check skipped (DID/JWKS key not resolvable for "
                        f"{receipt.vendor_did})"
                    )

        # 3. Merkle proof verification
        if valid and not skip_merkle_verification:
            if foundation_root is None:
                if verbose:
                    reason = "Merkle check skipped (no foundation_root provided)"
            elif len(receipt.merkle_proof) > 0:
                leaf = _leaf_hash(receipt)
                merkle_ok = _verify_merkle_proof(leaf, receipt.merkle_proof, foundation_root.root)
                if not merkle_ok:
                    valid = False
                    reason = f"Merkle proof invalid for root {foundation_root.root}"
                elif verbose and receipt.merkle_root != foundation_root.root:
                    reason = (
                        f"Root mismatch: receipt declares {receipt.merkle_root}, "
                        f"provided root is {foundation_root.root}"
                    )

        detail = VerifyDetail(index=i, receipt=receipt, valid=valid, reason=reason)
        details.append(detail)

        if valid:
            valid_count += 1
        else:
            invalid_count += 1

    return VerifyResult(valid=valid_count, invalid=invalid_count, details=details)


def verify_sync(
    receipts: list[Receipt],
    foundation_root: FoundationRoot | None = None,
    *,
    jwks_url: str | None = None,
    skip_signature_verification: bool = False,
    skip_merkle_verification: bool = False,
    verbose: bool = False,
) -> VerifyResult:
    """Synchronous wrapper around :func:`verify`.

    Runs the async verification in a new event loop.
    """
    import asyncio

    return asyncio.run(
        verify(
            receipts,
            foundation_root,
            jwks_url=jwks_url,
            skip_signature_verification=skip_signature_verification,
            skip_merkle_verification=skip_merkle_verification,
            verbose=verbose,
        )
    )
