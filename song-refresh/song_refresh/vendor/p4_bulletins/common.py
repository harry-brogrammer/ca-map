"""Shared helpers: paths, CSV schemas, station-name normalisation, date helpers, PDF text."""
from __future__ import annotations

import csv
import os
import re
import shutil
import subprocess
import unicodedata
from dataclasses import dataclass, asdict, field
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

VN_TZ = timezone(timedelta(hours=7))
USER_AGENT = "camap-pipeline/0.1"

MODULE_DIR = Path(__file__).resolve().parent
PIPELINE_DIR = MODULE_DIR.parent


def data_root() -> Path:
    """Root `data/` folder; override with env P4_DATA_ROOT (used by tests)."""
    return Path(os.environ.get("P4_DATA_ROOT", PIPELINE_DIR / "data"))


def raw_dir(source: str | None = None) -> Path:
    p = data_root() / "raw" / "bulletins"
    return p / source if source else p


def derived_dir() -> Path:
    return data_root() / "derived" / "bulletins"


OBS_FIELDS = ["source", "station", "date", "kind", "value_cm", "time", "datum", "issued_at", "source_url"]
FETCH_LOG_FIELDS = ["source", "url", "date", "status", "bytes", "fetched_at"]
KINDS = {
    "obs_max", "obs_min", "fc_max", "fc_min", "tide_high", "tide_low", "tide_fc_high", "tide_fc_low",
    "salinity_max_permille", "alarm_I", "alarm_II", "alarm_III",
}


@dataclass
class Obs:
    source: str
    station: str
    date: str  # YYYY-MM-DD
    kind: str
    value_cm: float | int | str
    time: str = ""  # HH:MM local
    datum: str = ""
    issued_at: str = ""  # ISO +07:00
    source_url: str = ""

    def as_row(self) -> dict:
        d = asdict(self)
        v = d["value_cm"]
        if isinstance(v, float) and v.is_integer() and self.kind != "salinity_max_permille":
            d["value_cm"] = int(v)
        return d


def now_vn() -> datetime:
    return datetime.now(VN_TZ).replace(microsecond=0)


def iso(dt: datetime) -> str:
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=VN_TZ)
    return dt.isoformat()


# ---------------------------------------------------------------- text / names

_TONE_FIX = {
    # old-style tone placement -> new style (Bộ GD 1980s vs modern), e.g. Hoà -> Hòa, Thuỷ -> Thủy
    "oà": "òa", "oá": "óa", "oả": "ỏa", "oã": "õa", "oạ": "ọa",
    "oè": "òe", "oé": "óe", "oẻ": "ỏe", "oẽ": "õe", "oẹ": "ọe",
    "uỳ": "ùy", "uý": "úy", "uỷ": "ủy", "uỹ": "ũy", "uỵ": "ụy",
}


def nfc(s: str) -> str:
    return unicodedata.normalize("NFC", s)


def fix_tones(s: str) -> str:
    s = nfc(s)
    for a, b in _TONE_FIX.items():
        s = s.replace(a, b).replace(a.capitalize(), b.capitalize())
    return s


def strip_accents(s: str) -> str:
    s = nfc(s).replace("đ", "d").replace("Đ", "D")
    return "".join(c for c in unicodedata.normalize("NFD", s) if unicodedata.category(c) != "Mn")


def name_key(s: str) -> str:
    """Accent/case/space-insensitive key used to match station names."""
    return re.sub(r"[^a-z0-9]", "", strip_accents(s).lower())


# canonical spellings; key -> display name
_CANON = [
    "Tân Châu", "Châu Đốc", "Chợ Mới", "Khánh An", "Long Xuyên", "Vàm Nao", "Xuân Tô", "Vĩnh Gia",
    "Vĩnh Điều", "Vĩnh Phú", "Nông Trường", "Tri Tôn", "Cô Tô", "Nam Thái Sơn", "Lò Gạch", "Vọng Thê",
    "Vĩnh Hanh", "Núi Sập", "Tân Thành", "Tân Hiệp", "Rạch Giá", "Xẻo Rô", "Cần Thơ", "Mỹ Thuận",
    "Vũng Tàu", "Tân An", "Bến Lức", "Gò Dầu Hạ", "Biên Hòa", "Thủ Dầu Một", "Dầu Tiếng", "Phú An",
    "Nhà Bè", "Côn Đảo", "Thổ Chu", "Phú Quốc", "Cô Tô", "Bạch Long Vỹ", "Hòn Dấu", "Sầm Sơn",
    "Hòn Ngư", "Cồn Cỏ", "Sơn Trà", "Hoàng Sa", "Lý Sơn", "Quy Nhơn", "Trường Sa", "Phú Quý",
    "DKI-7", "Cát Lái", "Xuân Khánh", "Tuyên Nhơn", "Vàm Kênh", "Hòa Bình", "An Định", "Bình Đại",
    "Lộc Thuận", "An Thuận", "Sơn Đốc", "Bến Trại", "Hương Mỹ", "Hưng Mỹ", "Cầu Quan", "Trà Vinh",
    "Trà Kha", "Long Phú", "Đại Ngãi", "Trần Đề", "Thạnh Phú", "Sóc Trăng", "Gành Hào", "Sông Đốc",
    "Gò Quao", "An Ninh", "Mỹ Tho", "Vàm Giồng", "Mỹ Hóa", "Chợ Lách", "Ba Lai", "Hòa Thạnh",
]
CANON = {name_key(n): n for n in _CANON}
CANON[name_key("DK I-7")] = "DKI-7"
CANON[name_key("Bạch Long Vĩ")] = "Bạch Long Vỹ"
CANON[name_key("Thủ Dầu I")] = "Thủ Dầu Một"


