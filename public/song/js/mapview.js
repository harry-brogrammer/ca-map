// MapLibre map: basemap style from the server, app overlay layers (ids prefixed "app-"),
// popups, point picking, night mode and layer toggles.
/* global maplibregl */

import { registerProtocol, registerArchive } from "./tilecache.js";
import {
  esc, numVi, fmtClock, headroomClass, HEADROOM_COLORS, CONFIDENCE_VI, gateState, isLowConfidence,
} from "./format.js";
import { itemPoint } from "./nav.js";
import { bboxOf } from "./geo.js";

export const OSM_ATTRIBUTION = "© OpenStreetMap contributors (ODbL)";

let map = null;
let textFont = ["Noto Sans Regular"];
let boldFont = ["Noto Sans Bold"];
let handlers = {};
let current = { route: null, blocks: [] };
let markers = { from: null, to: null, me: null };
let nightOriginals = null;
const popup = () => new maplibregl.Popup({ closeButton: true, maxWidth: "320px", focusAfterOpen: false });

// Basemap layer ids per toggle group (from pipeline/tiles_app style).
const GROUPS = {
  bridges: ["bridge", "bridge-label", "app-route-bridges-dim"],
  gates: ["gate", "gate-label", "app-gates-live", "app-gates-live-label"],
  ferry: ["ferry-line", "ferry-terminal", "ferry-terminal-label"],
  levels: ["app-levels", "app-levels-label"],
  salinity: ["app-salinity", "app-salinity-label"],
};

const EMPTY = { type: "FeatureCollection", features: [] };

/**
 * Rewrite style URLs so everything is served by our own origin (no external services).
 * `{origin}` placeholders (static build: raw tiles/style.json) become the app's base URL, e.g.
 * https://host/ca-map/song, so pmtiles/glyphs resolve under any sub-path. The server already
 * substitutes them (app at /, base = origin).
 */
export function normalizeStyle(style, { downloaded = new Set(), offline = false, base = null } = {}) {
  const origin = location.origin;
  base = (base || new URL(".", location.href).href).replace(/\/$/, "");
  const fix = (s) => String(s).replaceAll("{origin}", base);
  const pmtilesUrls = [];
  const overviewish = (u) => /overview/i.test(u);
  for (const [id, src] of Object.entries(style.sources || {})) {
    if (typeof src.url !== "string" || !src.url.startsWith("pmtiles://")) continue;
    let target = fix(src.url.slice("pmtiles://".length));
    let abs;
    try { abs = new URL(target, base + "/tiles/"); } catch { continue; }
    if (abs.origin !== origin) abs = new URL(base + "/tiles/" + abs.pathname.split("/").pop());
    let url = abs.href;
    // Offline and this package is not downloaded: use a downloaded detail package instead.
    if (offline && !downloaded.has(url) && !overviewish(id + url)) {
      const alt = [...downloaded].find((u) => u.endsWith(".pmtiles") && !overviewish(u));
      if (alt) url = alt;
    }
    src.url = "pmtiles://" + url;
    if (!src.attribution) src.attribution = OSM_ATTRIBUTION;
    pmtilesUrls.push(url);
  }
  if (style.glyphs) {
    let g = fix(style.glyphs);
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(g)) g = g.startsWith("/") ? origin + g : base + "/" + g;
    let ok = false;
    try { ok = new URL(g.replace("{fontstack}", "f").replace("{range}", "r"), base + "/").origin === origin; } catch { /* */ }
    style.glyphs = ok ? g : base + "/glyphs/{fontstack}/{range}.pbf";
  }
  if (style.sprite) {
    try { if (new URL(fix(style.sprite), base + "/").origin !== origin) delete style.sprite; } catch { delete style.sprite; }
  }
  const lab = (style.layers || []).find((l) => l.layout && Array.isArray(l.layout["text-font"]));
  if (lab) textFont = lab.layout["text-font"];
  const bold = (style.layers || []).find((l) => l.layout && Array.isArray(l.layout["text-font"]) && /bold/i.test(l.layout["text-font"][0]));
  boldFont = bold ? bold.layout["text-font"] : textFont;
  return { style, pmtilesUrls };
}

