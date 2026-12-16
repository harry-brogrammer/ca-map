"""Gate status rule engine (P3 layer A) with notice override (layer B).

    gate_status(gate_id, at, ctx) -> {"state", "confidence", "reason", ...}

state ∈ open | closed_lock_operating | closed_no_passage | unknown  (CONTRACTS.md).
Extra keys (safe to ignore): rule_id, basis (notice|rule|season_prior|none),
expected_delay_min (for closed_lock_operating), notice_url,
model_based (True when the result rests on the INTERNAL p5 tide model, whose numbers must never reach
users) and reason_public (user-safe text: no model numbers; equals `reason` when not model-based).
`reason` keeps the internal wording for logs.

CLI:
    python -m p3_gates.status --gate hcmc_tan_thuan --at 2026-12-15T18:00
    python -m p3_gates.status --day 2026-12-15 [--system hcmc_tidal]   # hourly table

Rules (sources in research_notes/.../sluices_locks.md):
  hcmc_tidal      Phú An tide ≥ +1.20 m (≥ +0.60 m with heavy rain) -> closed; reopen ~1.5 h
                  after the level falls back below the threshold (inside/outside within 10 cm).
  cai_lon_cai_be  QĐ 1834/QĐ-BNN-TL thresholds: Trâm Bầu 1‰ (Dec–25/3) / 3‰ (to end Apr) for
                  Cái Bé, Cái Tư 1‰ for Cái Lớn, outside >10‰ full closure (field practice),
                  Châu Đốc +2.0/+2.5 m for the CT cluster, season Dec–Apr dry / May–Nov wet.
  vam_ba_lich     night closure 22:00–05:00 on West-Sea surge nights, Dec–May.
  ninh_quoi_lock  lock cycles 05:30–20:30 in the dry season.
  generic_seasonal / generic_flood   season prior only, low confidence.
Explicit notices (notices.jsonl) override rules inside their time window (most confident, then latest).
"""
from __future__ import annotations

import argparse
import json
import os
from datetime import date, datetime, time, timedelta
from typing import Callable, Optional

from .context import CSVContext, DailyExtreme, GateContext, VN_TZ, ensure_tz, parse_dt

OPEN = "open"
LOCK = "closed_lock_operating"
BLOCKED = "closed_no_passage"
UNKNOWN = "unknown"
STATES = (OPEN, LOCK, BLOCKED, UNKNOWN)

# --- HCMC ------------------------------------------------------------------------------
HCMC_STATION = "Phú An"
HCMC_THRESH_CM = 120.0
HCMC_THRESH_RAIN_CM = 60.0
HCMC_HEAVY_RAIN_MM = 50.0          # "mưa to" ≥ 50 mm/24 h (KTTV scale); proxy for "mưa lớn"
HCMC_REOPEN_LAG_H = 1.5            # report: reopen 1–2 h after the peak
HCMC_PEAK_HALFWIDTH_H = 2.0        # semi-diurnal peak above threshold lasts ~3–4 h
HCMC_COMMISSIONED = date(2026, 11, 23)   # trial 23–24/11, combined operation from 25/11/2026

# --- Cái Lớn – Cái Bé -------------------------------------------------------------------
ST_TRAM_BAU = "Trâm Bầu"
ST_CAI_TU = "Cái Tư"
ST_XEO_QUAO = "Xẻo Quao"
ST_KIM_QUY = "Kim Quy"
ST_BAC_HONG_DAN = "Bắc Hồng Dân"
ST_CHAU_DOC = "Châu Đốc"
ST_XEO_RO = "Xẻo Rô"
ST_RACH_GIA = "Rạch Giá"
OUTSIDE_SAL_STATIONS = ("Cửa Cái Lớn", "Cái Lớn", "Xẻo Rô")
OUTSIDE_FULL_CLOSURE_PERMILLE = 10.0

