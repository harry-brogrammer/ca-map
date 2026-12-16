"""Parsers: bulletin text (pdftotext -layout) or PDF words (pdfplumber) -> Obs rows.

Each parser returns (rows, errors). `errors` are human-readable strings for parse_errors.csv; a
parser raises ParseError only when the bulletin structure is not recognised at all.
"""
from __future__ import annotations

import re
from datetime import date, datetime, timedelta

from .common import Obs, disambiguate, find_vn_date, hhmm, iso, name_key, nfc, norm_station, resolve_ddmm, to_float, VN_TZ


class ParseError(Exception):
    pass


DDMM = re.compile(r"\b(\d{1,2})/(\d{1,2})\b")
NUM = r"-?\d+(?:[.,]\d+)?"


def _issued(d: date | None, hh: int, mm: int) -> str:
    if d is None:
        return ""
    return iso(datetime(d.year, d.month, d.day, hh, mm, tzinfo=VN_TZ))


def date_from_filename(name: str) -> date | None:
    m = re.search(r"(20\d{2})(\d{2})(\d{2})", name)
    if not m:
        return None
    try:
        return date(int(m.group(1)), int(m.group(2)), int(m.group(3)))
    except ValueError:
        return None


def _pick_date(header: date | None, file_date: date | None) -> date | None:
    """Header date unless it is a year typo of the file-name date (e.g. 'năm 2025' in a Jan 2026 issue)."""
    if header and file_date and header != file_date and (header.month, header.day) == (file_date.month, file_date.day):
        return file_date
    return header or file_date


def _issue_time(text: str, default: tuple[int, int]) -> tuple[int, int]:
    m = re.search(r"Tin phát lúc[:\s]*(\d{1,2})\s*(?:h|giờ|:)\s*(\d{1,2})?", text, re.I)
    if m:
        h, mi = int(m.group(1)), int(m.group(2) or 0)
        if 0 <= h <= 23 and 0 <= mi <= 59:
            return h, mi
    return default


# ======================================================================== kttv_tthv
# National 10-day sea tide forecast. Values cm above the station's chart datum (số 0 hải đồ).

def parse_kttv_tthv(text: str, url: str, file_date: date | None = None):
    text = nfc(text)
    rows: list[Obs] = []
    errors: list[str] = []
    m = re.search(r"từ\s+(\d{1,2})/(\d{1,2})/(\d{4})\s+đến\s+(\d{1,2})/(\d{1,2})/(\d{4})", text)
    if not m:
        raise ParseError("tthv: period header not found")
    start = date(int(m.group(3)), int(m.group(2)), int(m.group(1)))
    m2 = re.search(r"Tin phát lúc[:\s]*(\d{1,2})h(\d{2})\s+ngày\s+(\d{1,2})/(\d{1,2})/(\d{4})", text)
    if m2:
        issued = iso(datetime(int(m2.group(5)), int(m2.group(4)), int(m2.group(3)), int(m2.group(1)),
                              int(m2.group(2)), tzinfo=VN_TZ))
    else:
        issued = _issued(file_date or start, 9, 30)

    dates: list[date] = []
    cols: list[float] = []  # character-column centre of each date in the current header
    block: dict = {}
    stray: dict = {}
    station = None
    STATION_RE = re.compile(r"[A-ZÀ-Ỹ][A-ZÀ-Ỹ0-9 .\-]{1,30}")
    SKIP_RE = re.compile(r"TÊN TRẠM|NGÀY|THÔNG TIN|CỤC|TRUNG TÂM|KHÍ TƯỢNG|CỘNG|ĐỘC LẬP")

    def cells(line: str, start_at: int) -> dict[int, str]:
        """Map value tokens to header columns by character position (cells may be blank)."""
        out: dict[int, str] = {}
        for mt in re.finditer(r"\S+", line[start_at:]):
            c = start_at + (mt.start() + mt.end() - 1) / 2
            j = min(range(len(cols)), key=lambda k: abs(cols[k] - c))
            if abs(cols[j] - c) <= 6 and j not in out:
                out[j] = mt.group(0)
        return out

    def take_station(pre: str):
        nonlocal station
        pre = re.sub(r"Nước lớn|Nước ròng", " ", pre).strip()
        if pre and STATION_RE.fullmatch(pre) and not SKIP_RE.search(pre):
            station = disambiguate("kttv_tthv", norm_station(pre))

    for line in text.splitlines():
        ddmm = DDMM.findall(line)
        if len(ddmm) >= 5 and not re.search(r"Hmax|Hmin|Time", line):
            toks = [mt for mt in re.finditer(r"\S+", line) if "/" in mt.group(0)]
            first = resolve_ddmm(int(ddmm[0][0]), int(ddmm[0][1]), start)
            # dates are consecutive; build them from the first one (tolerates typos like "25s/01")
            dates = [first + timedelta(days=i) for i in range(len(toks))]
            cols = [(mt.start() + mt.end() - 1) / 2 for mt in toks]
            continue
        lab = re.search(r"(Hmax|Hmin)\s*\(cm\)|(Time_max|Time_min)", line)
        if not lab:
            # a station-name or "Nước lớn" line may carry a value that slipped off its row
            mnum = re.search(r"\s(-?\d+(?:h\d{2})?)(\s|$)", line)
            take_station((line[:mnum.start()] if mnum else line).strip())
            if mnum and cols:
                stray.update(cells(line, mnum.start()))
            continue
        take_station(line[:lab.start()])
        key = lab.group(1) or lab.group(2)
        got = cells(line, lab.end()) if cols else {}
        if stray:  # fill blanks of this row with the slipped values
            for j, v in stray.items():
                if j not in got and (("h" in v) == key.startswith("Time")):
                    got[j] = v
            stray = {}
        block[key] = got
        if key != "Time_min":
            continue
        if station and dates:
            for key_h, key_t, kind in (("Hmax", "Time_max", "tide_fc_high"), ("Hmin", "Time_min", "tide_fc_low")):
                vals, times = block.get(key_h, {}), block.get(key_t, {})
                if len(vals) < len(dates):
                    errors.append(f"tthv {station} {key_h}: {len(vals)} values for {len(dates)} dates")
                for i, d in enumerate(dates):
                    v = to_float(vals.get(i, ""))
                    if v is None:
                        continue
                    rows.append(Obs("kttv_tthv", station, d.isoformat(), kind, v,
                                    hhmm(times.get(i, "")), "station", issued, url))
        else:
            errors.append("tthv: block without station or dates")
        block, station = {}, None
    if not rows:
        raise ParseError("tthv: no rows parsed")
    return rows, errors


