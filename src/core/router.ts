import {
  CHOT_RADIUS_METERS,
  CITIES,
  SELF_SWIM_LABEL,
  SLUICE_GATES,
  TET_MUNG_1,
} from '@/data/places';
import type {
  LatLng,
  LngLatTuple,
  ManeuverIcon,
  RouteResult,
  RouteStep,
  TetRow,
} from '@/types/domain';
import { distLngLat, formatDistance, formatDuration, turnAngleAt } from '@/core/geo';
import type { EdgeSnap, RiverGraphIndex } from '@/core/graph';

interface PathSegment {
  readonly ei: number;
  readonly fromNode: number;
  readonly toNode: number;
  readonly customPts?: LngLatTuple[];
  readonly customLen?: number;
}

interface RawPath {
  readonly distanceMeters: number;
  readonly cost?: number;
  readonly segments: PathSegment[];
}

export function runDijkstra(
  graph: RiverGraphIndex,
  seeds: ReadonlyArray<readonly [cost: number, node: number]>,
  targetNode: number,
  penalizedEdges: ReadonlySet<number> | null,
  blockedEdges: ReadonlySet<number> | null,
): { dist: Float64Array; prev: Int32Array } {
  const { raw, adj } = graph;
  const n = raw.n.length;
  const dist = new Float64Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const heap: Array<[number, number]> = [];

  const push = (item: [number, number]) => {
    heap.push(item);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p]![0] <= heap[i]![0]) break;
      const tmp = heap[p]!;
      heap[p] = heap[i]!;
      heap[i] = tmp;
      i = p;
    }
  };

  const pop = (): [number, number] => {
    const top = heap[0]!;
    const last = heap.pop()!;
    if (heap.length > 0) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < heap.length && heap[l]![0] < heap[m]![0]) m = l;
        if (r < heap.length && heap[r]![0] < heap[m]![0]) m = r;
        if (m === i) break;
        const tmp = heap[m]!;
        heap[m] = heap[i]!;
        heap[i] = tmp;
        i = m;
      }
    }
    return top;
  };

  for (const [d0, u0] of seeds) {
    if (d0 < dist[u0]!) {
      dist[u0] = d0;
      push([d0, u0]);
    }
  }

  while (heap.length > 0) {
    const [d, u] = pop();
    if (d > dist[u]!) continue;
    if (u === targetNode) break;
    const neighbors = adj[u];
    if (!neighbors) continue;
    for (const ei of neighbors) {
      if (blockedEdges && blockedEdges.has(ei)) continue;
      const e = raw.e[ei]!;
      const v = e[0] === u ? e[1] : e[0];
      let w = e[2];
      if (penalizedEdges && penalizedEdges.has(ei)) w = w * 30 + 20_000;
      else if (raw.t[e[3]] === SELF_SWIM_LABEL) w = w * 4 + 1200;
      const nd = d + w;
      if (nd < dist[v]!) {
        dist[v] = nd;
        prev[v] = ei;
        push([nd, v]);
      }
    }
  }

  return { dist, prev };
}

