"""Rebuild the time-dependent files of the static site exactly as the source repo builds them.

  data/gates_timeline.json  <- pipeline/router/export_web.py gate_timeline() + webapp/build_static.py copy_router()
  data/gates.json           <- webapp/build_static.py build_gates() (timelines of the gates off the routing graph)
  data/levels.json          <- webapp/build_static.py build_levels() (camap_server.levels)
  data/salinity.json        <- camap_server.levels salinity_payload()
  data/meta.json, config.js, sw.js  <- webapp/build_static.py build_meta() / copy_app() stamps
  legal guard               <- webapp/build_static.py legal_guard()

The functions marked "copy of" keep the source code's logic line for line (only inputs are adapted:
the gate list comes from the site's route_graph.json / gates.json instead of the full pipeline network).
"""
from __future__ import annotations

import json
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace

VN_TZ = timezone(timedelta(hours=7))
SLOT_S = 600
GATE_STATES = ("open", "closed_lock_operating", "closed_no_passage", "unknown")
TIMELINE_OUT_OF_RANGE = "Ngoài thời hạn dữ liệu trạng thái cống của bản web: chưa rõ trạng thái."
# pipeline/router/export_web.py FORBIDDEN_KEYS: keys that would carry tide-model values
FORBIDDEN_KEYS = {"level_cm", "levels_cm", "level_minus_h5_m", "h5_cm", "h5", "level", "levels",
                  "tide_station", "predictions", "delta_m", "reason_internal", "model_based", "datum"}


def dumps(obj) -> bytes:
    """webapp/build_static.py dump(): compact UTF-8 JSON, no NaN."""
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode("utf-8")


def iso_vn(t: float) -> str:
    """router/timeutil.py iso_vn()."""
    return datetime.fromtimestamp(t, VN_TZ).isoformat(timespec="minutes")


def day_start(d) -> float:
    """export_web.day_start() for a given local date."""
    return datetime(d.year, d.month, d.day, tzinfo=VN_TZ).timestamp()


# ------------------------------------------------------------------------------------------ timeline

def graph_gates(route_graph: dict) -> list:
    """Gates on the routing graph, first occurrence in edge order (= export_web.graph_gates(net),
    because build_graph() lists route_graph["gates"] in that same edge order)."""
    seen = {}
    for g in route_graph.get("gates") or []:
        seen.setdefault(g["id"], SimpleNamespace(gate_id=g["id"]))
    return list(seen.values())


def gate_timeline(gates: list, fn, ctx, start: float, days: float = 14.0) -> dict:
    """Copy of pipeline/router/export_web.py gate_timeline()."""
    n = int(round(days * 86400 / SLOT_S))
    out = {}
    errors = 0
    for g in gates:
        pts, last = [], None
        for k in range(n + 1):
            t = start + k * SLOT_S
            st = {"state": "unknown", "confidence": 0.0, "reason": "không có bộ suy luận trạng thái cống (p3)"}
            if fn is not None:
                try:
                    r = fn(g.gate_id, datetime.fromtimestamp(t, VN_TZ), ctx)
                    if isinstance(r, dict) and r.get("state") in GATE_STATES:
                        # PUBLIC file: p3's reason_public only (never `reason`, which may hold tide-model numbers)
                        st = {"state": r["state"], "confidence": float(r.get("confidence") or 0.0),
                              "reason": str(r.get("reason_public") or "")}
                except Exception as exc:  # same containment as loader.GateStatusProvider
                    errors += 1
                    st = {"state": "unknown", "confidence": 0.0, "reason": f"lỗi p3: {type(exc).__name__}"}
            key = (st["state"], st["reason"], st["confidence"])
            if key != last:
                pts.append([iso_vn(t), st["state"], st["reason"], st["confidence"]])
                last = key
        out[g.gate_id] = pts
    end = start + n * SLOT_S
    return {"format": "camap-gates-timeline", "version": 1,
            "generated_at": datetime.now(VN_TZ).isoformat(timespec="seconds"),
            "valid_from": iso_vn(start), "valid_until": iso_vn(end), "step_s": SLOT_S,
            "note": "Gate states (p3 rules + notices). Outside [valid_from, valid_until] gates are 'unknown'. "
                    "Reason texts are public (no internal tide-model numbers).",
            "out_of_range_reason": TIMELINE_OUT_OF_RANGE, "errors": errors, "gates": out}


def clean_timeline(tl: dict, warn) -> dict:
    """Copy of webapp/build_static.py copy_router() second legal guard (sanitise gate reason texts)."""
    from camap_server.legal import contains_model_level, sanitize_gate_reason
    fixed = [0]

    def clean(obj):
        if isinstance(obj, str):
            if contains_model_level(obj):
                fixed[0] += 1
                return sanitize_gate_reason(obj, True)
            return obj
        if isinstance(obj, list):
            return [clean(x) for x in obj]
        if isinstance(obj, dict):
            return {k: clean(v) for k, v in obj.items()}
        return obj

    tl = clean(tl)
    if fixed[0]:
        warn(f"gates_timeline.json: removed model levels from {fixed[0]} reason text(s)")
    return tl