# ======================================================================== kttv_tvhn
# National short-range hydrology bulletin; section 6.3 Sông Cửu Long table (Hòn Dấu datum).

TVHN_STATIONS = ["Tân Châu", "Châu Đốc"]


def parse_kttv_tvhn(text: str, url: str, file_date: date | None = None):
    text = nfc(text)
    rows: list[Obs] = []
    errors: list[str] = []
    bdate = _pick_date(find_vn_date(text), file_date)
    if bdate is None:
        raise ParseError("tvhn: no bulletin date")
    h, mi = _issue_time(text, (10, 30))
    issued = _issued(bdate, h, mi)
    lines = text.splitlines()
    found = set()
    for i, line in enumerate(lines):
        for st in TVHN_STATIONS:
            if st not in line or st in found:
                continue
            m = re.search(re.escape(st) + r"\s+((?:" + NUM + r"\s+){11}" + NUM + r")\s*$", line)
            if not m:
                continue
            vals = [to_float(x) for x in m.group(1).split()]
            # dates header: nearest previous line with 12 dd/mm
            dates = None
            for j in range(i - 1, max(i - 8, -1), -1):
                dd = DDMM.findall(lines[j])
                if len(dd) == 12:
                    dates = [resolve_ddmm(int(a), int(b), bdate) for a, b in dd]
                    break
            if not dates:
                errors.append(f"tvhn {st}: no date header")
                continue
            found.add(st)
            kinds = ["obs_max"] + ["fc_max"] * 5 + ["obs_min"] + ["fc_min"] * 5
            for d, k, v in zip(dates, kinds, vals):
                if v is None:
                    continue
                rows.append(Obs("kttv_tvhn", st, d.isoformat(), k, v, "", "hon_dau", issued, url))
    if not rows:
        # fallback: prose of section 6.3 a. "Mực nước cao nhất ngày 27/4 ... trạm Tân Châu 1,15m ..."
        flat = re.sub(r"\s+", " ", text)
        ma = re.search(r"Sông Cửu Long\s*a\.(.*?)(?:b\.\s*Dự báo|$)", flat)
        md = re.search(r"cao nhất ngày\s*(\d{1,2})/(\d{1,2})", ma.group(1)) if ma else None
        if md:
            d = resolve_ddmm(int(md.group(1)), int(md.group(2)), bdate)
            for st in TVHN_STATIONS:
                mv = re.search(r"trạm\s+" + st + r"\s+(?:là\s+|ở mức\s+)?(" + NUM + r")\s*m", ma.group(1))
                if mv:
                    rows.append(Obs("kttv_tvhn", st, d.isoformat(), "obs_max", round(to_float(mv.group(1)) * 100, 1),
                                    "", "hon_dau", issued, url))
            if rows:
                errors.append("tvhn: no table, used section 6.3 prose (obs_max only)")
    if not rows:
        raise ParseError("tvhn: Cửu Long table not found")
    return rows, errors


# ======================================================================== kttv_xman
# National Nam Bộ salinity bulletin. Bảng 1 = observed max over the past period, Bảng 2 = forecast.

_CMP = r"(?:Nhỏ hơn|Lớn hơn|Xấp xỉ|Cao hơn|Thấp hơn|Tương đương|Bằng)"


def _period(text: str, ref: date) -> tuple[date, date] | None:
    m = re.search(r"từ\s+(?:ngày\s+)?(\d{1,2})(?:/(\d{1,2}))?\s*[-–]\s*(\d{1,2})/(\d{1,2})(?:/(\d{4}))?", text)
    if not m:
        return None
    end_y = int(m.group(5)) if m.group(5) else None
    end = date(end_y, int(m.group(4)), int(m.group(3))) if end_y else resolve_ddmm(int(m.group(3)), int(m.group(4)), ref)
    smon = int(m.group(2)) if m.group(2) else end.month
    start = resolve_ddmm(int(m.group(1)), smon, end)
    return start, end