export async function initMap(container, { meta, styleUrl, downloaded, offline, view, on }) {
  handlers = on || {};
  registerProtocol(maplibregl);
  const res = await fetch(styleUrl);
  if (!res.ok) throw new Error(`Không tải được kiểu bản đồ (${res.status}).`);
  const { style, pmtilesUrls } = normalizeStyle(await res.json(), { downloaded, offline });
  pmtilesUrls.forEach(registerArchive);

  map = new maplibregl.Map({
    container,
    style,
    center: (view && view.center) || meta?.center || style.center || [105.8, 10.1],
    zoom: (view && view.zoom) ?? meta?.zoom ?? style.zoom ?? 8,
    minZoom: 4.5,
    maxZoom: 17,
    attributionControl: false,
    pitchWithRotate: false,
    dragRotate: true,
    touchPitch: false,
    locale: {
      "NavigationControl.ZoomIn": "Phóng to",
      "NavigationControl.ZoomOut": "Thu nhỏ",
      "NavigationControl.ResetBearing": "Quay về hướng bắc",
    },
  });
  // Whole Vietnam incl. Hoàng Sa / Trường Sa must stay reachable (sovereignty labels).
  map.setMaxBounds([[97, 0], [123, 26]]);
  // OSM attribution always visible (compact: false).
  map.addControl(new maplibregl.AttributionControl({ compact: false, customAttribution: OSM_ATTRIBUTION }), "bottom-right");
  map.addControl(new maplibregl.ScaleControl({ unit: "metric" }), "bottom-left");
  // zoom buttons on desktop only; north / compass is the app's own floating button
  if (!matchMedia("(pointer: coarse)").matches) {
    map.addControl(new maplibregl.NavigationControl({ showZoom: true, showCompass: false }), "bottom-right");
  }

  await new Promise((resolve) => map.once("load", resolve));
  addAppLayers();
  bindEvents();
  loadNightPaint(styleUrl, style);
  window.camapMap = map; // debugging
  return map;
}

export function getMap() { return map; }

function firstSymbolId() {
  const l = map.getStyle().layers.find((x) => x.type === "symbol");
  return l ? l.id : undefined;
}

