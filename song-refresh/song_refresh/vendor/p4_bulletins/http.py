"""Polite HTTP client: per-host rate limit, retries, fetch_log.csv, raw-file manifest."""
from __future__ import annotations

import csv
import fcntl
import hashlib
import threading
import time
from datetime import date, datetime
from pathlib import Path
from urllib.parse import urlparse

import requests

from .common import FETCH_LOG_FIELDS, USER_AGENT, derived_dir, iso, now_vn, raw_dir

MIN_INTERVAL_S = 1.2  # >= 1 s between requests to the same host
TIMEOUT_S = 60
MANIFEST_FIELDS = ["file", "url", "date", "bytes", "sha256", "fetched_at"]


def fetch_log_path() -> Path:
    return derived_dir() / "fetch_log.csv"


def _locked_append(path: Path, fields: list[str], row: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a+", newline="", encoding="utf-8") as f:
        fcntl.flock(f, fcntl.LOCK_EX)
        try:
            f.seek(0, 2)
            w = csv.DictWriter(f, fieldnames=fields, extrasaction="ignore")
            if f.tell() == 0:
                w.writeheader()
            w.writerow(row)
            f.flush()
        finally:
            fcntl.flock(f, fcntl.LOCK_UN)


def log_fetch(source: str, url: str, bdate: date | str | None, status: str | int, nbytes: int) -> None:
    _locked_append(fetch_log_path(), FETCH_LOG_FIELDS, {
        "source": source, "url": url,
        "date": bdate.isoformat() if isinstance(bdate, date) else (bdate or ""),
        "status": str(status), "bytes": nbytes, "fetched_at": iso(now_vn()),
    })


def load_fetch_history() -> dict[str, list[dict]]:
    """url -> list of fetch_log rows (chronological)."""
    p = fetch_log_path()
    out: dict[str, list[dict]] = {}
    if not p.exists():
        return out
    with p.open(newline="", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            out.setdefault(r["url"], []).append(r)
    return out


def known_missing(history: dict[str, list[dict]], url: str, bdate: date, grace_days: int = 7) -> bool:
    """True if `url` already returned 404 at a time >= bdate + grace_days (so it will not appear any more)."""
    for r in history.get(url, []):
        if r["status"] in ("404", "410", "notpdf"):
            try:
                fetched = datetime.fromisoformat(r["fetched_at"]).date()
            except ValueError:
                continue
            if (fetched - bdate).days >= grace_days:
                return True
    return False


class Manifest:
    """Per-source manifest of archived raw files: raw/bulletins/<source>/manifest.csv."""

    def __init__(self, source: str):
        self.source = source
        self.path = raw_dir(source) / "manifest.csv"
        self.rows: dict[str, dict] = {}
        if self.path.exists():
            with self.path.open(newline="", encoding="utf-8") as f:
                for r in csv.DictReader(f):
                    self.rows[r["url"]] = r

    def has_url(self, url: str) -> bool:
        r = self.rows.get(url)
        return bool(r) and (raw_dir(self.source) / r["file"]).exists()

    def has_date(self, d: date) -> bool:
        ds = d.isoformat()
        return any(r["date"] == ds and (raw_dir(self.source) / r["file"]).exists() for r in self.rows.values())

    def add(self, rel_file: str, url: str, bdate: date | None, data: bytes) -> None:
        row = {
            "file": rel_file, "url": url, "date": bdate.isoformat() if bdate else "",
            "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest(), "fetched_at": iso(now_vn()),
        }
        self.rows[url] = row
        _locked_append(self.path, MANIFEST_FIELDS, row)

    def url_for_file(self) -> dict[str, dict]:
        return {r["file"]: r for r in self.rows.values()}


class PoliteSession:
    def __init__(self, min_interval: float = MIN_INTERVAL_S):
        self.s = requests.Session()
        self.s.headers.update({"User-Agent": USER_AGENT, "Accept-Language": "vi,en;q=0.5"})
        self.min_interval = min_interval
        self._last: dict[str, float] = {}
        self._lock = threading.Lock()
        self.n_requests = 0

    def _wait(self, host: str) -> None:
        with self._lock:
            last = self._last.get(host, 0.0)
            delay = self.min_interval - (time.monotonic() - last)
            if delay > 0:
                time.sleep(delay)
            self._last[host] = time.monotonic()

    def get(self, url: str, retries: int = 2) -> tuple[int | str, bytes]:
        """GET with retries on network errors / 5xx. Returns (status, body)."""
        host = urlparse(url).netloc
        for attempt in range(retries + 1):
            self._wait(host)
            self.n_requests += 1
            try:
                r = self.s.get(url, timeout=TIMEOUT_S, allow_redirects=True)
            except requests.RequestException as e:
                status, body = f"error:{type(e).__name__}", b""
            else:
                status, body = r.status_code, r.content
                if status < 500:
                    return status, body
            if attempt < retries:
                time.sleep(3 * (attempt + 1))
        return status, body


def fetch_pdf(session: PoliteSession, manifest: Manifest, source: str, url: str, bdate: date | None,
              rel_file: str) -> str:
    """Download `url` to raw/bulletins/<source>/<rel_file> unless already archived.

    Returns 'skip' | 'ok' | '404' | other status string. Every network attempt is logged.
    """
    if manifest.has_url(url):
        return "skip"
    status, body = session.get(url)
    if status == 200 and not body.startswith(b"%PDF"):
        status = "notpdf"
    log_fetch(source, url, bdate, status, len(body))
    if status != 200:
        return str(status)
    dest = raw_dir(source) / rel_file
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(body)
    manifest.add(rel_file, url, bdate, body)
    return "ok"