def norm_station(raw: str) -> str:
    s = fix_tones(re.sub(r"\s+", " ", raw)).strip(" .,:;*()")
    k = name_key(s)
    if k in CANON:
        return CANON[k]
    # fallback: Title Case each word, keep all-caps codes with digits
    words = []
    for w in s.split(" "):
        words.append(w if re.search(r"\d", w) else w[:1].upper() + w[1:].lower())
    return " ".join(words)


# Same name, different places. Applied per source so station identifiers are unique across sources.
DISAMBIG = {
    ("kttv_tthv", "Cô Tô"): "Cô Tô (Quảng Ninh)",   # island tide station in the Gulf of Tonkin
    ("agia_tvhn", "Cô Tô"): "Cô Tô (An Giang)",     # canal station near Tri Tôn
}


def disambiguate(source: str, station: str) -> str:
    return DISAMBIG.get((source, station), station)


def to_float(tok: str) -> float | None:
    tok = tok.strip().replace(",", ".")
    try:
        return float(tok)
    except ValueError:
        return None


def resolve_ddmm(day: int, month: int, ref: date) -> date:
    """Pick the year so that dd/mm lies closest to ref (handles Dec/Jan rollover)."""
    best = None
    for y in (ref.year - 1, ref.year, ref.year + 1):
        try:
            d = date(y, month, day)
        except ValueError:
            continue
        if best is None or abs((d - ref).days) < abs((best - ref).days):
            best = d
    if best is None:
        raise ValueError(f"bad day/month {day}/{month}")
    return best


def hhmm(tok: str) -> str:
    """'7h11' / '16.15' / '06:00' / '0h00' / '24h' -> 'HH:MM' ('' if unparsable). 24:00 -> 23:59."""
    m = re.fullmatch(r"(\d{1,2})\s*[h:.]\s*(\d{0,2})", tok.strip())
    if not m:
        return ""
    h, mi = int(m.group(1)), int(m.group(2) or 0)
    if h == 24 and mi == 0:
        h, mi = 23, 59
    if not (0 <= h <= 23 and 0 <= mi <= 59):
        return ""
    return f"{h:02d}:{mi:02d}"


_VN_DATE = re.compile(r"ngày\s+(\d{1,2})\s+tháng\s+(\d{1,2})\s+năm\s+(\d{4})", re.I)


def find_vn_date(text: str) -> date | None:
    m = _VN_DATE.search(nfc(text))
    if m:
        try:
            return date(int(m.group(3)), int(m.group(2)), int(m.group(1)))
        except ValueError:
            return None
    return None


# ---------------------------------------------------------------- PDF text

def pdftotext_layout(pdf: Path) -> str:
    """Text of a PDF with layout preserved. Uses poppler `pdftotext -layout`, falls back to pdfplumber."""
    exe = shutil.which("pdftotext") or ("/opt/homebrew/bin/pdftotext" if Path("/opt/homebrew/bin/pdftotext").exists() else None)
    if exe:
        r = subprocess.run([exe, "-layout", "-enc", "UTF-8", str(pdf), "-"], capture_output=True, timeout=120)
        if r.returncode == 0:
            return nfc(r.stdout.decode("utf-8", errors="replace"))
    import pdfplumber  # fallback

    with pdfplumber.open(str(pdf)) as doc:
        return nfc("\n".join((p.extract_text(layout=True) or "") for p in doc.pages))


# ---------------------------------------------------------------- CSV helpers

def write_csv(path: Path, fields: list[str], rows: list[dict]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    with tmp.open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=fields, extrasaction="ignore")
        w.writeheader()
        for r in rows:
            w.writerow(r)
    tmp.replace(path)


def read_csv(path: Path) -> list[dict]:
    if not path.exists():
        return []
    with path.open(newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


# ---------------------------------------------------------------- validation

# Plausible ranges (cm) by datum. Hòn Dấu river levels in the delta / HCMC rarely leave -300..+600;
# chart-datum sea levels (Vũng Tàu ~0..450, Côn Đảo, DKI-7, ...) and other sea stations fit -100..+700.
RANGES = {
    "hon_dau": (-350.0, 700.0),
    "station": (-150.0, 800.0),
    "unknown": (-350.0, 800.0),
}
SALINITY_RANGE = (0.0, 45.0)


def sanity_check(o: Obs) -> str | None:
    """Return an error string if the observation is implausible, else None."""
    if o.kind not in KINDS:
        return f"bad kind {o.kind}"
    try:
        v = float(o.value_cm)
    except (TypeError, ValueError):
        return f"non-numeric value {o.value_cm!r}"
    if not o.station:
        return "empty station"
    try:
        datetime.strptime(o.date, "%Y-%m-%d")
    except ValueError:
        return f"bad date {o.date!r}"
    if o.kind == "salinity_max_permille":
        lo, hi = SALINITY_RANGE
    else:
        lo, hi = RANGES.get(o.datum or "unknown", RANGES["unknown"])
    if not (lo <= v <= hi):
        return f"value {v} outside [{lo},{hi}] for datum {o.datum or 'unknown'}"
    if o.time and not re.fullmatch(r"\d{2}:\d{2}", o.time):
        return f"bad time {o.time!r}"
    return None


def daterange_desc(start: date, end: date):
    d = end
    while d >= start:
        yield d
        d -= timedelta(days=1)
