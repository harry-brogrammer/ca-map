// Thin client for the caMap server API (server/API.md). All error messages are Vietnamese.
// Two modes: "server" (the local Python server, /api/*) and "static" (GitHub Pages build: data/*.json
// next to the app + in-browser router, see static_api.js). Static mode is chosen by
// window.CAMAP_CONFIG.mode === "static" (config.js written by build_static.py) or automatically when
// api/health does not answer but data/meta.json exists. All URLs are relative to the app.
import { staticApi, StaticError } from "./static_api.js";

export class ApiError extends Error {
  constructor(message, status = 0, network = false) {
    super(message);
    this.status = status;
    this.network = network;
  }
}

export const NO_SERVER_MSG =
  "Không kết nối được máy chủ caMap. Tìm đường cần máy chủ; bản đồ đã tải và tuyến đã lưu vẫn xem được khi ngoại tuyến.";

const listeners = new Set();
/** Subscribe to server reachability changes: fn(reachable:boolean). */
export function onServerStatus(fn) { listeners.add(fn); }
let lastReachable = null;
function setReachable(v) {
  if (v === lastReachable) return;
  lastReachable = v;
  listeners.forEach((fn) => fn(v));
}

async function request(path, { method = "GET", body, signal, timeout = 20000 } = {}) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(new DOMException("timeout", "TimeoutError")), timeout);
  if (signal) signal.addEventListener("abort", () => ctl.abort(signal.reason), { once: true });
  let res;
  try {
    res = await fetch(path, {
      method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: ctl.signal,
    });
  } catch (e) {
    clearTimeout(timer);
    if (signal && signal.aborted) throw e; // caller cancelled
    if (ctl.signal.reason && ctl.signal.reason.name === "TimeoutError") {
      throw new ApiError("Máy chủ trả lời quá lâu, vui lòng thử lại.", 0, true);
    }
    setReachable(false);
    throw new ApiError(NO_SERVER_MSG, 0, true);
  }
  clearTimeout(timer);
  let data = null;
  try { data = await res.json(); } catch { /* non-JSON */ }
  // A response served from the service-worker cache while offline still counts as data, but
  // we only mark the server reachable on a genuine network answer.
  if (!res.headers.get("X-Camap-From-Cache")) setReachable(true);
  if (!res.ok) {
    const msg = (data && data.error) || `Máy chủ báo lỗi (${res.status}).`;
    throw new ApiError(msg, res.status, res.status === 503 || res.status === 504);
  }
  return data;
}

const serverApi = {
  health: () => request("api/health", { timeout: 6000 }),
  meta: () => request("api/meta"),
  route: (body, signal) => request("api/route", { method: "POST", body, signal, timeout: 120000 }),
  search: (q, near, signal) => {
    const p = new URLSearchParams({ q, limit: "10" });
    if (near) p.set("near", `${near[0].toFixed(5)},${near[1].toFixed(5)}`);
    return request("api/search?" + p, { signal, timeout: 8000 });
  },
  reverse: (lonlat) => request(`api/reverse?lon=${lonlat[0].toFixed(6)}&lat=${lonlat[1].toFixed(6)}`, { timeout: 6000 }),
  gates: (at) => request("api/gates" + (at ? "?at=" + encodeURIComponent(at) : "")),
  levels: () => request("api/levels"),
  salinity: () => request("api/salinity"),
};

let mode = "server";
/** "server" | "static" (valid after initApi()). */
export const apiMode = () => mode;
export const isStatic = () => mode === "static";