# --- Vàm Bà Lịch ---------------------------------------------------------------------------
VBL_NIGHT_START = time(22, 0)
VBL_NIGHT_END = time(5, 0)
# Surge night if the official daily max reaches alarm level I (BĐ1, hon_dau) of the An Giang bulletin;
# dry-season closures happen below these levels too, so this only raises confidence. Override via env.
VBL_SURGE_CM = {"Rạch Giá": float(os.environ.get("CAMAP_P3_VBL_SURGE_CM_RACH_GIA", "70")),
                "Xẻo Rô": float(os.environ.get("CAMAP_P3_VBL_SURGE_CM_XEO_RO", "80"))}
VBL_SURGE_RANK = 0.75   # top quarter of the 30-day predicted daily maxima = spring/surge window (uncalibrated)
# Published closure / surge windows (inclusive dates) – VOH 2025, Tuổi Trẻ 1/2025, nongnghiepmoitruong 4/2024.
VBL_KNOWN_SURGE_WINDOWS = [
    ("2024-04-02", "2024-04-04"), ("2024-04-11", "2024-04-14"), ("2024-04-25", "2024-04-29"),
    ("2025-01-13", "2025-01-15"),
    ("2025-02-07", "2025-02-10"), ("2025-02-24", "2025-02-27"), ("2025-03-04", "2025-03-07"),
    ("2025-03-21", "2025-03-24"), ("2025-03-31", "2025-04-03"), ("2025-04-16", "2025-04-19"),
    ("2025-04-28", "2025-05-01"),
]
VBL_FULL_CLOSURES_LOCK = [("2024-04-23", "2024-05-15")]   # gate closed, boats via the lock (Tuổi Trẻ)

NOTICE_DEFAULT_DURATION_H = 24
NOTICE_MIN_OVERRIDE_CONF = 0.6
DEFAULT_LOCK_DELAY_MIN = 30


def _res(state, conf, reason, basis="rule", **extra):
    d = {"state": state, "confidence": round(float(conf), 2), "reason": reason, "basis": basis,
         "model_based": bool(extra.pop("model_based", False))}
    d.update({k: v for k, v in extra.items() if v is not None})
    return d


# User-safe wording for results derived from the internal p5 tide model ("mode C": model levels must
# never be shown to users). `reason` keeps the internal text (with numbers) for logs and debugging.
PUBLIC_MODEL_REASON = {
    OPEN: "Cống dự kiến mở theo con nước (ước tính nội bộ, không phải dự báo chính thức).",
    LOCK: "Cống thường đóng khi triều cường (ước tính nội bộ); tàu qua âu.",
    BLOCKED: "Cống thường đóng khi triều cường (ước tính nội bộ); có thể phải chờ cống mở.",
    UNKNOWN: "Chưa rõ trạng thái cống (ước tính nội bộ); hỏi đơn vị vận hành.",
}


def public_reason(res: dict) -> str:
    """Reason text safe to show to users: no internal model numbers."""
    if res.get("model_based"):
        return PUBLIC_MODEL_REASON.get(res.get("state"), PUBLIC_MODEL_REASON[UNKNOWN])
    return res.get("reason", "")


def is_dry_season(d: date) -> bool:
    """QĐ 1834: dry season early December – end of April."""
    return d.month in (12, 1, 2, 3, 4)


def closed_state(gate: dict, conf: float, reason: str, basis="rule", **extra) -> dict:
    """Closed: through the lock if the gate has one, otherwise no passage."""
    lock = gate.get("has_lock")
    if lock is True:
        delay = gate.get("lock_passage_min") or DEFAULT_LOCK_DELAY_MIN
        return _res(LOCK, conf, reason + " Tàu qua âu.", basis, expected_delay_min=int(delay), **extra)
    if lock is False:
        return _res(BLOCKED, conf, reason + " Không có âu.", basis, **extra)
    return _res(BLOCKED, conf * 0.8, reason + " Chưa xác nhận có âu thuyền nên coi như không qua được.", basis, **extra)


def _recent_salinity(ctx, station: str, d: date, lookback_days: int = 2) -> Optional[tuple[float, date]]:
    for k in range(lookback_days + 1):
        dd = d - timedelta(days=k)
        try:
            v = ctx.salinity(station, dd)
        except Exception:
            v = None
        if v is not None:
            return v, dd
    return None


