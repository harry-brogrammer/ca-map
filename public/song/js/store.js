// Persistent settings (localStorage) and the last computed route (Cache Storage).
import { foldVi } from "./format.js";

const K = "camap.";
const DATA_CACHE = "camap-data-v1";
const LAST_ROUTE_URL = "__camap/last-route.json"; // Cache Storage key, relative to the app

export function load(key, def) {
  try {
    const v = localStorage.getItem(K + key);
    return v == null ? def : { ...(typeof def === "object" && !Array.isArray(def) ? def : {}), ...JSON.parse(v) };
  } catch {
    return def;
  }
}
export function loadRaw(key, def) {
  try {
    const v = localStorage.getItem(K + key);
    return v == null ? def : JSON.parse(v);
  } catch {
    return def;
  }
}
export function save(key, value) {
  try { localStorage.setItem(K + key, JSON.stringify(value)); } catch { /* quota / private mode */ }
}

export const DEFAULT_SETTINGS = {
  units: "metric",          // metric | nautical
  voice: true,
  safety_margin_m: null,    // null = server default from /api/meta
  night: "auto",            // auto | on | off
  headingUp: false,
  simMult: 20,
  layers: { bridges: true, gates: true, ferry: true, levels: false, salinity: false },
};

export function loadSettings() {
  const s = load("settings", DEFAULT_SETTINGS);
  s.layers = { ...DEFAULT_SETTINGS.layers, ...(s.layers || {}) };
  return s;
}
export const saveSettings = (s) => save("settings", s);

export const loadVessel = () => loadRaw("vessel", null);
export const saveVessel = (v) => save("vessel", v);

// ---- recent places (also used for offline search) ----
export function recentPlaces() { return loadRaw("recents", []); }
export function addRecent(p) {
  if (!p || !p.lonlat || !p.label) return;
  const list = recentPlaces().filter((x) => x.label !== p.label);
  list.unshift({ label: p.label, lonlat: p.lonlat, kind: p.kind || "recent", detail: p.detail || "" });
  save("recents", list.slice(0, 15));
}
export function searchRecents(q) {
  const f = foldVi(q);
  if (!f) return [];
  return recentPlaces().filter((x) => foldVi(x.label + " " + (x.detail || "")).includes(f));
}

// ---- last route ----
export async function saveLastRoute(entry) {
  const body = JSON.stringify({ ...entry, savedAt: new Date().toISOString() });
  try {
    const c = await caches.open(DATA_CACHE);
    await c.put(LAST_ROUTE_URL, new Response(body, { headers: { "Content-Type": "application/json" } }));
    return true;
  } catch {
    try { localStorage.setItem(K + "lastRoute", body); return true; } catch { return false; }
  }
}
export async function loadLastRoute() {
  try {
    const c = await caches.open(DATA_CACHE);
    const r = await c.match(LAST_ROUTE_URL);
    if (r) return await r.json();
  } catch { /* fall through */ }
  return loadRaw("lastRoute", null);
}
export async function clearLastRoute() {
  try { const c = await caches.open(DATA_CACHE); await c.delete(LAST_ROUTE_URL); } catch { /* ignore */ }
  try { localStorage.removeItem(K + "lastRoute"); } catch { /* ignore */ }
}
