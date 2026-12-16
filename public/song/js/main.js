// caMap web app entry point: wires the search card, the bottom sheet / side panel, the map, the
// route view, navigation and the modal sheets.

import { $, $$, toast, openSheet, closeSheet, initSheets, debounce, isMobile, fillIcons } from "./ui.js";
import { api, ApiError, onServerStatus, NO_SERVER_MSG, initApi, isStatic, isRemote } from "./api.js";
import {
  loadSettings, saveSettings, loadVessel, saveVessel, loadRaw, save, addRecent, searchRecents,
  saveLastRoute, loadLastRoute,
} from "./store.js";
import { esc, numVi, toVnInputValue, inputToIso, isoToVnInput, fmtSpeed } from "./format.js";
import { buildRouteModel } from "./nav.js";
import * as mv from "./mapview.js";
import { renderResult } from "./routeview.js";
import { listDownloaded } from "./tilecache.js";
import * as navi from "./navigation.js";
import * as panels from "./panels.js";
import { boatSvg, uiSvg } from "./icons.js";

// Used only when /api/meta was never reachable (first start offline). Mirrors server/API.md.
const FALLBACK_META = {
  bbox: [104.4, 8.4, 107.1, 11.3], center: [105.79, 10.03], zoom: 9,
  presets: {
    xuong: { label: "Xuồng máy / ghe nhỏ", air_draft_m: 2.0, draft_m: 0.6, beam_m: 1.8, speed_kmh: 15.0 },
    ghe: { label: "Ghe/tàu hàng 50–100 tấn", air_draft_m: 3.0, draft_m: 1.5, beam_m: 4.5, speed_kmh: 12.0 },
    salan: { label: "Sà lan", air_draft_m: 6.0, draft_m: 2.5, beam_m: 8.0, speed_kmh: 9.0 },
  },
  safety_margin_m: 0.5,
  attribution: "© OpenStreetMap contributors (ODbL)",
  disclaimer: "Tĩnh không, mực nước và trạng thái cống là ước tính, không phải thông báo chính thức. Luôn tự quan sát và tuân theo báo hiệu.",
  packages: [],
  style_url: "tiles/style.json",
};

const KIND_VI = { market: "Chợ", place: "Địa danh", waterway: "Sông, kênh", ferry: "Bến phà", bridge: "Cầu", gate: "Cống", port: "Bến, cảng", recent: "Gần đây", coord: "Tọa độ" };
const KIND_ICON = { market: "pin", place: "pin", waterway: "route", ferry: "boat", bridge: "bridge", gate: "gate", port: "boat", recent: "clock", coord: "locate" };

/**
 * Boats people in Miền Tây name, mapped to the router presets from /api/meta. "Tắc ráng" is the
 * xuồng preset with a canopy (a bit taller, a bit wider) – a UI-side custom profile.
 */
const BOATS = [
  { ui: "xuong", preset: "xuong", name: "Xuồng / vỏ lãi" },
  { ui: "tacrang", preset: "xuong", name: "Tắc ráng", tweak: (p) => ({ ...p, air_draft_m: +(p.air_draft_m + 0.5).toFixed(1), beam_m: Math.max(p.beam_m, 2.2), speed_kmh: Math.min(p.speed_kmh, 14) }) },
  { ui: "ghe", preset: "ghe", name: "Ghe hàng" },
  { ui: "salan", preset: "salan", name: "Sà lan" },
];

const BOAT_ILL = ["xuong", "tacrang", "ghe", "salan", "custom"];

const state = {
  meta: null,
  settings: loadSettings(),
  vessel: loadVessel(),
  from: null,
  to: null,
  departNow: true,
  model: null,
  lastRequest: null,
  active: "to",
  routeCtl: null,
  searchCtl: null,
  results: [],
  serverOk: true,
  savedRoute: null,
  searchOpen: false,
  sheet: "peek",
};
const persistSettings = () => saveSettings(state.settings);

// ------------------------------------------------------------------------------------------
// boot