def _daily_max(ctx, station, d) -> Optional[DailyExtreme]:
    try:
        return ctx.daily_max(station, d)
    except Exception:
        return None


def _level(ctx, station, at) -> Optional[float]:
    try:
        return ctx.level_cm(station, at)
    except Exception:
        return None


# =====================================================================================
# Rules
# =====================================================================================

def rule_hcmc_tidal(gate: dict, at: datetime, ctx) -> dict:
    if at.date() < HCMC_COMMISSIONED:
        return _res(OPEN, 0.5, "Hệ thống cống ngăn triều TP.HCM chưa vận hành liên hoàn (trước 23/11/2026).")
    rain = None
    try:
        rain = ctx.rain_mm("TP.HCM", at)
    except Exception:
        pass
    heavy = rain is not None and rain >= HCMC_HEAVY_RAIN_MM
    thr = HCMC_THRESH_RAIN_CM if heavy else HCMC_THRESH_CM
    thr_txt = f"+{thr/100:.2f} m" + (f" (mưa lớn {rain:.0f} mm)" if heavy else "")

    lvl = _level(ctx, HCMC_STATION, at)
    if lvl is not None:
        if lvl >= thr:
            return closed_state(gate, 0.8, f"Mực nước Phú An {lvl/100:.2f} m ≥ ngưỡng đóng {thr_txt}.",
                                model_based=True)
        recent = [(m, _level(ctx, HCMC_STATION, at - timedelta(minutes=m))) for m in (30, 60, 90)]
        recent = [(m, v) for m, v in recent if v is not None]
        if any(v >= thr for _, v in recent):
            return closed_state(gate, 0.6, f"Triều Phú An vừa vượt {thr_txt} và đang rút ({lvl/100:.2f} m); "
                                           f"cống mở lại khi chênh trong–ngoài ≤ 10 cm (~{HCMC_REOPEN_LAG_H:g} h).",
                                model_based=True)
        prev = recent[0][1] if recent else None
        if lvl >= thr - 10 and prev is not None and lvl > prev:
            return _res(OPEN, 0.55, f"Phú An {lvl/100:.2f} m đang lên, sắp chạm ngưỡng {thr_txt}; cống có thể đóng trong ~1 h.",
                        model_based=True)
        return _res(OPEN, 0.8, f"Phú An {lvl/100:.2f} m < ngưỡng {thr_txt}.", model_based=True)

    peaks = []
    for d in (at.date() - timedelta(days=1), at.date()):
        try:
            peaks += ctx.daily_peaks(HCMC_STATION, d) if hasattr(ctx, "daily_peaks") else \
                [p for p in [_daily_max(ctx, HCMC_STATION, d)] if p is not None]
        except Exception:
            pass
    today_peaks = [p for p in peaks if p.time is None or ensure_tz(p.time).date() == at.date()]
    for p in peaks:
        if p.time is None or p.value_cm < thr:
            continue
        t = ensure_tz(p.time)
        start = t - timedelta(hours=HCMC_PEAK_HALFWIDTH_H)
        end = t + timedelta(hours=HCMC_PEAK_HALFWIDTH_H + HCMC_REOPEN_LAG_H)
        if start <= at <= end:
            return closed_state(gate, 0.6, f"Đỉnh triều Phú An {p.value_cm/100:.2f} m lúc {t:%H:%M %d/%m} ({p.kind}) ≥ "
                                           f"{thr_txt}; cống đóng khoảng {start:%H:%M}–{end:%H:%M}.")
    if today_peaks:
        top = max(today_peaks, key=lambda p: p.value_cm)
        if top.value_cm < thr:
            return _res(OPEN, 0.75, f"Đỉnh triều Phú An trong ngày {top.value_cm/100:.2f} m ({top.kind}) < ngưỡng {thr_txt}.")
        if all(p.time is not None for p in today_peaks if p.value_cm >= thr):
            return _res(OPEN, 0.55, "Ngoài khung giờ các đỉnh triều ≥ ngưỡng: " +
                        ", ".join(f"{ensure_tz(p.time):%H:%M} {p.value_cm/100:.2f} m" for p in today_peaks if p.value_cm >= thr) + ".")
        return _res(UNKNOWN, 0.35, f"Đỉnh triều Phú An {top.value_cm/100:.2f} m ≥ {thr_txt} nhưng không rõ giờ đỉnh.")

    if at.month in (9, 10, 11, 12, 1):
        return _res(UNKNOWN, 0.2, "Không có dự báo/thực đo Phú An; đang mùa triều cường (tháng 9–1), cống có thể đóng "
                                  "quanh các đỉnh triều chiều tối.", basis="season_prior")
    return _res(OPEN, 0.35, "Không có số liệu Phú An; ngoài mùa triều cường cống thường mở.", basis="season_prior")


