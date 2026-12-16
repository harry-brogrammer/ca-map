"""Refresh the time-dependent data of the static caMap site.

    python song-refresh/run.py --site public/song [--today YYYY-MM-DD] [--no-fetch] [--days 14]

Steps (all inside a temporary directory, deleted at the end):
  1. official KTTV bulletins: data/observations.csv + data/salinity_forecast.csv (committed, recent rows),
     merged with a best-effort fetch of the bulletins of the last --fetch-days days (vendored p4; a
     network failure never fails the run);
  2. internal p5 tide series for the gate rules, from the committed fitted parameters, over
     [today - --pred-days-before, today + --pred-days-after) (never written into the site);
  3. data/gates_timeline.json: p3 gate states every 10 min for --days days from today 00:00 (+07:00),
     reason_public only, sanitiser pass (as router/export_web.py + webapp/build_static.py);
  4. data/gates.json: same window for the gates off the routing graph (attributes unchanged);
  5. data/levels.json + salinity.json: rebuilt only when new bulletin rows were fetched (--rebuild-levels
     forces it);
  6. data/meta.json (static.*), config.js (dataVersion, builtAt), sw.js (cache VERSION stamp);
  7. legal guard over the site as it will be published; only then are the files written (exit 2 if the
     guard trips, the site is left untouched).

Exit codes: 0 ok, 1 error (site untouched), 2 legal guard failed (site untouched).
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import sys
import tempfile
import time
from datetime import date, datetime, timedelta
from pathlib import Path

from . import DATA_DIR, __version__, bulletins, site, tide

GH = os.environ.get("GITHUB_ACTIONS") == "true"
WARNINGS: list = []


def log(msg: str) -> None:
    print(msg, flush=True)


def warn(msg: str) -> None:
    WARNINGS.append(msg)
    print(f"::warning title=song-refresh::{msg}" if GH else f"WARNING: {msg}", flush=True)


def _date(s: str) -> date:
    return date.fromisoformat(s)


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(prog="song-refresh", description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--site", type=Path, required=True, help="the static site folder (public/song)")
    ap.add_argument("--data", type=Path, default=DATA_DIR, help="committed inputs (default song-refresh/data)")
    ap.add_argument("--today", type=_date, help="local day the gate timeline starts (default: today, +07:00)")
    ap.add_argument("--days", type=float, default=14.0, help="gate timeline length in days (default 14)")
    ap.add_argument("--no-fetch", action="store_true", help="do not fetch new bulletins")
    ap.add_argument("--fetch-days", type=int, default=10, help="fetch bulletins dated in the last N days")
    ap.add_argument("--fetch-budget-s", type=float, default=480, help="wall-clock limit of the fetch (s)")
    ap.add_argument("--pred-days-before", type=int, default=1,
                    help="internal tide series start, days before --today (default 1: the HCMC rule looks "
                         "90 min back)")
    ap.add_argument("--pred-days-after", type=int, default=30,
                    help="internal tide series length after --today (default 30: the Vàm Bà Lịch rule ranks "
                         "each day among ±15 days)")
    ap.add_argument("--rebuild-levels", action="store_true", help="rebuild levels/salinity even without new rows")
    ap.add_argument("--guard-only", action="store_true",
                    help="only run the legal guard on the site as it is (exit 2 if it trips)")
    ap.add_argument("--keep-work", type=Path, help="keep the temporary data dir here (debugging; holds INTERNAL "
                                                   "tide series: never commit it)")
    a = ap.parse_args(argv)
    t_start = time.monotonic()
    site_dir = a.site.resolve()
    for rel in ("data/route_graph.json", "data/gates.json", "data/meta.json", "config.js"):
        if not (site_dir / rel).exists():
            log(f"ERROR: {site_dir / rel} missing: --site must be the static caMap site")
            return 1
    now = datetime.now(site.VN_TZ)
    today = a.today or now.date()
    built_at = now.isoformat(timespec="seconds")
    data_version = today.isoformat()
    log(f"song-refresh {__version__}: site {site_dir}, today {today}, timeline {a.days:g} days")

    errs = site.guard_inputs(a.data)
    if errs:
        for e in errs:
            log("LEGAL: " + e)
        return 2

    if a.guard_only:
        errors = site.legal_guard(site_dir, {}, tide.model_ids(a.data / "tide"))
        for e in errors[:40]:
            log("LEGAL: " + e)
        log("legal guard: " + ("FAILED" if errors else "OK"))
        return 2 if errors else 0

    work_ctx = tempfile.TemporaryDirectory(prefix="song-refresh-")
    work = Path(work_ctx.name)
    try:
        derived = work / "derived"
        for sub in ("bulletins", "tide", "gates"):
            (derived / sub).mkdir(parents=True)
        shutil.copy2(a.data / "gates.csv", derived / "gates" / "gates.csv")
        shutil.copy2(a.data / "notices.jsonl", derived / "gates" / "notices.jsonl")
        # station coordinates for levels.json (read by camap_server.levels as tide/stations.csv)
        shutil.copy2(a.data / "station_coords.csv", derived / "tide" / "stations.csv")

        # 1. bulletins
        obs = bulletins.read_csv(a.data / "observations.csv")
        sal = bulletins.read_csv(a.data / "salinity_forecast.csv")
        new_obs = new_sal = 0
        fetch_info = None
        if a.no_fetch:
            log("bulletins: fetch skipped (--no-fetch)")
        else:
            since = today - timedelta(days=a.fetch_days)
            log(f"bulletins: fetching {since} .. {today} (budget {a.fetch_budget_s:.0f} s, pdftotext: "
                f"{'yes' if bulletins.has_pdftotext() else 'no, pdfplumber fallback'}) ...")
            fetch_info = bulletins.fetch_and_parse(work / "p4", since, today, a.fetch_budget_s, log=log)
            n_files = bulletins.files_fetched(work / "p4")
            committed_newest = max((r.get("issued_at") or "" for r in obs), default="")
            fresh = sum(1 for r in fetch_info["observations"] if (r.get("issued_at") or "") > committed_newest)
            obs, new_obs = bulletins.merge_observations(obs, fetch_info["observations"])
            sal, new_sal = bulletins.merge_salinity_forecast(sal, fetch_info["salinity_forecast"])
            log(f"bulletins: {n_files} PDF(s), {fetch_info['requests']} request(s) in {fetch_info['seconds']} s, "
                f"{new_obs} observation row(s) not in the committed data ({fresh} issued after "
                f"{committed_newest[:16]}), {new_sal} new salinity forecast row(s)")
            robots = sorted({f"{e[1]} {e[2]}" for e in fetch_info["events"] if e[0] == "robots"})
            if robots:
                log("bulletins: robots.txt " + "; ".join(robots))
            disallowed = [e[1] for e in fetch_info["events"] if e[0] == "robots_disallow"]
            if disallowed:
                log(f"bulletins: {len(disallowed)} URL(s) skipped (robots.txt), e.g. {disallowed[0]}")
            down = [e[1] for e in fetch_info["events"] if e[0] == "host_down"]
            if fetch_info["error"]:
                warn(f"bulletin fetch: {fetch_info['error']}")
            if down:
                warn(f"bulletin hosts unreachable from this machine: {', '.join(down)}")
            if not new_obs and not new_sal:
                warn("no new KTTV bulletin rows: levels.json/salinity.json kept; gate rules use the committed "
                     "bulletins and the tide model")
        bulletins.write_csv(derived / "bulletins" / "observations.csv", bulletins.OBS_FIELDS, obs)
        bulletins.write_csv(derived / "bulletins" / "salinity_forecast.csv", bulletins.SAL_FC_FIELDS, sal)
        newest = max((r.get("issued_at") or "" for r in obs), default="")
        log(f"bulletins: {len(obs)} rows, newest issue {newest}")
        if newest and (now - datetime.fromisoformat(newest)).days > 14:
            warn(f"newest bulletin is from {newest[:10]}: re-sync song-refresh/data (see README)")

        # 2. internal tide series (temporary)
        t = time.monotonic()
        pred_start = today - timedelta(days=a.pred_days_before)
        pinfo = tide.predict(a.data / "tide", derived / "tide", pred_start, a.pred_days_before + a.pred_days_after)
        log(f"tide: internal series for {', '.join(pinfo['stations'])} from {pred_start} for "
            f"{pinfo['days']} days ({time.monotonic() - t:.1f} s)")

        # 3. gate timeline (gates on the routing graph)
        staged: dict = {}
        route_graph = json.loads((site_dir / "data" / "route_graph.json").read_text(encoding="utf-8"))
        t = time.monotonic()
        start = site.day_start(today)
        tl = site.build_timeline(derived, route_graph, start, a.days, warn)
        log(f"gates_timeline: {len(tl['gates'])} gates, {tl['valid_from']} .. {tl['valid_until']}, "
            f"errors {tl['errors']} ({time.monotonic() - t:.1f} s)")
        if tl["errors"]:
            warn(f"p3 raised {tl['errors']} time(s) while computing the gate timeline")
        staged["data/gates_timeline.json"] = site.dumps(tl)

        # 4. gates.json (gates off the routing graph)
        t = time.monotonic()
        old_gates = json.loads((site_dir / "data" / "gates.json").read_text(encoding="utf-8"))
        gates, extra = site.build_gates(old_gates, derived, tl["valid_from"], tl["valid_until"], set(tl["gates"]), log)
        log(f"gates.json: {len(gates['gates'])} gates, {extra} own timeline(s) ({time.monotonic() - t:.1f} s)")
        staged["data/gates.json"] = site.dumps(gates)

        # 5. levels / salinity (official values)
        if new_obs or new_sal or a.rebuild_levels:
            levels, salinity = site.build_levels(derived)
            staged["data/levels.json"] = site.dumps(levels)
            staged["data/salinity.json"] = site.dumps(salinity)
            log(f"levels.json: {len(levels['stations'])} stations, latest issue {levels['latest_issue']}; "
                f"salinity.json: forecast issued {salinity.get('issued_at')}")

        # 6. stamps
        meta = json.loads((site_dir / "data" / "meta.json").read_text(encoding="utf-8"))
        staged["data/meta.json"] = site.dumps(site.stamp_meta(meta, data_version, built_at, tl))
        cfg = site.stamp_config((site_dir / "config.js").read_text(encoding="utf-8"), data_version, built_at)
        staged["config.js"] = cfg.encode("utf-8")
        if (site_dir / "sw.js").exists():
            sw, ok = site.stamp_sw((site_dir / "sw.js").read_text(encoding="utf-8"), built_at)
            if ok:
                staged["sw.js"] = sw.encode("utf-8")
            else:
                warn("sw.js: VERSION constant not found (cache will not be versioned per refresh)")

        # 7. legal guard, then write
        errors = site.legal_guard(site_dir, staged, pinfo["models"] | tide.model_ids(a.data / "tide"))
        if errors:
            log("\nLEGAL GUARD FAILED (site left untouched):")
            for e in errors[:40]:
                log("  - " + e)
            return 2
        log(f"legal guard: OK (no p5 predictions or model identifiers; levels rows official kinds only)")
        for rel, raw in staged.items():
            p = site_dir / rel
            tmp = p.with_name(p.name + ".tmp")
            tmp.write_bytes(raw)
            tmp.replace(p)
        log(f"wrote {', '.join(sorted(staged))} in {time.monotonic() - t_start:.0f} s")
        if a.keep_work:
            shutil.copytree(work, a.keep_work, dirs_exist_ok=True)
        _summary(today, tl, gates, extra, new_obs, new_sal, newest, staged, fetch_info)
        return 0
    except Exception as e:
        import traceback
        traceback.print_exc()
        log(f"ERROR: {type(e).__name__}: {e} (site left untouched)")
        return 1
    finally:
        work_ctx.cleanup()


def _summary(today, tl, gates, extra, new_obs, new_sal, newest, staged, fetch_info) -> None:
    p = os.environ.get("GITHUB_STEP_SUMMARY")
    if not p:
        return
    lines = ["### song-refresh", "",
             f"- gate timeline: {tl['valid_from']} → {tl['valid_until']} ({len(tl['gates'])} gates on the graph, "
             f"{extra} off the graph)",
             f"- bulletins: {new_obs} new observation rows, {new_sal} new salinity forecast rows; newest issue {newest}",
             f"- files: {', '.join(sorted(staged))}"]
    if fetch_info:
        lines.append(f"- fetch: {fetch_info['requests']} requests in {fetch_info['seconds']} s"
                     + (f", error: {fetch_info['error']}" if fetch_info["error"] else ""))
    for w in WARNINGS:
        lines.append(f"- ⚠️ {w}")
    with open(p, "a", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")
