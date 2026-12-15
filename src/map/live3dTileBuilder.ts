import type { HcmcTileBuildingRaw, HcmcTilePayload } from '@/map/hcmc3dTiles';

/**
 * Bounding box covering 100% of Ho Chi Minh City and all 13 Mekong Delta provinces
 * (Long An, Tiền Giang, Bến Tre, Trà Vinh, Vĩnh Long, Đồng Tháp, An Giang,
 * Cần Thơ, Hậu Giang, Sóc Trăng, Bạc Liêu, Cà Mau, Kiên Giang incl. Phú Quốc).
 * Format: [westLng, southLat, eastLng, northLat].
 */
export const MEKONG_HCMC_BBOX: readonly [number, number, number, number] = [
  103.80,
  8.40,
  107.05,
  11.20,
];

const OPENFREEMAP_TILEJSON_URL = 'https://tiles.openfreemap.org/planet';
const FALLBACK_MVT_TEMPLATE = 'https://tiles.openfreemap.org/planet/20261122_124456_pt/{z}/{x}/{y}.pbf';
const MAX_CONCURRENT_LIVE_FETCHES = 6;
const MAX_BUILDINGS_PER_TILE = 360;
const MAX_TREES_PER_TILE = 200;
const DEFAULT_WARM_ROOF_COLOR: readonly [number, number, number] = [214, 152, 126];

export interface DecodedBuilding {
  readonly ring: ReadonlyArray<readonly [number, number]>;
  readonly height: number;
  readonly area: number;
  readonly extent: number;
}

export interface DecodedWater {
  readonly ring: ReadonlyArray<readonly [number, number]>;
  readonly extent: number;
}

export interface DecodedMvtLayers {
  readonly buildings: DecodedBuilding[];
  readonly waters: DecodedWater[];
}

export function isInsideMekongHcmc(lng: number, lat: number): boolean {
  return (
    lng >= MEKONG_HCMC_BBOX[0] &&
    lng <= MEKONG_HCMC_BBOX[2] &&
    lat >= MEKONG_HCMC_BBOX[1] &&
    lat <= MEKONG_HCMC_BBOX[3]
  );
}

const utf8Decoder = new TextDecoder('utf-8');

function readVarint(buf: Uint8Array, start: number): [number, number] {
  let i = start;
  let val = 0;
  let shift = 0;
  while (i < buf.length) {
    const b = buf[i]!;
    i += 1;
    if (shift < 28) {
      val |= (b & 0x7f) << shift;
    } else {
      val += (b & 0x7f) * 2 ** shift;
    }
    if ((b & 0x80) === 0) {
      return [val >>> 0 === val ? val : val, i];
    }
    shift += 7;
  }
  return [val, i];
}

function skipWireValue(buf: Uint8Array, i: number, wt: number): number {
  if (wt === 0) {
    return readVarint(buf, i)[1];
  }
  if (wt === 1) {
    return i + 8;
  }
  if (wt === 2) {
    const [len, next] = readVarint(buf, i);
    return next + len;
  }
  if (wt === 5) {
    return i + 4;
  }
  return buf.length;
}

function ringAreaPx(ring: ReadonlyArray<readonly [number, number]>): number {
  let a = 0;
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const p1 = ring[i]!;
    const p2 = ring[(i + 1) % n]!;
    a += p1[0] * p2[1] - p2[0] * p1[1];
  }
  return a * 0.5;
}

