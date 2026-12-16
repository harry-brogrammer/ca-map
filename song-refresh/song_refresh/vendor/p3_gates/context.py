"""Data access for the gate rule engine.

`GateContext` is the Protocol the rule engine needs. `CSVContext` implements it on top of the
files written by sibling modules (all optional; a missing file just yields ``None``):

  data/derived/bulletins/observations.csv   (p4)  daily extremes, salinity, alarms
  data/derived/tide/predictions_<station>.csv (p5) hourly levels (INTERNAL model output)
  data/derived/gates/gates.csv              (p3)  gate attributes (falls back to the seed)
  data/derived/gates/notices.jsonl          (p3)  scraped notices

Station names are matched accent/space/underscore-insensitively ("Phú An" == "phu_an" == "PhuAn").
All levels are centimetres. Values are returned only when their datum matches the requested
datum, or the row's datum is empty/"unknown" (bulletins from KTTV are on the national datum,
so p4 may leave it unknown).
"""
from __future__ import annotations

import bisect
import csv
import json
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Iterable, Optional, Protocol, runtime_checkable

from . import paths
from .textutil import fold_key

VN_TZ = timezone(timedelta(hours=7))


def ensure_tz(dt: datetime) -> datetime:
    """Naive datetimes are taken as Vietnam local time (+07:00)."""
    return dt.replace(tzinfo=VN_TZ) if dt.tzinfo is None else dt


def parse_dt(s: str | None) -> Optional[datetime]:
    if not s:
        return None
    s = s.strip()
    try:
        return ensure_tz(datetime.fromisoformat(s.replace("Z", "+00:00")))
    except ValueError:
        return None


@dataclass(frozen=True)
class DailyExtreme:
    value_cm: float
    time: Optional[datetime]   # local time of the extreme if the bulletin gives it
    kind: str                  # obs_max | fc_max | tide_fc_high (tide_high legacy) | prediction


@runtime_checkable
class GateContext(Protocol):
    """What gate_status() needs. Every method may return None/[] when the data is unknown."""

    def level_cm(self, station: str, at: datetime, datum: str = "hon_dau") -> Optional[float]:
        """Water level at a time (interpolated hourly prediction / observation)."""

    def daily_max(self, station: str, day: date, datum: str = "hon_dau") -> Optional[DailyExtreme]:
        """Highest level of the day: observed, else forecast, else predicted."""

    def salinity(self, station: str, day: date) -> Optional[float]:
        """Daily max salinity in ‰ (g/l)."""

    # Optional (used when present): daily_peaks(station, day) -> list[DailyExtreme],
    # daily_max_percentile(station, day, window_days) -> float 0..1 (spring-tide rank from the tide model).

    def rain_mm(self, area: str, at: datetime) -> Optional[float]:
        """Rainfall over the previous 24 h in mm."""

    def gate(self, gate_id: str) -> Optional[dict]:
        """Row of gates.csv as a dict (has_lock parsed to True/False/None)."""

    def notices(self) -> list[dict]:
        """Parsed notices.jsonl entries."""


def _parse_bool(v: str | None) -> Optional[bool]:
    v = (v or "").strip().lower()
    if v in ("true", "1", "yes", "có", "co"):
        return True
    if v in ("false", "0", "no", "không", "khong"):
        return False
    return None


def _float(v) -> Optional[float]:
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def _datum_ok(row_datum: str, wanted: str) -> bool:
    d = (row_datum or "").strip().lower()
    return d in ("", "unknown", wanted.lower())


def load_gates_csv(path: Path) -> dict[str, dict]:
    out: dict[str, dict] = {}
    with open(path, encoding="utf-8", newline="") as f:
        for r in csv.DictReader(f):
            r = dict(r)
            r["has_lock"] = _parse_bool(r.get("has_lock"))
            for k in ("lon", "lat", "lock_width_m", "lock_length_m", "lock_passage_min"):
                r[k] = _float(r.get(k))
            out[r["gate_id"]] = r
    return out


def gates_from_seed() -> dict[str, dict]:
    from .seed import GATES

    out = {}
    for s in GATES:
        r = {k: s.get(k) for k in ("gate_id", "name", "system", "cluster", "osm_id", "waterway_name", "has_lock",
                                   "lock_width_m", "lock_length_m", "lock_passage_min", "operator", "rule_id",
                                   "source_url", "province")}
        out[s["gate_id"]] = r
    return out


