"""Legal filters (see server/API.md "Legal rules").

p5 tide-model outputs are INTERNAL: they may drive routing and gate timing but are never returned as
water-level numbers. Two places can leak them:

* p3 gate reasons. The HCMC tidal rule formats the (bulletin-corrected) p5 level at the gate, e.g.
  "Mực nước Phú An 1.23 m ≥ ngưỡng đóng +1.20 m."; the Cái Lớn–Cái Bé rules may print a p5 level or
  a p5 daily maximum. The server's p3 context (gates.FastCSVContext) records whether a call used a
  model value; if so, every computed level ("1.23 m", never a "+" threshold) is removed from the text.
* router bridge items carry `level_minus_h5_m` (p5 level relative to H5): removed everywhere.

Official KTTV bulletin values (observed, official forecast, tide tables) may be shown with source and
issue time; they are left untouched.
"""
from __future__ import annotations

import re

# A computed level printed by p3 ("{v/100:.2f} m"): two decimals with a dot, not a "+threshold".
_LEVEL = re.compile(r"(?<![+\d.,])-?\d+\.\d{2}\s?m\b")
_EMPTY_PAREN = re.compile(r"\s*\(\s*[,;]?\s*\)")
_SPACES = re.compile(r"[ \t]{2,}")
MODEL_NOTE = " (ước tính nội bộ, không phải số liệu công bố)"

ROUTE_STRIP_KEYS = frozenset({"level_minus_h5_m"})


def sanitize_gate_reason(reason: str, model_used: bool) -> str:
    """Remove p5-derived levels from a p3 reason string (only when the call used the model)."""
    reason = reason or ""
    if not model_used:
        return reason
    s = _LEVEL.sub("", reason)
    s = _EMPTY_PAREN.sub("", s)
    s = s.replace(" ≥ ngưỡng", " đạt ngưỡng").replace(" < ngưỡng", " dưới ngưỡng")
    s = _SPACES.sub(" ", s).replace(" .", ".").replace(" ;", ";").replace(" ,", ",").strip()
    if s != reason.strip() and MODEL_NOTE.strip() not in s:
        s += MODEL_NOTE
    return s


def strip_keys(obj, keys=ROUTE_STRIP_KEYS):
    """Copy of a JSON-like structure without the given keys (any depth)."""
    if isinstance(obj, dict):
        return {k: strip_keys(v, keys) for k, v in obj.items() if k not in keys}
    if isinstance(obj, list):
        return [strip_keys(v, keys) for v in obj]
    return obj


def contains_model_level(text: str) -> bool:
    """Test helper: does a string still look like it carries a computed level?"""
    return bool(_LEVEL.search(text or ""))