def _clcb_wet(gate, at, cluster) -> dict:
    m = at.month
    if cluster in ("CL", "AB1", "AB2", "AM") and m in (5, 6, 7, 8):
        return _res(OPEN, 0.6, "Mùa mưa (tháng 5–8): QĐ 1834 mở thông thoáng.", basis="season_prior")
    if cluster == "CL" and m in (9, 10, 11):
        return _res(OPEN, 0.55, "Tháng 9–11: cống Cái Lớn/Cái Bé mở tự do theo QĐ 1834.", basis="season_prior")
    if cluster in ("AB1", "AB2", "AM"):
        if m == 9:
            return _res(OPEN, 0.45, "Tháng 9: mở để thau chua rửa mặn (QĐ 1834).", basis="season_prior")
        if m in (10, 11):
            return closed_state(gate, 0.45, "Tháng 10–11: đóng để trữ nước (QĐ 1834).", basis="season_prior")
    if cluster == "CT":
        return _res(OPEN, 0.4, "Mùa mưa: cụm CT mở tiêu nước khi Châu Đốc ≥ +2,5 m và đang lên.", basis="season_prior")
    return _res(UNKNOWN, 0.2, "Mùa mưa: chưa có quy tắc cụ thể cho cụm " + (cluster or "?") + ".", basis="season_prior")