async function boot() {
  fillIcons();
  await initApi();
  document.body.classList.toggle("static-mode", isStatic());
  registerServiceWorker();
  initSheets();
  navi.bindNavControls();
  bindPanel();
  bindSearch();
  bindPlanner();
  bindFab();
  bindConnectivity();

  try {
    state.meta = await api.meta();
  } catch {
    state.meta = FALLBACK_META;
  }
  const meta = state.meta;
  $("#badge-mock").hidden = !meta.mock;
  initVessel();

  const downloaded = new Set((await listDownloaded()).keys());
  try {
    await mv.initMap("map", {
      meta,
      styleUrl: meta.style_url || "tiles/style.json",
      downloaded,
      offline: !navigator.onLine,
      view: loadRaw("view", null),
      on: {
        onPick: (which, ll) => setPoint(which, { lonlat: ll, label: coordLabel(ll) }, { reverse: true, route: true }),
        onDragPoint: (which, ll) => setPoint(which, { lonlat: ll, label: coordLabel(ll) }, { reverse: true, route: true, fly: false }),
        isNavigating: navi.isNavigating,
        onUserPan: navi.userPanned,
        onMoveEnd: debounce(() => {
          const m = mv.getMap();
          if (m) save("view", { center: m.getCenter().toArray(), zoom: m.getZoom() });
        }, 500),
        onRotate: (bearing) => {
          const i = $("#btn-compass i");
          if (i) i.style.transform = `rotate(${-bearing}deg)`;
        },
      },
    });
  } catch (e) {
    $("#result").innerHTML = `<p class="note err">Không tải được bản đồ: ${esc(e.message)}. ${navigator.onLine ? "" : "Bạn đang ngoại tuyến và chưa tải gói bản đồ."}</p>`;
    document.body.classList.add("has-route");
    return;
  }

  for (const [k, on] of Object.entries(state.settings.layers)) panels.applyLayer(k, on);
  applyNight();
  setInterval(applyNight, 5 * 60 * 1000);

  // restore last points
  const pts = loadRaw("points", {});
  if (pts.from) setPoint("from", pts.from, { route: false, fly: false });
  if (pts.to) setPoint("to", pts.to, { route: false, fly: false });
  syncSearch();

  state.savedRoute = await loadLastRoute();
  syncSaved();
  if (!navigator.onLine && state.savedRoute) showSavedRoute();
  updateOfflineUi();
  if (isStatic()) {
    showStaticNotice();
    api.prefetch();
  } else {
    setInterval(() => { if (navigator.onLine) api.health().catch(() => {}); }, 60000);
  }
  setInterval(() => { if (state.departNow) { $("#in-depart").value = toVnInputValue(); renderDepart(); } }, 30000);
  setPanel("peek");
}

function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  navigator.serviceWorker.register("sw.js", { scope: "./" }).catch((e) => console.warn("SW registration failed", e));
}

// ------------------------------------------------------------------------------------------
// static build notice (GitHub Pages: no server, router in the browser)

const vnDate = (iso) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || "");
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
};

async function showStaticNotice() {
  const cfg = window.CAMAP_CONFIG || {};
  const st = (state.meta && state.meta.static) || {};
  const dataVersion = cfg.dataVersion || st.data_version || "";
  const key = "staticNotice:" + dataVersion + (isRemote() ? ":remote" : "");
  if (loadRaw(key, false)) return;
  let untilMs = Date.parse(st.gates_valid_until || "");
  try {
    const info = await api.timelineInfo();
    if (info && info.validUntil) untilMs = info.validUntil;
  } catch { /* ignore */ }
  let gates = "chưa có lịch cống tính sẵn";
  if (Number.isFinite(untilMs)) {
    const v = toVnInputValue(new Date(untilMs));          // "YYYY-MM-DDTHH:MM" Vietnam time
    gates = v.slice(11, 16) === "00:00"
      ? `lịch cống tính sẵn tới hết ${vnDate(toVnInputValue(new Date(untilMs - 60000))).slice(0, 5)}`
      : `lịch cống tính sẵn tới ${v.slice(11, 16)} ${vnDate(v).slice(0, 5)}`;
  }
  const el = $("#static-notice");
  $("#static-notice-text").textContent = isRemote()
    ? "Đang tìm đường trên máy chủ caMap: có tính con nước, trạng thái cống và bản tin mới nhất. Mất mạng thì tự tìm đường ngay trên máy (không tính con nước)."
    : `Bản web, tìm đường ngay trên máy. Chưa tính con nước (giả định nước cao H5); ${gates}. Dữ liệu ngày ${vnDate(dataVersion) || dataVersion}.`;
  el.hidden = false;
  $("#static-notice-close").onclick = () => { el.hidden = true; save(key, true); setPanel(state.sheet); };
  setPanel(state.sheet);
}

// ------------------------------------------------------------------------------------------
// connectivity

function bindConnectivity() {
  window.addEventListener("online", () => { updateOfflineUi(); if (!isStatic()) api.health().catch(() => {}); toast("Đã có kết nối mạng."); });
  window.addEventListener("offline", () => { updateOfflineUi(); toast("Mất kết nối mạng – đang dùng dữ liệu ngoại tuyến."); });
  onServerStatus((ok) => { state.serverOk = ok; updateOfflineUi(); });
}

function updateOfflineUi() {
  const offline = !navigator.onLine;
  $("#badge-offline").hidden = !offline;
  $("#badge-server").hidden = offline || state.serverOk !== false;
  // static build: routing runs in the browser (works offline once the data was loaded)
  const noRouting = !isStatic() && (offline || state.serverOk === false);
  $("#offline-route-note").hidden = !noRouting;
  $("#offline-route-note").textContent = offline
    ? "Đang ngoại tuyến: tìm đường cần kết nối tới máy chủ caMap. Bản đồ đã tải và tuyến đã lưu vẫn xem được."
    : "Không kết nối được máy chủ caMap: chưa tìm đường được. Bản đồ đã tải và tuyến đã lưu vẫn xem được.";
}

