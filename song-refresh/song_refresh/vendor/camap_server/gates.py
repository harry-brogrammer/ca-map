"""Gate states: a cached, thread-safe wrapper around p3_gates.status.gate_status.

One GateOracle per data snapshot. It is used both by /api/gates and (as `gate_status_fn`) by the
router, so the two share one cache and one sanitised reason text.
"""
from __future__ import annotations

import bisect
import csv
import threading
import time
from datetime import datetime, timedelta
from pathlib import Path
from typing import Optional

from . import config
from .legal import sanitize_gate_reason

config.ensure_pipeline_on_path()
from p3_gates.context import CSVContext, _datum_ok  # noqa: E402
from p3_gates.status import gate_status as p3_gate_status  # noqa: E402
from p3_gates.textutil import fold_key  # noqa: E402

SLOT_S = 600                 # 10-minute resolution, as the router
NEXT_CHANGE_HORIZON_S = 24 * 3600

STATE_LABEL = {
    "open": "Đang mở",
    "closed_lock_operating": "Đóng, tàu qua âu",
    "closed_no_passage": "Đóng, không qua được",
    "unknown": "Chưa rõ trạng thái",
}
BASIS_LABEL = {
    "notice": "theo thông báo",
    "rule": "suy ra từ quy tắc vận hành",
    "season_prior": "ước đoán theo mùa",
}


class FastCSVContext(CSVContext):
    """p3 CSVContext with (1) the hourly model series indexed once per station instead of filtered on
    every call (p3's own `_model_level` rebuilds the list each time: ~70 ms per gate_status call),
    and (2) a `model_used` flag telling whether the last call used a p5 model value."""

    def __init__(self, derived_dir: Path):
        super().__init__(derived_dir)
        self._series_idx: dict = {}
        self.model_used = False

    def _model_level(self, station: str, at: datetime, datum: str) -> Optional[float]:
        key = (fold_key(station), (datum or "").lower())
        idx = self._series_idx.get(key)
        if idx is None:
            series = self._predictions(station) or []
            pts = [(t, v) for t, v, d in series if _datum_ok(d, datum)]
            idx = self._series_idx[key] = ([t for t, _ in pts], [v for _, v in pts])
        times, vals = idx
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

    def level_cm(self, station, at, datum="hon_dau"):
        v = super().level_cm(station, at, datum)
        if v is not None:
            self.model_used = True
        return v

    def daily_max(self, station, day, datum="hon_dau"):
        v = super().daily_max(station, day, datum)
        if v is not None and v.kind == "prediction":
            self.model_used = True
        return v


def state_text(res: dict) -> str:
    st = res.get("state", "unknown")
    s = STATE_LABEL.get(st, STATE_LABEL["unknown"])
    if st == "closed_lock_operating" and res.get("expected_delay_min"):
        s += f" (khoảng {int(res['expected_delay_min'])} phút)"
    q = BASIS_LABEL.get(res.get("basis") or "")
    if q and st != "unknown":
        s += f" — {q}"
    return s


