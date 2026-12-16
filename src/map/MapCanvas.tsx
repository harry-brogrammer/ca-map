import { useEffect, useRef } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  FLOATING_MARKETS,
  LANDMARKS_3D,
  SLUICE_GATES,
  STYLE_DAY,
  STYLE_NIGHT,
  TRAVEL_MODES,
} from '@/data/places';
import { compassHeading, distLngLat } from '@/core/geo';
import { useMapStore } from '@/store/useMapStore';
import { createCaMap3D, type CaMap3DController, type VegetationPoint } from '@/map/models3d';
import {
  applySatelliteMode,
  applyWaterStyle,
  buildChotZonesGeoJSON,
  buildRouteGeoJSON,
  configureMapStyleLayers,
} from '@/map/mapLayers';

const DASH_SEQ: ReadonlyArray<number[]> = [
  [0, 4, 3], [0.5, 4, 2.5], [1, 4, 2], [1.5, 4, 1.5], [2, 4, 1],
  [2.5, 4, 0.5], [3, 4, 0], [0, 0.5, 3, 3.5], [0, 1, 3, 3], [0, 1.5, 3, 2.5],
  [0, 2, 3, 2], [0, 2.5, 3, 1.5], [0, 3, 3, 1], [0, 3.5, 3, 0.5],
];

function isMobileViewport(): boolean {
  return window.matchMedia('(max-width: 767px)').matches;
}

function getViewportPadding(panelOpen: boolean): maplibregl.PaddingOptions {
  if (isMobileViewport()) {
    return { top: 120, bottom: 260, left: 24, right: 56 };
  }
  return { top: 76, bottom: 48, left: panelOpen ? 432 : 48, right: 72 };
}

