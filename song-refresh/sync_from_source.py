#!/usr/bin/env python3
"""Re-sync song-refresh/ (vendored code + committed inputs) from the caMap source repo.

    python3 song-refresh/sync_from_source.py /path/to/ca-map [--days 45] [--check]

Standard library only. Reads (never writes) the source repo:

  pipeline/p3_gates, p4_bulletins, p5_tide, server/camap_server   -> song_refresh/vendor/ (code)
  pipeline/data/derived/gates/gates.csv, notices.jsonl           -> data/ (as is)
  pipeline/data/derived/bulletins/observations.csv               -> data/observations.csv (recent rows only)
  pipeline/data/derived/bulletins/salinity_forecast.csv          -> data/salinity_forecast.csv (recent issues)
  pipeline/data/derived/tide/constants_vung_tau.json             -> data/tide/ (UTide coefficients only)
  pipeline/data/derived/tide/transfer_<station>.json             -> data/tide/ (coefficients only)
  station coordinates as the server resolves them                -> data/station_coords.csv

LEGAL: p5 prediction series (predictions_*.csv) and anything derived from them are never copied. Only
fitted parameters are (they are needed to recompute the internal series inside the CI runner).

Observations are trimmed to the rows that can still matter: issued or dated in the last --days days, plus
per station the newest issue of each source, of the official forecasts and of the alarm levels, the last
3 observed dates and the newest salinity row (so data/levels.json and salinity.json rebuild identically).
A self-check rebuilds levels/salinity with the server code of the source repo (full data) and with the
vendored code (trimmed data) and fails if they differ.

--check only reports differences between the vendored code and the source repo.
"""
from __future__ import annotations

import argparse
import ast
import csv
import filecmp
import hashlib
import json
import os
import subprocess
import sys
import tempfile
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
VENDOR = HERE / "song_refresh" / "vendor"
DATA = HERE / "data"
VN_TZ = timezone(timedelta(hours=7))

# verbatim copies: vendor path -> source path (relative to the source repo)
VERBATIM = {
    "p3_gates/__init__.py": "pipeline/p3_gates/__init__.py",
    "p3_gates/context.py": "pipeline/p3_gates/context.py",
    "p3_gates/status.py": "pipeline/p3_gates/status.py",
    "p3_gates/textutil.py": "pipeline/p3_gates/textutil.py",
    "p3_gates/paths.py": "pipeline/p3_gates/paths.py",
    "p3_gates/seed.py": "pipeline/p3_gates/seed.py",
    "p4_bulletins/__init__.py": "pipeline/p4_bulletins/__init__.py",
    "p4_bulletins/common.py": "pipeline/p4_bulletins/common.py",
    "p4_bulletins/parsers.py": "pipeline/p4_bulletins/parsers.py",
    "p4_bulletins/fetchers.py": "pipeline/p4_bulletins/fetchers.py",
    "p4_bulletins/http.py": "pipeline/p4_bulletins/http.py",
    "p4_bulletins/build.py": "pipeline/p4_bulletins/build.py",
    "p5_tide/harmonic.py": "pipeline/p5_tide/harmonic.py",
    "camap_server/legal.py": "server/camap_server/legal.py",
    "camap_server/levels.py": "server/camap_server/levels.py",
    "camap_server/textnorm.py": "server/camap_server/textnorm.py",
    "camap_server/gates.py": "server/camap_server/gates.py",
}
# functions copied into vendor/p5_tide/predict.py (source file -> names, in order)
PREDICT_FUNCS = [("pipeline/p5_tide/transfer.py", ["_harm", "design", "predict_rows", "predict_hourly"]),
                 ("pipeline/p5_tide/io.py", ["iso_local", "write_predictions"])]
# constants of vendor/camap_server/config.py that must equal the source server config
CONFIG_KEYS = ("VERSION", "APP_BBOX", "ATTRIBUTION")

