import { ALL_PLACES, LANDMARKS_3D } from '@/data/places';
import type { SearchSuggestion } from '@/types/domain';
import { stripDiacritics } from '@/core/geo';

const OSM_TYPE_LABELS: Readonly<Record<string, string>> = {
  city: 'Thành phố',
  town: 'Thị trấn',
  village: 'Làng',
  hamlet: 'Ấp',
  suburb: 'Khu vực',
  river: 'Đường thủy',
  canal: 'Kênh',
  stream: 'Rạch',
  marketplace: 'Chợ',
};

export function searchLocalPlaces(query: string, limit = 5): SearchSuggestion[] {
  const key = stripDiacritics(query);
  if (!key) return [];

  const results: SearchSuggestion[] = [];
  const seen = new Set<string>();

  for (const lm of LANDMARKS_3D) {
    if (stripDiacritics(lm.name).includes(key)) {
      const k = stripDiacritics(lm.name);
      if (!seen.has(k)) {
        seen.add(k);
        results.push({
          id: `lm-${lm.id}`,
          name: lm.name,
          subtitle: lm.sub,
          lat: lm.lat,
          lng: lm.lng,
          kind: 'landmark',
          isOsm: false,
        });
      }
    }
  }

  for (const place of ALL_PLACES) {
    const k = stripDiacritics(place.name);
    if (k.includes(key) && !seen.has(k)) {
      seen.add(k);
      results.push({
        id: place.id,
        name: place.name,
        subtitle: place.subtitle,
        lat: place.lat,
        lng: place.lng,
        kind: place.kind,
        isOsm: false,
      });
    }
    if (results.length >= limit) break;
  }

  return results.slice(0, limit);
}

interface PhotonFeature {
  readonly geometry?: { readonly coordinates?: readonly [number, number] };
  readonly properties?: {
    readonly name?: string;
    readonly housenumber?: string;
    readonly street?: string;
    readonly osm_key?: string;
    readonly osm_value?: string;
    readonly district?: string;
    readonly city?: string;
    readonly county?: string;
    readonly state?: string;
  };
}

export async function searchPhotonPlaces(
  query: string,
  existingNames: ReadonlySet<string>,
  signal?: AbortSignal,
): Promise<SearchSuggestion[]> {
  const params = new URLSearchParams({
    q: query,
    limit: '7',
    lang: 'default',
    lat: '10.2',
    lon: '105.8',
    bbox: '104.4,8.4,107.3,11.4',
  });

  const resp = await fetch(`https://photon.komoot.io/api/?${params.toString()}`, { signal });
  if (!resp.ok) throw new Error(`Photon HTTP ${resp.status}`);
  const data = (await resp.json()) as { features?: PhotonFeature[] };

  const seen = new Set<string>(existingNames);
  const out: SearchSuggestion[] = [];

  for (let i = 0; i < (data.features?.length ?? 0); i++) {
    const f = data.features![i];
    const coords = f?.geometry?.coordinates;
    const p = f?.properties;
    if (!coords || !p || coords.length < 2) continue;

    const name = p.name || [p.housenumber, p.street].filter(Boolean).join(' ');
    if (!name) continue;
    const norm = stripDiacritics(name);
    if (seen.has(norm)) continue;
    seen.add(norm);

    const parts = [
      p.osm_value ? OSM_TYPE_LABELS[p.osm_value] : undefined,
      p.street && p.name ? p.street : undefined,
      p.district,
      p.city || p.county,
      p.state,
    ].filter((x): x is string => Boolean(x) && x !== name);

    const uniqueParts = parts.filter((x, idx) => parts.indexOf(x) === idx);
    out.push({
      id: `osm-${i}-${coords[0].toFixed(4)}-${coords[1].toFixed(4)}`,
      name,
      subtitle: uniqueParts.join(', ') || 'OpenStreetMap',
      lat: coords[1],
      lng: coords[0],
      kind: 'osm',
      isOsm: true,
    });
  }

  return out;
}
