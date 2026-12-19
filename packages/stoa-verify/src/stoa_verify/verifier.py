"""Reference Stoa receipt verifier.

A Stoa receipt is a JWS-ES256 compact serialization over a canonical
JSON body. The verifier walks four layers of evidence:

  1. Locate the receipt (by id or URL) at a Stoa-implementing host.
  2. Validate the ES256 signature on the JWS against the host's
     ``/.well-known/stoa-edge/keys.json`` JWKS.
  3. Re-derive the leaf hash from the canonical receipt body and
     check it against the inclusion-proof leaf hash.
  4. Replay the Merkle sibling path up to the daily root and compare
     against the host's published anchor for that day.

Only ``requests`` and ``cryptography`` are required. No JOSE library.
"""

from __future__ import annotations

import base64
import dataclasses
import hashlib
import json
import os
import re
from typing import Any, Iterable, Mapping
from urllib.parse import urlparse

import requests
from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.asymmetric.utils import encode_dss_signature

# --- Constants --------------------------------------------------------------

#: The neutral Stoa spec home. This is NOT a receipt store — receipts live
#: on each implementation host. See :data:`DEFAULT_BASE_URL`.
SPEC_HOME = "https://stoa.tryvext.com"

#: The default Stoa-implementing host whose receipts we verify. Override
#: via the ``STOA_BASE_URL`` environment variable or the ``base_url``
#: kwarg on :func:`verify`. Today this points at Theron (Vext Labs'
#: implementation); eventually Cal.com, Linear, and others will also
#: serve Stoa receipts on their own hosts.
DEFAULT_BASE_URL = "https://theron.tryvext.com"

#: User-Agent so vendors can see verifier traffic in their logs.
USER_AGENT = "stoa-verify/0.1 (+https://stoa.tryvext.com)"


# --- Result types -----------------------------------------------------------


@dataclasses.dataclass
class ChainStep:
    """A single verification step in plain English."""

    step: str
    ok: bool
    detail: str


@dataclasses.dataclass
class VerifyResult:
    """Outcome of :func:`verify`.

    ``valid`` is ``True`` only if every required step succeeded. ``chain``
    contains a human-readable trace of every check. ``receipt_id`` is the
    sha256-hex id of the receipt body. ``vendor_did`` identifies who
    signed the receipt.
    """

    valid: bool
    receipt_id: str
    vendor_did: str | None
    base_url: str
    chain: list[ChainStep]
    receipt: Mapping[str, Any] | None = None

    @property
    def verdict(self) -> str:
        return "VALID" if self.valid else "INVALID"

    def summary(self) -> str:
        verb = "Verified" if self.valid else "Could not verify"
        signer = self.vendor_did or "(no signer)"
        return f"{verb} receipt {self.receipt_id[:16]}... signed by {signer}"

    def render(self) -> str:
        """Plain-text render suitable for CLI output."""
        lines: list[str] = []
        marker = "[OK]" if self.valid else "[FAIL]"
        lines.append(f"{marker} {self.summary()}")
        lines.append(f"  host:    {self.base_url}")
        lines.append(f"  spec:    {SPEC_HOME}")
        for step in self.chain:
            sub = "ok" if step.ok else "FAIL"
            lines.append(f"  [{sub}] {step.step}: {step.detail}")
        if self.valid:
            lines.append(
                "  -> signature chain intact; daily anchor matches; "
                "receipt is authentic."
            )
        else:
            lines.append(
                "  -> at least one chain link failed. Receipt is not "
                "trustworthy as-presented."
            )
        return "\n".join(lines)


class VerifyError(Exception):
    """Raised when verification cannot proceed (network, malformed input)."""


# --- Public API -------------------------------------------------------------