function addAppLayers() {
  for (const id of ["app-route", "app-done", "app-points", "app-blocks", "app-highlight", "app-gates-live", "app-levels", "app-salinity"]) {
    map.addSource(id, { type: "geojson", data: EMPTY });
  }
  const beforeLabels = firstSymbolId();
  map.addLayer({ id: "app-route-casing", type: "line", source: "app-route",
    layout: { "line-join": "round", "line-cap": "round" },
    paint: { "line-color": "#ffffff", "line-width": ["interpolate", ["linear"], ["zoom"], 6, 6, 14, 14] } }, beforeLabels);
  map.addLayer({ id: "app-route-line", type: "line", source: "app-route",
    layout: { "line-join": "round", "line-cap": "round" },
    paint: { "line-color": "#7b1fa2", "line-width": ["interpolate", ["linear"], ["zoom"], 6, 3.5, 14, 8] } }, beforeLabels);
  map.addLayer({ id: "app-done-line", type: "line", source: "app-done",
    layout: { "line-join": "round", "line-cap": "round" },
    paint: { "line-color": "#8a8f98", "line-width": ["interpolate", ["linear"], ["zoom"], 6, 3.5, 14, 8] } }, beforeLabels);

  // live gates (/api/gates), official level stations, salinity stations
  map.addLayer({ id: "app-gates-live", type: "circle", source: "app-gates-live", minzoom: 7,
    paint: { "circle-color": ["get", "color"], "circle-radius": ["interpolate", ["linear"], ["zoom"], 7, 5, 12, 9, 15, 12],
      "circle-stroke-color": "#ffffff", "circle-stroke-width": 2.5 } });
  map.addLayer({ id: "app-gates-live-label", type: "symbol", source: "app-gates-live", minzoom: 12,
    layout: { "text-field": ["get", "label"], "text-font": textFont, "text-size": 12, "text-offset": [0, 1.3], "text-anchor": "top", "text-optional": true },
    paint: { "text-color": "#222", "text-halo-color": "#fff", "text-halo-width": 1.5 } });
  map.addLayer({ id: "app-levels", type: "circle", source: "app-levels",
    paint: { "circle-color": "#0277bd", "circle-radius": 8, "circle-stroke-color": "#fff", "circle-stroke-width": 2.5 } });
  map.addLayer({ id: "app-levels-label", type: "symbol", source: "app-levels", minzoom: 8,
    layout: { "text-field": ["get", "label"], "text-font": textFont, "text-size": 12.5, "text-offset": [0, 1.2], "text-anchor": "top", "text-optional": true },
    paint: { "text-color": "#01487a", "text-halo-color": "#fff", "text-halo-width": 1.6 } });
  map.addLayer({ id: "app-salinity", type: "circle", source: "app-salinity",
    paint: { "circle-color": ["get", "color"], "circle-radius": 8, "circle-stroke-color": "#fff", "circle-stroke-width": 2.5 } });
  map.addLayer({ id: "app-salinity-label", type: "symbol", source: "app-salinity", minzoom: 8,
    layout: { "text-field": ["get", "label"], "text-font": textFont, "text-size": 12.5, "text-offset": [0, 1.2], "text-anchor": "top", "text-optional": true },
    paint: { "text-color": "#333", "text-halo-color": "#fff", "text-halo-width": 1.6 } });

  // route points: instructions (turns), bridges, gates, waits
  map.addLayer({ id: "app-route-turns", type: "circle", source: "app-points", filter: ["==", ["get", "type"], "turn"], minzoom: 10,
    paint: { "circle-color": "#fff", "circle-radius": 5, "circle-stroke-color": "#7b1fa2", "circle-stroke-width": 2.5 } });
  map.addLayer({ id: "app-route-bridges", type: "circle", source: "app-points", filter: ["==", ["get", "type"], "bridge"],
    paint: { "circle-color": ["get", "color"], "circle-radius": ["interpolate", ["linear"], ["zoom"], 7, 5, 12, 8, 15, 11],
      "circle-stroke-color": ["case", ["get", "lowconf"], "#222", "#fff"], "circle-stroke-width": 2.5 } });
  map.addLayer({ id: "app-route-bridges-label", type: "symbol", source: "app-points", filter: ["==", ["get", "type"], "bridge"], minzoom: 11,
    layout: { "text-field": ["get", "label"], "text-font": boldFont, "text-size": 13, "text-offset": [0, 1.25], "text-anchor": "top", "text-optional": true },
    paint: { "text-color": ["get", "color"], "text-halo-color": "#fff", "text-halo-width": 2 } });
  map.addLayer({ id: "app-route-gates", type: "circle", source: "app-points", filter: ["==", ["get", "type"], "gate"],
    paint: { "circle-color": ["get", "color"], "circle-radius": ["interpolate", ["linear"], ["zoom"], 7, 6, 12, 10, 15, 13],
      "circle-stroke-color": "#fff", "circle-stroke-width": 3 } });
  map.addLayer({ id: "app-route-waits", type: "circle", source: "app-points", filter: ["==", ["get", "type"], "wait"],
    paint: { "circle-color": "#ef6c00", "circle-radius": ["interpolate", ["linear"], ["zoom"], 7, 7, 14, 13],
      "circle-stroke-color": "#fff", "circle-stroke-width": 3 } });
  map.addLayer({ id: "app-route-waits-label", type: "symbol", source: "app-points", filter: ["==", ["get", "type"], "wait"],
    layout: { "text-field": ["get", "label"], "text-font": boldFont, "text-size": 13, "text-offset": [0, 1.4], "text-anchor": "top", "text-allow-overlap": true },
    paint: { "text-color": "#ef6c00", "text-halo-color": "#fff", "text-halo-width": 2 } });
  map.addLayer({ id: "app-blocks", type: "circle", source: "app-blocks",
    paint: { "circle-color": "#d32f2f", "circle-radius": ["interpolate", ["linear"], ["zoom"], 7, 6, 14, 12],
      "circle-stroke-color": "#fff", "circle-stroke-width": 3 } });
  map.addLayer({ id: "app-blocks-label", type: "symbol", source: "app-blocks", minzoom: 11,
    layout: { "text-field": ["get", "label"], "text-font": boldFont, "text-size": 13, "text-offset": [0, 1.3], "text-anchor": "top", "text-optional": true },
    paint: { "text-color": "#d32f2f", "text-halo-color": "#fff", "text-halo-width": 2 } });
  map.addLayer({ id: "app-highlight", type: "circle", source: "app-highlight",
    paint: { "circle-color": "rgba(0,0,0,0)", "circle-radius": 20, "circle-stroke-color": "#ff1744", "circle-stroke-width": 4 } });
}

// ------------------------------------------------------------------------------------------
// data setters

export function setRoute(model) {
  current.route = model;
  const r = model ? model.result : null;
  map.getSource("app-route").setData(model && model.line
    ? { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: model.line.coords } } : EMPTY);
  map.getSource("app-done").setData(EMPTY);
  map.getSource("app-highlight").setData(EMPTY);
  const feats = [];
  if (r && model.ok) {
    (model.instructions || []).forEach((it, i) => {
      if (it.kind === "maneuver" && it.point) feats.push(pt(it.point, { type: "turn", idx: i }));
    });
    (r.bridges || []).forEach((b, i) => {
      const p = itemPoint(b);
      if (!p) return;
      const cls = headroomClass(b.headroom_m);
      feats.push(pt(p, { type: "bridge", idx: i, color: HEADROOM_COLORS[cls], lowconf: isLowConfidence(b.confidence),
        label: b.headroom_m != null ? `${b.headroom_m >= 0 ? "+" : ""}${numVi(b.headroom_m, 1)} m` : "?" }));
    });
    (r.gates || []).forEach((g, i) => {
      const p = itemPoint(g);
      if (p) feats.push(pt(p, { type: "gate", idx: i, color: gateState(g.state).color }));
    });
    (r.waits || []).forEach((w, i) => {
      const p = itemPoint(w);
      if (p) feats.push(pt(p, { type: "wait", idx: i, label: `Chờ ${Math.round((w.wait_s || 0) / 60)} phút` }));
    });
  }
  map.getSource("app-points").setData({ type: "FeatureCollection", features: feats });
  const blocks = r && !r.ok ? (r.blocks_on_shortest_route || []) : [];
  current.blocks = blocks;
  map.getSource("app-blocks").setData({ type: "FeatureCollection", features: blocks
    .map((b, i) => { const p = itemPoint(b); return p && pt(p, { idx: i, label: b.name || "Vật cản" }); }).filter(Boolean) });
}