def rule_cai_lon_cai_be(gate: dict, at: datetime, ctx) -> dict:
    cluster = gate.get("cluster") or ""
    gid = gate.get("gate_id", "")
    if not cluster:
        cluster = "CL" if gid in ("clcb_cai_lon", "clcb_cai_be") else ("AB1" if gid == "clcb_xeo_ro" else "")
    d = at.date()
    if not is_dry_season(d):
        return _clcb_wet(gate, at, cluster)

    # full closure when outside salinity is very high (field practice, VAWR 2026)
    outside = None
    for st in OUTSIDE_SAL_STATIONS:
        outside = _recent_salinity(ctx, st, d)
        if outside:
            outside = (st,) + outside
            break

    if cluster == "CL":
        if outside and outside[1] > OUTSIDE_FULL_CLOSURE_PERMILLE:
            return closed_state(gate, 0.7, f"Độ mặn ngoài cống ({outside[0]}) {outside[1]:g}‰ > 10‰: đóng toàn bộ.")
        if gid.endswith("cai_be"):
            thr = 1.0 if (d.month in (12, 1, 2) or (d.month == 3 and d.day < 25)) else 3.0
            st = ST_TRAM_BAU
        else:
            thr, st = 1.0, ST_CAI_TU
        s = _recent_salinity(ctx, st, d)
        if s is not None:
            if s[0] >= thr:
                return closed_state(gate, 0.6, f"Độ mặn {st} {s[0]:g}‰ ≥ {thr:g}‰ (QĐ 1834): cống đóng quanh triều cao.")
            return _res(OPEN, 0.5, f"Độ mặn {st} {s[0]:g}‰ < {thr:g}‰: vận hành linh hoạt, phần lớn thời gian mở.")
        if d.month in (2, 3, 4):
            return closed_state(gate, 0.35, "Cao điểm mặn tháng 2–4, không có số liệu mặn: nhiều khả năng đóng theo đợt triều.",
                                basis="season_prior")
        return closed_state(gate, 0.3, "Mùa khô (tháng 12–1), không có số liệu mặn: có thể đóng theo đợt triều.",
                            basis="season_prior")

    if cluster == "AB1":   # Xẻo Rô
        if d.month in (12, 1):
            up = _level(ctx, ST_XEO_RO, at)
            if up is not None and up >= 50:
                return _res(OPEN, 0.4, f"Mực nước Xẻo Rô {up/100:.2f} m ≥ +0,5 m: tiêu nước linh hoạt (QĐ 1834).",
                            model_based=True)
            return closed_state(gate, 0.5, "Tháng 12–1: đóng khi mực nước thượng lưu < +0,5 m (QĐ 1834). Âu một chiều, chờ lâu.")
        s = _recent_salinity(ctx, ST_CAI_TU, d)
        if s is not None and s[0] >= 1.0:
            return closed_state(gate, 0.45, f"Mặn Cái Tư {s[0]:g}‰ bất lợi: mở 1–2 ngày rồi đóng 7–10 ngày (QĐ 1834).")
        if s is not None:
            return _res(OPEN, 0.5, f"Tháng 2–4, mặn Cái Tư {s[0]:g}‰ thuận lợi: mở tự do.")
        return _res(OPEN, 0.35, "Tháng 2–4: mở tự do trừ khi mặn bất lợi (không có số liệu mặn).", basis="season_prior")

    if cluster == "CT":
        dm = _daily_max(ctx, ST_CHAU_DOC, d) or _daily_max(ctx, ST_CHAU_DOC, d - timedelta(days=1))
        if dm is not None:
            mb = dm.kind == "prediction"
            if dm.value_cm < 200:
                return closed_state(gate, 0.6, f"Hmax Châu Đốc {dm.value_cm/100:.2f} m < +2,0 m: đóng hoàn toàn cụm CT (QĐ 1834).",
                                    model_based=mb)
            if dm.value_cm < 250:
                return closed_state(gate, 0.45, f"Hmax Châu Đốc {dm.value_cm/100:.2f} m < +2,5 m: đóng dần cụm CT (QĐ 1834).",
                                    model_based=mb)
            return _res(OPEN, 0.45, f"Hmax Châu Đốc {dm.value_cm/100:.2f} m ≥ +2,5 m: cụm CT chưa phải đóng.",
                        model_based=mb)
        return closed_state(gate, 0.3 if d.month in (2, 3, 4) else 0.25,
                            "Mùa khô, không có Hmax Châu Đốc: cụm CT thường đóng dần.", basis="season_prior")

    if cluster in ("AB2", "AM"):
        for st in (ST_XEO_QUAO, ST_KIM_QUY):
            s = _recent_salinity(ctx, st, d)
            if s is not None and s[0] >= 25 and d.month in (3, 4):
                return _res(OPEN, 0.4, f"Mặn {st} {s[0]:g}‰ ≥ 25‰: mở linh hoạt lấy nước pha loãng (QĐ 1834).")
        return closed_state(gate, 0.3, "Mùa khô: cống ven biển cụm " + cluster + " thường đóng ngăn mặn.", basis="season_prior")

    if cluster.startswith("QP"):
        s1 = _recent_salinity(ctx, ST_CAI_TU, d)
        s2 = _recent_salinity(ctx, ST_BAC_HONG_DAN, d)
        if (s1 and s1[0] > 1.0) or (s2 and s2[0] >= 7.0):
            return closed_state(gate, 0.35, "Mặn bất lợi (Cái Tư > 1‰ hoặc Bắc Hồng Dân ≥ 7‰): vận hành một chiều xả mặn.")
        return _res(UNKNOWN, 0.2, "Cụm " + cluster + ": vận hành linh hoạt, chưa đủ dữ liệu.", basis="season_prior")

    return _res(UNKNOWN, 0.2, "Không rõ cụm công trình.", basis="none")


def _in_windows(d: date, windows) -> bool:
    s = d.isoformat()
    return any(a <= s <= b for a, b in windows)


