import type { Landmark3D, PlaceItem, SluiceGate, TravelMode } from '@/types/domain';

export const SELF_SWIM_LABEL = 'đoạn cá tự lội';
export const COORD_SCALE = 1e5;

export const STYLE_DAY = 'https://tiles.openfreemap.org/styles/liberty';
export const STYLE_NIGHT = 'https://tiles.openfreemap.org/styles/dark';

export const DEFAULT_GREETING =
  'Chọn điểm đi và điểm đến trên sông, hoặc tìm địa danh. Đường thủy thôi nha, đường bộ ta không rành.';

export const CHOT_RADIUS_METERS = 250;
export const SLUICE_RADIUS_METERS = 60;
export const TET_MUNG_1 = new Date(2027, 1, 6);

export const CITIES: readonly PlaceItem[] = [
  { id: 'city-hcm', name: 'TP.HCM', subtitle: 'Thành phố trực thuộc Trung ương', kind: 'city', lat: 10.776, lng: 106.700 },
  { id: 'city-ct', name: 'Cần Thơ', subtitle: 'Thành phố · Tây Đô', kind: 'city', lat: 10.034, lng: 105.788 },
  { id: 'city-mt', name: 'Mỹ Tho', subtitle: 'Tiền Giang · Sông Tiền', kind: 'city', lat: 10.360, lng: 106.365 },
  { id: 'city-lx', name: 'Long Xuyên', subtitle: 'An Giang · Sông Hậu', kind: 'city', lat: 10.386, lng: 105.435 },
  { id: 'city-cd', name: 'Châu Đốc', subtitle: 'An Giang · Ngã ba sông', kind: 'city', lat: 10.705, lng: 105.117 },
  { id: 'city-cm', name: 'Cà Mau', subtitle: 'Cà Mau · Đất Mũi', kind: 'city', lat: 9.177, lng: 105.150 },
  { id: 'city-rg', name: 'Rạch Giá', subtitle: 'Kiên Giang · Ven biển Tây', kind: 'city', lat: 10.012, lng: 105.081 },
  { id: 'city-vl', name: 'Vĩnh Long', subtitle: 'Vĩnh Long · Cổ Chiên', kind: 'city', lat: 10.254, lng: 105.972 },
  { id: 'city-bt', name: 'Bến Tre', subtitle: 'Bến Tre · Xứ Dừa', kind: 'city', lat: 10.243, lng: 106.376 },
  { id: 'city-tv', name: 'Trà Vinh', subtitle: 'Trà Vinh · Sông Cổ Chiên', kind: 'city', lat: 9.935, lng: 106.345 },
  { id: 'city-st', name: 'Sóc Trăng', subtitle: 'Sóc Trăng · Kênh Maspéro', kind: 'city', lat: 9.603, lng: 105.980 },
  { id: 'city-bl', name: 'Bạc Liêu', subtitle: 'Bạc Liêu · Kênh Xáng', kind: 'city', lat: 9.285, lng: 105.724 },
  { id: 'city-sd', name: 'Sa Đéc', subtitle: 'Đồng Tháp · Làng hoa', kind: 'city', lat: 10.292, lng: 105.758 },
  { id: 'city-ta', name: 'Tân An', subtitle: 'Long An · Sông Vàm Cỏ Tây', kind: 'city', lat: 10.535, lng: 106.413 },
  { id: 'city-vt', name: 'Vị Thanh', subtitle: 'Hậu Giang · Kênh Xà No', kind: 'city', lat: 9.784, lng: 105.470 },
  { id: 'city-ht', name: 'Hà Tiên', subtitle: 'Kiên Giang · Cửa biển', kind: 'city', lat: 10.384, lng: 104.488 },
  { id: 'city-cl', name: 'Cao Lãnh', subtitle: 'Đồng Tháp · Sông Tiền', kind: 'city', lat: 10.460, lng: 105.633 },
  { id: 'city-hn', name: 'Hồng Ngự', subtitle: 'Đồng Tháp · Đầu nguồn', kind: 'city', lat: 10.807, lng: 105.342 },
];

export const FLOATING_MARKETS: readonly PlaceItem[] = [
  { id: 'fm-cr', name: 'Chợ nổi Cái Răng', subtitle: 'Chợ nổi · Cần Thơ', kind: 'floating_market', lat: 10.0045, lng: 105.7480 },
  { id: 'fm-pd', name: 'Chợ nổi Phong Điền', subtitle: 'Chợ nổi · Cần Thơ', kind: 'floating_market', lat: 9.9985, lng: 105.6670 },
  { id: 'fm-cb', name: 'Chợ nổi Cái Bè', subtitle: 'Chợ nổi · Tiền Giang', kind: 'floating_market', lat: 10.3360, lng: 106.0310 },
  { id: 'fm-n7', name: 'Chợ nổi Ngã Bảy', subtitle: 'Chợ nổi · Hậu Giang', kind: 'floating_market', lat: 9.8150, lng: 105.8200 },
  { id: 'fm-n5', name: 'Chợ nổi Ngã Năm', subtitle: 'Chợ nổi · Sóc Trăng', kind: 'floating_market', lat: 9.5640, lng: 105.5950 },
  { id: 'fm-lx', name: 'Chợ nổi Long Xuyên', subtitle: 'Chợ nổi · An Giang', kind: 'floating_market', lat: 10.3800, lng: 105.4450 },
];