function findSnappedPath(
  graph: RiverGraphIndex,
  sA: EdgeSnap,
  sB: EdgeSnap,
  penalizedEdges: ReadonlySet<number> | null,
  blockedEdges: ReadonlySet<number> | null,
): RawPath | null {
  let bestDirect: RawPath | null = null;
  if (sA.ei === sB.ei && !(blockedEdges && blockedEdges.has(sA.ei))) {
    const len = Math.max(1, Math.round(Math.abs(sB.distFrom0 - sA.distFrom0)));
    const cost = penalizedEdges && penalizedEdges.has(sA.ei) ? len * 30 + 20_000 : len;
    const pts = graph.sliceEdge(sA.ei, sA, sB);
    bestDirect = {
      distanceMeters: len,
      cost,
      segments: [{ ei: sA.ei, fromNode: sA.n0, toNode: sA.n1, customPts: pts, customLen: len }],
    };
    if (!(penalizedEdges && penalizedEdges.has(sA.ei))) return bestDirect;
  }

  const startBlocked = Boolean(blockedEdges && blockedEdges.has(sA.ei));
  const startPen = Boolean(penalizedEdges && penalizedEdges.has(sA.ei));
  const costA0 = startPen ? sA.distFrom0 * 30 + 20_000 : sA.distFrom0;
  const costA1 = startPen ? sA.distFrom1 * 30 + 20_000 : sA.distFrom1;

  const seeds: Array<[number, number]> = startBlocked
    ? [[sA.distFrom0 <= sA.distFrom1 ? sA.distFrom0 : sA.distFrom1, sA.distFrom0 <= sA.distFrom1 ? sA.n0 : sA.n1]]
    : [
        [costA0, sA.n0],
        [costA1, sA.n1],
      ];

  const { dist, prev } = runDijkstra(graph, seeds, -1, penalizedEdges, blockedEdges);

  const endBlocked = Boolean(blockedEdges && blockedEdges.has(sB.ei));
  const endPen = Boolean(penalizedEdges && penalizedEdges.has(sB.ei));
  const costB0 = endPen ? sB.distFrom0 * 30 + 20_000 : sB.distFrom0;
  const costB1 = endPen ? sB.distFrom1 * 30 + 20_000 : sB.distFrom1;

  const c0 = !endBlocked || sB.distFrom0 <= sB.distFrom1 ? dist[sB.n0]! + costB0 : Infinity;
  const c1 = !endBlocked || sB.distFrom1 < sB.distFrom0 ? dist[sB.n1]! + costB1 : Infinity;
  const bestCost = Math.min(c0, c1);
  if (!Number.isFinite(bestCost)) return bestDirect;
  if (bestDirect && (bestDirect.cost ?? Infinity) <= bestCost) return bestDirect;

  const exitIdx: 0 | 1 = c0 <= c1 ? 0 : 1;
  const exitNode = exitIdx === 0 ? sB.n0 : sB.n1;
  const exitLen = Math.round(exitIdx === 0 ? sB.distFrom0 : sB.distFrom1);

  const mid: PathSegment[] = [];
  let u = exitNode;
  let totalLen = 0;
  while (prev[u] !== -1) {
    const ei = prev[u]!;
    const e = graph.raw.e[ei]!;
    const from = e[0] === u ? e[1] : e[0];
    mid.push({ ei, fromNode: from, toNode: u });
    totalLen += e[2];
    u = from;
  }
  mid.reverse();

  const segments: PathSegment[] = [];
  const entryIdx: 0 | 1 = u === sA.n0 ? 0 : 1;
  const entryLen = Math.round(entryIdx === 0 ? sA.distFrom0 : sA.distFrom1);
  if (entryLen > 2) {
    segments.push({
      ei: sA.ei,
      fromNode: sA.n0,
      toNode: u,
      customPts: graph.sliceEdge(sA.ei, sA, graph.edgeEndSnap(sA.ei, entryIdx)),
      customLen: entryLen,
    });
    totalLen += entryLen;
  }
  segments.push(...mid);
  if (exitLen > 2) {
    segments.push({
      ei: sB.ei,
      fromNode: exitNode,
      toNode: sB.n1,
      customPts: graph.sliceEdge(sB.ei, graph.edgeEndSnap(sB.ei, exitIdx), sB),
      customLen: exitLen,
    });
    totalLen += exitLen;
  }

  return { distanceMeters: totalLen, segments };
}

export type RouteComputeOutcome =
  | { readonly ok: true; readonly route: RouteResult; readonly message: string }
  | {
      readonly ok: false;
      readonly reason: 'too_far' | 'disconnected' | 'sluice_blocked';
      readonly message: string;
      readonly blockedSluices?: number[];
    };

export function sluiceNames(indices: readonly number[]): string {
  return indices.map((j) => SLUICE_GATES[j]?.name ?? '').filter(Boolean).join(', ');
}

