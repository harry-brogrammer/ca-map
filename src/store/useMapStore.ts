import { create } from 'zustand';
import {
  CHOT_RADIUS_METERS,
  CITIES,
  DEFAULT_GREETING,
  LANDMARKS_3D,
  SLUICE_GATES,
  TRAVEL_MODES,
} from '@/data/places';
import type { RiverGraphIndex } from '@/core/graph';
import { computeRiverRoute, computeTetSchedule, sluiceNames } from '@/core/router';
import { formatDuration, nearestPlaceLabel } from '@/core/geo';
import { decodeUrlHash, encodeUrlHash } from '@/core/urlSync';
import type {
  Landmark3D,
  LatLng,
  MapCameraCommand,
  NavHudState,
  PanelMode,
  RoutePoint,
  RouteResult,
  SelectedPlace,
  SheetDetent,
  TetRow,
  TravelModeId,
} from '@/types/domain';

type VersionedCommand = MapCameraCommand & { readonly id: number };

let nextCmdId = 1;

const INITIAL_NAV_HUD: NavHudState = {
  active: false,
  nextIcon: 'straight',
  nextDistanceMeters: 0,
  nextStreet: '',
  remainingMeters: 0,
  remainingHours: 0,
  speedKmh: 2,
  hazard: null,
};

export interface MapStoreState {
  graph: RiverGraphIndex | null;
  loading: boolean;
  graphError: string | null;

  panelMode: PanelMode;
  sheetDetent: SheetDetent;

  isDark: boolean;
  is3D: boolean;
  isSatellite: boolean;
  bearing: number;
  zoom: number;

  showFloatingMarkets: boolean;
  showLandmarks: boolean;
  showTrees3D: boolean;
  floodSeason: boolean;
  highTide: boolean;
  reportingChot: boolean;
  chots: LatLng[];

  origin: RoutePoint | null;
  destination: RoutePoint | null;
  travelModeId: TravelModeId;
  route: RouteResult | null;

  tetRows: TetRow[];
  tetDaysLeft: number;
  tetOriginName: string;

  navHud: NavHudState;
  message: string;
  cameraCommand: VersionedCommand | null;

  setGraph: (graph: RiverGraphIndex) => void;
  setGraphError: (err: string) => void;
  setPanelMode: (mode: PanelMode) => void;
  setSheetDetent: (detent: SheetDetent) => void;
  setMessage: (msg: string) => void;
  setBearing: (bearing: number) => void;
  setZoom: (zoom: number) => void;
  issueCamera: (cmd: MapCameraCommand) => void;

  toggleDark: () => void;
  toggle3D: (force?: boolean) => void;
  toggleSatellite: (force?: boolean) => void;
  toggleFloatingMarkets: () => void;
  toggleLandmarksVisibility: () => void;
  toggleTrees3D: () => void;
  toggleFloodSeason: (force?: boolean, silent?: boolean) => void;
  toggleHighTide: (force?: boolean, silent?: boolean) => void;
  toggleReportingChot: () => void;
  addChot: (pt: LatLng, silent?: boolean) => void;
  removeChot: (index: number) => void;

  selectPlace: (place: SelectedPlace) => void;
  flyToLandmark: (lm: Landmark3D) => void;
  flyToBachDang3D: () => void;
  openDirections: (prefillDest?: RoutePoint) => void;
  setOrigin: (pt: RoutePoint | null) => void;
  setDestination: (pt: RoutePoint | null) => void;
  swapPoints: () => void;
  setTravelMode: (id: TravelModeId) => void;
  handleMapClick: (pt: LatLng) => void;
  recomputeRoute: () => void;
  clearRoute: () => void;
  resetAll: () => void;

  openTet: () => void;
  openLandmarksPanel: () => void;
  startNavigation: () => void;
  stopNavigation: (silent?: boolean) => void;
  updateNavHud: (patch: Partial<NavHudState>) => void;
  syncUrlHash: () => void;
  hydrateFromUrlHash: () => void;
}

function getSpeedMph(id: TravelModeId): number {
  return TRAVEL_MODES.find((m) => m.id === id)?.speedMph || 2000;
}