function pt(coords, props) {
  return { type: "Feature", properties: props, geometry: { type: "Point", coordinates: coords } };
}

export function setTravelled(coords) {
  if (!map) return;
  map.getSource("app-done").setData(coords && coords.length > 1
    ? { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: coords } } : EMPTY);
}

export function highlight(point) {
  map.getSource("app-highlight").setData(point ? pt(point, {}) : EMPTY);
}

export function fitTo(coords, { animate = true } = {}) {
  if (!coords || !coords.length) return;
  updatePadding();
  const [w, s, e, n] = bboxOf(coords);
  map.fitBounds([[w, s], [e, n]], { padding: { top: 50, bottom: 50, left: 40, right: 80 }, maxZoom: 15, animate, duration: 800 });
}

export function flyTo(point, zoom = 15) {
  updatePadding();
  map.flyTo({ center: point, zoom: Math.max(map.getZoom(), zoom), duration: 900 });
}

/**
 * Persistent map padding that keeps content clear of the side panel (desktop), the bottom
 * sheet (mobile) or the navigation banners. Camera calls then only add small extra padding.
 */
export function updatePadding() {
  if (!map) return;
  const pad = { top: 0, bottom: 0, left: 0, right: 0 };
  const panel = document.getElementById("panel");
  if (document.body.classList.contains("navigating")) {
    const t = document.getElementById("nav-top").getBoundingClientRect();
    const b = document.getElementById("nav-bottom").getBoundingClientRect();
    pad.top = Math.round(t.bottom + 10);
    pad.bottom = Math.round(window.innerHeight - b.top + 10);
    document.body.style.setProperty("--nav-bottom-h", Math.round(window.innerHeight - b.top) + "px");
  } else if (panel) {
    const r = panel.getBoundingClientRect();
    if (window.matchMedia("(max-width: 759px)").matches) {
      // the sheet may be animating: use its target height
      const target = parseFloat(panel.style.getPropertyValue("--sheet-h"));
      pad.bottom = Math.min(Number.isFinite(target) ? target : r.height, window.innerHeight * 0.6);
      const top = document.getElementById("topbar");
      if (top) pad.top = Math.min(Math.round(top.getBoundingClientRect().bottom), window.innerHeight * 0.3);
    } else pad.left = r.right;
  }
  map.setPadding(pad);
}

export function setEndpoint(which, lonlat) {
  if (markers[which]) { markers[which].remove(); markers[which] = null; }
  if (!lonlat) return;
  const el = document.createElement("div");
  el.className = "pin " + which;
  el.title = which === "from" ? "Điểm đi (kéo để đổi)" : "Điểm đến (kéo để đổi)";
  const m = new maplibregl.Marker({ element: el, draggable: true, anchor: "bottom-left", offset: [-4, 4] })
    .setLngLat(lonlat).addTo(map);
  m.on("dragend", () => {
    const ll = m.getLngLat();
    handlers.onDragPoint && handlers.onDragPoint(which, [ll.lng, ll.lat]);
  });
  markers[which] = m;
}

export function setUserPosition(lonlat, heading) {
  if (!lonlat) { if (markers.me) { markers.me.remove(); markers.me = null; } return; }
  if (!markers.me) {
    const el = document.createElement("div");
    el.className = "me";
    el.innerHTML = `<svg class="arrow" viewBox="0 0 40 40"><circle cx="20" cy="20" r="17" fill="#0a58ca" stroke="#fff" stroke-width="3.5"/>
      <path d="M20 8.5 28 28 20 23.5 12 28Z" fill="#fff"/></svg>`;
    markers.me = new maplibregl.Marker({ element: el, rotationAlignment: "map" }).setLngLat(lonlat).addTo(map);
  }
  markers.me.setLngLat(lonlat);
  if (heading != null && !Number.isNaN(heading)) markers.me.setRotation(heading);
}

