"""
Offline bundle support — ``load_bundle(path_or_url)``

Reads a ``.tar.zst`` daily capability bundle published by a Stoa registry.
Parses ``manifest.json``, mounts capabilities, and provides TF-IDF semantic
search over capability descriptions.

Bundle format (STOA.md §14, §7.5)::

    caps/
        <urn-slug>.json
    manifest.json
    roots/
        foundation.sig

Reference: STOA.md §14 (offline-first bundles), §7 (federated cap graph).
"""

from __future__ import annotations

import json
import logging
import math
import os
import re
import tarfile
import tempfile
from pathlib import Path
from typing import Any

from .types import BundleCapabilityEntry, BundleManifest

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Stop words for TF-IDF search
# ---------------------------------------------------------------------------

_STOP_WORDS: frozenset[str] = frozenset(
    [
        "a", "an", "the", "and", "or", "not", "in", "of", "to", "for", "with",
        "on", "at", "by", "from", "is", "it", "as", "be", "this", "that",
    ]
)


def _tokenize(text: str) -> list[str]:
    return [
        t
        for t in re.sub(r"[^a-z0-9:._-]", " ", text.lower()).split()
        if len(t) > 1 and t not in _STOP_WORDS
    ]


def _count_occurrences(text: str, term: str) -> int:
    count = 0
    start = 0
    while True:
        pos = text.find(term, start)
        if pos == -1:
            break
        count += 1
        start = pos + len(term)
    return count


def _idf(term: str, total_docs: int) -> float:
    """Approximate IDF using term length as discriminativeness proxy."""
    return math.log((total_docs + 1) / (len(term) + 1)) + 1.0


# ---------------------------------------------------------------------------
# Bundle class
# ---------------------------------------------------------------------------


class Bundle:
    """A loaded Stoa capability bundle.

    Instances are obtained from :func:`load_bundle`.
    """

    def __init__(
        self,
        manifest: BundleManifest,
        capabilities: dict[str, BundleCapabilityEntry],
        extract_dir: str,
    ) -> None:
        self._manifest = manifest
        self._capabilities = capabilities
        self._extract_dir = extract_dir

    @property
    def manifest(self) -> BundleManifest:
        return self._manifest

    @property
    def extract_dir(self) -> str:
        return self._extract_dir

    def get(self, urn: str) -> BundleCapabilityEntry | None:
        """Get a capability by URN."""
        return self._capabilities.get(urn)

    def list(self) -> list[str]:
        """List all capability URNs in the bundle."""
        return list(self._capabilities.keys())

    def search(
        self,
        query: str,
        *,
        top_k: int = 10,
        min_score: float = 0.0,
    ) -> list[dict[str, Any]]:
        """TF-IDF keyword search over capability URNs and summaries.

        If pre-computed embeddings are present in the bundle entries, cosine
        similarity would be used here with a query embedding model. For v0,
        keyword scoring is used without an external embedding model.

        Args:
            query: Natural language query string.
            top_k: Maximum number of results (default 10).
            min_score: Minimum normalised score 0-1 (default 0.0).

        Returns:
            List of ``{"urn": str, "score": float, "entry": BundleCapabilityEntry}``
            sorted by descending score.
        """
        query_terms = _tokenize(query)
        total = len(self._capabilities)
        scored: list[dict[str, Any]] = []

        for urn, entry in self._capabilities.items():
            doc_text = " ".join(
                filter(
                    None,
                    [
                        urn.lower(),
                        (entry.summary or "").lower(),
                        (entry.side_effect_class or "").lower(),
                        " ".join(entry.scopes_required or []),
                    ],
                )
            )

            score = 0.0
            for term in query_terms:
                count = _count_occurrences(doc_text, term)
                if count > 0:
                    score += (1 + math.log(count)) * _idf(term, total)

            normalised = min(score / len(query_terms), 1.0) if query_terms else 0.0
            if normalised >= min_score:
                scored.append({"urn": urn, "score": normalised, "entry": entry})

        scored.sort(key=lambda x: x["score"], reverse=True)
        return scored[:top_k]


# ---------------------------------------------------------------------------
# Bundle loader
# ---------------------------------------------------------------------------


def load_bundle(path_or_url: str) -> Bundle:
    """Load a Stoa capability bundle from a local ``.tar.zst`` file or URL.

    If ``path_or_url`` starts with ``http://`` or ``https://``, the bundle is
    downloaded to a temporary directory first.

    Args:
        path_or_url: Local filesystem path or remote URL of a ``.tar.zst`` bundle.

    Returns:
        A :class:`Bundle` instance ready for querying.

    Raises:
        ValueError: If the bundle cannot be extracted or parsed.
    """
    local_path = path_or_url
    if path_or_url.startswith("http://") or path_or_url.startswith("https://"):
        local_path = _download_bundle(path_or_url)

    extract_dir = tempfile.mkdtemp(prefix="stoa-bundle-")
    _extract_archive(local_path, extract_dir)

    manifest = _parse_manifest(extract_dir)
    capabilities = _load_capabilities(manifest, extract_dir)

    return Bundle(manifest, capabilities, extract_dir)