export const useMapStore = create<MapStoreState>((set, get) => ({
  graph: null,
  loading: true,
  graphError: null,

  panelMode: { kind: 'collapsed' },
  sheetDetent: 'peek',

  isDark: false,
  is3D: true,
  isSatellite: false,
  bearing: -10,
  zoom: 9.2,

  showFloatingMarkets: false,
  showLandmarks: true,
  showTrees3D: true,
  floodSeason: false,
  highTide: false,
  reportingChot: false,
  chots: [],

  origin: null,
  destination: null,
  travelModeId: 'fish',
  route: null,

  tetRows: [],
  tetDaysLeft: 0,
  tetOriginName: 'TP.HCM',

  navHud: INITIAL_NAV_HUD,
  message: DEFAULT_GREETING,
  cameraCommand: null,

  setGraph: (graph) => set({ graph, loading: false, graphError: null }),
  setGraphError: (graphError) => set({ graphError, loading: false }),
  setPanelMode: (panelMode) => set({ panelMode }),
  setSheetDetent: (sheetDetent) => set({ sheetDetent }),
  setMessage: (message) => set({ message }),
  setBearing: (bearing) => set({ bearing }),
  setZoom: (zoom) => set({ zoom }),
  issueCamera: (cmd) => set({ cameraCommand: { ...cmd, id: nextCmdId++ } }),

  toggleDark: () => {
    const next = !get().isDark;
    document.documentElement.setAttribute('data-theme', next ? 'dark' : 'light');
    set({
      isDark: next,
      message: next
        ? 'Chế độ ban đêm bật rồi. Sông tối, đèn cầu và tòa nhà nổi bật.'
        : 'Trời sáng rồi. Dễ thấy lục bình hơn.',
    });
  },

  toggle3D: (force) => {
    const next = typeof force === 'boolean' ? force : !get().is3D;
    set({
      is3D: next,
      message: next
        ? 'Góc nhìn 3D đã bật. Nhà cửa, cầu, cây ven sông và cống ngăn triều nổi khối hết rồi.'
        : 'Đã chuyển về bản đồ 2D phẳng.',
    });
    get().issueCamera({ type: 'setPitch', is3D: next });
  },

  toggleSatellite: (force) => {
    const next = typeof force === 'boolean' ? force : !get().isSatellite;
    set({
      isSatellite: next,
      message: next
        ? 'Chế độ Vệ tinh thật (Esri World Imagery) đã bật. Thấy rõ ruộng lúa, màu phù sa và vườn cây miền Tây.'
        : 'Đã quay lại bản đồ tiêu chuẩn kèm texture sông & ruộng lúa.',
    });
  },

  toggleFloatingMarkets: () => {
    const next = !get().showFloatingMarkets;
    set({
      showFloatingMarkets: next,
      message: next
        ? 'Chợ nổi hiện lên bản đồ rồi. Bấm vô một chợ để xem chi tiết hoặc chỉ đường.'
        : DEFAULT_GREETING,
    });
  },

  toggleLandmarksVisibility: () => {
    set((s) => ({ showLandmarks: !s.showLandmarks }));
  },

  toggleTrees3D: () => {
    const next = !get().showTrees3D;
    set({
      showTrees3D: next,
      message: next
        ? 'Đã bật cây xanh & dừa nước 3D ven sông (tự hiện khi zoom gần).'
        : 'Đã tắt lớp cây 3D.',
    });
  },

  toggleFloodSeason: (force, silent) => {
    const next = typeof force === 'boolean' ? force : !get().floodSeason;
    set({ floodSeason: next });
    if (silent) return;
    if (get().origin && get().destination) {
      get().recomputeRoute();
    } else if (get().panelMode.kind === 'tet') {
      get().openTet();
    } else {
      get().syncUrlHash();
      set({
        message: next
          ? 'Mùa nước nổi bật rồi. Cách sông 10 km vẫn tính là đường thủy.'
          : 'Nước rút rồi. Cách sông quá 3 km thì bạn tự lội.',
      });
    }
  },

  toggleHighTide: (force, silent) => {
    const next = typeof force === 'boolean' ? force : !get().highTide;
    set({ highTide: next });
    if (silent) return;
    if (get().panelMode.kind === 'tet') {
      get().openTet();
      return;
    }
    if (get().origin && get().destination) {
      get().recomputeRoute();
      return;
    }
    get().syncUrlHash();
    if (next) {
      let minLng = Infinity;
      let minLat = Infinity;
      let maxLng = -Infinity;
      let maxLat = -Infinity;
      for (const g of SLUICE_GATES) {
        for (const [lat, lng] of g.pts) {
          if (lng < minLng) minLng = lng;
          if (lat < minLat) minLat = lat;
          if (lng > maxLng) maxLng = lng;
          if (lat > maxLat) maxLat = lat;
        }
      }
      get().issueCamera({
        type: 'fitBounds',
        bounds: [
          [minLng, minLat],
          [maxLng, maxLat],
        ],
        maxZoom: 13.5,
        pitch: 58,
        duration: 1100,
      });
    }
    set({
      message: next
        ? `Triều cường lên. ${SLUICE_GATES.length} cống ngăn triều 3D đã hạ cửa: ${sluiceNames(SLUICE_GATES.map((_, j) => j))}. Đường qua cống sẽ tự vòng.`
        : 'Triều xuống, cửa cống 3D mở lên rồi. Cá đi như thường.',
    });
  },

  toggleReportingChot: () => {
    const next = !get().reportingChot;
    const count = get().chots.length;
    set({
      reportingChot: next,
      message: next
        ? 'Chấm trực tiếp lên sông chỗ có cần thủ, lưới, đáy. Ta sẽ cắm phao 3D và né bán kính 250 m.'
        : count > 0
          ? `Đã báo ${count} chốt. Giờ chấm điểm đi, điểm đến như thường.`
          : DEFAULT_GREETING,
    });
  },

  addChot: (pt, silent) => {
    const curr = get().chots;
    if (curr.length >= 20) {
      set({ message: '20 chốt rồi. Khúc này cần thủ đông quá, ta đề nghị đổi sông.' });
      return;
    }
    const updated = [...curr, pt];
    set({ chots: updated });
    if (silent) return;
    if (get().origin && get().destination) {
      get().recomputeRoute();
      return;
    }
    get().syncUrlHash();
    set({
      message: `Đã cắm phao 3D chốt thứ ${updated.length}. Ta sẽ né trong vòng ${CHOT_RADIUS_METERS} m. Bấm vô chốt để gỡ.`,
    });
  },

  removeChot: (index) => {
    const updated = get().chots.filter((_, i) => i !== index);
    set({ chots: updated });
    if (get().origin && get().destination) {
      get().recomputeRoute();
      return;
    }
    get().syncUrlHash();
    set({ message: updated.length > 0 ? `Gỡ rồi. Còn ${updated.length} chốt.` : 'Hết chốt. Sông sạch.' });
  },

  selectPlace: (place) => {
    set({
      panelMode: { kind: 'place', place },
      sheetDetent: 'half',
    });
    const lm = place.landmarkId ? LANDMARKS_3D.find((x) => x.id === place.landmarkId) : undefined;
    if (lm) {
      if (!get().is3D) set({ is3D: true });
      get().issueCamera({
        type: 'flyTo',
        lng: lm.lng,
        lat: lm.lat,
        zoom: lm.viewZoom,
        pitch: 65,
        bearing: lm.viewBearing,
        duration: 1400,
      });
    } else {
      get().issueCamera({
        type: 'flyTo',
        lng: place.lng,
        lat: place.lat,
        zoom: Math.max(get().zoom, 13.2),
        pitch: get().is3D ? 55 : 0,
        duration: 1000,
      });
    }
  },

  flyToLandmark: (lm) => {
    if (!get().is3D) set({ is3D: true });
    set({
      panelMode: {
        kind: 'place',
        place: {
          name: lm.name,
          subtitle: lm.sub,
          lat: lm.lat,
          lng: lm.lng,
          kind: 'landmark',
          landmarkId: lm.id,
        },
      },
      sheetDetent: 'peek',
      message: `${lm.name} (${lm.sub}) đã lên hình 3D. Giữ chuột phải hoặc 2 ngón tay để xoay 360° ngắm công trình.`,
    });
    get().issueCamera({
      type: 'flyTo',
      lng: lm.lng,
      lat: lm.lat,
      zoom: lm.viewZoom,
      pitch: 65,
      bearing: lm.viewBearing,
      duration: 1450,
    });
  },

  flyToBachDang3D: () => {
    set({
      is3D: true,
      isSatellite: true,
      showTrees3D: true,
      panelMode: { kind: 'collapsed' },
      sheetDetent: 'peek',
      message:
        '3D vệ tinh toàn TP.HCM & 13 tỉnh Miền Tây (372 ô dựng sẵn + live 3D streaming toàn vùng): 40.559+ tòa nhà, 80.200+ cây xanh đất liền & mặt sông GLSL.',
    });
    get().issueCamera({
      type: 'flyTo',
      lng: 106.7076,
      lat: 10.7742,
      zoom: 16.2,
      pitch: 69,
      bearing: 26,
      duration: 1500,
    });
  },

  openDirections: (prefillDest) => {
    if (prefillDest) {
      const origin = get().origin;
      set({
        panelMode: { kind: 'directions' },
        destination: prefillDest,
        sheetDetent: 'half',
      });
      if (origin) {
        get().recomputeRoute();
      } else {
        set({ message: `Điểm đến là ${prefillDest.name}. Giờ chọn điểm đi trên bản đồ hoặc gõ vào ô trên.` });
      }
      return;
    }
    set({ panelMode: { kind: 'directions' }, sheetDetent: 'half' });
  },

  setOrigin: (pt) => {
    set({ origin: pt });
    if (pt && get().destination) {
      set({ panelMode: { kind: 'directions' } });
      get().recomputeRoute();
    } else if (pt) {
      set({
        panelMode: { kind: 'directions' },
        message: 'Rồi. Giờ chọn điểm đến, gõ tên hoặc chấm trên bản đồ.',
      });
    } else {
      get().clearRoute();
    }
  },

  setDestination: (pt) => {
    set({ destination: pt });
    if (get().origin && pt) {
      set({ panelMode: { kind: 'directions' } });
      get().recomputeRoute();
    } else if (pt) {
      set({
        panelMode: { kind: 'directions' },
        message: 'Rồi. Giờ chọn điểm đi.',
      });
    } else {
      get().clearRoute();
    }
  },

  swapPoints: () => {
    const { origin, destination } = get();
    set({ origin: destination, destination: origin });
    if (origin && destination) get().recomputeRoute();
  },

  setTravelMode: (id) => {
    const mode = TRAVEL_MODES.find((m) => m.id === id);
    if (!mode) return;
    if (mode.speedMph === 0) {
      set({ message: 'Xe máy: caMap không hỗ trợ. Ta là vua dưới nước, không phải vua đường bộ.' });
      return;
    }
    set((s) => ({
      travelModeId: id,
      navHud: { ...s.navHud, speedKmh: Math.round(mode.speedMph / 1000) },
    }));
    if (get().panelMode.kind === 'tet') {
      get().openTet();
      return;
    }
    const route = get().route;
    if (route) {
      const tip =
        mode.id === 'fish'
          ? 'Cá bơi chậm nhưng chắc.'
          : mode.id === 'boat'
            ? 'Chèo đều tay, mỏi thì ghé chợ nổi.'
            : 'Ghe máy nhanh, nhớ né lục bình.';
      set({ message: `${mode.label}: ${formatDuration(route.distanceMeters / mode.speedMph)}. ${tip}` });
    }
  },

  handleMapClick: (pt) => {
    const { graph, reportingChot, origin, destination, panelMode } = get();
    if (!graph) return;
    if (reportingChot) {
      get().addChot(pt);
      return;
    }
    const name = nearestPlaceLabel(pt);
    if (panelMode.kind === 'directions' || (origin && !destination)) {
      if (origin && destination) {
        get().clearRoute();
        set({ origin: { ...pt, name }, destination: null, message: 'Rồi. Giờ chọn điểm đến trên sông.' });
      } else if (!origin) {
        get().setOrigin({ ...pt, name });
      } else {
        get().setDestination({ ...pt, name });
      }
      return;
    }
    get().selectPlace({
      name,
      subtitle: `${pt.lat.toFixed(4)}, ${pt.lng.toFixed(4)}`,
      lat: pt.lat,
      lng: pt.lng,
      kind: 'pin',
    });
  },

  recomputeRoute: () => {
    const { graph, origin, destination, floodSeason, highTide, chots, is3D } = get();
    if (!graph || !origin || !destination) return;

    set({ navHud: INITIAL_NAV_HUD, route: null });
    const outcome = computeRiverRoute(graph, origin, destination, {
      floodSeason,
      highTide,
      chots,
    });

    if (!outcome.ok) {
      set({ route: null, message: outcome.message, panelMode: { kind: 'directions' } });
      get().syncUrlHash();
      if (outcome.reason === 'sluice_blocked' && outcome.blockedSluices) {
        let minLng = Math.min(origin.lng, destination.lng);
        let minLat = Math.min(origin.lat, destination.lat);
        let maxLng = Math.max(origin.lng, destination.lng);
        let maxLat = Math.max(origin.lat, destination.lat);
        for (const j of outcome.blockedSluices) {
          for (const [lat, lng] of SLUICE_GATES[j]?.pts ?? []) {
            minLng = Math.min(minLng, lng);
            minLat = Math.min(minLat, lat);
            maxLng = Math.max(maxLng, lng);
            maxLat = Math.max(maxLat, lat);
          }
        }
        get().issueCamera({
          type: 'fitBounds',
          bounds: [
            [minLng, minLat],
            [maxLng, maxLat],
          ],
          pitch: is3D ? 55 : 0,
        });
      }
      return;
    }

    const { route, message } = outcome;
    set({
      route,
      message,
      panelMode: { kind: 'directions' },
      sheetDetent: 'half',
    });

    let minLng = Infinity;
    let minLat = Infinity;
    let maxLng = -Infinity;
    let maxLat = -Infinity;
    for (const [lng, lat] of route.points) {
      if (lng < minLng) minLng = lng;
      if (lat < minLat) minLat = lat;
      if (lng > maxLng) maxLng = lng;
      if (lat > maxLat) maxLat = lat;
    }
    if (Number.isFinite(minLng)) {
      get().issueCamera({
        type: 'fitBounds',
        bounds: [
          [minLng, minLat],
          [maxLng, maxLat],
        ],
        pitch: is3D ? 52 : 0,
        duration: 900,
      });
    }
    get().syncUrlHash();
  },

  clearRoute: () => {
    set({ route: null, navHud: INITIAL_NAV_HUD });
    get().syncUrlHash();
  },

  resetAll: () => {
    set({
      origin: null,
      destination: null,
      route: null,
      navHud: INITIAL_NAV_HUD,
      panelMode: { kind: 'collapsed' },
      sheetDetent: 'peek',
      message: DEFAULT_GREETING,
    });
    get().syncUrlHash();
  },

  openTet: () => {
    const { graph, origin, travelModeId, floodSeason, highTide, chots, is3D } = get();
    if (!graph) return;
    const defaultCity = CITIES[0]!;
    const src = origin ?? { name: defaultCity.name, lat: defaultCity.lat, lng: defaultCity.lng };
    const speedMph = getSpeedMph(travelModeId);
    const res = computeTetSchedule(graph, src, speedMph, { floodSeason, highTide, chots });
    if (!res.ok) {
      set({ message: res.message });
      return;
    }
    const modeLabel = TRAVEL_MODES.find((m) => m.id === travelModeId)?.label.toLowerCase() ?? 'cá bơi';
    const furthest = res.rows[res.rows.length - 1];
    const fmtDate = (d: Date) => `${d.getDate()}/${d.getMonth() + 1}`;
    set({
      origin: src,
      destination: null,
      route: null,
      navHud: INITIAL_NAV_HUD,
      tetRows: res.rows,
      tetDaysLeft: res.daysUntilTet,
      tetOriginName: src.name,
      panelMode: { kind: 'tet' },
      sheetDetent: 'half',
      message: furthest
        ? `Về ${furthest.name} thì ${modeLabel} mất ${formatDuration(furthest.durationHours)}, phải đi trước ${fmtDate(furthest.departBefore)}. Bấm vô một tỉnh để vẽ đường 3D.`
        : 'Từ đây không về được tỉnh nào bằng đường sông. Ăn Tết tại chỗ.',
    });
    get().issueCamera({
      type: 'fitBounds',
      bounds: [
        [104.5, 8.7],
        [106.95, 11.05],
      ],
      pitch: is3D ? 45 : 0,
    });
  },

  openLandmarksPanel: () => {
    set((s) => ({
      panelMode: s.panelMode.kind === 'landmarks' ? { kind: 'collapsed' } : { kind: 'landmarks' },
      sheetDetent: 'half',
      message: '6 công trình 3D biểu tượng ven sông TP.HCM & Miền Tây. Chọn một chỗ để camera bay 3D tới.',
    }));
  },

  startNavigation: () => {
    const { route, travelModeId } = get();
    if (!route) return;
    const speedMph = getSpeedMph(travelModeId);
    const firstStep = route.steps[0];
    set({
      is3D: true,
      sheetDetent: 'peek',
      navHud: {
        active: true,
        nextIcon: firstStep?.icon ?? 'straight',
        nextDistanceMeters: firstStep?.meters ?? route.distanceMeters,
        nextStreet: firstStep?.name ?? (get().destination?.name || 'Đường sông'),
        remainingMeters: route.distanceMeters,
        remainingHours: route.distanceMeters / speedMph,
        speedKmh: Math.round(speedMph / 1000),
        hazard: null,
      },
      message: 'Xuống nước. Chế độ dẫn đường 3D bật rồi, ta bơi trước bạn theo sau.',
    });
  },

  stopNavigation: (silent) => {
    if (!get().navHud.active) return;
    set({ navHud: INITIAL_NAV_HUD });
    const route = get().route;
    if (!silent && route && route.points.length > 1) {
      let minLng = Infinity;
      let minLat = Infinity;
      let maxLng = -Infinity;
      let maxLat = -Infinity;
      for (const [lng, lat] of route.points) {
        if (lng < minLng) minLng = lng;
        if (lat < minLat) minLat = lat;
        if (lng > maxLng) maxLng = lng;
        if (lat > maxLat) maxLat = lat;
      }
      get().issueCamera({
        type: 'fitBounds',
        bounds: [
          [minLng, minLat],
          [maxLng, maxLat],
        ],
        pitch: get().is3D ? 52 : 0,
        duration: 800,
      });
      set({ message: 'Dừng dẫn đường. Lên bờ nghỉ chút.' });
    }
  },

  updateNavHud: (patch) => set((s) => ({ navHud: { ...s.navHud, ...patch } })),

  syncUrlHash: () => {
    const { origin, destination, route, floodSeason, highTide, chots } = get();
    const hash = encodeUrlHash({
      from: origin,
      to: destination,
      hasRoute: Boolean(route),
      floodSeason,
      highTide,
      chots,
    });
    const nextUrl = hash || window.location.pathname + window.location.search;
    window.history.replaceState(null, '', nextUrl);
  },

  hydrateFromUrlHash: () => {
    const parsed = decodeUrlHash(window.location.hash);
    if (parsed.floodSeason) get().toggleFloodSeason(true, true);
    if (parsed.highTide) get().toggleHighTide(true, true);
    if (parsed.chots.length > 0) {
      set({ chots: parsed.chots.slice(0, 20) });
    }
    if (parsed.from && parsed.to) {
      set({
        origin: { ...parsed.from, name: nearestPlaceLabel(parsed.from) },
        destination: { ...parsed.to, name: nearestPlaceLabel(parsed.to) },
        panelMode: { kind: 'directions' },
      });
      get().recomputeRoute();
    } else if (parsed.openTet) {
      get().openTet();
    }
  },
}));
