import { COORD_SCALE, SELF_SWIM_LABEL, SLUICE_GATES, SLUICE_RADIUS_METERS } from '@/data/places';
import type { LatLng, LngLatTuple, RawRiverGraph } from '@/types/domain';
import { decodeDeltaGeometry, distLngLat, projectOnSegment } from '@/core/geo';

export interface EdgeGeometryCache {
  readonly pts: LngLatTuple[];
  readonly bbox: readonly [minLat: number, maxLat: number, minLng: number, maxLng: number];
}

export interface EdgeSnap {
  readonly ei: number;
  readonly d: number;
  readonly pt: LngLatTuple;
  readonly segIdx: number;
  readonly t: number;
  readonly distFrom0: number;
  readonly distFrom1: number;
  readonly total: number;
  readonly n0: number;
  readonly n1: number;
}

export interface RiverGraphIndex {
  readonly raw: RawRiverGraph;
  readonly adj: number[][];
  readonly grid: Map<string, number[]>;
  readonly sluiceEdgeSets: Set<number>[];
  readonly allSluiceEdges: Set<number>;
  readonly totalWaterwayMeters: number;
  readonly riverGeoJSON: GeoJSON.FeatureCollection<GeoJSON.LineString, { m: 0 | 1 }>;
  getEdgeGeometry(ei: number): EdgeGeometryCache;
  nearestNode(lat: number, lng: number): { index: number; distance: number } | null;
  snapToEdge(lat: number, lng: number, maxRadiusMeters: number): EdgeSnap | null;
  edgesNearPoint(point: LatLng, radiusMeters: number): Set<number>;
  sliceEdge(ei: number, fromSnap: Pick<EdgeSnap, 'pt' | 'segIdx' | 'distFrom0'>, toSnap: Pick<EdgeSnap, 'pt' | 'segIdx' | 'distFrom0'>): LngLatTuple[];
  edgeEndSnap(ei: number, endIdx: 0 | 1): { pt: LngLatTuple; segIdx: number; distFrom0: number };
}

export function isValidRawRiverGraph(data: unknown): data is RawRiverGraph {
  if (typeof data !== 'object' || data === null) return false;
  const obj = data as Record<string, unknown>;
  return Array.isArray(obj['n']) && Array.isArray(obj['e']) && Array.isArray(obj['t']) && Array.isArray(obj['g']);
}

