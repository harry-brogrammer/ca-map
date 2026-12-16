"""Filesystem locations shared by the p3_gates entry points."""
from __future__ import annotations

from pathlib import Path

MODULE_DIR = Path(__file__).resolve().parent
PIPELINE_DIR = MODULE_DIR.parent
DATA_DIR = PIPELINE_DIR / "data"
RAW_DIR = DATA_DIR / "raw"
DERIVED_DIR = DATA_DIR / "derived"
OUT_DIR = DERIVED_DIR / "gates"
BULLETINS_DIR = DERIVED_DIR / "bulletins"
TIDE_DIR = DERIVED_DIR / "tide"

DEFAULT_PBF = RAW_DIR / "delta2-261214.osm.pbf"
GATES_CSV = OUT_DIR / "gates.csv"
GATES_GEOJSON = OUT_DIR / "gates.geojson"
NOTICES_JSONL = OUT_DIR / "notices.jsonl"
OBSERVATIONS_CSV = BULLETINS_DIR / "observations.csv"
