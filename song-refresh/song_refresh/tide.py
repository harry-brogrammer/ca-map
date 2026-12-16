"""Internal p5 tide series for the gate rules, recomputed from the committed fitted parameters.

LEGAL: the series are INTERNAL model output. They are written only into the temporary data directory
of the run (as p5 writes them: predictions_<station>.csv + manifest.json, the files p3's CSVContext
reads) and deleted with it. Nothing here is published; the legal guard checks the site afterwards.
"""
from __future__ import annotations

import json
from datetime import date
from pathlib import Path


def predict(params_dir: Path, tide_dir: Path, start: date, days: int) -> dict:
    """Hourly series from `start` 00:00 (+07:00) for `days` days, one file per transfer model.

    Returns {"stations": [...], "models": {model identifiers}, "start", "days"}."""
    import pandas as pd
    from p5_tide import harmonic
    from p5_tide.predict import VN_TZ, predict_hourly, write_predictions

    tide_dir.mkdir(parents=True, exist_ok=True)
    vt_coef, vt_meta = harmonic.load_constants(params_dir / "constants_vung_tau.json")
    start_local = pd.Timestamp(start.isoformat()).tz_localize(VN_TZ)
    files, models = [], {str(vt_meta.get("model") or "")}
    for tf in sorted(params_dir.glob("transfer_*.json")):
        m = json.loads(tf.read_text(encoding="utf-8"))
        s = predict_hourly(m, vt_coef, start_local, days)
        name = f"predictions_{m['station']}.csv"
        write_predictions(tide_dir / name, s.index, s.to_numpy(), datum=m["datum"], model=m["model"])
        files.append({"station": m["station"], "file": name, "datum": m["datum"], "model": m["model"],
                      "usable": bool(m.get("usable", True))})
        models.add(m["model"])
    # p3 CSVContext._usable() reads `usable` per station from manifest.json
    (tide_dir / "manifest.json").write_text(json.dumps({"start": start_local.isoformat(), "days": days,
                                                        "legal_note": "INTERNAL model output, temporary file",
                                                        "files": files}, ensure_ascii=False, indent=1))
    return {"stations": [f["station"] for f in files], "models": {m for m in models if m},
            "start": start_local.isoformat(), "days": days}


def model_ids(params_dir: Path) -> set:
    """Model identifiers of the internal series (for the legal guard), from the parameter files."""
    ids = set()
    vt = json.loads((params_dir / "constants_vung_tau.json").read_text(encoding="utf-8"))
    ids.add(str((vt.get("meta") or {}).get("model") or ""))
    for tf in params_dir.glob("transfer_*.json"):
        ids.add(str(json.loads(tf.read_text(encoding="utf-8")).get("model") or ""))
    return {m for m in ids if m}
