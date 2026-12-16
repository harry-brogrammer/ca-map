import { useEffect } from 'react';
import { buildRiverGraphIndex, isValidRawRiverGraph } from '@/core/graph';
import { useMapStore } from '@/store/useMapStore';
import { MapCanvas } from '@/map/MapCanvas';
import { SearchBar } from '@/components/SearchBar';
import { CategoryChips } from '@/components/CategoryChips';
import { SidePanel } from '@/components/SidePanel';
import { BottomSheet } from '@/components/BottomSheet';
import { LayersControl } from '@/components/LayersControl';
import { MapControls } from '@/components/MapControls';
import { NavigationHud } from '@/components/NavigationHud';

export function App() {
  const loading = useMapStore((s) => s.loading);
  const graphError = useMapStore((s) => s.graphError);
  const panelMode = useMapStore((s) => s.panelMode);
  const navActive = useMapStore((s) => s.navHud.active);

  const setGraph = useMapStore((s) => s.setGraph);
  const setGraphError = useMapStore((s) => s.setGraphError);
  const hydrateFromUrlHash = useMapStore((s) => s.hydrateFromUrlHash);

  useEffect(() => {
    let cancelled = false;
    fetch("./river.json")
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<unknown>;
      })
      .then((raw) => {
        if (cancelled) return;
        if (!isValidRawRiverGraph(raw)) {
          throw new Error('Dữ liệu river.json không đúng định dạng.');
        }
        const index = buildRiverGraphIndex(raw);
        setGraph(index);
        hydrateFromUrlHash();
      })
      .catch(() => {
        if (!cancelled) {
          setGraphError('Không tải được river.json. Hãy kiểm tra kết nối hoặc mở qua máy chủ web.');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [setGraph, setGraphError, hydrateFromUrlHash]);

  const panelOpen = panelMode.kind !== 'collapsed';
  const showDesktopSearch = panelMode.kind !== 'directions';

  return (
    <main className="relative h-full w-full overflow-hidden">
      {/* Fullscreen MapLibre GL + Three.js 3D World */}
      <MapCanvas />

      {/* Desktop Top Floating Search Pill + Horizontal Category Chips */}
      {!navActive && (
        <div className="pointer-events-none fixed left-3 right-3 top-3 z-40 hidden items-start gap-3 md:flex">
          {showDesktopSearch && (
            <div className="pointer-events-auto shrink-0">
              <SearchBar />
            </div>
          )}
          <div
            className={`pointer-events-auto min-w-0 flex-1 pt-2 transition-[margin] duration-200 ${
              !showDesktopSearch ? 'ml-[412px]' : panelOpen ? 'ml-5' : ''
            }`}
          >
            <CategoryChips />
          </div>
        </div>
      )}

      {/* Mobile Top Floating Search Pill + Horizontal Category Chips */}
      {!navActive && (
        <div className="pointer-events-none fixed left-3 right-3 top-3 z-30 flex flex-col gap-2 md:hidden">
          <div className="pointer-events-auto">
            <SearchBar mobile />
          </div>
          <div className="pointer-events-auto">
            <CategoryChips />
          </div>
        </div>
      )}

      {/* Desktop 408px Collapsible Side Panel */}
      <SidePanel />

      {/* Mobile 3-Detent Draggable Bottom Sheet */}
      <BottomSheet />

      {/* Desktop Bottom-Left Layers Thumbnail */}
      {!navActive && <LayersControl />}

      {/* Right Map Controls (Desktop) & Floating FABs (Mobile) */}
      <MapControls />

      {/* Live Turn-by-Turn Google Maps Green Navigation HUD */}
      <NavigationHud />

      {/* Clean Loading Toast */}
      {(loading || graphError) && (
        <div className="fixed left-1/2 top-20 z-50 flex -translate-x-1/2 items-center gap-2.5 rounded-full bg-white px-4 py-2 text-[13px] font-medium text-[#202124] shadow-gm-panel dark:bg-[#292a2d] dark:text-[#e8eaed]">
          {loading && (
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#dadce0] border-t-[#1a73e8]" />
          )}
          <span>{graphError ?? 'Thủy Vương đang dựng mạng lưới sông 3D…'}</span>
        </div>
      )}
    </main>
  );
}
