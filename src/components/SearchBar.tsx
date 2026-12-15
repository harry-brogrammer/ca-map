import { useEffect, useRef, useState } from 'react';
import { CornerUpRight, Landmark, MapPin, Menu, Search, Waves, X } from 'lucide-react';
import { searchLocalPlaces, searchPhotonPlaces } from '@/core/search';
import { stripDiacritics } from '@/core/geo';
import { LANDMARKS_3D } from '@/data/places';
import { useMapStore } from '@/store/useMapStore';
import type { SearchSuggestion } from '@/types/domain';
import { SharkLogoIcon } from '@/components/icons/CaMapIcons';

interface SearchBarProps {
  /** Compact inline mode used inside mobile top header */
  mobile?: boolean;
}

export function SearchBar({ mobile = false }: SearchBarProps) {
  const panelMode = useMapStore((s) => s.panelMode);
  const setPanelMode = useMapStore((s) => s.setPanelMode);
  const selectPlace = useMapStore((s) => s.selectPlace);
  const openDirections = useMapStore((s) => s.openDirections);
  const setMessage = useMapStore((s) => s.setMessage);

  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(false);
  const [suggestions, setSuggestions] = useState<SearchSuggestion[]>([]);
  const [loadingOsm, setLoadingOsm] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setSuggestions([]);
      setLoadingOsm(false);
      setActiveIndex(-1);
      return;
    }

    const local = searchLocalPlaces(trimmed, 4);
    setSuggestions(local);
    setActiveIndex(-1);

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
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          setMessage('Mạng chập chờn, ta dò không được. Chấm trực tiếp trên bản đồ giùm ta.');
        }
      } finally {
        setLoadingOsm(false);
      }
    }, 320);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, setMessage]);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setFocused(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  const pickSuggestion = (item: SearchSuggestion) => {
    setQuery(item.name);
    setFocused(false);
    inputRef.current?.blur();
    const landmarkMatch = LANDMARKS_3D.find((l) => l.name === item.name);
    selectPlace({
      name: item.name,
      subtitle: item.subtitle,
      lat: item.lat,
      lng: item.lng,
      kind: item.kind,
      landmarkId: landmarkMatch?.id,
    });
  };

  const showDropdown = focused && (suggestions.length > 0 || loadingOsm);

  return (
    <div ref={containerRef} className={mobile ? 'relative w-full' : 'relative w-[376px]'}>
      <div
        className={`flex h-12 items-center bg-white px-2 transition-shadow dark:bg-[#292a2d] ${
          showDropdown
            ? 'rounded-t-[24px] border-b border-[#dadce0] shadow-gm-panel dark:border-[#3c4043]'
            : 'rounded-full shadow-gm-search'
        }`}
      >
        <button
          type="button"
          onClick={() =>
            setPanelMode(panelMode.kind === 'explore' ? { kind: 'collapsed' } : { kind: 'explore' })
          }
          title="Menu caMap"
          aria-label="Mở menu caMap"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#5f6368] hover:bg-[#f1f3f4] dark:text-[#9aa0a6] dark:hover:bg-[#35363a]"
        >
          {mobile ? (
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#1a73e8] text-white">
              <SharkLogoIcon className="h-3.5 w-5" />
            </span>
          ) : (
            <Menu className="h-5 w-5" />
          )}
        </button>

        <input
          ref={inputRef}
          type="text"
          value={query}
          onFocus={() => setFocused(true)}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' && suggestions.length > 0) {
              e.preventDefault();
              setActiveIndex((prev) => (prev + 1) % suggestions.length);
            } else if (e.key === 'ArrowUp' && suggestions.length > 0) {
              e.preventDefault();
              setActiveIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
            } else if (e.key === 'Enter' && suggestions.length > 0) {
              e.preventDefault();
              const target = suggestions[Math.max(0, activeIndex)];
              if (target) pickSuggestion(target);
            } else if (e.key === 'Escape') {
              setFocused(false);
              inputRef.current?.blur();
            }
          }}
          placeholder="Tìm trên caMap"
          aria-label="Tìm địa danh, sông, chợ nổi trên caMap"
          className="min-w-0 flex-1 bg-transparent px-2 text-[15px] text-[#202124] outline-none placeholder:text-[#5f6368] dark:text-[#e8eaed] dark:placeholder:text-[#9aa0a6]"
        />

        {query ? (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setSuggestions([]);
              inputRef.current?.focus();
            }}
            aria-label="Xóa tìm kiếm"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#5f6368] hover:bg-[#f1f3f4] dark:text-[#9aa0a6] dark:hover:bg-[#35363a]"
          >
            <X className="h-4 w-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => inputRef.current?.focus()}
            aria-label="Tìm kiếm"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#5f6368] hover:bg-[#f1f3f4] dark:text-[#9aa0a6] dark:hover:bg-[#35363a]"
          >
            <Search className="h-[18px] w-[18px]" />
          </button>
        )}

        <div className="mx-1 h-6 w-px bg-[#dadce0] dark:bg-[#3c4043]" />

        <button
          type="button"
          onClick={() => openDirections()}
          title="Chỉ đường thủy"
          aria-label="Mở chỉ đường"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#1a73e8] hover:bg-[#e8f0fe] dark:text-[#8ab4f8] dark:hover:bg-[#8ab4f8]/15"
        >
          <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[#1a73e8] text-white dark:bg-[#8ab4f8] dark:text-[#202124]">
            <CornerUpRight className="h-3.5 w-3.5 stroke-[2.5]" />
          </span>
        </button>
      </div>

      {showDropdown && (
        <div className="absolute left-0 right-0 top-12 z-50 max-h-[340px] overflow-y-auto rounded-b-[24px] bg-white pb-2 shadow-gm-panel dark:bg-[#292a2d]">
          {suggestions.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                pickSuggestion(item);
              }}
              className={`flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors ${
                idx === activeIndex
                  ? 'bg-[#e8f0fe] dark:bg-[#8ab4f8]/15'
                  : 'hover:bg-[#f1f3f4] dark:hover:bg-[#35363a]'
              }`}
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#f1f3f4] text-[#5f6368] dark:bg-[#35363a] dark:text-[#9aa0a6]">
                {item.kind === 'landmark' ? (
                  <Landmark className="h-4 w-4 text-[#1a73e8] dark:text-[#8ab4f8]" />
                ) : item.kind === 'floating_market' ? (
                  <Waves className="h-4 w-4 text-[#e37400]" />
                ) : (
                  <MapPin className="h-4 w-4" />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px] font-medium text-[#202124] dark:text-[#e8eaed]">
                  {item.name}
                </span>
                <span className="block truncate text-[12px] text-[#5f6368] dark:text-[#9aa0a6]">
                  {item.subtitle}
                </span>
              </span>
            </button>
          ))}
          {loadingOsm && (
            <div className="px-4 py-2 text-[12px] text-[#5f6368] dark:text-[#9aa0a6]">
              Thủy Vương đang dò địa chỉ OpenStreetMap…
            </div>
          )}
        </div>
      )}
    </div>
  );
}