function pointInPoly(x: number, y: number, poly: ReadonlyArray<readonly [number, number]>): boolean {
  let inside = false;
  const n = poly.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const pi = poly[i]!;
    const pj = poly[j]!;
    const xi = pi[0];
    const yi = pi[1];
    const xj = pj[0];
    const yj = pj[1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-12) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function tilePxToLonLat(
  tx: number,
  ty: number,
  z: number,
  px: number,
  py: number,
  extent = 4096,
): [number, number] {
  const n = 1 << z;
  const lon = ((tx + px / extent) / n) * 360 - 180;
  const latRad = Math.atan(Math.sinh(Math.PI * (1 - (2 * (ty + py / extent)) / n)));
  return [lon, (latRad * 180) / Math.PI];
}

function round5(n: number): number {
  return Math.round(n * 1e5) / 1e5;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

/**
 * Zero-dependency protobuf wire-format decoder for Mapbox Vector Tiles (MVT).
 * Extracts polygon features from the `building` and `water` layers.
 */
export function decodeMvtLayers(buf: Uint8Array): DecodedMvtLayers {
  const buildings: DecodedBuilding[] = [];
  const waters: DecodedWater[] = [];

  let i = 0;
  const nRaw = buf.length;

  while (i < nRaw) {
    const [tag, afterTag] = readVarint(buf, i);
    i = afterTag;
    const fieldNum = tag >>> 3;
    const wireType = tag & 7;

    if (fieldNum !== 3 || wireType !== 2) {
      i = skipWireValue(buf, i, wireType);
      continue;
    }

    const [layerLen, layerStart] = readVarint(buf, i);
    const layerEnd = Math.min(nRaw, layerStart + layerLen);
    i = layerEnd;
    const layer = buf.subarray(layerStart, layerEnd);

    let name = '';
    const keys: string[] = [];
    const vals: Array<string | number | boolean | null> = [];
    const feats: Uint8Array[] = [];
    let extent = 4096;

    let j = 0;
    const nLay = layer.length;
    while (j < nLay) {
      const [lt, afterLt] = readVarint(layer, j);
      j = afterLt;
      const fn = lt >>> 3;
      const wt = lt & 7;

      if (fn === 1 && wt === 2) {
        const [l, start] = readVarint(layer, j);
        name = utf8Decoder.decode(layer.subarray(start, start + l));
        j = start + l;
      } else if (fn === 3 && wt === 2) {
        const [l, start] = readVarint(layer, j);
        keys.push(utf8Decoder.decode(layer.subarray(start, start + l)));
        j = start + l;
      } else if (fn === 4 && wt === 2) {
        const [l, start] = readVarint(layer, j);
        const vb = layer.subarray(start, start + l);
        j = start + l;

        let k = 0;
        let v: string | number | boolean | null = null;
        while (k < vb.length) {
          const [vt, afterVt] = readVarint(vb, k);
          k = afterVt;
          const vfn = vt >>> 3;
          const vwt = vt & 7;
          if (vfn === 1 && vwt === 2) {
            const [vl, vStart] = readVarint(vb, k);
            v = utf8Decoder.decode(vb.subarray(vStart, vStart + vl));
            k = vStart + vl;
          } else if (vfn === 2 && vwt === 5 && k + 4 <= vb.length) {
            const dv = new DataView(vb.buffer, vb.byteOffset + k, 4);
            v = dv.getFloat32(0, true);
            k += 4;
          } else if (vfn === 3 && vwt === 1 && k + 8 <= vb.length) {
            const dv = new DataView(vb.buffer, vb.byteOffset + k, 8);
            v = dv.getFloat64(0, true);
            k += 8;
          } else if ((vfn === 4 || vfn === 5 || vfn === 6) && vwt === 0) {
            const [num, nextK] = readVarint(vb, k);
            v = vfn === 6 ? (num >>> 1) ^ -(num & 1) : num;
            k = nextK;
          } else if (vfn === 7 && vwt === 0) {
            const [bVal, nextK] = readVarint(vb, k);
            v = bVal !== 0;
            k = nextK;
          } else {
            k = skipWireValue(vb, k, vwt);
          }
        }
        vals.push(v);
      } else if (fn === 2 && wt === 2) {
        const [l, start] = readVarint(layer, j);
        feats.push(layer.subarray(start, start + l));
        j = start + l;
      } else if (fn === 5 && wt === 0) {
        const [extVal, nextJ] = readVarint(layer, j);
        extent = extVal || 4096;
        j = nextJ;
      } else {
        j = skipWireValue(layer, j, wt);
      }
    }

    if (name !== 'building' && name !== 'water') {
      continue;
    }

    for (let fi = 0; fi < feats.length; fi++) {
      const fb = feats[fi]!;
      let k = 0;
      const tags: number[] = [];
      let gtype = 0;
      const geom: number[] = [];

      while (k < fb.length) {
        const [ft, afterFt] = readVarint(fb, k);
        k = afterFt;
        const ffn = ft >>> 3;
        const fwt = ft & 7;

        if (ffn === 2 && fwt === 2) {
          const [fl, start] = readVarint(fb, k);
          k = start;
          const end = Math.min(fb.length, start + fl);
          while (k < end) {
            const [tv, nextK] = readVarint(fb, k);
            tags.push(tv);
            k = nextK;
          }
        } else if (ffn === 3 && fwt === 0) {
          const [gt, nextK] = readVarint(fb, k);
          gtype = gt;
          k = nextK;
        } else if (ffn === 4 && fwt === 2) {
          const [fl, start] = readVarint(fb, k);
          k = start;
          const end = Math.min(fb.length, start + fl);
          while (k < end) {
            const [gv, nextK] = readVarint(fb, k);
            geom.push(gv);
            k = nextK;
          }
        } else {
          k = skipWireValue(fb, k, fwt);
        }
      }

      if (gtype !== 3) {
        continue;
      }

      // Decode polygon rings in tile pixel space (0..extent)
      let cx = 0;
      let cy = 0;
      let gi = 0;
      const rings: Array<Array<[number, number]>> = [];
      let cur: Array<[number, number]> = [];

      while (gi < geom.length) {
        const cmdInt = geom[gi++]!;
        const cmd = cmdInt & 7;
        const cnt = cmdInt >>> 3;

        if (cmd === 7) {
          if (cur.length >= 3) {
            rings.push(cur);
          }
          cur = [];
          continue;
        }

        for (let c = 0; c < cnt && gi + 1 < geom.length; c++) {
          const rawDx = geom[gi++]!;
          const rawDy = geom[gi++]!;
          const dx = (rawDx >>> 1) ^ -(rawDx & 1);
          const dy = (rawDy >>> 1) ^ -(rawDy & 1);
          cx += dx;
          cy += dy;
          if (cmd === 1) {
            if (cur.length >= 3) {
              rings.push(cur);
            }
            cur = [[cx, cy]];
          } else if (cmd === 2) {
            cur.push([cx, cy]);
          }
        }
      }

      if (cur.length >= 3) {
        rings.push(cur);
      }
      if (rings.length === 0) {
        continue;
      }

      if (name === 'building') {
        let hRaw: string | number | boolean | null = null;
        for (let m = 0; m + 1 < tags.length; m += 2) {
          const key = keys[tags[m]!];
          if (key === 'render_height') {
            hRaw = vals[tags[m + 1]!] ?? null;
            break;
          }
          if (key === 'height' && hRaw === null) {
            hRaw = vals[tags[m + 1]!] ?? null;
          }
        }
        const parsedH = typeof hRaw === 'number' ? hRaw : typeof hRaw === 'string' ? Number(hRaw) : 0;
        const height = Number.isFinite(parsedH) ? parsedH : 0;

        for (let ri = 0; ri < rings.length; ri++) {
          const r = rings[ri]!;
          const signedArea = ringAreaPx(r);
          // For multi-ring polygons, skip interior courtyard rings (negative area in MVT screen coords)
          if (rings.length > 1 && signedArea <= 0) {
            continue;
          }
          const area = Math.abs(signedArea);
          if (area < 18) {
            continue;
          }
          buildings.push({ ring: r, height, area, extent });
        }
      } else if (name === 'water') {
        for (let ri = 0; ri < rings.length; ri++) {
          const r = rings[ri]!;
          if (ringAreaPx(r) > 25) {
            waters.push({ ring: r, extent });
          }
        }
      }
    }
  }

  return { buildings, waters };
}

// --- Lazy OpenFreeMap TileJSON resolver ---

let mvtTemplatePromise: Promise<string> | null = null;

function resolveMvtTemplate(): Promise<string> {
  if (!mvtTemplatePromise) {
    mvtTemplatePromise = fetch(OPENFREEMAP_TILEJSON_URL)
      .then((res) => (res.ok ? (res.json() as Promise<{ tiles?: string[] }>) : null))
      .then((data) => {
        const tpl = data?.tiles?.[0];
        return typeof tpl === 'string' && tpl.includes('{z}') ? tpl : FALLBACK_MVT_TEMPLATE;
      })
      .catch(() => FALLBACK_MVT_TEMPLATE);
  }
  return mvtTemplatePromise;
}

// --- Concurrency limiter (max 6 concurrent live tile fetches) ---

let activeFetches = 0;
const waitQueue: Array<() => void> = [];

function acquireFetchSlot(): Promise<void> {
  if (activeFetches < MAX_CONCURRENT_LIVE_FETCHES) {
    activeFetches += 1;
    return Promise.resolve();
  }
  return new Promise<void>((resolve) => {
    waitQueue.push(() => {
      activeFetches += 1;
      resolve();
    });
  });
}

function releaseFetchSlot(): void {
  activeFetches = Math.max(0, activeFetches - 1);
  const next = waitQueue.shift();
  if (next) next();
}

// --- Satellite Esri World Imagery pixel sampler ---

interface SatelliteImagePixels {
  readonly data: Uint8ClampedArray;
  readonly width: number;
  readonly height: number;
}

async function loadImageViaElement(url: string): Promise<HTMLImageElement | null> {
  if (typeof Image === 'undefined') return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

async function fetchSatellitePixels(tx: number, ty: number, z: number): Promise<SatelliteImagePixels | null> {
  const satUrl = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${ty}/${tx}`;
  try {
    let source: CanvasImageSource | null = null;
    let width = 256;
    let height = 256;
    let closeBitmap: (() => void) | null = null;

    if (typeof createImageBitmap === 'function') {
      const res = await fetch(satUrl, { mode: 'cors' });
      if (!res.ok) return null;
      const blob = await res.blob();
      const bitmap = await createImageBitmap(blob);
      source = bitmap;
      width = bitmap.width;
      height = bitmap.height;
      closeBitmap = () => bitmap.close();
    } else {
      const img = await loadImageViaElement(satUrl);
      if (!img) return null;
      source = img;
      width = img.naturalWidth || 256;
      height = img.naturalHeight || 256;
    }

    try {
      if (typeof OffscreenCanvas !== 'undefined') {
        const canvas = new OffscreenCanvas(width, height);
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;
        ctx.drawImage(source, 0, 0, width, height);
        const imgData = ctx.getImageData(0, 0, width, height);
        return { data: imgData.data, width, height };
      }

      if (typeof document !== 'undefined') {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;
        ctx.drawImage(source, 0, 0, width, height);
        const imgData = ctx.getImageData(0, 0, width, height);
        return { data: imgData.data, width, height };
      }
      return null;
    } finally {
      closeBitmap?.();
    }
  } catch {
    return null;
  }
}

async function maybeDecompressGzip(bytes: Uint8Array): Promise<Uint8Array> {
  if (bytes.length < 2 || bytes[0] !== 0x1f || bytes[1] !== 0x8b) {
    return bytes;
  }
  if (typeof DecompressionStream === 'undefined') {
    return bytes;
  }
  const ds = new DecompressionStream('gzip');
  const writer = ds.writable.getWriter();
  await writer.write(new Uint8Array(bytes));
  await writer.close();
  const out = await new Response(ds.readable).arrayBuffer();
  return new Uint8Array(out);
}

/**
 * Tier 2 live client-side 3D tile generator.
 * Fetches MVT vector geometry + Esri World Imagery in parallel and returns an
 * HcmcTilePayload matching the pre-baked Tier 1 JSON schema.
 */
export async function fetchLive3DTile(
  tx: number,
  ty: number,
  z: number,
): Promise<HcmcTilePayload | null> {
  await acquireFetchSlot();
  try {
    const template = await resolveMvtTemplate();
    const mvtUrl = template
      .replace('{z}', String(z))
      .replace('{x}', String(tx))
      .replace('{y}', String(ty));

    const [mvtBytes, satPixels] = await Promise.all([
      fetch(mvtUrl)
        .then(async (res) => (res.ok ? new Uint8Array(await res.arrayBuffer()) : null))
        .then((buf) => (buf ? maybeDecompressGzip(buf) : null))
        .catch(() => null),
      fetchSatellitePixels(tx, ty, z),
    ]);

    if (!mvtBytes || mvtBytes.length === 0) {
      return null;
    }

    const { buildings: rawBuildings, waters: rawWaters } = decodeMvtLayers(mvtBytes);

    // 1. Water polygons (simplified to <= 36 vertices)
    const waterPolysPx: Array<{
      poly: Array<[number, number]>;
      bbox: [number, number, number, number];
    }> = [];
    const waterOut: Array<Array<[number, number]>> = [];

    for (let wi = 0; wi < rawWaters.length; wi++) {
      const { ring, extent } = rawWaters[wi]!;
      const step = ring.length <= 36 ? 1 : Math.max(1, Math.floor(ring.length / 36));
      const simp: Array<readonly [number, number]> = [];
      for (let idx = 0; idx < ring.length; idx += step) {
        simp.push(ring[idx]!);
      }
      if (simp.length < 3) continue;

      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      const normPx: Array<[number, number]> = [];
      const ll: Array<[number, number]> = [];

      for (let si = 0; si < simp.length; si++) {
        const pt = simp[si]!;
        const nx = pt[0] / extent;
        const ny = pt[1] / extent;
        normPx.push([nx, ny]);
        if (nx < minX) minX = nx;
        if (ny < minY) minY = ny;
        if (nx > maxX) maxX = nx;
        if (ny > maxY) maxY = ny;

        const clampedX = Math.max(0, Math.min(extent, pt[0]));
        const clampedY = Math.max(0, Math.min(extent, pt[1]));
        const [lon, lat] = tilePxToLonLat(tx, ty, z, clampedX, clampedY, extent);
        ll.push([round5(lon), round5(lat)]);
      }

      waterPolysPx.push({ poly: normPx, bbox: [minX, minY, maxX, maxY] });
      waterOut.push(ll);
    }

    // 2. Buildings: deduplicate by 16px grid cell, infer heights, rank, keep top 360
    const candBlds: Array<{
      score: number;
      ring: ReadonlyArray<readonly [number, number]>;
      hVal: number;
      cx: number;
      cy: number;
      extent: number;
    }> = [];
    const seenCells = new Set<number>();

    for (let bi = 0; bi < rawBuildings.length; bi++) {
      const { ring, height, area, extent } = rawBuildings[bi]!;
      let sumX = 0;
      let sumY = 0;
      for (let pi = 0; pi < ring.length; pi++) {
        sumX += ring[pi]![0];
        sumY += ring[pi]![1];
      }
      const cx = sumX / ring.length;
      const cy = sumY / ring.length;
      if (cx < 0 || cx >= extent || cy < 0 || cy >= extent) {
        continue;
      }

      const cellKey = ((cx >> 4) << 16) | ((cy >> 4) & 0xffff);
      if (seenCells.has(cellKey)) {
        continue;
      }
      seenCells.add(cellKey);

      let hVal = height;
      if (hVal <= 0) {
        if (area > 2200) {
          hVal = 28.0 + (Math.trunc(cx + cy) % 24);
        } else if (area > 800) {
          hVal = 15.0 + (Math.trunc(cx * 3 + cy) % 14);
        } else {
          hVal = 8.5 + (Math.trunc(cx + cy * 2) % 8);
        }
      }
      hVal = Math.min(260.0, Math.max(5.5, hVal));

      candBlds.push({
        score: hVal * 25.0 + area,
        ring,
        hVal,
        cx,
        cy,
        extent,
      });
    }

    candBlds.sort((a, b) => b.score - a.score);
    const selectedBlds = candBlds.slice(0, MAX_BUILDINGS_PER_TILE);

    const bldPolysPx: Array<{
      poly: Array<[number, number]>;
      bbox: [number, number, number, number];
    }> = [];
    const bldsOut: HcmcTileBuildingRaw[] = [];

    for (let bi = 0; bi < selectedBlds.length; bi++) {
      const item = selectedBlds[bi]!;
      const { ring, hVal, cx, cy, extent } = item;
      const step = ring.length <= 16 ? 1 : Math.max(1, Math.floor(ring.length / 16));
      const simp: Array<readonly [number, number]> = [];
      for (let idx = 0; idx < ring.length; idx += step) {
        simp.push(ring[idx]!);
      }
      if (simp.length < 3) continue;

      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      const normPx: Array<[number, number]> = [];
      const ptsLl: Array<[number, number]> = [];

      for (let si = 0; si < simp.length; si++) {
        const pt = simp[si]!;
        const nx = pt[0] / extent;
        const ny = pt[1] / extent;
        normPx.push([nx, ny]);
        if (nx < minX) minX = nx;
        if (ny < minY) minY = ny;
        if (nx > maxX) maxX = nx;
        if (ny > maxY) maxY = ny;

        const [lon, lat] = tilePxToLonLat(tx, ty, z, pt[0], pt[1], extent);
        ptsLl.push([round5(lon), round5(lat)]);
      }

      bldPolysPx.push({ poly: normPx, bbox: [minX, minY, maxX, maxY] });

      let roofColor: readonly [number, number, number] = DEFAULT_WARM_ROOF_COLOR;
      if (satPixels) {
        const sx = Math.max(0, Math.min(satPixels.width - 1, Math.floor((cx / extent) * satPixels.width)));
        const sy = Math.max(0, Math.min(satPixels.height - 1, Math.floor((cy / extent) * satPixels.height)));
        const off = (sy * satPixels.width + sx) * 4;
        roofColor = [
          satPixels.data[off] ?? DEFAULT_WARM_ROOF_COLOR[0],
          satPixels.data[off + 1] ?? DEFAULT_WARM_ROOF_COLOR[1],
          satPixels.data[off + 2] ?? DEFAULT_WARM_ROOF_COLOR[2],
        ];
      }

      bldsOut.push({
        p: ptsLl,
        h: round1(hVal),
        c: roofColor,
        r: hVal < 16.5 ? 'g' : 'f',
      });
    }

    // 3. Dry-land satellite-verified trees (ExG greenness + water buffer + building exclusion, capped at 200)
    let treesOut: Array<readonly [number, number, number, 'p' | 'c']> = [];
    if (satPixels) {
      const { data: satData, width: satW, height: satH } = satPixels;
      const waterBuf = 0.0065;

      for (let gy = 4; gy < satH - 4; gy += 6) {
        for (let gx = 4; gx < satW - 4; gx += 6) {
          const off = (gy * satW + gx) * 4;
          const rC = satData[off]!;
          const gC = satData[off + 1]!;
          const bC = satData[off + 2]!;
          const exg = 2 * gC - rC - bC;
          if (exg < 20 || gC < 42 || bC > gC - 6) {
            continue;
          }

          const hsh = ((gx * 73856093) ^ (gy * 19349663) ^ (tx * 83492791)) & 0xffff;
          const jx = gx + ((hsh % 5) - 2);
          const jy = gy + (((hsh >> 4) % 5) - 2);
          const nx = jx / satW;
          const ny = jy / satH;

          let inWater = false;
          for (let wi = 0; wi < waterPolysPx.length; wi++) {
            const wp = waterPolysPx[wi]!;
            const [bx0, by0, bx1, by1] = wp.bbox;
            if (nx < bx0 - waterBuf || nx > bx1 + waterBuf || ny < by0 - waterBuf || ny > by1 + waterBuf) {
              continue;
            }
            if (
              pointInPoly(nx, ny, wp.poly) ||
              pointInPoly(nx + waterBuf, ny, wp.poly) ||
              pointInPoly(nx - waterBuf, ny, wp.poly) ||
              pointInPoly(nx, ny + waterBuf, wp.poly) ||
              pointInPoly(nx, ny - waterBuf, wp.poly)
            ) {
              inWater = true;
              break;
            }
          }
          if (inWater) continue;

          let inBld = false;
          for (let bi = 0; bi < bldPolysPx.length; bi++) {
            const bp = bldPolysPx[bi]!;
            const [bx0, by0, bx1, by1] = bp.bbox;
            if (nx < bx0 || nx > bx1 || ny < by0 || ny > by1) {
              continue;
            }
            if (pointInPoly(nx, ny, bp.poly)) {
              inBld = true;
              break;
            }
          }
          if (inBld) continue;

          const [lon, lat] = tilePxToLonLat(tx, ty, z, nx, ny, 1);
          const kind: 'p' | 'c' = hsh % 4 === 0 ? 'p' : 'c';
          const treeH = round1(7.5 + ((hsh >> 8) % 90) / 12.0);
          treesOut.push([round5(lon), round5(lat), treeH, kind]);
        }
      }

      if (treesOut.length > MAX_TREES_PER_TILE) {
        const step = treesOut.length / MAX_TREES_PER_TILE;
        const sampled: Array<readonly [number, number, number, 'p' | 'c']> = [];
        for (let idx = 0; idx < MAX_TREES_PER_TILE; idx++) {
          sampled.push(treesOut[Math.floor(idx * step)]!);
        }
        treesOut = sampled;
      }
    }

    if (bldsOut.length === 0 && waterOut.length === 0 && treesOut.length === 0) {
      return null;
    }

    return {
      k: `${tx}_${ty}`,
      b: bldsOut,
      w: waterOut,
      t: treesOut,
    };
  } finally {
    releaseFetchSlot();
  }
}
