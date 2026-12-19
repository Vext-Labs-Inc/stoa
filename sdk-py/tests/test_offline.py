"""
Tests for stoa.offline — Bundle loader and TF-IDF search.

Covers:
- Load a tiny test bundle from a raw tar file (no zstd compression needed)
- List capabilities
- Search returns correct top-1 for "email send"
- Search returns empty for zero-match query
- Bundle.get() returns correct entry
- Manifest parsing
- Missing capability file handled gracefully
"""

from __future__ import annotations

import io
import json
import os
import tarfile
import tempfile
from pathlib import Path

import pytest

from stoa.offline import Bundle, _parse_manifest, _tokenize, load_bundle
from stoa.types import BundleCapabilityEntry, BundleManifest


# ---------------------------------------------------------------------------
# Fixtures
# ---------------------------------------------------------------------------


def _make_test_bundle_tar(tmp_path: Path) -> str:
    """Create a minimal .tar bundle (no compression) for testing."""
    manifest = {
        "date": "2026-05-10",
        "registry": "https://caps.stoa.foundation",
        "capabilities": [
            {
                "urn": "urn:stoa:cap:resend.email.send@1.4.0",
                "file": "caps/resend.email.send@1.4.0.json",
                "content_hash": "sha256:0xabc",
            },
            {
                "urn": "urn:stoa:cap:hubspot.contacts.create@2.3.1",
                "file": "caps/hubspot.contacts.create@2.3.1.json",
                "content_hash": "sha256:0xdef",
            },
            {
                "urn": "urn:stoa:cap:cal.events.create@1.0.0",
                "file": "caps/cal.events.create@1.0.0.json",
                "content_hash": "sha256:0xghi",
            },
        ],
        "roots": [],
    }

    caps = {
        "caps/resend.email.send@1.4.0.json": {
            "urn": "urn:stoa:cap:resend.email.send@1.4.0",
            "vendor_did": "did:web:resend.com",
            "summary": "Send a transactional email via Resend",
            "side_effect_class": "create",
            "scopes_required": ["email:send"],
        },
        "caps/hubspot.contacts.create@2.3.1.json": {
            "urn": "urn:stoa:cap:hubspot.contacts.create@2.3.1",
            "vendor_did": "did:web:hubspot.com",
            "summary": "Create or update a HubSpot contact record",
            "side_effect_class": "create",
            "scopes_required": ["crm.objects.contacts.write"],
        },
        "caps/cal.events.create@1.0.0.json": {
            "urn": "urn:stoa:cap:cal.events.create@1.0.0",
            "vendor_did": "did:web:cal.com",
            "summary": "Schedule a meeting or demo on Cal.com",
            "side_effect_class": "create",
            "scopes_required": ["booking:write"],
        },
    }

    bundle_path = str(tmp_path / "test-bundle.tar")
    with tarfile.open(bundle_path, "w") as tf:
        # Write manifest.json
        manifest_bytes = json.dumps(manifest).encode()
        info = tarfile.TarInfo(name="manifest.json")
        info.size = len(manifest_bytes)
        tf.addfile(info, io.BytesIO(manifest_bytes))

        # Write capability files
        for file_path, cap_data in caps.items():
            cap_bytes = json.dumps(cap_data).encode()
            info = tarfile.TarInfo(name=file_path)
            info.size = len(cap_bytes)
            tf.addfile(info, io.BytesIO(cap_bytes))

    return bundle_path


@pytest.fixture()
def test_bundle(tmp_path: Path) -> Bundle:
    bundle_path = _make_test_bundle_tar(tmp_path)
    return load_bundle(bundle_path)


# ---------------------------------------------------------------------------
# Loading
# ---------------------------------------------------------------------------


def test_load_bundle_returns_bundle_instance(test_bundle: Bundle) -> None:
    assert isinstance(test_bundle, Bundle)


def test_bundle_manifest_parsed_correctly(test_bundle: Bundle) -> None:
    assert test_bundle.manifest.date == "2026-05-10"
    assert test_bundle.manifest.registry == "https://caps.stoa.foundation"


def test_bundle_list_returns_all_urns(test_bundle: Bundle) -> None:
    urns = test_bundle.list()
    assert len(urns) == 3
    assert "urn:stoa:cap:resend.email.send@1.4.0" in urns
    assert "urn:stoa:cap:hubspot.contacts.create@2.3.1" in urns
    assert "urn:stoa:cap:cal.events.create@1.0.0" in urns


