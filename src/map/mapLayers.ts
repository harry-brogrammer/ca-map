import type maplibregl from 'maplibre-gl';
import { SLUICE_GATES, SOVEREIGNTY_LABELS, SOVEREIGNTY_MASK } from '@/data/places';
import { makeCircleRing } from '@/core/geo';
import type { LatLng, RouteResult } from '@/types/domain';
import type { CaMap3DController } from '@/map/models3d';
import {
  registerProceduralTextures,
  TEX_FOREST_DAY,
  TEX_FOREST_NIGHT,
  TEX_RICE_DAY,
  TEX_RICE_NIGHT,
  TEX_WATER_DAY,
  TEX_WATER_FLOOD,
  TEX_WATER_NIGHT,
} from '@/map/textures';

const ESRI_WORLD_IMAGERY_URL =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';

export function buildRouteGeoJSON(route: RouteResult | null): GeoJSON.FeatureCollection {
  if (!route || route.points.length === 0) {
    return { type: 'FeatureCollection', features: [] };
  }
  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'LineString',
          coordinates: route.points.map((p) => [p[0], p[1]]),
        },
      },
    ],
  };
}

export function buildChotZonesGeoJSON(chots: readonly LatLng[]): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: chots.map((c) => ({
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'Polygon',
        coordinates: [makeCircleRing(c.lng, c.lat, 250)],
      },
    })),
  };
}

export function buildSluiceBarriersGeoJSON(): GeoJSON.FeatureCollection {
  const halfMeters = 90;
  return {
    type: 'FeatureCollection',
    features: SLUICE_GATES.map((g) => {
      const lat = g.pts.reduce((s, p) => s + p[0], 0) / g.pts.length;
      const lng = g.pts.reduce((s, p) => s + p[1], 0) / g.pts.length;
      const cosLat = Math.cos((lat * Math.PI) / 180);
      const dLng = (halfMeters * Math.cos(g.rotY)) / (111320 * cosLat);
      const dLat = (halfMeters * Math.sin(g.rotY)) / 110540;
      return {
        type: 'Feature',
        properties: { id: g.id, name: g.name },
        geometry: {
          type: 'LineString',
          coordinates: [
            [lng - dLng, lat - dLat],
            [lng + dLng, lat + dLat],
          ],
        },
      };
    }),
  };
}

export function applyWaterStyle(
  map: maplibregl.Map,
  isDark: boolean,
  floodSeason: boolean,
  isSatellite = false,
): void {
  if (map.getLayer('water')) {
    try {
      map.setPaintProperty(
        'water',
        'fill-color',
        isDark
          ? floodSeason
            ? '#0369a1'
            : '#0c2d57'
          : floodSeason
            ? '#38bdf8'
            : '#4cc9f0',
      );
      map.setPaintProperty('water', 'fill-opacity', isSatellite ? 0.14 : 1);
    } catch {
      // Style may still be transitioning
    }
  }

  if (map.getLayer('camap-water-texture')) {
    try {
      const pattern = isDark ? TEX_WATER_NIGHT : floodSeason ? TEX_WATER_FLOOD : TEX_WATER_DAY;
      map.setPaintProperty('camap-water-texture', 'fill-pattern', pattern);
      map.setPaintProperty(
        'camap-water-texture',
        'fill-opacity',
        isSatellite ? (floodSeason ? 0.34 : 0.22) : 0.72,
      );
    } catch {
      // Style may still be transitioning
    }
  }
}

export function applySatelliteMode(
  map: maplibregl.Map,
  isSatellite: boolean,
  isDark: boolean,
  floodSeason: boolean,
): void {
  if (map.getLayer('camap-satellite-layer')) {
    try {
      map.setLayoutProperty('camap-satellite-layer', 'visibility', isSatellite ? 'visible' : 'none');
    } catch {
      // Ignore during style transition
    }
  }

  const surfaceLayers = ['camap-rice-paddy', 'camap-forest-texture'];
  for (const id of surfaceLayers) {
    if (map.getLayer(id)) {
      try {
        map.setLayoutProperty(id, 'visibility', isSatellite ? 'none' : 'visible');
      } catch {
        // Ignore during style transition
      }
    }
  }

  if (map.getLayer('building-3d')) {
    try {
      map.setPaintProperty('building-3d', 'fill-extrusion-opacity', isSatellite ? 0.48 : isDark ? 0.9 : 0.85);
    } catch {
      // Ignore during style transition
    }
  }

  applyWaterStyle(map, isDark, floodSeason, isSatellite);
}