def parse_kttv_xman(text: str, url: str, file_date: date | None = None):
    """Returns (obs_rows, errors, forecast_rows). forecast rows are dicts for salinity_forecast.csv."""
    text = nfc(text)
    rows: list[Obs] = []
    errors: list[str] = []
    fc_rows: list[dict] = []
    bdate = _pick_date(find_vn_date(text), file_date)
    if bdate is None:
        raise ParseError("xman: no bulletin date")
    h, mi = _issue_time(text, (15, 0))
    issued = _issued(bdate, h, mi)
    lines = text.splitlines()
    table = None
    period = None
    for line in lines:
        if re.search(r"Bảng\s*1", line, re.I) or re.search(r"Bảng độ mặn cao nhất", line, re.I):
            table, period = "obs", _period(line, bdate)
            continue
        if re.search(r"Bảng\s*2", line, re.I) or re.search(r"Bảng dự báo độ mặn", line, re.I):
            table, period = "fc", _period(line, bdate)
            continue
        if table is None:
            continue
        if re.match(r"\s*(\d\.\s|Chiều sâu|Phụ lục|Hình\s)", line):
            table = None
            continue
        m =re.match(r"\s*(\d{1,2})\s{1,}(\S.*?)(?:\s{2,}|$)(.*)$", line)
        if not m or int(m.group(1)) > 60:
            continue
        name = m.group(2).strip()
        if not re.search(r"[A-Za-zÀ-ỹ]", name) or re.fullmatch(NUM, name):
            continue
        rest = m.group(3)
        val = None
        if table == "obs":
            mm = re.search(r"(" + NUM + r"|-)\s+" + _CMP, rest) or re.search(r"(" + NUM + r"|-)\s+-\s*$", rest)
            if mm:
                val = mm.group(1)
            else:
                nums = re.findall(NUM + r"|(?<!\S)-(?!\S)", rest)
                val = nums[-1] if nums else None
        else:
            mm = re.search(r"(" + NUM + r")\s+(\d{1,2}(?:\s*[-–]\s*\d{1,2})?/\d{1,2})", rest)
            if mm:
                val = mm.group(1)
            else:
                nums = re.findall(NUM, re.sub(r"\d{1,2}(?:-\d{1,2})?/\d{1,2}", "", rest))
                val = nums[-1] if nums else None
        if val in (None, "-"):
            continue
        v = to_float(val)
        if v is None:
            continue
        st = norm_station(name)
        if table == "obs":
            if not period:
                errors.append("xman: observed table without period")
                continue
            rows.append(Obs("kttv_xman", st, period[1].isoformat(), "salinity_max_permille", v, "", "",
                            issued, url))
        else:
            fc_rows.append({"source": "kttv_xman", "station": st,
                            "period_start": period[0].isoformat() if period else "",
                            "period_end": period[1].isoformat() if period else "",
                            "salinity_max_permille": v, "issued_at": issued, "source_url": url})
    if not rows and not fc_rows:
        raise ParseError("xman: no salinity table rows")
    return rows, errors, fc_rows


# ======================================================================== kttvnb HCMC_TVHN
# Đài KTTV Nam Bộ 5-day tide bulletin for HCMC. Metres; Vũng Tàu on chart datum, others Hòn Dấu.

TOK = r"(?:-?\d+[.,]\d+|-?\d+|ct|\*|-)"


def _hcmc_datum(station: str) -> str:
    return "station" if station == "Vũng Tàu" else "hon_dau"


def _m2cm(tok: str):
    v = to_float(tok)
    return None if v is None else round(v * 100, 1)


