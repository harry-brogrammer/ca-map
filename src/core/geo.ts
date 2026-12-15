import { ALL_PLACES, COORD_SCALE } from '@/data/places';
import type { LatLng, LngLatTuple } from '@/types/domain';

export function stripDiacritics(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function formatDistance(meters: number): string {
  if (meters >= 1000) {
    return (
      (meters / 1000).toLocaleString('vi-VN', {
        maximumFractionDigits: meters < 10_000 ? 1 : 0,
      }) + ' km'
    );
  }
  return `${Math.round(meters)} m`;
}

export function formatDuration(hours: number): string {
  if (hours < 1) {
    return `${Math.max(1, Math.round(hours * 60))} phút`;
  }
  if (hours < 48) {
    const wholeHours = Math.floor(hours);
    const mins = Math.round((hours - wholeHours) * 60);
    return mins > 0 ? `${wholeHours} giờ ${mins} phút` : `${wholeHours} giờ`;
  }
  return `${Math.round(hours / 24)} ngày`;
}

export function distLngLat(a: LngLatTuple, b: LngLatTuple): number {
  const lat1 = (a[1] * Math.PI) / 180;
  const lat2 = (b[1] * Math.PI) / 180;
  const x = (((b[0] - a[0]) * Math.PI) / 180) * Math.cos((lat1 + lat2) * 0.5);
  const y = lat2 - lat1;
  return 6_371_000 * Math.hypot(x, y);
}

/** Compass heading in degrees clockwise from North */
export function compassHeading(from: LngLatTuple, to: LngLatTuple): number {
  const k = Math.cos((from[1] * Math.PI) / 180);
  return (Math.atan2((to[0] - from[0]) * k, to[1] - from[1]) * 180) / Math.PI;
}

export function turnAngleAt(pts: readonly LngLatTuple[], index: number): number {
  if (index <= 0 || index >= pts.length - 1) return 0;
  const before = pts[Math.max(0, index - 4)];
  const current = pts[index];
  const after = pts[Math.min(pts.length - 1, index + 4)];
  if (!before || !current || !after) return 0;
  const delta = compassHeading(current, after) - compassHeading(before, current);
  return ((delta + 540) % 360) - 180;
}

export function decodeDeltaGeometry(flat: readonly number[]): LngLatTuple[] {
  const pts: LngLatTuple[] = [];
  let latInt = 0;
  let lngInt = 0;
  for (let i = 0; i < flat.length; i += 2) {
    latInt += flat[i] ?? 0;
    lngInt += flat[i + 1] ?? 0;
    pts.push([lngInt / COORD_SCALE, latInt / COORD_SCALE]);
  }
  return pts;
}

export function makeCircleRing(lng: number, lat: number, radiusMeters: number, steps = 28): [number, number][] {
  const coords: [number, number][] = [];
  const dLat = radiusMeters / 110_540;
  const dLng = radiusMeters / (111_320 * Math.cos((lat * Math.PI) / 180));
  for (let i = 0; i <= steps; i++) {
    const angle = (i / steps) * Math.PI * 2;
    coords.push([lng + Math.cos(angle) * dLng, lat + Math.sin(angle) * dLat]);
  }
  return coords;
}

export function nearestPlaceLabel(point: LatLng): string {
  let bestName: string | null = null;
  let bestDist = Infinity;
  for (const place of ALL_PLACES) {
    const d = distLngLat([point.lng, point.lat], [place.lng, place.lat]);
    if (d < bestDist) {
      bestDist = d;
      bestName = place.name;
    }
  }
  if (!bestName) return 'Điểm đã chấm';
  if (bestDist < 1500) return bestName;
  if (bestDist < 15_000) return `Gần ${bestName.replace('Chợ nổi', 'chợ nổi')}`;
  return 'Điểm đã chấm';
}

export function projectOnSegment(
  c: LatLng,
  p: LngLatTuple,
  q: LngLatTuple,
): { d: number; t: number; pt: LngLatTuple } {
  const kx = 111_320 * Math.cos((c.lat * Math.PI) / 180);
  const ky = 110_540;
  const ax = (p[0] - c.lng) * kx;
  const ay = (p[1] - c.lat) * ky;
  const bx = (q[0] - c.lng) * kx;
  const by = (q[1] - c.lat) * ky;
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  const t = lenSq > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lenSq)) : 0;
  return {
    d: Math.hypot(ax + t * dx, ay + t * dy),
    t,
    pt: [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t],
  };
}
