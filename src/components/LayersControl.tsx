import { useEffect, useRef, useState } from 'react';
import {
  Anchor,
  Box,
  Construction,
  Landmark,
  Layers,
  Map as MapIcon,
  Moon,
  Satellite,
  Sun,
  Trees,
  Waves,
  X,
} from 'lucide-react';
import { useMapStore } from '@/store/useMapStore';

export function LayersControl({ mobileTrigger = false }: { mobileTrigger?: boolean }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  const panelMode = useMapStore((s) => s.panelMode);
  const is3D = useMapStore((s) => s.is3D);
  const isDark = useMapStore((s) => s.isDark);
  const isSatellite = useMapStore((s) => s.isSatellite);
  const showLandmarks = useMapStore((s) => s.showLandmarks);
  const showFloatingMarkets = useMapStore((s) => s.showFloatingMarkets);
  const showTrees3D = useMapStore((s) => s.showTrees3D);
  const highTide = useMapStore((s) => s.highTide);
  const floodSeason = useMapStore((s) => s.floodSeason);

  const toggle3D = useMapStore((s) => s.toggle3D);
  const toggleDark = useMapStore((s) => s.toggleDark);
  const toggleSatellite = useMapStore((s) => s.toggleSatellite);
  const toggleLandmarksVisibility = useMapStore((s) => s.toggleLandmarksVisibility);
  const toggleFloatingMarkets = useMapStore((s) => s.toggleFloatingMarkets);
  const toggleTrees3D = useMapStore((s) => s.toggleTrees3D);
  const toggleHighTide = useMapStore((s) => s.toggleHighTide);
  const toggleFloodSeason = useMapStore((s) => s.toggleFloodSeason);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  const panelOpen = panelMode.kind !== 'collapsed';

  const popover = open && (
    <div
      className={`z-40 w-[280px] rounded-2xl border border-[#dadce0] bg-white p-3.5 shadow-gm-panel dark:border-[#3c4043] dark:bg-[#202124] ${
        mobileTrigger ? 'absolute right-0 top-12' : 'absolute bottom-[86px] left-0'
      }`}
    >
      <div className="mb-2.5 flex items-center justify-between">
        <span className="text-[13px] font-semibold text-[#202124] dark:text-[#e8eaed]">
          Loại bản đồ
        </span>
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Đóng lớp bản đồ"
          className="rounded-full p-1 text-[#5f6368] hover:bg-[#f1f3f4] dark:text-[#9aa0a6] dark:hover:bg-[#35363a]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Google Maps Map Type Row: Default vs Satellite */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => toggleSatellite(false)}
          className={`flex flex-col items-center gap-1 rounded-xl border p-2.5 text-[12px] font-medium transition-colors ${
            !isSatellite
              ? 'border-[#1a73e8] bg-[#e8f0fe] text-[#1967d2] dark:border-[#8ab4f8] dark:bg-[#8ab4f8]/20 dark:text-[#8ab4f8]'
              : 'border-[#dadce0] text-[#3c4043] hover:bg-[#f1f3f4] dark:border-[#3c4043] dark:text-[#e8eaed]'
          }`}
        >
          <MapIcon className="h-5 w-5" />
          <span>Mặc định</span>
        </button>

        <button
          type="button"
          onClick={() => toggleSatellite(true)}
          className={`flex flex-col items-center gap-1 rounded-xl border p-2.5 text-[12px] font-medium transition-colors ${
            isSatellite
              ? 'border-[#1a73e8] bg-[#e8f0fe] text-[#1967d2] dark:border-[#8ab4f8] dark:bg-[#8ab4f8]/20 dark:text-[#8ab4f8]'
              : 'border-[#dadce0] text-[#3c4043] hover:bg-[#f1f3f4] dark:border-[#3c4043] dark:text-[#e8eaed]'
          }`}
        >
          <Satellite className="h-5 w-5" />
          <span>Vệ tinh thật</span>
        </button>
      </div>

      {/* View Modes: 3D & Dark */}
      <div className="mt-2 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => toggle3D()}
          className={`flex items-center justify-center gap-1.5 rounded-lg border py-1.5 text-[12px] font-medium transition-colors ${
            is3D
              ? 'border-[#1a73e8] bg-[#e8f0fe] text-[#1967d2] dark:border-[#8ab4f8] dark:bg-[#8ab4f8]/20 dark:text-[#8ab4f8]'
              : 'border-[#dadce0] text-[#3c4043] hover:bg-[#f1f3f4] dark:border-[#3c4043] dark:text-[#e8eaed]'
          }`}
        >
          <Box className="h-3.5 w-3.5" />
          <span>{is3D ? 'Góc nhìn 3D' : 'Phẳng 2D'}</span>
        </button>

        <button
          type="button"
          onClick={toggleDark}
          className={`flex items-center justify-center gap-1.5 rounded-lg border py-1.5 text-[12px] font-medium transition-colors ${
            isDark
              ? 'border-[#8ab4f8] bg-[#8ab4f8]/20 text-[#8ab4f8]'
              : 'border-[#dadce0] text-[#3c4043] hover:bg-[#f1f3f4] dark:border-[#3c4043] dark:text-[#e8eaed]'
          }`}
        >
          {isDark ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
          <span>{isDark ? 'Ban đêm' : 'Ban ngày'}</span>
        </button>
      </div>

      {/* Overlays */}
      <div className="mt-3 border-t border-[#dadce0] pt-2.5 dark:border-[#3c4043]">
        <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#5f6368] dark:text-[#9aa0a6]">
          Chi tiết đường thủy & 3D
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={toggleTrees3D}
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-[12px] font-medium ${
              showTrees3D
                ? 'bg-[#e6f4ea] text-[#137333] dark:bg-[#188038]/25 dark:text-[#81c995]'
                : 'text-[#3c4043] hover:bg-[#f1f3f4] dark:text-[#e8eaed] dark:hover:bg-[#35363a]'
            }`}
          >
            <Trees className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Cây 3D ven sông</span>
          </button>

          <button
            type="button"
            onClick={toggleLandmarksVisibility}
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-[12px] font-medium ${
              showLandmarks
                ? 'bg-[#e8f0fe] text-[#1967d2] dark:bg-[#8ab4f8]/20 dark:text-[#8ab4f8]'
                : 'text-[#3c4043] hover:bg-[#f1f3f4] dark:text-[#e8eaed] dark:hover:bg-[#35363a]'
            }`}
          >
            <Landmark className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Công trình 3D</span>
          </button>

          <button
            type="button"
            onClick={toggleFloatingMarkets}
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-[12px] font-medium ${
              showFloatingMarkets
                ? 'bg-[#e8f0fe] text-[#1967d2] dark:bg-[#8ab4f8]/20 dark:text-[#8ab4f8]'
                : 'text-[#3c4043] hover:bg-[#f1f3f4] dark:text-[#e8eaed] dark:hover:bg-[#35363a]'
            }`}
          >
            <Anchor className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Chợ nổi</span>
          </button>

          <button
            type="button"
            onClick={() => toggleHighTide()}
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-[12px] font-medium ${
              highTide
                ? 'bg-[#fce8e6] text-[#c5221f] dark:bg-[#d93025]/25 dark:text-[#f28b82]'
                : 'text-[#3c4043] hover:bg-[#f1f3f4] dark:text-[#e8eaed] dark:hover:bg-[#35363a]'
            }`}
          >
            <Construction className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Triều cường</span>
          </button>

          <button
            type="button"
            onClick={() => toggleFloodSeason()}
            className={`col-span-2 flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-[12px] font-medium ${
              floodSeason
                ? 'bg-[#e8f0fe] text-[#1967d2] dark:bg-[#8ab4f8]/20 dark:text-[#8ab4f8]'
                : 'text-[#3c4043] hover:bg-[#f1f3f4] dark:text-[#e8eaed] dark:hover:bg-[#35363a]'
            }`}
          >
            <Waves className="h-3.5 w-3.5 shrink-0" />
            <span>{floodSeason ? 'Mùa nước nổi: Đang bật' : 'Mùa nước nổi'}</span>
          </button>
        </div>
      </div>
    </div>
  );

  if (mobileTrigger) {
    return (
      <div ref={wrapRef} className="relative">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-label="Lớp bản đồ"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#3c4043] shadow-gm-chip dark:bg-[#292a2d] dark:text-[#e8eaed]"
        >
          <Layers className="h-5 w-5" />
        </button>
        {popover}
      </div>
    );
  }

  return (
    <div
      ref={wrapRef}
      style={{ left: panelOpen ? '424px' : '16px' }}
      className="fixed bottom-6 z-20 hidden transition-[left] duration-200 ease-out md:block"
    >
      {popover}
      {/* Iconic Google Maps Bottom-Left 76x76px Layers Thumbnail Button */}
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="Lớp bản đồ"
        className="group relative flex h-[76px] w-[76px] flex-col justify-end overflow-hidden rounded-xl border-2 border-white bg-[#1e3a2f] shadow-gm-panel transition-transform hover:scale-[1.03] dark:border-[#3c4043]"
      >
        {isSatellite ? (
          /* Show Map preview when currently in Satellite mode (authentic Google Maps UX) */
          <svg viewBox="0 0 76 76" className="absolute inset-0 h-full w-full" aria-hidden="true">
            <rect width="76" height="76" fill={isDark ? '#1e293b' : '#e8f0d8'} />
            <path d="M-4 58 C 18 46, 30 34, 46 28 C 60 22, 68 12, 80 6" stroke="#4285f4" strokeWidth="11" fill="none" strokeLinecap="round" />
            <path d="M16 -4 C 24 16, 28 32, 36 48 C 44 62, 54 68, 66 80" stroke="#66b2ff" strokeWidth="6" fill="none" />
          </svg>
        ) : (
          /* Show Satellite preview when currently in Default mode */
          <svg viewBox="0 0 76 76" className="absolute inset-0 h-full w-full" aria-hidden="true">
            <rect width="76" height="76" fill="#2d4c2b" />
            <rect x="4" y="6" width="28" height="18" fill="#4f772d" opacity="0.9" />
            <rect x="34" y="4" width="22" height="20" fill="#6a994e" opacity="0.85" />
            <rect x="4" y="28" width="22" height="22" fill="#386641" opacity="0.9" />
            <rect x="46" y="42" width="26" height="26" fill="#588157" opacity="0.85" />
            <path d="M-4 62 C 20 50, 32 34, 52 24 C 62 18, 70 10, 80 4" stroke="#5c4b37" strokeWidth="12" fill="none" strokeLinecap="round" />
            <path d="M-4 62 C 20 50, 32 34, 52 24 C 62 18, 70 10, 80 4" stroke="#7c6a52" strokeWidth="7" fill="none" strokeLinecap="round" />
          </svg>
        )}
        <div className="relative z-10 flex items-center justify-center gap-1 bg-gradient-to-t from-black/80 via-black/45 to-transparent px-1 pb-1.5 pt-4 text-[11px] font-semibold text-white">
          <Layers className="h-3 w-3" />
          <span>{isSatellite ? 'Bản đồ' : 'Vệ tinh'}</span>
        </div>
      </button>
    </div>
  );
}