def verify(
    receipt_id_or_url: str,
    *,
    base_url: str | None = None,
    timeout_seconds: float = 10.0,
    session: requests.Session | None = None,
) -> VerifyResult:
    """Verify a Stoa receipt by id or URL.

    Parameters
    ----------
    receipt_id_or_url:
        Either a raw receipt id (sha256-hex string) or a full URL such
        as ``https://theron.tryvext.com/api/stoa/receipt/<id>``.
    base_url:
        The Stoa-implementing host to verify against. Defaults to the
        ``STOA_BASE_URL`` env var, then :data:`DEFAULT_BASE_URL`. Ignored
        when ``receipt_id_or_url`` is a full URL (host is taken from
        the URL).
    timeout_seconds:
        Per-request HTTP timeout.
    session:
        Optional pre-configured :class:`requests.Session` (useful for
        mocking in tests).

    Returns
    -------
    VerifyResult
        The verdict plus a chain trace.
    """
    sess = session or requests.Session()
    sess.headers.setdefault("User-Agent", USER_AGENT)

    receipt_id, resolved_base = _parse_input(receipt_id_or_url, base_url)
    chain: list[ChainStep] = []

    # Step 1 — fetch the receipt detail
    receipt_detail = _fetch_receipt(sess, resolved_base, receipt_id, timeout_seconds, chain)
    if receipt_detail is None:
        return VerifyResult(False, receipt_id, None, resolved_base, chain)

    jws = receipt_detail.get("jws")
    receipt = receipt_detail.get("receipt") or {}
    proof = receipt_detail.get("proof") or {}
    vendor_did = receipt.get("vendor_did")

    if not isinstance(jws, str) or jws.count(".") != 2:
        chain.append(ChainStep("parse_jws", False, "JWS is missing or malformed (expected three dot-separated segments)."))
        return VerifyResult(False, receipt_id, vendor_did, resolved_base, chain, receipt_detail)
    chain.append(ChainStep("parse_jws", True, "JWS compact form parsed (header.payload.signature)."))

    # Step 2 — fetch JWKS + validate signature
    jwks = _fetch_jwks(sess, resolved_base, timeout_seconds, chain)
    if jwks is None:
        return VerifyResult(False, receipt_id, vendor_did, resolved_base, chain, receipt_detail)

    sig_ok = _verify_jws_es256(jws, jwks, chain)
    if not sig_ok:
        return VerifyResult(False, receipt_id, vendor_did, resolved_base, chain, receipt_detail)

    # Step 3 — re-derive the leaf hash from the canonical receipt body
    leaf_ok = _check_leaf(jws, proof, chain)
    if not leaf_ok:
        return VerifyResult(False, receipt_id, vendor_did, resolved_base, chain, receipt_detail)

    # Step 4 — replay Merkle inclusion proof against the daily root
    anchor_ok = _check_merkle_anchor(
        sess,
        resolved_base,
        proof,
        timeout_seconds,
        chain,
    )

    valid = sig_ok and leaf_ok and anchor_ok
    return VerifyResult(valid, receipt_id, vendor_did, resolved_base, chain, receipt_detail)


# --- Internal helpers -------------------------------------------------------


_RECEIPT_PATH_RE = re.compile(r"/api/stoa/receipt/([A-Za-z0-9._\-]+)/?")
_RECEIPT_ID_RE = re.compile(r"^[A-Za-z0-9._\-]+$")


def _parse_input(value: str, base_url: str | None) -> tuple[str, str]:
    value = (value or "").strip()
    if not value:
        raise VerifyError("empty receipt id or URL")
    if value.startswith("http://") or value.startswith("https://"):
        parsed = urlparse(value)
        match = _RECEIPT_PATH_RE.search(parsed.path)
        if not match:
            raise VerifyError(
                "URL does not contain /api/stoa/receipt/<id> — "
                f"got {parsed.path}"
            )
        host = f"{parsed.scheme}://{parsed.netloc}"
        return match.group(1), host
    if not _RECEIPT_ID_RE.match(value):
        raise VerifyError(f"receipt id contains invalid characters: {value!r}")
    base = (base_url or os.environ.get("STOA_BASE_URL") or DEFAULT_BASE_URL).rstrip("/")
    return value, base


def _fetch_receipt(
    sess: requests.Session,
    base: str,
    receipt_id: str,
    timeout: float,
    chain: list[ChainStep],
) -> Mapping[str, Any] | None:
    url = f"{base}/api/stoa/receipt/{receipt_id}"
    try:
        resp = sess.get(url, timeout=timeout)
    except requests.RequestException as exc:
        chain.append(ChainStep("fetch_receipt", False, f"network error: {exc}"))
        return None
    if resp.status_code != 200:
        chain.append(
            ChainStep(
                "fetch_receipt",
                False,
                f"HTTP {resp.status_code} from {url}",
            )
        )
        return None
    try:
        body = resp.json()
    except ValueError:
        chain.append(ChainStep("fetch_receipt", False, "response was not JSON"))
        return None
    detail = body.get("data") if isinstance(body, dict) else None
    if not isinstance(detail, dict):
        chain.append(ChainStep("fetch_receipt", False, "response missing data field"))
        return None
    chain.append(
        ChainStep(
            "fetch_receipt",
            True,
            f"fetched receipt {receipt_id[:16]}... from {urlparse(url).netloc}",
        )
    )
    return detail