export function computeRiverRoute(
  graph: RiverGraphIndex,
  from: LatLng,
  to: LatLng,
  options: {
    readonly floodSeason: boolean;
    readonly highTide: boolean;
    readonly chots: readonly LatLng[];
  },
): RouteComputeOutcome {
  const maxRadius = options.floodSeason ? 10_000 : 3000;
  const snapA = graph.snapToEdge(from.lat, from.lng, maxRadius);
  const snapB = graph.snapToEdge(to.lat, to.lng, maxRadius);

  if (!snapA || !snapB || snapA.d > maxRadius || snapB.d > maxRadius) {
    const furthest = Math.max(snapA ? snapA.d : Infinity, snapB ? snapB.d : Infinity);
    return {
      ok: false,
      reason: 'too_far',
      message: Number.isFinite(furthest)
        ? `Điểm này cách sông ${formatDistance(furthest)}. Đoạn đó caMap không phục vụ. Bạn tự lội.`
        : 'Chỗ này không có sông. Ta không tới được, ta là vua dưới nước.',
    };
  }

  const openPath = findSnappedPath(graph, snapA, snapB, null, null);
  if (!openPath) {
    return {
      ok: false,
      reason: 'disconnected',
      message: 'Không có đường sông nào nối hai điểm này. Ta đề nghị chờ mùa nước nổi.',
    };
  }

  const sluicesOnPath = (path: RawPath) =>
    SLUICE_GATES.map((_, j) => j).filter((j) =>
      path.segments.some((seg) => graph.sluiceEdgeSets[j]?.has(seg.ei)),
    );

  const openSluices = sluicesOnPath(openPath);
  const blockedEdges = options.highTide ? graph.allSluiceEdges : null;
  const tidePath =
    options.highTide && openSluices.length > 0
      ? findSnappedPath(graph, snapA, snapB, null, blockedEdges)
      : openPath;

  if (!tidePath) {
    return {
      ok: false,
      reason: 'sluice_blocked',
      blockedSluices: openSluices,
      message: `Triều cường, cống ${sluiceNames(openSluices)} đang đóng. Không có đường vòng. Chờ triều xuống rồi đi, cá cũng phải chờ.`,
    };
  }

  const chotEdgeSets = options.chots.map((c) => graph.edgesNearPoint(c, CHOT_RADIUS_METERS));
  const allChotEdges = new Set<number>();
  for (const s of chotEdgeSets) {
    for (const ei of s) allChotEdges.add(ei);
  }

  const finalPath =
    options.chots.length > 0
      ? findSnappedPath(graph, snapA, snapB, allChotEdges, blockedEdges) ?? tidePath
      : tidePath;

  const countChotsOn = (path: RawPath) =>
    chotEdgeSets.filter((set) => path.segments.some((seg) => set.has(seg.ei))).length;

  const chotStraightCount = options.chots.length > 0 ? countChotsOn(tidePath) : 0;
  const chotRemainingCount = options.chots.length > 0 ? countChotsOn(finalPath) : 0;

  const points: LngLatTuple[] = [];
  const rawSteps: Array<{ name: string; meters: number; pointIndex: number }> = [];

  for (const seg of finalPath.segments) {
    const e = graph.raw.e[seg.ei]!;
    let geom = seg.customPts ? seg.customPts.slice() : graph.getEdgeGeometry(seg.ei).pts.slice();
    if (!seg.customPts && e[0] !== seg.fromNode) geom.reverse();
    const lenM = seg.customLen ?? e[2];
    const startIdx = points.length > 0 ? points.length - 1 : 0;
    if (points.length > 0) geom = geom.slice(1);
    points.push(...geom);

    const name = graph.raw.t[e[3]] ?? 'Kênh không tên';
    const lastStep = rawSteps[rawSteps.length - 1];
    if (lastStep && lastStep.name === name) {
      lastStep.meters += lenM;
    } else {
      rawSteps.push({ name, meters: lenM, pointIndex: startIdx });
    }
  }

  const mergedSteps: Array<{ name: string; meters: number; pointIndex: number }> = [];
  for (const st of rawSteps) {
    const prev = mergedSteps[mergedSteps.length - 1];
    if (st.meters < 300 && prev) prev.meters += st.meters;
    else mergedSteps.push({ ...st });
  }

  const cumulativeMeters: number[] = [0];
  for (let i = 1; i < points.length; i++) {
    cumulativeMeters.push(cumulativeMeters[i - 1]! + distLngLat(points[i - 1]!, points[i]!));
  }

  const steps: RouteStep[] = mergedSteps.map((s, idx) => {
    const isSelfSwim = s.name === SELF_SWIM_LABEL;
    let icon: ManeuverIcon = 'straight';
    let instructionPrefix = 'Bơi thẳng vào';

    if (idx === 0) {
      icon = 'water';
      instructionPrefix = isSelfSwim ? 'Xuống nước, tự lội qua bờ' : 'Xuống nước, bơi theo';
    } else if (isSelfSwim) {
      icon = 'water';
      instructionPrefix = 'Tự lội qua bờ. Cá cũng vậy';
    } else {
      const angle = turnAngleAt(points, s.pointIndex);
      const unnamed = s.name.includes('không tên');
      if (Math.abs(angle) < 25) {
        icon = 'straight';
        instructionPrefix = unnamed ? 'Đi thẳng vô' : 'Bơi thẳng vào';
      } else if (Math.abs(angle) > 150) {
        icon = 'uturn';
        instructionPrefix = 'Quay đầu vào';
      } else if (angle > 0) {
        icon = 'right';
        instructionPrefix = unnamed ? 'Quẹo phải vô' : 'Rẽ phải vào';
      } else {
        icon = 'left';
        instructionPrefix = unnamed ? 'Quẹo trái vô' : 'Rẽ trái vào';
      }
    }

    return {
      name: s.name,
      meters: s.meters,
      pointIndex: s.pointIndex,
      cumulativeMeters: cumulativeMeters[s.pointIndex] ?? 0,
      icon,
      instructionPrefix,
      isSelfSwim,
      hasHyacinthWarning: s.meters > 10_000 && !isSelfSwim,
    };
  });

  const bypassedSluiceIndices = options.highTide ? openSluices : [];
  const passedSluiceIndices = sluicesOnPath(finalPath);

  const route: RouteResult = {
    distanceMeters: finalPath.distanceMeters,
    points,
    cumulativeMeters,
    steps,
    chotStraightCount,
    chotRemainingCount,
    detourMeters: Math.max(0, finalPath.distanceMeters - tidePath.distanceMeters),
    bypassedSluiceIndices,
    passedSluiceIndices,
  };

  let commentary: string;
  if (chotStraightCount > 0) {
    if (chotRemainingCount === 0) {
      commentary = `Né được ${chotStraightCount} chốt cần thủ, đi vòng thêm ${formatDistance(route.detourMeters)}. Không ai thấy cá.`;
    } else if (chotRemainingCount < chotStraightCount) {
      commentary = `Né được ${chotStraightCount - chotRemainingCount} chốt. Còn ${chotRemainingCount} chốt không có đường vòng, bơi lẹ qua.`;
    } else {
      commentary = `Đường này phải đi ngang ${chotRemainingCount} chốt, không có đường vòng. Bơi lẹ, đừng ngó mồi.`;
    }
  } else if (bypassedSluiceIndices.length > 0) {
    commentary = `Triều cường, cống ${sluiceNames(bypassedSluiceIndices)} đóng. Ta đi vòng thêm ${formatDistance(Math.max(0, tidePath.distanceMeters - openPath.distanceMeters))}. Hai bên cống nước chênh cả 2 m, cá nhảy không nổi.`;
  } else if (passedSluiceIndices.length > 0) {
    commentary = `Đường này qua cống ngăn triều ${sluiceNames(passedSluiceIndices)}. Bật Triều cường để coi đường vòng khi cống đóng.`;
  } else if (finalPath.distanceMeters > 100_000) {
    commentary = `Đường xa ${formatDistance(finalPath.distanceMeters)}. Cá bơi mất ${formatDuration(finalPath.distanceMeters / 2000)}. Ta khuyên đi ghe.`;
  } else if (finalPath.segments.length > 40) {
    commentary = 'Đường này nhiều kênh nhỏ. Hỏi thăm bà con hai bên bờ cho chắc.';
  } else {
    commentary = 'Đường 3D đây. Không kẹt xe, không đèn đỏ. Bấm Bắt đầu để dẫn đường từng khúc cua.';
  }

  const maxSnap = Math.max(snapA.d, snapB.d);
  const fullMessage =
    maxSnap > 3000
      ? `Mùa nước nổi nên ta cho bạn lội ${formatDistance(maxSnap)} ra sông. ${commentary}`
      : commentary;

  return { ok: true, route, message: fullMessage };
}

