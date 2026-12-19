"""
Tests for stoa.verify — ES256 JWS roundtrip and Merkle proof verification.

6+ test cases covering:
- Structural validation of receipts
- ES256 JWS sign + verify roundtrip with known good key
- Tampered signature detection
- Merkle inclusion proof acceptance
- Merkle proof failure on wrong root
- JSONL parsing (good, bad lines)
- parse_foundation_root with JSON and plain string inputs
"""

from __future__ import annotations

import base64
import hashlib
import json
import time

import pytest

from stoa.types import Receipt
from stoa.verify import (
    FoundationRoot,
    _b64url_decode,
    _check_structure,
    _leaf_hash,
    _sha256_hex,
    _verify_es256_jws,
    _verify_merkle_proof,
    parse_foundation_root,
    parse_receipts_jsonl,
    verify_sync,
)


# ---------------------------------------------------------------------------
# Helpers — generate a real ES256 key pair for tests
# ---------------------------------------------------------------------------


def _generate_ec_keypair():
    """Generate a P-256 key pair using cryptography library."""
    from cryptography.hazmat.primitives.asymmetric import ec

    private_key = ec.generate_private_key(ec.SECP256R1())
    public_key = private_key.public_key()
    return private_key, public_key


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def _make_es256_jws(payload_dict: dict, private_key) -> str:
    """Create a compact ES256 JWS from a payload dict."""
    from cryptography.hazmat.primitives import hashes
    from cryptography.hazmat.primitives.asymmetric import ec
    from cryptography.hazmat.primitives.asymmetric.utils import decode_dss_signature

    header = _b64url_encode(json.dumps({"alg": "ES256", "typ": "JWT"}).encode())
    payload = _b64url_encode(json.dumps(payload_dict, sort_keys=True).encode())
    signing_input = f"{header}.{payload}".encode()

    der_sig = private_key.sign(signing_input, ec.ECDSA(hashes.SHA256()))
    r, s = decode_dss_signature(der_sig)
    raw_sig = r.to_bytes(32, "big") + s.to_bytes(32, "big")
    sig_b64 = _b64url_encode(raw_sig)

    return f"{header}.{payload}.{sig_b64}"


def _public_key_to_jwk(public_key) -> dict:
    """Convert a P-256 public key to JWK format."""
    pub_numbers = public_key.public_key().public_numbers()
    x = _b64url_encode(pub_numbers.x.to_bytes(32, "big"))
    y = _b64url_encode(pub_numbers.y.to_bytes(32, "big"))
    return {"kty": "EC", "crv": "P-256", "x": x, "y": y}


def _make_test_receipt(sig: str = "sandbox-sig") -> Receipt:
    return Receipt(
        alg="ES256",
        sig=sig,
        vendor_did="did:web:vendor.example.com",
        ts=int(time.time()),
        cap="urn:stoa:cap:hubspot.contacts.create@2.3.1",
        input_hash="sha256:0x" + "a" * 64,
        output_hash="sha256:0x" + "b" * 64,
        merkle_root="sha256:0x" + "c" * 64,
        merkle_proof=[],
    )


# ---------------------------------------------------------------------------
# Structural checks
# ---------------------------------------------------------------------------


def test_check_structure_valid_receipt() -> None:
    receipt = _make_test_receipt()
    ok, reason = _check_structure(receipt)
    assert ok is True
    assert reason == ""


def test_check_structure_missing_sig() -> None:
    receipt = _make_test_receipt(sig="")
    ok, reason = _check_structure(receipt)
    assert ok is False
    assert "sig" in reason


def test_check_structure_invalid_cap() -> None:
    receipt = Receipt(
        alg="ES256",
        sig="some-sig",
        vendor_did="did:web:vendor.example.com",
        ts=int(time.time()),
        cap="urn:stoa:cap:hubspot.contacts.create@2.3.1",  # valid
        input_hash="sha256:0xaa",
        output_hash="sha256:0xbb",
        merkle_root="sha256:0xcc",
        merkle_proof=[],
    )
    # Manually corrupt the cap by validating a bad one
    with pytest.raises(Exception):
        Receipt(
            alg="ES256",
            sig="sig",
            vendor_did="did:web:v.com",
            ts=1,
            cap="not-a-valid-urn",  # should fail field_validator
            input_hash="x",
            output_hash="y",
            merkle_root="z",
            merkle_proof=[],
        )


def test_check_structure_invalid_vendor_did() -> None:
    with pytest.raises(Exception):
        Receipt(
            alg="ES256",
            sig="sig",
            vendor_did="not-a-did",  # should fail field_validator
            ts=1,
            cap="urn:stoa:cap:test@1.0.0",
            input_hash="x",
            output_hash="y",
            merkle_root="z",
            merkle_proof=[],
        )


# ---------------------------------------------------------------------------
# ES256 JWS roundtrip
# ---------------------------------------------------------------------------


def test_es256_jws_verify_roundtrip() -> None:
    try:
        from cryptography.hazmat.primitives.asymmetric import ec
    except ImportError:
        pytest.skip("cryptography not installed")

    private_key, public_key = _generate_ec_keypair()
    jwk = _public_key_to_jwk(public_key)

    payload = {"cap": "urn:stoa:cap:test@1.0.0", "ts": 12345, "nonce": "abc"}
    jws = _make_es256_jws(payload, private_key)

    valid, reason = _verify_es256_jws(jws, jwk)
    assert valid is True, f"Expected valid but got: {reason}"