def build_timeline(derived: Path, route_graph: dict, start: float, days: float, warn) -> dict:
    """export_web.export() timeline part: p3 gate_status + CSVContext over the run's data dir."""
    from p3_gates.context import CSVContext
    from p3_gates.status import gate_status
    ctx = CSVContext(derived)                       # router.loader.make_gate_context()
    ctx.derived_dir, ctx.tide = Path(derived), None
    tl = gate_timeline(graph_gates(route_graph), gate_status, ctx, start, days)
    return clean_timeline(tl, warn)


# ------------------------------------------------------------------------------------------ gates.json

def build_gates(old: dict, derived: Path, valid_from: str, valid_until: str, timeline_ids: set, log) -> tuple[dict, int]:
    """webapp/build_static.py build_gates(): the gate list of the site (attributes unchanged) with fresh
    change-point timelines for the gates that are not in gates_timeline.json, over the same window,
    computed with the server's GateOracle (p3 reason_public, sanitised)."""
    from camap_server.gates import GateOracle
    oracle = GateOracle(derived)
    known = {g["gate_id"] for g in oracle.gates}
    t0 = datetime.fromisoformat(valid_from)
    t1 = datetime.fromisoformat(valid_until)
    gates, extra = [], 0
    for g in old.get("gates") or []:
        d = dict(g)
        if g["gate_id"] not in known:
            log(f"WARNING: gate {g['gate_id']} of gates.json is not in data/gates.csv (p3 says 'unknown')")
        if g["gate_id"] not in timeline_ids:
            pts, last, t = [], None, t0
            while t <= t1:
                r = oracle.status(g["gate_id"], t)
                key = (r["state"], r.get("reason", ""), float(r.get("confidence") or 0.0))
                if key != last:
                    pts.append([t.isoformat(timespec="minutes"), *key])
                    last = key
                t += timedelta(seconds=600)
            d["timeline"] = pts
            extra += 1
        else:
            d.pop("timeline", None)
        gates.append(d)
    out = dict(old)
    out["gates"] = gates
    out["valid_from"] = t0.isoformat(timespec="minutes")
    out["valid_until"] = t1.isoformat(timespec="minutes")
    return out, extra


# ------------------------------------------------------------------------------------------ levels

def build_levels(derived: Path) -> tuple[dict, dict]:
    """webapp/build_static.py build_levels() + salinity_payload(), with camap_server.levels on the run's
    bulletins (station coordinates from data/station_coords.csv, see sync_from_source.py)."""
    import logging
    logging.getLogger("camap.levels").setLevel(logging.ERROR)   # "p5_tide.config not importable": expected
    from camap_server.levels import Levels
    lv = Levels(derived, None)
    p = lv.levels_payload()
    for s in p["stations"]:
        s.pop("age_days", None)          # recomputed in the browser from issued_at
    return p, lv.salinity_payload()


# ------------------------------------------------------------------------------------------ meta / config / sw

_CFG = re.compile(r"window\.CAMAP_CONFIG\s*=\s*(\{.*?\});", re.S)


def stamp_config(text: str, data_version: str, built_at: str) -> str:
    """config.js as webapp/build_static.py copy_app() writes it, other keys kept."""
    m = _CFG.search(text)
    cfg = json.loads(m.group(1)) if m else {"mode": "static"}
    cfg["dataVersion"] = data_version
    cfg["builtAt"] = built_at
    return ("// Generated by webapp/build_static.py: static build (no server). Data refreshed by song-refresh/.\n"
            f"window.CAMAP_CONFIG = {json.dumps(cfg, ensure_ascii=False)};\n")


def stamp_sw(text: str, built_at: str) -> tuple[str, bool]:
    """sw.js VERSION = '<base>-s<stamp>' as copy_app() does (replacing an earlier build stamp)."""
    stamp = re.sub(r"[^0-9A-Za-z]", "", built_at)[:14]
    new = re.sub(r'const VERSION = "([^"]*?)(?:-s[0-9A-Za-z]{1,14})?";',
                 lambda m: f'const VERSION = "{m.group(1)}-s{stamp}";', text, count=1)
    return new, new != text


def stamp_meta(meta: dict, data_version: str, built_at: str, tl: dict) -> dict:
    """meta.json `static` block of build_meta() (router flag and the rest unchanged)."""
    st = dict(meta.get("static") or {})
    st.update({"data_version": data_version, "built_at": built_at, "router": st.get("router", True),
               "gates_generated_at": tl.get("generated_at"), "gates_valid_from": tl.get("valid_from"),
               "gates_valid_until": tl.get("valid_until")})
    out = dict(meta)
    out["static"] = st
    return out