// ------------------------------------------------------------------------------------------
// panel: side panel on desktop, draggable bottom sheet on mobile (peek / half / full)

const SHEET_MODES = ["peek", "half", "full"];

function sheetHeights() {
  const H = window.innerHeight;
  const top = $("#topbar").getBoundingClientRect();
  const full = Math.max(260, Math.round(H - (state.searchOpen || state.from || state.to ? top.bottom : top.top + 66) - 10));
  const peek = Math.min(peekHeight(), Math.round(H * 0.62), full);
  const half = Math.min(full, Math.max(peek + 60, Math.round(H * 0.55)));
  return { peek, half, full };
}

/** Height that shows the handle and the first block (planner or route summary). */
function peekHeight() {
  const panel = $("#panel");
  const scroll = $("#panel-scroll");
  const prev = scroll.scrollTop;
  scroll.scrollTop = 0;
  const block = document.body.classList.contains("has-route")
    ? $("#result > :first-child") : $("#planner");
  let h = 200;
  if (block) {
    const pr = panel.getBoundingClientRect();
    const br = block.getBoundingClientRect();
    h = Math.round(br.bottom - pr.top + 14);
  }
  scroll.scrollTop = prev;
  return Math.max(120, h);
}

function setPanel(mode) {
  if (!SHEET_MODES.includes(mode)) mode = "peek";
  state.sheet = mode;
  document.body.dataset.sheet = mode;
  const panel = $("#panel");
  for (const m of SHEET_MODES) panel.classList.toggle(m, m === mode);
  if (!isMobile()) { panel.style.removeProperty("--sheet-h"); return; }
  // measure with the peek layout (content top-aligned)
  const h = sheetHeights()[mode];
  panel.style.setProperty("--sheet-h", h + "px");
  if (mode === "peek") $("#panel-scroll").scrollTop = 0;
}

function bindPanel() {
  const panel = $("#panel");
  const handle = $("#panel-handle");
  const cycle = () => setPanel(state.sheet === "peek" ? "half" : state.sheet === "half" ? "full" : "peek");
  handle.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); cycle(); } });

  let drag = null;
  let suppressClick = false;
  panel.addEventListener("pointerdown", (e) => {
    if (!isMobile() || e.button > 0) return;
    const grab = e.target.closest(".handle, [data-grab]") || (state.sheet === "peek" && !e.target.closest("input, select, textarea"));
    if (!grab) return;
    drag = { y0: e.clientY, h0: panel.getBoundingClientRect().height, t0: performance.now(), active: false, id: e.pointerId, onHandle: !!e.target.closest(".handle") };
  });
  window.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dy = e.clientY - drag.y0;
    if (!drag.active) {
      if (Math.abs(dy) < 8) return;
      drag.active = true;
      panel.classList.add("dragging");
      try { panel.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    }
    const { full } = sheetHeights();
    const h = Math.max(96, Math.min(full, drag.h0 - dy));
    panel.style.setProperty("--sheet-h", h + "px");
  });
  const end = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    if (!d.active) {
      if (d.onHandle && e.type === "pointerup") cycle();
      return;
    }
    suppressClick = true;
    setTimeout(() => { suppressClick = false; }, 50);
    panel.classList.remove("dragging");
    const dy = e.clientY - d.y0;
    const v = dy / Math.max(1, performance.now() - d.t0); // px/ms, + = down
    const hs = sheetHeights();
    const h = d.h0 - dy;
    let mode;
    if (v < -0.5) mode = h > hs.half + 20 ? "full" : "half";
    else if (v > 0.5) mode = h < hs.half - 20 ? "peek" : "half";
    else mode = SHEET_MODES.reduce((a, b) => (Math.abs(hs[b] - h) < Math.abs(hs[a] - h) ? b : a), "peek");
    setPanel(mode);
  };
  window.addEventListener("pointerup", end);
  window.addEventListener("pointercancel", end);
  panel.addEventListener("click", (e) => { if (suppressClick) { e.stopPropagation(); e.preventDefault(); } }, true);

  const ro = new ResizeObserver(() => {
    document.body.style.setProperty("--panel-bottom", isMobile() ? panel.getBoundingClientRect().height + "px" : "0px");
  });
  ro.observe(panel);
  let lastMobile = isMobile();
  window.addEventListener("resize", debounce(() => {
    if (isMobile() !== lastMobile) { lastMobile = isMobile(); }
    setPanel(state.sheet);
    mv.updatePadding();
  }, 150));
  panel.addEventListener("transitionend", (e) => { if (e.target === panel) mv.updatePadding(); });
}