export function setGatesLive(fc) {
  const feats = ((fc && fc.features) || []).filter((f) => f.geometry).map((f, i) => ({
    ...f, properties: { ...f.properties, idx: i, color: gateState(f.properties.state).color, label: f.properties.name || "" },
  }));
  gatesLive = feats;
  map.getSource("app-gates-live").setData({ type: "FeatureCollection", features: feats });
  // the live layer replaces the static circles from the tiles
  if (map.getLayer("gates")) map.setLayoutProperty("gates", "visibility", "none");
}
let gatesLive = [];
let levelsData = [];
let salinityData = [];

export function setLevels(data) {
  levelsData = (data && data.stations) || [];
  const feats = levelsData.map((s, i) => (s.lon != null && s.lat != null)
    ? pt([s.lon, s.lat], { idx: i, label: s.station }) : null).filter(Boolean);
  map.getSource("app-levels").setData({ type: "FeatureCollection", features: feats });
}

export function salinityColor(v) {
  if (v == null) return "#8a8a8a";
  if (v < 1) return "#1b8a3a";
  if (v < 4) return "#e0a100";
  return "#d32f2f";
}

export function setSalinity(rows) {
  salinityData = rows || [];
  const byStation = new Map();
  for (const r of salinityData) {
    if (r.lon == null || r.lat == null) continue;
    const prev = byStation.get(r.station);
    if (!prev || (r.salinity_max_permille ?? 0) > (prev.salinity_max_permille ?? 0)) byStation.set(r.station, r);
  }
  const feats = [...byStation.values()].map((r) => pt([r.lon, r.lat], {
    station: r.station, color: salinityColor(r.salinity_max_permille), label: `${r.station} ${numVi(r.salinity_max_permille, 1)}‰`,
  }));
  map.getSource("app-salinity").setData({ type: "FeatureCollection", features: feats });
}

export function setGroupVisible(group, on) {
  if (!map) return;
  for (const id of GROUPS[group] || []) {
    if (!map.getLayer(id)) continue;
    // static gate circles stay hidden once live gate data is loaded
    const vis = on && !(id === "gates" && gatesLive.length) ? "visible" : "none";
    map.setLayoutProperty(id, "visibility", vis);
  }
}

// ------------------------------------------------------------------------------------------
// night mode: runtime paint overrides, restored when switched off

// Fallback when tiles/style-night.json is not served: the main basemap layers (ids from
// pipeline/tiles_app) in the night palette. App layers have their own night colours.
const NIGHT = {
  background: { "background-color": "#14181c" },
  land: { "fill-color": ["match", ["get", "class"], "vietnam", "#20262c", "#14181c"] },
  "ov-land": { "fill-color": ["match", ["get", "class"], "vietnam", "#20262c", "#14181c"] },
  ocean: { "fill-color": "#0b1c2c" },
  "ov-ocean": { "fill-color": "#0b1c2c" },
  "ov-water": { "fill-color": "#0f2a40" },
  water: { "fill-color": "#0f2a40" },
  "water-pond": { "fill-color": "#132f45" },
  "ov-nodata": { "fill-color": "#141a20" },
  "road-minor": { "line-color": "#30363d" },
  "road-major": { "line-color": "#3b424a" },
  "ov-road": { "line-color": "#3b424a" },
  "waterway-connector": { "line-color": "#2a6699" },
  "waterway-canal": { "line-color": "#2f7fbf" },
  "waterway-river": { "line-color": "#3b95d6" },
  "waterway-national-casing": { "line-color": "#0b1c2c" },
  "waterway-national": { "line-color": "#6cb8ff" },
  "ov-waterway-national": { "line-color": "#6cb8ff" },
};
const APP_NIGHT = {
  "app-route-casing": { "line-color": "#0e1419" },
  "app-route-line": { "line-color": "#e46cff" },
  "app-route-turns": { "circle-color": "#0e1419", "circle-stroke-color": "#e46cff" },
};
let nightPaint = null; // paint differences day -> night from tiles/style-night.json, if served

async function loadNightPaint(styleUrl, dayStyle) {
  try {
    const res = await fetch(new URL("style-night.json", new URL(styleUrl, location.href)).href);
    if (!res.ok) return;
    const night = await res.json();
    const day = new Map((dayStyle.layers || []).map((l) => [l.id, l]));
    const out = {};
    for (const l of night.layers || []) {
      const d = day.get(l.id);
      if (!d || !l.paint) continue;
      for (const [k, v] of Object.entries(l.paint)) {
        if (JSON.stringify(v) !== JSON.stringify((d.paint || {})[k])) (out[l.id] ||= {})[k] = v;
      }
    }
    nightPaint = out;
    if (nightOriginals) { setNight(false); setNight(true); }
  } catch { /* no night style: use the fallback table */ }
}