# ------------------------------------------------------------------------------------------ legal guard

TEXT_EXT = {".json", ".js", ".mjs", ".html", ".css", ".webmanifest", ".txt", ".svg"}


def legal_guard(site: Path, staged: dict, model_ids: set) -> list:
    """webapp/build_static.py legal_guard() over the site as it will be published (`staged` files
    override the site's), plus export_web's FORBIDDEN_KEYS on the gate files. Returns error strings."""
    from camap_server.levels import ALARM_KINDS, FC_KINDS, OBS_KINDS
    from camap_server.legal import contains_model_level
    official = set(OBS_KINDS) | set(FC_KINDS)
    errors = []
    pred_file = re.compile(r"predictions_[A-Za-z0-9_]+\.(csv|json)")

    def text_of(rel: str, p: Path | None) -> str:
        if rel in staged:
            return staged[rel].decode("utf-8", errors="replace")
        return p.read_text(encoding="utf-8", errors="replace")

    rels = {p.relative_to(site).as_posix(): p for p in site.rglob("*") if p.is_file()}
    for rel in staged:
        rels.setdefault(rel, None)
    for rel in sorted(rels):
        p = rels[rel]
        name = rel.rsplit("/", 1)[-1]
        if name.startswith("predictions_"):
            errors.append(f"{rel}: tide-model predictions file in the site")
        if Path(rel).suffix not in TEXT_EXT:
            continue
        text = text_of(rel, p)
        is_code = Path(rel).suffix in (".js", ".mjs")
        if (not is_code and "predictions_" in text) or (is_code and pred_file.search(text)):
            errors.append(f"{rel}: references tide-model predictions_*")
        for s in model_ids:
            if s and len(s) >= 6 and s in text:
                errors.append(f"{rel}: contains tide-model identifier '{s}'")
        if "level_minus_h5_m" in text and not is_code:
            errors.append(f"{rel}: contains level_minus_h5_m (p5 level vs H5)")

    def load(rel):
        return json.loads(text_of(rel, rels.get(rel)))

    lv = load("data/levels.json")
    for s in lv.get("stations", []):
        for key in ("obs", "official_forecast"):
            for r in s.get(key) or []:
                if r.get("kind") not in official:
                    errors.append(f"levels.json: station {s.get('station')} has non-official kind {r.get('kind')!r}")
                if r.get("source_id") is None or not s.get("issued_at"):
                    errors.append(f"levels.json: station {s.get('station')} row without source/issue time")
        for k in (s.get("alarms") or {}):
            if k not in ALARM_KINDS:
                errors.append(f"levels.json: station {s.get('station')} has unknown alarm kind {k!r}")
        extra = set(s) - {"station", "lon", "lat", "coord_source", "obs", "official_forecast", "forecast_issued_at",
                          "alarms", "source", "bulletin", "source_id", "issued_at", "source_url", "sources"}
        if extra:
            errors.append(f"levels.json: station {s.get('station')} has unexpected keys {sorted(extra)}")
    sal = load("data/salinity.json")
    for r in sal.get("forecast", []) + sal.get("observed", []):
        if not r.get("issued_at") or not r.get("source"):
            errors.append(f"salinity.json: row {r.get('station')} without source/issue time")

    def strings(o):
        if isinstance(o, str):
            yield o
        elif isinstance(o, list):
            for x in o:
                yield from strings(x)
        elif isinstance(o, dict):
            for x in o.values():
                yield from strings(x)

    def keys(o):
        if isinstance(o, dict):
            for k, v in o.items():
                yield k
                yield from keys(v)
        elif isinstance(o, list):
            for x in o:
                yield from keys(x)

    for name in ("gates_timeline.json", "gates.json"):
        rel = f"data/{name}"
        if rel in rels:
            doc = load(rel)
            bad = [t for t in strings(doc) if contains_model_level(t)]
            if bad:
                errors.append(f"{name}: model level in text {bad[0][:80]!r}")
            fk = sorted(set(keys(doc)) & FORBIDDEN_KEYS)
            if fk:
                errors.append(f"{name}: forbidden keys {fk}")
    return errors


def guard_inputs(data_dir: Path) -> list:
    """The committed inputs must hold parameters only: no p5 series, no level column."""
    errors = []
    for p in data_dir.rglob("*"):
        if p.is_file() and (p.name.startswith("predictions_") or p.name == "manifest.json"):
            errors.append(f"{p}: p5 output file in the committed inputs")
        if p.is_file() and p.suffix == ".csv":
            head = p.read_text(encoding="utf-8").split("\n", 1)[0]
            if "level_cm" in head.split(","):
                errors.append(f"{p}: has a level_cm column (p5 series?)")
    return errors