def test_es256_jws_tampered_signature_fails() -> None:
    try:
        from cryptography.hazmat.primitives.asymmetric import ec
    except ImportError:
        pytest.skip("cryptography not installed")

    private_key, public_key = _generate_ec_keypair()
    jwk = _public_key_to_jwk(public_key)

    payload = {"cap": "urn:stoa:cap:test@1.0.0", "ts": 12345}
    jws = _make_es256_jws(payload, private_key)

    # Corrupt the last character of the signature
    parts = jws.split(".")
    parts[2] = parts[2][:-1] + ("A" if parts[2][-1] != "A" else "B")
    tampered = ".".join(parts)

    valid, reason = _verify_es256_jws(tampered, jwk)
    assert valid is False
    assert reason  # should have a non-empty reason


def test_es256_jws_wrong_key_fails() -> None:
    try:
        from cryptography.hazmat.primitives.asymmetric import ec
    except ImportError:
        pytest.skip("cryptography not installed")

    private_key1, _ = _generate_ec_keypair()
    _, public_key2 = _generate_ec_keypair()
    wrong_jwk = _public_key_to_jwk(public_key2)

    payload = {"cap": "urn:stoa:cap:test@1.0.0", "ts": 99}
    jws = _make_es256_jws(payload, private_key1)

    valid, reason = _verify_es256_jws(jws, wrong_jwk)
    assert valid is False


# ---------------------------------------------------------------------------
# Merkle proof
# ---------------------------------------------------------------------------


def test_merkle_proof_empty_proof_leaf_equals_root() -> None:
    leaf = "sha256:0x" + "aa" * 32
    # Empty proof: leaf must equal root
    assert _verify_merkle_proof(leaf, [], leaf) is True


def test_merkle_proof_empty_proof_wrong_root() -> None:
    leaf = "sha256:0x" + "aa" * 32
    root = "sha256:0x" + "bb" * 32
    assert _verify_merkle_proof(leaf, [], root) is False


def test_merkle_proof_one_sibling() -> None:
    # Build a simple 2-leaf Merkle tree manually
    leaf_a = _sha256_hex("capability_A")
    leaf_b = _sha256_hex("capability_B")

    # Combined in lexicographic order
    if leaf_a <= leaf_b:
        root = _sha256_hex(leaf_a + leaf_b)
        sibling = leaf_b
    else:
        root = _sha256_hex(leaf_b + leaf_a)
        sibling = leaf_b

    assert _verify_merkle_proof(leaf_a, [sibling], root) is True


def test_merkle_proof_wrong_sibling_fails() -> None:
    leaf = _sha256_hex("my_receipt")
    wrong_sibling = _sha256_hex("wrong_data")
    # Build correct root with a different sibling
    correct_sibling = _sha256_hex("correct_sibling")
    if leaf <= correct_sibling:
        root = _sha256_hex(leaf + correct_sibling)
    else:
        root = _sha256_hex(correct_sibling + leaf)

    assert _verify_merkle_proof(leaf, [wrong_sibling], root) is False


# ---------------------------------------------------------------------------
# JSONL parsing
# ---------------------------------------------------------------------------


def test_parse_receipts_jsonl_valid() -> None:
    receipt_obj = {
        "alg": "ES256",
        "sig": "abc123",
        "vendor_did": "did:web:vendor.example.com",
        "ts": 1234567890,
        "cap": "urn:stoa:cap:hubspot.contacts.create@2.3.1",
        "input_hash": "sha256:0xaa",
        "output_hash": "sha256:0xbb",
        "merkle_root": "sha256:0xcc",
        "merkle_proof": [],
    }
    jsonl = json.dumps(receipt_obj) + "\n"
    receipts = parse_receipts_jsonl(jsonl)
    assert len(receipts) == 1
    assert receipts[0].cap == "urn:stoa:cap:hubspot.contacts.create@2.3.1"


def test_parse_receipts_jsonl_skips_bad_lines() -> None:
    good = json.dumps(
        {
            "alg": "ES256",
            "sig": "s",
            "vendor_did": "did:web:v.com",
            "ts": 1,
            "cap": "urn:stoa:cap:test@1.0.0",
            "input_hash": "x",
            "output_hash": "y",
            "merkle_root": "z",
            "merkle_proof": [],
        }
    )
    bad = "this is not json"
    comment = "# this is a comment"
    receipts = parse_receipts_jsonl(f"{good}\n{bad}\n{comment}\n")
    assert len(receipts) == 1


def test_parse_receipts_jsonl_empty() -> None:
    receipts = parse_receipts_jsonl("")
    assert receipts == []


# ---------------------------------------------------------------------------
# parse_foundation_root
# ---------------------------------------------------------------------------


def test_parse_foundation_root_from_json() -> None:
    raw = json.dumps(
        {
            "date": "2026-05-10",
            "root": "sha256:0xdeadbeef",
            "sig": "some-jws",
            "algorithm": "ES256",
        }
    )
    root = parse_foundation_root(raw)
    assert root.date == "2026-05-10"
    assert root.root == "sha256:0xdeadbeef"
    assert root.algorithm == "ES256"


def test_parse_foundation_root_from_plain_hex() -> None:
    raw = "sha256:0xabcdef"
    root = parse_foundation_root(raw)
    assert root.root == "sha256:0xabcdef"
    assert root.date == "unknown"


# ---------------------------------------------------------------------------
# verify_sync integration (skip-sig + skip-merkle)
# ---------------------------------------------------------------------------


def test_verify_sync_skip_all_checks() -> None:
    receipt = _make_test_receipt()
    result = verify_sync(
        [receipt],
        skip_signature_verification=True,
        skip_merkle_verification=True,
    )
    assert result.valid == 1
    assert result.invalid == 0


def test_verify_sync_multiple_receipts() -> None:
    receipts = [_make_test_receipt(), _make_test_receipt()]
    result = verify_sync(
        receipts,
        skip_signature_verification=True,
        skip_merkle_verification=True,
    )
    assert result.valid == 2
    assert len(result.details) == 2