export function setNight(on) {
  if (!map) return;
  if (on && !nightOriginals) {
    nightOriginals = {};
    const base = nightPaint || NIGHT;
    for (const layer of map.getStyle().layers) {
      const over = { ...(base[layer.id] || {}), ...(APP_NIGHT[layer.id] || {}) };
      if (layer.type === "symbol" && !(nightPaint && nightPaint[layer.id] && nightPaint[layer.id]["text-color"])) {
        over["text-color"] = layer.id.startsWith("app-") ? map.getPaintProperty(layer.id, "text-color") : "#e9edf1";
        over["text-halo-color"] = "#0e1419";
      }
      if (!Object.keys(over).length) continue;
      nightOriginals[layer.id] = {};
      for (const [k, v] of Object.entries(over)) {
        nightOriginals[layer.id][k] = map.getPaintProperty(layer.id, k);
        try { map.setPaintProperty(layer.id, k, v); } catch { /* property not valid for layer */ }
      }
    }
  } else if (!on && nightOriginals) {
    for (const [id, props] of Object.entries(nightOriginals)) {
      if (!map.getLayer(id)) continue;
      for (const [k, v] of Object.entries(props)) {
        try { map.setPaintProperty(id, k, v); } catch { /* ignore */ }
      }
    }
    nightOriginals = null;
  }
}

// ------------------------------------------------------------------------------------------
// interaction: popups, tap / long-press to pick points

const CLICKABLE = [
  "app-route-waits", "app-route-gates", "app-route-bridges", "app-blocks", "app-gates-live",
  "app-levels", "app-salinity", "bridge", "ferry-terminal", "gate", "poi-market",
];

function bindEvents() {
  map.on("click", (e) => {
    if (handlers.isNavigating && handlers.isNavigating()) return;
    const layers = CLICKABLE.filter((id) => map.getLayer(id));
    const f = map.queryRenderedFeatures([[e.point.x - 8, e.point.y - 8], [e.point.x + 8, e.point.y + 8]], { layers })[0];
    if (f) return featurePopup(f, e.lngLat);
    pickPopup([e.lngLat.lng, e.lngLat.lat]);
  });
  map.on("contextmenu", (e) => pickPopup([e.lngLat.lng, e.lngLat.lat]));
  // long-press on touch screens
  let timer = null, start = null;
  map.on("touchstart", (e) => {
    if (e.originalEvent.touches.length !== 1) return;
    start = e.point;
    const ll = e.lngLat;
    timer = setTimeout(() => { timer = null; pickPopup([ll.lng, ll.lat]); }, 600);
  });
  const cancel = (e) => {
    if (!timer) return;
    if (e.type === "touchmove" && start && Math.hypot(e.point.x - start.x, e.point.y - start.y) < 10) return;
    clearTimeout(timer); timer = null;
  };
  map.on("touchmove", cancel);
  map.on("touchend", cancel);
  map.on("touchcancel", cancel);
  for (const id of CLICKABLE) {
    map.on("mouseenter", id, () => { map.getCanvas().style.cursor = "pointer"; });
    map.on("mouseleave", id, () => { map.getCanvas().style.cursor = ""; });
  }
  map.on("moveend", () => handlers.onMoveEnd && handlers.onMoveEnd());
  map.on("dragstart", () => handlers.onUserPan && handlers.onUserPan());
  map.on("rotate", () => handlers.onRotate && handlers.onRotate(map.getBearing()));
}

let openPopup = null;
function showPopup(lnglat, html) {
  if (openPopup) openPopup.remove();
  openPopup = popup().setLngLat(lnglat).setHTML(html).addTo(map);
  return openPopup;
}
export function closePopup() { if (openPopup) { openPopup.remove(); openPopup = null; } }

function pickActions(lonlat) {
  return `<div class="pick-actions">
    <button class="btn primary" data-pick="from" data-ll="${lonlat.join(",")}">Đi từ đây</button>
    <button class="btn" data-pick="to" data-ll="${lonlat.join(",")}">Đến đây</button></div>`;
}

function pickPopup(lonlat) {
  if (handlers.isNavigating && handlers.isNavigating()) return;
  const p = showPopup(lonlat, `<h4>Điểm đã chọn</h4>
    <div class="muted small">${lonlat[1].toFixed(5)}, ${lonlat[0].toFixed(5)}</div>${pickActions(lonlat)}`);
  wirePick(p);
}

function wirePick(p) {
  p.getElement().addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-pick]");
    if (!b) return;
    const ll = b.dataset.ll.split(",").map(Number);
    p.remove();
    handlers.onPick && handlers.onPick(b.dataset.pick, ll);
  });
}

const KIND_VI = { gate: "Cống", lock: "Âu thuyền" };

