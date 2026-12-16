// caMap web app entry point: wires the planner, map, route view, navigation and sheets.

import { $, $$, toast, openSheet, initSheets, debounce, isMobile } from "./ui.js";
import { api, ApiError, onServerStatus, NO_SERVER_MSG, initApi, isStatic } from "./api.js";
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

const state = {
  meta: null,
  settings: loadSettings(),
  vessel: loadVessel(),
  from: null,
  to: null,
  departNow: true,
  model: null,
  lastRequest: null,
  active: "from",
  routeCtl: null,
  searchCtl: null,
  results: [],
  serverOk: true,
  savedRoute: null,
};
const persistSettings = () => saveSettings(state.settings);

// ------------------------------------------------------------------------------------------
// boot

async function boot() {
  await initApi();
  document.body.classList.toggle("static-mode", isStatic());
  registerServiceWorker();
  initSheets();
  navi.bindNavControls();
  bindPanel();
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
      },
    });
  } catch (e) {
    $("#result").innerHTML = `<p class="note err">Không tải được bản đồ: ${esc(e.message)}. ${navigator.onLine ? "" : "Bạn đang ngoại tuyến và chưa tải gói bản đồ."}</p>`;
    return;
  }

  for (const [k, on] of Object.entries(state.settings.layers)) panels.applyLayer(k, on);
  applyNight();
  setInterval(applyNight, 5 * 60 * 1000);

  // restore last points
  const pts = loadRaw("points", {});
  if (pts.from) setPoint("from", pts.from, { route: false, fly: false });
  if (pts.to) setPoint("to", pts.to, { route: false, fly: false });

  state.savedRoute = await loadLastRoute();
  $("#row-last-route").hidden = !state.savedRoute;
  if (!navigator.onLine && state.savedRoute) showSavedRoute();
  updateOfflineUi();
  if (isStatic()) {
    showStaticNotice();
    api.prefetch();
  } else {
    setInterval(() => { if (navigator.onLine) api.health().catch(() => {}); }, 60000);
  }
  setInterval(() => { if (state.departNow) $("#in-depart").value = toVnInputValue(); }, 30000);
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
  const key = "staticNotice:" + dataVersion;
  if (loadRaw(key, false)) return;
  let untilMs = Date.parse(st.gates_valid_until || "");
  try {
    const info = await api.timelineInfo();
    if (info && info.validUntil) untilMs = info.validUntil;
  } catch { /* ignore */ }
  let gates = "chưa có lịch trạng thái cống tính sẵn";
  if (Number.isFinite(untilMs)) {
    const v = toVnInputValue(new Date(untilMs));          // "YYYY-MM-DDTHH:MM" Vietnam time
    gates = v.slice(11, 16) === "00:00"
      ? `trạng thái cống theo lịch tính sẵn đến hết ngày ${vnDate(toVnInputValue(new Date(untilMs - 60000)))}`
      : `trạng thái cống theo lịch tính sẵn đến ${v.slice(11, 16)} ngày ${vnDate(v)}`;
  }
  const el = $("#static-notice");
  $("#static-notice-text").textContent = `Bản web: tìm đường chạy ngay trên máy bạn. Chưa tính con nước (giả định nước cao H5); ${gates}. Dữ liệu ngày ${vnDate(dataVersion) || dataVersion}.`;
  el.hidden = false;
  $("#static-notice-close").onclick = () => { el.hidden = true; save(key, true); };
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
// panel (side panel on desktop, bottom sheet on mobile)

function bindPanel() {
  const panel = $("#panel");
  $("#panel-handle").addEventListener("click", () => {
    if (panel.classList.contains("full")) setPanel("min");
    else if (panel.classList.contains("min")) setPanel("peek");
    else setPanel("full");
  });
  const ro = new ResizeObserver(() => {
    document.body.style.setProperty("--panel-bottom", isMobile() ? panel.getBoundingClientRect().height + "px" : "0px");
  });
  ro.observe(panel);
}

function setPanel(mode) {
  const panel = $("#panel");
  panel.classList.toggle("full", mode === "full");
  panel.classList.toggle("min", mode === "min");
}

// ------------------------------------------------------------------------------------------
// planner: points, search, vessel, departure