def load_notices_jsonl(path: Path) -> list[dict]:
    out = []
    if not path.exists():
        return out
    with open(path, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            try:
                out.append(json.loads(line))
            except json.JSONDecodeError:
                continue
    return out


class CSVContext:
    """GateContext backed by the pipeline's derived CSV files."""

    def __init__(self, derived_dir: Path | str | None = None, *, observations_csv: Path | None = None,
                 tide_dir: Path | None = None, gates_csv: Path | None = None, notices_jsonl: Path | None = None,
                 rain: dict | None = None):
        d = Path(derived_dir) if derived_dir else paths.DERIVED_DIR
        self.observations_csv = Path(observations_csv) if observations_csv else d / "bulletins" / "observations.csv"
        self.tide_dir = Path(tide_dir) if tide_dir else d / "tide"
        self.gates_csv = Path(gates_csv) if gates_csv else d / "gates" / "gates.csv"
        self.notices_jsonl = Path(notices_jsonl) if notices_jsonl else d / "gates" / "notices.jsonl"
        self._rain = rain or {}
        self._obs = None
        self._pred: dict[str, Optional[list[tuple[datetime, float, str]]]] = {}
        self._gates = None
        self._notices = None
        self._manifest = None
        self._daily_pred_max: dict = {}
        self._pred_index: dict = {}

    # -- observations (p4) -------------------------------------------------
    def _load_obs(self):
        if self._obs is not None:
            return self._obs
        self._obs = {}
        if not self.observations_csv.exists():
            return self._obs
        with open(self.observations_csv, encoding="utf-8", newline="") as f:
            for r in csv.DictReader(f):
                key = (fold_key(r.get("station", "")), (r.get("date") or "").strip()[:10], (r.get("kind") or "").strip())
                self._obs.setdefault(key, []).append(r)
        return self._obs

    def _rows(self, station: str, day: date, kind: str) -> list[dict]:
        rows = self._load_obs().get((fold_key(station), day.isoformat(), kind), [])
        # latest issue first
        return sorted(rows, key=lambda r: r.get("issued_at") or "", reverse=True)

    @staticmethod
    def _row_time(r: dict, day: date) -> Optional[datetime]:
        t = (r.get("time") or "").strip()
        if not t:
            return None
        if "T" in t or len(t) > 8:
            return parse_dt(t)
        try:
            hh, mm = t.split(":")[:2]
            return datetime(day.year, day.month, day.day, int(hh), int(mm), tzinfo=VN_TZ)
        except ValueError:
            return None

    def _latest_issue(self, station: str, day: date, kind: str, datum: str) -> list[DailyExtreme]:
        """All rows of *kind* from the most recent bulletin issue (semi-diurnal stations have 2 highs)."""
        rows = [r for r in self._rows(station, day, kind) if _datum_ok(r.get("datum", ""), datum)
                and _float(r.get("value_cm")) is not None]
        if not rows:
            return []
        # p4 prose rows (spring-tide notices) carry no time and are dated D-1 for the 24 h to 07:00 D;
        # prefer timed rows (HCMC tables) when the day has any
        timed = [r for r in rows if (r.get("time") or "").strip()]
        if timed:
            rows = timed
        latest = rows[0].get("issued_at") or ""
        return [DailyExtreme(_float(r["value_cm"]), self._row_time(r, day), kind)
                for r in rows if (r.get("issued_at") or "") == latest]

    def daily_peaks(self, station: str, day: date, datum: str = "hon_dau") -> list[DailyExtreme]:
        """High waters of the day: observed, else latest forecast, else tide table."""
        for kind in ("obs_max", "fc_max", "tide_fc_high", "tide_high"):   # tide_high: legacy p4 kind
            peaks = self._latest_issue(station, day, kind, datum)
            if peaks:
                return sorted(peaks, key=lambda p: (p.time is None, p.time or datetime.min.replace(tzinfo=VN_TZ)))
        return []

    def daily_max(self, station: str, day: date, datum: str = "hon_dau") -> Optional[DailyExtreme]:
        peaks = self.daily_peaks(station, day, datum)
        if peaks:
            return max(peaks, key=lambda p: p.value_cm)
        if self._usable(station):
            times, vals = self._series_index(station, datum)
            d0 = datetime(day.year, day.month, day.day, tzinfo=VN_TZ)
            i, j = bisect.bisect_left(times, d0), bisect.bisect_left(times, d0 + timedelta(days=1))
            if j > i:
                k = max(range(i, j), key=lambda n: vals[n])
                return DailyExtreme(vals[k], times[k], "prediction")
        return None

    def daily_max_percentile(self, station: str, day: date, window_days: int = 30,
                             datum: str = "hon_dau") -> Optional[float]:
        """Rank (0..1) of the day's predicted high water among the surrounding ±window/2 days (p5 model).
        Used to find spring/surge-tide windows without trusting absolute model levels."""
        pred = self._predictions(station)
        if not pred:
            return None
        if self._daily_pred_max.get(fold_key(station)) is None:
            dm: dict[date, float] = {}
            for t, v, dt in pred:
                if _datum_ok(dt, datum):
                    d = t.astimezone(VN_TZ).date()
                    dm[d] = max(v, dm.get(d, -1e9))
            self._daily_pred_max[fold_key(station)] = dm
        dm = self._daily_pred_max[fold_key(station)]
        if day not in dm:
            return None
        half = window_days // 2
        vals = [dm[day + timedelta(days=k)] for k in range(-half, half + 1) if (day + timedelta(days=k)) in dm]
        if len(vals) < window_days // 2:
            return None
        return sum(1 for v in vals if v <= dm[day]) / len(vals)

    def tide_highs(self, station: str, day: date, datum: str = "hon_dau") -> list[tuple[Optional[datetime], float]]:
        out = []
        rows = self._rows(station, day, "tide_fc_high") or self._rows(station, day, "tide_high")
        for r in rows:
            v = _float(r.get("value_cm"))
            if v is not None and _datum_ok(r.get("datum", ""), datum):
                out.append((self._row_time(r, day), v))
        return out

    def salinity(self, station: str, day: date) -> Optional[float]:
        vals = [_float(r.get("value_cm")) for r in self._rows(station, day, "salinity_max_permille")]
        vals = [v for v in vals if v is not None]
        return vals[0] if vals else None

    # -- tide predictions (p5) ---------------------------------------------
    def _predictions(self, station: str):
        key = fold_key(station)
        if key in self._pred:
            return self._pred[key]
        series = None
        if self.tide_dir.exists():
            for p in sorted(self.tide_dir.glob("predictions_*.csv")):
                if fold_key(p.stem[len("predictions_"):]) == key:
                    series = []
                    with open(p, encoding="utf-8", newline="") as f:
                        for r in csv.DictReader(f):
                            t = parse_dt(r.get("time"))
                            v = _float(r.get("level_cm"))
                            if t is not None and v is not None:
                                series.append((t, v, r.get("datum", "")))
                    series.sort(key=lambda x: x[0])
                    break
        self._pred[key] = series
        return series

    def _usable(self, station: str) -> Optional[bool]:
        if self._manifest is None:
            self._manifest = {}
            mp = self.tide_dir / "manifest.json"
            if mp.exists():
                try:
                    for f in json.loads(mp.read_text(encoding="utf-8")).get("files", []):
                        self._manifest[fold_key(f.get("station", ""))] = f
                except (ValueError, OSError):
                    pass
        f = self._manifest.get(fold_key(station))
        if f is None:
            return True            # no manifest entry: trust the file
        return f.get("usable", True) is not False

    def _series_index(self, station: str, datum: str):
        """(times, values) of the prediction series for one datum, built once per (station, datum)."""
        key = (fold_key(station), (datum or "").lower())
        idx = self._pred_index.get(key)
        if idx is None:
            series = self._predictions(station) or []
            pts = [(t, v) for t, v, d in series if _datum_ok(d, datum)]
            idx = self._pred_index[key] = ([t for t, _ in pts], [v for _, v in pts])
        return idx

    def _model_level(self, station: str, at: datetime, datum: str) -> Optional[float]:
        times, vals = self._series_index(station, datum)
        if not times:
            return None
        i = bisect.bisect_left(times, at)
        if i < len(times) and times[i] == at:
            return vals[i]
        if i == 0 or i == len(times):
            return None
        t0, t1 = times[i - 1], times[i]
        if (t1 - t0) > timedelta(hours=3):
            return None
        f = (at - t0).total_seconds() / (t1 - t0).total_seconds()
        return vals[i - 1] + f * (vals[i] - vals[i - 1])

    def bulletin_offset(self, station: str, at: datetime, datum: str = "hon_dau") -> Optional[float]:
        """Official peak minus model peak for the bulletin high water nearest to *at* (within 6 h)."""
        at = ensure_tz(at)
        best = None
        for d in (at.date() - timedelta(days=1), at.date(), at.date() + timedelta(days=1)):
            for p in self.daily_peaks(station, d, datum):
                if p.time is not None and p.kind in ("obs_max", "fc_max"):
                    dt = abs((p.time - at).total_seconds())
                    if dt <= 6 * 3600 and (best is None or dt < best[0]):
                        best = (dt, p)
        if best is None:
            return None
        p = best[1]
        model = [self._model_level(station, p.time + timedelta(minutes=m), datum) for m in range(-120, 121, 30)]
        model = [v for v in model if v is not None]
        if not model:
            return None
        off = p.value_cm - max(model)
        return off if abs(off) <= 80 else None

    def level_cm(self, station: str, at: datetime, datum: str = "hon_dau") -> Optional[float]:
        """Hourly p5 model level, shifted so its nearest high water matches the official bulletin
        (p5 'persist1d'-style daily correction). Stations flagged usable=false in p5's manifest are
        only used with that correction."""
        at = ensure_tz(at)
        base = self._model_level(station, at, datum)
        if base is None:
            return None
        off = self.bulletin_offset(station, at, datum)
        if off is not None:
            return base + off
        return base if self._usable(station) else None

    # -- other ---------------------------------------------------------------
    def rain_mm(self, area: str, at: datetime) -> Optional[float]:
        """No rain feed yet; callers may inject {(area_key, 'YYYY-MM-DD'): mm} via ``rain=``."""
        return self._rain.get((fold_key(area), ensure_tz(at).date().isoformat()))

    def gate(self, gate_id: str) -> Optional[dict]:
        if self._gates is None:
            self._gates = load_gates_csv(self.gates_csv) if self.gates_csv.exists() else gates_from_seed()
        return self._gates.get(gate_id)

    def gate_ids(self) -> Iterable[str]:
        self.gate("")
        return list(self._gates.keys())

    def notices(self) -> list[dict]:
        if self._notices is None:
            self._notices = load_notices_jsonl(self.notices_jsonl)
        return self._notices


class MemoryContext(CSVContext):
    """In-memory context for tests and what-if runs."""

    def __init__(self, *, levels=None, daily=None, salinity=None, rain=None, gates=None, notices=None, ranks=None):
        super().__init__(derived_dir=Path("/nonexistent"))
        self._ranks = ranks or {}            # {(station, date): 0..1}
        self._levels = levels or {}          # {station: [(datetime, cm), ...]}
        self._daily = daily or {}            # {(station, date): DailyExtreme | float}
        self._sal = salinity or {}           # {(station, date): permille}
        self._rainmap = rain or {}           # {date: mm}
        self._gates = gates if gates is not None else gates_from_seed()
        self._notices = notices or []

    def level_cm(self, station, at, datum="hon_dau"):
        pts = sorted((ensure_tz(t), v) for t, v in self._levels.get(station, []))
        at = ensure_tz(at)
        for (t0, v0), (t1, v1) in zip(pts, pts[1:]):
            if t0 <= at <= t1 and (t1 - t0) <= timedelta(hours=3):
                f = 0 if t1 == t0 else (at - t0).total_seconds() / (t1 - t0).total_seconds()
                return v0 + f * (v1 - v0)
        return None

    def daily_max(self, station, day, datum="hon_dau"):
        v = self._daily.get((station, day))
        if v is None:
            pts = [(ensure_tz(t), x) for t, x in self._levels.get(station, []) if ensure_tz(t).date() == day]
            if pts:
                t, x = max(pts, key=lambda p: p[1])
                return DailyExtreme(x, t, "prediction")
            return None
        return v if isinstance(v, DailyExtreme) else DailyExtreme(float(v), None, "fc_max")

    def daily_peaks(self, station, day, datum="hon_dau"):
        v = self.daily_max(station, day, datum)
        return [v] if v is not None and v.kind != "prediction" else []

    def daily_max_percentile(self, station, day, window_days=30, datum="hon_dau"):
        return self._ranks.get((station, day))

    def salinity(self, station, day):
        return self._sal.get((station, day))

    def rain_mm(self, area, at):
        return self._rainmap.get(ensure_tz(at).date())
