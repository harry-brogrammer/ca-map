"""Official KTTV bulletins: committed recent rows + a best-effort fetch of new bulletins (vendored p4).

The fetch is polite (p4's User-Agent and >= 1.2 s between requests to one host) and, unlike the source
p4 run, also honours robots.txt. It never raises: network trouble only means "no new bulletins". Two
safety nets keep a CI job short when a host is unreachable from the runner: a host that fails twice in a
row is skipped for the rest of the run, and the whole fetch stops at a wall-clock budget.

Rows are merged with data/observations.csv and data/salinity_forecast.csv exactly the way p4's build()
de-duplicates and sorts them.
"""
from __future__ import annotations

import csv
import json
import os
import shutil
import threading
import time
import urllib.robotparser
from datetime import date, timedelta
from pathlib import Path
from urllib.parse import urlparse

OBS_KEY = ("source", "station", "date", "kind", "value_cm", "time", "issued_at")
OBS_FIELDS = ["source", "station", "date", "kind", "value_cm", "time", "datum", "issued_at", "source_url"]
SAL_FC_FIELDS = ["source", "station", "period_start", "period_end", "salinity_max_permille", "issued_at", "source_url"]


def read_csv(p: Path) -> list[dict]:
    if not p.exists():
        return []
    with p.open(encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def write_csv(p: Path, fields: list[str], rows: list[dict]) -> None:
    """Same dialect as p4_bulletins.common.write_csv."""
    p.parent.mkdir(parents=True, exist_ok=True)
    with p.open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=fields, extrasaction="ignore")
        w.writeheader()
        for r in rows:
            w.writerow(r)


def merge_observations(old: list[dict], new: list[dict]) -> tuple[list[dict], int]:
    """Union, de-duplicated and sorted as p4_bulletins.build.build(). Returns (rows, number of new rows)."""
    seen, uniq, added = set(), [], 0
    n_old = len(old)
    for i, r in enumerate(old + new):
        k = tuple(str(r.get(f, "")) for f in OBS_KEY)
        if k in seen:
            continue
        seen.add(k)
        uniq.append(r)
        if i >= n_old:
            added += 1
    uniq.sort(key=lambda r: (r["source"], r["station"], r["date"], r["kind"], r["issued_at"], r["time"]))
    return uniq, added


def merge_salinity_forecast(old: list[dict], new: list[dict]) -> tuple[list[dict], int]:
    """As p4 build(): unique rows (by their full content), sorted by station, period_start, issued_at."""
    keyed = {}
    for r in old:
        keyed[json.dumps(r, sort_keys=True)] = r
    n0 = len(keyed)
    for r in new:
        keyed[json.dumps(r, sort_keys=True)] = r
    rows = sorted(keyed.values(), key=lambda r: (r["station"], r["period_start"], r["issued_at"]))
    return rows, len(keyed) - n0


# ------------------------------------------------------------------------------------------ fetch

def _polite_session_class():
    from p4_bulletins import http as p4http

    class BudgetedRobotsSession(p4http.PoliteSession):
        """p4 PoliteSession + robots.txt, a per-host circuit breaker and a global deadline."""

        def __init__(self, deadline: float, timeout_s: float = 25.0, max_host_failures: int = 2):
            super().__init__()
            self.deadline = deadline
            self.timeout_s = timeout_s
            self.max_host_failures = max_host_failures
            self.robots: dict = {}
            self.fail: dict = {}
            self.dead: set = set()
            self.events: list = []
            self._rlock = threading.Lock()

        def _robots_ok(self, url: str) -> bool:
            u = urlparse(url)
            host = f"{u.scheme}://{u.netloc}"
            with self._rlock:
                if host not in self.robots:
                    rp = None
                    self._wait(u.netloc)
                    try:
                        r = self.s.get(host + "/robots.txt", timeout=self.timeout_s)
                        if r.status_code == 200:
                            rp = urllib.robotparser.RobotFileParser()
                            rp.parse(r.text.splitlines())
                        elif r.status_code in (401, 403):
                            rp = urllib.robotparser.RobotFileParser()
                            rp.disallow_all = True
                        self.events.append(("robots", host, r.status_code))
                    except Exception as e:  # unreachable host: the GETs below will find out
                        self.events.append(("robots", host, type(e).__name__))
                    self.robots[host] = rp
                rp = self.robots[host]
            return rp is None or rp.can_fetch(self.s.headers.get("User-Agent", "*"), url)

        def get(self, url: str, retries: int = 1):
            host = urlparse(url).netloc
            if time.monotonic() > self.deadline:
                return "error:Budget", b""
            if host in self.dead:
                return "error:HostDown", b""
            if not self._robots_ok(url):
                self.events.append(("robots_disallow", url, ""))
                return "error:RobotsDisallow", b""
            import requests
            status, body = "error:none", b""
            for attempt in range(retries + 1):
                if time.monotonic() > self.deadline:
                    return "error:Budget", b""
                self._wait(host)
                self.n_requests += 1
                try:
                    r = self.s.get(url, timeout=self.timeout_s, allow_redirects=True)
                except requests.RequestException as e:
                    status, body = f"error:{type(e).__name__}", b""
                else:
                    status, body = r.status_code, r.content
                    self.fail[host] = 0
                    if status < 500:
                        return status, body
                if attempt < retries:
                    time.sleep(2)
            if isinstance(status, str):
                with self._rlock:
                    self.fail[host] = self.fail.get(host, 0) + 1
                    if self.fail[host] >= self.max_host_failures:
                        self.dead.add(host)
                        self.events.append(("host_down", host, status))
            return status, body

    return BudgetedRobotsSession