def rule_vam_ba_lich(gate: dict, at: datetime, ctx) -> dict:
    d = at.date()
    if _in_windows(d, VBL_FULL_CLOSURES_LOCK):
        return closed_state(gate, 0.7, "Đợt đóng cống dài ngày đã công bố; tàu qua âu.")
    if d.month not in (12, 1, 2, 3, 4, 5):
        return _res(OPEN, 0.5, "Ngoài mùa khô (tháng 12–5): cống Vàm Bà Lịch thường mở.", basis="season_prior")
    t = at.timetz().replace(tzinfo=None)
    in_night = t >= VBL_NIGHT_START or t < VBL_NIGHT_END
    night_of = d if t >= VBL_NIGHT_START else d - timedelta(days=1)

    surge, why, conf, mb = False, "", 0.0, False
    # notices that say "closed ~N hours per day from D1 to D2" (no hours given) mark surge nights
    partial = []
    for n in (ctx.notices() if hasattr(ctx, "notices") else []) or []:
        if gate.get("gate_id") in (n.get("gate_ids") or []) and n.get("action") == "close" and n.get("start"):
            s, e = parse_dt(n["start"]), parse_dt(n.get("end"))
            e = e or (s + timedelta(days=1))
            for dd in (night_of, night_of + timedelta(days=1)):
                if s.date() <= dd < e.date() or s.date() == dd:
                    partial.append(n)
    if partial:
        surge, why, conf = True, "theo thông báo đóng cống (không rõ giờ cụ thể)", 0.6
    elif _in_windows(night_of, VBL_KNOWN_SURGE_WINDOWS) or _in_windows(night_of + timedelta(days=1), VBL_KNOWN_SURGE_WINDOWS):
        surge, why, conf = True, "đợt triều cường đã công bố", 0.65
    else:
        for st in (ST_RACH_GIA, ST_XEO_RO):
            thr = VBL_SURGE_CM.get(st, 70.0)
            for dd in (night_of, night_of + timedelta(days=1)):
                dm = _daily_max(ctx, st, dd)
                if dm is not None and dm.kind != "prediction":
                    if dm.value_cm >= thr:
                        surge, why, conf = True, f"đỉnh triều {st} {dm.value_cm/100:.2f} m ≥ {thr/100:.2f} m", 0.5
                        break
                    why = why or f"đỉnh triều {st} {dm.value_cm/100:.2f} m < {thr/100:.2f} m"
            if surge:
                break
        if not surge and not why and hasattr(ctx, "daily_max_percentile"):
            # no bulletin: use the tide model only to rank days (spring/surge windows), not absolute levels
            for st in (ST_RACH_GIA, ST_XEO_RO):
                ranks = [ctx.daily_max_percentile(st, dd) for dd in (night_of, night_of + timedelta(days=1))]
                ranks = [r for r in ranks if r is not None]
                if ranks:
                    r = max(ranks)
                    mb = True
                    if r >= VBL_SURGE_RANK:
                        surge, why, conf = True, f"kỳ triều cường theo mô hình triều nội bộ ({st}, hạng {r:.0%} trong 30 ngày)", 0.4
                    else:
                        why = f"không phải kỳ triều cường theo mô hình ({st}, hạng {r:.0%})"
                    break
    if surge:
        if in_night:
            return _res(BLOCKED, conf, f"Đêm triều cường ({why}): cống đóng khoảng 22:00–05:00, tàu phải chờ mở cống.",
                        model_based=mb)
        return _res(OPEN, 0.55, f"Ban ngày trong đợt triều cường ({why}); cống đóng ban đêm 22:00–05:00.",
                    model_based=mb)
    if why:
        return _res(OPEN, 0.5 if in_night else 0.6, f"Không phải đêm triều cường ({why}).", model_based=mb)
    if in_night:
        return _res(UNKNOWN, 0.25, "Mùa khô, ban đêm, không có dự báo triều Rạch Giá/Xẻo Rô: có thể đóng 22:00–05:00.",
                    basis="season_prior")
    return _res(OPEN, 0.5, "Mùa khô, ban ngày: cống thường mở.", basis="season_prior")