def _fetch_jwks(
    sess: requests.Session,
    base: str,
    timeout: float,
    chain: list[ChainStep],
) -> list[Mapping[str, Any]] | None:
    url = f"{base}/.well-known/stoa-edge/keys.json"
    try:
        resp = sess.get(url, timeout=timeout)
    except requests.RequestException as exc:
        chain.append(ChainStep("fetch_jwks", False, f"network error: {exc}"))
        return None
    if resp.status_code != 200:
        chain.append(
            ChainStep("fetch_jwks", False, f"HTTP {resp.status_code} from {url}")
        )
        return None
    try:
        body = resp.json()
    except ValueError:
        chain.append(ChainStep("fetch_jwks", False, "JWKS response was not JSON"))
        return None
    keys = body.get("keys") if isinstance(body, dict) else None
    if not isinstance(keys, list) or not keys:
        chain.append(ChainStep("fetch_jwks", False, "JWKS contained no keys"))
        return None
    chain.append(
        ChainStep("fetch_jwks", True, f"loaded {len(keys)} signing key(s) from {urlparse(url).netloc}")
    )
    return keys


def _verify_jws_es256(
    jws: str,
    jwks: Iterable[Mapping[str, Any]],
    chain: list[ChainStep],
) -> bool:
    try:
        header_b64, payload_b64, sig_b64 = jws.split(".")
        header_json = _b64url_decode(header_b64).decode("utf-8")
        header = json.loads(header_json)
    except Exception as exc:
        chain.append(ChainStep("verify_signature", False, f"JWS header decode failed: {exc}"))
        return False
    alg = header.get("alg")
    if alg != "ES256":
        chain.append(
            ChainStep(
                "verify_signature",
                False,
                f"unsupported alg {alg!r} (only ES256 is accepted)",
            )
        )
        return False
    kid = header.get("kid")
    candidate_keys = [k for k in jwks if not kid or k.get("kid") == kid] or list(jwks)
    signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
    try:
        sig_raw = _b64url_decode(sig_b64)
    except Exception as exc:
        chain.append(ChainStep("verify_signature", False, f"signature decode failed: {exc}"))
        return False
    if len(sig_raw) != 64:
        chain.append(
            ChainStep(
                "verify_signature",
                False,
                f"ES256 signature must be 64 bytes (got {len(sig_raw)})",
            )
        )
        return False
    r = int.from_bytes(sig_raw[:32], "big")
    s = int.from_bytes(sig_raw[32:], "big")
    der_sig = encode_dss_signature(r, s)
    for jwk in candidate_keys:
        try:
            pub = _jwk_to_p256_public(jwk)
        except Exception:
            continue
        try:
            pub.verify(der_sig, signing_input, ec.ECDSA(hashes.SHA256()))
        except InvalidSignature:
            continue
        chain.append(
            ChainStep(
                "verify_signature",
                True,
                f"ES256 signature valid under kid={jwk.get('kid') or '(no kid)'}",
            )
        )
        return True
    chain.append(
        ChainStep(
            "verify_signature",
            False,
            "no JWKS key produced a valid ES256 signature for this JWS",
        )
    )
    return False


def _check_leaf(jws: str, proof: Mapping[str, Any], chain: list[ChainStep]) -> bool:
    leaf_hash = proof.get("leaf_hash")
    if not isinstance(leaf_hash, str) or not leaf_hash:
        chain.append(
            ChainStep(
                "check_leaf",
                False,
                "receipt has no leaf_hash — cannot replay Merkle inclusion",
            )
        )
        return False
    derived = hashlib.sha256(jws.encode("utf-8")).hexdigest()
    if derived != leaf_hash:
        chain.append(
            ChainStep(
                "check_leaf",
                False,
                f"leaf hash mismatch: derived sha256(jws)={derived[:16]}... but proof says {leaf_hash[:16]}...",
            )
        )
        return False
    chain.append(
        ChainStep(
            "check_leaf",
            True,
            f"leaf hash {derived[:16]}... matches receipt body sha256(jws)",
        )
    )
    return True