export function configureMapStyleLayers(
  map: maplibregl.Map,
  camap3D: CaMap3DController,
  opts: {
    readonly isDark: boolean;
    readonly isSatellite: boolean;
    readonly floodSeason: boolean;
    readonly riverGeoJSON: GeoJSON.FeatureCollection | null;
    readonly route: RouteResult | null;
    readonly chots: readonly LatLng[];
  },
): void {
  const style = map.getStyle();
  if (!style?.layers) return;

  registerProceduralTextures(map);

  try {
    const mapWithSky = map as maplibregl.Map & { setSky?: (spec: Record<string, unknown>) => void };
    mapWithSky.setSky?.({
      'sky-color': opts.isDark ? '#0b1d3a' : '#38bdf8',
      'sky-horizon-blend': 0.48,
      'horizon-color': opts.isDark ? '#1e3a5f' : '#fef3c7',
      'horizon-fog-blend': 0.55,
      'fog-color': opts.isDark ? '#0f172a' : '#e0f2fe',
      'fog-ground-blend': 0.45,
    });
  } catch {
    // Ignore if sky not supported
  }

  const outsideMask = ['!', ['within', SOVEREIGNTY_MASK]];

  for (const layer of style.layers) {
    if (layer.type === 'symbol' && layer.layout && 'text-field' in layer.layout && !/shield|ref/.test(layer.id)) {
      try {
        map.setLayoutProperty(layer.id, 'text-field', [
          'match',
          ['get', 'name'],
          ['长沙市', '長沙市'],
          'Trường Sa (Hồ Nam)',
          ['coalesce', ['get', 'name:vi'], ['get', 'name'], ['get', 'name_en']],
        ]);
      } catch {
        // Ignore immutable style layers
      }
    }
    const sourceLayer = 'source-layer' in layer ? layer['source-layer'] : undefined;
    if (
      sourceLayer &&
      ['place', 'poi', 'aerodrome_label', 'boundary', 'mountain_peak'].includes(sourceLayer)
    ) {
      try {
        const existingFilter = 'filter' in layer ? layer.filter : undefined;
        map.setFilter(
          layer.id,
          (existingFilter ? ['all', existingFilter, outsideMask] : outsideMask) as maplibregl.FilterSpecification,
        );
      } catch {
        // Ignore incompatible filter layers
      }
    }
  }

  // Sovereignty labels (Hoàng Sa, Trường Sa)
  if (!map.getSource('quan-dao-vn')) {
    map.addSource('quan-dao-vn', {
      type: 'geojson',
      data: {
        type: 'FeatureCollection',
        features: SOVEREIGNTY_LABELS.map(([ten, lat, lng, lon]) => ({
          type: 'Feature',
          properties: { ten, lon },
          geometry: { type: 'Point', coordinates: [lng, lat] },
        })),
      },
    });
  }

  const labelColor = opts.isDark ? '#e8eaed' : '#3c4043';
  const labelHalo = opts.isDark ? 'rgba(32,33,36,0.92)' : 'rgba(255,255,255,0.92)';

  if (!map.getLayer('quan-dao-vn')) {
    map.addLayer({
      id: 'quan-dao-vn',
      type: 'symbol',
      source: 'quan-dao-vn',
      minzoom: 3,
      filter: ['==', ['get', 'lon'], 1],
      layout: {
        'text-field': ['get', 'ten'],
        'text-font': ['Noto Sans Bold'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 3, 11, 7, 15],
        'text-letter-spacing': 0.04,
        'text-allow-overlap': true,
        'text-ignore-placement': true,
      },
      paint: { 'text-color': labelColor, 'text-halo-color': labelHalo, 'text-halo-width': 1.4 },
    });
  }
  if (!map.getLayer('dao-vn')) {
    map.addLayer({
      id: 'dao-vn',
      type: 'symbol',
      source: 'quan-dao-vn',
      minzoom: 8,
      filter: ['==', ['get', 'lon'], 0],
      layout: {
        'text-field': ['get', 'ten'],
        'text-font': ['Noto Sans Italic'],
        'text-size': 12,
        'text-offset': [0, 0.9],
        'text-anchor': 'top',
        'text-allow-overlap': false,
      },
      paint: { 'text-color': labelColor, 'text-halo-color': labelHalo, 'text-halo-width': 1.4 },
    });
  }

  const firstRoadOrLabel = style.layers.find((l) => {
    const sl = 'source-layer' in l ? l['source-layer'] : '';
    return sl === 'transportation' || (l.type === 'symbol' && l.layout && 'text-field' in l.layout);
  })?.id;

  const firstLabel = style.layers.find(
    (l) => l.type === 'symbol' && l.layout && 'text-field' in l.layout,
  )?.id;

  // Real Satellite Layer: Esri World Imagery (under roads, labels, rivers, and 3D models)
  if (!map.getSource('camap-satellite-src')) {
    map.addSource('camap-satellite-src', {
      type: 'raster',
      tiles: [ESRI_WORLD_IMAGERY_URL],
      tileSize: 256,
      maxzoom: 18,
      attribution: '© Esri, Maxar, Earthstar Geographics',
    });
  }
  if (!map.getLayer('camap-satellite-layer')) {
    map.addLayer(
      {
        id: 'camap-satellite-layer',
        type: 'raster',
        source: 'camap-satellite-src',
        layout: { visibility: opts.isSatellite ? 'visible' : 'none' },
        paint: {
          'raster-opacity': 1,
          'raster-saturation': 0.28,
          'raster-contrast': 0.08,
          'raster-brightness-min': 0.05,
        },
      },
      firstRoadOrLabel ?? firstLabel,
    );
  }

  // Procedural Rice Paddy, Forest/Orchard, and River Water Textures on OpenMapTiles vector layers
  if (map.getSource('openmaptiles')) {
    if (!map.getLayer('camap-rice-paddy')) {
      map.addLayer(
        {
          id: 'camap-rice-paddy',
          type: 'fill',
          source: 'openmaptiles',
          'source-layer': 'landcover',
          minzoom: 10,
          filter: ['in', ['get', 'class'], ['literal', ['farmland', 'grass', 'crop', 'meadow', 'orchard']]],
          layout: { visibility: opts.isSatellite ? 'none' : 'visible' },
          paint: {
            'fill-pattern': opts.isDark ? TEX_RICE_NIGHT : TEX_RICE_DAY,
            'fill-opacity': ['interpolate', ['linear'], ['zoom'], 10, 0.35, 13, 0.72],
          },
        },
        firstRoadOrLabel ?? firstLabel,
      );
    }

    if (!map.getLayer('camap-forest-texture')) {
      map.addLayer(
        {
          id: 'camap-forest-texture',
          type: 'fill',
          source: 'openmaptiles',
          'source-layer': 'landcover',
          minzoom: 10,
          filter: ['in', ['get', 'class'], ['literal', ['wood', 'forest', 'wetland']]],
          layout: { visibility: opts.isSatellite ? 'none' : 'visible' },
          paint: {
            'fill-pattern': opts.isDark ? TEX_FOREST_NIGHT : TEX_FOREST_DAY,
            'fill-opacity': ['interpolate', ['linear'], ['zoom'], 10, 0.4, 13, 0.78],
          },
        },
        firstRoadOrLabel ?? firstLabel,
      );
    }

    if (!map.getLayer('camap-water-texture')) {
      map.addLayer(
        {
          id: 'camap-water-texture',
          type: 'fill',
          source: 'openmaptiles',
          'source-layer': 'water',
          minzoom: 9,
          paint: {
            'fill-pattern': opts.isDark
              ? TEX_WATER_NIGHT
              : opts.floodSeason
                ? TEX_WATER_FLOOD
                : TEX_WATER_DAY,
            'fill-opacity': opts.isSatellite ? (opts.floodSeason ? 0.34 : 0.22) : 0.72,
          },
        },
        firstRoadOrLabel ?? firstLabel,
      );
    }
  }

  applySatelliteMode(map, opts.isSatellite, opts.isDark, opts.floodSeason);

  // 3D Extruded Buildings (vibrant sunlit pastel-cartoon architectural palette)
  const bColor: maplibregl.ExpressionSpecification = opts.isDark
    ? ['interpolate', ['linear'], ['coalesce', ['get', 'render_height'], 10], 0, '#1e293b', 40, '#334155', 100, '#0284c7']
    : ['interpolate', ['linear'], ['coalesce', ['get', 'render_height'], 10], 0, '#fff7ed', 30, '#fde68a', 80, '#bae6fd'];
  const bOpacity = opts.isSatellite ? 0.48 : opts.isDark ? 0.9 : 0.85;

  const buildingFilter = ['!', ['has', 'hide_3d']] as maplibregl.FilterSpecification;

  if (map.getLayer('building-3d')) {
    map.setPaintProperty('building-3d', 'fill-extrusion-color', bColor);
    map.setPaintProperty('building-3d', 'fill-extrusion-opacity', bOpacity);
    map.setFilter('building-3d', buildingFilter);
    map.setLayerZoomRange('building-3d', 13, 24);
  } else if (map.getSource('openmaptiles')) {
    map.addLayer(
      {
        id: 'building-3d',
        type: 'fill-extrusion',
        source: 'openmaptiles',
        'source-layer': 'building',
        minzoom: 13,
        filter: buildingFilter,
        paint: {
          'fill-extrusion-color': bColor,
          'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 10],
          'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
          'fill-extrusion-opacity': bOpacity,
        },
      },
      firstLabel,
    );
  }

  // Flood overlay
  if (!map.getSource('flood-src')) {
    map.addSource('flood-src', {
      type: 'geojson',
      data: {
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'Polygon',
          coordinates: [[[103.8, 8.0], [107.8, 8.0], [107.8, 11.8], [103.8, 11.8], [103.8, 8.0]]],
        },
      },
    });
    map.addLayer(
      {
        id: 'flood-layer',
        type: 'fill',
        source: 'flood-src',
        paint: {
          'fill-color': '#1a73e8',
          'fill-opacity': opts.floodSeason ? (opts.isDark ? 0.14 : 0.12) : 0,
        },
      },
      firstLabel,
    );
  }

  // River Network GeoJSON Layers
  if (!map.getSource('rivers-src')) {
    map.addSource('rivers-src', {
      type: 'geojson',
      data: opts.riverGeoJSON ?? { type: 'FeatureCollection', features: [] },
    });
    map.addLayer(
      {
        id: 'rivers-canal',
        type: 'line',
        source: 'rivers-src',
        filter: ['==', ['get', 'm'], 0],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': opts.isDark ? '#4da3ff' : '#0ea5e9',
          'line-width': ['interpolate', ['linear'], ['zoom'], 8, 0.5, 13, 1.4, 16, 2.5],
          'line-opacity': opts.isDark ? 0.28 : 0.24,
        },
      },
      firstRoadOrLabel ?? firstLabel,
    );
    map.addLayer(
      {
        id: 'rivers-main',
        type: 'line',
        source: 'rivers-src',
        filter: ['==', ['get', 'm'], 1],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': opts.isDark ? '#66b2ff' : '#0284c7',
          'line-width': ['interpolate', ['linear'], ['zoom'], 8, 1.2, 13, 2.6, 16, 4.4],
          'line-opacity': opts.isDark ? 0.45 : 0.36,
        },
      },
      firstRoadOrLabel ?? firstLabel,
    );
  }

  // Chốt cần thủ 250m danger circles
  if (!map.getSource('chot-zones-src')) {
    map.addSource('chot-zones-src', {
      type: 'geojson',
      data: buildChotZonesGeoJSON(opts.chots),
    });
    map.addLayer(
      {
        id: 'chot-zones-fill',
        type: 'fill',
        source: 'chot-zones-src',
        paint: { 'fill-color': '#d93025', 'fill-opacity': 0.18 },
      },
      firstLabel,
    );
    map.addLayer(
      {
        id: 'chot-zones-line',
        type: 'line',
        source: 'chot-zones-src',
        paint: { 'line-color': '#d93025', 'line-width': 2, 'line-dasharray': [2, 2], 'line-opacity': 0.85 },
      },
      firstLabel,
    );
  }

  // Prominent red-and-white striped barrier lines across rivers for tidal sluice gates
  if (!map.getSource('sluice-barriers-src')) {
    map.addSource('sluice-barriers-src', {
      type: 'geojson',
      data: buildSluiceBarriersGeoJSON(),
    });
    map.addLayer(
      {
        id: 'sluice-barrier-glow',
        type: 'line',
        source: 'sluice-barriers-src',
        layout: { 'line-cap': 'round' },
        paint: {
          'line-color': '#ef4444',
          'line-width': ['interpolate', ['linear'], ['zoom'], 9, 14, 13, 20, 16, 28],
          'line-opacity': 0.34,
        },
      },
      firstLabel,
    );
    map.addLayer(
      {
        id: 'sluice-barrier-base',
        type: 'line',
        source: 'sluice-barriers-src',
        layout: { 'line-cap': 'butt' },
        paint: {
          'line-color': '#dc2626',
          'line-width': ['interpolate', ['linear'], ['zoom'], 9, 7, 13, 11, 16, 16],
          'line-opacity': 0.96,
        },
      },
      firstLabel,
    );
    map.addLayer(
      {
        id: 'sluice-barrier-stripes',
        type: 'line',
        source: 'sluice-barriers-src',
        layout: { 'line-cap': 'butt' },
        paint: {
          'line-color': '#ffffff',
          'line-width': ['interpolate', ['linear'], ['zoom'], 9, 5, 13, 8.5, 16, 12.5],
          'line-dasharray': [1.2, 1.2],
          'line-opacity': 0.96,
        },
      },
      firstLabel,
    );
  }

  // Google Maps style Route Ribbon (#185abc casing + #4285f4 core + flowing dash)
  if (!map.getSource('route-src')) {
    map.addSource('route-src', {
      type: 'geojson',
      data: buildRouteGeoJSON(opts.route),
    });
    map.addLayer(
      {
        id: 'route-casing',
        type: 'line',
        source: 'route-src',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#185abc',
          'line-width': ['interpolate', ['linear'], ['zoom'], 9, 8, 15, 13],
        },
      },
      firstLabel,
    );
    map.addLayer(
      {
        id: 'route-core',
        type: 'line',
        source: 'route-src',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#4285f4',
          'line-width': ['interpolate', ['linear'], ['zoom'], 9, 5, 15, 8.5],
        },
      },
      firstLabel,
    );
    map.addLayer(
      {
        id: 'route-flow',
        type: 'line',
        source: 'route-src',
        layout: { 'line-cap': 'butt', 'line-join': 'round' },
        paint: {
          'line-color': '#ffffff',
          'line-width': ['interpolate', ['linear'], ['zoom'], 9, 1.8, 15, 3],
          'line-opacity': 0.82,
          'line-dasharray': [0, 3, 2],
        },
      },
      firstLabel,
    );
  }

  camap3D.setTheme(opts.isDark);
  if (!map.getLayer(camap3D.waterLayer.id)) {
    map.addLayer(camap3D.waterLayer, firstRoadOrLabel ?? firstLabel);
  }
  if (!map.getLayer(camap3D.layer.id)) {
    map.addLayer(camap3D.layer, firstLabel);
  }
}
