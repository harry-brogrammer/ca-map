"""Reduced stand-in for server/camap_server/config.py (source repo).

Only the constants that the vendored levels.py / gates.py / legal.py read. The values must stay equal
to the source repo's config (sync_from_source.py --check compares them).
"""
from __future__ import annotations

from datetime import timedelta, timezone

VERSION = "0.1.0"

VN_TZ = timezone(timedelta(hours=7))

# Area the app covers (search extraction, request validation): Delta + TP.HCM + Phú Quốc.
APP_BBOX = (103.4, 8.3, 107.7, 11.6)

ATTRIBUTION = "© OpenStreetMap contributors (ODbL)"


def ensure_pipeline_on_path() -> None:
    """The vendored pipeline packages (p3_gates, p5_tide) are already on sys.path (song_refresh.vendor)."""
    return None
