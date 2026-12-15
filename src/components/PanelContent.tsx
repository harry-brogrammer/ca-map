import {
  CornerUpRight,
  Landmark,
  MapPin,
  Navigation2,
  Share2,
  Waves,
  X,
} from 'lucide-react';
import { CITIES, LANDMARKS_3D, TRAVEL_MODES } from '@/data/places';
import { formatDistance, formatDuration } from '@/core/geo';
import { useMapStore } from '@/store/useMapStore';
import { DirectionsPanel } from '@/components/DirectionsPanel';
import { ThuyVuongBar } from '@/components/ThuyVuongBar';
import { SharkLogoIcon } from '@/components/icons/CaMapIcons';

export function PanelContent() {
  const panelMode = useMapStore((s) => s.panelMode);
  const graph = useMapStore((s) => s.graph);
  const tetRows = useMapStore((s) => s.tetRows);
  const tetDaysLeft = useMapStore((s) => s.tetDaysLeft);
  const tetOriginName = useMapStore((s) => s.tetOriginName);
  const travelModeId = useMapStore((s) => s.travelModeId);
  const highTide = useMapStore((s) => s.highTide);

  const setPanelMode = useMapStore((s) => s.setPanelMode);
  const openDirections = useMapStore((s) => s.openDirections);
  const setOrigin = useMapStore((s) => s.setOrigin);
  const setDestination = useMapStore((s) => s.setDestination);
  const flyToLandmark = useMapStore((s) => s.flyToLandmark);
  const selectPlace = useMapStore((s) => s.selectPlace);
  const setMessage = useMapStore((s) => s.setMessage);

  if (panelMode.kind === 'directions') {
    return <DirectionsPanel />;
  }

  if (panelMode.kind === 'place') {
    const { place } = panelMode;
    const isLandmark = Boolean(place.landmarkId);
    return (
      <div className="flex h-full flex-col overflow-y-auto">
        {/* Place Hero Banner (Google Maps style) */}
        <div className="relative flex h-32 shrink-0 items-end bg-gradient-to-br from-[#1a73e8] via-[#1967d2] to-[#0f5338] p-4 text-white">
          <button
            type="button"
            onClick={() => setPanelMode({ kind: 'collapsed' })}
            aria-label="Đóng"
            className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full bg-black/30 text-white hover:bg-black/45"
          >
            <X className="h-4 w-4" />
          </button>
          <div>
            <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-medium backdrop-blur-sm">
              {isLandmark ? '🏛️ Công trình 3D' : place.kind === 'floating_market' ? '🛶 Chợ nổi' : '🌊 Đường thủy'}
            </span>
            <h2 className="mt-1 text-[20px] font-bold leading-tight">{place.name}</h2>
          </div>
        </div>

        <div className="p-4">
          <p className="text-[13.5px] text-[#5f6368] dark:text-[#9aa0a6]">{place.subtitle}</p>
          <p className="mt-0.5 text-[12px] text-[#5f6368]/80 dark:text-[#9aa0a6]/80">
            Tọa độ: {place.lat.toFixed(5)}, {place.lng.toFixed(5)}
          </p>

          {/* Google Maps Circular Action Row */}
          <div className="mt-4 grid grid-cols-3 gap-2 border-y border-[#dadce0] py-3.5 dark:border-[#3c4043]">
            <button
              type="button"
              onClick={() => openDirections({ lat: place.lat, lng: place.lng, name: place.name })}
              className="flex flex-col items-center gap-1.5 text-[#1a73e8] dark:text-[#8ab4f8]"
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#1a73e8] text-white shadow-sm">
                <CornerUpRight className="h-5 w-5" />
              </span>
              <span className="text-[12px] font-medium">Chỉ đường</span>
            </button>

            <button
              type="button"
              onClick={() => setOrigin({ lat: place.lat, lng: place.lng, name: place.name })}
              className="flex flex-col items-center gap-1.5 text-[#1a73e8] dark:text-[#8ab4f8]"
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-full border border-[#dadce0] bg-white text-[#1a73e8] dark:border-[#3c4043] dark:bg-[#292a2d] dark:text-[#8ab4f8]">
                <Navigation2 className="h-4 w-4" />
              </span>
              <span className="text-[12px] font-medium">Đi từ đây</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const url = `${window.location.origin}${window.location.pathname}`;
                navigator.clipboard?.writeText(url).catch(() => {});
                setMessage(`Đã sao chép vị trí ${place.name}.`);
              }}
              className="flex flex-col items-center gap-1.5 text-[#1a73e8] dark:text-[#8ab4f8]"
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-full border border-[#dadce0] bg-white text-[#1a73e8] dark:border-[#3c4043] dark:bg-[#292a2d] dark:text-[#8ab4f8]">
                <Share2 className="h-4 w-4" />
              </span>
              <span className="text-[12px] font-medium">Chia sẻ</span>
            </button>
          </div>

          <div className="mt-4">
            <ThuyVuongBar />
          </div>
        </div>
      </div>
    );
  }

  if (panelMode.kind === 'landmarks') {
    return (
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between border-b border-[#dadce0] px-4 py-3 dark:border-[#3c4043]">
          <div>
            <h2 className="text-[17px] font-semibold text-[#202124] dark:text-[#e8eaed]">Công trình 3D</h2>
            <p className="text-[12.5px] text-[#5f6368] dark:text-[#9aa0a6]">
              Bấm địa danh để camera bay 3D tới ngắm trực tiếp
            </p>
          </div>
          <button
            type="button"
            onClick={() => setPanelMode({ kind: 'collapsed' })}
            aria-label="Đóng"
            className="flex h-8 w-8 items-center justify-center rounded-full text-[#5f6368] hover:bg-[#f1f3f4] dark:text-[#9aa0a6] dark:hover:bg-[#35363a]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-4">
          <ThuyVuongBar compact />
          <div className="mt-3 grid grid-cols-1 gap-2.5">
            {LANDMARKS_3D.map((lm) => (
              <button
                key={lm.id}
                type="button"
                onClick={() => flyToLandmark(lm)}
                className="flex items-center gap-3 rounded-xl border border-[#dadce0] bg-white p-3 text-left transition-colors hover:border-[#1a73e8] hover:bg-[#f8f9fa] dark:border-[#3c4043] dark:bg-[#292a2d] dark:hover:border-[#8ab4f8]"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#e8f0fe] text-[#1a73e8] dark:bg-[#8ab4f8]/20 dark:text-[#8ab4f8]">
                  <Landmark className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-semibold text-[#202124] dark:text-[#e8eaed]">
                    {lm.name}
                  </span>
                  <span className="block truncate text-[12px] text-[#5f6368] dark:text-[#9aa0a6]">{lm.sub}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (panelMode.kind === 'tet') {
    const modeLabel = TRAVEL_MODES.find((m) => m.id === travelModeId)?.label.toLowerCase() ?? 'cá bơi';
    const fmtDate = (d: Date) => `${d.getDate()}/${d.getMonth() + 1}`;
    return (
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between border-b border-[#dadce0] px-4 py-3 dark:border-[#3c4043]">
          <div>
            <h2 className="text-[17px] font-semibold text-[#202124] dark:text-[#e8eaed]">
              🧧 Về quê ăn Tết bằng đường sông
            </h2>
            <p className="text-[12px] text-[#5f6368] dark:text-[#9aa0a6]">
              Từ {tetOriginName} · Mùng 1 Tết 6/2/2027{tetDaysLeft > 0 ? ` (còn ${tetDaysLeft} ngày)` : ''} · {modeLabel}
              {highTide ? ' · cống đóng' : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setPanelMode({ kind: 'collapsed' })}
            aria-label="Đóng"
            className="flex h-8 w-8 items-center justify-center rounded-full text-[#5f6368] hover:bg-[#f1f3f4] dark:text-[#9aa0a6] dark:hover:bg-[#35363a]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          <ThuyVuongBar compact />
          <div className="mt-3 overflow-hidden rounded-xl border border-[#dadce0] dark:border-[#3c4043]">
            <table className="w-full border-collapse text-left text-[13px]">
              <tbody className="divide-y divide-[#dadce0] dark:divide-[#3c4043]">
                {tetRows.map((row) => (
                  <tr
                    key={row.name}
                    onClick={() => setDestination({ lat: row.lat, lng: row.lng, name: row.name })}
                    className="cursor-pointer transition-colors hover:bg-[#f1f3f4] dark:hover:bg-[#35363a]"
                  >
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-[#202124] dark:text-[#e8eaed]">{row.name}</div>
                      <div className="text-[11.5px] text-[#5f6368] dark:text-[#9aa0a6]">
                        {formatDistance(row.distanceMeters)}
                      </div>
                    </td>
                    <td className="px-2 py-2.5 font-medium text-[#1967d2] dark:text-[#8ab4f8]">
                      {formatDuration(row.durationHours)}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      {row.isLate ? (
                        <span className="font-semibold text-[#d93025]">
                          Trễ rồi
                          <span className="block text-[11px] font-normal text-[#5f6368]">Tết năm sau</span>
                        </span>
                      ) : (
                        <span className="font-medium text-[#137333] dark:text-[#81c995]">
                          Trước {fmtDate(row.departBefore)}
                          <span className="block text-[11px] font-normal text-[#5f6368] dark:text-[#9aa0a6]">
                            kịp mùng 1
                          </span>
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  // Explore / Menu view
  const totalKm = graph ? Math.round(graph.totalWaterwayMeters / 1000).toLocaleString('vi-VN') : '…';
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-[#dadce0] px-4 py-3.5 dark:border-[#3c4043]">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#1a73e8] text-white shadow-sm">
            <SharkLogoIcon className="h-4 w-6" />
          </span>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-[18px] font-bold tracking-tight text-[#202124] dark:text-[#e8eaed]">
                ca<span className="text-[#1a73e8] dark:text-[#8ab4f8]">Map</span>
              </span>
              <span className="rounded bg-[#e8f0fe] px-1.5 py-0.5 text-[10px] font-bold text-[#1967d2] dark:bg-[#8ab4f8]/20 dark:text-[#8ab4f8]">
                3D
              </span>
            </div>
            <p className="text-[11.5px] text-[#5f6368] dark:text-[#9aa0a6]">
              Chỉ đi đường sông · Không kẹt xe, không đèn đỏ
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setPanelMode({ kind: 'collapsed' })}
          aria-label="Đóng menu"
          className="flex h-8 w-8 items-center justify-center rounded-full text-[#5f6368] hover:bg-[#f1f3f4] dark:text-[#9aa0a6] dark:hover:bg-[#35363a]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4">
        <ThuyVuongBar />

        {/* Stats Strip */}
        <div className="mt-3 grid grid-cols-3 gap-2">
          <div className="rounded-xl border border-[#dadce0] bg-[#f8f9fa] p-2.5 text-center dark:border-[#3c4043] dark:bg-[#292a2d]">
            <div className="text-[15px] font-bold text-[#202124] dark:text-[#e8eaed]">{totalKm} km</div>
            <div className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6]">Sông kênh</div>
          </div>
          <div className="rounded-xl border border-[#dadce0] bg-[#f8f9fa] p-2.5 text-center dark:border-[#3c4043] dark:bg-[#292a2d]">
            <div className="text-[15px] font-bold text-[#1a73e8] dark:text-[#8ab4f8]">6</div>
            <div className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6]">Công trình 3D</div>
          </div>
          <div className="rounded-xl border border-[#dadce0] bg-[#f8f9fa] p-2.5 text-center dark:border-[#3c4043] dark:bg-[#292a2d]">
            <div className="text-[15px] font-bold text-[#137333] dark:text-[#81c995]">0</div>
            <div className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6]">Đèn đỏ</div>
          </div>
        </div>

        {/* Quick Popular Mekong Destinations */}
        <div className="mt-4">
          <div className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-[#5f6368] dark:text-[#9aa0a6]">
            Điểm đến phổ biến
          </div>
          <div className="grid grid-cols-2 gap-2">
            {CITIES.slice(0, 6).map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() =>
                  selectPlace({
                    name: c.name,
                    subtitle: c.subtitle,
                    lat: c.lat,
                    lng: c.lng,
                    kind: c.kind,
                  })
                }
                className="flex items-center gap-2 rounded-xl border border-[#dadce0] bg-white px-3 py-2 text-left text-[13px] font-medium text-[#202124] hover:border-[#1a73e8] hover:bg-[#f8f9fa] dark:border-[#3c4043] dark:bg-[#292a2d] dark:text-[#e8eaed]"
              >
                <MapPin className="h-3.5 w-3.5 shrink-0 text-[#1a73e8] dark:text-[#8ab4f8]" />
                <span className="truncate">{c.name}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Credits Footer */}
        <div className="mt-5 border-t border-[#dadce0] pt-3.5 text-[12px] leading-relaxed text-[#5f6368] dark:border-[#3c4043] dark:text-[#9aa0a6]">
          <p className="flex items-center gap-1.5 font-medium text-[#202124] dark:text-[#e8eaed]">
            <Waves className="h-3.5 w-3.5 text-[#1a73e8]" /> caMap 3D · Bản đồ đường thủy Miền Tây & TP.HCM
          </p>
          <p className="mt-1">
            Dữ liệu sông kênh ©{' '}
            <a href="https://www.openstreetmap.org/copyright" className="text-[#1a73e8] hover:underline dark:text-[#8ab4f8]">
              OpenStreetMap
            </a>{' '}
            (ODbL). Nền bản đồ{' '}
            <a href="https://openfreemap.org" className="text-[#1a73e8] hover:underline dark:text-[#8ab4f8]">
              OpenFreeMap
            </a>
            . Tìm kiếm{' '}
            <a href="https://photon.komoot.io" className="text-[#1a73e8] hover:underline dark:text-[#8ab4f8]">
              Photon
            </a>
            . Không dùng để đi lại thật.
          </p>
          <p className="mt-1.5">
            Harry Truong ·{' '}
            <a href="https://taolaolab.com" className="text-[#1a73e8] hover:underline dark:text-[#8ab4f8]">
              Taolao Lab
            </a>
          </p>
        </div>
      </div>
    </div>
  );
}