function bindPlanner() {
  for (const which of ["from", "to"]) {
    const input = $(`#in-${which}`);
    input.addEventListener("focus", () => {
      state.active = which;
      if (isMobile()) setPanel("full");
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
      if (e.key === "Escape") clearResults();
    });
  }
  $$("[data-clear]").forEach((b) => b.addEventListener("click", () => {
    const which = b.dataset.clear;
    setPoint(which, null);
    $(`#in-${which}`).focus();
  }));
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

  const dep = $("#in-depart");
  dep.value = toVnInputValue();
  dep.addEventListener("change", () => { state.departNow = !dep.value; markNow(); });
  $("#btn-now").addEventListener("click", () => {
    state.departNow = true; dep.value = toVnInputValue(); markNow();
    if (state.model && state.from && state.to) computeRoute();
  });
  markNow();
  $("#btn-vessel").addEventListener("click", openVessel);
  document.addEventListener("sheetclose", (e) => {
    if (e.detail === "sheet-vessel" && vesselDirty) {
      vesselDirty = false;
      if (state.from && state.to && state.model) computeRoute();
    }
    if (e.detail === "sheet-settings" && marginDirty) {
      marginDirty = false;
      if (state.from && state.to && state.model) computeRoute();
    }
  });
}

function markNow() { $("#btn-now").classList.toggle("primary", state.departNow); }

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
    renderResults(out, out.length ? "" : "Không tìm thấy. Thử tên khác hoặc chạm vào bản đồ.");
  } catch (e) {
    if (ctl.signal.aborted) return;
    renderResults(out, e instanceof ApiError ? e.message : "Lỗi tìm kiếm.");
  }
}

function renderResults(list, msg) {
  state.results = list;
  const ul = $("#search-results");
  ul.innerHTML = list.map((r, i) => `<li><button data-r="${i}" role="option">
      <b>${esc(r.name)}</b><span class="kind">${esc(KIND_VI[r.kind] || r.kind || "")}${r.detail ? " · " + esc(r.detail) : ""}</span></button></li>`).join("") +
    (msg ? `<li><div class="item muted small" style="padding:10px 12px">${esc(msg)}</div></li>` : "");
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
}

function coordLabel(ll) { return `${ll[1].toFixed(5)}, ${ll[0].toFixed(5)}`; }