function featurePopup(f, lngLat) {
  const P = f.properties || {};
  const ll = f.geometry && f.geometry.type === "Point" ? f.geometry.coordinates : [lngLat.lng, lngLat.lat];
  let html = "";
  const r = current.route && current.route.result;
  switch (f.layer.id) {
    case "app-route-bridges": html = bridgeHtml(r.bridges[P.idx]); break;
    case "app-route-gates": html = gateHtml(r.gates[P.idx]); break;
    case "app-route-waits": {
      const w = r.waits[P.idx];
      html = `<h4>Điểm chờ</h4><p>${esc(w.text || w.reason)}</p>`;
      break;
    }
    case "app-blocks": {
      const b = current.blocks[P.idx];
      html = `<h4>${esc(b.name || "Vật cản")}</h4><p style="color:#c62828;font-weight:700">${esc(b.reason || "")}</p>
        <div class="small muted">Thời điểm qua: ${esc(fmtClock(b.time))} · độ tin cậy: ${esc(CONFIDENCE_VI[b.confidence] || b.confidence || "–")}</div>`;
      break;
    }
    case "app-gates-live": html = gateHtml(gatesLive[P.idx] ? gatesLive[P.idx].properties : P, true); break;
    case "app-levels": html = levelHtml(levelsData[P.idx]); break;
    case "app-salinity": html = salinityHtml(P.station); break;
    case "bridge": {
      html = `<h4>${esc(P.name || "Cầu không tên")}</h4><table class="kv">
        <tr><td>Tĩnh không (ước tính, mực nước chuẩn)</td><td><b>${P.clearance_m != null ? numVi(P.clearance_m, 1) + " m" : "chưa có"}</b></td></tr>
        <tr><td>Độ tin cậy</td><td>${esc(CONFIDENCE_VI[P.confidence] || P.confidence || "–")}</td></tr>
        ${P.tier ? `<tr><td>Tầng dữ liệu</td><td>T${esc(P.tier)}</td></tr>` : ""}
        ${P.province ? `<tr><td>Tỉnh</td><td>${esc(P.province)}</td></tr>` : ""}</table>
        <p class="small muted">Tĩnh không thực tế đổi theo con nước. Luôn tự quan sát trước khi qua cầu.</p>`;
      break;
    }
    case "poi-market": html = `<h4>${esc(P.name || "Chợ")}</h4><div class="muted">Chợ</div>`; break;
    case "gates":
    case "gate": html = `<h4>${esc(P.name || "Cống")}</h4><div>${esc(KIND_VI[P.kind] || "Cống")}${P.waterway_name ? " · " + esc(P.waterway_name) : ""}</div>
      <p class="small muted">Bật lớp “Cống” để xem trạng thái hiện tại.</p>`; break;
    case "ferry-terminal": html = `<h4>${esc(P.name || "Bến phà / bến đò")}</h4><div class="muted">Bến phà</div>`; break;
    default: html = `<h4>${esc(P.name || "")}</h4>`;
  }
  const p = showPopup(ll, html + pickActions(ll));
  wirePick(p);
}

export function bridgeHtml(b) {
  if (!b) return "";
  const cls = headroomClass(b.headroom_m);
  const verdict = { ok: "Qua được", tight: "Sát – dưới 1 m dư", block: "Không qua được", unknown: "Chưa rõ" }[cls];
  return `<h4>${esc(b.title || b.name || "Cầu không tên")}</h4>
    <span class="verdict" style="color:${HEADROOM_COLORS[cls]};background:${HEADROOM_COLORS[cls]}22">${verdict}${b.headroom_m != null ? ` · dư ${numVi(b.headroom_m, 1)} m` : ""}</span>
    <table class="kv">
      <tr><td>Tĩnh không ước tính lúc qua</td><td><b>${b.clearance_now_m != null ? numVi(b.clearance_now_m, 2) + " m" : "–"}</b></td></tr>
      <tr><td>Bạn cần (kể cả biên an toàn)</td><td>${b.required_m != null ? numVi(b.required_m, 2) + " m" : "–"}</td></tr>
      <tr><td>Giờ qua dự kiến</td><td>${esc(fmtClock(b.time))}</td></tr>
      <tr><td>Độ tin cậy</td><td>${esc(CONFIDENCE_VI[b.confidence] || b.confidence || "–")}</td></tr>
    </table>
    ${isLowConfidence(b.confidence) ? `<p class="small" style="color:#b07d00;font-weight:700">Chỉ là ước tính – tự quan sát trước khi qua.</p>` : ""}`;
}

