"""song-refresh: weekly refresh of the time-dependent data of the static caMap site (public/song/).

The vendored pipeline/server packages (song_refresh/vendor/) are put on sys.path under their original
names (p3_gates, p4_bulletins, p5_tide, camap_server) so that their own absolute imports keep working.
"""
from __future__ import annotations

import sys
from pathlib import Path

PKG_DIR = Path(__file__).resolve().parent
VENDOR_DIR = PKG_DIR / "vendor"
TOOL_DIR = PKG_DIR.parent
DATA_DIR = TOOL_DIR / "data"

if str(VENDOR_DIR) not in sys.path:
    sys.path.insert(0, str(VENDOR_DIR))

__version__ = "1.0.0"
