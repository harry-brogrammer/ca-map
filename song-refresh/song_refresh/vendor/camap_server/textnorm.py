"""Vietnamese accent-insensitive normalisation for search."""
from __future__ import annotations

import re
import unicodedata

_NON_ALNUM = re.compile(r"[^0-9a-z]+")


def fold(text: str) -> str:
    """'Chợ nổi Cái Răng' -> 'cho noi cai rang'; 'Đồng Tháp' -> 'dong thap'.

    NFD, drop combining marks, đ/Đ -> d, lower case, every non [0-9a-z] run -> one space."""
    if not text:
        return ""
    s = unicodedata.normalize("NFD", text)
    s = "".join(ch for ch in s if not unicodedata.combining(ch))
    s = s.replace("đ", "d").replace("Đ", "D").replace("ð", "d").lower()
    return _NON_ALNUM.sub(" ", s).strip()
