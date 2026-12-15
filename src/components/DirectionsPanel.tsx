import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpDown,
  MapPin,
  Navigation,
  RotateCcw,
  Share2,
  X,
} from 'lucide-react';
import { TRAVEL_MODES } from '@/data/places';
import { formatDistance, formatDuration, stripDiacritics } from '@/core/geo';
import { sluiceNames } from '@/core/router';
import { searchLocalPlaces, searchPhotonPlaces } from '@/core/search';
import { useMapStore } from '@/store/useMapStore';
import type { SearchSuggestion } from '@/types/domain';
import { ManeuverGlyph } from '@/components/icons/CaMapIcons';
import { ThuyVuongBar } from '@/components/ThuyVuongBar';

export function DirectionsPanel() {
  const origin = useMapStore((s) => s.origin);
  const destination = useMapStore((s) => s.destination);
  const travelModeId = useMapStore((s) => s.travelModeId);
  const route = useMapStore((s) => s.route);
  const highTide = useMapStore((s) => s.highTide);
  const floodSeason = useMapStore((s) => s.floodSeason);

  const setOrigin = useMapStore((s) => s.setOrigin);
  const setDestination = useMapStore((s) => s.setDestination);
  const swapPoints = useMapStore((s) => s.swapPoints);
  const setTravelMode = useMapStore((s) => s.setTravelMode);
  const startNavigation = useMapStore((s) => s.startNavigation);
  const resetAll = useMapStore((s) => s.resetAll);
  const setPanelMode = useMapStore((s) => s.setPanelMode);
  const setMessage = useMapStore((s) => s.setMessage);
  const toggleHighTide = useMapStore((s) => s.toggleHighTide);
  const toggleFloodSeason = useMapStore((s) => s.toggleFloodSeason);

  const [originText, setOriginText] = useState(origin?.name ?? '');
  const [destText, setDestText] = useState(destination?.name ?? '');
  const [activeField, setActiveField] = useState<'origin' | 'dest' | null>(null);
  const [suggestions, setSuggestions] = useState<SearchSuggestion[]>([]);
  const [loadingOsm, setLoadingOsm] = useState(false);

  const boxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setOriginText(origin?.name ?? '');
  }, [origin]);

  useEffect(() => {
    setDestText(destination?.name ?? '');
  }, [destination]);

  const activeQuery = activeField === 'origin' ? originText : activeField === 'dest' ? destText : '';

  useEffect(() => {
    if (!activeField) {
      setSuggestions([]);
      setLoadingOsm(false);
      return;
    }
    const trimmed = activeQuery.trim();
    if (!trimmed) {
      setSuggestions([]);
      setLoadingOsm(false);
      return;
    }
    const local = searchLocalPlaces(trimmed, 4);
    setSuggestions(local);

    if (trimmed.length < 3) {
      setLoadingOsm(false);
      return;
    }
    const controller = new AbortController();
    setLoadingOsm(true);
    const timer = window.setTimeout(async () => {
      try {
        const existing = new Set(local.map((x) => stripDiacritics(x.name)));
        const remote = await searchPhotonPlaces(trimmed, existing, controller.signal);
        setSuggestions([...local, ...remote]);
      } catch {
        // Ignore abort / transient fetch failure
      } finally {
        setLoadingOsm(false);
      }
    }, 320);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [activeField, activeQuery]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) {
        setActiveField(null);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  const pickSuggestion = (item: SearchSuggestion) => {
    const pt = { lat: item.lat, lng: item.lng, name: item.name };
    if (activeField === 'origin') {
      setOriginText(item.name);
      setOrigin(pt);
    } else if (activeField === 'dest') {
      setDestText(item.name);
      setDestination(pt);
    }
    setActiveField(null);
  };

  const activeMode = TRAVEL_MODES.find((m) => m.id === travelModeId) ?? TRAVEL_MODES[0]!;

  const handleShare = () => {
    const url = window.location.href;
    if (navigator.share && window.matchMedia('(max-width: 767px)').matches && route) {
      navigator
        .share({
          title: 'caMap 3D',
          text: `Lộ trình đường sông ${formatDistance(route.distanceMeters)}`,
          url,
        })
        .catch(() => {});
      return;
    }
    if (navigator.clipboard) {
      navigator.clipboard
        .writeText(url)
        .then(() => setMessage('Đã chép link lộ trình. Gửi cho người ở bên kia sông.'))
        .catch(() => setMessage(`Link đây, chép tay giùm ta: ${url}`));
    } else {
      setMessage(`Link đây, chép tay giùm ta: ${url}`);
    }
  };

  return (
    <div className="flex h-full flex-col">
      {/* Google Maps Directions Header */}
      <div className="shrink-0 border-b border-[#dadce0] bg-white px-3 pb-3 pt-2.5 dark:border-[#3c4043] dark:bg-[#202124]">
        {/* Top Row: Back + 4 Mode Tabs */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setPanelMode({ kind: 'collapsed' })}
            aria-label="Đóng chỉ đường"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#5f6368] hover:bg-[#f1f3f4] dark:text-[#9aa0a6] dark:hover:bg-[#35363a]"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>

          <div className="grid flex-1 grid-cols-4 gap-1">
            {TRAVEL_MODES.map((m) => {
              const selected = m.id === travelModeId;
              const disabled = m.speedMph === 0;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setTravelMode(m.id)}
                  className={`flex flex-col items-center justify-center rounded-xl py-1.5 text-center transition-colors ${
                    selected
                      ? 'bg-[#e8f0fe] text-[#1967d2] dark:bg-[#8ab4f8]/20 dark:text-[#8ab4f8]'
                      : disabled
                        ? 'text-[#5f6368]/60 hover:bg-[#f1f3f4] dark:text-[#9aa0a6]/60 dark:hover:bg-[#35363a]'
                        : 'text-[#5f6368] hover:bg-[#f1f3f4] dark:text-[#9aa0a6] dark:hover:bg-[#35363a]'
                  }`}
                >
                  <span className="text-[17px] leading-none">{m.emoji}</span>
                  <span className="mt-1 truncate text-[11px] font-medium">
                    {route
                      ? m.speedMph > 0
                        ? formatDuration(route.distanceMeters / m.speedMph)
                        : 'Không hỗ trợ'
                      : m.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Origin & Destination Input Stack */}
        <div ref={boxRef} className="relative mt-2.5 flex items-center gap-2">
          <div className="flex flex-col items-center gap-1 py-1.5 pl-1.5" aria-hidden="true">
            <span className="h-3 w-3 rounded-full border-[2.5px] border-[#1a73e8] bg-white dark:bg-[#202124]" />
            <span className="h-4 border-l-2 border-dotted border-[#9aa0a6]" />
            <MapPin className="h-4 w-4 fill-[#ea4335] text-[#ea4335]" />
          </div>

          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <div className="relative">
              <input
                type="text"
                value={originText}
                onFocus={() => setActiveField('origin')}
                onChange={(e) => setOriginText(e.target.value)}
                placeholder="Chọn điểm đi, hoặc chấm trên bản đồ"
                aria-label="Điểm đi"
                className="h-10 w-full rounded-lg border border-[#dadce0] bg-white pl-3 pr-8 text-[14px] text-[#202124] outline-none focus:border-[#1a73e8] focus:ring-1 focus:ring-[#1a73e8] dark:border-[#5f6368] dark:bg-[#292a2d] dark:text-[#e8eaed]"
              />
              {originText && (
                <button
                  type="button"
                  onClick={() => {
                    setOriginText('');
                    setOrigin(null);
                  }}
                  aria-label="Xóa điểm đi"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-[#5f6368] hover:bg-[#f1f3f4] dark:text-[#9aa0a6]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="relative">
              <input
                type="text"
                value={destText}
                onFocus={() => setActiveField('dest')}
                onChange={(e) => setDestText(e.target.value)}
                placeholder="Chọn điểm đến"
                aria-label="Điểm đến"
                className="h-10 w-full rounded-lg border border-[#dadce0] bg-white pl-3 pr-8 text-[14px] text-[#202124] outline-none focus:border-[#1a73e8] focus:ring-1 focus:ring-[#1a73e8] dark:border-[#5f6368] dark:bg-[#292a2d] dark:text-[#e8eaed]"
              />
              {destText && (
                <button
                  type="button"
                  onClick={() => {
                    setDestText('');
                    setDestination(null);
                  }}
                  aria-label="Xóa điểm đến"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-[#5f6368] hover:bg-[#f1f3f4] dark:text-[#9aa0a6]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={swapPoints}
            title="Đổi chiều đi và đến"
            aria-label="Đổi chiều đi và đến"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#5f6368] hover:bg-[#f1f3f4] dark:text-[#9aa0a6] dark:hover:bg-[#35363a]"
          >
            <ArrowUpDown className="h-4 w-4" />
          </button>

          {activeField && (suggestions.length > 0 || loadingOsm) && (
            <div className="absolute left-7 right-10 top-full z-50 mt-1 max-h-60 overflow-y-auto rounded-xl border border-[#dadce0] bg-white py-1 shadow-gm-panel dark:border-[#3c4043] dark:bg-[#292a2d]">
              {suggestions.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    pickSuggestion(s);
                  }}
                  className="flex w-full items-center gap-2.5 px-3 py-2 text-left hover:bg-[#f1f3f4] dark:hover:bg-[#35363a]"
                >
                  <MapPin className="h-4 w-4 shrink-0 text-[#5f6368] dark:text-[#9aa0a6]" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-medium text-[#202124] dark:text-[#e8eaed]">
                      {s.name}
                    </span>
                    <span className="block truncate text-[11.5px] text-[#5f6368] dark:text-[#9aa0a6]">
                      {s.subtitle}
                    </span>
                  </span>
                </button>
              ))}
              {loadingOsm && (
                <div className="px-3 py-2 text-[11.5px] text-[#5f6368] dark:text-[#9aa0a6]">
                  Đang dò OpenStreetMap…
                </div>
              )}
            </div>
          )}
        </div>

        {/* Route Options Strip */}
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 pl-7">
          <button
            type="button"
            onClick={() => toggleHighTide()}
            className={`rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
              highTide
                ? 'border-[#d93025] bg-[#fce8e6] text-[#c5221f] dark:bg-[#d93025]/25 dark:text-[#f28b82]'
                : 'border-[#dadce0] text-[#5f6368] hover:bg-[#f1f3f4] dark:border-[#3c4043] dark:text-[#9aa0a6]'
            }`}
          >
            {highTide ? '🚧 Cống đang đóng' : '🚧 Triều cường'}
          </button>
          <button
            type="button"
            onClick={() => toggleFloodSeason()}
            className={`rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
              floodSeason
                ? 'border-[#1a73e8] bg-[#e8f0fe] text-[#1967d2] dark:bg-[#8ab4f8]/20 dark:text-[#8ab4f8]'
                : 'border-[#dadce0] text-[#5f6368] hover:bg-[#f1f3f4] dark:border-[#3c4043] dark:text-[#9aa0a6]'
            }`}
          >
            {floodSeason ? '🌊 Mùa nước nổi: BẬT' : '🌊 Mùa nước nổi'}
          </button>
        </div>
      </div>

      {/* Scrollable Route Body */}
      <div className="flex-1 overflow-y-auto px-4 py-3">
        <ThuyVuongBar compact />

        {route && (
          <div className="mt-3">
            {/* Google Maps Route Summary Card */}
            <div className="border-b border-[#dadce0] pb-3.5 dark:border-[#3c4043]">
              <div className="flex items-baseline gap-2">
                <span className="text-[22px] font-bold text-[#137333] dark:text-[#81c995]">
                  {formatDuration(route.distanceMeters / activeMode.speedMph)}
                </span>
                <span className="text-[15px] font-medium text-[#5f6368] dark:text-[#9aa0a6]">
                  ({formatDistance(route.distanceMeters)})
                </span>
              </div>
              <p className="mt-1 text-[13px] text-[#5f6368] dark:text-[#9aa0a6]">
                {route.chotStraightCount > 0
                  ? route.chotRemainingCount > 0
                    ? `Đi ngang ${route.chotRemainingCount} chốt cần thủ`
                    : `Né ${route.chotStraightCount} chốt cần thủ`
                  : route.bypassedSluiceIndices.length > 0
                    ? `Vòng qua ${route.bypassedSluiceIndices.length} cống đang đóng`
                    : route.passedSluiceIndices.length > 0
                      ? `Qua cống ${sluiceNames(route.passedSluiceIndices)}`
                      : 'Tuyến đường thủy nhanh nhất'}{' '}
                · {Math.max(0, route.steps.length - 1)} lần quẹo · 0 đèn đỏ
              </p>

              {/* Primary Action Row */}
              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={startNavigation}
                  className="flex h-9 items-center gap-1.5 rounded-full bg-[#1a73e8] px-4 text-[13.5px] font-medium text-white shadow-sm hover:bg-[#1557b0]"
                >
                  <Navigation className="h-4 w-4 fill-current" />
                  <span>Bắt đầu</span>
                </button>
                <button
                  type="button"
                  onClick={handleShare}
                  className="flex h-9 items-center gap-1.5 rounded-full border border-[#dadce0] bg-white px-3.5 text-[13px] font-medium text-[#1a73e8] hover:bg-[#f8f9fa] dark:border-[#3c4043] dark:bg-[#292a2d] dark:text-[#8ab4f8]"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  <span>Chia sẻ</span>
                </button>
                <button
                  type="button"
                  onClick={resetAll}
                  className="flex h-9 items-center gap-1 rounded-full border border-[#dadce0] bg-white px-3 text-[13px] font-medium text-[#5f6368] hover:bg-[#f1f3f4] dark:border-[#3c4043] dark:bg-[#292a2d] dark:text-[#9aa0a6]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Đặt lại</span>
                </button>
              </div>
            </div>

            {/* Turn-by-Turn Directions */}
            <div className="mt-3">
              <div className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-[#5f6368] dark:text-[#9aa0a6]">
                Lộ trình chi tiết từ {origin?.name || 'điểm đi'}
              </div>
              <ol className="divide-y divide-[#f1f3f4] dark:divide-[#292a2d]">
                {route.steps.map((step, idx) => (
                  <li key={`${step.pointIndex}-${idx}`} className="flex items-start gap-3 py-2.5">
                    <span
                      className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
                        step.icon === 'water'
                          ? 'bg-[#e8f0fe] text-[#1a73e8] dark:bg-[#8ab4f8]/20 dark:text-[#8ab4f8]'
                          : 'text-[#3c4043] dark:text-[#e8eaed]'
                      }`}
                    >
                      <ManeuverGlyph icon={step.icon} className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[13.5px] leading-snug text-[#202124] dark:text-[#e8eaed]">
                        {step.isSelfSwim ? (
                          step.instructionPrefix
                        ) : (
                          <>
                            {step.instructionPrefix} <strong className="font-semibold">{step.name}</strong>
                          </>
                        )}
                      </div>
                      <div className="mt-0.5 text-[12px] text-[#5f6368] dark:text-[#9aa0a6]">
                        {formatDistance(step.meters)}
                      </div>
                      {step.hasHyacinthWarning && (
                        <div className="mt-1 inline-flex items-center gap-1 rounded-md bg-[#fef7e0] px-2 py-0.5 text-[11.5px] font-medium text-[#b06000] dark:bg-[#f9ab00]/15 dark:text-[#fdd663]">
                          🌿 Khúc dài, coi chừng lục bình. Đi sát bờ.
                        </div>
                      )}
                    </div>
                  </li>
                ))}
                <li className="flex items-start gap-3 py-2.5">
                  <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[#ea4335]">
                    <ManeuverGlyph icon="arrive" className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[13.5px] font-semibold text-[#202124] dark:text-[#e8eaed]">
                      {destination?.name || 'Điểm đến'}
                    </div>
                    <div className="mt-0.5 text-[12px] text-[#5f6368] dark:text-[#9aa0a6]">
                      Tới nơi. Lên bờ cẩn thận.
                    </div>
                  </div>
                </li>
              </ol>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