// ------------------------------------------------------------------------------------------
// search card: pill "Đi đâu?" that expands into from / to fields

function syncSearch() {
  const s = $("#search");
  const act = document.activeElement;
  const focused = act && s.contains(act) && act.tagName === "INPUT";
  s.classList.toggle("collapsed", !state.from && !state.to && !focused && !state.searchOpen);
  $("#route-hint").hidden = !!(state.from && state.to);
  measureTopbar();
}

function measureTopbar() {
  const s = $("#search");
  const res = $("#search-results");
  const h = s.offsetHeight - (res.offsetHeight || 0);
  document.body.style.setProperty("--topbar-h", h + "px");
}

function bindSearch() {
  $("#search-pill").addEventListener("click", () => {
    state.searchOpen = true;
    syncSearch();
    $(state.from && !state.to ? "#in-to" : state.to && !state.from ? "#in-from" : "#in-to").focus();
  });
  $("#btn-search-close").addEventListener("click", clearTrip);
  $("#btn-menu").addEventListener("click", () => openSheet("sheet-menu"));
  new ResizeObserver(measureTopbar).observe($("#search"));
  document.addEventListener("focusout", () => setTimeout(syncSearch, 150));
}

/** Back button on the search card: forget both points and the route. */
function clearTrip() {
  if (state.routeCtl) state.routeCtl.abort();
  state.searchOpen = false;
  setPoint("from", null);
  setPoint("to", null);
  clearResults();
  state.model = null;
  mv.setRoute(null);
  $("#result").innerHTML = "";
  document.body.classList.remove("has-route");
  document.activeElement && document.activeElement.blur && document.activeElement.blur();
  syncSearch();
  setPanel("peek");
}

// ------------------------------------------------------------------------------------------
// planner: points, search, vessel, departure

function bindPlanner() {
  for (const which of ["from", "to"]) {
    const input = $(`#in-${which}`);
    input.addEventListener("focus", () => {
      state.active = which;
      syncSearch();
      if (input.value && !state[which]) runSearch(input.value);
    });
    input.addEventListener("input", () => {
      state.active = which;
      state[which] = null;
      mv.setEndpoint(which, null);
      debouncedSearch(input.value);
    });
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && state.results.length) { e.preventDefault(); choose(state.results[0]); }
      if (e.key === "Escape") { clearResults(); input.blur(); }
    });
  }
  $$("[data-clear]").forEach((b) => b.addEventListener("click", () => {
    const which = b.dataset.clear;
    setPoint(which, null);
    $(`#in-${which}`).focus();
  }));
  $("#search-results").addEventListener("mousedown", (e) => e.preventDefault()); // keep focus while choosing
  $("#search-results").addEventListener("click", (e) => {
    const b = e.target.closest("[data-r]");
    if (b) choose(state.results[+b.dataset.r]);
  });
  $("#btn-swap").addEventListener("click", () => {
    const f = state.from, t = state.to;
    setPoint("from", t, { route: false, fly: false });
    setPoint("to", f, { route: false, fly: false });
    if (state.from && state.to) computeRoute();
  });
  $("#btn-myloc").addEventListener("click", () => useMyLocation("from"));
  $("#btn-route").addEventListener("click", () => computeRoute());
  $("#btn-last-route").addEventListener("click", showSavedRoute);

  // departure time
  const dep = $("#in-depart");
  dep.value = toVnInputValue();
  dep.addEventListener("change", () => { state.departNow = !dep.value; departDirty = true; renderDepart(); });
  $("#btn-now").addEventListener("click", () => {
    state.departNow = true; dep.value = toVnInputValue(); departDirty = true; renderDepart();
  });
  $("#depart-quick").addEventListener("click", (e) => {
    const b = e.target.closest("[data-plus]");
    if (!b) return;
    state.departNow = false;
    dep.value = toVnInputValue(new Date(Date.now() + +b.dataset.plus * 60000));
    departDirty = true;
    renderDepart();
  });
  $("#btn-depart").addEventListener("click", () => openSheet("sheet-depart"));
  renderDepart();

  $("#btn-vessel").addEventListener("click", openVessel);
  document.addEventListener("sheetclose", (e) => {
    const again = () => { if (state.from && state.to && state.model) computeRoute(); };
    if (e.detail === "sheet-vessel" && vesselDirty) { vesselDirty = false; again(); }
    if (e.detail === "sheet-settings" && marginDirty) { marginDirty = false; again(); }
    if (e.detail === "sheet-depart" && departDirty) {
      departDirty = false;
      if (state.from && state.to) computeRoute();
    }
  });
}
let departDirty = false;