def parse_hcmc_tvhn(text: str, url: str, file_date: date | None = None, source: str = "kttvnb_hcmc_tvhn"):
    text = nfc(text)
    rows: list[Obs] = []
    errors: list[str] = []
    bdate = _pick_date(find_vn_date(text), file_date)
    if bdate is None:
        raise ParseError("hcmc_tvhn: no bulletin date")
    mt = re.search(r"Tin phát lúc[:\s]*(\d{1,2})[:h](\d{2})", text)
    issued = _issued(bdate, int(mt.group(1)), int(mt.group(2))) if mt else _issued(bdate, 9, 0)
    lines = text.splitlines()

    # --- observed section
    OBS_HDR = r"(?:MỰC NƯỚC THỰC ĐO NGÀY|Mực nước ngày)\s+(\d{1,2})/(\d{1,2})/(\d{4})"  # 2024-25 wording
    mo = re.search(OBS_HDR, text)
    i_fc = next((i for i, l in enumerate(lines) if "MỰC NƯỚC DỰ BÁO" in l), len(lines))
    if mo:
        od = date(int(mo.group(3)), int(mo.group(2)), int(mo.group(1)))
        i_obs = next(i for i, l in enumerate(lines) if re.search(OBS_HDR, l))
        for line in lines[i_obs + 1:i_fc]:
            toks = re.findall(r"(?<!\S)" + TOK + r"(?!\S)", line)
            if len(toks) < 8:
                continue
            last8 = toks[-8:]
            # leading text = station + river
            lead = re.split(r"(?<!\S)" + TOK + r"(?!\S)", line)[0].strip()
            if not lead:
                continue
            parts = re.split(r"\s{2,}", lead)
            st = norm_station(parts[0])
            datum = _hcmc_datum(st)
            for (vi, ti), kind in zip(((0, 1), (2, 3), (4, 5), (6, 7)), ("obs_max", "obs_max", "obs_min", "obs_min")):
                v = _m2cm(last8[vi])
                if v is None:
                    continue
                rows.append(Obs(source, st, od.isoformat(), kind, v, hhmm(last8[ti]), datum, issued, url))
    else:
        errors.append("hcmc_tvhn: observed section header not found")

    # --- forecast section: rows "[Station] dd/mm H t H t H t H t"
    cur_rows: list[tuple[date, list[str]]] = []
    cur_name: list[str] = []
    blocks: list[tuple[str | None, list]] = []
    prev_d = None
    hdr_seen = False
    for line in lines[i_fc + 1:]:
        if re.search(r"Cảnh báo|Ghi chú", line):
            break
        m = re.match(r"\s*(.*?)\s*(\d{1,2})/(\d{1,2})\s+(.*)$", line)
        toks = re.findall(r"(?<!\S)" + TOK + r"(?!\S)", m.group(4)) if m else []
        if not m or len(toks) < 8:
            # name fragments on their own line ("Thủ Dầu" / "Một"); skip the column headers
            if hdr_seen and re.fullmatch(r"\s*[A-ZÀ-Ỹ][\wÀ-ỹ ]{0,25}", line) and not re.search(r"Trạm|Ngày|Đỉnh|Chân", line):
                cur_name.append(line.strip())
            if re.search(r"giờ x\.hiện", line):
                hdr_seen = True
            continue
        hdr_seen = True
        d = resolve_ddmm(int(m.group(2)), int(m.group(3)), bdate)
        if prev_d is not None and d <= prev_d:
            blocks.append((norm_station(" ".join(cur_name)) if cur_name else None, cur_rows))
            cur_rows, cur_name = [], []
        prev_d = d
        if m.group(1).strip():
            cur_name.append(m.group(1).strip())
        cur_rows.append((d, toks[:8]))
    if cur_rows:
        blocks.append((norm_station(" ".join(cur_name)) if cur_name else None, cur_rows))
    for st, brows in blocks:
        if not st:
            errors.append("hcmc_tvhn: forecast block without station")
            continue
        for d, t8 in brows:
            for (vi, ti), kind in zip(((0, 1), (2, 3), (4, 5), (6, 7)), ("fc_max", "fc_max", "fc_min", "fc_min")):
                v = _m2cm(t8[vi])
                if v is None:
                    continue
                rows.append(Obs(source, st, d.isoformat(), kind, v, hhmm(t8[ti]), _hcmc_datum(st), issued, url))

    # --- alarm levels note: "BĐ I : 1.40 m" ... applies to stations named in the note
    note_i = next((i for i, l in enumerate(lines) if "Cấp báo động" in l), None)
    if note_i is not None:
        note = " ".join(lines[max(note_i - 2, 0):note_i + 6])
        note = re.sub(r"Vũng Tàu lấy theo", "", note)
        levels = {}
        for lv, val in re.findall(r"BĐ\s*(I{1,3})\s*:\s*(" + NUM + r")\s*m", note):
            levels[lv] = _m2cm(val)
        cands = {s for s, _ in blocks if s} | {"Phú An", "Nhà Bè", "Thủ Dầu Một"}
        note_k = name_key(note)
        for st in sorted(cands):
            words = [name_key(w) for w in st.split()]
            if all(w in note_k for w in words):
                for lv, v in levels.items():
                    if v is not None:
                        rows.append(Obs(source, st, bdate.isoformat(), f"alarm_{lv}", v, "", "hon_dau", issued, url))
    if not rows:
        raise ParseError("hcmc_tvhn: nothing parsed")
    return rows, errors


# ======================================================================== kttvnb NABO_LULU
# "Tin cảnh báo triều cường vùng hạ lưu các sông Miền Tây Nam Bộ": free text with the observed daily
# tidal peak at Cần Thơ / Mỹ Thuận (and sometimes others) plus distance to alarm level I.

def parse_nabo_lulu(text: str, url: str, file_date: date | None = None, source: str = "kttvnb_nabo_lulu"):
    text = nfc(text)
    flat = re.sub(r"\s+", " ", text)
    rows: list[Obs] = []
    errors: list[str] = []
    bdate = _pick_date(find_vn_date(text), file_date)
    if bdate is None:
        raise ParseError("triều cường text: no date")
    mt = re.search(r"Tin phát lúc[:\s]*(\d{1,2})h(\d{2})", flat)
    issued = _issued(bdate, int(mt.group(1)), int(mt.group(2))) if mt else _issued(bdate, 9, 0)
    # only the "1. Tình hình ... đã qua" part holds observations (section 2 holds forecasts)
    m1 = re.search(r"1\.\s*Tình hình(.*?)(?:2\.\s*Dự báo|$)", flat)
    part = m1.group(1) if m1 else flat
    # Peak date: "Tính đến 7h ngày 13/11, mực nước đỉnh triều cao nhất ngày thực đo ..." covers the
    # 24 h ending 07:00 on 13/11, i.e. mostly the tide of 12/11 -> dated the day before the cut-off.
    # An explicit "cao nhất ngày dd/mm" overrides this.
    obs_date = bdate - timedelta(days=1)
    mc = re.search(r"(?:Tính đến|Đến)\s*0?\d{1,2}\s*h(?:\d{2})?\s*(?:ngày\s*)?(\d{1,2})/(\d{1,2})", part)
    if mc:
        obs_date = resolve_ddmm(int(mc.group(1)), int(mc.group(2)), bdate) - timedelta(days=1)
    me = re.search(r"cao nhất ngày\s+(\d{1,2})/(\d{1,2})", part)
    if me:
        obs_date = resolve_ddmm(int(me.group(1)), int(me.group(2)), bdate)
    pat = re.compile(
        r"[Tt]rạm\s+([A-ZÀ-Ỹ][\wÀ-ỹ]*(?:\s+[A-ZÀ-Ỹ][\wÀ-ỹ]*){0,3})(?:\s*\([^)]{0,30}\))?\s*(?::|là|đạt|ở mức)\s*(" + NUM + r")\s*m?"
        r"(?:\s*lúc\s*(\d{1,2})h(\d{2})?)?"
        r"(?:\s*,?\s*\(?\s*(?:ở mức\s+)?(dưới|trên|xấp xỉ|bằng|ở mức)\s*(?:mức\s*)?BĐ\s*(I{1,3}|[123])(?![I\-])"
        r"\s*(?:khoảng\s*)?(" + NUM + r")?\s*m?\s*\)?)?", re.U)
    seen = set()
    for m in pat.finditer(part):
        st = norm_station(m.group(1))
        if st in seen:
            continue
        seen.add(st)
        v = _m2cm(m.group(2))
        if v is None or not (50 <= v <= 500):
            errors.append(f"triều cường text: implausible metres value {m.group(2)!r} for {st}")
            continue
        t = f"{int(m.group(3)):02d}:{int(m.group(4) or 0):02d}" if m.group(3) else ""
        rows.append(Obs(source, st, obs_date.isoformat(), "obs_max", v, t, _hcmc_datum(st), issued, url))
        rel = m.group(5)
        if rel:
            lv = {"1": "I", "2": "II", "3": "III"}.get(m.group(6), m.group(6))
            alarm = None
            if rel in ("bằng", "ở mức"):
                alarm = v
            elif rel in ("dưới", "trên") and m.group(7):  # need the explicit distance; "xấp xỉ" is skipped
                delta = _m2cm(m.group(7))
                alarm = round(v + delta, 1) if rel == "dưới" else round(v - delta, 1)
            if alarm is not None:
                rows.append(Obs(source, st, bdate.isoformat(), f"alarm_{lv}", alarm, "", "hon_dau", issued, url))
    if not rows:
        errors.append("triều cường text: no numeric station values (qualitative bulletin)")
    return rows, errors


