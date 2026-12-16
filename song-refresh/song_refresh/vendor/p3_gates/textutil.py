"""Vietnamese text helpers.

All helpers preserve string length so that spans found in a folded copy map back
onto the original (lower-cased, NFC) text.
"""
from __future__ import annotations

import functools
import re
import unicodedata

# Old-style vs new-style tone placement ("hoà" vs "hòa", "thuỷ" vs "thủy").
# Each replacement is 2 chars -> 2 chars, so lengths are preserved.
_PAIRS = [
    ("oà", "òa"), ("oá", "óa"), ("oả", "ỏa"), ("oã", "õa"), ("oạ", "ọa"),
    ("oè", "òe"), ("oé", "óe"), ("oẻ", "ỏe"), ("oẽ", "õe"), ("oẹ", "ọe"),
    ("uỳ", "ùy"), ("uý", "úy"), ("uỷ", "ủy"), ("uỹ", "ũy"), ("uỵ", "ụy"),
]


def normalize_vi(text: str) -> str:
    """NFC, lower-case, unify tone placement and dash/space variants (length preserving)."""
    t = unicodedata.normalize("NFC", text or "").lower()
    # NFC lower() can in rare cases change length (e.g. "İ"); guard by per-char lower.
    if len(t) != len(unicodedata.normalize("NFC", text or "")):
        t = "".join(c.lower()[:1] or c for c in unicodedata.normalize("NFC", text or ""))
    for a, b in _PAIRS:
        t = t.replace(a, b)
    t = t.replace("–", "-").replace("—", "-").replace("‒", "-").replace("−", "-")
    t = t.replace("\xa0", " ").replace(" ", " ").replace(" ", " ")
    return t


def fold_char(c: str) -> str:
    if c in "đĐ":
        return "d"
    d = unicodedata.normalize("NFD", c)
    base = d[0] if d else c
    if unicodedata.combining(base):
        return c
    return base.lower()


def fold(text: str) -> str:
    """Strip Vietnamese diacritics character by character (length preserving)."""
    return "".join(fold_char(c) for c in text)


@functools.lru_cache(maxsize=4096)
def fold_key(text: str) -> str:
    """Accent-free alphanumeric key, e.g. 'Phú An' -> 'phuan', 'phu_an' -> 'phuan'."""
    return re.sub(r"[^a-z0-9]", "", fold(normalize_vi(text)))


def slugify(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", fold(normalize_vi(text))).strip("_")


_SENT_SPLIT = re.compile(r"(?<=[.!?;:])\s+(?=[\"“'(]?[A-ZÀ-ỴĐ0-9])|\n+")


def sentences(text: str) -> list[tuple[int, int]]:
    """Return (start, end) spans of sentences in *text*."""
    spans = []
    pos = 0
    for m in _SENT_SPLIT.finditer(text):
        if m.start() > pos:
            spans.append((pos, m.start()))
        pos = m.end()
    if pos < len(text):
        spans.append((pos, len(text)))
    return [(a, b) for a, b in spans if text[a:b].strip()]
