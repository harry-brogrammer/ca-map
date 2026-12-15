# caMap

Bản đồ chỉ đường sông nước cho cá, xuồng và ghe máy trên hệ thống kênh rạch miền Nam (TP.HCM và Đồng bằng sông Cửu Long), với giao diện thiết kế theo ngôn ngữ Google Maps (Material Design 3) trên cả Desktop và Mobile.

Live: [camap.taolaolab.com](https://camap.taolaolab.com)

## Kiến trúc & Tech Stack

- **Core**: Vite 5, React 19, TypeScript 5.7 (`strict`, `noUncheckedIndexedAccess`)
- **UI & Styling**: Tailwind CSS 3.4, Lucide React, Material Design 3 surfaces (Desktop collapsible side panel 408px + floating search pill + horizontal chips + layers switcher; Mobile 3-detent draggable bottom sheet + Google Green turn-by-turn HUD)
- **State**: Zustand 5 (`src/store/useMapStore.ts`)
- **Map & 3D**: MapLibre GL JS 4.7, Three.js 0.170 (6 công trình 3D, 6 cống triều cường chuyển động, phao chốt cần thủ tự động giải phóng GPU memory)
- **Testing & CI/CD**: Vitest 2.1 + GitHub Actions (`.github/workflows/deploy.yml`) tự động chạy `typecheck`, `test`, `build` và deploy lên GitHub Pages.

## Cấu trúc thư mục

```text
public/
  river.json           # Đồ thị kênh rạch (sinh bởi build_graph.py)
  favicon.svg, og.png, CNAME
src/
  types/domain.ts      # Toàn bộ domain models & types
  data/places.ts       # Địa danh, 6 công trình 3D, 6 cống triều cường, phương tiện
  core/
    geo.ts             # Haversine, snap điểm lên cạnh, bearing, format khoảng cách/thời gian
    graph.ts           # Spatial grid index & load river.json
    router.ts          # Dijkstra tìm đường thủy, penalty chốt cần thủ, lịch về quê ăn Tết 2027
    search.ts          # Tìm kiếm địa phương + Photon OSM geocoding
    urlSync.ts         # Đồng bộ hash URL (#tu=...&den=...&nuoc=noi&trieu=cuong&chot=...&que)
    __tests__/         # Unit & integration tests với Vitest
  store/
    useMapStore.ts     # Zustand store trung tâm
  map/
    models3d.ts        # Three.js custom layer (landmarks, cống, phao chốt, disposal sạch)
    mapLayers.ts       # MapLibre sources, layers, chủ quyền Hoàng Sa / Trường Sa
    MapCanvas.tsx      # Controller nối MapLibre/Three.js với Zustand store
  components/
    SearchBar.tsx      # Thanh tìm kiếm nổi chuẩn Google Maps + autocomplete
    CategoryChips.tsx  # Hàng chip bộ lọc ngang (Chợ nổi, Mùa nước nổi, Triều cường, Báo chốt, Tết)
    DirectionsPanel.tsx# Panel chỉ đường, chọn phương tiện, lịch Tết, kết quả lộ trình
    PanelContent.tsx   # Điều phối nội dung Explore / Place / Directions
    SidePanel.tsx      # Side panel 408px có thể thu gọn trên Desktop
    BottomSheet.tsx    # Bottom sheet kéo thả 3 nấc (peek/half/full) trên Mobile
    LayersControl.tsx  # Bộ chuyển lớp bản đồ góc dưới trái (Sáng/Tối, 3D, Chợ nổi...)
    MapControls.tsx    # Cụm nút định vị, 3D/2D, zoom góc dưới phải
    NavigationHud.tsx  # Banner dẫn đường xanh lá chuẩn Google Maps
    ThuyVuongBar.tsx   # Thanh thông báo Thủy Vương
```

## Chạy local & kiểm thử

Yêu cầu Node.js >= 18 (`brew install node` trên macOS):

```bash
npm install
npm run dev        # Chạy dev server (http://localhost:5173)
npm run typecheck  # Kiểm tra TypeScript strict
npm test           # Chạy Vitest unit & integration tests
npm run build      # Build production vào dist/
```

## Deploy lên GitHub Pages

Repo đã có sẵn `.github/workflows/deploy.yml`. Trong **GitHub Repo Settings → Pages → Build and deployment**, chọn **Source: GitHub Actions**. Mỗi lần push lên `main`, workflow sẽ chạy `typecheck`, `test`, `build` và tự động publish `dist/` kèm `public/CNAME`.