# ======================================================================== kttvnb HOCM_TBTC
# "Tin triều cường khu vực sông Sài Gòn": table of daily peak (time, m) for 2 days.

def parse_hocm_tbtc(text: str, url: str, file_date: date | None = None, source: str = "kttvnb_hocm_tbtc"):
    text = nfc(text)
    rows: list[Obs] = []
    errors: list[str] = []
    bdate = _pick_date(find_vn_date(text), file_date)
    if bdate is None:
        raise ParseError("tbtc: no date")
    mt = re.search(r"Tin phát lúc[:\s]*(\d{1,2})h(\d{2})", text)
    issued = _issued(bdate, int(mt.group(1)), int(mt.group(2))) if mt else _issued(bdate, 9, 0)
    lines = text.splitlines()
    hdr_i = next((i for i, l in enumerate(lines) if len(re.findall(r"Ngày\s+\d{1,2}/\d{1,2}", l)) >= 1), None)
    if hdr_i is None:  # some issues are prose only ("Trạm Phú An đạt 1,42m (xấp xỉ BĐI) ...")
        return parse_nabo_lulu(text, url, file_date, source=source)
    hdr_days = [resolve_ddmm(int(a), int(b), bdate) for a, b in re.findall(r"Ngày\s+(\d{1,2})/(\d{1,2})", lines[hdr_i])]
    # The last column is always the issue day (peak so far, until ~07:00), the one before it the previous
    # day. Header labels are sometimes stale (e.g. 16/01/2025 issue labelled "14/01, 15/01"), so dates
    # are assigned by position from the issue date.
    days = [bdate - timedelta(days=len(hdr_days) - 1 - i) for i in range(len(hdr_days))]
    if hdr_days != days:
        errors.append(f"tbtc: header days {[d.isoformat() for d in hdr_days]} relabelled by position")
    for line in lines[hdr_i + 1:]:
        if re.match(r"\s*\d\.\s", line):
            break
        pairs = re.findall(r"(\d{1,2}:\d{2}|\*|-)\s+(" + NUM + r"|\*|-)", line)
        if not pairs:
            continue
        lead = re.split(r"\s\d{1,2}:\d{2}\s", line)[0].strip()
        st = _known_prefix(lead) or norm_station(re.split(r"\s{2,}", lead)[0])
        for d, (t, v) in zip(days, pairs):
            # only complete days: the issue-day column is a partial (until ~07:00) maximum
            if d >= bdate:
                continue
            val = _m2cm(v)
            if val is None:
                continue
            rows.append(Obs(source, st, d.isoformat(), "obs_max", val, hhmm(t),
                            _hcmc_datum(st), issued, url))
    if not rows:
        raise ParseError("tbtc: no rows")
    return rows, errors


_KNOWN_HCMC = ["Vũng Tàu", "Nhà Bè", "Phú An", "Dầu Tiếng", "Thủ Dầu Một", "Biên Hòa", "Tân An", "Bến Lức",
               "Gò Dầu Hạ", "Cần Thơ", "Mỹ Thuận"]


def _known_prefix(lead: str) -> str | None:
    k = name_key(lead)
    for st in _KNOWN_HCMC:
        if k.startswith(name_key(st)):
            return st
    return None


# ======================================================================== agia_tvhn (An Giang)
# Uses pdfplumber word boxes: station names span two text lines, so column geometry is needed.

def pdf_words(pdf_path) -> list[list[dict]]:
    import pdfplumber

    out = []
    with pdfplumber.open(str(pdf_path)) as doc:
        for p in doc.pages:
            ws = p.extract_words(keep_blank_chars=False, use_text_flow=False)
            out.append([{"text": nfc(w["text"]), "x0": round(w["x0"], 1), "x1": round(w["x1"], 1),
                         "top": round(w["top"], 1)} for w in ws])
    return out