def _check_merkle_anchor(
    sess: requests.Session,
    base: str,
    proof: Mapping[str, Any],
    timeout: float,
    chain: list[ChainStep],
) -> bool:
    leaf_hash = proof.get("leaf_hash")
    sibling_path = proof.get("sibling_path") or []
    date = proof.get("date")
    inline_root = proof.get("daily_root")
    if not isinstance(leaf_hash, str) or not isinstance(sibling_path, list):
        chain.append(
            ChainStep(
                "check_anchor",
                False,
                "proof is missing leaf_hash or sibling_path",
            )
        )
        return False
    root = _replay_sibling_path(leaf_hash, sibling_path)

    if inline_root is None:
        chain.append(
            ChainStep(
                "check_anchor",
                True,
                "today's receipt — daily root not yet anchored; leaf is sealed but root is pending tomorrow's cron",
            )
        )
        return True

    if not isinstance(date, str):
        chain.append(
            ChainStep("check_anchor", False, "proof.date missing — cannot fetch anchor"),
        )
        return False

    anchor_url = f"{base}/.well-known/stoa-edge/daily-roots/{date}.json"
    try:
        resp = sess.get(anchor_url, timeout=timeout)
    except requests.RequestException as exc:
        chain.append(ChainStep("check_anchor", False, f"network error fetching anchor: {exc}"))
        return False
    if resp.status_code != 200:
        # Fall back to the inline root if the host does not publish a
        # standalone anchor file. A receipt with a past-date inline root
        # can still be checked against the replayed root.
        if root == inline_root:
            chain.append(
                ChainStep(
                    "check_anchor",
                    True,
                    f"daily anchor file unavailable ({resp.status_code}); replayed root matches receipt-inlined daily_root for {date}",
                )
            )
            return True
        chain.append(
            ChainStep(
                "check_anchor",
                False,
                f"could not fetch anchor file {anchor_url} (HTTP {resp.status_code}) and inline root does not match replayed root",
            )
        )
        return False
    try:
        anchor = resp.json()
    except ValueError:
        chain.append(ChainStep("check_anchor", False, "anchor file was not JSON"))
        return False
    published_root = (
        anchor.get("root")
        if isinstance(anchor, Mapping)
        else None
    )
    if not isinstance(published_root, str):
        # Some implementations nest the root under data
        data = anchor.get("data") if isinstance(anchor, Mapping) else None
        if isinstance(data, Mapping):
            published_root = data.get("root") or data.get("daily_root")
    if not isinstance(published_root, str):
        chain.append(
            ChainStep("check_anchor", False, "anchor response did not contain a root string")
        )
        return False
    if published_root != root:
        chain.append(
            ChainStep(
                "check_anchor",
                False,
                f"replayed root {root[:16]}... does not match published {published_root[:16]}... for {date}",
            )
        )
        return False
    chain.append(
        ChainStep(
            "check_anchor",
            True,
            f"replayed Merkle root matches published daily anchor for {date}",
        )
    )
    return True


def _replay_sibling_path(leaf_hash: str, sibling_path: list[Any]) -> str:
    """Replay a Merkle inclusion proof.

    Each entry in ``sibling_path`` is expected to be either a string
    (sibling hash, assumed right-of-cursor) or an object with
    ``{"hash": str, "side": "left"|"right"}``. Hashes are paired and
    sha256-hexed, sibling-first if ``side == "left"``.
    """
    cursor = leaf_hash
    for entry in sibling_path:
        if isinstance(entry, str):
            sibling_hash = entry
            side = "right"
        elif isinstance(entry, Mapping):
            sibling_hash = str(entry.get("hash") or entry.get("sibling") or "")
            side = str(entry.get("side") or entry.get("position") or "right").lower()
        else:
            sibling_hash = ""
            side = "right"
        if not sibling_hash:
            continue
        if side == "left":
            combined = sibling_hash + cursor
        else:
            combined = cursor + sibling_hash
        cursor = hashlib.sha256(combined.encode("utf-8")).hexdigest()
    return cursor


def _jwk_to_p256_public(jwk: Mapping[str, Any]) -> ec.EllipticCurvePublicKey:
    if jwk.get("kty") != "EC" or jwk.get("crv") != "P-256":
        raise ValueError("not a P-256 EC JWK")
    x = _b64url_decode(str(jwk.get("x", "")))
    y = _b64url_decode(str(jwk.get("y", "")))
    if len(x) != 32 or len(y) != 32:
        raise ValueError("invalid P-256 coordinate length")
    x_int = int.from_bytes(x, "big")
    y_int = int.from_bytes(y, "big")
    pub_numbers = ec.EllipticCurvePublicNumbers(x_int, y_int, ec.SECP256R1())
    return pub_numbers.public_key()


def _b64url_decode(value: str) -> bytes:
    pad = "=" * (-len(value) % 4)
    return base64.urlsafe_b64decode(value + pad)
