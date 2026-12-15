import { CornerUpRight, Crosshair, Minus, Plus } from 'lucide-react';
import { useMapStore } from '@/store/useMapStore';
import { LayersControl } from '@/components/LayersControl';

export function MapControls() {
  const is3D = useMapStore((s) => s.is3D);
  const bearing = useMapStore((s) => s.bearing);
  const navActive = useMapStore((s) => s.navHud.active);
  const panelMode = useMapStore((s) => s.panelMode);
  const sheetDetent = useMapStore((s) => s.sheetDetent);

  const toggle3D = useMapStore((s) => s.toggle3D);
  const issueCamera = useMapStore((s) => s.issueCamera);
  const setMessage = useMapStore((s) => s.setMessage);
  const setOrigin = useMapStore((s) => s.setOrigin);
  const openDirections = useMapStore((s) => s.openDirections);

  const locateMe = () => {
    if (!navigator.geolocation) {
      setMessage('Máy bạn không hỗ trợ định vị. Chấm trực tiếp trên bản đồ giùm ta.');
      return;
    }
    setMessage('Để ta dò sóng…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const pt = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        issueCamera({
          type: 'flyTo',
          lng: pt.lng,
          lat: pt.lat,
          zoom: 13.5,
          pitch: is3D ? 55 : 0,
        });
        setOrigin({ ...pt, name: 'Vị trí của bạn' });
      },
      () => setMessage('Bạn không cho ta biết bạn ở đâu. Cũng được, cá cũng có quyền riêng tư.'),
    );
  };

  return (
    <>
      {/* Desktop Bottom-Right Google Maps Control Cluster */}
      <div className="fixed bottom-12 right-3 z-20 hidden flex-col items-center gap-2 md:flex">
        {/* My Location */}
        <button
          type="button"
          onClick={locateMe}
          title="Vị trí của tôi"
          aria-label="Vị trí của tôi"
          className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-[#3c4043] shadow-gm-chip hover:bg-[#f1f3f4] dark:bg-[#292a2d] dark:text-[#e8eaed] dark:hover:bg-[#35363a]"
        >
          <Crosshair className="h-[18px] w-[18px]" />
        </button>

        {/* Compass */}
        <button
          type="button"
          onClick={() => issueCamera({ type: 'resetNorth' })}
          title="Xoay về hướng Bắc"
          aria-label="La bàn"
          className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-[#3c4043] shadow-gm-chip hover:bg-[#f1f3f4] dark:bg-[#292a2d] dark:text-[#e8eaed] dark:hover:bg-[#35363a]"
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            style={{ transform: `rotate(${-bearing}deg)` }}
            className="transition-transform duration-100"
          >
            <polygon points="12,2 16,12 12,10 8,12" fill="#d93025" />
            <polygon points="12,22 16,12 12,14 8,12" fill="currentColor" opacity="0.45" />
          </svg>
        </button>

        {/* 3D / 2D Toggle */}
        <button
          type="button"
          onClick={() => toggle3D()}
          title="Chuyển góc nhìn 3D / 2D"
          className={`flex h-9 w-9 items-center justify-center rounded-lg text-[12px] font-bold shadow-gm-chip transition-colors ${
            is3D
              ? 'bg-[#e8f0fe] text-[#1967d2] dark:bg-[#1a73e8] dark:text-white'
              : 'bg-white text-[#3c4043] hover:bg-[#f1f3f4] dark:bg-[#292a2d] dark:text-[#e8eaed]'
          }`}
        >
          {is3D ? '3D' : '2D'}
        </button>

        {/* Stacked + / - Zoom Pill */}
        <div className="flex flex-col overflow-hidden rounded-lg bg-white shadow-gm-chip dark:bg-[#292a2d]">
          <button
            type="button"
            onClick={() => issueCamera({ type: 'zoomIn' })}
            aria-label="Phóng to"
            className="flex h-8 w-9 items-center justify-center border-b border-[#dadce0] text-[#3c4043] hover:bg-[#f1f3f4] dark:border-[#3c4043] dark:text-[#e8eaed] dark:hover:bg-[#35363a]"
          >
            <Plus className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => issueCamera({ type: 'zoomOut' })}
            aria-label="Thu nhỏ"
            className="flex h-8 w-9 items-center justify-center text-[#3c4043] hover:bg-[#f1f3f4] dark:text-[#e8eaed] dark:hover:bg-[#35363a]"
          >
            <Minus className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Mobile Floating Controls (Layers top-right + My Location & Blue Directions Squircle FAB) */}
      {!navActive && (
        <>
          <div className="fixed right-3 top-[116px] z-20 md:hidden">
            <LayersControl mobileTrigger />
          </div>

          {!(panelMode.kind !== 'collapsed' && sheetDetent !== 'peek') && (
            <div className="fixed bottom-[108px] right-3 z-20 flex flex-col items-center gap-3 md:hidden">
              <button
                type="button"
                onClick={locateMe}
                aria-label="Vị trí của tôi"
                className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-[#3c4043] shadow-gm-fab dark:bg-[#292a2d] dark:text-[#e8eaed]"
              >
                <Crosshair className="h-5 w-5" />
              </button>

              <button
                type="button"
                onClick={() => openDirections()}
                aria-label="Chỉ đường thủy"
                className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#1a73e8] text-white shadow-gm-fab active:scale-95"
              >
                <CornerUpRight className="h-6 w-6 stroke-[2.3]" />
              </button>
            </div>
          )}
        </>
      )}
    </>
  );
}
