"""Parse every archived bulletin (with a per-file cache) into data/derived/bulletins/*.csv."""
from __future__ import annotations

import hashlib
from datetime import date
import json
from collections import Counter, defaultdict
from pathlib import Path

from . import parsers as P
from .common import OBS_FIELDS, Obs, derived_dir, pdftotext_layout, raw_dir, sanity_check, write_csv
from .fetchers import SOURCES
from .http import Manifest

PARSER_VERSION = "2026-12-15.17"
SAL_FC_FIELDS = ["source", "station", "period_start", "period_end", "salinity_max_permille", "issued_at", "source_url"]
ERR_FIELDS = ["source", "file", "source_url", "error"]


def parse_file(source: str, path: Path, url: str):
    """-> (rows: list[Obs], errors: list[str], extra_fc_rows: list[dict])"""
    fdate = P.date_from_filename(path.name)
    name = path.name.upper()
    if source == "agia_tvhn":
        words = P.pdf_words(path)
        header = " ".join(w["text"] for w in (words[0] if words else []))
        rows, errs = P.parse_agia_words(words, url, fdate, header)
        return rows, errs, []
    text = pdftotext_layout(path)
    if source == "kttv_tthv":
        return (*P.parse_kttv_tthv(text, url, fdate), [])
    if source == "kttv_tvhn":
        return (*P.parse_kttv_tvhn(text, url, fdate), [])
    if source == "kttv_xman":
        return P.parse_kttv_xman(text, url, fdate)
    if source == "kttvnb":
        if name.startswith("HCMC_TVHN"):
            return (*P.parse_hcmc_tvhn(text, url, fdate), [])
        if name.startswith("NABO_LULU"):
            return (*P.parse_nabo_lulu(text, url, fdate), [])
        if name.startswith(("HOCM_TBTC", "HOCM_CBTC")):
            return (*P.parse_hocm_tbtc(text, url, fdate), [])
        if name.startswith("HOCM_TVHN"):
            return (*P.parse_hocm_tvhn(text, url, fdate), [])
    raise P.ParseError(f"no parser for {source}/{path.name}")


def _cache_path(source: str, rel: str) -> Path:
    return derived_dir() / "cache" / source / (rel.replace("/", "__") + ".json")


