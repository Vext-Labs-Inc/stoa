"""
JWKS fetcher and cache for Stoa receipt signature verification.

Fetches a JWKS document from a Stoa Edge ``/.well-known/stoa-edge/keys.json``
or a standard ``/.well-known/jwks.json`` endpoint and caches the result.

Reference: STOA.md §8 (identity), §11 (receipts & audit).
"""

from __future__ import annotations

import logging
import time
from typing import Any

import httpx

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# In-process JWKS cache
# ---------------------------------------------------------------------------

_JWKS_CACHE: dict[str, dict[str, Any]] = {}
"""Cache mapping JWKS URL → parsed key dict (vendor_did → JWK)."""

_CACHE_FETCHED_AT: dict[str, float] = {}
"""Timestamps of last fetch per URL."""

_JWKS_CACHE_TTL_SEC: float = 300.0  # 5 minutes


# ---------------------------------------------------------------------------
# JWKS fetch
# ---------------------------------------------------------------------------


async def fetch_jwks(url: str) -> dict[str, Any]:
    """Fetch and cache a JWKS document.

    Returns a dict mapping ``vendor_did`` (or ``kid``) → JWK object.

    The result is cached for 5 minutes. Call :func:`clear_cache` to purge.

    Args:
        url: URL of the JWKS endpoint (e.g.
            ``https://tryvext.com/.well-known/stoa-edge/keys.json``).

    Returns:
        Dict of key-id / DID → JWK ``dict[str, Any]``.
    """
    now = time.monotonic()
    if url in _JWKS_CACHE and (now - _CACHE_FETCHED_AT.get(url, 0)) < _JWKS_CACHE_TTL_SEC:
        return _JWKS_CACHE[url]

    logger.debug("[stoa jwks] Fetching JWKS from %s", url)

    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.get(url)
        resp.raise_for_status()
        doc: dict[str, Any] = resp.json()

    keys = _parse_jwks(doc)
    _JWKS_CACHE[url] = keys
    _CACHE_FETCHED_AT[url] = now
    logger.debug("[stoa jwks] Cached %d keys from %s", len(keys), url)
    return keys


def fetch_jwks_sync(url: str) -> dict[str, Any]:
    """Synchronous variant of :func:`fetch_jwks`."""
    now = time.monotonic()
    if url in _JWKS_CACHE and (now - _CACHE_FETCHED_AT.get(url, 0)) < _JWKS_CACHE_TTL_SEC:
        return _JWKS_CACHE[url]

    logger.debug("[stoa jwks] Fetching JWKS from %s (sync)", url)

    with httpx.Client(timeout=15.0) as client:
        resp = client.get(url)
        resp.raise_for_status()
        doc: dict[str, Any] = resp.json()

    keys = _parse_jwks(doc)
    _JWKS_CACHE[url] = keys
    _CACHE_FETCHED_AT[url] = now
    return keys


def clear_cache() -> None:
    """Clear the in-process JWKS cache."""
    _JWKS_CACHE.clear()
    _CACHE_FETCHED_AT.clear()


# ---------------------------------------------------------------------------
# DID document resolution
# ---------------------------------------------------------------------------


async def resolve_did_web(did: str) -> dict[str, Any]:
    """Resolve a ``did:web`` DID to its DID document.

    Performs an HTTP GET to ``https://<host>/.well-known/did.json``.

    Args:
        did: A ``did:web:<host>`` string.

    Returns:
        The parsed DID document as a dict.

    Raises:
        ValueError: If the DID method is not ``did:web``.
        httpx.HTTPStatusError: If the DID document fetch fails.
    """
    if not did.startswith("did:web:"):
        raise ValueError(f"Unsupported DID method: {did!r}. Only did:web is supported.")
    host = did[len("did:web:"):]
    url = f"https://{host}/.well-known/did.json"

    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.get(url)
        resp.raise_for_status()
        return resp.json()


# ---------------------------------------------------------------------------
# Key extraction helpers
# ---------------------------------------------------------------------------


def _parse_jwks(doc: dict[str, Any]) -> dict[str, Any]:
    """Parse a JWKS document into a mapping of kid/vendor-did → JWK.

    Stoa JWKS documents may use ``kid`` as a vendor DID or a short key ID.
    We index by both ``kid`` and ``iss`` (issuer) when available.
    """
    result: dict[str, Any] = {}
    keys = doc.get("keys", [])
    if not isinstance(keys, list):
        return result

    for jwk in keys:
        if not isinstance(jwk, dict):
            continue
        kid = jwk.get("kid")
        iss = jwk.get("iss")
        if kid:
            result[kid] = jwk
        if iss and iss != kid:
            result[iss] = jwk
        # Also store by DID if kid looks like one
        if kid and kid.startswith("did:"):
            result[kid] = jwk

    # Stoa-specific: vendor_did field in the JWKS wrapper
    vendor_did = doc.get("vendor_did")
    if vendor_did and "keys" in doc and len(keys) == 1:
        result[vendor_did] = keys[0]

    return result


def get_first_ec_key(did_doc: dict[str, Any]) -> dict[str, Any] | None:
    """Extract the first EC public key JWK from a DID document.

    Args:
        did_doc: Parsed DID document dict.

    Returns:
        A JWK dict ``{"kty": "EC", "crv": "P-256", "x": ..., "y": ...}``
        or ``None`` if no EC key is found.
    """
    methods = did_doc.get("verificationMethod", [])
    for method in methods:
        jwk = method.get("publicKeyJwk")
        if isinstance(jwk, dict) and jwk.get("kty") == "EC":
            return jwk
    return None