def parse_agia_words(pages: list[list[dict]], url: str, file_date: date | None = None, header_text: str = ""):
    """An Giang 'Phụ lục 1: Bảng mực nước thực đo và dự báo các trạm' (cm, Hòn Dấu)."""
    rows: list[Obs] = []
    errors: list[str] = []
    source = "agia_tvhn"
    # The header date inside the PDF is sometimes stale (template not updated); prefer the file name.
    bdate = file_date or find_vn_date(header_text)
    if bdate is None:
        raise ParseError("agia: no date")
    issued = _issued(bdate, 11, 30)
    geo = None  # column geometry, inherited by continuation pages without a header
    virt: list[list] = []  # [words, geo] per table, continuation pages merged in
    numre = re.compile(r"-?\d+")
    n_tables = 0
    for page in pages:
        if any(w["text"] == "BĐI" for w in page) and any(w["text"] == "Trị" for w in page):  # older layout
            r_o, e_o = _agia_old_page(page, bdate, issued, url)
            rows += r_o
            errors += e_o
            n_tables += 1
            continue
        hm = [w for w in page if w["text"] in ("Hmax", "Hmin")]
        if not hm:
            continue
        tram = next((w for w in page if w["text"] == "Trạm"), None)
        top_hm = min(x["top"] for x in hm)
        dws = [w for w in page if re.fullmatch(r"\d{1,2}/\d{1,2}", w["text"]) and w["top"] < top_hm]
        bd = sorted([w for w in page if w["text"] == "BĐ" and w["top"] < top_hm
                     and (tram is None or abs(w["top"] - tram["top"]) < 20)], key=lambda w: w["x0"])
        if (tram is not None or bd) and dws:
            x_label = min(w["x0"] for w in hm)
            x_bd = bd[0]["x0"] if bd else tram["x1"] + 25
            if tram is None:  # some issues have no "Trạm" column title
                tram = {"x0": x_bd - 31, "x1": x_bd - 10}
            dws = sorted([w for w in dws if w["x0"] > x_label], key=lambda w: w["x0"])
            hdr = [(resolve_ddmm(*map(int, w["text"].split("/")), bdate), (w["x0"] + w["x1"]) / 2) for w in dws]
            if not hdr:
                continue
            obs_d = hdr[0][0]
            geo = dict(st_lo=tram["x0"] - 14, st_hi=x_bd - 3, x_bd=x_bd, x_label=x_label, obs_d=obs_d,
                       fc=[(d, x) for d, x in hdr[1:] if d > obs_d])
            virt.append([_agia_cut_charts(page), geo])
        elif geo is None:
            continue
        else:  # continuation page: append below the previous one (rows can straddle the page break)
            cur, g = virt[-1]
            nxt = _agia_cut_charts(page)
            labels_prev = sorted([w for w in cur if w["text"] in ("Hmax", "Hmin") and abs(w["x0"] - g["x_label"]) < 6],
                                 key=lambda w: w["top"])
            labels_next = sorted([w for w in nxt if w["text"] in ("Hmax", "Hmin") and abs(w["x0"] - g["x_label"]) < 6],
                                 key=lambda w: w["top"])
            if not labels_next:
                continue
            last, first = (labels_prev[-1] if labels_prev else None), labels_next[0]
            if last is not None and last["text"] == "Hmax" and first["text"] == "Hmin":
                shift = last["top"] + 12 - first["top"]  # split row: Hmin sits ~12 pt under Hmax
            else:
                shift = (max(w["top"] for w in cur) if cur else 0) + 60 - min(w["top"] for w in nxt)
            for w in nxt:
                if w["top"] >= first["top"] - 14:  # drop repeated headers / page numbers above the table
                    cur.append(dict(w, top=round(w["top"] + shift, 1)))
    for page, g in virt:
        n_tables += 1
        rows_p, errs_p = _agia_page(page, g, bdate, issued, url, numre)
        rows += rows_p
        errors += errs_p
    if n_tables == 0:
        raise ParseError("agia: table page not found")
    if not rows:
        raise ParseError("agia: no rows")
    return rows, errors


def _agia_cut_charts(page: list[dict]) -> list[dict]:
    """Drop words from the chart appendix ("Phụ lục 2", "ĐƯỜNG QUÁ TRÌNH ...") downwards."""
    y_stop = min([w["top"] for w in page if w["text"] in ("ĐƯỜNG", "Phụ") and w["top"] > 80
                  and any(v["text"] in ("QUÁ", "2:") for v in page if abs(v["top"] - w["top"]) < 3)] or [1e9])
    return [w for w in page if w["top"] < y_stop]