export const ALL_PLACES: readonly PlaceItem[] = [...CITIES, ...FLOATING_MARKETS];

export const TRAVEL_MODES: readonly TravelMode[] = [
  { id: 'fish', emoji: '🐟', label: 'Cá bơi', speedMph: 2000 },
  { id: 'boat', emoji: '🛶', label: 'Xuồng', speedMph: 5000 },
  { id: 'motorboat', emoji: '🚤', label: 'Ghe máy', speedMph: 15000 },
  { id: 'motorbike', emoji: '🛵', label: 'Xe máy', speedMph: 0 },
];

export const LANDMARKS_3D: readonly Landmark3D[] = [
  { id: 'lm81', type: 'landmark81', name: 'Landmark 81', sub: 'Ven sông Sài Gòn · 461m', lat: 10.79477, lng: 106.72191, scale: 9.5, rotY: 0.3, viewZoom: 15.6, viewBearing: -35 },
  { id: 'bitexco', type: 'bitexco', name: 'Tháp Bitexco', sub: 'Bến Bạch Đằng · Quận 1', lat: 10.77167, lng: 106.70444, scale: 9.5, rotY: -0.4, viewZoom: 15.8, viewBearing: 28 },
  { id: 'bason', type: 'caubason', name: 'Cầu Ba Son', sub: 'Cầu dây văng sông Sài Gòn · 1.020m', lat: 10.78079, lng: 106.70878, scale: 1, rotY: -0.612, viewZoom: 15.4, viewBearing: -25 },
  { id: 'cantho', type: 'caucantho', name: 'Cầu Cần Thơ', sub: 'Vượt sông Hậu · 2.750m', lat: 10.03287, lng: 105.81021, scale: 1, rotY: 0.685, viewZoom: 14.3, viewBearing: 35 },
  { id: 'mythuan', type: 'caumythuan', name: 'Cầu Mỹ Thuận', sub: 'Vượt sông Tiền · 1.535m', lat: 10.27765, lng: 105.90993, scale: 1, rotY: -1.217, viewZoom: 14.6, viewBearing: -25 },
  { id: 'cairang', type: 'chonoi', name: 'Chợ nổi Cái Răng', sub: 'Cụm ghe bầu 3D · Cần Thơ', lat: 10.0045, lng: 105.7480, scale: 7.5, rotY: 0.2, viewZoom: 16.0, viewBearing: 15 },
];

export const SLUICE_GATES: readonly SluiceGate[] = [
  { id: 'ben-nghe', name: 'Bến Nghé', pts: [[10.76779, 106.70340]], rotY: 0.2 },
  { id: 'tan-thuan', name: 'Tân Thuận', pts: [[10.75654, 106.72119]], rotY: 0.9 },
  { id: 'phu-xuan', name: 'Phú Xuân', pts: [[10.70337, 106.74070]], rotY: 0.4 },
  { id: 'muong-chuoi', name: 'Mương Chuối', pts: [[10.66800, 106.72891]], rotY: 1.1 },
  { id: 'cay-kho', name: 'Cây Khô', pts: [[10.67343, 106.67979], [10.67268, 106.68098]], rotY: 0.6 },
  { id: 'phu-dinh', name: 'Phú Định', pts: [[10.71096, 106.62173]], rotY: 0.1 },
];

export const SOVEREIGNTY_MASK = {
  type: 'MultiPolygon' as const,
  coordinates: [
    [[[110.9, 15.5], [113.3, 15.5], [113.3, 17.4], [110.9, 17.4], [110.9, 15.5]]],
    [[[111.3, 6.6], [116.4, 6.6], [116.4, 12.2], [111.3, 12.2], [111.3, 6.6]]],
  ],
};

export const SOVEREIGNTY_LABELS: ReadonlyArray<readonly [name: string, lat: number, lng: number, isMajor: 0 | 1]> = [
  ['Quần đảo Hoàng Sa\n(Việt Nam)', 16.35, 112.05, 1],
  ['Quần đảo Trường Sa\n(Việt Nam)', 9.9, 113.6, 1],
  ['Đảo Phú Lâm', 16.834, 112.335, 0],
  ['Đảo Hoàng Sa', 16.533, 111.607, 0],
  ['Đảo Trường Sa Lớn', 8.646, 111.920, 0],
  ['Đảo Song Tử Tây', 11.430, 114.333, 0],
  ['Đảo Thị Tứ', 11.054, 114.284, 0],
  ['Đảo Ba Bình', 10.377, 114.365, 0],
  ['Đảo Nam Yết', 10.180, 114.362, 0],
  ['Đảo Sinh Tồn', 9.885, 114.329, 0],
];