export function gateHtml(g, live = false) {
  if (!g) return "";
  const st = gateState(g.state);
  const nc = g.next_change ? `<tr><td>Thay đổi tiếp theo</td><td>${esc(fmtClock(g.next_change, new Date().toISOString()))}</td></tr>` : "";
  const text = live ? (g.state_text || st.text) : (g.text || st.text);
  const src = g.source_url && /^https?:\/\//.test(g.source_url)
    ? `<a href="${esc(g.source_url)}" target="_blank" rel="noopener noreferrer">Nguồn thông tin</a>` : "";
  return `<h4>${esc(g.name || g.title || "Cống")}</h4>
    <span class="verdict" style="color:${st.color};background:${st.color}22">${esc(st.text)}</span>
    <p>${esc(text)}</p>
    <table class="kv">
      ${g.reason ? `<tr><td>Lý do</td><td>${esc(g.reason)}</td></tr>` : ""}
      ${nc}
      ${g.has_lock === true || g.has_lock === "true" ? `<tr><td>Âu thuyền</td><td>Có</td></tr>` : ""}
      ${g.delay_s ? `<tr><td>Thời gian qua âu</td><td>${Math.round(g.delay_s / 60)} phút</td></tr>` : ""}
    </table>
    <p class="small muted">Trạng thái cống là ước tính theo quy tắc vận hành và thông báo đã thu thập, không phải thông báo chính thức. ${src}</p>`;
}

const LEVEL_KIND = {
  obs_max: "Cao nhất đã đo", obs_min: "Thấp nhất đã đo",
  fc_max: "Đỉnh (cơ quan KTTV dự báo)", fc_min: "Chân (cơ quan KTTV dự báo)",
  tide_fc_high: "Triều cao (cơ quan KTTV dự báo)", tide_fc_low: "Triều thấp (cơ quan KTTV dự báo)",
  alarm_I: "Báo động I", alarm_II: "Báo động II", alarm_III: "Báo động III",
};
const DATUM_VI = { hon_dau: "hệ cao độ Hòn Dấu", station: "hệ cao độ trạm" };

export function levelHtml(s, { full = false } = {}) {
  if (!s) return "";
  const row = (o) => `<tr><td>${esc(o.date ? o.date.split("-").reverse().slice(0, 2).join("/") : "")}${o.time ? " " + esc(o.time) : ""}</td>
    <td>${esc(LEVEL_KIND[o.kind] || o.kind)}</td><td><b>${esc(o.value_cm)} cm</b></td></tr>`;
  const obs = (s.obs || []).slice(-(full ? 20 : 4));
  const fc = (s.official_forecast || []).slice(0, full ? 30 : 4);
  const datum = [...new Set([...obs, ...fc].map((o) => o.datum).filter(Boolean))].map((d) => DATUM_VI[d] || d).join(", ");
  const link = s.source_url && /^https?:\/\//.test(s.source_url)
    ? `<a href="${esc(s.source_url)}" target="_blank" rel="noopener noreferrer">Bản tin gốc</a>` : "";
  return `<h4>Trạm ${esc(s.station)}</h4>
    <span class="official">Số liệu chính thức của cơ quan KTTV</span>
    ${obs.length ? `<h3>Đã đo</h3><table class="kv">${obs.map(row).join("")}</table>` : ""}
    ${fc.length ? `<h3>Bản tin dự báo của cơ quan KTTV</h3><table class="kv">${fc.map(row).join("")}</table>` : ""}
    <p class="small muted">Nguồn: ${esc(s.source || "–")}, phát hành ${esc(fmtIssued(s.issued_at))}. ${datum ? "Cao độ theo " + esc(datum) + "." : ""} ${link}<br>
    caMap chỉ trích lại nguyên văn, không tự dự báo mực nước.</p>`;
}

export function fmtIssued(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(iso || "");
  return m ? `${m[4]}:${m[5]} ngày ${+m[3]}/${+m[2]}/${m[1]}` : "–";
}

function salinityHtml(station) {
  const rows = salinityData.filter((r) => r.station === station);
  if (!rows.length) return "";
  const s = rows[0];
  const link = s.source_url && /^https?:\/\//.test(s.source_url)
    ? `<a href="${esc(s.source_url)}" target="_blank" rel="noopener noreferrer">Bản tin gốc</a>` : "";
  return `<h4>Độ mặn – ${esc(station)}</h4><span class="official">Số liệu chính thức của cơ quan KTTV</span>
    <table class="kv"><tr><th>Thời kỳ</th><th>Độ mặn lớn nhất (dự báo)</th></tr>
    ${rows.map((r) => `<tr><td>${esc(dm(r.period_start))}–${esc(dm(r.period_end))}</td><td><b>${numVi(r.salinity_max_permille, 1)} ‰</b></td></tr>`).join("")}</table>
    <p class="small muted">Nguồn: ${esc(s.source || "–")}, phát hành ${esc(fmtIssued(s.issued_at))}. ${link}</p>`;
}
const dm = (d) => (d ? d.split("-").reverse().slice(0, 2).join("/") : "");