# Tide gauges whose p5 series the p3 rule engine reads (pipeline/p3_gates/status.py):
#   Phú An (hcmc_tidal: level), Xẻo Rô (cai_lon_cai_be AB1: level; vam_ba_lich: rank),
#   Châu Đốc (cai_lon_cai_be CT: daily max), Rạch Giá (vam_ba_lich: rank).
TIDE_STATIONS = ("phu_an", "xeo_ro", "chau_doc", "rach_gia")
TRANSFER_KEYS = ("station", "station_name", "model", "variant", "lag_h", "vt_mean_cm", "names", "beta", "quad",
                 "datum", "formula", "legal_note")

OBS_KINDS = ("obs_max", "obs_min", "tide_high", "tide_low")
FC_KINDS = ("fc_max", "fc_min", "tide_fc_high", "tide_fc_low")
ALARM_KINDS = ("alarm_I", "alarm_II", "alarm_III")
SAL_KIND = "salinity_max_permille"
OBS_DAYS = 3


# ------------------------------------------------------------------------------------------ helpers

def read_csv(p: Path) -> tuple[list[str], list[dict]]:
    with p.open(encoding="utf-8-sig", newline="") as f:
        r = csv.DictReader(f)
        return list(r.fieldnames or []), list(r)


def write_csv(p: Path, fields: list[str], rows: list[dict]) -> None:
    """Same dialect as pipeline/p4_bulletins/common.write_csv (csv module defaults)."""
    p.parent.mkdir(parents=True, exist_ok=True)
    with p.open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=fields, extrasaction="ignore")
        w.writeheader()
        for r in rows:
            w.writerow(r)


def sha(p: Path) -> str:
    return hashlib.sha256(p.read_bytes()).hexdigest()[:16]


def git_head(repo: Path) -> dict:
    def g(*a):
        try:
            return subprocess.run(["git", "-C", str(repo), *a], capture_output=True, text=True, check=True).stdout.strip()
        except (OSError, subprocess.CalledProcessError):
            return ""
    return {"commit": g("rev-parse", "HEAD"), "branch": g("rev-parse", "--abbrev-ref", "HEAD"),
            "dirty": bool(g("status", "--porcelain"))}


def run_py(code: str, path0: Path, env_extra: dict | None = None) -> dict:
    """Run `code` in a fresh interpreter with `path0` first on sys.path; it prints one JSON document."""
    env = dict(os.environ, PYTHONPATH=str(path0), **(env_extra or {}))
    r = subprocess.run([sys.executable, "-c", code], capture_output=True, text=True, env=env)
    if r.returncode != 0:
        sys.exit(f"helper failed:\n{r.stderr}")
    return json.loads(r.stdout)


def func_sources(src: Path, names: list[str]) -> str:
    text = src.read_text(encoding="utf-8")
    tree = ast.parse(text)
    lines = text.splitlines(keepends=True)
    found = {n.name: n for n in tree.body if isinstance(n, ast.FunctionDef)}
    out = []
    for name in names:
        n = found.get(name)
        if n is None:
            sys.exit(f"{src}: function {name} not found")
        start = (n.decorator_list[0].lineno if n.decorator_list else n.lineno) - 1
        out.append("".join(lines[start:n.end_lineno]).rstrip() + "\n")
    return "\n\n".join(out)


PREDICT_HEADER = '''"""Prediction-only copy of pipeline/p5_tide (source repo).

INTERNAL model output (report v2 'mode C'): the series written by write_predictions() must stay in a
temporary directory and never be committed or published. Function bodies below are verbatim copies:
  _harm, design, predict_rows, predict_hourly  <- p5_tide/transfer.py
  iso_local, write_predictions                 <- p5_tide/io.py
  VN_TZ                                        <- p5_tide/config.py
"""
from __future__ import annotations

from datetime import timedelta, timezone
from pathlib import Path

import numpy as np
import pandas as pd

from . import harmonic

VN_TZ = timezone(timedelta(hours=7), name="+07:00")


'''


def predict_py(source: Path) -> str:
    parts = []
    for rel, names in PREDICT_FUNCS:
        parts.append(f"# {'-' * 75} {Path(rel).name}\n\n" + func_sources(source / rel, names))
    return PREDICT_HEADER + "\n\n".join(parts)