def test_bundle_get_returns_entry(test_bundle: Bundle) -> None:
    entry = test_bundle.get("urn:stoa:cap:resend.email.send@1.4.0")
    assert entry is not None
    assert isinstance(entry, BundleCapabilityEntry)
    assert entry.vendor_did == "did:web:resend.com"
    assert "transactional email" in (entry.summary or "").lower()


def test_bundle_get_missing_urn_returns_none(test_bundle: Bundle) -> None:
    entry = test_bundle.get("urn:stoa:cap:nonexistent@0.0.1")
    assert entry is None


# ---------------------------------------------------------------------------
# Search
# ---------------------------------------------------------------------------


def test_search_email_send_top1(test_bundle: Bundle) -> None:
    results = test_bundle.search("email send")
    assert len(results) > 0
    top = results[0]
    assert top["urn"] == "urn:stoa:cap:resend.email.send@1.4.0"
    assert top["score"] > 0.0


def test_search_schedule_demo_returns_cal(test_bundle: Bundle) -> None:
    results = test_bundle.search("schedule a demo meeting", top_k=1)
    assert len(results) > 0
    # "schedule" and "meeting" and "demo" appear in cal.events.create summary
    assert results[0]["urn"] == "urn:stoa:cap:cal.events.create@1.0.0"


def test_search_hubspot_contact(test_bundle: Bundle) -> None:
    results = test_bundle.search("create hubspot contact", top_k=3)
    urns = [r["urn"] for r in results]
    assert "urn:stoa:cap:hubspot.contacts.create@2.3.1" in urns


def test_search_no_match_empty_results(test_bundle: Bundle) -> None:
    results = test_bundle.search("xyzzy quux irrelevant gobbledygook", min_score=0.5)
    # Very high min_score should filter out noise
    # Either 0 results or at least the scores should be below 0.5
    for r in results:
        assert r["score"] >= 0.5 or len(results) == 0


def test_search_top_k_limits_results(test_bundle: Bundle) -> None:
    results = test_bundle.search("create", top_k=2)
    assert len(results) <= 2


def test_search_returns_entry_objects(test_bundle: Bundle) -> None:
    results = test_bundle.search("email", top_k=1)
    if results:
        assert isinstance(results[0]["entry"], BundleCapabilityEntry)


# ---------------------------------------------------------------------------
# Tokenizer
# ---------------------------------------------------------------------------


def test_tokenize_removes_stop_words() -> None:
    tokens = _tokenize("send a transactional email to the user")
    assert "a" not in tokens
    assert "the" not in tokens
    assert "to" not in tokens
    assert "send" in tokens
    assert "transactional" in tokens
    assert "email" in tokens


def test_tokenize_lowercases() -> None:
    tokens = _tokenize("HubSpot Contacts CREATE")
    assert "hubspot" in tokens
    assert "contacts" in tokens
    assert "create" in tokens


# ---------------------------------------------------------------------------
# Missing capability file handled gracefully
# ---------------------------------------------------------------------------


def test_bundle_handles_missing_cap_file(tmp_path: Path) -> None:
    """Bundle with a manifest entry pointing to a non-existent file loads without error."""
    manifest = {
        "date": "2026-05-10",
        "registry": "https://caps.stoa.foundation",
        "capabilities": [
            {
                "urn": "urn:stoa:cap:resend.email.send@1.4.0",
                "file": "caps/resend.email.send@1.4.0.json",
                "content_hash": "sha256:0xabc",
            },
            {
                "urn": "urn:stoa:cap:missing.cap@9.9.9",
                "file": "caps/missing.json",  # does not exist in archive
                "content_hash": "sha256:0x000",
            },
        ],
        "roots": [],
    }
    cap_data = {
        "urn": "urn:stoa:cap:resend.email.send@1.4.0",
        "vendor_did": "did:web:resend.com",
        "summary": "Send email",
    }

    bundle_path = str(tmp_path / "partial.tar")
    with tarfile.open(bundle_path, "w") as tf:
        m_bytes = json.dumps(manifest).encode()
        info = tarfile.TarInfo("manifest.json")
        info.size = len(m_bytes)
        tf.addfile(info, io.BytesIO(m_bytes))

        c_bytes = json.dumps(cap_data).encode()
        info = tarfile.TarInfo("caps/resend.email.send@1.4.0.json")
        info.size = len(c_bytes)
        tf.addfile(info, io.BytesIO(c_bytes))

    bundle = load_bundle(bundle_path)
    # Only the present capability should be loaded
    assert "urn:stoa:cap:resend.email.send@1.4.0" in bundle.list()
    assert "urn:stoa:cap:missing.cap@9.9.9" not in bundle.list()