def _agia_page(page: list[dict], geo: dict, bdate: date, issued: str, url: str, numre):
    rows: list[Obs] = []
    errors: list[str] = []
    source = "agia_tvhn"
    st_lo, st_hi, x_bd, x_label = geo["st_lo"], geo["st_hi"], geo["x_bd"], geo["x_label"]
    obs_d, fc = geo["obs_d"], geo["fc"]
    ok = lambda w: abs(w["x0"] - x_label) < 6  # misaligned "Hmax" words are chart legends
    hmax = sorted([w for w in page if w["text"] == "Hmax" and ok(w)], key=lambda w: w["top"])
    hmin = sorted([w for w in page if w["text"] == "Hmin" and ok(w)], key=lambda w: w["top"])

    def first_val(lbl):
        # the observed value is the first number right of the Hmax/Hmin label ("Giá trị ngày")
        cands = sorted([w for w in page if abs(w["top"] - lbl["top"]) < 3 and w["x0"] > lbl["x1"]
                        and numre.fullmatch(w["text"])], key=lambda w: w["x0"])
        if cands and (not fc or cands[0]["x0"] < fc[0][1] - 40):
            return float(cands[0]["text"])
        return None

    def val_at(lbl, x):
        cands = [w for w in page if abs(w["top"] - lbl["top"]) < 3 and w["x0"] > lbl["x1"]
                 and numre.fullmatch(w["text"])]
        if not cands:
            return None
        best = min(cands, key=lambda w: abs((w["x0"] + w["x1"]) / 2 - x))
        return float(best["text"]) if abs((best["x0"] + best["x1"]) / 2 - x) < 14 else None

    for wmax in hmax:
        wmin = next((w for w in hmin if 0 < w["top"] - wmax["top"] < 30), None)
        if wmin is None:
            errors.append(f"agia: Hmax at y={wmax['top']} without Hmin")
            continue
        y0, y1 = wmax["top"] - 7, wmin["top"] + 7
        name_ws = sorted([w for w in page if st_lo <= w["x0"] < st_hi and y0 <= w["top"] <= y1
                          and not numre.fullmatch(w["text"])], key=lambda w: (round(w["top"]), w["x0"]))
        if not name_ws:
            errors.append(f"agia: no station name near y={wmax['top']}")
            continue
        words: list[str] = []
        for w in name_ws:  # a row split over a page break repeats (part of) the name
            if w["text"] not in words:
                words.append(w["text"])
        st = disambiguate("agia_tvhn", norm_station(" ".join(words)))
        alarm_ws = []
        for w in sorted([w for w in page if x_bd - 6 <= w["x0"] < x_label - 3 and y0 <= w["top"] <= y1
                         and numre.fullmatch(w["text"])], key=lambda w: w["x0"]):
            if not alarm_ws or w["x0"] - alarm_ws[-1]["x0"] > 8:  # one value per BĐ column
                alarm_ws.append(w)
        for lv, w in zip(("alarm_I", "alarm_II", "alarm_III"), alarm_ws):
            rows.append(Obs(source, st, bdate.isoformat(), lv, float(w["text"]), "", "hon_dau", issued, url))
        for lbl, ko, kf in ((wmax, "obs_max", "fc_max"), (wmin, "obs_min", "fc_min")):
            v = first_val(lbl)
            if v is not None:
                rows.append(Obs(source, st, obs_d.isoformat(), ko, v, "", "hon_dau", issued, url))
            else:
                errors.append(f"agia {st} {ko}: missing")
            for d, x in fc:
                v = val_at(lbl, x)
                if v is not None:
                    rows.append(Obs(source, st, d.isoformat(), kf, v, "", "hon_dau", issued, url))
    return rows, errors


# ======================================================================== kttvnb HOCM_TVHN
# "Bản tin dự báo, cảnh báo thủy văn thời hạn ngắn khu vực TP.HCM" (rare): Bảng 1.1 in cm, Hòn Dấu.

def parse_hocm_tvhn(text: str, url: str, file_date: date | None = None, source: str = "kttvnb_hocm_tvhn"):
    text = nfc(text)
    rows: list[Obs] = []
    errors: list[str] = []
    bdate = _pick_date(find_vn_date(text), file_date)
    if bdate is None:
        raise ParseError("hocm_tvhn: no date")
    mt = re.search(r"Tin phát lúc[:\s]*(\d{1,2})h(\d{2})", text)
    issued = _issued(bdate, int(mt.group(1)), int(mt.group(2))) if mt else _issued(bdate, 11, 30)
    lines = text.splitlines()
    i0 = next((i for i, l in enumerate(lines) if "Bảng 1.1" in l), None)
    if i0 is None:
        raise ParseError("hocm_tvhn: Bảng 1.1 not found")
    obs_d, fc_dates = None, []
    for line in lines[i0 + 1:]:
        if "Bảng 1.2" in line:
            break
        mo = re.search(r"\((\d{1,2})/(\d{1,2})\)", line)
        if mo and obs_d is None:
            obs_d = resolve_ddmm(int(mo.group(1)), int(mo.group(2)), bdate)
        if "Hmin" in line and "Hmax" in line:
            fc_dates = [resolve_ddmm(int(a), int(b), bdate) for a, b in DDMM.findall(line)]
            continue
        toks = re.findall(r"(?<!\S)(?:-?\d+|ct|\*|-)(?!\S)", line)
        if len(toks) < 12 or obs_d is None or len(fc_dates) != 10:
            continue
        lead = re.split(r"(?<!\S)(?:-?\d+|ct|\*)(?!\S)", line)[0].strip()
        st = norm_station(re.split(r"\s{2,}", lead)[-1])
        t = toks[-12:]
        for tok, d, kind in [(t[0], obs_d, "obs_min"), (t[1], obs_d, "obs_max")] + \
                [(t[2 + i], fc_dates[i], "fc_max") for i in range(5)] + \
                [(t[7 + i], fc_dates[5 + i], "fc_min") for i in range(5)]:
            v = to_float(tok)
            if v is not None:
                rows.append(Obs(source, st, d.isoformat(), kind, v, "", "hon_dau", issued, url))
    if not rows:
        raise ParseError("hocm_tvhn: no rows")
    return rows, errors