export function computeTetSchedule(
  graph: RiverGraphIndex,
  origin: { name: string; lat: number; lng: number },
  speedMph: number,
  options: {
    readonly floodSeason: boolean;
    readonly highTide: boolean;
    readonly chots: readonly LatLng[];
    readonly now?: Date;
  },
): { ok: true; rows: TetRow[]; daysUntilTet: number } | { ok: false; message: string } {
  const maxRadius = options.floodSeason ? 10_000 : 3000;
  const startNode = graph.nearestNode(origin.lat, origin.lng);
  if (!startNode || startNode.distance > maxRadius) {
    return { ok: false, message: 'Điểm đi xa sông quá. Chấm lại điểm đi gần sông giùm ta.' };
  }

  const chotEdges = new Set<number>();
  for (const c of options.chots) {
    for (const ei of graph.edgesNearPoint(c, CHOT_RADIUS_METERS)) chotEdges.add(ei);
  }
  const blockedEdges = options.highTide ? graph.allSluiceEdges : null;
  const { dist } = runDijkstra(
    graph,
    [[0, startNode.index]],
    -1,
    chotEdges.size > 0 ? chotEdges : null,
    blockedEdges,
  );

  const now = options.now ?? new Date();
  const daysUntilTet = Math.ceil((TET_MUNG_1.getTime() - now.getTime()) / 86_400_000);
  const rows: TetRow[] = [];

  for (const city of CITIES) {
    if (city.name === origin.name) continue;
    const endNode = graph.nearestNode(city.lat, city.lng);
    if (!endNode || endNode.distance > maxRadius) continue;
    const m = dist[endNode.index] ?? Infinity;
    if (!Number.isFinite(m) || m <= 2000) continue;
    const durationHours = m / speedMph;
    const departBefore = new Date(TET_MUNG_1.getTime() - durationHours * 3_600_000);
    rows.push({
      name: city.name,
      lat: city.lat,
      lng: city.lng,
      distanceMeters: m,
      durationHours,
      departBefore,
      isLate: departBefore.getTime() < now.getTime(),
    });
  }

  rows.sort((a, b) => a.distanceMeters - b.distanceMeters);
  return { ok: true, rows, daysUntilTet };
}