function renderDepart() {
  const dep = $("#in-depart");
  let label = "Bây giờ";
  if (!state.departNow && dep.value) {
    const today = toVnInputValue().slice(0, 10);
    const v = dep.value;
    label = v.slice(0, 10) === today ? v.slice(11, 16) : `${v.slice(11, 16)} ${+v.slice(8, 10)}/${+v.slice(5, 7)}`;
  }
  $("#depart-summary").textContent = label;
  $("#btn-now").classList.toggle("on", state.departNow);
}

const debouncedSearch = debounce((q) => runSearch(q), 250);

function parseCoords(q) {
  const m = /^\s*(-?\d{1,3}(?:\.\d+)?)\s*[, ]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(q);
  if (!m) return null;
  let a = +m[1], b = +m[2];
  // accept "lat, lon" (Google style) or "lon, lat"
  if (a > 90 || (a > 30 && b < 30)) [a, b] = [b, a];
  if (Math.abs(a) > 90 || Math.abs(b) > 180) return null;
  return [b, a];
}

async function runSearch(q) {
  q = q.trim();
  if (state.searchCtl) state.searchCtl.abort();
  if (q.length < 2) { clearResults(); return; }
  const out = [];
  const ll = parseCoords(q);
  if (ll) out.push({ name: `${ll[1].toFixed(5)}, ${ll[0].toFixed(5)}`, kind: "coord", lon: ll[0], lat: ll[1], detail: "Tọa độ" });
  for (const r of searchRecents(q).slice(0, 3)) out.push({ name: r.label, kind: "recent", lon: r.lonlat[0], lat: r.lonlat[1], detail: r.detail });
  const local = isStatic(); // static build: the index is searched in the browser
  renderResults(out, navigator.onLine || local ? "Đang tìm…" : "Ngoại tuyến: chỉ tìm trong địa điểm gần đây.");
  if (!navigator.onLine && !local) return;
  const ctl = new AbortController();
  state.searchCtl = ctl;
  try {
    const m = mv.getMap();
    const res = await api.search(q, m ? m.getCenter().toArray() : null, ctl.signal);
    if (ctl.signal.aborted) return;
    const seen = new Set(out.map((x) => x.name));
    for (const r of res || []) if (!seen.has(r.name)) out.push(r);
    renderResults(out, out.length ? "" : "Không tìm thấy. Thử tên khác hoặc chạm giữ trên bản đồ.");
  } catch (e) {
    if (ctl.signal.aborted) return;
    renderResults(out, e instanceof ApiError ? e.message : "Lỗi tìm kiếm.");
  }
}

function renderResults(list, msg) {
  state.results = list;
  const ul = $("#search-results");
  ul.innerHTML = list.map((r, i) => `<li><button type="button" data-r="${i}" role="option">
      <span class="r-ico">${uiSvg(KIND_ICON[r.kind] || "pin")}</span>
      <span class="r-txt"><b>${esc(r.name)}</b><span class="kind">${esc(KIND_VI[r.kind] || r.kind || "")}${r.detail ? " · " + esc(r.detail) : ""}</span></span></button></li>`).join("") +
    (msg ? `<li class="msg">${esc(msg)}</li>` : "");
}

function clearResults() { state.results = []; $("#search-results").innerHTML = ""; }

function choose(r) {
  if (!r) return;
  clearResults();
  const p = { lonlat: [+r.lon, +r.lat], label: r.name, kind: r.kind, detail: r.detail || "" };
  if (r.kind !== "coord") addRecent(p);
  const which = state.active;
  setPoint(which, p, { route: true });
  if (which === "from" && !state.to) $("#in-to").focus();
  else if (which === "to" && !state.from) $("#in-from").focus();
  else document.activeElement && document.activeElement.blur && document.activeElement.blur();
}

function coordLabel(ll) { return `${ll[1].toFixed(5)}, ${ll[0].toFixed(5)}`; }

/** Set start/end. opts: route (auto-route when both set), reverse (look up a name), fly. */
function setPoint(which, p, { route = false, reverse = false, fly = true } = {}) {
  state[which] = p ? { lonlat: p.lonlat, label: p.label } : null;
  $(`#in-${which}`).value = p ? p.label : "";
  mv.setEndpoint(which, p ? p.lonlat : null);
  save("points", { from: state.from, to: state.to });
  syncSearch();
  if (!p) return;
  if (fly && !(state.from && state.to)) mv.flyTo(p.lonlat, 13);
  if (reverse && (navigator.onLine || isStatic())) {
    api.reverse(p.lonlat).then((rv) => {
      if (!rv || state[which] !== null && state[which].lonlat !== p.lonlat) return;
      const name = rv.waterway ? `${rv.waterway}${rv.place ? " – " + rv.place : ""}` : rv.place;
      if (name && state[which]) {
        state[which].label = name;
        $(`#in-${which}`).value = name;
        save("points", { from: state.from, to: state.to });
      }
    }).catch(() => {});
  }
  if (route && state.from && state.to) computeRoute();
}

