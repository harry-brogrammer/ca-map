// Static (no server) implementation of the caMap API: everything comes from data/*.json next to the
// app, routing runs in a Web Worker (js/router/worker.js). Same response shapes as server/API.md.

import {
  SearchIndex, WaterwayIndex, parseTimeline, gatesAt, withAgeDays, stripKeys,
} from "./staticdata.js";

export const H5_WARNING =
  "Bản web chưa tính con nước: tĩnh không cầu được tính theo mực nước cao (H5). Luôn tự quan sát trước khi qua cầu.";

/** App base URL without trailing slash, e.g. https://host/ca-map/song */
export function appBase() {
  return new URL(".", location.href).href.replace(/\/$/, "");
}

export function dataUrl(name) {
  return new URL("data/" + name, location.href).href;
}

export class StaticError extends Error {
  constructor(message, status = 0, network = false) {
    super(message);
    this.status = status;
    this.network = network;
  }
}

const cache = new Map();
/** Fetch data/<name> once per page (the service worker keeps a copy for offline use). */
function loadJson(name) {
  if (cache.has(name)) return cache.get(name);
  const p = (async () => {
    let res;
    try {
      res = await fetch(dataUrl(name), { cache: "no-cache" });
    } catch {
      throw new StaticError(
        navigator.onLine === false
          ? "Đang ngoại tuyến và dữ liệu này chưa được lưu trên máy."
          : "Không tải được dữ liệu của bản web, vui lòng thử lại.", 0, true);
    }
    if (!res.ok) throw new StaticError(`Không tải được dữ liệu (${name}, HTTP ${res.status}).`, res.status);
    return res.json();
  })();
  cache.set(name, p);
  p.catch(() => cache.delete(name));
  return p;
}

let searchIndex = null;
function getSearch() {
  if (!searchIndex) {
    searchIndex = loadJson("search.json").then((d) => new SearchIndex(d));
    searchIndex.catch(() => { searchIndex = null; });
  }
  return searchIndex;
}

let waterways = null;
function getWaterways() {
  if (!waterways) {
    waterways = loadJson("reverse.json").then((d) => new WaterwayIndex(d));
    waterways.catch(() => { waterways = null; });
  }
  return waterways;
}

let timeline = null;
/** Router timeline (gates on the routing graph) + the build's own timelines for the other gates. */
function getTimeline() {
  if (!timeline) {
    timeline = Promise.all([
      loadJson("gates_timeline.json").catch(() => null),
      loadJson("gates.json").catch(() => ({ gates: [] })),
    ]).then(([tl, g]) => {
      const out = parseTimeline(tl || { valid_from: g.valid_from, valid_until: g.valid_until, gates: {} });
      const extra = parseTimeline({ gates: Object.fromEntries((g.gates || []).filter((x) => x.timeline).map((x) => [x.gate_id, x.timeline])) });
      for (const [id, v] of extra.byId) if (!out.byId.has(id)) out.byId.set(id, v);
      return out;
    });
  }
  return timeline;
}

// ------------------------------------------------------------------------------------------
// router (Web Worker owned by js/router/)

let router = null;     // Promise<{route(request): Promise}>
let routerError = null;
let seq = 0;

