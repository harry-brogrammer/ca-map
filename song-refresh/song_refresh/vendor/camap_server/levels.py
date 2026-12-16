"""Official KTTV bulletin values (p4) for /api/levels and /api/salinity.

Only p4 files are read (observations.csv, salinity_forecast.csv): official observations and official
forecasts, shown as published with source, issue time and link. p5 model predictions are never read
here (tide/stations.csv and p5_tide.config are used for station coordinates only).
"""
from __future__ import annotations

import csv
import logging
from collections import defaultdict
from datetime import datetime
from pathlib import Path
from typing import Optional

from . import config
from .textnorm import fold

log = logging.getLogger("camap.levels")

SOURCES = {
    "kttv_tthv": ("Trung tâm Dự báo KTTV quốc gia", "Bản tin dự báo thủy triều 10 ngày"),
    "kttv_tvhn": ("Trung tâm Dự báo KTTV quốc gia", "Bản tin dự báo thủy văn hạn ngắn"),
    "kttv_xman": ("Trung tâm Dự báo KTTV quốc gia", "Bản tin dự báo xâm nhập mặn Nam Bộ"),
    "agia_tvhn": ("Đài KTTV tỉnh An Giang", "Bản tin dự báo thủy văn hạn ngắn"),
    "kttvnb_hcmc_tvhn": ("Đài KTTV khu vực Nam Bộ", "Bản tin dự báo triều TP.HCM 5 ngày"),
    "kttvnb_nabo_lulu": ("Đài KTTV khu vực Nam Bộ", "Tin cảnh báo triều cường hạ lưu các sông Miền Tây"),
    "kttvnb_hocm_tbtc": ("Đài KTTV khu vực Nam Bộ", "Tin triều cường khu vực sông Sài Gòn"),
    "kttvnb_hocm_tvhn": ("Đài KTTV khu vực Nam Bộ", "Bản tin thủy văn hạn ngắn TP.HCM"),
}
OBS_KINDS = ("obs_max", "obs_min", "tide_high", "tide_low")          # tide_high/low: legacy observed
FC_KINDS = ("fc_max", "fc_min", "tide_fc_high", "tide_fc_low")
ALARM_KINDS = ("alarm_I", "alarm_II", "alarm_III")
SAL_KIND = "salinity_max_permille"
KIND_TEXT = {
    "obs_max": "Mực nước cao nhất (thực đo)", "obs_min": "Mực nước thấp nhất (thực đo)",
    "tide_high": "Đỉnh triều (thực đo)", "tide_low": "Chân triều (thực đo)",
    "fc_max": "Mực nước cao nhất (dự báo chính thức)", "fc_min": "Mực nước thấp nhất (dự báo chính thức)",
    "tide_fc_high": "Nước lớn (bảng thủy triều chính thức)", "tide_fc_low": "Nước ròng (bảng thủy triều chính thức)",
}
DATUM_TEXT = {"hon_dau": "cao độ quốc gia (Hòn Dấu)", "station": "số 0 trạm / số 0 hải đồ", "unknown": "chưa rõ mốc",
              "": "chưa rõ mốc"}
# Southern sea stations of the national tide table (kttv_tthv) with no p5 series: approximate
# positions of the island stations (station on the island; ~2-5 km).
SEA_STATIONS = {"Côn Đảo": (106.607, 8.683), "Phú Quốc": (103.967, 10.217), "Thổ Chu": (103.468, 9.296)}
NOTE = "Số liệu do cơ quan khí tượng thủy văn công bố; caMap chỉ trích lại."
OBS_DAYS = 3


def source_info(code: str) -> dict:
    org, bulletin = SOURCES.get(code, (code, ""))
    return {"source": org, "bulletin": bulletin, "source_id": code}