def _merge_fragments(words: list[dict], gap: float = 2.5) -> list[dict]:
    """Re-join words that pdfplumber split inside a token (e.g. '2' '6/' '1' -> '26/1')."""
    out: list[dict] = []
    for w in sorted(words, key=lambda w: (round(w["top"]), w["x0"])):
        p = out[-1] if out else None
        if p and abs(p["top"] - w["top"]) < 2 and 0 <= w["x0"] - p["x1"] < gap and re.fullmatch(r"[\d/]+", p["text"] + w["text"]):
            out[-1] = dict(p, text=p["text"] + w["text"], x1=w["x1"])
        else:
            out.append(dict(w))
    return out


def _agia_old_page(page: list[dict], bdate: date, issued: str, url: str):
    """Older An Giang layout (until ~Feb 2026): one text row per station with columns
    BĐI BĐII BĐIII | Hmin value, ±2025, ±TBNN | Hmax value, ±2025, ±TBNN | 5 fc max | 5 fc min."""
    rows: list[Obs] = []
    errors: list[str] = []
    numre = re.compile(r"-?\d+")
    hdr = {w["text"]: w for w in page if w["text"] in ("BĐI", "BĐII", "BĐIII", "Trạm")}
    if not {"BĐI", "BĐII", "BĐIII", "Trạm"} <= set(hdr):
        return rows, errors
    y_h = hdr["BĐI"]["top"]
    cx = lambda w: (w["x0"] + w["x1"]) / 2
    tri = sorted([w for w in page if w["text"] == "Trị" and abs(w["top"] - y_h) < 20
                  and w["x0"] > hdr["BĐIII"]["x1"]], key=lambda w: w["x0"])
    hm = {w["text"]: w for w in page if w["text"] in ("Hmin", "Hmax") and w["top"] < y_h}
    if len(tri) < 2 or len(hm) < 2:
        errors.append("agia(old): header columns not found")
        return rows, errors
    obs_w = [w for w in page if re.fullmatch(r"\d{1,2}/\d{1,2}", w["text"]) and w["top"] < hm["Hmin"]["top"]]
    fc_w = sorted([w for w in _merge_fragments([w for w in page if y_h - 30 < w["top"] < y_h + 5])
                   if re.fullmatch(r"\d{1,2}/\d{1,2}", w["text"])], key=lambda w: w["x0"])
    if len(fc_w) != 10:  # rotated header text: characters stacked vertically at one x
        frags = [w for w in page if y_h - 30 < w["top"] < y_h + 5 and re.fullmatch(r"[\d/]+", w["text"])]
        stacks: dict[int, list[dict]] = {}
        for w in frags:
            stacks.setdefault(round(w["x0"]), []).append(w)
        fc_w = []
        for x, ws in sorted(stacks.items()):
            up = "".join(w["text"] for w in sorted(ws, key=lambda w: -w["top"]))  # read bottom-to-top
            if re.fullmatch(r"\d{1,2}/\d{1,2}", up):
                fc_w.append({"text": up, "x0": min(w["x0"] for w in ws), "x1": max(w["x1"] for w in ws),
                             "top": min(w["top"] for w in ws)})
    if not obs_w or len(fc_w) != 10:
        errors.append("agia(old): date header not found")
        return rows, errors
    obs_d = resolve_ddmm(*map(int, obs_w[0]["text"].split("/")), bdate)
    # Trị số columns: value centre is right-aligned under "Trị số"; use the span "Trị".."số"
    cols = [("alarm_I", cx(hdr["BĐI"]), None), ("alarm_II", cx(hdr["BĐII"]), None), ("alarm_III", cx(hdr["BĐIII"]), None),
            ("obs_min", tri[0]["x0"] + 12, obs_d), ("obs_max", tri[1]["x0"] + 12, obs_d)]
    cols += [("fc_max", cx(w), resolve_ddmm(*map(int, w["text"].split("/")), bdate)) for w in fc_w[:5]]
    cols += [("fc_min", cx(w), resolve_ddmm(*map(int, w["text"].split("/")), bdate)) for w in fc_w[5:]]
    st_lo, st_hi = hdr["Trạm"]["x0"] - 14, hdr["BĐI"]["x0"] - 3
    anchors = sorted([w for w in page if numre.fullmatch(w["text"]) and abs(cx(w) - cx(hdr["BĐI"])) < 10
                      and w["top"] > y_h + 15], key=lambda w: w["top"])
    for i, a in enumerate(anchors):
        y = a["top"]
        lo = (anchors[i - 1]["top"] + y) / 2 if i else y - 14
        hi = (anchors[i + 1]["top"] + y) / 2 if i + 1 < len(anchors) else y + 14
        name_ws = sorted([w for w in page if st_lo <= w["x0"] < st_hi and lo <= w["top"] < hi and max(lo, y - 14) <= w["top"] <= min(hi, y + 14)
                          and not numre.fullmatch(w["text"])], key=lambda w: (round(w["top"]), w["x0"]))
        if not name_ws:
            errors.append(f"agia(old): no station name near y={y}")
            continue
        st = disambiguate("agia_tvhn", norm_station(" ".join(w["text"] for w in name_ws)))
        vals = [w for w in page if abs(w["top"] - y) < 3 and w["x0"] > st_hi and (numre.fullmatch(w["text"]) or w["text"] == "-")]
        used = set()
        for kind, x, d in cols:
            best = min(vals, key=lambda w: abs(cx(w) - x), default=None)
            if best is None or abs(cx(best) - x) > 12 or id(best) in used or best["text"] == "-":
                continue
            used.add(id(best))
            rows.append(Obs("agia_tvhn", st, (d or bdate).isoformat(), kind, float(best["text"]), "", "hon_dau", issued, url))
    return rows, errors