/** Set start/end. opts: route (auto-route when both set), reverse (look up a name), fly. */
function setPoint(which, p, { route = false, reverse = false, fly = true } = {}) {
  state[which] = p ? { lonlat: p.lonlat, label: p.label } : null;
  $(`#in-${which}`).value = p ? p.label : "";
  mv.setEndpoint(which, p ? p.lonlat : null);
  save("points", { from: state.from, to: state.to });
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

function initVessel() {
  const presets = state.meta.presets || FALLBACK_META.presets;
  if (!state.vessel || !presets[state.vessel.preset]) {
    const key = Object.keys(presets)[0];
    state.vessel = { preset: key, ...pickNums(presets[key]) };
    saveVessel(state.vessel);
  }
  renderVesselSummary();
}

function pickNums(p) {
  return { air_draft_m: p.air_draft_m, draft_m: p.draft_m, beam_m: p.beam_m, speed_kmh: p.speed_kmh };
}

function renderVesselSummary() {
  const presets = state.meta.presets || {};
  const v = state.vessel;
  const p = presets[v.preset];
  const custom = p && Object.keys(VFIELDS).some((k) => +p[k] !== +v[k]);
  $("#vessel-summary").textContent = `${p ? p.label : v.preset}${custom ? " (tùy chỉnh)" : ""} · cao ${numVi(v.air_draft_m, 1)} m · ${fmtSpeed(v.speed_kmh, state.settings.units)}`;
}

function openVessel() {
  const presets = state.meta.presets || {};
  const seg = $("#vessel-presets");
  const ICON = { xuong: "Xuồng", ghe: "Ghe", salan: "Sà lan" };
  seg.innerHTML = Object.entries(presets).map(([k, p]) => `<button data-preset="${esc(k)}" class="${state.vessel.preset === k ? "on" : ""}">
    ${esc(ICON[k] || k)}<small>${esc(p.label)}</small></button>`).join("");
  const fill = () => { for (const [k, sel] of Object.entries(VFIELDS)) $(sel).value = state.vessel[k]; };
  fill();
  $("#v-margin").textContent = `${numVi(state.settings.safety_margin_m ?? state.meta.safety_margin_m ?? 0.5, 1)} m`;
  seg.onclick = (e) => {
    const b = e.target.closest("[data-preset]");
    if (!b) return;
    const k = b.dataset.preset;
    state.vessel = { preset: k, ...pickNums(presets[k]) };
    seg.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
    fill(); saveVessel(state.vessel); renderVesselSummary(); vesselDirty = true;
  };
  for (const [k, sel] of Object.entries(VFIELDS)) {
    $(sel).onchange = (e) => {
      const v = parseFloat(String(e.target.value).replace(",", "."));
      if (!Number.isFinite(v) || v <= 0) { e.target.value = state.vessel[k]; return; }
      state.vessel[k] = v;
      saveVessel(state.vessel); renderVesselSummary(); vesselDirty = true;
    };
  }
  openSheet("sheet-vessel");
}

// ------------------------------------------------------------------------------------------
// routing

function buildRequest() {
  const v = state.vessel;
  const margin = state.settings.safety_margin_m ?? state.meta.safety_margin_m ?? 0.5;
  return {
    from: state.from.lonlat.map((x) => +x.toFixed(6)),
    to: state.to.lonlat.map((x) => +x.toFixed(6)),
    depart: state.departNow ? inputToIso(toVnInputValue()) : inputToIso($("#in-depart").value),
    vessel: { preset: v.preset, air_draft_m: v.air_draft_m, draft_m: v.draft_m, beam_m: v.beam_m, speed_kmh: v.speed_kmh, safety_margin_m: margin },
  };
}

async function computeRoute() {
  if (!state.from || !state.to) { toast("Chọn điểm đi và điểm đến trước (tìm tên hoặc chạm vào bản đồ)."); return; }
  if (navi.isNavigating()) return;
  clearResults();
  if (state.routeCtl) state.routeCtl.abort();
  const ctl = new AbortController();
  state.routeCtl = ctl;
  const body = buildRequest();
  const btn = $("#btn-route");
  btn.disabled = true;
  btn.innerHTML = `<span class="spinner"></span> Đang tìm đường…`;
  $("#result").innerHTML = "";
  try {
    const resp = await api.route(body, ctl.signal);
    if (ctl.signal.aborted) return;
    state.lastRequest = body;
    const model = buildRouteModel(resp);
    showModel(model);
    state.savedRoute = { request: body, response: resp, from: state.from, to: state.to };
    saveLastRoute(state.savedRoute).then(() => { $("#row-last-route").hidden = false; });
  } catch (e) {
    if (ctl.signal.aborted) return;
    const msg = e instanceof ApiError ? e.message : NO_SERVER_MSG;
    $("#result").innerHTML = `<p class="note err">${esc(msg)}</p>`;
  } finally {
    if (state.routeCtl === ctl) {
      state.routeCtl = null;
      btn.disabled = false;
      btn.textContent = "Tìm đường";
    }
  }
}

function showModel(model, { savedLabel = null, fit = true } = {}) {
  state.model = model;
  mv.setRoute(model);
  renderResult($("#result"), model, {
    units: state.settings.units,
    savedLabel,
    disclaimer: state.meta.disclaimer,
    onFly: (p) => {
      if (Number.isNaN(p[0])) { fitModel(model); return; }
      mv.highlight(p);
      mv.flyTo(p, 15);
      if (isMobile()) setPanel("min");
    },
    onSetDepart: (iso) => {
      state.departNow = false;
      $("#in-depart").value = isoToVnInput(iso) || iso.slice(0, 16);
      markNow();
      computeRoute();
    },
    onNavigate: (simulate) => startNav(simulate),
  });
  if (fit) fitModel(model);
  if (isMobile()) setPanel("peek");
  $("#panel-scroll").scrollTop = $("#result").offsetTop - 10;
}

function fitModel(model) {
  if (model.line) return mv.fitTo(model.line.coords);
  const pts = [state.from && state.from.lonlat, state.to && state.to.lonlat].filter(Boolean);
  const r = model.result || {};
  for (const b of r.blocks_on_shortest_route || []) if (b.lon != null) pts.push([b.lon, b.lat]);
  if (pts.length) mv.fitTo(pts);
}

function showSavedRoute() {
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
  if (isMobile()) setPanel("min");
}

// ------------------------------------------------------------------------------------------
// floating buttons, night mode, settings

function bindFab() {
  $("#btn-layers").addEventListener("click", () => panels.openLayers(state.settings, persistSettings));
  $("#btn-offline").addEventListener("click", () => panels.openOffline(state.meta, { local: isStatic() }));
  $("#btn-settings").addEventListener("click", () => panels.openSettings(state.settings, persistSettings, state.meta, {
    onChange: (key) => {
      if (key === "night") applyNight();
      if (key === "units") { renderVesselSummary(); if (state.model) showModel(state.model, { fit: false }); }
      if (key === "safety_margin_m") marginDirty = true;
      if (key === "lastRoute") { state.savedRoute = null; $("#row-last-route").hidden = true; }
    },
  }));
  $("#btn-night").addEventListener("click", () => {
    state.settings.night = document.body.classList.contains("night") ? "off" : "on";
    persistSettings();
    applyNight();
  });
  $("#btn-locate").addEventListener("click", () => { if (!navi.recenter()) useMyLocation(null); });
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
  document.querySelector('meta[name="theme-color"]').content = on ? "#12171d" : "#0b4fa3";
  mv.setNight(on);
}

boot().catch((e) => {
  console.error(e);
  $("#result").innerHTML = `<p class="note err">Lỗi khởi động: ${esc(e.message)}</p>`;
});