def build(reparse: bool = False, sources: list[str] | None = None, verbose: bool = True) -> str:
    sources = sources or SOURCES
    all_rows: list[dict] = []
    fc_rows: list[dict] = []
    errors: list[dict] = []
    files_per_source: Counter = Counter()
    failed_per_source: Counter = Counter()
    for source in sources:
        man = Manifest(source)
        for rel, mrow in sorted(man.url_for_file().items()):
            path = raw_dir(source) / rel
            if not path.exists():
                continue
            files_per_source[source] += 1
            url = mrow["url"]
            sha = mrow.get("sha256") or hashlib.sha256(path.read_bytes()).hexdigest()
            cp = _cache_path(source, rel)
            cached = None
            if not reparse and cp.exists():
                try:
                    c = json.loads(cp.read_text(encoding="utf-8"))
                    if c.get("parser_version") == PARSER_VERSION and c.get("sha256") == sha:
                        cached = c
                except (OSError, ValueError):
                    cached = None
            if cached is None:
                try:
                    rows, errs, extra = parse_file(source, path, url)
                    fatal = ""
                except P.ParseError as e:
                    rows, errs, extra, fatal = [], [], [], str(e)
                except Exception as e:  # never let one bad PDF stop the build
                    rows, errs, extra, fatal = [], [], [], f"{type(e).__name__}: {e}"
                fdate = P.date_from_filename(path.name)
                if rows and fdate and not fatal:
                    idates = {r.issued_at[:10] for r in rows if r.issued_at}
                    off = [d for d in idates if abs((date.fromisoformat(d) - fdate).days) > 3]
                    if off:  # e.g. a January bulletin re-uploaded under a June URL: do not trust it
                        rows, fatal = [], f"content issue date {sorted(off)} does not match file date {fdate}"
                good, bad = [], []
                for o in rows:
                    why = sanity_check(o)
                    (bad if why else good).append((o, why))
                cached = {
                    "parser_version": PARSER_VERSION, "sha256": sha, "fatal": fatal,
                    "rows": [o.as_row() for o, _ in good],
                    "errors": errs + [f"sanity: {why} :: {o.station} {o.date} {o.kind} {o.value_cm}" for o, why in bad],
                    "extra": extra,
                }
                cp.parent.mkdir(parents=True, exist_ok=True)
                cp.write_text(json.dumps(cached, ensure_ascii=False), encoding="utf-8")
            if cached["fatal"]:
                failed_per_source[source] += 1
                errors.append({"source": source, "file": rel, "source_url": url, "error": "FATAL " + cached["fatal"]})
            for e in cached["errors"]:
                errors.append({"source": source, "file": rel, "source_url": url, "error": e})
            all_rows += cached["rows"]
            fc_rows += cached.get("extra", [])

    # de-duplicate (same bulletin parsed twice, or identical files under two URLs)
    seen, uniq = set(), []
    for r in all_rows:
        k = (r["source"], r["station"], r["date"], r["kind"], str(r["value_cm"]), r["time"], r["issued_at"])
        if k in seen:
            continue
        seen.add(k)
        uniq.append(r)
    uniq.sort(key=lambda r: (r["source"], r["station"], r["date"], r["kind"], r["issued_at"], r["time"]))
    out = derived_dir()
    write_csv(out / "observations.csv", OBS_FIELDS, uniq)
    write_csv(out / "salinity_forecast.csv", SAL_FC_FIELDS,
              sorted({json.dumps(r, sort_keys=True): r for r in fc_rows}.values(),
                     key=lambda r: (r["station"], r["period_start"], r["issued_at"])))
    write_csv(out / "parse_errors.csv", ERR_FIELDS, errors)
    summary = summarize(uniq, files_per_source, failed_per_source)
    (out / "summary.json").write_text(json.dumps(summary, ensure_ascii=False, indent=1), encoding="utf-8")
    return format_summary(summary)


def summarize(rows: list[dict], files: Counter, failed: Counter) -> dict:
    by_src: dict = defaultdict(lambda: {"rows": 0, "stations": Counter(), "dates": set(), "issued": set()})
    for r in rows:
        s = by_src[r["source"]]
        s["rows"] += 1
        s["stations"][r["station"]] += 1
        s["dates"].add(r["date"])
        s["issued"].add(r["issued_at"][:10])
    out = {"files": dict(files), "files_failed": dict(failed), "sources": {}}
    for src, s in sorted(by_src.items()):
        out["sources"][src] = {
            "rows": s["rows"], "bulletins": len(s["issued"]),
            "issued_first": min(s["issued"]) if s["issued"] else "", "issued_last": max(s["issued"]) if s["issued"] else "",
            "stations": dict(sorted(s["stations"].items())),
        }
    obs_kinds = Counter((r["station"], r["kind"]) for r in rows if r["kind"].startswith("obs_") or r["kind"].startswith("salinity"))
    per_station: dict = defaultdict(dict)
    for (st, k), n in obs_kinds.items():
        per_station[st][k] = n
    out["observed_rows_per_station"] = dict(sorted(per_station.items()))
    return out


def format_summary(s: dict) -> str:
    lines = ["observations.csv summary:"]
    lines.append(f"  archived files per fetcher: {s['files']}  (unparseable: {s['files_failed'] or 0})")
    for src, v in s["sources"].items():
        lines.append(f"  {src}: {v['bulletins']} bulletins {v['issued_first']}..{v['issued_last']}, "
                     f"{v['rows']} rows, {len(v['stations'])} stations")
    return "\n".join(lines)
