#!/usr/bin/env python3
"""Entry point: python song-refresh/run.py --site public/song [--today YYYY-MM-DD] [--no-fetch] ...

Same as `python -m song_refresh` from inside song-refresh/. See README.md.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from song_refresh.run import main  # noqa: E402

if __name__ == "__main__":
    sys.exit(main())