def _read(p: Path) -> list:
    if not p.exists():
        return []
    with p.open(encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def _num(s) -> Optional[float]:
    try:
        v = float(s)
    except (TypeError, ValueError):
        return None
    return int(v) if v == int(v) else v


def station_coords(derived: Path, place_rows: Optional[list] = None) -> dict:
    """fold(name) -> (lon, lat, coord_source). p5 stations.csv, then p5_tide.config.STATION_COORDS,
    then an OSM city/town/village of the same name inside the app bbox."""
    out = {}
    for r in _read(derived / "tide" / "stations.csv"):
        try:
            out.setdefault(fold(r["name"]), (float(r["lon"]), float(r["lat"]), r.get("coord_source") or "p5"))
        except (KeyError, TypeError, ValueError):
            continue
    try:
        config.ensure_pipeline_on_path()
        from p5_tide.config import STATION_COORDS  # type: ignore
        for name, lon, lat, src, _note in STATION_COORDS.values():
            out.setdefault(fold(name), (lon, lat, src))
    except Exception as exc:  # p5 is optional
        log.warning("p5_tide.config not importable: %s", exc)
    for name, (lon, lat) in SEA_STATIONS.items():
        out.setdefault(fold(name), (lon, lat, "approx"))
    # last resort: an OSM city/town/village with exactly this name, unique inside the app bbox
    # (names repeat a lot in the Delta, so ambiguous names stay without coordinates)
    cand = defaultdict(list)
    for r in place_rows or []:
        if r.get("kind") == "place" and r.get("sub") in ("city", "town", "village", "suburb"):
            cand[fold(r["name"])].append(r)
    for k, lst in cand.items():
        if len(lst) == 1 and k not in out:
            out[k] = (lst[0]["lon"], lst[0]["lat"], "osm_place_name")
    return out


def _in_bbox(lon, lat) -> bool:
    x0, y0, x1, y1 = config.APP_BBOX
    return lon is not None and x0 <= lon <= x1 and y0 <= lat <= y1


class Levels:
    def __init__(self, derived: Path, place_rows: Optional[list] = None):
        self.derived = Path(derived)
        self.coords = station_coords(self.derived, place_rows)
        self.latest_issue: Optional[str] = None
        self.stations_all: list = []
        self.salinity: dict = {}
        self._build()

    def _coord(self, station: str, sea_only: bool = False):
        c = self.coords.get(fold(station))
        if c is not None and sea_only and c[2] == "osm_place_name":
            return None      # a national sea station never takes a Delta village's coordinates
        return c

    def _build(self) -> None:
        rows = _read(self.derived / "bulletins" / "observations.csv")
        by_station = defaultdict(list)
        latest = ""
        for r in rows:
            st = (r.get("station") or "").strip()
            if st:
                by_station[st].append(r)
                latest = max(latest, r.get("issued_at") or "")
        self.latest_issue = latest or None
        stations = []
        sal_obs = []
        for st, rs in by_station.items():
            c = self._coord(st, sea_only={r.get("source") for r in rs} == {"kttv_tthv"})
            lon, lat = (c[0], c[1]) if c else (None, None)
            entry = self._station(st, rs, lon, lat, c[2] if c else None)
            if entry is not None:
                stations.append(entry)
            sal = [r for r in rs if r.get("kind") == SAL_KIND and _num(r.get("value_cm")) is not None]
            if sal:
                last = max(sal, key=lambda r: ((r.get("date") or ""), r.get("issued_at") or ""))
                sal_obs.append({"station": st, "lon": lon, "lat": lat, "date": last.get("date"),
                                "salinity_max_permille": _num(last["value_cm"]), "issued_at": last.get("issued_at"),
                                "source_url": last.get("source_url"), **source_info(last.get("source", ""))})
        stations.sort(key=lambda s: (s["issued_at"] or ""), reverse=True)
        self.stations_all = stations
        self.salinity = self._build_salinity(sal_obs)

    @staticmethod
    def _row(r: dict) -> dict:
        return {"date": r.get("date"), "kind": r.get("kind"), "value_cm": _num(r.get("value_cm")),
                "time": (r.get("time") or "").strip() or None, "datum": (r.get("datum") or "").strip() or "unknown",
                "issued_at": r.get("issued_at"), "source_id": r.get("source")}

    def _station(self, st: str, rs: list, lon, lat, coord_source) -> Optional[dict]:
        level_rows = [r for r in rs if r.get("kind") in OBS_KINDS + FC_KINDS + ALARM_KINDS
                      and _num(r.get("value_cm")) is not None]
        if not level_rows:
            return None
        newest = max(level_rows, key=lambda r: r.get("issued_at") or "")
        # observations: last OBS_DAYS dates, one row per (date, kind, time) from its newest issue
        obs = [r for r in level_rows if r["kind"] in OBS_KINDS]
        dates = sorted({r.get("date") or "" for r in obs}, reverse=True)[:OBS_DAYS]
        best = {}
        for r in obs:
            if r.get("date") in dates:
                k = (r["date"], r["kind"], r.get("time") or "")
                if k not in best or (r.get("issued_at") or "") > (best[k].get("issued_at") or ""):
                    best[k] = r
        obs_out = sorted((self._row(r) for r in best.values()),
                         key=lambda x: (x["date"] or "", x["time"] or "", x["kind"]), reverse=True)
        # official forecasts: every row of the newest forecast issue
        fc = [r for r in level_rows if r["kind"] in FC_KINDS]
        fc_out, fc_issue = [], None
        if fc:
            fc_issue = max(r.get("issued_at") or "" for r in fc)
            fc_out = sorted((self._row(r) for r in fc if (r.get("issued_at") or "") == fc_issue),
                            key=lambda x: (x["date"] or "", x["time"] or "", x["kind"]))
        al = [r for r in level_rows if r["kind"] in ALARM_KINDS]
        alarms = None
        if al:
            ai = max(r.get("issued_at") or "" for r in al)
            alarms = {r["kind"]: _num(r["value_cm"]) for r in al if (r.get("issued_at") or "") == ai}
        srcs = {}
        for r in level_rows:
            s = r.get("source", "")
            if s not in srcs or (r.get("issued_at") or "") > (srcs[s].get("issued_at") or ""):
                srcs[s] = r
        sources = [{**source_info(s), "issued_at": r.get("issued_at"), "source_url": r.get("source_url")}
                   for s, r in sorted(srcs.items(), key=lambda x: x[1].get("issued_at") or "", reverse=True)]
        return {"station": st, "lon": lon, "lat": lat, "coord_source": coord_source,
                "obs": obs_out, "official_forecast": fc_out, "forecast_issued_at": fc_issue,
                "alarms": alarms,
                **source_info(newest.get("source", "")), "issued_at": newest.get("issued_at"),
                "source_url": newest.get("source_url"), "sources": sources,
                "_tthv_only": set(srcs) == {"kttv_tthv"}}

    def _build_salinity(self, sal_obs: list) -> dict:
        rows = _read(self.derived / "bulletins" / "salinity_forecast.csv")
        fc, issue = [], None
        if rows:
            issue = max(r.get("issued_at") or "" for r in rows)
            for r in rows:
                if (r.get("issued_at") or "") != issue:
                    continue
                c = self._coord(r.get("station", ""))
                fc.append({"station": r.get("station"), "lon": c[0] if c else None, "lat": c[1] if c else None,
                           "coord_source": c[2] if c else None,
                           "period_start": r.get("period_start"), "period_end": r.get("period_end"),
                           "salinity_max_permille": _num(r.get("salinity_max_permille")),
                           "issued_at": r.get("issued_at"), "source_url": r.get("source_url"),
                           **source_info(r.get("source", ""))})
            fc.sort(key=lambda x: x["station"] or "")
        src = source_info(rows[0].get("source", "kttv_xman")) if rows else source_info("kttv_xman")
        obs_issue = max((o["issued_at"] or "" for o in sal_obs), default=None)
        observed = sorted((o for o in sal_obs if o["issued_at"] == obs_issue), key=lambda o: o["station"])
        return {"forecast": fc, "issued_at": issue, "source_url": fc[0]["source_url"] if fc else None, **src,
                "observed": observed, "observed_issued_at": obs_issue,
                "unit": "‰ (g/l)", "note": NOTE}

    # ------------------------------------------------------------------ API payloads
    def levels_payload(self, include_all: bool = False, now: Optional[datetime] = None) -> dict:
        now = now or datetime.now(config.VN_TZ)
        out = []
        for s in self.stations_all:
            if not include_all:
                if s["lon"] is not None and not _in_bbox(s["lon"], s["lat"]):
                    continue
                if s["lon"] is None and s["_tthv_only"]:
                    continue
            d = {k: v for k, v in s.items() if not k.startswith("_")}
            try:
                d["age_days"] = round((now - datetime.fromisoformat(s["issued_at"])).total_seconds() / 86400, 1)
            except (TypeError, ValueError):
                d["age_days"] = None
            out.append(d)
        return {"stations": out, "note": NOTE, "kind_text": KIND_TEXT, "datum_text": DATUM_TEXT,
                "latest_issue": self.latest_issue}

    def salinity_payload(self) -> dict:
        return self.salinity
