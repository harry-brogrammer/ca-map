"""Vendored subset of the caMap server package (source repo: server/camap_server/).

Only the modules the static-site refresh needs: legal.py, levels.py, textnorm.py and gates.py are
verbatim copies; config.py is a reduced stand-in (paths removed). Re-sync with ../../../sync_from_source.py.
"""
from .config import VERSION

__version__ = VERSION