def fetch_and_parse(work: Path, since: date, until: date, budget_s: float, log=print) -> dict:
    """Fetch bulletins dated [since, until] into `work` (fresh p4 data root) and parse them.

    Returns {"observations": rows, "salinity_forecast": rows, "fetch": per-source results, ...}.
    Never raises (errors are reported in the result)."""
    out = {"observations": [], "salinity_forecast": [], "fetch": {}, "events": [], "error": None,
           "requests": 0, "seconds": 0}
    t0 = time.monotonic()
    os.environ["P4_DATA_ROOT"] = str(work)
    # same host grouping as p4_bulletins/run.py HOST_GROUPS (run.py itself is not vendored): hosts are
    # fetched in parallel, the sources of one host one after the other
    groups = [["kttv_tthv", "kttv_tvhn", "kttv_xman"], ["agia_tvhn"], ["kttvnb"]]
    try:
        from p4_bulletins.fetchers import SOURCES, fetch_kttvnb, fetch_patterned
        from p4_bulletins.http import load_fetch_history

        Session = _polite_session_class()
        session = Session(deadline=t0 + budget_s)
        history = load_fetch_history()
        lock = threading.Lock()

        def do(src: str) -> None:
            t = time.monotonic()
            try:
                if src == "kttvnb":
                    r = fetch_kttvnb(since, until, session, history, log=lambda m: None)
                else:
                    r = fetch_patterned(src, since, until, session, history, False, log=lambda m: None)
            except Exception as e:  # keep the other sources going
                r = {"exception": repr(e)}
            r["seconds"] = round(time.monotonic() - t)
            with lock:
                out["fetch"][src] = r
                log(f"  [{src}] {r}")

        threads = [threading.Thread(target=lambda g=g: [do(s) for s in g if s in SOURCES], daemon=True)
                   for g in groups]
        for t in threads:
            t.start()
        for t in threads:
            t.join(max(0.0, t0 + budget_s + 30 - time.monotonic()))
        if any(t.is_alive() for t in threads):
            out["error"] = f"fetch did not finish within the {budget_s:.0f} s budget"
        out["events"] = session.events
        out["requests"] = session.n_requests
        # parse what was archived (fresh data root: only the files fetched in this run)
        from p4_bulletins.build import build
        build(reparse=True, verbose=False)
        der = work / "derived" / "bulletins"
        out["observations"] = read_csv(der / "observations.csv")
        out["salinity_forecast"] = read_csv(der / "salinity_forecast.csv")
        out["parse_errors"] = len(read_csv(der / "parse_errors.csv"))
    except Exception as e:  # never fail the refresh because of the network or a parser
        out["error"] = f"{type(e).__name__}: {e}"
    out["seconds"] = round(time.monotonic() - t0)
    return out


def files_fetched(work: Path) -> int:
    n = 0
    raw = work / "raw" / "bulletins"
    if raw.exists():
        n = sum(1 for p in raw.rglob("*.pdf"))
    return n


def has_pdftotext() -> bool:
    return bool(shutil.which("pdftotext"))
