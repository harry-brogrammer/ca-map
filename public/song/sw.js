// caMap service worker: app shell + vendor + style + glyphs offline.
// .pmtiles are NOT handled here: whole packages live in the "camap-pmtiles-v1" cache and are
// read by the page's CachedSource (js/tilecache.js); Range requests go straight to the network.
const VERSION = "v3-s20261216T11102";
// Everything is relative to the service worker's own folder, so the same file works at "/" (local
// server) and under any sub-path (static build on GitHub Pages, e.g. /ca-map/song/).
const BASE = new URL("./", self.location.href);
const BASE_PATH = BASE.pathname;                       // "/" or "/ca-map/song/"
const SCOPE_KEY = BASE_PATH === "/" ? "" : ":" + BASE_PATH;
const SHELL_PREFIX = "camap-shell" + SCOPE_KEY + "-";
const SHELL = SHELL_PREFIX + VERSION;
const RUNTIME = "camap-runtime" + SCOPE_KEY + "-v1";

const SHELL_FILES = [
  "./", "index.html", "config.js", "manifest.webmanifest", "icons/icon.svg", "icons/icon-maskable.svg",
  "css/app.css",
  "js/main.js", "js/api.js", "js/static_api.js", "js/staticdata.js", "js/store.js", "js/ui.js", "js/format.js",
  "js/geo.js", "js/nav.js", "js/mapview.js", "js/routeview.js", "js/navigation.js", "js/voice.js", "js/panels.js",
  "js/tilecache.js", "js/steps.js", "js/icons.js",
  "vendor/maplibre-gl.js", "vendor/maplibre-gl.css", "vendor/pmtiles.js",
];
// Glyph ranges Vietnamese text needs (Latin, Latin Ext-A/B, combining marks, Latin Ext Additional).
const GLYPH_RANGES = ["0-255", "256-511", "512-767", "768-1023", "7680-7935", "8192-8447"];

const abs = (rel) => new URL(rel, BASE).href;

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const shell = await caches.open(SHELL);
    await shell.addAll(SHELL_FILES.map(abs));
    // Best effort: style + glyphs for the font stacks the style uses.
    try {
      const rt = await caches.open(RUNTIME);
      const styleUrl = abs("tiles/style.json");
      const res = await fetch(styleUrl, { cache: "no-store" });
      if (res.ok) {
        const style = await res.clone().json();
        await rt.put(styleUrl, res);
        const fonts = new Set();
        for (const l of style.layers || []) {
          const f = l.layout && l.layout["text-font"];
          if (Array.isArray(f)) fonts.add(f.join(","));
        }
        // static build: the raw style has "{origin}" placeholders (= the app's base URL)
        const glyphs = String(style.glyphs || "glyphs/{fontstack}/{range}.pbf")
          .replaceAll("{origin}", BASE.href.replace(/\/$/, ""));
        const urls = [];
        for (const f of fonts) for (const r of GLYPH_RANGES) {
          urls.push(new URL(glyphs.replace("{fontstack}", f).replace("{range}", r), BASE).href);
        }
        await Promise.all(urls.map(async (u) => {
          try {
            const g = await fetch(u);
            if (g.ok && new URL(g.url).origin === self.location.origin) await rt.put(u, g);
          } catch { /* ignore */ }
        }));
      }
    } catch { /* offline install or no server: fine */ }
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) {
      // only this deployment's old shells (other caMap copies on the same origin keep theirs)
      if (k.startsWith(SHELL_PREFIX) && k !== SHELL && !k.slice(SHELL_PREFIX.length).includes(":")) await caches.delete(k);
    }
    await self.clients.claim();
  })());
});

async function networkFirst(req, cacheName, timeoutMs = 5000) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(req, { ignoreSearch: cacheName === SHELL });
  try {
    const net = fetch(req).then((res) => {
      if (res.ok) cache.put(req, res.clone()).catch(() => {});
      return res;
    });
    // the timeout only matters when there is a cached copy to fall back to (large data files
    // such as the routing graph may take long on a slow connection the first time)
    return await (cached ? Promise.race([
      net, new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), timeoutMs)),
    ]) : net);
  } catch (e) {
    const hit = cached || await cache.match(req, { ignoreSearch: cacheName === SHELL });
    if (hit) return markCached(hit);
    if (req.mode === "navigate") {
      const idx = await caches.match(abs("index.html"));
      if (idx) return idx;
    }
    throw e;
  }
}

async function cacheFirst(req, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) cache.put(req, res.clone());
  return res;
}

/** Tag responses served from cache so the app can tell "offline data" from a live answer. */
function markCached(res) {
  const h = new Headers(res.headers);
  h.set("X-Camap-From-Cache", "1");
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(BASE_PATH)) return;
  const p = url.pathname.slice(BASE_PATH.length);       // path relative to the app, no leading "/"
  if (p.endsWith(".pmtiles") || p.startsWith("__camap/")) return;
  if (/^api\/(meta|gates|levels|salinity)$/.test(p)) {
    event.respondWith(networkFirst(req, RUNTIME, 8000));
    return;
  }
  if (p.startsWith("api/")) return; // search, reverse, health, route: live only
  // static build data (search index, routing graph, gate timeline, levels): kept for offline use
  if (p.startsWith("data/")) { event.respondWith(networkFirst(req, RUNTIME, 8000)); return; }
  if (p.startsWith("glyphs/")) { event.respondWith(cacheFirst(req, RUNTIME)); return; }
  if (p === "tiles/style.json") { event.respondWith(networkFirst(req, RUNTIME)); return; }
  if (p.startsWith("tiles/")) return;
  event.respondWith(networkFirst(req, SHELL));
});
