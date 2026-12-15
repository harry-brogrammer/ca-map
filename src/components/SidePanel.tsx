import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useMapStore } from '@/store/useMapStore';
import { PanelContent } from '@/components/PanelContent';

export function SidePanel() {
  const panelMode = useMapStore((s) => s.panelMode);
  const setPanelMode = useMapStore((s) => s.setPanelMode);
  const navActive = useMapStore((s) => s.navHud.active);

  if (navActive) return null;

  const isOpen = panelMode.kind !== 'collapsed';

  return (
    <aside
      aria-label="Bảng thông tin bản đồ"
      className={`fixed bottom-0 left-0 top-0 z-30 hidden w-[408px] bg-white shadow-gm-panel transition-transform duration-200 ease-out dark:bg-[#202124] md:flex md:flex-col ${
        isOpen ? 'translate-x-0' : '-translate-x-full'
      }`}
    >
      {/* Top padding when search bar floats over non-directions panels */}
      <div className={panelMode.kind === 'directions' ? 'h-full' : 'h-full pt-[68px]'}>
        {isOpen && <PanelContent />}
      </div>

      {/* Iconic Google Maps Side Panel Collapse Tab */}
      {isOpen && (
        <button
          type="button"
          onClick={() => setPanelMode({ kind: 'collapsed' })}
          title="Thu gọn bảng điều khiển"
          aria-label="Thu gọn bảng điều khiển"
          className="absolute -right-6 top-1/2 flex h-12 w-6 -translate-y-1/2 items-center justify-center rounded-r-lg border border-l-0 border-[#dadce0] bg-white text-[#5f6368] shadow-gm-chip hover:bg-[#f1f3f4] dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#9aa0a6]"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
      )}

      {!isOpen && (
        <button
          type="button"
          onClick={() => setPanelMode({ kind: 'explore' })}
          title="Mở bảng điều khiển"
          aria-label="Mở bảng điều khiển"
          className="absolute -right-6 top-1/2 flex h-12 w-6 -translate-y-1/2 items-center justify-center rounded-r-lg border border-l-0 border-[#dadce0] bg-white text-[#5f6368] shadow-gm-chip hover:bg-[#f1f3f4] dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#9aa0a6]"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      )}
    </aside>
  );
}