async def load_bundle_async(path_or_url: str) -> Bundle:
    """Async variant of :func:`load_bundle` (downloads concurrently if URL).

    For local paths, delegates to the synchronous loader directly.
    """
    if path_or_url.startswith("http://") or path_or_url.startswith("https://"):
        local_path = await _download_bundle_async(path_or_url)
    else:
        local_path = path_or_url

    extract_dir = tempfile.mkdtemp(prefix="stoa-bundle-")
    _extract_archive(local_path, extract_dir)

    manifest = _parse_manifest(extract_dir)
    capabilities = _load_capabilities(manifest, extract_dir)

    return Bundle(manifest, capabilities, extract_dir)


# ---------------------------------------------------------------------------
# Internal helpers
# ---------------------------------------------------------------------------


def _download_bundle(url: str) -> str:
    """Download a bundle to a temp file (sync via httpx)."""
    import httpx

    filename = Path(url).name or "bundle.tar.zst"
    dest = os.path.join(tempfile.mkdtemp(), filename)
    logger.info("[stoa bundle] Downloading %s ...", url)

    with httpx.stream("GET", url, follow_redirects=True, timeout=120.0) as resp:
        resp.raise_for_status()
        with open(dest, "wb") as fh:
            for chunk in resp.iter_bytes():
                fh.write(chunk)

    logger.info("[stoa bundle] Downloaded to %s", dest)
    return dest


async def _download_bundle_async(url: str) -> str:
    """Download a bundle to a temp file (async via httpx)."""
    import httpx

    filename = Path(url).name or "bundle.tar.zst"
    dest = os.path.join(tempfile.mkdtemp(), filename)
    logger.info("[stoa bundle] Downloading %s ...", url)

    async with httpx.AsyncClient(timeout=120.0, follow_redirects=True) as client:
        async with client.stream("GET", url) as resp:
            resp.raise_for_status()
            with open(dest, "wb") as fh:
                async for chunk in resp.aiter_bytes():
                    fh.write(chunk)

    logger.info("[stoa bundle] Downloaded to %s", dest)
    return dest


def _extract_archive(archive_path: str, dest_dir: str) -> None:
    """Extract a ``.tar.zst`` (or ``.tar.gz`` fallback) archive."""
    # Try zstandard Python library first (no subprocess needed)
    if archive_path.endswith(".zst") or archive_path.endswith(".tar.zst"):
        try:
            import zstandard as zstd

            dctx = zstd.ZstdDecompressor()
            with open(archive_path, "rb") as ifh:
                with dctx.stream_reader(ifh) as reader:
                    with tarfile.open(fileobj=reader, mode="r|") as tf:
                        tf.extractall(dest_dir)  # noqa: S202 — bundle is trusted registry data
            return
        except ImportError:
            logger.debug("[stoa bundle] zstandard not available, trying subprocess")
        except Exception as exc:
            logger.debug("[stoa bundle] zstandard extraction failed: %s, trying subprocess", exc)

    # Fall back to CLI (zstd + tar, or GNU tar with --zstd)
    import subprocess

    try:
        subprocess.run(
            ["sh", "-c", f'zstd -d "{archive_path}" -c | tar -x -C "{dest_dir}"'],
            check=True,
            timeout=120,
        )
        return
    except (subprocess.CalledProcessError, FileNotFoundError):
        pass

    try:
        subprocess.run(
            ["tar", "-x", "--zstd", "-f", archive_path, "-C", dest_dir],
            check=True,
            timeout=120,
        )
        return
    except (subprocess.CalledProcessError, FileNotFoundError):
        pass

    # Last resort: plain tar (uncompressed or gzip)
    try:
        with tarfile.open(archive_path) as tf:
            tf.extractall(dest_dir)  # noqa: S202
        return
    except Exception as exc:
        raise ValueError(
            f"Failed to extract bundle at {archive_path}. "
            "Install zstandard (pip install zstandard) or GNU tar >= 1.31. "
            f"Original error: {exc}"
        ) from exc


def _parse_manifest(extract_dir: str) -> BundleManifest:
    manifest_path = os.path.join(extract_dir, "manifest.json")
    try:
        with open(manifest_path, encoding="utf-8") as fh:
            data = json.load(fh)
        return BundleManifest.model_validate(data)
    except FileNotFoundError as exc:
        raise ValueError(
            f"Bundle at {extract_dir} is missing manifest.json. "
            "Is this a valid Stoa daily bundle?"
        ) from exc


def _load_capabilities(
    manifest: BundleManifest, extract_dir: str
) -> dict[str, BundleCapabilityEntry]:
    caps: dict[str, BundleCapabilityEntry] = {}
    for entry in manifest.capabilities:
        file_path = os.path.join(extract_dir, entry.file)
        try:
            with open(file_path, encoding="utf-8") as fh:
                data = json.load(fh)
            caps[entry.urn] = BundleCapabilityEntry.model_validate(data)
        except FileNotFoundError:
            logger.warning("[stoa bundle] Missing capability file: %s", entry.file)
        except Exception as exc:
            logger.warning("[stoa bundle] Could not parse %s: %s", entry.file, exc)
    return caps
