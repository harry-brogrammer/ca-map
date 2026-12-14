/**
 * caMap 3D · HD Đường Sông
 * Pure MapLibre GL JS v4.7.1 + Three.js 3D World + Dijkstra River Router
 */
(function () {
  'use strict';

  const LOI = 'đoạn cá tự lội';
  const Q = 1e5;
  const STYLE_DAY = 'https://tiles.openfreemap.org/styles/liberty';
  const STYLE_NIGHT = 'https://tiles.openfreemap.org/styles/dark';
  const CHAO = 'Chọn điểm đi, rồi điểm đến. Ta chỉ đường 3D. Đường sông thôi nha, đường bộ ta không rành.';

  const THANH_PHO = [
    ['TP.HCM', 10.776, 106.700], ['Cần Thơ', 10.034, 105.788], ['Mỹ Tho', 10.360, 106.365], ['Long Xuyên', 10.386, 105.435],
    ['Châu Đốc', 10.705, 105.117], ['Cà Mau', 9.177, 105.150], ['Rạch Giá', 10.012, 105.081], ['Vĩnh Long', 10.254, 105.972],
    ['Bến Tre', 10.243, 106.376], ['Trà Vinh', 9.935, 106.345], ['Sóc Trăng', 9.603, 105.980], ['Bạc Liêu', 9.285, 105.724],
    ['Sa Đéc', 10.292, 105.758], ['Tân An', 10.535, 106.413], ['Vị Thanh', 9.784, 105.470], ['Hà Tiên', 10.384, 104.488],
    ['Cao Lãnh', 10.460, 105.633], ['Hồng Ngự', 10.807, 105.342],
  ];
  const CHO_NOI = [
    ['Chợ nổi Cái Răng', 10.0045, 105.7480], ['Chợ nổi Phong Điền', 9.9985, 105.6670], ['Chợ nổi Cái Bè', 10.3360, 106.0310],
    ['Chợ nổi Ngã Bảy', 9.8150, 105.8200], ['Chợ nổi Ngã Năm', 9.5640, 105.5950], ['Chợ nổi Long Xuyên', 10.3800, 105.4450],
  ];
  const DIA_DANH = [...THANH_PHO, ...CHO_NOI];

  const CHE_DO = [
    ['🐟', 'Cá bơi', 2000],
    ['🛶', 'Xuồng', 5000],
    ['🚤', 'Ghe máy', 15000],
    ['🛵', 'Xe máy', 0],
  ];

  // 6 Iconic 3D Landmarks (GOFA-inspired)
  const LANDMARKS_3D = [
    { id: 'lm81', type: 'landmark81', name: 'Landmark 81', sub: 'Ven sông Sài Gòn · 461m', lat: 10.79477, lng: 106.72191, scale: 9.5, rotY: 0.3, viewZoom: 15.6, viewBearing: -35 },
    { id: 'bitexco', type: 'bitexco', name: 'Tháp Bitexco', sub: 'Bến Bạch Đằng · Quận 1', lat: 10.77167, lng: 106.70444, scale: 9.5, rotY: -0.4, viewZoom: 15.8, viewBearing: 28 },
    { id: 'bason', type: 'caubason', name: 'Cầu Ba Son', sub: 'Cầu dây văng sông Sài Gòn', lat: 10.77944, lng: 106.71028, scale: 11, rotY: -0.62, viewZoom: 15.5, viewBearing: -20 },
    { id: 'cantho', type: 'caucantho', name: 'Cầu Cần Thơ', sub: 'Vượt sông Hậu · 175m', lat: 10.03165, lng: 105.80864, scale: 14, rotY: 0.95, viewZoom: 14.8, viewBearing: 35 },
    { id: 'mythuan', type: 'caumythuan', name: 'Cầu Mỹ Thuận', sub: 'Vượt sông Tiền · Vĩnh Long', lat: 10.27756, lng: 105.90997, scale: 13, rotY: 1.32, viewZoom: 14.8, viewBearing: -25 },
    { id: 'cairang', type: 'chonoi', name: 'Chợ nổi Cái Răng', sub: 'Cụm ghe bầu 3D · Cần Thơ', lat: 10.0045, lng: 105.7480, scale: 7.5, rotY: 0.2, viewZoom: 16.0, viewBearing: 15 },
  ];

  // 6 Cống ngăn triều lớn của TP.HCM
  const CONG = [
    { ten: 'Bến Nghé', pts: [[10.76779, 106.70340]], rotY: 0.2 },
    { ten: 'Tân Thuận', pts: [[10.75654, 106.72119]], rotY: 0.9 },
    { ten: 'Phú Xuân', pts: [[10.70337, 106.74070]], rotY: 0.4 },
    { ten: 'Mương Chuối', pts: [[10.66800, 106.72891]], rotY: 1.1 },
    { ten: 'Cây Khô', pts: [[10.67343, 106.67979], [10.67268, 106.68098]], rotY: 0.6 },
    { ten: 'Phú Định', pts: [[10.71096, 106.62173]], rotY: 0.1 },
  ];

  // Hoàng Sa, Trường Sa sovereignty labels
  const VUNG_QUAN_DAO = {
    type: 'MultiPolygon',
    coordinates: [
      [[[110.9, 15.5], [113.3, 15.5], [113.3, 17.4], [110.9, 17.4], [110.9, 15.5]]],
      [[[111.3, 6.6], [116.4, 6.6], [116.4, 12.2], [111.3, 12.2], [111.3, 6.6]]],
    ],
  };
  const NHAN_QUAN_DAO = [
    ['Quần đảo Hoàng Sa\n(Việt Nam)', 16.35, 112.05, 1], ['Quần đảo Trường Sa\n(Việt Nam)', 9.9, 113.6, 1],
    ['Đảo Phú Lâm', 16.834, 112.335, 0], ['Đảo Hoàng Sa', 16.533, 111.607, 0],
    ['Đảo Trường Sa Lớn', 8.646, 111.920, 0], ['Đảo Song Tử Tây', 11.430, 114.333, 0], ['Đảo Thị Tứ', 11.054, 114.284, 0],
    ['Đảo Ba Bình', 10.377, 114.365, 0], ['Đảo Nam Yết', 10.180, 114.362, 0], ['Đảo Sinh Tồn', 9.885, 114.329, 0],
  ];

  const IC = {
    song: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 9c2-2 4-2 6 0s4 2 6 0 4-2 6 0M3 15c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/></svg>',
    thang: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21V4M6 10l6-6 6 6"/></svg>',
    phai: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 21v-8a4 4 0 0 1 4-4h9M16 5l4 4-4 4"/></svg>',
    trai: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-8a4 4 0 0 0-4-4H4M8 5L4 9l4 4"/></svg>',
    quay: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 21V9a4 4 0 0 1 8 0v5M12 11l4 4 4-4"/></svg>',
    toi: '<svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><path d="M12 22s-7-6.4-7-12a7 7 0 1 1 14 0c0 5.6-7 12-7 12z"/><circle cx="12" cy="10" r="2.6" fill="#fff"/></svg>',
  };

  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const boDau = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().replace(/\s+/g, ' ').trim();
  const km = m => (m >= 1000 ? (m / 1000).toLocaleString('vi-VN', { maximumFractionDigits: m < 10000 ? 1 : 0 }) + ' km' : Math.round(m) + ' m');
  function gio(h) {
    if (h < 1) return Math.max(1, Math.round(h * 60)) + ' phút';
    if (h < 48) { const g = Math.floor(h), p = Math.round((h - g) * 60); return p ? `${g} giờ ${p} phút` : `${g} giờ`; }
    return Math.round(h / 24) + ' ngày';
  }
  const hep = () => matchMedia('(max-width: 760px)').matches;
  const lePad = () => hep()
    ? { top: 96, bottom: Math.min(360, ($('#panel').offsetHeight || 260) + 20), left: 28, right: 64 }
    : { top: 82, bottom: 52, left: 436, right: 80 };

  // Distance in meters between two [lng, lat] points (Haversine-planar fast approximation)
  function distLngLat(a, b) {
    const la1 = a[1] * Math.PI / 180, la2 = b[1] * Math.PI / 180;
    const x = (b[0] - a[0]) * Math.PI / 180 * Math.cos((la1 + la2) * 0.5);
    const y = la2 - la1;
    return 6371000 * Math.hypot(x, y);
  }

  // Compass heading (degrees clockwise from North) from [lng, lat] p to q
  function huong(p, q) {
    const k = Math.cos(p[1] * Math.PI / 180);
    return Math.atan2((q[0] - p[0]) * k, q[1] - p[1]) * 180 / Math.PI;
  }

  function goc(pts, i) {
    if (i <= 0 || i >= pts.length - 1) return 0;
    const d = huong(pts[i], pts[Math.min(pts.length - 1, i + 4)]) - huong(pts[Math.max(0, i - 4)], pts[i]);
    return ((d + 540) % 360) - 180;
  }

  function noi(lv) { $('#loi-vua').textContent = lv; }

  // -------------------------------------------------------------------------
  // MapLibre GL JS v4.7.1 Pure 3D Map Initialization
  // -------------------------------------------------------------------------
  let isDark = false;
  let is3D = true;

  const map = new maplibregl.Map({
    container: 'ban-do',
    style: STYLE_DAY,
    center: [106.25, 10.22],
    zoom: 9.2,
    pitch: 50,
    bearing: -10,
    maxPitch: 75,
    antialias: true,
    attributionControl: true,
  });

  map.addControl(new maplibregl.ScaleControl({ maxWidth: 100, unit: 'metric' }), 'bottom-right');

  const camap3D = window.createCaMap3D(LANDMARKS_3D, CONG);

  // State
  let G = null, adj = null, luoi = null, riverGeoJSON = null;
  let diemA = null, diemB = null, tenA = '', tenB = '';
  let toc = 2000, theo = false, dangQue = false, dangLM = false;
  let kq = null, hoat = 0, dashAnim = 0;
  let ghimA = null, ghimB = null;
  let nuocNoi = false, trieuCuong = false, baoChot = false;
  let hopCanh = null, canhChot = new Set(), chotCanh = [];
  const chot = [];
  let congCanh = [], canhCong = new Set();
  const mkCho = [], mkCong = [], mkChot = [], mkLM = [];
  let showCho = false, showLM = true;

  const gioiHan = () => nuocNoi ? 10000 : 3000;
  const chanCong = () => trieuCuong ? canhCong : null;
  const tenCong = ds => ds.map(j => CONG[j].ten).join(', ');
  const congTren = kk => CONG.map((_, j) => j).filter(j => kk.canh.some(([ei]) => congCanh[j].has(ei)));

  // Decode delta-encoded geometry into [lng, lat] array
  function giaiHinh(flat) {
    const pts = [];
    let la = 0, lo = 0;
    for (let i = 0; i < flat.length; i += 2) {
      la += flat[i];
      lo += flat[i + 1];
      pts.push([lo / Q, la / Q]);
    }
    return pts;
  }

  function getFirstLabelLayerId() {
    const layers = map.getStyle().layers || [];
    const found = layers.find(l => l.type === 'symbol' && l.layout && l.layout['text-field']);
    return found ? found.id : undefined;
  }

  // Apply Vietnamese names, sovereignty labels, 3D buildings, enhanced water, custom layers
  function onStyleReady() {
    const style = map.getStyle();
    if (!style || !style.layers) return;

    const ngoaiVung = ['!', ['within', VUNG_QUAN_DAO]];
    for (const l of style.layers) {
      if (l.type === 'symbol' && l.layout && l.layout['text-field'] && !/shield|ref/.test(l.id)) {
        try {
          map.setLayoutProperty(l.id, 'text-field', [
            'match', ['get', 'name'], ['长沙市', '長沙市'], 'Trường Sa (Hồ Nam)',
            ['coalesce', ['get', 'name:vi'], ['get', 'name'], ['get', 'name_en']],
          ]);
        } catch (_) {}
      }
      if (['place', 'poi', 'aerodrome_label', 'boundary', 'mountain_peak'].includes(l['source-layer'])) {
        try {
          map.setFilter(l.id, l.filter ? ['all', l.filter, ngoaiVung] : ngoaiVung);
        } catch (_) {}
      }
    }

    // Sovereignty labels (Hoàng Sa, Trường Sa)
    if (!map.getSource('quan-dao-vn')) {
      map.addSource('quan-dao-vn', {
        type: 'geojson',
        data: {
          type: 'FeatureCollection',
          features: NHAN_QUAN_DAO.map(([ten, la, lo, lon]) => ({
            type: 'Feature',
            properties: { ten, lon },
            geometry: { type: 'Point', coordinates: [lo, la] },
          })),
        },
      });
    }
    const chuColor = isDark ? '#cbd5e1' : '#334155';
    const chuHalo = isDark ? 'rgba(15,23,42,.9)' : 'rgba(255,255,255,.9)';
    if (!map.getLayer('quan-dao-vn')) {
      map.addLayer({
        id: 'quan-dao-vn', type: 'symbol', source: 'quan-dao-vn', minzoom: 3, filter: ['==', ['get', 'lon'], 1],
        layout: {
          'text-field': ['get', 'ten'], 'text-font': ['Noto Sans Bold'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 3, 11, 7, 15],
          'text-letter-spacing': 0.04, 'text-allow-overlap': true, 'text-ignore-placement': true,
        },
        paint: { 'text-color': chuColor, 'text-halo-color': chuHalo, 'text-halo-width': 1.4 },
      });
    }
    if (!map.getLayer('dao-vn')) {
      map.addLayer({
        id: 'dao-vn', type: 'symbol', source: 'quan-dao-vn', minzoom: 8, filter: ['==', ['get', 'lon'], 0],
        layout: {
          'text-field': ['get', 'ten'], 'text-font': ['Noto Sans Italic'], 'text-size': 12,
          'text-offset': [0, 0.9], 'text-anchor': 'top', 'text-allow-overlap': false,
        },
        paint: { 'text-color': chuColor, 'text-halo-color': chuHalo, 'text-halo-width': 1.4 },
      });
    }

    const firstLabel = getFirstLabelLayerId();

    // Enhanced Water styling
    applyWaterStyle();

    // 3D Extruded Buildings (GOFA-style height shading)
    const bColor = isDark
      ? ['interpolate', ['linear'], ['coalesce', ['get', 'render_height'], 10], 0, '#1e293b', 35, '#2b3b55', 100, '#38bdf8']
      : ['interpolate', ['linear'], ['coalesce', ['get', 'render_height'], 10], 0, '#e2e8f0', 35, '#cbd5e1', 100, '#93c5fd'];
    const bOpacity = isDark ? 0.9 : 0.86;
    if (map.getLayer('building-3d')) {
      map.setPaintProperty('building-3d', 'fill-extrusion-color', bColor);
      map.setPaintProperty('building-3d', 'fill-extrusion-opacity', bOpacity);
      map.setLayerZoomRange('building-3d', 12.5, 24);
    } else if (map.getSource('openmaptiles')) {
      map.addLayer({
        id: 'building-3d',
        type: 'fill-extrusion',
        source: 'openmaptiles',
        'source-layer': 'building',
        minzoom: 12.5,
        filter: ['!', ['has', 'hide_3d']],
        paint: {
          'fill-extrusion-color': bColor,
          'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 10],
          'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
          'fill-extrusion-opacity': bOpacity,
        },
      }, firstLabel);
    }

    // Flood overlay (Mùa nước nổi)
    map.addSource('flood-src', {
      type: 'geojson',
      data: {
        type: 'Feature',
        geometry: {
          type: 'Polygon',
          coordinates: [[[103.8, 8.0], [107.8, 8.0], [107.8, 11.8], [103.8, 11.8], [103.8, 8.0]]],
        },
      },
    });
    map.addLayer({
      id: 'flood-layer',
      type: 'fill',
      source: 'flood-src',
      paint: { 'fill-color': '#0ea5e9', 'fill-opacity': nuocNoi ? (isDark ? 0.14 : 0.16) : 0 },
    }, firstLabel);

    // River Network GeoJSON Layers (WebGL GPU accelerated)
    map.addSource('rivers-src', {
      type: 'geojson',
      data: riverGeoJSON || { type: 'FeatureCollection', features: [] },
    });
    map.addLayer({
      id: 'rivers-canal',
      type: 'line',
      source: 'rivers-src',
      filter: ['==', ['get', 'm'], 0],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': isDark ? '#38bdf8' : '#0284c7',
        'line-width': ['interpolate', ['linear'], ['zoom'], 8, 0.5, 13, 1.4, 16, 2.6],
        'line-opacity': isDark ? 0.28 : 0.24,
      },
    }, firstLabel);
    map.addLayer({
      id: 'rivers-main',
      type: 'line',
      source: 'rivers-src',
      filter: ['==', ['get', 'm'], 1],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': isDark ? '#38bdf8' : '#0ea5e9',
        'line-width': ['interpolate', ['linear'], ['zoom'], 8, 1.3, 13, 2.8, 16, 4.5],
        'line-opacity': isDark ? 0.52 : 0.48,
      },
    }, firstLabel);

    // 250m Chốt cần thủ danger circles
    map.addSource('chot-zones-src', { type: 'geojson', data: buildChotZonesGeoJSON() });
    map.addLayer({
      id: 'chot-zones-fill',
      type: 'fill',
      source: 'chot-zones-src',
      paint: { 'fill-color': '#ef4444', 'fill-opacity': 0.2 },
    }, firstLabel);
    map.addLayer({
      id: 'chot-zones-line',
      type: 'line',
      source: 'chot-zones-src',
      paint: { 'line-color': '#ef4444', 'line-width': 2, 'line-dasharray': [2, 2], 'line-opacity': 0.8 },
    }, firstLabel);

    // Active GOFA-style 3D Navigation Route Ribbon
    map.addSource('route-src', { type: 'geojson', data: buildRouteGeoJSON() });
    map.addLayer({
      id: 'route-glow',
      type: 'line',
      source: 'route-src',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': isDark ? '#38bdf8' : '#0284c7',
        'line-width': ['interpolate', ['linear'], ['zoom'], 9, 10, 15, 20],
        'line-blur': 8,
        'line-opacity': isDark ? 0.55 : 0.35,
      },
    }, firstLabel);
    map.addLayer({
      id: 'route-casing',
      type: 'line',
      source: 'route-src',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#0b57d0',
        'line-width': ['interpolate', ['linear'], ['zoom'], 9, 7, 15, 13],
      },
    }, firstLabel);
    map.addLayer({
      id: 'route-core',
      type: 'line',
      source: 'route-src',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#38bdf8',
        'line-width': ['interpolate', ['linear'], ['zoom'], 9, 4, 15, 8],
      },
    }, firstLabel);
    map.addLayer({
      id: 'route-flow',
      type: 'line',
      source: 'route-src',
      layout: { 'line-cap': 'butt', 'line-join': 'round' },
      paint: {
        'line-color': '#ffffff',
        'line-width': ['interpolate', ['linear'], ['zoom'], 9, 1.8, 15, 3.2],
        'line-opacity': 0.85,
        'line-dasharray': [0, 3, 2],
      },
    }, firstLabel);

    // Attach Three.js 3D Custom Layer
    camap3D.setTheme(isDark);
    if (!map.getLayer(camap3D.layer.id)) {
      map.addLayer(camap3D.layer, firstLabel);
    }
  }

  function applyWaterStyle() {
    if (map.getLayer('water')) {
      try {
        map.setPaintProperty('water', 'fill-color', isDark
          ? (nuocNoi ? '#0c4a6e' : '#0a2540')
          : (nuocNoi ? '#7dd3fc' : '#a5d8ff'));
      } catch (_) {}
    }
  }

  map.on('style.load', onStyleReady);

  // Animate flowing water dashes on active route
  const DASH_SEQ = [
    [0, 4, 3], [0.5, 4, 2.5], [1, 4, 2], [1.5, 4, 1.5], [2, 4, 1],
    [2.5, 4, 0.5], [3, 4, 0], [0, 0.5, 3, 3.5], [0, 1, 3, 3], [0, 1.5, 3, 2.5],
    [0, 2, 3, 2], [0, 2.5, 3, 1.5], [0, 3, 3, 1], [0, 3.5, 3, 0.5],
  ];
  let dashStep = 0;
  function animateRouteFlow(ts) {
    if (kq && map.getLayer('route-flow')) {
      const idx = Math.floor((ts / 65) % DASH_SEQ.length);
      if (idx !== dashStep) {
        dashStep = idx;
        try { map.setPaintProperty('route-flow', 'line-dasharray', DASH_SEQ[idx]); } catch (_) {}
      }
      dashAnim = requestAnimationFrame(animateRouteFlow);
    } else {
      dashAnim = 0;
    }
  }

  function buildRouteGeoJSON() {
    if (!kq || !kq.pts.length) return { type: 'FeatureCollection', features: [] };
    return {
      type: 'FeatureCollection',
      features: [{ type: 'Feature', geometry: { type: 'LineString', coordinates: kq.pts } }],
    };
  }

  function makeCircleRing(lng, lat, radiusM, steps = 28) {
    const coords = [];
    const dLat = radiusM / 110540;
    const dLng = radiusM / (111320 * Math.cos(lat * Math.PI / 180));
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      coords.push([lng + Math.cos(a) * dLng, lat + Math.sin(a) * dLat]);
    }
    return coords;
  }

  function buildChotZonesGeoJSON() {
    return {
      type: 'FeatureCollection',
      features: chot.map(c => ({
        type: 'Feature',
        geometry: { type: 'Polygon', coordinates: [makeCircleRing(c.lng, c.lat, 250)] },
      })),
    };
  }

  function syncRouteSource() {
    const src = map.getSource('route-src');
    if (src) src.setData(buildRouteGeoJSON());
    if (kq && !dashAnim) dashAnim = requestAnimationFrame(animateRouteFlow);
  }

  function syncChotZones() {
    const src = map.getSource('chot-zones-src');
    if (src) src.setData(buildChotZonesGeoJSON());
    camap3D.setChots(chot);
  }

  // -------------------------------------------------------------------------
  // Spatial Grid & Dijkstra Router
  // -------------------------------------------------------------------------
  function dungLuoi() {
    luoi = new Map();
    G.n.forEach(([la, lo], i) => {
      const k = Math.floor(la / 2000) + ',' + Math.floor(lo / 2000);
      if (!luoi.has(k)) luoi.set(k, []);
      luoi.get(k).push(i);
    });
  }

  function nutGanNhat(lat, lon) {
    const la = lat * Q, lo = lon * Q, cx = Math.floor(la / 2000), cy = Math.floor(lo / 2000);
    let best = -1, bd = Infinity;
    for (let r = 0; r <= 6 && best < 0; r++) {
      for (let x = cx - r; x <= cx + r; x++) {
        for (let y = cy - r; y <= cy + r; y++) {
          for (const i of luoi.get(x + ',' + y) || []) {
            const d = distLngLat([lon, lat], [G.n[i][1] / Q, G.n[i][0] / Q]);
            if (d < bd) { bd = d; best = i; }
          }
        }
      }
    }
    return best < 0 ? null : { i: best, d: bd };
  }

  function projectOnSegment(c, p, q) {
    const kx = 111320 * Math.cos(c.lat * Math.PI / 180), ky = 110540;
    const ax = (p[0] - c.lng) * kx, ay = (p[1] - c.lat) * ky;
    const bx = (q[0] - c.lng) * kx, by = (q[1] - c.lat) * ky;
    const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
    const t = l ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l)) : 0;
    return { d: Math.hypot(ax + t * dx, ay + t * dy), t, pt: [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t] };
  }

  function snapToEdge(lat, lng, maxR) {
    const c = { lat, lng };
    const dl = maxR / 110540, dn = maxR / (111320 * Math.cos(lat * Math.PI / 180));
    let best = null;
    for (let ei = 0; ei < G.e.length; ei++) {
      if (G.t[G.e[ei][3]] === LOI) continue;
      const { pts, hop } = hinhCanh(ei);
      if (lat < hop[0] - dl || lat > hop[1] + dl || lng < hop[2] - dn || lng > hop[3] + dn) continue;
      let acc = 0;
      for (let i = 1; i < pts.length; i++) {
        const segLen = distLngLat(pts[i - 1], pts[i]);
        const pr = projectOnSegment(c, pts[i - 1], pts[i]);
        if (!best || pr.d < best.d) {
          best = { ei, d: pr.d, pt: pr.pt, segIdx: i - 1, t: pr.t, distFrom0: acc + segLen * pr.t };
        }
        acc += segLen;
      }
    }
    if (!best) return null;
    const e = G.e[best.ei];
    const { pts } = hinhCanh(best.ei);
    let total = 0;
    for (let i = 1; i < pts.length; i++) total += distLngLat(pts[i - 1], pts[i]);
    best.total = total;
    best.distFrom1 = Math.max(0, total - best.distFrom0);
    best.n0 = e[0];
    best.n1 = e[1];
    return best;
  }

  function sliceEdge(ei, fromSnap, toSnap) {
    const { pts } = hinhCanh(ei);
    const forward = fromSnap.distFrom0 <= toSnap.distFrom0;
    const a = forward ? fromSnap : toSnap;
    const b = forward ? toSnap : fromSnap;
    const out = [a.pt];
    for (let i = a.segIdx + 1; i <= b.segIdx; i++) out.push(pts[i]);
    out.push(b.pt);
    return forward ? out : out.reverse();
  }

  function edgeEndSnap(ei, endIdx) {
    const { pts } = hinhCanh(ei);
    if (endIdx === 0) return { pt: pts[0], segIdx: 0, distFrom0: 0 };
    let total = 0;
    for (let i = 1; i < pts.length; i++) total += distLngLat(pts[i - 1], pts[i]);
    return { pt: pts[pts.length - 1], segIdx: pts.length - 2, distFrom0: total };
  }

  function dijkstra(seeds, b, ne, chan) {
    const n = G.n.length, dist = new Float64Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1);
    const heap = [];
    const push = x => {
      heap.push(x);
      let i = heap.length - 1;
      while (i) {
        const p = (i - 1) >> 1;
        if (heap[p][0] <= heap[i][0]) break;
        [heap[p], heap[i]] = [heap[i], heap[p]];
        i = p;
      }
    };
    const pop = () => {
      const top = heap[0], last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        let i = 0;
        for (;;) {
          const l = 2 * i + 1, r = l + 1;
          let m = i;
          if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
          if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
          if (m === i) break;
          [heap[m], heap[i]] = [heap[i], heap[m]];
          i = m;
        }
      }
      return top;
    };
    const init = Array.isArray(seeds) ? seeds : [[0, seeds]];
    for (const [d0, u0] of init) {
      if (d0 < dist[u0]) { dist[u0] = d0; push([d0, u0]); }
    }
    while (heap.length) {
      const [d, u] = pop();
      if (d > dist[u]) continue;
      if (u === b) break;
      for (const ei of adj[u]) {
        if (chan && chan.has(ei)) continue;
        const e = G.e[ei], v = e[0] === u ? e[1] : e[0];
        let w = e[2];
        if (ne && ne.has(ei)) w = w * 30 + 20000;
        else if (G.t[e[3]] === LOI) w = w * 4 + 1200;
        const nd = d + w;
        if (nd < dist[v]) { dist[v] = nd; prev[v] = ei; push([nd, v]); }
      }
    }
    return { dist, prev };
  }

  function timDuongSnap(sA, sB, ne, chan) {
    let bestDirect = null;
    if (sA.ei === sB.ei && !(chan && chan.has(sA.ei))) {
      const len = Math.max(1, Math.round(Math.abs(sB.distFrom0 - sA.distFrom0)));
      const cost = ne && ne.has(sA.ei) ? len * 30 + 20000 : len;
      const pts = sliceEdge(sA.ei, sA, sB);
      bestDirect = { dai: len, cost, canh: [[sA.ei, sA.n0, sA.n1, pts, len]] };
      if (!(ne && ne.has(sA.ei))) return bestDirect;
    }
    const startBlocked = chan && chan.has(sA.ei);
    const startPen = ne && ne.has(sA.ei);
    const costA0 = startPen ? sA.distFrom0 * 30 + 20000 : sA.distFrom0;
    const costA1 = startPen ? sA.distFrom1 * 30 + 20000 : sA.distFrom1;
    const seeds = startBlocked
      ? [[sA.distFrom0 <= sA.distFrom1 ? sA.distFrom0 : sA.distFrom1, sA.distFrom0 <= sA.distFrom1 ? sA.n0 : sA.n1]]
      : [[costA0, sA.n0], [costA1, sA.n1]];
    const { dist, prev } = dijkstra(seeds, -1, ne, chan);
    const endBlocked = chan && chan.has(sB.ei);
    const endPen = ne && ne.has(sB.ei);
    const costB0 = endPen ? sB.distFrom0 * 30 + 20000 : sB.distFrom0;
    const costB1 = endPen ? sB.distFrom1 * 30 + 20000 : sB.distFrom1;
    const c0 = (!endBlocked || sB.distFrom0 <= sB.distFrom1) ? dist[sB.n0] + costB0 : Infinity;
    const c1 = (!endBlocked || sB.distFrom1 < sB.distFrom0) ? dist[sB.n1] + costB1 : Infinity;
    const bestCost = Math.min(c0, c1);
    if (!isFinite(bestCost)) return bestDirect;
    if (bestDirect && bestDirect.cost <= bestCost) return bestDirect;

    const exitIdx = c0 <= c1 ? 0 : 1;
    const exitNode = exitIdx === 0 ? sB.n0 : sB.n1;
    const exitLen = Math.round(exitIdx === 0 ? sB.distFrom0 : sB.distFrom1);
    const mid = [];
    let u = exitNode, dai = 0;
    while (prev[u] !== -1) {
      const ei = prev[u];
      const e = G.e[ei];
      const tu = e[0] === u ? e[1] : e[0];
      mid.push([ei, tu, u]);
      dai += e[2];
      u = tu;
    }
    mid.reverse();
    const canh = [];
    const entryIdx = u === sA.n0 ? 0 : 1;
    const entryLen = Math.round(entryIdx === 0 ? sA.distFrom0 : sA.distFrom1);
    if (entryLen > 2) {
      canh.push([sA.ei, sA.n0, u, sliceEdge(sA.ei, sA, edgeEndSnap(sA.ei, entryIdx)), entryLen]);
      dai += entryLen;
    }
    canh.push(...mid);
    if (exitLen > 2) {
      canh.push([sB.ei, exitNode, sB.n1, sliceEdge(sB.ei, edgeEndSnap(sB.ei, exitIdx), sB), exitLen]);
      dai += exitLen;
    }
    return { dai, canh };
  }

  function tenGan(ll) {
    let best = null, bd = Infinity;
    for (const d of DIA_DANH) {
      const x = distLngLat([ll.lng, ll.lat], [d[2], d[1]]);
      if (x < bd) { bd = x; best = d; }
    }
    return bd < 1500 ? best[0] : bd < 15000 ? 'Gần ' + best[0].replace('Chợ nổi', 'chợ nổi') : 'Điểm đã chấm';
  }

  // -------------------------------------------------------------------------
  // Báo chốt & Triều cường Edge Matching
  // -------------------------------------------------------------------------
  const BAN_KINH_CHOT = 250;
  const BAN_KINH_CONG = 60;

  function hinhCanh(ei) {
    if (!hopCanh) hopCanh = new Array(G.e.length);
    if (!hopCanh[ei]) {
      const pts = giaiHinh(G.g[G.e[ei][4]]);
      let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity;
      for (const [lo, la] of pts) {
        if (la < a) a = la;
        if (la > b) b = la;
        if (lo < c) c = lo;
        if (lo > d) d = lo;
      }
      hopCanh[ei] = { pts, hop: [a, b, c, d] };
    }
    return hopCanh[ei];
  }

  function kcDoan(c, p, q) {
    const kx = 111320 * Math.cos(c.lat * Math.PI / 180), ky = 110540;
    const ax = (p[0] - c.lng) * kx, ay = (p[1] - c.lat) * ky;
    const bx = (q[0] - c.lng) * kx, by = (q[1] - c.lat) * ky;
    const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
    const t = l ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l)) : 0;
    return Math.hypot(ax + t * dx, ay + t * dy);
  }

  function canhGan(c, r) {
    const s = new Set();
    const dl = r / 110540, dn = r / (111320 * Math.cos(c.lat * Math.PI / 180));
    for (let ei = 0; ei < G.e.length; ei++) {
      if (G.t[G.e[ei][3]] === LOI) continue;
      const { pts, hop } = hinhCanh(ei);
      if (c.lat < hop[0] - dl || c.lat > hop[1] + dl || c.lng < hop[2] - dn || c.lng > hop[3] + dn) continue;
      for (let i = 1; i < pts.length; i++) {
        if (kcDoan(c, pts[i - 1], pts[i]) < r) { s.add(ei); break; }
      }
    }
    return s;
  }

  function tinhCanhChot() {
    if (!G) return;
    chotCanh = chot.map(c => canhGan(c, BAN_KINH_CHOT));
    canhChot = new Set(chotCanh.flatMap(x => [...x]));
  }

  function tinhCanhCong() {
    congCanh = CONG.map(g => new Set(g.pts.flatMap(([la, lo]) => [...canhGan({ lat: la, lng: lo }, BAN_KINH_CONG)])));
    canhCong = new Set(congCanh.flatMap(x => [...x]));
  }

  // -------------------------------------------------------------------------
  // Interactive HTML Markers (Chợ nổi, Cống ngăn triều, Chốt, Landmarks, Pins)
  // -------------------------------------------------------------------------
  function veGhim() {
    if (ghimA) { ghimA.remove(); ghimA = null; }
    if (ghimB) { ghimB.remove(); ghimB = null; }
    if (diemA) {
      const el = document.createElement('div');
      el.className = 'pin-a';
      ghimA = new maplibregl.Marker({ element: el }).setLngLat([diemA.lng, diemA.lat]).addTo(map);
    }
    if (diemB) {
      const el = document.createElement('div');
      el.className = 'pin-b';
      el.innerHTML = '<svg width="30" height="40" viewBox="0 0 28 38"><path d="M14 37s12-12.6 12-22A12 12 0 0 0 2 15c0 9.4 12 22 12 22z" fill="#ef4444" stroke="#991b1b" stroke-width="1.2"/><circle cx="14" cy="15" r="4.6" fill="#fff"/></svg>';
      ghimB = new maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat([diemB.lng, diemB.lat]).addTo(map);
    }
  }

  function veChot() {
    while (mkChot.length) mkChot.pop().remove();
    chot.forEach((c, j) => {
      const el = document.createElement('div');
      el.className = 'chot-mk';
      el.title = 'Chốt cần thủ · Bấm để gỡ';
      el.textContent = '🎣';
      el.addEventListener('click', e => { e.stopPropagation(); goChot(j); });
      mkChot.push(new maplibregl.Marker({ element: el }).setLngLat([c.lng, c.lat]).addTo(map));
    });
    syncChotZones();
    $('#chip-chot').textContent = baoChot ? '🎣 Đang báo chốt: chấm lên sông' : chot.length ? `🎣 Báo chốt (${chot.length})` : '🎣 Báo chốt';
  }

  function veCong() {
    while (mkCong.length) mkCong.pop().remove();
    const hien = trieuCuong || map.getZoom() >= 11;
    if (!hien) return;
    CONG.forEach(g => {
      const la = g.pts.reduce((s, p) => s + p[0], 0) / g.pts.length;
      const lo = g.pts.reduce((s, p) => s + p[1], 0) / g.pts.length;
      const el = document.createElement('div');
      el.className = 'cong-mk' + (trieuCuong ? ' dong' : '');
      el.textContent = `Cống ${g.ten}${trieuCuong ? ' · đóng' : ''}`;
      el.addEventListener('click', e => {
        e.stopPropagation();
        noi(trieuCuong
          ? `Cống ngăn triều ${g.ten}: cửa thép 3D đang đóng sập. Hai bên cống nước chênh cả 2 m, cá nhảy không nổi.`
          : `Cống ngăn triều ${g.ten}: đang mở. Bấm 🚧 Triều cường để hạ cửa cống 3D và coi đường vòng.`);
        map.flyTo({ center: [lo, la], zoom: 15.2, pitch: 64, duration: 1100 });
      });
      mkCong.push(new maplibregl.Marker({ element: el, offset: [0, -28] }).setLngLat([lo, la]).addTo(map));
    });
  }
  map.on('zoomend', () => { if (!trieuCuong) veCong(); });

  function veCho() {
    while (mkCho.length) mkCho.pop().remove();
    if (!showCho) return;
    CHO_NOI.forEach(([t, la, lo]) => {
      const el = document.createElement('div');
      el.className = 'cho-mk';
      el.textContent = '🛶 ' + t.replace('Chợ nổi ', '');
      el.addEventListener('click', e => {
        e.stopPropagation();
        datDiem(diemA && !diemB ? 'B' : 'A', { lat: la, lng: lo }, t);
      });
      mkCho.push(new maplibregl.Marker({ element: el }).setLngLat([lo, la]).addTo(map));
    });
  }

  function veLandmarksMarkers() {
    while (mkLM.length) mkLM.pop().remove();
    if (!showLM) return;
    LANDMARKS_3D.forEach(lm => {
      const el = document.createElement('div');
      el.className = 'lm-mk';
      el.textContent = '🏛️ ' + lm.name;
      el.addEventListener('click', e => {
        e.stopPropagation();
        flyToLandmark(lm);
      });
      mkLM.push(new maplibregl.Marker({ element: el, offset: [0, -22] }).setLngLat([lm.lng, lm.lat]).addTo(map));
    });
  }

  function flyToLandmark(lm) {
    if (!is3D) toggle3D(true);
    map.flyTo({
      center: [lm.lng, lm.lat],
      zoom: lm.viewZoom,
      pitch: 65,
      bearing: lm.viewBearing,
      duration: 1500,
    });
    noi(`${lm.name} (${lm.sub}) đã lên hình 3D. Giữ chuột phải hoặc 2 ngón tay để xoay 360° ngắm công trình.`);
  }

  // -------------------------------------------------------------------------
  // Feature Toggles (Mùa nước nổi, Triều cường, Chợ nổi, Báo chốt, Landmarks, Tết)
  // -------------------------------------------------------------------------
  function datNuocNoi(bat) {
    nuocNoi = bat;
    $('#chip-nuoc').classList.toggle('bat', bat);
    $('#chip-nuoc').textContent = bat ? '🌊 Mùa nước nổi: BẬT' : '🌊 Mùa nước nổi';
    applyWaterStyle();
    if (map.getLayer('flood-layer')) {
      map.setPaintProperty('flood-layer', 'fill-opacity', bat ? (isDark ? 0.14 : 0.16) : 0);
    }
    if (diemA && diemB) chiDuong();
    else noi(bat ? 'Nước lên rồi. Cách sông 10 km vẫn tính là đường thủy.' : 'Nước rút rồi. Cách sông quá 3 km thì bạn tự lội.');
  }
  $('#chip-nuoc').onclick = () => datNuocNoi(!nuocNoi);

  $('#chip-cho').onclick = () => {
    showCho = !showCho;
    $('#chip-cho').classList.toggle('bat', showCho);
    veCho();
    noi(showCho ? 'Chợ nổi đây. Bấm vô một chợ để ta chỉ đường. Mua gì thì mua, đừng mua lục bình.' : CHAO);
  };

  function sauKhiDoiChot(lv) {
    tinhCanhChot();
    veChot();
    if (diemA && diemB) { chiDuong(); return; }
    ghiLink();
    if (lv) noi(lv);
  }
  function themChot(ll, imLang) {
    if (chot.length >= 20) return noi('20 chốt rồi. Khúc này cần thủ đông quá, ta đề nghị đổi sông.');
    chot.push({ lat: ll.lat, lng: ll.lng });
    if (imLang) return veChot();
    sauKhiDoiChot(`Đã cắm phao 3D chốt thứ ${chot.length}. Ta sẽ né trong vòng ${BAN_KINH_CHOT} m. Bấm vô chốt để gỡ.`);
  }
  function goChot(j) {
    chot.splice(j, 1);
    sauKhiDoiChot(chot.length ? `Gỡ rồi. Còn ${chot.length} chốt.` : 'Hết chốt. Sông sạch.');
  }
  $('#chip-chot').onclick = () => {
    baoChot = !baoChot;
    $('#chip-chot').classList.toggle('bat', baoChot);
    veChot();
    noi(baoChot
      ? 'Thấy cần thủ, lưới, đáy ở đâu thì chấm vô đó. Ta cắm phao 3D và tìm đường vòng. Chia sẻ link thì chốt đi theo.'
      : chot.length ? `Đã báo ${chot.length} chốt. Giờ chấm điểm đi, điểm đến như thường.` : CHAO);
  };

  function datTrieu(bat, imLang) {
    trieuCuong = bat;
    $('#chip-trieu').classList.toggle('bat', bat);
    $('#chip-trieu').textContent = bat ? '🚧 Triều cường: cống đóng' : '🚧 Triều cường';
    camap3D.setSluiceClosed(bat);
    veCong();
    if (imLang) return;
    if (dangQue) return veQue();
    if (diemA && diemB) return chiDuong();
    ghiLink();
    if (bat) {
      const b = new maplibregl.LngLatBounds();
      CONG.forEach(c => c.pts.forEach(([la, lo]) => b.extend([lo, la])));
      map.fitBounds(b, { padding: lePad(), maxZoom: 13.5, pitch: 58, duration: 1100 });
    }
    noi(bat
      ? `Triều cường lên. ${CONG.length} cống ngăn triều 3D đã hạ cửa: ${tenCong(CONG.map((_, j) => j))}. Đường nào qua cống thì ta tìm đường vòng.`
      : 'Triều xuống, cửa cống 3D mở lên rồi. Cá đi như thường.');
  }
  $('#chip-trieu').onclick = () => { if (G) datTrieu(!trieuCuong); };

  // 3D Landmarks Showcase Chip
  $('#chip-lm').onclick = () => {
    dangLM = !dangLM;
    $('#chip-lm').classList.toggle('bat', dangLM);
    if (!dangLM) {
      if (!kq && !dangQue) $('#ket-qua').innerHTML = '';
      noi(CHAO);
      return;
    }
    dangQue = false;
    $('#ket-qua').innerHTML = `
      <div class="tom-tat">
        <div class="tg">Công trình 3D <span class="km">(${LANDMARKS_3D.length} địa danh)</span></div>
        <div class="phu">Bấm vô một địa danh để camera bay 3D tới ngắm trực tiếp</div>
      </div>
      <div class="lm-grid">${LANDMARKS_3D.map((lm, i) => `
        <button type="button" class="lm-card" data-i="${i}">
          <b>🏛️ ${esc(lm.name)}</b>
          <small>${esc(lm.sub)}</small>
        </button>`).join('')}
      </div>`;
    $('#ket-qua').querySelectorAll('.lm-card').forEach(btn => {
      btn.onclick = () => flyToLandmark(LANDMARKS_3D[+btn.dataset.i]);
    });
    noi('6 công trình 3D biểu tượng ven sông TP.HCM & Miền Tây. Chọn một chỗ để ta bay tới.');
    const cuon = $('.cuon');
    cuon.scrollTop = $('#ket-qua').offsetTop - cuon.offsetTop;
  };

  $('#chip-lb').onclick = () => noi('Lục bình trôi nhanh quá, ta dựng 3D không kịp. Gặp thì né, đi sát bờ.');
  $('#chip-xang').onclick = () => noi('Cá không đổ xăng. Ghe máy thì ghé chợ nổi hỏi bà con.');
  $('#chip-ket').onclick = () => noi('Kẹt xe trên sông: 0 chỗ. Kẹt lục bình: chưa đếm.');

  // Về quê ăn Tết
  const MUNG_1 = new Date(2027, 1, 6);
  function veQue() {
    if (!G) return;
    const tu = diemA ? [tenA, diemA.lat, diemA.lng] : THANH_PHO[0];
    const a = nutGanNhat(tu[1], tu[2]);
    if (!a || a.d > gioiHan()) return noi('Điểm đi xa sông quá. Chấm lại điểm đi gần sông giùm ta.');
    const gocPt = { lat: tu[1], lng: tu[2] }, tenGoc = tu[0];
    if (diemB) datLai(); else xoaTuyen();
    diemA = gocPt; tenA = tenGoc; $('#o-tu').value = tenGoc; veGhim();
    dangQue = true; dangLM = false; $('#chip-lm').classList.remove('bat');
    const { dist } = dijkstra(a.i, -1, chot.length ? canhChot : null, chanCong());
    const ngay = Math.ceil((MUNG_1 - new Date()) / 864e5);
    const tenChe = CHE_DO.find(c => c[2] === toc)[1].toLowerCase();
    const hang = THANH_PHO.filter(d => d[0] !== tenGoc).map(([t, la, lo]) => {
      const b = nutGanNhat(la, lo);
      return { t, la, lo, m: b && b.d <= gioiHan() ? dist[b.i] : Infinity };
    }).filter(h => isFinite(h.m) && h.m > 2000).sort((x, y) => x.m - y.m);
    const ngayDi = h => new Date(MUNG_1 - h.m / toc * 36e5);
    const fmt = d => d.getDate() + '/' + (d.getMonth() + 1);
    $('#ket-qua').innerHTML = `
      <div class="tom-tat">
        <div class="tg">Về quê ăn Tết <span class="km">bằng đường sông</span></div>
        <div class="phu">Từ ${esc(tenGoc)} · mùng 1 Tết là 6/2/2027${ngay > 0 ? `, còn ${ngay} ngày` : ''} · theo ${esc(tenChe)}${trieuCuong ? ' · cống ngăn triều đóng' : ''}</div>
      </div>
      <table class="que">${hang.map((h, i) => {
        const d = ngayDi(h), tre = d < new Date();
        return `<tr data-i="${i}"><td>${esc(h.t)}<small>${km(h.m)}</small></td><td>${gio(h.m / toc)}</td><td class="${tre ? 'tre' : ''}">${tre ? 'Trễ rồi.<small>Ăn Tết năm sau</small>' : 'Đi trước ' + fmt(d) + '<small>để kịp mùng 1</small>'}</td></tr>`;
      }).join('')}</table>`;
    $('#ket-qua').querySelectorAll('tr').forEach(tr => {
      tr.onclick = () => { const h = hang[+tr.dataset.i]; datDiem('B', { lat: h.la, lng: h.lo }, h.t); };
    });
    const xa = hang[hang.length - 1];
    noi(xa ? `Về ${xa.t} thì ${tenChe} mất ${gio(xa.m / toc)}, phải đi trước ${fmt(ngayDi(xa))}. Bấm vô một tỉnh để ta vẽ đường 3D.` : 'Từ đây không về được tỉnh nào bằng đường sông. Ăn Tết tại chỗ.');
    map.fitBounds([[104.5, 8.7], [106.95, 11.05]], { padding: lePad(), pitch: is3D ? 45 : 0 });
    const cuon = $('.cuon');
    cuon.scrollTop = $('#ket-qua').offsetTop - cuon.offsetTop;
  }
  $('#chip-tet').onclick = veQue;

  // -------------------------------------------------------------------------
  // Travel Modes
  // -------------------------------------------------------------------------
  $('#che-do').innerHTML = CHE_DO.map(([i, t, v]) => `<button type="button" title="${t}" class="${v ? '' : 'khong'}"><span class="i">${i}</span><span class="t">${t}</span></button>`).join('');
  const nutCheDo = [...$('#che-do').children];
  function capNhatCheDo() {
    nutCheDo.forEach((b, i) => {
      const [, ten, v] = CHE_DO[i];
      b.classList.toggle('chon', v === toc);
      b.querySelector('.t').textContent = kq ? (v ? gio(kq.dai / v) : 'Không hỗ trợ') : ten;
    });
    const e = $('#tg-lon');
    if (e && kq) e.textContent = gio(kq.dai / toc);
    const sp = $('#nav-speed');
    if (sp) sp.textContent = Math.round(toc / 1000);
  }
  nutCheDo.forEach((b, i) => {
    b.onclick = () => {
      const [, ten, v] = CHE_DO[i];
      if (!v) return noi('Xe máy: caMap không hỗ trợ. Ta là vua dưới nước, không phải vua đường bộ.');
      toc = v;
      capNhatCheDo();
      if (dangQue) return veQue();
      if (kq) noi(`${ten}: ${gio(kq.dai / toc)}. ${v === 2000 ? 'Cá bơi chậm nhưng chắc.' : v === 5000 ? 'Chèo đều tay, mỏi thì ghé chợ nổi.' : 'Ghe máy nhanh, nhớ né lục bình.'}`);
    };
  });

  // -------------------------------------------------------------------------
  // Routing & 3D Navigation
  // -------------------------------------------------------------------------
  function xoaTuyen() {
    if (hoat) { cancelAnimationFrame(hoat); hoat = 0; }
    if (dashAnim) { cancelAnimationFrame(dashAnim); dashAnim = 0; }
    camap3D.hideShark();
    kq = null; theo = false; dangQue = false; dangLM = false;
    $('#chip-lm').classList.remove('bat');
    $('#nav-hud').hidden = true;
    $('#ket-qua').innerHTML = '';
    syncRouteSource();
    capNhatCheDo();
  }

  function datLai() {
    xoaTuyen();
    diemA = diemB = null; tenA = tenB = '';
    $('#o-tu').value = $('#o-den').value = '';
    veGhim();
    ghiLink();
    noi(CHAO);
  }

  function datDiem(loai, ll, ten) {
    if (loai === 'A') { diemA = { lat: ll.lat, lng: ll.lng }; tenA = ten; $('#o-tu').value = ten; }
    else { diemB = { lat: ll.lat, lng: ll.lng }; tenB = ten; $('#o-den').value = ten; }
    veGhim();
    if (diemA && diemB) { noi('Để ta coi con nước…'); setTimeout(chiDuong, 30); }
    else noi(diemA ? 'Rồi. Giờ chọn điểm đến, gõ tên hoặc chấm trên bản đồ.' : 'Rồi. Giờ chọn điểm đi.');
  }

  function cham(ll) {
    if (!G) return;
    if (diemA && diemB) datLai();
    datDiem(diemA ? 'B' : 'A', ll, tenGan(ll));
  }
  map.on('click', ev => {
    if (baoChot) themChot(ev.lngLat);
    else cham(ev.lngLat);
  });

  function chiDuong() {
    xoaTuyen();
    const maxR = gioiHan();
    const a = snapToEdge(diemA.lat, diemA.lng, maxR), b = snapToEdge(diemB.lat, diemB.lng, maxR);
    if (!a || !b || a.d > maxR || b.d > maxR) {
      const xa = Math.max(a ? a.d : Infinity, b ? b.d : Infinity);
      noi(isFinite(xa) ? `Điểm này cách sông ${km(xa)}. Đoạn đó caMap không phục vụ. Bạn tự lội.` : 'Chỗ này không có sông. Ta không tới được, ta là vua dưới nước.');
      return;
    }
    const kMo = timDuongSnap(a, b);
    if (!kMo) { noi('Không có đường sông nào nối hai điểm này. Ta đề nghị chờ mùa nước nổi.'); return; }
    const congMo = congTren(kMo);
    const k0 = trieuCuong && congMo.length ? timDuongSnap(a, b, null, canhCong) : kMo;
    if (!k0) {
      ghiLink();
      const bnd = new maplibregl.LngLatBounds([diemA.lng, diemA.lat], [diemA.lng, diemA.lat]);
      bnd.extend([diemB.lng, diemB.lat]);
      congMo.forEach(j => CONG[j].pts.forEach(([la, lo]) => bnd.extend([lo, la])));
      map.fitBounds(bnd, { padding: lePad(), pitch: is3D ? 55 : 0 });
      noi(`Triều cường, cống ${tenCong(congMo)} đang đóng. Không có đường vòng. Chờ triều xuống rồi đi, cá cũng phải chờ.`);
      return;
    }
    const k = chot.length ? timDuongSnap(a, b, canhChot, chanCong()) : k0;
    const quaChot = kk => chot.filter((_, j) => kk.canh.some(([ei]) => chotCanh[j].has(ei))).length;
    const chotThang = chot.length ? quaChot(k0) : 0, chotCon = chot.length ? quaChot(k) : 0;

    const pts = [], buoc = [];
    for (const seg of k.canh) {
      const [ei, tu, , customPts, customLen] = seg;
      const e = G.e[ei];
      let h = customPts ? customPts.slice() : giaiHinh(G.g[e[4]]);
      if (!customPts && e[0] !== tu) h = h.slice().reverse();
      const lenM = customLen != null ? customLen : e[2];
      const dau = pts.length ? pts.length - 1 : 0;
      if (pts.length) h = h.slice(1);
      pts.push(...h);
      const ten = G.t[e[3]];
      if (buoc.length && buoc[buoc.length - 1].ten === ten) buoc[buoc.length - 1].m += lenM;
      else buoc.push({ ten, m: lenM, i: dau });
    }
    const gop = [];
    for (const s of buoc) {
      if (s.m < 300 && gop.length) gop[gop.length - 1].m += s.m;
      else gop.push({ ...s });
    }

    // Cumulative distances along pts for turn-by-turn HUD
    const dd = [0];
    for (let i = 1; i < pts.length; i++) dd.push(dd[i - 1] + distLngLat(pts[i - 1], pts[i]));
    gop.forEach(s => { s.s = dd[s.i] || 0; });

    const congVong = trieuCuong ? congMo : [], congQua = congTren(k);
    kq = { dai: k.dai, pts, dd, gop, chotThang, chotCon, vong: k.dai - k0.dai, congVong, congQua };

    syncRouteSource();
    veGhim();
    veKetQua();
    capNhatCheDo();

    const bnd = new maplibregl.LngLatBounds(pts[0], pts[0]);
    for (const p of pts) bnd.extend(p);
    map.fitBounds(bnd, { padding: lePad(), pitch: is3D ? 52 : 0, duration: 900 });

    boi(pts, dd);
    ghiLink();

    const loi = chotThang ? (chotCon === 0 ? `Né được ${chotThang} chốt cần thủ, đi vòng thêm ${km(Math.max(0, k.dai - k0.dai))}. Không ai thấy cá.`
        : chotCon < chotThang ? `Né được ${chotThang - chotCon} chốt. Còn ${chotCon} chốt không có đường vòng, bơi lẹ qua.`
        : `Đường này phải đi ngang ${chotCon} chốt, không có đường vòng. Bơi lẹ, đừng ngó mồi.`)
      : congVong.length ? `Triều cường, cống ${tenCong(congVong)} đóng. Ta đi vòng thêm ${km(Math.max(0, k0.dai - kMo.dai))}. Hai bên cống nước chênh cả 2 m, cá nhảy không nổi.`
      : congQua.length ? `Đường này qua cống ngăn triều ${tenCong(congQua)}. Ta đang tính cống mở. Triều cường thì cống đóng: bấm 🚧 Triều cường để coi đường vòng.`
      : k.dai > 100000 ? `Đường xa ${km(k.dai)}. Cá bơi mất ${gio(k.dai / 2000)}. Ta khuyên đi ghe.`
      : k.canh.length > 40 ? 'Đường này nhiều kênh nhỏ. Hỏi thăm bà con hai bên bờ cho chắc.'
      : 'Đường 3D đây. Không kẹt xe, không đèn đỏ. Bấm Bắt đầu để ta dẫn đường góc nhìn 3D như GOFA.';
    const xaNhat = Math.max(a.d, b.d);
    noi(xaNhat > 3000 ? `Mùa nước nổi nên ta cho bạn lội ${km(xaNhat)} ra sông. ` + loi : loi);
  }

  function veKetQua() {
    const { dai, pts, gop } = kq;
    const dong = gop.map((s, i) => {
      let ic, cls = '', txt, kIcon = 'thang';
      if (i === 0) {
        ic = IC.song; cls = 'nuoc'; kIcon = 'song';
        txt = s.ten === LOI ? 'Xuống nước, tự lội qua bờ' : `Xuống nước, bơi theo <b>${esc(s.ten)}</b>`;
      } else if (s.ten === LOI) {
        ic = IC.song; cls = 'nuoc'; kIcon = 'song'; txt = 'Tự lội qua bờ. Cá cũng vậy';
      } else {
        const d = goc(pts, s.i), vo = s.ten.includes('không tên');
        const [k, dt] = Math.abs(d) < 25 ? ['thang', vo ? 'Đi thẳng vô' : 'Bơi thẳng vào']
          : Math.abs(d) > 150 ? ['quay', 'Quay đầu vào']
          : d > 0 ? ['phai', vo ? 'Quẹo phải vô' : 'Rẽ phải vào'] : ['trai', vo ? 'Quẹo trái vô' : 'Rẽ trái vào'];
        ic = IC[k]; kIcon = k; txt = `${dt} <b>${esc(s.ten)}</b>`;
      }
      s.kIcon = kIcon;
      const lb = s.m > 10000 && s.ten !== LOI ? '<div class="lb">🌿 Khúc dài, coi chừng lục bình. Đi sát bờ.</div>' : '';
      return `<li><span class="ic ${cls}">${ic}</span><div class="nd"><div>${txt}</div><div class="kc">${km(s.m)}</div>${lb}</div></li>`;
    }).join('') + `<li><span class="ic do">${IC.toi}</span><div class="nd"><div><b>${esc(tenB)}</b></div><div class="kc">Tới nơi. Lên bờ cẩn thận.</div></div></li>`;

    $('#ket-qua').innerHTML = `
      <div class="tom-tat">
        <div class="tg"><span id="tg-lon"></span> <span class="km">(${km(dai)})</span></div>
        <div class="phu">${kq.chotThang ? (kq.chotCon ? `Đi ngang ${kq.chotCon} chốt cần thủ` : `Né ${kq.chotThang} chốt cần thủ`) : kq.congVong.length ? `Vòng qua ${kq.congVong.length} cống đang đóng` : kq.congQua.length ? `Qua cống ${esc(tenCong(kq.congQua))}` : 'Tuyến nhanh nhất'} · ${Math.max(0, gop.length - 1)} lần quẹo · 0 đèn đỏ</div>
        <div class="hang-nut">
          <button class="nut chinh" id="bat-dau" type="button"><svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l7 19-7-4-7 4z"/></svg><span>Bắt đầu 3D</span></button>
          <button class="nut" id="chia-se" type="button"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V3M7 8l5-5 5 5M5 13v7h14v-7"/></svg>Chia sẻ</button>
          <button class="nut" id="lai" type="button">Chấm lại</button>
        </div>
      </div>
      <div class="tieu-de">Lộ trình từ ${esc(tenA)}</div>
      <ol class="buoc">${dong}</ol>`;

    $('#lai').onclick = datLai;
    $('#bat-dau').onclick = batDau;
    $('#chia-se').onclick = () => {
      const xong = () => noi('Đã chép link. Gửi cho người ở bên kia sông.');
      const tay = () => noi('Link đây, chép tay giùm ta: ' + location.href);
      if (navigator.share && hep()) navigator.share({ title: 'caMap 3D', text: `Lộ trình đường sông ${km(dai)}`, url: location.href }).catch(() => {});
      else if (navigator.clipboard) navigator.clipboard.writeText(location.href).then(xong, tay);
      else tay();
    };
  }

  function dungDanDuong() {
    if (!theo) return;
    theo = false;
    $('#nav-hud').hidden = true;
    $('.chips').hidden = false;
    const span = $('#bat-dau span');
    if (span) span.textContent = 'Bắt đầu 3D';
    if (kq) {
      boi(kq.pts, kq.dd);
      const bnd = new maplibregl.LngLatBounds(kq.pts[0], kq.pts[0]);
      for (const p of kq.pts) bnd.extend(p);
      map.fitBounds(bnd, { padding: lePad(), pitch: is3D ? 52 : 0, duration: 800 });
    }
    noi('Dừng dẫn đường. Lên bờ nghỉ chút.');
  }

  function batDau() {
    if (!kq) return;
    if (theo) return dungDanDuong();
    theo = true;
    is3D = true;
    $('#nut-3d').classList.add('bat');
    $('#nut-3d').textContent = '3D';
    const span = $('#bat-dau span');
    if (span) span.textContent = 'Dừng';
    $('#nav-hud').hidden = false;
    $('.chips').hidden = true;
    $('#nav-speed').textContent = Math.round(toc / 1000);
    if (hep()) $('#panel').classList.add('thu-gon');
    const brg = kq.pts.length > 1 ? huong(kq.pts[0], kq.pts[Math.min(kq.pts.length - 1, 3)]) : 0;
    map.jumpTo({
      center: kq.pts[0],
      zoom: 15.3,
      pitch: 64,
      bearing: brg,
      padding: { top: 200, bottom: 20, left: hep() ? 0 : 380, right: 0 },
    });
    boi(kq.pts, kq.dd, 75000);
    noi('Xuống nước. Chế độ bám đuôi 3D bật rồi, ta bơi trước bạn theo sau.');
  }
  $('#nav-stop').onclick = dungDanDuong;

  map.on('dragstart', () => {
    if (!theo) return;
    theo = false;
    $('#nav-hud').hidden = true;
    $('.chips').hidden = false;
    const span = $('#bat-dau span');
    if (span) span.textContent = 'Bắt đầu 3D';
  });

  // 3D Shark Swimming Animation + GOFA-style Live Navigation Camera & HUD Update
  function boi(pts, dd, tg) {
    if (hoat) cancelAnimationFrame(hoat);
    const tong = dd[dd.length - 1];
    if (!tong || pts.length < 2) return;
    const thoiGian = tg || Math.min(16000, Math.max(5000, tong / 18));
    let t0 = 0, smoothBearing = huong(pts[0], pts[1]), lastHudUpdate = 0;

    const buoc = t => {
      if (!t0) t0 = t;
      const s = (((t - t0) % thoiGian) / thoiGian) * tong;
      let i = 1;
      while (i < dd.length - 1 && dd[i] < s) i++;
      const f = (s - dd[i - 1]) / Math.max(1e-3, dd[i] - dd[i - 1]);
      const p1 = pts[i - 1], p2 = pts[i];
      const lng = p1[0] + (p2[0] - p1[0]) * f;
      const lat = p1[1] + (p2[1] - p1[1]) * f;

      // Compute exact Three.js Y-rotation (+X East, +Z South, shark faces +Z)
      const loc1 = camap3D.lngLatToLocal(p1[0], p1[1], 0);
      const loc2 = camap3D.lngLatToLocal(p2[0], p2[1], 0);
      const dx = loc2.x - loc1.x, dz = loc2.z - loc1.z;
      const theta = Math.atan2(dx, dz);
      camap3D.setShark(lng, lat, theta);

      if (theo) {
        const targetBearing = Math.atan2(dx, -dz) * 180 / Math.PI;
        let diff = ((targetBearing - smoothBearing + 540) % 360) - 180;
        smoothBearing += diff * 0.08;
        map.jumpTo({
          center: [lng, lat],
          bearing: smoothBearing,
          pitch: 64,
          padding: { top: 200, bottom: 20, left: hep() ? 0 : 380, right: 0 },
        });

        // Update GOFA-style HUD every ~180ms
        if (t - lastHudUpdate > 180 && kq) {
          lastHudUpdate = t;
          const remTotal = Math.max(0, tong - s);
          const nextStep = kq.gop.find(st => st.s > s + 20) || null;
          if (nextStep) {
            $('#nav-turn-ic').innerHTML = IC[nextStep.kIcon] || IC.thang;
            $('#nav-dist').textContent = km(Math.max(10, nextStep.s - s));
            $('#nav-street').textContent = nextStep.ten;
          } else {
            $('#nav-turn-ic').innerHTML = IC.toi;
            $('#nav-dist').textContent = km(remTotal);
            $('#nav-street').textContent = tenB || 'Điểm đến';
          }
          $('#nav-meta').textContent = `Còn ${km(remTotal)} · ~${gio(remTotal / toc)}`;

          // Nearest upcoming hazard (cống ngăn triều / chốt cần thủ within 800m)
          let nearHazard = null, minHd = 800;
          for (const c of chot) {
            const d = distLngLat([lng, lat], [c.lng, c.lat]);
            if (d < minHd) { minHd = d; nearHazard = { ic: '🎣', d }; }
          }
          for (const g of CONG) {
            const la = g.pts[0][0], lo = g.pts[0][1];
            const d = distLngLat([lng, lat], [lo, la]);
            if (d < minHd) { minHd = d; nearHazard = { ic: '🚧', d }; }
          }
          const hz = $('#nav-hazard');
          if (nearHazard) {
            hz.hidden = false;
            hz.querySelector('b').textContent = nearHazard.ic;
            hz.querySelector('small').textContent = Math.round(nearHazard.d) + 'm';
          } else {
            hz.hidden = true;
          }
        }
      }
      hoat = requestAnimationFrame(buoc);
    };
    hoat = requestAnimationFrame(buoc);
  }

  // -------------------------------------------------------------------------
  // Right 3D Control Dock (3D/2D, Day/Night, Compass, Geolocation, Zoom)
  // -------------------------------------------------------------------------
  function toggle3D(force) {
    is3D = typeof force === 'boolean' ? force : !is3D;
    $('#nut-3d').classList.toggle('bat', is3D);
    $('#nut-3d').textContent = is3D ? '3D' : '2D';
    map.easeTo({ pitch: is3D ? 55 : 0, bearing: is3D ? map.getBearing() : 0, duration: 600 });
    noi(is3D ? 'Góc nhìn 3D đã bật. Nhà cửa, cầu và cống ngăn triều nổi khối hết rồi.' : 'Đã chuyển về bản đồ 2D phẳng.');
  }
  $('#nut-3d').onclick = () => toggle3D();

  $('#nut-theme').onclick = () => {
    isDark = !isDark;
    document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
    $('#nut-theme').textContent = isDark ? '☀️' : '🌙';
    $('#nut-theme').title = isDark ? 'Chế độ ban ngày' : 'Chế độ ban đêm';
    map.setStyle(isDark ? STYLE_NIGHT : STYLE_DAY);
    noi(isDark ? 'Chế độ ban đêm bật rồi. Sông tối, đèn cầu và tòa nhà phát sáng như GOFA Night Mode.' : 'Trời sáng rồi. Dễ thấy lục bình hơn.');
  };

  map.on('rotate', () => {
    const el = $('#compass-svg');
    if (el) el.style.transform = `rotate(${-map.getBearing()}deg)`;
  });
  $('#nut-la-ban').onclick = () => map.easeTo({ bearing: 0, pitch: is3D ? 50 : 0, duration: 500 });
  $('#zoom-vao').onclick = () => map.zoomIn({ duration: 250 });
  $('#zoom-ra').onclick = () => map.zoomOut({ duration: 250 });

  $('#dinh-vi').onclick = () => {
    if (!navigator.geolocation) return noi('Máy bạn không cho biết bạn ở đâu. Ta cũng không hỏi.');
    noi('Để ta dò sóng…');
    navigator.geolocation.getCurrentPosition(p => {
      const ll = { lat: p.coords.latitude, lng: p.coords.longitude };
      map.flyTo({ center: [ll.lng, ll.lat], zoom: 13.5, pitch: is3D ? 55 : 0 });
      if (diemA && diemB) datLai();
      datDiem('A', ll, 'Vị trí của bạn');
    }, () => noi('Bạn không cho ta biết bạn ở đâu. Cũng được, cá cũng có quyền riêng tư.'));
  };

  // Mobile sheet collapse toggle
  $('#tay-nam-btn').onclick = () => $('#panel').classList.toggle('thu-gon');

  // -------------------------------------------------------------------------
  // Search Autocomplete (Local + Photon OSM)
  // -------------------------------------------------------------------------
  function timDiaDanh(s) {
    const k = boDau(s);
    if (!k) return null;
    return DIA_DANH.find(d => boDau(d[0]) === k) || DIA_DANH.find(d => boDau(d[0]).includes(k)) || null;
  }
  const goiY = $('#goi-y');
  let oDang = null, hangGY = [], chonGY = -1, henGY = 0, lanGY = 0;

  function veGoiY(dangDo) {
    if (!oDang || (!hangGY.length && !dangDo)) { goiY.hidden = true; return; }
    goiY.style.top = (oDang.offsetTop + oDang.offsetHeight + 4) + 'px';
    goiY.innerHTML = hangGY.map((h, i) => `<button type="button" class="gy${i === chonGY ? ' chon' : ''}" data-i="${i}"><span class="gy-ic">${h.ic}</span><span><b>${esc(h.ten)}</b>${h.phu ? `<small>${esc(h.phu)}</small>` : ''}</span></button>`).join('')
      + (dangDo ? '<div class="gy-cuoi">Thủy Vương đang dò…</div>' : hangGY.some(h => h.osm) ? '<div class="gy-cuoi">Địa chỉ từ OpenStreetMap (Photon)</div>' : '');
    goiY.hidden = false;
  }
  function anGoiY() { hangGY = []; chonGY = -1; lanGY++; clearTimeout(henGY); goiY.hidden = true; }
  function chonGoiY(i) {
    const h = hangGY[i], o = oDang;
    if (!h || !o) return;
    anGoiY();
    o.blur();
    datDiem(o.id === 'o-tu' ? 'A' : 'B', { lat: h.lat, lng: h.lon }, h.ten);
    if (!(diemA && diemB)) map.flyTo({ center: [h.lon, h.lat], zoom: Math.max(map.getZoom(), 13), pitch: is3D ? 55 : 0 });
  }
  goiY.addEventListener('mousedown', e => {
    const b = e.target.closest('.gy');
    if (b) { e.preventDefault(); chonGoiY(+b.dataset.i); }
  });

  const TEN_LOAI = { city: 'Thành phố', town: 'Thị trấn', village: 'Làng', hamlet: 'Ấp', suburb: 'Khu vực', river: 'Đường thủy', canal: 'Kênh', stream: 'Rạch', marketplace: 'Chợ' };
  async function doPhoton(q, lan) {
    try {
      const u = 'https://photon.komoot.io/api/?' + new URLSearchParams({ q, limit: 7, lang: 'default', lat: 10.2, lon: 105.8, bbox: '104.4,8.4,107.3,11.4' });
      const j = await (await fetch(u)).json();
      if (lan !== lanGY) return;
      const da = new Set(hangGY.map(h => boDau(h.ten)));
      for (const f of j.features || []) {
        const p = f.properties, [lon, lat] = f.geometry.coordinates;
        const ten = p.name || [p.housenumber, p.street].filter(Boolean).join(' ');
        if (!ten || da.has(boDau(ten))) continue;
        da.add(boDau(ten));
        const phu = [TEN_LOAI[p.osm_value], p.street && p.name ? p.street : '', p.district, p.city || p.county, p.state].filter((x, i, a) => x && x !== ten && a.indexOf(x) === i).join(', ');
        hangGY.push({ ten, phu, lat, lon, osm: true, ic: p.osm_key === 'waterway' ? '🌊' : p.osm_key === 'place' || p.osm_key === 'boundary' ? '📍' : '🏠' });
      }
      veGoiY(false);
      if (!hangGY.length) noi(`Ta dò không ra "${q}". Gõ thêm tên xã, huyện, hoặc chấm trên bản đồ.`);
    } catch {
      if (lan === lanGY) { veGoiY(false); noi('Mạng chập chờn, ta dò không được. Chấm trên bản đồ giùm ta.'); }
    }
  }

  [['#o-tu', 'A'], ['#o-den', 'B']].forEach(([id, loai]) => {
    const o = $(id);
    o.addEventListener('focus', () => { oDang = o; });
    o.addEventListener('input', () => {
      oDang = o; lanGY++; clearTimeout(henGY); chonGY = -1;
      const v = o.value.trim();
      if (!G || !v) { anGoiY(); return; }
      const k = boDau(v);
      hangGY = DIA_DANH.filter(d => boDau(d[0]).includes(k)).slice(0, 4).map(d => ({
        ten: d[0], phu: d[0].startsWith('Chợ nổi') ? 'Chợ nổi' : 'Thành phố',
        lat: d[1], lon: d[2], ic: d[0].startsWith('Chợ nổi') ? '🛶' : '🏙️',
      }));
      if (v.length >= 3) { const lan = lanGY; veGoiY(true); henGY = setTimeout(() => doPhoton(v, lan), 350); }
      else veGoiY(false);
    });
    o.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (!hangGY.length) return;
        e.preventDefault();
        chonGY = (chonGY + (e.key === 'ArrowDown' ? 1 : hangGY.length - 1) + (chonGY < 0 && e.key === 'ArrowUp' ? 1 : 0)) % hangGY.length;
        veGoiY(false);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (hangGY.length) chonGoiY(Math.max(0, chonGY));
        else { const d = timDiaDanh(o.value); if (d) { o.blur(); datDiem(loai, { lat: d[1], lng: d[2] }, d[0]); } }
      } else if (e.key === 'Escape') { anGoiY(); o.blur(); }
    });
    o.addEventListener('blur', () => setTimeout(() => {
      if (document.activeElement !== o) {
        if (oDang === o) anGoiY();
        if (!o.value.trim() || o.value !== (loai === 'A' ? tenA : tenB)) o.value = loai === 'A' ? tenA : tenB;
      }
    }, 150));
  });

  $('#doi').onclick = () => {
    [diemA, diemB] = [diemB, diemA];
    [tenA, tenB] = [tenB, tenA];
    $('#o-tu').value = tenA;
    $('#o-den').value = tenB;
    veGhim();
    if (diemA && diemB) chiDuong();
  };

  // -------------------------------------------------------------------------
  // URL Hash Sync
  // -------------------------------------------------------------------------
  const toaDo = p => p.lat.toFixed(5) + ',' + p.lng.toFixed(5);
  function ghiLink() {
    const h = [];
    if (diemA && diemB && kq) h.push('tu=' + toaDo(diemA), 'den=' + toaDo(diemB));
    if (nuocNoi) h.push('nuoc=noi');
    if (trieuCuong) h.push('trieu=cuong');
    if (chot.length) h.push('chot=' + chot.map(toaDo).join('_'));
    history.replaceState(null, '', h.length ? '#' + h.join('&') : location.pathname + location.search);
  }
  function docLink() {
    const q = new URLSearchParams(location.hash.slice(1));
    const doc = k => {
      const v = (q.get(k) || '').split(',').map(Number);
      return v.length === 2 && v.every(isFinite) ? { lat: v[0], lng: v[1] } : null;
    };
    const a = doc('tu'), b = doc('den');
    if (q.get('nuoc') === 'noi') datNuocNoi(true);
    if (q.get('trieu') === 'cuong') datTrieu(true, true);
    for (const v of (q.get('chot') || '').split('_')) {
      const c = v.split(',').map(Number);
      if (c.length === 2 && c.every(isFinite)) themChot({ lat: c[0], lng: c[1] }, true);
    }
    if (chot.length) tinhCanhChot();
    if (a && b) { datDiem('A', a, tenGan(a)); datDiem('B', b, tenGan(b)); }
    else if (q.has('que')) veQue();
  }

  // -------------------------------------------------------------------------
  // Load river.json & Boot
  // -------------------------------------------------------------------------
  fetch('river.json')
    .then(r => r.json())
    .then(data => {
      G = data;
      adj = Array.from({ length: G.n.length }, () => []);
      const features = [];
      let tongM = 0;

      G.e.forEach((e, i) => {
        adj[e[0]].push(i);
        adj[e[1]].push(i);
        const ten = G.t[e[3]];
        if (ten === LOI) return;
        tongM += e[2];
        const chinh = /^(Sông|sông)/.test(ten) && !ten.includes('không tên') ? 1 : 0;
        features.push({
          type: 'Feature',
          properties: { m: chinh },
          geometry: { type: 'LineString', coordinates: giaiHinh(G.g[e[4]]) },
        });
      });

      riverGeoJSON = { type: 'FeatureCollection', features };
      const rSrc = map.getSource('rivers-src');
      if (rSrc) rSrc.setData(riverGeoJSON);

      dungLuoi();
      tinhCanhCong();
      veCong();
      veLandmarksMarkers();

      $('#chi-so').innerHTML = `<span><b>${Math.round(tongM / 1000).toLocaleString('vi-VN')} km</b> sông kênh</span><span><b>6</b> công trình 3D</span><span><b>0</b> đèn đỏ</span><span><b>1</b> Thủy Vương</span>`;
      const loader = $('#dang-tai');
      if (loader) loader.remove();
      docLink();
    })
    .catch(() => {
      const loader = $('#dang-tai');
      if (loader) loader.textContent = 'Không tải được river.json. Hãy mở bằng server (vd: python3 -m http.server 8732).';
    });
})();