function useMyLocation(which) {
  if (!("geolocation" in navigator)) { toast("Thiết bị không hỗ trợ định vị."); return; }
  toast("Đang lấy vị trí…", 8000);
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      const ll = [pos.coords.longitude, pos.coords.latitude];
      toast(`Đã lấy vị trí (sai số ~${Math.round(pos.coords.accuracy)} m).`);
      mv.setUserPosition(ll, null);
      if (which) setPoint(which, { lonlat: ll, label: "Vị trí của tôi" }, { route: true });
      else mv.flyTo(ll, 14);
    },
    (err) => toast(err.code === 1 ? "Bạn chưa cho phép truy cập vị trí." : "Không lấy được vị trí. Hãy thử lại ngoài trời.", 5000),
    { enableHighAccuracy: true, timeout: 20000, maximumAge: 10000 },
  );
}

// ---- vessel ----
let vesselDirty = false;
let marginDirty = false;
const VFIELDS = { air_draft_m: "#v-air", draft_m: "#v-draft", beam_m: "#v-beam", speed_kmh: "#v-speed" };

function presets() { return (state.meta && state.meta.presets) || FALLBACK_META.presets; }

/** Boat cards: our local names for the known presets, plus any other preset from /api/meta. */
function boatList() {
  const ps = presets();
  const list = BOATS.filter((b) => ps[b.preset]).map((b) => ({ ...b, nums: (b.tweak || ((x) => x))(pickNums(ps[b.preset])) }));
  for (const [k, p] of Object.entries(ps)) {
    if (!BOATS.some((b) => b.preset === k)) list.push({ ui: k, preset: k, name: p.label || k, nums: pickNums(p) });
  }
  return list;
}

function initVessel() {
  const ps = presets();
  let v = state.vessel;
  if (!v || !ps[v.preset]) {
    const b = boatList()[0];
    v = { preset: b.preset, ui: b.ui, ...b.nums };
  }
  if (!v.ui) { // saved before the boat cards existed
    const b = boatList().find((x) => x.preset === v.preset && x.ui === v.preset);
    v.ui = b && Object.keys(VFIELDS).every((k) => +b.nums[k] === +v[k]) ? b.ui : "custom";
  }
  state.vessel = v;
  saveVessel(v);
  renderVesselSummary();
}

function pickNums(p) {
  return { air_draft_m: p.air_draft_m, draft_m: p.draft_m, beam_m: p.beam_m, speed_kmh: p.speed_kmh };
}

function vesselName(v = state.vessel) {
  if (v.ui === "custom") return "Ghe tự nhập";
  const b = boatList().find((x) => x.ui === v.ui);
  return b ? b.name : (presets()[v.preset] || {}).label || v.preset;
}

function renderVesselSummary() {
  const v = state.vessel;
  $("#vessel-summary").textContent = vesselName();
  $("#vessel-sub").textContent = `cao ${numVi(v.air_draft_m, 1)} m · ${fmtSpeed(v.speed_kmh, state.settings.units)}`;
  $("#vessel-ill").innerHTML = boatSvg(BOAT_ILL.includes(v.ui) ? v.ui : "ghe");
}

function openVessel() {
  const grid = $("#vessel-presets");
  const boats = boatList();
  const card = (ui, ill, name, sub) => `<button type="button" class="boat ${state.vessel.ui === ui ? "on" : ""}" data-ui="${esc(ui)}" aria-pressed="${state.vessel.ui === ui}">
    ${boatSvg(ill)}<b>${esc(name)}</b><small>${esc(sub)}</small></button>`;
  grid.innerHTML = boats.map((b) => card(b.ui, BOAT_ILL.includes(b.ui) ? b.ui : "ghe", b.name,
    `cao ${numVi(b.nums.air_draft_m, 1)} m · ${fmtSpeed(b.nums.speed_kmh, state.settings.units)}`)).join("") +
    card("custom", "custom", "Tự nhập", "nhập số đo của ghe");
  const fill = () => { for (const [k, sel] of Object.entries(VFIELDS)) $(sel).value = state.vessel[k]; };
  const mark = () => grid.querySelectorAll(".boat").forEach((x) => {
    const on = x.dataset.ui === state.vessel.ui;
    x.classList.toggle("on", on);
    x.setAttribute("aria-pressed", String(on));
  });
  fill();
  $("#vessel-custom").open = state.vessel.ui === "custom";
  $("#v-margin").textContent = `${numVi(state.settings.safety_margin_m ?? state.meta.safety_margin_m ?? 0.5, 1)} m`;
  grid.onclick = (e) => {
    const b = e.target.closest("[data-ui]");
    if (!b) return;
    const ui = b.dataset.ui;
    if (ui === "custom") {
      state.vessel = { ...state.vessel, ui: "custom" };
      $("#vessel-custom").open = true;
      $("#v-air").focus();
    } else {
      const boat = boats.find((x) => x.ui === ui);
      state.vessel = { preset: boat.preset, ui, ...boat.nums };
      fill();
    }
    mark(); saveVessel(state.vessel); renderVesselSummary(); vesselDirty = true;
  };
  const setField = (k, raw, input) => {
    const v = parseFloat(String(raw).replace(",", "."));
    if (!Number.isFinite(v) || v <= 0) { input.value = state.vessel[k]; return; }
    const min = +input.min || 0.1, max = +input.max || 99;
    const val = +Math.min(max, Math.max(min, v)).toFixed(1);
    input.value = val;
    state.vessel = { ...state.vessel, [k]: val, ui: "custom" };
    mark(); saveVessel(state.vessel); renderVesselSummary(); vesselDirty = true;
  };
  for (const [k, sel] of Object.entries(VFIELDS)) {
    $(sel).onchange = (e) => setField(k, e.target.value, e.target);
  }
  $("#vessel-custom").onclick = (e) => {
    const b = e.target.closest("[data-step]");
    if (!b) return;
    const input = document.getElementById(b.dataset.step);
    const k = Object.keys(VFIELDS).find((x) => VFIELDS[x] === "#" + b.dataset.step);
    setField(k, (+input.value || 0) + +b.dataset.d, input);
  };
  openSheet("sheet-vessel");
}