// Static build + remote caMap server (window.CAMAP_CONFIG.apiBase, e.g. https://api.taolaolab.com):
// tide-aware routing, live gate states and fresh bulletins come from the server; search, reverse
// geocoding, meta and tiles stay local (fast, offline). Any network failure falls back to the static
// data for that call and for the rest of the session's next minutes.
const REMOTE_KEYS = new Set(["route", "gates", "levels", "salinity"]);
let apiBase = null;
let remoteOk = false;
let remoteRetryAt = 0;
/** True when the remote caMap server answers (static build with apiBase). */
export const isRemote = () => mode === "static" && remoteOk;
const remoteFns = (base) => ({
  route: (body, signal) => request(base + "/api/route", { method: "POST", body, signal, timeout: 60000 }),
  gates: (at) => request(base + "/api/gates" + (at ? "?at=" + encodeURIComponent(at) : ""), { timeout: 15000 }),
  levels: () => request(base + "/api/levels", { timeout: 15000 }),
  salinity: () => request(base + "/api/salinity", { timeout: 15000 }),
});
async function probeRemote() {
  if (!apiBase) return false;
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 4000);
    const res = await fetch(apiBase + "/api/health", { signal: ctl.signal, cache: "no-store", mode: "cors" });
    clearTimeout(t);
    const j = await res.json().catch(() => null);
    remoteOk = !!(res.ok && j && j.ok && !j.loading);
  } catch { remoteOk = false; }
  if (!remoteOk) remoteRetryAt = Date.now() + 120000;
  return remoteOk;
}

/** Decide the mode once at start-up. */
export async function initApi() {
  const cfg = (typeof window !== "undefined" && window.CAMAP_CONFIG) || {};
  if (cfg.mode === "static") {
    mode = "static";
    apiBase = (cfg.apiBase || "").replace(/\/$/, "") || null;
    await probeRemote();
    return mode;
  }
  if (cfg.mode === "server") return mode;
  // auto: a caMap server answers api/health with JSON (even 503 while loading)
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 5000);
    const res = await fetch("api/health", { signal: ctl.signal, cache: "no-store" });
    clearTimeout(t);
    const j = await res.json().catch(() => null);
    if (j && typeof j === "object" && "ok" in j) return mode;
  } catch { /* no server here */ }
  // no server: static data next to the app?
  try {
    const res = await fetch("data/meta.json", { cache: "no-cache" });
    const j = res.ok ? await res.json().catch(() => null) : null;
    if (j && j.presets) {
      mode = "static";
      console.info("caMap: api/health unreachable, using the static data (data/*.json).");
    }
  } catch { /* stay in server mode (offline / server down) */ }
  return mode;
}

function wrapStatic(fn) {
  return async (...args) => {
    try {
      return await fn(...args);
    } catch (e) {
      if (e && e.name === "AbortError") throw e;
      if (e instanceof StaticError) throw new ApiError(e.message, e.status, e.network);
      throw new ApiError(e && e.message ? e.message : "Lỗi dữ liệu của bản web.", 0, false);
    }
  };
}

/** Same functions and response shapes in both modes. */
async function viaRemote(k, args) {
  if (!remoteOk && apiBase && Date.now() > remoteRetryAt) await probeRemote();
  if (remoteOk) {
    try {
      return await remoteFns(apiBase)[k](...args);
    } catch (e) {
      if (e && e.name === "AbortError") throw e;
      // input errors (400) are real answers; anything else: use the in-browser data for now
      if (e instanceof ApiError && e.status >= 400 && e.status < 500) throw e;
      remoteOk = false;
      remoteRetryAt = Date.now() + 120000;
      console.warn("caMap: remote server failed, using the static data", e);
    }
  }
  return wrapStatic(staticApi[k])(...args);
}

export const api = Object.fromEntries(Object.keys(serverApi).map((k) => [k, (...args) => {
  if (mode !== "static") return serverApi[k](...args);
  if (apiBase && REMOTE_KEYS.has(k)) return viaRemote(k, args);
  return wrapStatic(staticApi[k])(...args);
}]));
api.prefetch = () => { if (mode === "static") staticApi.prefetch(); };
api.timelineInfo = () => (mode === "static" ? staticApi.timelineInfo() : Promise.resolve(null));