class GateOracle:
    def __init__(self, derived_dir: Path):
        self.derived_dir = Path(derived_dir)
        self.ctx = FastCSVContext(self.derived_dir)
        self._lock = threading.RLock()
        self._cache: dict = {}
        self._fc_cache: dict = {}
        self.calls = 0
        self.errors = 0
        self.fn_s = 0.0
        self.gates = self._load_gates()
        self.on_graph = self._load_on_graph()

    # ---------------------------------------------------------------- data
    def _load_gates(self) -> list:
        with self._lock:
            ids = list(self.ctx.gate_ids())
            return [dict(self.ctx.gate(g)) for g in ids if self.ctx.gate(g)]

    def _load_on_graph(self) -> set:
        p = self.derived_dir / "graph" / "gates_on_graph.csv"
        if not p.exists():
            return set()
        with p.open(encoding="utf-8-sig", newline="") as f:
            return {(r.get("gate_id") or "").strip() for r in csv.DictReader(f)}

    # ---------------------------------------------------------------- status
    def status(self, gate_id: str, at: datetime) -> dict:
        """Sanitised p3 result at instant `at` (cached per gate and second)."""
        if at.tzinfo is None:
            at = at.replace(tzinfo=config.VN_TZ)
        key = (gate_id, int(at.timestamp()))
        r = self._cache.get(key)
        if r is not None:
            return r
        with self._lock:
            r = self._cache.get(key)
            if r is not None:
                return r
            self.ctx.model_used = False
            t = time.perf_counter()
            try:
                raw = p3_gate_status(gate_id, at.astimezone(config.VN_TZ), self.ctx)
                if not isinstance(raw, dict) or raw.get("state") not in STATE_LABEL:
                    raise ValueError("bad p3 result")
            except Exception as exc:  # never let p3 crash the server
                self.errors += 1
                raw = {"state": "unknown", "confidence": 0.0, "basis": "none",
                       "reason": f"Lỗi khi suy luận trạng thái cống ({type(exc).__name__})."}
            self.calls += 1
            self.fn_s += time.perf_counter() - t
            r = dict(raw)
            r["model_based"] = bool(raw.get("model_based")) or bool(self.ctx.model_used)
            # p3's reason_public never carries tide-model numbers; the sanitiser stays as a second guard
            text = raw.get("reason_public") or raw.get("reason") or ""
            r["reason"] = sanitize_gate_reason(str(text), r["model_based"])
            r.pop("reason_public", None)
            self._cache[key] = r
            if len(self._cache) > 400_000:
                self._prune()
        return r

    def router_fn(self, gate_id, at, ctx=None) -> dict:
        """Signature of p3_gates.status.gate_status, for router.loader.load_network(gate_status_fn=...)."""
        return self.status(gate_id, at)

    def _prune(self) -> None:
        cutoff = time.time() - 3 * 3600
        for k in [k for k in self._cache if k[1] < cutoff]:
            del self._cache[k]

    @staticmethod
    def slot_of(at: datetime) -> datetime:
        ts = int(at.timestamp()) // SLOT_S * SLOT_S
        return datetime.fromtimestamp(ts, config.VN_TZ)

    def next_change(self, gate_id: str, slot: datetime, state: str) -> Optional[str]:
        for k in range(1, NEXT_CHANGE_HORIZON_S // SLOT_S + 1):
            t = slot + timedelta(seconds=k * SLOT_S)
            if self.status(gate_id, t)["state"] != state:
                return t.isoformat(timespec="minutes")
        return None

    def feature_collection(self, at: datetime) -> dict:
        slot = self.slot_of(at)
        fc = self._fc_cache.get(slot)
        if fc is not None:
            return fc
        feats = []
        for g in self.gates:
            lon, lat = g.get("lon"), g.get("lat")
            if lon is None or lat is None:
                continue
            gid = g["gate_id"]
            r = self.status(gid, slot)
            props = {
                "gate_id": gid, "name": g.get("name") or "", "system": g.get("system") or "",
                "has_lock": g.get("has_lock"),
                "state": r["state"], "state_text": state_text(r), "reason": r.get("reason", ""),
                "next_change": self.next_change(gid, slot, r["state"]),
                "source_url": g.get("source_url") or "",
                # extras
                "confidence": r.get("confidence"), "basis": r.get("basis"),
                "expected_delay_min": r.get("expected_delay_min"), "notice_url": r.get("notice_url"),
                "waterway_name": g.get("waterway_name") or "", "province": g.get("province") or "",
                "on_route_graph": gid in self.on_graph,
            }
            feats.append({"type": "Feature", "geometry": {"type": "Point", "coordinates": [lon, lat]},
                          "properties": props})
        fc = {"type": "FeatureCollection", "at": slot.isoformat(timespec="minutes"),
              "attribution": config.ATTRIBUTION,
              "note": "Trạng thái cống suy ra từ quy tắc vận hành, thông báo và số liệu; không phải thông báo chính thức.",
              "features": feats}
        with self._lock:
            if len(self._fc_cache) > 64:
                self._fc_cache.clear()
            self._fc_cache[slot] = fc
        return fc

    def warm(self, at: datetime, hours: float = 30.0, stop: Optional[threading.Event] = None) -> None:
        """Fill the cache for every gate over [at, at + hours] (10-min slots)."""
        slot = self.slot_of(at)
        n = int(hours * 3600 // SLOT_S) + 1
        for g in self.gates:
            for k in range(n):
                if stop is not None and stop.is_set():
                    return
                self.status(g["gate_id"], slot + timedelta(seconds=k * SLOT_S))