# ------------------------------------------------------------------------------------------ code

def sync_code(source: Path, check: bool) -> list[str]:
    diffs = []
    for dst, src in VERBATIM.items():
        s, d = source / src, VENDOR / dst
        if not d.exists() or not filecmp.cmp(s, d, shallow=False):
            diffs.append(dst)
            if not check:
                d.parent.mkdir(parents=True, exist_ok=True)
                d.write_bytes(s.read_bytes())
    pp = VENDOR / "p5_tide" / "predict.py"
    want = predict_py(source)
    if not pp.exists() or pp.read_text(encoding="utf-8") != want:
        diffs.append("p5_tide/predict.py")
        if not check:
            pp.write_text(want, encoding="utf-8")
    # config constants
    src_cfg = run_py("import json; from camap_server import config as c; "
                     f"print(json.dumps({{k: getattr(c, k) for k in {CONFIG_KEYS!r}}}))", source / "server")
    ven_cfg = run_py("import json; from camap_server import config as c; "
                     f"print(json.dumps({{k: getattr(c, k) for k in {CONFIG_KEYS!r}}}))", VENDOR)
    if src_cfg != ven_cfg:
        diffs.append(f"camap_server/config.py constants differ (edit by hand): source {src_cfg} vendored {ven_cfg}")
    return diffs


# ------------------------------------------------------------------------------------------ data



def source_levels(source: Path, now_iso: str) -> dict:
    """Coordinates table, payloads and station sets, computed by the source repo's server code."""
    code = f'''
import json
from pathlib import Path
from datetime import datetime
from camap_server import config, places, levels
place_rows = places.load_cached(config.CACHE_DIR / "places.json", config.OSM_PBF)
lv = levels.Levels(config.DERIVED_DIR, place_rows)
now = datetime.fromisoformat({now_iso!r})
p = lv.levels_payload(now=now)
for s in p["stations"]:
    s.pop("age_days", None)
coords = levels.station_coords(config.DERIVED_DIR, place_rows)
print(json.dumps({{"coords": [[k, *v] for k, v in coords.items()], "levels": p, "salinity": lv.salinity_payload(),
                  "places_loaded": place_rows is not None,
                  "included": [s["station"] for s in p["stations"]],
                  "salinity_stations": [o["station"] for o in lv.salinity["observed"]]}}, ensure_ascii=False))
'''
    return run_py(code, source / "server")


def vendored_levels(derived: Path, now_iso: str) -> dict:
    code = f'''
import json, logging
logging.disable(logging.WARNING)
from pathlib import Path
from datetime import datetime
from camap_server import levels
lv = levels.Levels(Path({str(derived)!r}), None)
p = lv.levels_payload(now=datetime.fromisoformat({now_iso!r}))
for s in p["stations"]:
    s.pop("age_days", None)
print(json.dumps({{"levels": p, "salinity": lv.salinity_payload()}}, ensure_ascii=False))
'''
    return run_py(code, VENDOR)


def trim_observations(rows: list[dict], cutoff: str, keep_stations: set) -> list[dict]:
    keep = [False] * len(rows)
    by_station = defaultdict(list)
    for i, r in enumerate(rows):
        by_station[(r.get("station") or "").strip()].append(i)
    newest_all = max((r.get("issued_at") or "" for r in rows), default="")
    for i, r in enumerate(rows):
        if (r.get("issued_at") or "") == newest_all:          # keeps levels.json latest_issue
            keep[i] = True
    for st, idx in by_station.items():
        if st not in keep_stations:
            continue
        for i in idx:
            r = rows[i]
            if (r.get("date") or "") >= cutoff or (r.get("issued_at") or "")[:10] >= cutoff:
                keep[i] = True

        def newest(sel):
            if not sel:
                return
            top = max(rows[i].get("issued_at") or "" for i in sel)
            for i in sel:
                if (rows[i].get("issued_at") or "") == top:
                    keep[i] = True

        by_src = defaultdict(list)
        for i in idx:
            by_src[rows[i].get("source", "")].append(i)
        for sel in by_src.values():
            newest(sel)
        newest([i for i in idx if rows[i].get("kind") in FC_KINDS])
        newest([i for i in idx if rows[i].get("kind") in ALARM_KINDS])
        obs = [i for i in idx if rows[i].get("kind") in OBS_KINDS]
        dates = sorted({rows[i].get("date") or "" for i in obs}, reverse=True)[:OBS_DAYS]
        for i in obs:
            if rows[i].get("date") in dates:
                keep[i] = True
        sal = [i for i in idx if rows[i].get("kind") == SAL_KIND]
        if sal:
            best = max(sal, key=lambda i: ((rows[i].get("date") or ""), rows[i].get("issued_at") or ""))
            keep[best] = True
            newest(sal)
    return [r for r, k in zip(rows, keep) if k]


