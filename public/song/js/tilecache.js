// Offline map packages: whole .pmtiles files stored in Cache Storage, read back by a custom
// pmtiles Source (falls back to HTTP Range requests when the package is not downloaded).
/* global pmtiles */

export const TILE_CACHE = "camap-pmtiles-v1";

const blobs = new Map();   // absolute url -> Blob | null (null = known not cached)
const protocol = new pmtiles.Protocol();
let registered = false;

export function registerProtocol(maplibregl) {
  if (registered) return;
  maplibregl.addProtocol("pmtiles", protocol.tile);
  registered = true;
}

async function cachedBlob(url) {
  if (blobs.has(url)) return blobs.get(url);
  let blob = null;
  try {
    if (self.caches) {
      const c = await caches.open(TILE_CACHE);
      const r = await c.match(url);
      if (r) blob = await r.blob();
    }
  } catch { /* Cache Storage unavailable (e.g. insecure context) */ }
  blobs.set(url, blob);
  return blob;
}

/** pmtiles Source: Cache Storage first, network (HTTP Range) otherwise. */
export class CachedSource {
  constructor(url) {
    this.url = url;
    this.net = new pmtiles.FetchSource(url);
  }
  getKey() { return this.url; }
  async getBytes(offset, length, signal, etag) {
    const blob = await cachedBlob(this.url);
    if (blob) {
      const data = await blob.slice(offset, offset + length).arrayBuffer();
      return { data };
    }
    return this.net.getBytes(offset, length, signal, etag);
  }
}

/** Make the global protocol use a CachedSource for this archive URL (absolute http URL). */
export function registerArchive(url) {
  protocol.add(new pmtiles.PMTiles(new CachedSource(url)));
}

export function absUrl(u) { return new URL(u, location.href).href; }

/** Map of absolute url -> {bytes, downloadedAt} for downloaded packages. */
export async function listDownloaded() {
  const out = new Map();
  try {
    const c = await caches.open(TILE_CACHE);
    for (const req of await c.keys()) {
      const r = await c.match(req);
      out.set(req.url, {
        bytes: +(r.headers.get("Content-Length") || 0),
        downloadedAt: r.headers.get("X-Camap-Downloaded-At"),
      });
    }
  } catch { /* ignore */ }
  return out;
}

/**
 * Download a whole package into Cache Storage. onProgress(loaded, total).
 * Resolves to the byte size. The service worker does not intercept .pmtiles.
 */
export async function downloadPackage(url, { expectedBytes, onProgress, signal } = {}) {
  url = absUrl(url);
  const res = await fetch(url, { signal, cache: "no-store" });
  if (!res.ok || !res.body) throw new Error(`Tải thất bại (HTTP ${res.status}).`);
  const total = +(res.headers.get("Content-Length") || expectedBytes || 0);
  const reader = res.body.getReader();
  const chunks = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.byteLength;
    if (onProgress) onProgress(loaded, total);
  }
  if (total && loaded !== total) throw new Error("Tải không trọn vẹn, vui lòng thử lại.");
  const blob = new Blob(chunks, { type: "application/octet-stream" });
  const c = await caches.open(TILE_CACHE);
  await c.put(url, new Response(blob, {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Length": String(blob.size),
      "X-Camap-Downloaded-At": new Date().toISOString(),
    },
  }));
  blobs.delete(url);
  registerArchive(url); // fresh instance: header/directories re-read from the cached copy
  return blob.size;
}

export async function deletePackage(url) {
  url = absUrl(url);
  const c = await caches.open(TILE_CACHE);
  await c.delete(url);
  blobs.delete(url);
  registerArchive(url);
}