// ------------------------------------------------------------------------------------------
// routing

function buildRequest(extra = {}) {
  const v = state.vessel;
  const margin = state.settings.safety_margin_m ?? state.meta.safety_margin_m ?? 0.5;
  return {
    from: state.from.lonlat.map((x) => +x.toFixed(6)),
    to: state.to.lonlat.map((x) => +x.toFixed(6)),
    depart: state.departNow ? inputToIso(toVnInputValue()) : inputToIso($("#in-depart").value),
    vessel: { preset: v.preset, air_draft_m: v.air_draft_m, draft_m: v.draft_m, beam_m: v.beam_m, speed_kmh: v.speed_kmh, safety_margin_m: margin },
    ...extra,
  };
}

async function computeRoute({ maxWaitMin = null } = {}) {
  if (!state.from || !state.to) {
    toast("Chọn nơi đi và nơi đến trước (gõ tên hoặc chạm giữ trên bản đồ).");
    state.searchOpen = true; syncSearch();
    $(state.to ? "#in-from" : "#in-to").focus();
    return;
  }
  if (navi.isNavigating()) return;
  clearResults();
  if (state.routeCtl) state.routeCtl.abort();
  const ctl = new AbortController();
  state.routeCtl = ctl;
  const body = buildRequest(maxWaitMin ? { max_wait_min: maxWaitMin } : {});
  const btn = $("#btn-route");
  btn.disabled = true;
  $("#result").innerHTML = `<div class="loading-card" data-peek><span class="spinner"></span> Đang tìm đường cho ${esc(vesselName().toLowerCase())}…</div>`;
  document.body.classList.add("has-route");
  setPanel("peek");
  try {
    const resp = await api.route(body, ctl.signal);
    if (ctl.signal.aborted) return;
    state.lastRequest = body;
    const model = buildRouteModel(resp);
    showModel(model);
    state.savedRoute = { request: body, response: resp, from: state.from, to: state.to };
    saveLastRoute(state.savedRoute).then(syncSaved);
  } catch (e) {
    if (ctl.signal.aborted) return;
    const msg = e instanceof ApiError ? e.message : NO_SERVER_MSG;
    $("#result").innerHTML = `<p class="note err" data-peek>${esc(msg)}</p>`;
    setPanel("peek");
  } finally {
    if (state.routeCtl === ctl) {
      state.routeCtl = null;
      btn.disabled = false;
    }
  }
}

function syncSaved() {
  const has = !!state.savedRoute;
  $("#btn-last-route").hidden = !has;
  $("#menu-saved").hidden = !has;
}

function showModel(model, { savedLabel = null, fit = true } = {}) {
  state.model = model;
  mv.setRoute(model);
  document.body.classList.add("has-route");
  renderResult($("#result"), model, {
    units: state.settings.units,
    savedLabel,
    disclaimer: state.meta.disclaimer,
    toLabel: state.to && state.to.label,
    vesselLabel: `${vesselName()} cao ${numVi(state.vessel.air_draft_m, 1)} m`,
    onFly: (p) => {
      if (Number.isNaN(p[0])) { fitModel(model); return; }
      mv.highlight(p);
      if (isMobile()) setPanel("peek");
      mv.flyTo(p, 15);
    },
    onSetDepart: (iso) => {
      state.departNow = false;
      $("#in-depart").value = isoToVnInput(iso) || iso.slice(0, 16);
      renderDepart();
      computeRoute();
    },
    onLongerWait: (min) => computeRoute({ maxWaitMin: min }),
    onVessel: openVessel,
    onNavigate: (simulate) => startNav(simulate),
  });
  fillIcons($("#result"));
  setPanel("peek");
  if (fit) fitModel(model);
}