def sync_data(source: Path, days: int) -> dict:
    derived = source / "pipeline" / "data" / "derived"
    today = datetime.now(VN_TZ).date()
    cutoff = (today - timedelta(days=days)).isoformat()
    now_iso = datetime.now(VN_TZ).isoformat(timespec="seconds")
    DATA.mkdir(parents=True, exist_ok=True)
    (DATA / "tide").mkdir(exist_ok=True)

    # gates catalogue and notices: as is
    for rel in ("gates/gates.csv", "gates/notices.jsonl"):
        (DATA / Path(rel).name).write_bytes((derived / rel).read_bytes())

    print("computing levels/salinity with the source server code (full data) ...")
    ref = source_levels(source, now_iso)
    if not ref["places_loaded"]:
        print("WARNING: server/cache/places.json missing or stale in the source repo (start the server once); "
              "station coordinates from OSM places are not available", file=sys.stderr)

    # station coordinate table (consumed as tide/stations.csv by the vendored levels.py: name = folded key)
    names = set()
    for rel in ("bulletins/observations.csv", "bulletins/salinity_forecast.csv"):
        _, rs = read_csv(derived / rel)
        names |= {(r.get("station") or "").strip() for r in rs}
    used_keys = set(run_py("import json; from camap_server.textnorm import fold; "
                           f"print(json.dumps([fold(n) for n in {sorted(names)!r}]))", VENDOR))
    coord_rows = [{"name": k, "lon": lon, "lat": lat, "coord_source": src}
                  for k, lon, lat, src in ref["coords"] if src != "osm_place_name" or k in used_keys]
    write_csv(DATA / "station_coords.csv", ["name", "lon", "lat", "coord_source"], coord_rows)

    # observations: recent rows of the stations the site shows or the gate rules read
    fields, rows = read_csv(derived / "bulletins" / "observations.csv")
    keep_st = set(ref["included"]) | set(ref["salinity_stations"])
    rule_stations = {"Phú An", "Trâm Bầu", "Cái Tư", "Xẻo Quao", "Kim Quy", "Bắc Hồng Dân", "Châu Đốc", "Xẻo Rô",
                     "Rạch Giá", "Cửa Cái Lớn", "Cái Lớn"}
    keep_st |= {(r.get("station") or "").strip() for r in rows
                if any((r.get("station") or "").strip() == s for s in rule_stations)}
    obs = trim_observations(rows, cutoff, keep_st)
    write_csv(DATA / "observations.csv", fields, obs)
    sfields, srows = read_csv(derived / "bulletins" / "salinity_forecast.csv")
    newest = max((r.get("issued_at") or "" for r in srows), default="")
    sal = [r for r in srows if (r.get("issued_at") or "") == newest or (r.get("issued_at") or "")[:10] >= cutoff]
    write_csv(DATA / "salinity_forecast.csv", sfields, sal)

    # tide parameters (no series)
    vt = json.loads((derived / "tide" / "constants_vung_tau.json").read_text(encoding="utf-8"))
    meta = vt.get("meta") or {}
    slim = {"meta": {"model": meta.get("model"), "legal_note": meta.get("legal_note"),
                     "note": "UTide coefficients of the Vũng Tàu fit (p5_tide). Parameters only: no levels."},
            "utide": vt["utide"]}
    (DATA / "tide" / "constants_vung_tau.json").write_text(json.dumps(slim, ensure_ascii=False, indent=1),
                                                          encoding="utf-8")
    manifest = json.loads((derived / "tide" / "manifest.json").read_text(encoding="utf-8"))
    usable = {f["file"]: bool(f.get("usable", True)) for f in manifest.get("files", [])}
    for old in (DATA / "tide").glob("transfer_*.json"):
        old.unlink()
    for st in TIDE_STATIONS:
        m = json.loads((derived / "tide" / f"transfer_{st}.json").read_text(encoding="utf-8"))
        out = {k: m[k] for k in TRANSFER_KEYS if k in m}
        out["usable"] = usable.get(f"predictions_{st}.csv", True)
        (DATA / "tide" / f"transfer_{st}.json").write_text(json.dumps(out, ensure_ascii=False, indent=1),
                                                          encoding="utf-8")

    # self-check: vendored code on the trimmed data == source server code on the full data
    with tempfile.TemporaryDirectory() as td:
        d = Path(td)
        (d / "bulletins").mkdir()
        (d / "tide").mkdir()
        (d / "bulletins" / "observations.csv").write_bytes((DATA / "observations.csv").read_bytes())
        (d / "bulletins" / "salinity_forecast.csv").write_bytes((DATA / "salinity_forecast.csv").read_bytes())
        (d / "tide" / "stations.csv").write_bytes((DATA / "station_coords.csv").read_bytes())
        got = vendored_levels(d, now_iso)
    for k in ("levels", "salinity"):
        if got[k] != ref[k]:
            a = json.dumps(ref[k], ensure_ascii=False, sort_keys=True)
            b = json.dumps(got[k], ensure_ascii=False, sort_keys=True)
            i = next((n for n, (x, y) in enumerate(zip(a, b)) if x != y), min(len(a), len(b)))
            sys.exit(f"self-check FAILED for {k}: first difference at char {i}:\n  full:    {a[max(0, i-120):i+120]}\n"
                     f"  trimmed: {b[max(0, i-120):i+120]}")
    print("self-check: levels.json / salinity.json identical (source server code + full data vs vendored + trimmed)")

    files = sorted(p for p in DATA.rglob("*") if p.is_file() and p.name != "SOURCE.json")
    info = {"synced_at": now_iso, "source": git_head(source), "observations_cutoff": cutoff,
            "observations_rows": {"source": len(rows), "kept": len(obs)},
            "salinity_forecast_rows": {"source": len(srows), "kept": len(sal)},
            "tide_stations": list(TIDE_STATIONS),
            "files": {p.relative_to(DATA).as_posix(): {"bytes": p.stat().st_size, "sha256": sha(p)} for p in files}}
    (DATA / "SOURCE.json").write_text(json.dumps(info, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    return info


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("source", type=Path, help="path of the caMap source repo (has pipeline/ and server/)")
    ap.add_argument("--days", type=int, default=45, help="keep bulletin rows of the last N days (default 45)")
    ap.add_argument("--check", action="store_true", help="only report vendored-code drift, write nothing")
    ap.add_argument("--code-only", action="store_true", help="sync the vendored code, not the data")
    a = ap.parse_args(argv)
    source = a.source.resolve()
    if not (source / "pipeline" / "p3_gates").is_dir() or not (source / "server" / "camap_server").is_dir():
        sys.exit(f"{source} does not look like the caMap source repo")
    diffs = sync_code(source, a.check)
    print(("vendored code differs from the source: " if a.check else "vendored code updated: ")
          + (", ".join(diffs) if diffs else "none"))
    if a.check:
        return 1 if diffs else 0
    if not a.code_only:
        info = sync_data(source, a.days)
        print(json.dumps({k: info[k] for k in ("source", "observations_cutoff", "observations_rows",
                                                "salinity_forecast_rows")}, ensure_ascii=False))
        for k, v in info["files"].items():
            print(f"  data/{k}: {v['bytes'] / 1024:.0f} KB")
    return 0


if __name__ == "__main__":
    sys.exit(main())