def rule_ninh_quoi_lock(gate: dict, at: datetime, ctx) -> dict:
    d = at.date()
    if d.month in (12, 1, 2, 3, 4, 5):
        t = at.timetz().replace(tzinfo=None)
        if time(5, 30) <= t <= time(20, 30):
            return closed_state(gate, 0.4, "Mùa khô: âu Ninh Quới vận hành 7 lượt/ngày 05:30–20:30.", basis="season_prior")
        return _res(BLOCKED, 0.35, "Mùa khô, ngoài khung vận hành âu 05:30–20:30: chờ lượt âu sáng.", basis="season_prior")
    return _res(UNKNOWN, 0.2, "Mùa mưa: chưa có quy tắc vận hành công bố.", basis="season_prior")


def rule_generic_seasonal(gate: dict, at: datetime, ctx) -> dict:
    if at.month in (12, 1, 2, 3, 4, 5):
        if gate.get("has_lock") is True:
            return closed_state(gate, 0.25, "Mùa khô (tháng 12–5): có thể đóng ngăn mặn (chỉ tiên nghiệm theo mùa).",
                                basis="season_prior")
        return _res(UNKNOWN, 0.2, "Mùa khô: có thể đóng ngăn mặn; không có quy tắc/thông báo.", basis="season_prior")
    return _res(OPEN, 0.3, "Mùa mưa (tháng 6–11): thường mở (chỉ tiên nghiệm theo mùa).", basis="season_prior")


def rule_generic_flood(gate: dict, at: datetime, ctx) -> dict:
    if at.month in (7, 8, 9):
        return _res(UNKNOWN, 0.2, "Đầu/giữa mùa lũ (tháng 7–9): có thể đóng điều tiết lũ.", basis="season_prior")
    return _res(OPEN, 0.3, "Ngoài mùa điều tiết lũ: thường mở (chỉ tiên nghiệm).", basis="season_prior")


RULES: dict[str, Callable[[dict, datetime, object], dict]] = {
    "hcmc_tidal": rule_hcmc_tidal,
    "cai_lon_cai_be": rule_cai_lon_cai_be,
    "vam_ba_lich": rule_vam_ba_lich,
    "ninh_quoi_lock": rule_ninh_quoi_lock,
    "generic_seasonal": rule_generic_seasonal,
    "generic_flood": rule_generic_flood,
}


# =====================================================================================
# Notice override
# =====================================================================================

def notice_window(n: dict) -> Optional[tuple[datetime, datetime]]:
    start = parse_dt(n.get("start"))
    if start is None:
        return None
    end = parse_dt(n.get("end")) or start + timedelta(hours=NOTICE_DEFAULT_DURATION_H)
    return start, end


def notice_override(gate: dict, at: datetime, notices) -> Optional[dict]:
    gid = gate["gate_id"]
    cands = []
    for n in notices or []:
        if gid not in (n.get("gate_ids") or []):
            continue
        w = notice_window(n)
        if w is None or not (w[0] <= at < w[1]):
            continue
        cands.append(((float(n.get("confidence") or 0.0), n.get("published") or ""), n, w))
    if not cands:
        return None
    # most specific (highest confidence) notice first, then the most recently published
    _, n, (start, end) = max(cands, key=lambda c: c[0])
    action = (n.get("action") or "").lower()
    lock_op = n.get("lock_operating")
    base_conf = float(n.get("confidence") or (0.9 if n.get("end") else 0.7))
    span = f"{start:%d/%m %H:%M}–{end:%d/%m %H:%M}"
    url = n.get("url")
    if action == "open":
        return _res(OPEN, base_conf, f"Thông báo mở cống ({span}).", basis="notice", notice_url=url)
    if action in ("close", "restrict"):
        verb = "đóng cống" if action == "close" else "hạn chế giao thông thủy"
        if lock_op is True and gate.get("has_lock") is not False:
            delay = gate.get("lock_passage_min") or DEFAULT_LOCK_DELAY_MIN
            return _res(LOCK, base_conf, f"Thông báo {verb} {span}; tàu qua âu.", basis="notice",
                        expected_delay_min=int(delay), notice_url=url)
        if lock_op is False:
            return _res(BLOCKED, base_conf, f"Thông báo {verb} {span}; phương tiện phải chờ.", basis="notice", notice_url=url)
        if action == "restrict" and gate.get("has_lock") is not False:
            return _res(LOCK, base_conf * 0.9, f"Thông báo {verb} {span}.", basis="notice", notice_url=url)
        return closed_state(gate, base_conf, f"Thông báo {verb} {span}.", basis="notice", notice_url=url)
    return None


