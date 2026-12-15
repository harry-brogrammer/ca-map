import { useRef, useState } from 'react';
import { useMapStore } from '@/store/useMapStore';
import type { SheetDetent } from '@/types/domain';
import { PanelContent } from '@/components/PanelContent';
import { ThuyVuongAvatar } from '@/components/icons/CaMapIcons';

const DETENT_HEIGHTS: Record<SheetDetent, string> = {
  peek: '112px',
  half: '52vh',
  full: '88vh',
};

export function BottomSheet() {
  const panelMode = useMapStore((s) => s.panelMode);
  const sheetDetent = useMapStore((s) => s.sheetDetent);
  const setSheetDetent = useMapStore((s) => s.setSheetDetent);
  const setPanelMode = useMapStore((s) => s.setPanelMode);
  const message = useMapStore((s) => s.message);
  const navActive = useMapStore((s) => s.navHud.active);

  const dragStartY = useRef<number | null>(null);
  const [dragOffset, setDragOffset] = useState(0);

  if (navActive) return null;

  const cycleDetent = () => {
    if (panelMode.kind === 'collapsed') {
      setPanelMode({ kind: 'explore' });
      setSheetDetent('half');
      return;
    }
    const next: SheetDetent =
      sheetDetent === 'peek' ? 'half' : sheetDetent === 'half' ? 'full' : 'peek';
    setSheetDetent(next);
  };

  const onTouchStart = (e: React.TouchEvent) => {
    dragStartY.current = e.touches[0]?.clientY ?? null;
    setDragOffset(0);
  };

  const onTouchMove = (e: React.TouchEvent) => {
    if (dragStartY.current === null) return;
    const currentY = e.touches[0]?.clientY ?? dragStartY.current;
    setDragOffset(Math.max(-160, Math.min(160, currentY - dragStartY.current)));
  };

  const onTouchEnd = () => {
    if (dragStartY.current === null) return;
    const dy = dragOffset;
    dragStartY.current = null;
    setDragOffset(0);

    if (dy < -45) {
      if (panelMode.kind === 'collapsed') {
        setPanelMode({ kind: 'explore' });
        setSheetDetent('half');
      } else {
        setSheetDetent(sheetDetent === 'peek' ? 'half' : 'full');
      }
    } else if (dy > 45) {
      setSheetDetent(sheetDetent === 'full' ? 'half' : 'peek');
    }
  };

  const isCollapsed = panelMode.kind === 'collapsed' || sheetDetent === 'peek';

  return (
    <section
      aria-label="Bảng thông tin di động"
      style={{
        height: panelMode.kind === 'collapsed' ? '92px' : DETENT_HEIGHTS[sheetDetent],
        transform: dragOffset !== 0 ? `translateY(${dragOffset * 0.35}px)` : undefined,
      }}
      className="fixed bottom-0 left-0 right-0 z-30 flex flex-col rounded-t-[28px] bg-white shadow-gm-panel transition-[height] duration-200 ease-out dark:bg-[#202124] md:hidden"
    >
      {/* Material Design 3 48dp accessible drag handle target */}
      <button
        type="button"
        onClick={cycleDetent}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        aria-label="Kéo hoặc chạm để mở rộng / thu gọn bảng"
        className="flex h-8 w-full shrink-0 items-center justify-center rounded-t-[28px]"
      >
        <span className="h-1 w-9 rounded-full bg-[#dadce0] dark:bg-[#5f6368]" />
      </button>

      {isCollapsed ? (
        <div
          onClick={() => {
            if (panelMode.kind === 'collapsed') setPanelMode({ kind: 'explore' });
            setSheetDetent('half');
          }}
          className="flex flex-1 cursor-pointer items-center gap-3 px-4 pb-3"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#e8f0fe] dark:bg-[#8ab4f8]/20">
            <ThuyVuongAvatar className="h-8 w-8" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-[12px] font-semibold text-[#1967d2] dark:text-[#8ab4f8]">
              caMap 3D · Thủy Vương
            </div>
            <p className="truncate text-[13px] text-[#3c4043] dark:text-[#e8eaed]">{message}</p>
          </div>
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-hidden">
          <PanelContent />
        </div>
      )}
    </section>
  );
}
