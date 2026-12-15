import { X } from 'lucide-react';
import { formatDistance, formatDuration } from '@/core/geo';
import { useMapStore } from '@/store/useMapStore';
import { ManeuverGlyph } from '@/components/icons/CaMapIcons';

export function NavigationHud() {
  const navHud = useMapStore((s) => s.navHud);
  const stopNavigation = useMapStore((s) => s.stopNavigation);

  if (!navHud.active) return null;

  return (
    <>
      {/* Top Google Maps Green Turn-by-Turn Banner */}
      <div className="pointer-events-none fixed left-3 right-3 top-3 z-40 flex justify-center">
        <div className="pointer-events-auto flex w-full max-w-[540px] items-center gap-3.5 rounded-2xl bg-[#0f5338] px-4 py-3 text-white shadow-gm-fab">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/15">
            <ManeuverGlyph icon={navHud.nextIcon} className="h-7 w-7 text-white" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[22px] font-bold leading-tight tracking-tight">
              {formatDistance(navHud.nextDistanceMeters)}
            </div>
            <div className="truncate text-[15px] font-medium text-white/95">
              {navHud.nextStreet || 'Đang dẫn đường…'}
            </div>
          </div>

          {navHud.hazard && (
            <div className="flex shrink-0 flex-col items-center rounded-xl bg-[#f9ab00] px-2.5 py-1 text-[#202124]">
              <span className="text-[15px] leading-none">
                {navHud.hazard.kind === 'chot' ? '🎣' : '🚧'}
              </span>
              <span className="mt-0.5 text-[11px] font-bold">
                {Math.round(navHud.hazard.distanceMeters)}m
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Google Maps White ETA & Exit Bar */}
      <div className="pointer-events-none fixed bottom-4 left-3 right-3 z-40 flex justify-center">
        <div className="pointer-events-auto flex w-full max-w-[440px] items-center justify-between gap-4 rounded-2xl bg-white px-4 py-3 shadow-gm-fab dark:bg-[#202124]">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 flex-col items-center justify-center rounded-full border-2 border-[#dadce0] bg-[#f8f9fa] dark:border-[#3c4043] dark:bg-[#292a2d]">
              <span className="text-[14px] font-bold leading-none text-[#202124] dark:text-[#e8eaed]">
                {navHud.speedKmh}
              </span>
              <span className="text-[9px] font-medium text-[#5f6368] dark:text-[#9aa0a6]">km/h</span>
            </div>
            <div>
              <div className="text-[19px] font-bold leading-tight text-[#137333] dark:text-[#81c995]">
                {formatDuration(navHud.remainingHours)}
              </div>
              <div className="text-[12.5px] text-[#5f6368] dark:text-[#9aa0a6]">
                {formatDistance(navHud.remainingMeters)} · 0 đèn đỏ
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => stopNavigation()}
            aria-label="Thoát dẫn đường"
            className="flex h-11 items-center gap-1.5 rounded-full bg-[#d93025] px-4 text-[14px] font-semibold text-white shadow-sm hover:bg-[#b31412]"
          >
            <X className="h-4 w-4 stroke-[2.5]" />
            <span>Thoát</span>
          </button>
        </div>
      </div>
    </>
  );
}