# =====================================================================================
# Public API
# =====================================================================================

_DEFAULT_CTX: Optional[CSVContext] = None


def default_context() -> CSVContext:
    global _DEFAULT_CTX
    if _DEFAULT_CTX is None:
        _DEFAULT_CTX = CSVContext()
    return _DEFAULT_CTX


def _lookup_gate(gate_id: str, ctx) -> Optional[dict]:
    if hasattr(ctx, "gate"):
        g = ctx.gate(gate_id)
        if g is not None:
            return g
    return default_context().gate(gate_id)


def gate_status(gate_id: str, at: datetime, ctx: Optional[GateContext] = None) -> dict:
    """Expected state of a gate at local time *at* (naive datetimes are taken as +07:00)."""
    ctx = ctx if ctx is not None else default_context()
    at = ensure_tz(at).astimezone(VN_TZ)
    gate = _lookup_gate(gate_id, ctx)
    if gate is None:
        r = _res(UNKNOWN, 0.0, f"Không có cống '{gate_id}' trong danh mục.", basis="none")
        r["reason_public"] = r["reason"]
        return r
    gate = dict(gate)
    gate.setdefault("gate_id", gate_id)
    notices = ctx.notices() if hasattr(ctx, "notices") else []
    ov = notice_override(gate, at, notices)
    rule_id = gate.get("rule_id") or "generic_seasonal"
    rule = RULES.get(rule_id, rule_generic_seasonal)
    res = rule(gate, at, ctx)
    res["rule_id"] = rule_id
    if ov is not None:
        # explicit windows always win; vague ones (date only, no hours) only beat weaker rules
        if ov["confidence"] >= NOTICE_MIN_OVERRIDE_CONF or ov["confidence"] >= res["confidence"]:
            ov["rule_id"] = "notice"
            ov["reason_public"] = public_reason(ov)
            return ov
        res["reason"] += f" (Có thông báo liên quan nhưng không rõ giờ: {ov.get('notice_url', '')})"
    res["reason_public"] = public_reason(res)
    if res["model_based"] and ov is not None:
        res["reason_public"] += f" (Có thông báo liên quan nhưng không rõ giờ: {ov.get('notice_url', '')})"
    return res


def _main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="Evaluate gate status.")
    ap.add_argument("--gate", help="gate_id")
    ap.add_argument("--at", help="ISO datetime, default now (+07:00)")
    ap.add_argument("--day", help="print an hourly table for this date (YYYY-MM-DD)")
    ap.add_argument("--system", help="filter gates by system for --day")
    a = ap.parse_args(argv)
    ctx = default_context()
    if a.day:
        d = date.fromisoformat(a.day)
        ids = [a.gate] if a.gate else [g for g in ctx.gate_ids()
                                         if not a.system or ctx.gate(g).get("system") == a.system]
        abbrev = {OPEN: "O", LOCK: "L", BLOCKED: "X", UNKNOWN: "?"}
        print("gate_id".ljust(34) + "".join(f"{h:>3}" for h in range(24)))
        for gid in ids:
            row = [gate_status(gid, datetime.combine(d, time(h), VN_TZ), ctx) for h in range(24)]
            print(gid.ljust(34) + "".join(f"{abbrev[r['state']]:>3}" for r in row))
        print("O=open L=closed_lock_operating X=closed_no_passage ?=unknown")
        return 0
    if not a.gate:
        ap.error("--gate or --day required")
    at = parse_dt(a.at) if a.at else datetime.now(VN_TZ)
    print(json.dumps(gate_status(a.gate, at, ctx), ensure_ascii=False, indent=1))
    return 0


if __name__ == "__main__":
    raise SystemExit(_main())
