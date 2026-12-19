"""Smoke tests for :mod:`stoa_verify`.

These tests exercise the verifier against a synthetic Stoa-shaped
backend served by a stubbed ``requests.Session``. They do not hit any
real Stoa host. Run with::

    pip install -e ".[dev]"
    pytest -q
"""

from __future__ import annotations

import base64
import hashlib
import json
from typing import Any, Mapping

import pytest
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.asymmetric.utils import decode_dss_signature

from stoa_verify import DEFAULT_BASE_URL, SPEC_HOME, VerifyError, verify
from stoa_verify.verifier import _replay_sibling_path


# --- Helpers ----------------------------------------------------------------


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _sign_jws_es256(payload: Mapping[str, Any], private_key: ec.EllipticCurvePrivateKey, kid: str = "stoa-edge-1") -> str:
    header = {"alg": "ES256", "typ": "JWT", "kid": kid}
    header_b64 = _b64url(json.dumps(header, separators=(",", ":"), sort_keys=True).encode("utf-8"))
    payload_b64 = _b64url(json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8"))
    signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
    der_sig = private_key.sign(signing_input, ec.ECDSA(hashes.SHA256()))
    r, s = decode_dss_signature(der_sig)
    raw_sig = r.to_bytes(32, "big") + s.to_bytes(32, "big")
    return f"{header_b64}.{payload_b64}.{_b64url(raw_sig)}"


def _jwk_from_public(public_key: ec.EllipticCurvePublicKey, kid: str = "stoa-edge-1") -> dict[str, str]:
    numbers = public_key.public_numbers()
    return {
        "kty": "EC",
        "crv": "P-256",
        "x": _b64url(numbers.x.to_bytes(32, "big")),
        "y": _b64url(numbers.y.to_bytes(32, "big")),
        "kid": kid,
        "use": "sig",
        "alg": "ES256",
    }


class _StubSession:
    """Minimal :class:`requests.Session` look-alike."""

    def __init__(self, routes: Mapping[str, Any]) -> None:
        self.routes = routes
        self.headers: dict[str, str] = {}

    def get(self, url: str, timeout: float = 0.0):  # noqa: ARG002 — mimicking requests
        body = self.routes.get(url)
        if body is None:
            return _StubResponse(404, {})
        return _StubResponse(200, body)


class _StubResponse:
    def __init__(self, status_code: int, body: Any) -> None:
        self.status_code = status_code
        self._body = body

    def json(self) -> Any:
        return self._body


# --- Tests ------------------------------------------------------------------


def _make_universe(base: str = "https://example.test"):
    private = ec.generate_private_key(ec.SECP256R1())
    public = private.public_key()

    receipt_body = {
        "alg": "ES256",
        "cap": "vext.contact.submit",
        "agent_did": "did:web:agent.example",
        "vendor_did": "did:web:example.test",
        "ts": 1716700000,
        "cost_cents": 0,
        "input_hash": "sha256:00",
        "output_hash": "sha256:11",
        "state_delta_hash": None,
    }
    jws = _sign_jws_es256(receipt_body, private)
    leaf_hash = hashlib.sha256(jws.encode("utf-8")).hexdigest()
    # Single-leaf Merkle tree: sibling_path is empty and root == leaf.
    receipt_id = leaf_hash
    proof = {
        "leaf_hash": leaf_hash,
        "sibling_path": [],
        "daily_root": leaf_hash,
        "date": "2026-05-26",
    }
    routes = {
        f"{base}/api/stoa/receipt/{receipt_id}": {
            "data": {
                "id": receipt_id,
                "jws": jws,
                "receipt": receipt_body,
                "proof": proof,
            }
        },
        f"{base}/.well-known/stoa-edge/keys.json": {
            "keys": [_jwk_from_public(public)],
        },
        f"{base}/.well-known/stoa-edge/daily-roots/2026-05-26.json": {
            "root": leaf_hash,
            "date": "2026-05-26",
        },
    }
    return base, receipt_id, _StubSession(routes), jws, leaf_hash, private


def test_verify_happy_path():
    base, receipt_id, session, _jws, _leaf, _priv = _make_universe()
    result = verify(receipt_id, base_url=base, session=session)
    assert result.valid is True, result.render()
    assert result.receipt_id == receipt_id
    assert result.vendor_did == "did:web:example.test"
    step_names = [s.step for s in result.chain]
    assert "fetch_receipt" in step_names
    assert "verify_signature" in step_names
    assert "check_leaf" in step_names
    assert "check_anchor" in step_names
    assert all(s.ok for s in result.chain)


def test_verify_accepts_full_url():
    base, receipt_id, session, _jws, _leaf, _priv = _make_universe()
    url = f"{base}/api/stoa/receipt/{receipt_id}"
    result = verify(url, session=session)
    assert result.valid is True
    assert result.base_url == base


def test_verify_rejects_tampered_jws():
    base, receipt_id, session, jws, _leaf, _priv = _make_universe()
    # Corrupt the signature segment so the JWS verifies false.
    header, payload, _sig = jws.split(".")
    bad_jws = f"{header}.{payload}.AAAA{_sig[4:]}"
    session.routes[f"{base}/api/stoa/receipt/{receipt_id}"]["data"]["jws"] = bad_jws
    # leaf hash now mismatches too — but the signature check should fail first.
    result = verify(receipt_id, base_url=base, session=session)
    assert result.valid is False
    sig_step = next(s for s in result.chain if s.step == "verify_signature")
    assert sig_step.ok is False


def test_verify_rejects_leaf_mismatch():
    base, receipt_id, session, jws, _leaf, private = _make_universe()
    # Re-sign a different payload so the JWS verifies fine but its
    # sha256 no longer matches the proof's leaf_hash.
    new_body = {"alg": "ES256", "cap": "vext.other", "vendor_did": "x"}
    new_jws = _sign_jws_es256(new_body, private)
    session.routes[f"{base}/api/stoa/receipt/{receipt_id}"]["data"]["jws"] = new_jws
    result = verify(receipt_id, base_url=base, session=session)
    assert result.valid is False
    leaf_step = next(s for s in result.chain if s.step == "check_leaf")
    assert leaf_step.ok is False


def test_verify_rejects_anchor_mismatch():
    base, receipt_id, session, _jws, _leaf, _priv = _make_universe()
    session.routes[f"{base}/.well-known/stoa-edge/daily-roots/2026-05-26.json"][
        "root"
    ] = "0" * 64
    result = verify(receipt_id, base_url=base, session=session)
    assert result.valid is False
    anchor_step = next(s for s in result.chain if s.step == "check_anchor")
    assert anchor_step.ok is False


def test_verify_today_pending_anchor():
    """A receipt whose ``daily_root`` is None (today's, anchor pending)
    should still be reported as valid at the leaf level."""
    base, receipt_id, session, _jws, _leaf, _priv = _make_universe()
    session.routes[f"{base}/api/stoa/receipt/{receipt_id}"]["data"]["proof"][
        "daily_root"
    ] = None
    result = verify(receipt_id, base_url=base, session=session)
    assert result.valid is True
    anchor_step = next(s for s in result.chain if s.step == "check_anchor")
    assert anchor_step.ok is True
    assert "anchored" in anchor_step.detail or "pending" in anchor_step.detail.lower()


def test_verify_rejects_blank_input():
    with pytest.raises(VerifyError):
        verify("")


def test_verify_rejects_url_without_receipt_path():
    with pytest.raises(VerifyError):
        verify("https://example.test/api/health")


def test_replay_sibling_path_with_left_and_right():
    leaf = "a" * 64
    sib1 = "b" * 64
    sib2 = "c" * 64
    cursor1 = hashlib.sha256((leaf + sib1).encode("utf-8")).hexdigest()
    cursor2 = hashlib.sha256((sib2 + cursor1).encode("utf-8")).hexdigest()
    derived = _replay_sibling_path(
        leaf,
        [
            {"hash": sib1, "side": "right"},
            {"hash": sib2, "side": "left"},
        ],
    )
    assert derived == cursor2


def test_constants_match_brand_contract():
    assert SPEC_HOME == "https://stoa.tryvext.com"
    assert DEFAULT_BASE_URL == "https://theron.tryvext.com"