function makeWorkerRouter() {
  return new Promise((resolve, reject) => {
    let w;
    try {
      w = new Worker(new URL("./router/worker.js", import.meta.url), { type: "module" });
    } catch (e) {
      reject(e);
      return;
    }
    const pending = new Map();
    const failAll = (msg) => {
      routerError = msg;
      for (const { rej } of pending.values()) rej(new StaticError(msg, 503, true));
      pending.clear();
    };
    w.onmessage = (ev) => {
      const m = ev.data || {};
      if (m.id == null || m.id === 0) {          // reply to 'load' (id 0)
        if (m.type === "error" || m.ok === false) failAll(m.error || "Không nạp được dữ liệu tìm đường.");
        return;
      }
      const p = pending.get(m.id);
      if (!p) return;
      pending.delete(m.id);
      if (m.ok) p.res(m.data);
      else p.rej(new StaticError(m.error || "Không tìm được tuyến cho yêu cầu này.", m.status || 400, (m.status || 400) >= 500));
    };
    w.onerror = (ev) => {
      ev.preventDefault?.();
      failAll("Bản web chưa có bộ tìm đường (không nạp được js/router/worker.js).");
    };
    // baseUrl = folder holding route_graph.json + gates_timeline.json (absolute: the worker resolves
    // relative URLs against its own script URL)
    w.postMessage({ type: "load", id: 0, baseUrl: dataUrl("") });
    resolve({
      route(request) {
        if (routerError) return Promise.reject(new StaticError(routerError, 503, true));
        const id = ++seq;
        return new Promise((res, rej) => {
          pending.set(id, { res, rej });
          w.postMessage({ type: "route", id, request });
        });
      },
    });
  });
}

async function makeInlineRouter() {
  const mod = await import("./router/index.js");
  const r = await mod.loadRouter(dataUrl(""));
  return { route: (request) => Promise.resolve(mod.planRoute(r, request)) };
}

function getRouter() {
  if (!router) {
    router = makeWorkerRouter().catch(() => makeInlineRouter());
    router.catch(() => { router = null; });
  }
  return router;
}

function abortable(promise, signal) {
  if (!signal) return promise;
  return new Promise((res, rej) => {
    if (signal.aborted) { rej(new DOMException("aborted", "AbortError")); return; }
    signal.addEventListener("abort", () => rej(new DOMException("aborted", "AbortError")), { once: true });
    promise.then(res, rej);
  });
}

function addStaticWarning(data) {
  const r = data && data.result;
  if (!r) return data;
  r.warnings = Array.isArray(r.warnings) ? r.warnings : [];
  if (!r.warnings.some((w) => /\bH5\b|con nước/i.test(String(w)))) r.warnings.push(H5_WARNING);
  return data;
}

// ------------------------------------------------------------------------------------------

export const staticApi = {
  health: async () => ({ ok: true, static: true }),
  meta: async () => {
    const m = await loadJson("meta.json");
    return { ...m, style_url: m.style_url || "tiles/style.json" };
  },
  route: async (body, signal) => {
    let r;
    try {
      r = await abortable(getRouter(), signal);
    } catch (e) {
      if (e && e.name === "AbortError") throw e;
      throw new StaticError("Bản web chưa có bộ tìm đường hoặc không nạp được dữ liệu tìm đường.", 503, true);
    }
    const data = await abortable(r.route(body), signal);
    return addStaticWarning(stripKeys(data));
  },
  search: async (q, near, signal) => {
    const idx = await abortable(getSearch(), signal);
    return idx.search(q, 10, near);
  },
  reverse: async (lonlat) => {
    const [idx, ww] = await Promise.all([getSearch(), getWaterways().catch(() => null)]);
    const hit = ww ? ww.nearest(lonlat[0], lonlat[1], 3000) : null;
    return { waterway: hit ? hit[0] : null, dist_m: hit ? Math.round(hit[1]) : null, place: idx.placeLabel(lonlat[0], lonlat[1]) || null };
  },
  gates: async (at) => {
    const [g, tl] = await Promise.all([loadJson("gates.json"), getTimeline()]);
    return gatesAt(g.gates, tl, at || Date.now());
  },
  levels: async () => withAgeDays(await loadJson("levels.json")),
  salinity: () => loadJson("salinity.json"),
  /** Start loading the routing graph and the search index in the background. */
  prefetch: () => {
    getSearch().catch(() => {});
    getRouter().catch(() => {});
  },
  timelineInfo: async () => {
    const tl = await getTimeline();
    return { generatedAt: tl.generatedAt, validUntil: tl.validUntil };
  },
};
