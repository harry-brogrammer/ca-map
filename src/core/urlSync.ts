import type { LatLng } from '@/types/domain';

export interface UrlHashState {
  readonly from: LatLng | null;
  readonly to: LatLng | null;
  readonly floodSeason: boolean;
  readonly highTide: boolean;
  readonly chots: LatLng[];
  readonly openTet: boolean;
}

function formatCoord(p: LatLng): string {
  return `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`;
}

function parseCoord(raw: string | null): LatLng | null {
  if (!raw) return null;
  const parts = raw.split(',').map(Number);
  if (parts.length !== 2 || !parts.every((n) => Number.isFinite(n))) return null;
  return { lat: parts[0]!, lng: parts[1]! };
}

export function encodeUrlHash(state: {
  readonly from: LatLng | null;
  readonly to: LatLng | null;
  readonly hasRoute: boolean;
  readonly floodSeason: boolean;
  readonly highTide: boolean;
  readonly chots: readonly LatLng[];
}): string {
  const parts: string[] = [];
  if (state.from && state.to && state.hasRoute) {
    parts.push(`tu=${formatCoord(state.from)}`, `den=${formatCoord(state.to)}`);
  }
  if (state.floodSeason) parts.push('nuoc=noi');
  if (state.highTide) parts.push('trieu=cuong');
  if (state.chots.length > 0) {
    parts.push(`chot=${state.chots.map(formatCoord).join('_')}`);
  }
  return parts.length > 0 ? `#${parts.join('&')}` : '';
}

export function decodeUrlHash(hash: string): UrlHashState {
  const cleaned = hash.startsWith('#') ? hash.slice(1) : hash;
  const params = new URLSearchParams(cleaned);
  const chots: LatLng[] = [];

  for (const token of (params.get('chot') ?? '').split('_')) {
    const parsed = parseCoord(token);
    if (parsed) chots.push(parsed);
  }

  return {
    from: parseCoord(params.get('tu')),
    to: parseCoord(params.get('den')),
    floodSeason: params.get('nuoc') === 'noi',
    highTide: params.get('trieu') === 'cuong',
    chots,
    openTet: params.has('que'),
  };
}