export function buildRiverGraphIndex(raw: RawRiverGraph): RiverGraphIndex {
  const adj: number[][] = Array.from({ length: raw.n.length }, () => []);
  const features: GeoJSON.Feature<GeoJSON.LineString, { m: 0 | 1 }>[] = [];
  const edgeCache: Array<EdgeGeometryCache | undefined> = new Array(raw.e.length);
  let totalWaterwayMeters = 0;

  for (let i = 0; i < raw.e.length; i++) {
    const edge = raw.e[i]!;
    adj[edge[0]]!.push(i);
    adj[edge[1]]!.push(i);

    const name = raw.t[edge[3]] ?? '';
    if (name === SELF_SWIM_LABEL) continue;

    totalWaterwayMeters += edge[2];
    const isMajor: 0 | 1 = /^(Sông|sông)/.test(name) && !name.includes('không tên') ? 1 : 0;
    const pts = decodeDeltaGeometry(raw.g[edge[4]] ?? []);
    features.push({
      type: 'Feature',
      properties: { m: isMajor },
      geometry: {
        type: 'LineString',
        coordinates: pts.map((p) => [p[0], p[1]]),
      },
    });
  }

  const grid = new Map<string, number[]>();
  for (let i = 0; i < raw.n.length; i++) {
    const node = raw.n[i]!;
    const key = `${Math.floor(node[0] / 2000)},${Math.floor(node[1] / 2000)}`;
    const bucket = grid.get(key);
    if (bucket) bucket.push(i);
    else grid.set(key, [i]);
  }

  function getEdgeGeometry(ei: number): EdgeGeometryCache {
    const cached = edgeCache[ei];
    if (cached) return cached;
    const edge = raw.e[ei]!;
    const pts = decodeDeltaGeometry(raw.g[edge[4]] ?? []);
    let minLat = Infinity;
    let maxLat = -Infinity;
    let minLng = Infinity;
    let maxLng = -Infinity;
    for (const [lng, lat] of pts) {
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
    }
    const entry: EdgeGeometryCache = { pts, bbox: [minLat, maxLat, minLng, maxLng] };
    edgeCache[ei] = entry;
    return entry;
  }

  function nearestNode(lat: number, lng: number): { index: number; distance: number } | null {
    const cx = Math.floor((lat * COORD_SCALE) / 2000);
    const cy = Math.floor((lng * COORD_SCALE) / 2000);
    let best = -1;
    let bestDist = Infinity;
    for (let r = 0; r <= 6 && best < 0; r++) {
      for (let x = cx - r; x <= cx + r; x++) {
        for (let y = cy - r; y <= cy + r; y++) {
          const bucket = grid.get(`${x},${y}`);
          if (!bucket) continue;
          for (const idx of bucket) {
            const node = raw.n[idx]!;
            const d = distLngLat([lng, lat], [node[1] / COORD_SCALE, node[0] / COORD_SCALE]);
            if (d < bestDist) {
              bestDist = d;
              best = idx;
            }
          }
        }
      }
    }
    return best < 0 ? null : { index: best, distance: bestDist };
  }

  function snapToEdge(lat: number, lng: number, maxRadiusMeters: number): EdgeSnap | null {
    const target: LatLng = { lat, lng };
    const dLat = maxRadiusMeters / 110_540;
    const dLng = maxRadiusMeters / (111_320 * Math.cos((lat * Math.PI) / 180));
    let best: { ei: number; d: number; pt: LngLatTuple; segIdx: number; t: number; distFrom0: number } | null = null;

    for (let ei = 0; ei < raw.e.length; ei++) {
      const edge = raw.e[ei]!;
      if (raw.t[edge[3]] === SELF_SWIM_LABEL) continue;
      const { pts, bbox } = getEdgeGeometry(ei);
      if (lat < bbox[0] - dLat || lat > bbox[1] + dLat || lng < bbox[2] - dLng || lng > bbox[3] + dLng) continue;
      let acc = 0;
      for (let i = 1; i < pts.length; i++) {
        const pPrev = pts[i - 1]!;
        const pCurr = pts[i]!;
        const segLen = distLngLat(pPrev, pCurr);
        const proj = projectOnSegment(target, pPrev, pCurr);
        if (!best || proj.d < best.d) {
          best = { ei, d: proj.d, pt: proj.pt, segIdx: i - 1, t: proj.t, distFrom0: acc + segLen * proj.t };
        }
        acc += segLen;
      }
    }

    if (!best) return null;
    const edge = raw.e[best.ei]!;
    const { pts } = getEdgeGeometry(best.ei);
    let total = 0;
    for (let i = 1; i < pts.length; i++) {
      total += distLngLat(pts[i - 1]!, pts[i]!);
    }
    return {
      ...best,
      total,
      distFrom1: Math.max(0, total - best.distFrom0),
      n0: edge[0],
      n1: edge[1],
    };
  }

  function edgesNearPoint(point: LatLng, radiusMeters: number): Set<number> {
    const result = new Set<number>();
    const dLat = radiusMeters / 110_540;
    const dLng = radiusMeters / (111_320 * Math.cos((point.lat * Math.PI) / 180));
    for (let ei = 0; ei < raw.e.length; ei++) {
      const edge = raw.e[ei]!;
      if (raw.t[edge[3]] === SELF_SWIM_LABEL) continue;
      const { pts, bbox } = getEdgeGeometry(ei);
      if (
        point.lat < bbox[0] - dLat ||
        point.lat > bbox[1] + dLat ||
        point.lng < bbox[2] - dLng ||
        point.lng > bbox[3] + dLng
      ) {
        continue;
      }
      for (let i = 1; i < pts.length; i++) {
        if (projectOnSegment(point, pts[i - 1]!, pts[i]!).d < radiusMeters) {
          result.add(ei);
          break;
        }
      }
    }
    return result;
  }

  function sliceEdge(
    ei: number,
    fromSnap: Pick<EdgeSnap, 'pt' | 'segIdx' | 'distFrom0'>,
    toSnap: Pick<EdgeSnap, 'pt' | 'segIdx' | 'distFrom0'>,
  ): LngLatTuple[] {
    const { pts } = getEdgeGeometry(ei);
    const forward = fromSnap.distFrom0 <= toSnap.distFrom0;
    const a = forward ? fromSnap : toSnap;
    const b = forward ? toSnap : fromSnap;
    const out: LngLatTuple[] = [a.pt];
    for (let i = a.segIdx + 1; i <= b.segIdx; i++) {
      const pt = pts[i];
      if (pt) out.push(pt);
    }
    out.push(b.pt);
    return forward ? out : out.reverse();
  }

  function edgeEndSnap(ei: number, endIdx: 0 | 1): { pt: LngLatTuple; segIdx: number; distFrom0: number } {
    const { pts } = getEdgeGeometry(ei);
    if (endIdx === 0) return { pt: pts[0]!, segIdx: 0, distFrom0: 0 };
    let total = 0;
    for (let i = 1; i < pts.length; i++) {
      total += distLngLat(pts[i - 1]!, pts[i]!);
    }
    return { pt: pts[pts.length - 1]!, segIdx: Math.max(0, pts.length - 2), distFrom0: total };
  }

  const sluiceEdgeSets = SLUICE_GATES.map((gate) => {
    const merged = new Set<number>();
    for (const [lat, lng] of gate.pts) {
      for (const ei of edgesNearPoint({ lat, lng }, SLUICE_RADIUS_METERS)) {
        merged.add(ei);
      }
    }
    return merged;
  });

  const allSluiceEdges = new Set<number>();
  for (const s of sluiceEdgeSets) {
    for (const ei of s) allSluiceEdges.add(ei);
  }

  return {
    raw,
    adj,
    grid,
    sluiceEdgeSets,
    allSluiceEdges,
    totalWaterwayMeters,
    riverGeoJSON: { type: 'FeatureCollection', features },
    getEdgeGeometry,
    nearestNode,
    snapToEdge,
    edgesNearPoint,
    sliceEdge,
    edgeEndSnap,
  };
}
