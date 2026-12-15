import type { ManeuverIcon } from '@/types/domain';

export function SharkLogoIcon({ className = 'w-6 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 30" className={className} aria-hidden="true">
      <path
        d="M1.5 3 C5 7 8 11 10.5 14.5 L10.5 16 C8 19 5 22.5 2.5 26 C4 22 5.5 18.5 6 15.5 C5 11 3.5 7 1.5 3 Z M19 9 C22 5.5 23.5 2.5 24.5 0.8 C25.5 3.5 27 6 29.5 7.2 Z M22 18.5 L17.5 25 L28 19.5 Z M9 15 C15 7.5 29 5.5 39 7.6 C42.5 8.3 45.5 9.2 47.5 10.2 L32.5 15.2 L43.5 22.8 C36 25 21 23 9 15 Z"
        fill="currentColor"
      />
      <circle cx="35.5" cy="9.6" r="1.7" fill="#ffffff" />
    </svg>
  );
}

export function ThuyVuongAvatar({ className = 'w-9 h-9' }: { className?: string }) {
  return (
    <svg viewBox="22 18 56 56" className={className} role="img" aria-label="Thủy Vương">
      <path d="M70 8l4 26M74 8l-4 4M74 8l4 4M70 8l-4 4" stroke="#8a6d1d" strokeWidth="3" fill="none" strokeLinecap="round" />
      <line x1="72" y1="30" x2="80" y2="112" stroke="#8a6d1d" strokeWidth="4" strokeLinecap="round" />
      <path d="M24 70c0-20 12-34 26-34s26 14 26 34v26H24z" fill="#2f8fbf" />
      <path d="M30 96c4 10 12 18 20 18s16-8 20-18" fill="#1f6f97" />
      <ellipse cx="50" cy="46" rx="20" ry="18" fill="#7cc4e4" />
      <path d="M32 28l6 10 6-12 6 12 6-12 6 12 6-10-2 14H34z" fill="#f2b134" stroke="#8a6d1d" strokeWidth="1.5" />
      <circle cx="50" cy="31" r="2.5" fill="#ff6b35" />
      <circle cx="43" cy="45" r="3.2" fill="#fff" />
      <circle cx="57" cy="45" r="3.2" fill="#fff" />
      <circle cx="44" cy="45.5" r="1.6" fill="#0d3b4f" />
      <circle cx="56" cy="45.5" r="1.6" fill="#0d3b4f" />
      <path d="M36 54c4 16 9 24 14 24s10-8 14-24c-4 3-9 4-14 4s-10-1-14-4z" fill="#e9f4f7" />
      <path d="M42 64c3 6 5 12 8 12M58 64c-3 6-5 12-8 12M50 60v16" stroke="#9ec8d6" strokeWidth="1.5" fill="none" />
      <path d="M44 53q6 3 12 0" stroke="#0d3b4f" strokeWidth="1.8" fill="none" strokeLinecap="round" />
    </svg>
  );
}

export function ManeuverGlyph({ icon, className = 'w-5 h-5' }: { icon: ManeuverIcon; className?: string }) {
  switch (icon) {
    case 'water':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M3 9c2-2 4-2 6 0s4 2 6 0 4-2 6 0M3 15c2-2 4-2 6 0s4 2 6 0 4-2 6 0" />
        </svg>
      );
    case 'right':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M7 21v-8a4 4 0 0 1 4-4h9M16 5l4 4-4 4" />
        </svg>
      );
    case 'left':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M17 21v-8a4 4 0 0 0-4-4H4M8 5L4 9l4 4" />
        </svg>
      );
    case 'uturn':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M8 21V9a4 4 0 0 1 8 0v5M12 11l4 4 4-4" />
        </svg>
      );
    case 'arrive':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="currentColor">
          <path d="M12 22s-7-6.4-7-12a7 7 0 1 1 14 0c0 5.6-7 12-7 12z" />
          <circle cx="12" cy="10" r="2.6" fill="#ffffff" />
        </svg>
      );
    case 'straight':
    default:
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 21V4M6 10l6-6 6 6" />
        </svg>
      );
  }
}