export function MapCanvas() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const camap3DRef = useRef<CaMap3DController | null>(null);

  const graph = useMapStore((s) => s.graph);
  const isDark = useMapStore((s) => s.isDark);
  const isSatellite = useMapStore((s) => s.isSatellite);
  const floodSeason = useMapStore((s) => s.floodSeason);
  const highTide = useMapStore((s) => s.highTide);
  const showFloatingMarkets = useMapStore((s) => s.showFloatingMarkets);
  const showLandmarks = useMapStore((s) => s.showLandmarks);
  const showTrees3D = useMapStore((s) => s.showTrees3D);
  const chots = useMapStore((s) => s.chots);
  const origin = useMapStore((s) => s.origin);
  const destination = useMapStore((s) => s.destination);
  const route = useMapStore((s) => s.route);
  const travelModeId = useMapStore((s) => s.travelModeId);
  const navActive = useMapStore((s) => s.navHud.active);
  const cameraCommand = useMapStore((s) => s.cameraCommand);
  const zoom = useMapStore((s) => s.zoom);

  // Initialize MapLibre GL + Three.js custom layer once
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const map = new maplibregl.Map({
      container: el,
      style: useMapStore.getState().isDark ? STYLE_NIGHT : STYLE_DAY,
      center: [106.25, 10.22],
      zoom: 9.2,
      pitch: 50,
      bearing: -10,
      maxPitch: 82,
      antialias: true,
      attributionControl: { compact: true },
    });

    map.addControl(new maplibregl.ScaleControl({ maxWidth: 96, unit: 'metric' }), 'bottom-right');

    const camap3D = createCaMap3D(LANDMARKS_3D, SLUICE_GATES);
    mapRef.current = map;
    camap3DRef.current = camap3D;

    const onStyleLoad = () => {
      const st = useMapStore.getState();
      configureMapStyleLayers(map, camap3D, {
        isDark: st.isDark,
        isSatellite: st.isSatellite,
        floodSeason: st.floodSeason,
        riverGeoJSON: st.graph?.riverGeoJSON ?? null,
        route: st.route,
        chots: st.chots,
      });
      camap3D.setSluiceClosed(st.highTide);
      camap3D.setVehicleMode(st.travelModeId);
      camap3D.setNavActive(st.navHud.active);
      camap3D.setChots(st.chots);
      camap3D.setTreesVisible(st.showTrees3D);
      camap3D.setFloodSeason(st.floodSeason);
    };

    let lastPocHidden: boolean | null = null;
    const syncHcmc3DViewport = () => {
      const z = map.getZoom();
      const c = map.getCenter();
      const b = map.getBounds();
      camap3D.syncViewportTiles(b.getWest(), b.getSouth(), b.getEast(), b.getNorth(), z);

      // Hide MapLibre buildings whenever viewing the full-HCMC Three.js 3D tile coverage to eliminate Z-fighting
      const inCoverage = z >= 12.2 && camap3D.isInsideHcmc3D(c.lng, c.lat);
      if (inCoverage === lastPocHidden) return;
      lastPocHidden = inCoverage;
      const vis = inCoverage ? 'none' : 'visible';
      for (const layerId of ['building-3d', 'building']) {
        if (map.getLayer(layerId)) {
          try {
            map.setLayoutProperty(layerId, 'visibility', vis);
          } catch {
            // Ignore during style transition
          }
        }
      }
    };

    camap3D.initHcmc3DTiles('./tiles3d/manifest.json', () => {
      syncHcmc3DViewport();
    });

    map.on('style.load', () => {
      lastPocHidden = null;
      onStyleLoad();
      syncHcmc3DViewport();
    });
    map.on('moveend', syncHcmc3DViewport);
    map.on('zoomend', () => {
      useMapStore.getState().setZoom(map.getZoom());
      syncHcmc3DViewport();
    });
    map.on('rotate', () => useMapStore.getState().setBearing(map.getBearing()));
    map.on('click', (ev) => {
      useMapStore.getState().handleMapClick({ lat: ev.lngLat.lat, lng: ev.lngLat.lng });
    });
    map.on('dragstart', () => {
      if (useMapStore.getState().navHud.active) {
        useMapStore.getState().stopNavigation(true);
      }
    });

    return () => {
      camap3D.dispose();
      map.remove();
      mapRef.current = null;
      camap3DRef.current = null;
    };
  }, []);

  // Switch Day/Night map style
  const prevDarkRef = useRef<boolean>(isDark);
  useEffect(() => {
    if (prevDarkRef.current === isDark) return;
    prevDarkRef.current = isDark;
    const map = mapRef.current;
    if (!map) return;
    map.setStyle(isDark ? STYLE_NIGHT : STYLE_DAY);
  }, [isDark]);

  // Push river GeoJSON when graph loads
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !graph) return;
    const src = map.getSource('rivers-src') as maplibregl.GeoJSONSource | undefined;
    if (src) src.setData(graph.riverGeoJSON);
  }, [graph]);

  // Sync satellite & flood season visuals
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    applySatelliteMode(map, isSatellite, isDark, floodSeason);
    applyWaterStyle(map, isDark, floodSeason, isSatellite);
    camap3DRef.current?.setFloodSeason(floodSeason);
    if (map.getLayer('flood-layer')) {
      try {
        map.setPaintProperty('flood-layer', 'fill-opacity', floodSeason ? (isDark ? 0.14 : 0.12) : 0);
      } catch {
        // Ignore during style transition
      }
    }
  }, [floodSeason, isDark, isSatellite]);

  // Sync 3D riverbank palms & tropical trees inside current viewport
  useEffect(() => {
    const map = mapRef.current;
    const camap3D = camap3DRef.current;
    if (!map || !camap3D) return;
    camap3D.setTreesVisible(showTrees3D);
    if (!showTrees3D || !graph) return;

    const refreshVegetation = () => {
      if (map.getZoom() < 12.8) return;
      const bounds = map.getBounds();
      const west = bounds.getWest();
      const east = bounds.getEast();
      const south = bounds.getSouth();
      const north = bounds.getNorth();

      // Query active water & building layers so generic riverbank trees never spawn in rivers or on roofs
      const blockLayers = ['water', 'camap-water-texture', 'building', 'building-3d'].filter((id) =>
        Boolean(map.getLayer(id)),
      );

      const pts: VegetationPoint[] = [];
      const features = graph.riverGeoJSON.features;

      for (let fi = 0; fi < features.length && pts.length < 900; fi++) {
        const feat = features[fi]!;
        if (feat.geometry.type !== 'LineString') continue;
        const coords = feat.geometry.coordinates;
        if (coords.length < 2) continue;

        const isMain = (feat.properties as { m?: number } | null)?.m === 1;
        const step = isMain ? 1 : 2;
        for (let ci = 0; ci < coords.length - 1 && pts.length < 900; ci += step) {
          const c1 = coords[ci]!;
          const c2 = coords[ci + 1]!;
          const lng = (c1[0]! + c2[0]!) * 0.5;
          const lat = (c1[1]! + c2[1]!) * 0.5;
          if (lng < west || lng > east || lat < south || lat > north) continue;

          // Skip full HCMC 3D tiled region (handled by 21,500+ satellite-verified dry-land trees)
          if (camap3D.isInsideHcmc3D(lng, lat)) continue;

          const dx = c2[0]! - c1[0]!;
          const dy = c2[1]! - c1[1]!;
          const len = Math.hypot(dx, dy);
          if (len < 1e-6) continue;

          const nx = -dy / len;
          const ny = dx / len;
          const hash = Math.abs(Math.sin(lng * 12713.7 + lat * 31171.3) * 43758.5453);
          const frac = hash - Math.floor(hash);
          const baseOffsets = isMain ? [0.0011, 0.0018, 0.0026] : [0.00028, 0.00055];

          for (const side of [-1, 1] as const) {
            if (pts.length >= 900) break;
            let placedLng = 0;
            let placedLat = 0;
            let foundDry = false;

            for (const off of baseOffsets) {
              const candLng = lng + nx * (off + frac * 0.00018) * side;
              const candLat = lat + ny * (off + frac * 0.00018) * side;
              if (camap3D.isInsideHcmc3D(candLng, candLat)) {
                continue;
              }
              if (blockLayers.length > 0) {
                const px = map.project([candLng, candLat]);
                const hits = map.queryRenderedFeatures(px, { layers: blockLayers });
                if (hits.length > 0) continue;
              }
              placedLng = candLng;
              placedLat = candLat;
              foundDry = true;
              break;
            }

            if (!foundDry) continue;
            const isPalm = (fi + ci + (side > 0 ? 1 : 0)) % 3 !== 0;
            pts.push({
              lng: placedLng,
              lat: placedLat,
              height: isPalm ? 9 + frac * 6 : 7.5 + frac * 5.5,
              kind: isPalm ? 'palm' : 'canopy',
              rotY: frac * Math.PI * 2,
            });
          }
        }
      }

      camap3D.setVegetation(pts);
    };

    refreshVegetation();
    map.on('moveend', refreshVegetation);
    map.on('zoomend', refreshVegetation);
    return () => {
      map.off('moveend', refreshVegetation);
      map.off('zoomend', refreshVegetation);
    };
  }, [showTrees3D, graph]);

  // Sync sluice 3D gates
  useEffect(() => {
    camap3DRef.current?.setSluiceClosed(highTide);
  }, [highTide]);

  // Sync active vehicle model (fish vs boat) and navigation-mode scale boost
  useEffect(() => {
    camap3DRef.current?.setVehicleMode(travelModeId);
  }, [travelModeId]);

  useEffect(() => {
    camap3DRef.current?.setNavActive(navActive);
  }, [navActive]);

  // Sync chot danger zones + 3D floats
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const src = map.getSource('chot-zones-src') as maplibregl.GeoJSONSource | undefined;
    if (src) src.setData(buildChotZonesGeoJSON(chots));
    camap3DRef.current?.setChots(chots);
  }, [chots]);

  // Sync route GeoJSON + flowing dash animation
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const src = map.getSource('route-src') as maplibregl.GeoJSONSource | undefined;
    if (src) src.setData(buildRouteGeoJSON(route));

    if (!route) {
      camap3DRef.current?.hideShark();
      return;
    }

    let rafId = 0;
    let lastIdx = -1;
    const tickDash = (ts: number) => {
      if (map.getLayer('route-flow')) {
        const idx = Math.floor((ts / 65) % DASH_SEQ.length);
        if (idx !== lastIdx) {
          lastIdx = idx;
          try {
            map.setPaintProperty('route-flow', 'line-dasharray', DASH_SEQ[idx]);
          } catch {
            // Ignore during style transition
          }
        }
      }
      rafId = requestAnimationFrame(tickDash);
    };
    rafId = requestAnimationFrame(tickDash);

    return () => cancelAnimationFrame(rafId);
  }, [route]);

  // 3D Shark swimming animation & live Google Maps navigation camera follow
  useEffect(() => {
    const map = mapRef.current;
    const camap3D = camap3DRef.current;
    if (!map || !camap3D || !route || route.points.length < 2) {
      camap3D?.hideShark();
      return;
    }

    const pts = route.points;
    const dd = route.cumulativeMeters;
    const total = dd[dd.length - 1] ?? 0;
    if (total <= 0) return;

    const navZoom = 17.6;
    const navPitch = 74;
    const getNavPadding = (): maplibregl.PaddingOptions => ({
      top: Math.round(window.innerHeight * 0.44),
      bottom: 0,
      left: 0,
      right: 0,
    });

    if (navActive) {
      const initBearing = compassHeading(pts[0]!, pts[Math.min(pts.length - 1, 3)]!);
      map.jumpTo({
        center: [pts[0]![0], pts[0]![1]],
        zoom: navZoom,
        pitch: navPitch,
        bearing: initBearing,
        padding: getNavPadding(),
      });
    }

    const loopDuration = navActive ? 95_000 : Math.min(16_000, Math.max(5000, total / 18));
    let t0 = 0;
    let smoothBearing = compassHeading(pts[0]!, pts[Math.min(pts.length - 1, 3)]!);
    let lastHudUpdate = 0;
    let rafId = 0;

    const frame = (t: number) => {
      if (!t0) t0 = t;
      const s = (((t - t0) % loopDuration) / loopDuration) * total;
      let i = 1;
      while (i < dd.length - 1 && dd[i]! < s) i++;
      const f = (s - dd[i - 1]!) / Math.max(1e-3, dd[i]! - dd[i - 1]!);
      const p1 = pts[i - 1]!;
      const p2 = pts[i]!;
      const lng = p1[0] + (p2[0] - p1[0]) * f;
      const lat = p1[1] + (p2[1] - p1[1]) * f;

      const loc1 = camap3D.lngLatToLocal(p1[0], p1[1], 0);
      const loc2 = camap3D.lngLatToLocal(p2[0], p2[1], 0);
      const dx = loc2.x - loc1.x;
      const dz = loc2.z - loc1.z;
      const theta = Math.atan2(dx, dz);
      camap3D.setShark(lng, lat, theta);

      if (navActive) {
        // Look ahead ~45m along the route for smooth Google Maps chase-cam heading
        const lookAheadDist = Math.min(total, s + 45);
        let laIdx = i;
        while (laIdx < dd.length - 1 && dd[laIdx]! < lookAheadDist) laIdx++;
        const laPt = pts[laIdx]!;
        const targetBearing = compassHeading([lng, lat], laPt);
        const diff = ((targetBearing - smoothBearing + 540) % 360) - 180;
        smoothBearing += diff * 0.08;
        map.jumpTo({
          center: [lng, lat],
          zoom: navZoom,
          bearing: smoothBearing,
          pitch: navPitch,
          padding: getNavPadding(),
        });

        if (t - lastHudUpdate > 180) {
          lastHudUpdate = t;
          const st = useMapStore.getState();
          const speedMph = TRAVEL_MODES.find((m) => m.id === st.travelModeId)?.speedMph || 2000;
          const remTotal = Math.max(0, total - s);
          const nextStep = route.steps.find((step) => step.cumulativeMeters > s + 20) ?? null;

          let nearHazard: { kind: 'chot' | 'sluice'; distanceMeters: number } | null = null;
          let minHd = 800;
          for (const c of st.chots) {
            const d = distLngLat([lng, lat], [c.lng, c.lat]);
            if (d < minHd) {
              minHd = d;
              nearHazard = { kind: 'chot', distanceMeters: d };
            }
          }
          for (const g of SLUICE_GATES) {
            const p0 = g.pts[0]!;
            const d = distLngLat([lng, lat], [p0[1], p0[0]]);
            if (d < minHd) {
              minHd = d;
              nearHazard = { kind: 'sluice', distanceMeters: d };
            }
          }

          st.updateNavHud({
            nextIcon: nextStep ? nextStep.icon : 'arrive',
            nextDistanceMeters: nextStep ? Math.max(10, nextStep.cumulativeMeters - s) : remTotal,
            nextStreet: nextStep ? nextStep.name : st.destination?.name || 'Điểm đến',
            remainingMeters: remTotal,
            remainingHours: remTotal / speedMph,
            speedKmh: Math.round(speedMph / 1000),
            hazard: nearHazard,
          });
        }
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [route, navActive]);

  // Execute imperative camera commands
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !cameraCommand) return;
    const panelOpen = useMapStore.getState().panelMode.kind !== 'collapsed';

    switch (cameraCommand.type) {
      case 'flyTo':
        map.flyTo({
          center: [cameraCommand.lng, cameraCommand.lat],
          zoom: cameraCommand.zoom ?? map.getZoom(),
          pitch: cameraCommand.pitch ?? map.getPitch(),
          bearing: cameraCommand.bearing ?? map.getBearing(),
          duration: cameraCommand.duration ?? 1100,
        });
        break;
      case 'fitBounds':
        map.fitBounds(cameraCommand.bounds, {
          padding: getViewportPadding(panelOpen),
          maxZoom: cameraCommand.maxZoom ?? 15,
          pitch: cameraCommand.pitch ?? map.getPitch(),
          duration: cameraCommand.duration ?? 900,
        });
        break;
      case 'zoomIn':
        map.zoomIn({ duration: 250 });
        break;
      case 'zoomOut':
        map.zoomOut({ duration: 250 });
        break;
      case 'resetNorth':
        map.easeTo({ bearing: 0, pitch: useMapStore.getState().is3D ? 50 : 0, duration: 450 });
        break;
      case 'setPitch':
        map.easeTo({
          pitch: cameraCommand.is3D ? 55 : 0,
          bearing: cameraCommand.is3D ? map.getBearing() : 0,
          duration: 550,
        });
        break;
    }
  }, [cameraCommand]);

  // HTML Markers: Origin & Destination Pins
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const markers: maplibregl.Marker[] = [];

    if (origin) {
      const el = document.createElement('div');
      el.className = 'gm-pin-origin';
      markers.push(new maplibregl.Marker({ element: el }).setLngLat([origin.lng, origin.lat]).addTo(map));
    }
    if (destination) {
      const el = document.createElement('div');
      el.className = 'gm-pin-dest';
      el.innerHTML =
        '<svg width="30" height="40" viewBox="0 0 28 38" aria-hidden="true"><path d="M14 37s12-12.6 12-22A12 12 0 0 0 2 15c0 9.4 12 22 12 22z" fill="#ea4335" stroke="#b31412" stroke-width="1.2"/><circle cx="14" cy="15" r="4.8" fill="#ffffff"/></svg>';
      markers.push(
        new maplibregl.Marker({ element: el, anchor: 'bottom' })
          .setLngLat([destination.lng, destination.lat])
          .addTo(map),
      );
    }

    return () => markers.forEach((m) => m.remove());
  }, [origin, destination]);

  // HTML Markers: Chốt cần thủ
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const markers = chots.map((c, idx) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'gm-marker-chot';
      el.title = 'Chốt cần thủ · Bấm để gỡ';
      el.textContent = '🎣';
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        useMapStore.getState().removeChot(idx);
      });
      return new maplibregl.Marker({ element: el }).setLngLat([c.lng, c.lat]).addTo(map);
    });
    return () => markers.forEach((m) => m.remove());
  }, [chots]);

  // HTML Markers: Sluice Gates (always prominent with bold red-white stripe styling)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const markers = SLUICE_GATES.map((g) => {
      const lat = g.pts.reduce((s, p) => s + p[0], 0) / g.pts.length;
      const lng = g.pts.reduce((s, p) => s + p[1], 0) / g.pts.length;
      const el = document.createElement('button');
      el.type = 'button';
      el.className = `gm-marker-pill is-sluice ${highTide ? 'is-closed' : 'is-open'}`;
      el.textContent = `🚧 Cống ${g.name}${highTide ? ' · ĐÓNG' : ''}`;
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        const st = useMapStore.getState();
        st.setMessage(
          highTide
            ? `Cống ngăn triều ${g.name}: cửa thép sọc đỏ trắng 3D đang đóng sập. Hai bên cống nước chênh cả 2 m, cá nhảy không nổi.`
            : `Cống ngăn triều ${g.name}: đang mở. Bật Triều cường để hạ cửa cống 3D và coi đường vòng.`,
        );
        st.issueCamera({ type: 'flyTo', lng, lat, zoom: 15.2, pitch: 64, duration: 1100 });
      });
      return new maplibregl.Marker({ element: el, offset: [0, -28] }).setLngLat([lng, lat]).addTo(map);
    });
    return () => markers.forEach((m) => m.remove());
  }, [highTide, zoom]);

  // HTML Markers: Floating Markets
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !showFloatingMarkets) return;

    const markers = FLOATING_MARKETS.map((fm) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'gm-marker-pill is-market';
      el.textContent = `🛶 ${fm.name.replace('Chợ nổi ', '')}`;
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        useMapStore.getState().selectPlace({
          name: fm.name,
          subtitle: fm.subtitle,
          lat: fm.lat,
          lng: fm.lng,
          kind: 'floating_market',
        });
      });
      return new maplibregl.Marker({ element: el }).setLngLat([fm.lng, fm.lat]).addTo(map);
    });
    return () => markers.forEach((m) => m.remove());
  }, [showFloatingMarkets]);

  // HTML Markers: 3D Landmarks
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !showLandmarks) return;

    const markers = LANDMARKS_3D.map((lm) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'gm-marker-pill is-landmark';
      el.textContent = `🏛️ ${lm.name}`;
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        useMapStore.getState().flyToLandmark(lm);
      });
      return new maplibregl.Marker({ element: el, offset: [0, -20] }).setLngLat([lm.lng, lm.lat]).addTo(map);
    });
    return () => markers.forEach((m) => m.remove());
  }, [showLandmarks]);

  return <div ref={containerRef} id="camap-canvas" className="fixed inset-0 h-full w-full" />;
}
