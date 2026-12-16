"""UTide wrappers: fit, JSON round trip, reconstruction, published-constant models."""
from __future__ import annotations

import json
import warnings
from pathlib import Path

import numpy as np
import pandas as pd
import utide
from utide.utilities import Bunch

_ARRAY_KEYS = {"name", "frq", "lind", "A", "g", "A_ci", "g_ci", "PE", "SNR"}


def _utc_naive(t) -> np.ndarray:
    """Accept tz-aware or naive (assumed UTC) times; return naive UTC datetime64."""
    idx = pd.DatetimeIndex(t)
    if idx.tz is not None:
        idx = idx.tz_convert("UTC").tz_localize(None)
    return idx.to_numpy(dtype="datetime64[ns]")


def solve(series_utc: pd.Series, lat: float, constit="auto", trend: bool = True, method: str = "ols") -> Bunch:
    """Fit UTide to an hourly series (index naive UTC, values cm). NaNs are dropped."""
    s = series_utc.dropna()
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        coef = utide.solve(
            _utc_naive(s.index), s.to_numpy(dtype=float), lat=lat, constit=constit,
            method=method, conf_int="linear", trend=trend, nodal=True, verbose=False,
        )
    return coef


def reconstruct(times, coef: Bunch, constit=None) -> np.ndarray:
    """Predicted level (same units as the fit) at `times` (naive UTC or tz-aware)."""
    t = _utc_naive(times)
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        tide = utide.reconstruct(t, coef, verbose=False, constit=constit)
    return np.asarray(tide.h, dtype=float)


def _to_jsonable(obj):
    if isinstance(obj, dict):
        return {k: _to_jsonable(v) for k, v in obj.items()}
    if isinstance(obj, np.ndarray):
        return [_to_jsonable(x) for x in obj.tolist()]
    if isinstance(obj, (list, tuple)):
        return [_to_jsonable(x) for x in obj]
    if isinstance(obj, (np.floating,)):
        return float(obj)
    if isinstance(obj, (np.integer,)):
        return int(obj)
    if isinstance(obj, (np.bool_,)):
        return bool(obj)
    if isinstance(obj, float) and not np.isfinite(obj):
        return None
    return obj


def _from_json(obj, key=None):
    if isinstance(obj, dict):
        return Bunch({k: _from_json(v, k) for k, v in obj.items()})
    if key in _ARRAY_KEYS and isinstance(obj, list):
        if key == "name":
            return np.array([str(x) for x in obj], dtype=object)
        if key == "lind":
            return np.array(obj, dtype=int)
        return np.array([np.nan if x is None else x for x in obj], dtype=float)
    if key in ("mean", "slope", "reftime") and obj is not None:
        return np.float64(obj)
    return obj


def coef_to_dict(coef: Bunch) -> dict:
    d = {k: v for k, v in coef.items() if k not in ("weights",)}
    return _to_jsonable(d)


def save_constants(path: Path, coef: Bunch, meta: dict) -> None:
    """Write `{meta, table, utide}`: a human-readable table and the full UTide coef."""
    table = [
        {"constituent": str(n), "amplitude_cm": round(float(a), 3), "phase_deg": round(float(g), 2),
         "freq_cph": round(float(f), 8)}
        for n, a, g, f in zip(coef["name"], coef["A"], coef["g"], coef["aux"]["frq"])
    ]
    doc = {"meta": meta, "table": table, "utide": coef_to_dict(coef)}
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(_to_jsonable(doc), ensure_ascii=False, indent=1))


def load_constants(path: Path) -> tuple[Bunch, dict]:
    doc = json.loads(Path(path).read_text())
    coef = _from_json(doc["utide"])
    coef["name"] = np.array([str(x) for x in coef["name"]], dtype=object)
    return coef, doc.get("meta", {})


def template_coef(names: list[str], lat: float) -> Bunch:
    """A UTide coef with the given constituents and zero amplitudes, to be filled in."""
    t = pd.date_range("2000-01-01", periods=24 * 800, freq="h")
    rng = np.random.default_rng(0)
    h = rng.normal(0, 1, len(t))
    coef = solve(pd.Series(h, index=t), lat=lat, constit=list(names), trend=False)
    return coef


def published_coef(constants: dict, lat: float, phase_shift_hours: float = 0.0, mean: float = 0.0) -> Bunch:
    """Build a UTide coef from published (amplitude, Greenwich-style phase) pairs.

    `phase_shift_hours` converts a phase referenced to local time (UTC+h) into
    the UTC (Greenwich) convention UTide uses: g_utc = g_local - speed * h.
    """
    names = list(constants)
    coef = template_coef(names, lat)
    order = [str(n) for n in coef["name"]]
    A = np.zeros(len(order))
    g = np.zeros(len(order))
    for i, n in enumerate(order):
        amp, ph = constants[n]
        speed_deg_per_hour = float(coef["aux"]["frq"][i]) * 360.0
        A[i] = amp
        g[i] = (ph - speed_deg_per_hour * phase_shift_hours) % 360.0
    coef["A"] = A
    coef["g"] = g
    coef["A_ci"] = np.zeros_like(A)
    coef["g_ci"] = np.zeros_like(g)
    coef["mean"] = np.float64(mean)
    coef["slope"] = np.float64(0.0)
    return coef