function fitModel(model) {
  if (model.line) return mv.fitTo(model.line.coords);
  const pts = [state.from && state.from.lonlat, state.to && state.to.lonlat].filter(Boolean);
  const r = model.result || {};
  for (const b of r.blocks_on_shortest_route || []) if (b.lon != null) pts.push([b.lon, b.lat]);
  if (pts.length) mv.fitTo(pts);
}

function showSavedRoute() {
  closeSheet();
  const s = state.savedRoute;
  if (!s || !s.response) { toast("Chưa có tuyến đã lưu."); return; }
  if (s.from) setPoint("from", s.from, { route: false, fly: false });
  if (s.to) setPoint("to", s.to, { route: false, fly: false });
  state.lastRequest = s.request;
  const v = toVnInputValue(new Date(s.savedAt || Date.now()));
  showModel(buildRouteModel(s.response), { savedLabel: `${v.slice(11, 16)} ngày ${+v.slice(8, 10)}/${+v.slice(5, 7)}` });
}

// ------------------------------------------------------------------------------------------
// navigation

function startNav(simulate) {
  const model = state.model;
  if (!model || !model.line) return;
  navi.startNavigation({
    model,
    simulate,
    settings: state.settings,
    speedKmh: state.vessel.speed_kmh,
    saveSettings: persistSettings,
    reroute: async (lonlat) => {
      if (!navigator.onLine && !isStatic()) throw new Error("đang ngoại tuyến, cần máy chủ để tìm lại đường.");
      const body = { ...(state.lastRequest || buildRequest()), from: lonlat.map((x) => +x.toFixed(6)), depart: inputToIso(toVnInputValue()) };
      const resp = await api.route(body);
      const m = buildRouteModel(resp);
      if (m.ok && m.line) {
        state.model = m;
        state.lastRequest = body;
        mv.setRoute(m);
        state.from = { lonlat, label: "Vị trí lúc tìm lại đường" };
        saveLastRoute({ request: body, response: resp, from: state.from, to: state.to });
      }
      return m;
    },
    onExit: () => {
      if (state.model) showModel(state.model, { fit: true });
    },
  });
}

// ------------------------------------------------------------------------------------------
// floating buttons, menu, night mode, settings

function bindFab() {
  $("#btn-layers").addEventListener("click", () => { panels.openLayers(state.settings, persistSettings); fillIcons($("#sheet-layers")); });
  const openOffline = () => { panels.openOffline(state.meta, { local: isStatic() }); };
  const openSettings = () => panels.openSettings(state.settings, persistSettings, state.meta, {
    onChange: (key) => {
      if (key === "night") applyNight();
      if (key === "units") { renderVesselSummary(); if (state.model) showModel(state.model, { fit: false }); }
      if (key === "safety_margin_m") marginDirty = true;
      if (key === "lastRoute") { state.savedRoute = null; syncSaved(); }
    },
  });
  $("#btn-offline").addEventListener("click", openOffline);
  $("#btn-settings").addEventListener("click", openSettings);
  $("#menu-offline").addEventListener("click", openOffline);
  $("#menu-settings").addEventListener("click", openSettings);
  $("#menu-saved").addEventListener("click", showSavedRoute);
  $("#btn-night").addEventListener("click", () => {
    state.settings.night = document.body.classList.contains("night") ? "off" : "on";
    persistSettings();
    applyNight();
    toast(state.settings.night === "on" ? "Đã bật chế độ đêm" : "Đã tắt chế độ đêm");
  });
  $("#btn-compass").addEventListener("click", () => { const m = mv.getMap(); if (m) m.easeTo({ bearing: 0, pitch: 0, duration: 400 }); });
  $("#btn-locate").addEventListener("click", () => { if (!navi.recenter()) useMyLocation(null); });
  $("#btn-recenter").addEventListener("click", () => navi.recenter());
}

function isNightNow() {
  const h = +toVnInputValue().slice(11, 13);
  return h >= 18 || h < 6;
}

function applyNight() {
  const s = state.settings.night;
  const on = s === "on" || (s === "auto" && isNightNow());
  document.body.classList.toggle("night", on);
  $("#btn-night").classList.toggle("on", on);
  $("#btn-night").innerHTML = `<i data-icon="${on ? "sun" : "moon"}"></i>`;
  $("#btn-night").setAttribute("aria-label", on ? "Tắt chế độ đêm" : "Bật chế độ đêm");
  fillIcons($("#btn-night"));
  document.querySelector('meta[name="theme-color"]').content = on ? "#111922" : "#0a58ca";
  mv.setNight(on);
}

boot().catch((e) => {
  console.error(e);
  $("#result").innerHTML = `<p class="note err">Lỗi khởi động: ${esc(e.message)}</p>`;
  document.body.classList.add("has-route");
});
