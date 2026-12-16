// Pure formatting helpers (Vietnamese). No DOM.

/** Fold Vietnamese text for accent-insensitive matching: "Cái Răng" -> "cai rang". */
export function foldVi(s) {
  return String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Number with Vietnamese decimal comma. */
export function numVi(x, digits = 1) {
  if (x == null || Number.isNaN(+x)) return "–";
  return (+x).toFixed(digits).replace(".", ",");
}

const NM = 1852;

/** Distance for display. units: "metric" (m/km) or "nautical" (hải lý). */
export function fmtDistance(m, units = "metric") {
  if (m == null || Number.isNaN(+m)) return "–";
  m = Math.max(0, +m);
  if (units === "nautical") {
    const nm = m / NM;
    return nm < 10 ? `${numVi(nm, 1)} hải lý` : `${Math.round(nm)} hải lý`;
  }
  if (m < 1000) {
    const r = m < 100 ? Math.round(m / 5) * 5 : Math.round(m / 10) * 10;
    return `${r} m`;
  }
  const km = m / 1000;
  return km < 10 ? `${numVi(km, 1)} km` : `${Math.round(km)} km`;
}

/** Spoken distance: "500 mét", "1,2 ki lô mét". */
export function speakDistance(m, units = "metric") {
  if (units === "nautical") return `${numVi(m / NM, 1)} hải lý`;
  if (m < 1000) return `${Math.round(m / 10) * 10} mét`;
  return `${numVi(m / 1000, 1)} ki lô mét`;
}

export function fmtSpeed(kmh, units = "metric") {
  if (kmh == null) return "–";
  return units === "nautical" ? `${numVi(kmh / 1.852, 1)} hải lý/giờ` : `${numVi(kmh, 0)} km/giờ`;
}

/** Minutes -> "13 giờ 15 phút" / "45 phút" / "0 phút". */
export function fmtDuration(min) {
  if (min == null || Number.isNaN(+min)) return "–";
  const total = Math.round(+min);
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m} phút`;
  if (m === 0) return `${h} giờ`;
  return `${h} giờ ${m} phút`;
}

const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/;

/**
 * Clock time from an ISO string that already carries +07:00 (router output):
 * "19:15", or "02:00 ngày 17/12" when the date differs from refIso's date.
 */
export function fmtClock(iso, refIso) {
  const m = ISO_RE.exec(iso || "");
  if (!m) return "–";
  const hhmm = `${m[4]}:${m[5]}`;
  const r = ISO_RE.exec(refIso || "");
  if (r && (r[1] !== m[1] || r[2] !== m[2] || r[3] !== m[3])) return `${hhmm} ngày ${+m[3]}/${+m[2]}`;
  return hhmm;
}

/** Date -> "YYYY-MM-DDTHH:MM" wall time in Vietnam (UTC+7), for <input type=datetime-local>. */
export function toVnInputValue(date = new Date()) {
  const d = new Date(date.getTime() + 7 * 3600 * 1000);
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}T${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}

/** "2026-12-16T06:00" (VN wall time) -> "2026-12-16T06:00+07:00". Accepts full ISO unchanged. */
export function inputToIso(v) {
  if (!v) return null;
  if (/[+-]\d{2}:\d{2}$|Z$/.test(v)) return v;
  return v.slice(0, 16) + "+07:00";
}

/** ISO with offset -> value for datetime-local in VN time. */
export function isoToVnInput(iso) {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  return toVnInputValue(new Date(t));
}

/** Bridge headroom class: ok (>= 1 m), tight (0..1 m), block (< 0), unknown. */
export function headroomClass(h) {
  if (h == null || Number.isNaN(+h)) return "unknown";
  if (+h < 0) return "block";
  if (+h < 1) return "tight";
  return "ok";
}

export const HEADROOM_COLORS = { ok: "#1b8a3a", tight: "#e0a100", block: "#d32f2f", unknown: "#8a8a8a" };

const LOW_CONF = new Set(["estimated", "default", "unverified", "unknown", ""]);
export function isLowConfidence(conf) {
  return LOW_CONF.has(String(conf ?? "").toLowerCase());
}

export const CONFIDENCE_VI = {
  verified: "đã kiểm chứng",
  official: "số liệu chính thức",
  estimated: "ước tính",
  default: "mặc định theo loại cầu",
  unverified: "chưa kiểm chứng",
};

export const GATE_STATE = {
  open: { text: "Đang mở", color: "#1b8a3a" },
  closed_lock_operating: { text: "Đóng, qua âu thuyền", color: "#e0a100" },
  closed_no_passage: { text: "Đóng, không qua được", color: "#d32f2f" },
  unknown: { text: "Chưa rõ trạng thái", color: "#7a7a7a" },
};

export function gateState(state) {
  return GATE_STATE[state] || GATE_STATE.unknown;
}

/** Escape text for innerHTML. */
export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

/** First sentence of an instruction (for voice). */
export function firstSentence(text) {
  const t = String(text || "").trim();
  const i = t.search(/\.\s/);
  return i > 0 ? t.slice(0, i + 1) : t;
}
