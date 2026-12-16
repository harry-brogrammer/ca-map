"""Prediction-only copy of pipeline/p5_tide (source repo).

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


# --------------------------------------------------------------------------- transfer.py

def _harm(doy: np.ndarray):
    w = 2 * np.pi * doy / 365.25
    return np.cos(w), np.sin(w), np.cos(2 * w), np.sin(2 * w)


def design(v: np.ndarray, doy: np.ndarray, variant: str, quad: bool) -> tuple[np.ndarray, list[str]]:
    c1, s1, c2, s2 = _harm(doy)
    if variant == "static":
        cols = [np.ones_like(v), v]
        names = ["a0", "r0"]
    elif variant == "seasonal":
        cols = [np.ones_like(v), c1, s1, c2, s2, v, v * c1, v * s1]
        names = ["a0", "a1c", "a1s", "a2c", "a2s", "r0", "r1c", "r1s"]
    else:
        raise ValueError(variant)
    if quad:
        cols.append(v ** 2)
        names.append("q")
    return np.column_stack(cols), names


def predict_rows(model: dict, v: np.ndarray, doy: np.ndarray) -> np.ndarray:
    X, names = design(v, doy, model["variant"], model["quad"])
    assert names == model["names"]
    return X @ np.asarray(model["beta"])


def predict_hourly(model: dict, vt_coef, start_local: pd.Timestamp, days: int) -> pd.Series:
    times = pd.date_range(start_local, periods=days * 24, freq="h")
    v = harmonic.reconstruct(times - pd.Timedelta(hours=model["lag_h"]), vt_coef) - model["vt_mean_cm"]
    doy = times.day_of_year.to_numpy(float)
    lvl = predict_rows(model, v, doy)
    return pd.Series(lvl, index=times)


# --------------------------------------------------------------------------- io.py

def iso_local(times) -> list[str]:
    idx = pd.DatetimeIndex(times)
    if idx.tz is None:
        idx = idx.tz_localize("UTC")
    idx = idx.tz_convert(VN_TZ)
    return [t.isoformat() for t in idx]


def write_predictions(path: Path, times, level_cm, datum: str, model: str) -> None:
    """`time,level_cm,datum,model`, hourly, time in +07:00."""
    df = pd.DataFrame({
        "time": iso_local(times),
        "level_cm": np.round(np.asarray(level_cm, dtype=float), 1),
        "datum": datum,
        "model": model,
    })
    path.parent.mkdir(parents=True, exist_ok=True)
    df.to_csv(path, index=False)
