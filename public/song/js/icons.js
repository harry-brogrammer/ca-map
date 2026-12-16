// Inline SVG icons, one style: 24×24 grid, 2.2 px round strokes in currentColor.
// Maneuver icons (step list, navigation banner) and boat illustrations (vessel picker).
// Pure strings, no DOM, so they can be unit-tested and used from any module.

const S = (d, extra = "") =>
  `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"${extra}>${d}</svg>`;

const WAVE = `<path d="M2.5 21.2c1.6-1.2 3.2-1.2 4.8 0s3.2 1.2 4.8 0 3.2-1.2 4.8 0 3.2 1.2 4.6 0" stroke-width="1.8"/>`;

const MANEUVER = {
  depart: `<circle cx="12" cy="18.5" r="2.6" fill="currentColor"/><path d="M12 15V4.5M7 9.5l5-5 5 5"/>`,
  straight: `<path d="M12 21V4.5M6.5 10 12 4.5 17.5 10"/>`,
  right: `<path d="M7 21v-7.5a4.5 4.5 0 0 1 4.5-4.5H19M15 5l4 4-4 4"/>`,
  left: `<path d="M17 21v-7.5A4.5 4.5 0 0 0 12.5 9H5M9 5 5 9l4 4"/>`,
  "slight-right": `<path d="M9 21v-7l8.5-8.5M11 5h6.5v6.5"/>`,
  "slight-left": `<path d="M15 21v-7L6.5 5.5M13 5H6.5v6.5"/>`,
  "uturn-right": `<path d="M6.5 21V10a5.5 5.5 0 0 1 11 0v6.5M14 13.5l3.5 3.5 3.5-3.5"/>`,
  "uturn-left": `<path d="M17.5 21V10a5.5 5.5 0 0 0-11 0v6.5M3 13.5l3.5 3.5 3.5-3.5"/>`,
  "enter-canal": `<path d="M12 18V5M8 9l4-4 4 4M3.5 21 7 7.5M20.5 21 17 7.5"/>`,
  "exit-river": `<path d="M12 18V5M8 9l4-4 4 4M8.5 21 4 3.5M15.5 21 20 3.5"/>`,
  bridge: `<path d="M2 7.5h20M4.5 7.5v9.5M19.5 7.5v9.5M4.5 17a7.5 6 0 0 1 15 0"/>${WAVE}`,
  gate: `<path d="M5 3.5v14M19 3.5v14M5 6.5h14M5 11h14"/>${WAVE}`,
  lock: `<path d="M4 3.5v14M20 3.5v14M4 7.5h5.5v6H4M20 7.5h-5.5v6H20"/>${WAVE}`,
  wait: `<circle cx="12" cy="12.5" r="8.5"/><path d="M12 7.5v5l3.5 2.2M9.5 2h5"/>`,
  arrive: `<path d="M6 21.5V3.5M6 4h11.5l-2.5 4 2.5 4H6"/>`,
  warn: `<path d="M12 3.2 1.8 20.5h20.4Z"/><path d="M12 9.5v5M12 17.6v.1"/>`,
  info: `<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.1"/>`,
};

/** SVG for a maneuver icon key (see steps.js ICONS); unknown keys draw "straight". */
export function maneuverSvg(key) {
  return S(MANEUVER[key] || MANEUVER.straight);
}

export const MANEUVER_KEYS = Object.keys(MANEUVER);

// ---- UI icons (same style) ----
const UI = {
  search: `<circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/>`,
  layers: `<path d="M12 3 2.5 8.2 12 13.4l9.5-5.2L12 3Z"/><path d="m2.5 12.4 9.5 5.2 9.5-5.2M2.5 16.6l9.5 5.2 9.5-5.2"/>`,
  locate: `<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.6" fill="currentColor"/><path d="M12 1.8v3M12 19.2v3M1.8 12h3M19.2 12h3"/>`,
  compass: `<path d="M12 2.5 16.5 12h-9Z" fill="#e53935" stroke="#e53935"/><path d="M7.5 12h9L12 21.5Z"/>`,
  moon: `<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z"/>`,
  sun: `<circle cx="12" cy="12" r="4.2"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/>`,
  menu: `<path d="M4 6.5h16M4 12h16M4 17.5h16"/>`,
  close: `<path d="M6 6l12 12M18 6 6 18"/>`,
  back: `<path d="M15 5 8 12l7 7"/>`,
  swap: `<path d="M7.5 4v15.5m0 0L4 16m3.5 3.5L11 16M16.5 20V4.5m0 0L13 8m3.5-3.5L20 8"/>`,
  clock: `<circle cx="12" cy="12" r="8.8"/><path d="M12 7v5.2l3.4 2"/>`,
  boat: `<path d="M3 14h18l-2.6 4.6a2 2 0 0 1-1.7 1H7.3a2 2 0 0 1-1.7-1Z"/><path d="M8 14V9.5h7.5L18 14M11.5 9.5V5.5"/>`,
  download: `<path d="M12 3.5v11.5m-5-5 5 5 5-5M4.5 20h15"/>`,
  settings: `<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>`,
  sound: `<path d="M3.5 9.5h3.8L12 5.5v13l-4.7-4H3.5Z"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18.3 6.3a8 8 0 0 1 0 11.4"/>`,
  mute: `<path d="M3.5 9.5h3.8L12 5.5v13l-4.7-4H3.5Z"/><path d="m16 9.5 5 5M21 9.5l-5 5"/>`,
  go: `<path d="M12 2.8 19.5 20 12 16.2 4.5 20Z" fill="currentColor"/>`,
  play: `<path d="M7.5 4.8v14.4L19 12Z"/>`,
  pause: `<path d="M8 5v14M16 5v14"/>`,
  overview: `<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>`,
  chevron: `<path d="m9 5 7 7-7 7"/>`,
  down: `<path d="m5 9 7 7 7-7"/>`,
  pin: `<path d="M12 21.5s-7-6.6-7-12a7 7 0 0 1 14 0c0 5.4-7 12-7 12Z"/><circle cx="12" cy="9.5" r="2.5"/>`,
  route: `<circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="6" r="2.5"/><path d="M8.5 18H15a3.5 3.5 0 0 0 0-7H9a3.5 3.5 0 0 1 0-7h6.5"/>`,
  saved: `<path d="M6.5 3.5h11v17L12 16.5l-5.5 4Z"/>`,
  ruler: `<path d="m3.5 15.5 12-12 5 5-12 12Z"/><path d="m7.5 11.5 2 2M10.5 8.5l2 2M13.5 5.5l2 2"/>`,
  offroute: `<path d="M12 3.2 1.8 20.5h20.4Z"/><path d="M12 9.5v5M12 17.6v.1"/>`,
  heading: `<circle cx="12" cy="12" r="9"/><path d="m12 6 3.5 9.5L12 13.5l-3.5 2Z" fill="currentColor"/>`,
  level: `<path d="M6 3v15M6 5h3M6 9h2M6 13h3M6 17h2"/><path d="M11 13.5c1.5-1.2 3-1.2 4.5 0s3 1.2 4.5 0M11 18c1.5-1.2 3-1.2 4.5 0s3 1.2 4.5 0"/>`,
  salt: `<path d="M12 3.5s-6 6.6-6 11a6 6 0 0 0 12 0c0-4.4-6-11-6-11Z"/><path d="M9.5 15.5a2.5 2.5 0 0 0 2.5 2.5"/>`,
  ferry: `<path d="M3 15h18l-2.4 4.3a2 2 0 0 1-1.7 1H7.1a2 2 0 0 1-1.7-1Z"/><path d="M6 15v-4.5h12V15M9 10.5V7.5h6v3"/>`,
  shuffle: `<path d="M3.5 7h4l9 10h4M3.5 17h4l2.6-2.9M14 9.9 16.5 7h4M18 4.5 20.5 7 18 9.5M18 14.5l2.5 2.5-2.5 2.5"/>`,
};

/** UI icon (falls back to the maneuver set, then "info"). */
export function uiSvg(key) { return S(UI[key] || MANEUVER[key] || MANEUVER.info); }
export const UI_KEYS = Object.keys(UI);

// ---- boat illustrations (vessel picker): 96×56, filled shapes using CSS classes ----
const BOAT = {
  // Xuồng / vỏ lãi: long, low, narrow hull with a long-tail engine shaft
  xuong: `<path class="w" d="M4 45c6-3 12-3 18 0s12 3 18 0 12-3 18 0 12 3 18 0 10-3 16 0"/>
    <path class="h" d="M10 34h64l10-6-4 10c-1.5 3-4 4.5-7 4.5H18c-4 0-7-2-8-8.5Z"/>
    <path class="d" d="M10 34h64"/>
    <path class="s" d="M14 33 3 40"/><circle class="m" cx="16" cy="30" r="3.4"/>
    <circle class="p" cx="46" cy="24" r="3.4"/><path class="p" d="M42 33v-4.5a4 4 0 0 1 8 0V33Z"/>`,
  // Tắc ráng: a bit taller, with a canopy roof (mui) on posts
  tacrang: `<path class="w" d="M4 45c6-3 12-3 18 0s12 3 18 0 12-3 18 0 12 3 18 0 10-3 16 0"/>
    <path class="h" d="M8 33h66l12-7-4 11c-1.5 3.5-4.5 5-8 5H17c-4.5 0-8-2.5-9-9Z"/>
    <path class="r" d="M24 15h36l4 5H20Z"/><path class="d" d="M26 20v13M58 20v13"/>
    <path class="s" d="M12 32 2 39"/><circle class="m" cx="14" cy="29" r="3.4"/>
    <circle class="p" cx="42" cy="25" r="3"/><path class="p" d="M38.5 33v-3.6a3.5 3.5 0 0 1 7 0V33Z"/>`,
  // Ghe hàng: deeper wooden hull, painted eye on the bow, cabin at the stern, cargo
  ghe: `<path class="w" d="M4 47c6-3 12-3 18 0s12 3 18 0 12-3 18 0 12 3 18 0 10-3 16 0"/>
    <path class="h" d="M6 29h70l14-9-5 15c-2 5-6 8-11 8H16c-6 0-9-4-10-14Z"/>
    <path class="d" d="M6 29h70"/>
    <path class="r" d="M10 14h22v15H10Z"/><path class="c" d="M36 21h34v8H36Z"/>
    <ellipse class="e" cx="80" cy="30" rx="3.6" ry="2.2"/><circle cx="80.5" cy="30" r="1.1" fill="#111"/>`,
  // Sà lan: flat steel box barge with a bulk cargo heap and a small wheelhouse
  salan: `<path class="w" d="M4 47c6-3 12-3 18 0s12 3 18 0 12-3 18 0 12 3 18 0 10-3 16 0"/>
    <path class="h" d="M4 30h84l4 4-3 8H8l-4-6Z"/>
    <path class="c" d="M28 30c4-10 10-14 18-14s16 4 22 14Z"/>
    <path class="r" d="M8 13h14v17H8Z"/><path class="g" d="M11 17h8v5h-8Z"/>
    <path class="d" d="M4 30h84"/>`,
  // Tự nhập: a ruler measuring a boat's height
  custom: `<path class="w" d="M4 46c6-3 12-3 18 0s12 3 18 0 12-3 18 0 12 3 18 0 10-3 16 0"/>
    <path class="h" d="M12 34h50l10-6-3 9c-1.5 3-4 5-7 5H20c-4 0-7-2-8-8Z"/>
    <path class="r" d="M26 20h22v14H26Z"/>
    <path class="k" d="M82 8v34M78 8h8M78 42h8M82 8l-3 4M82 8l3 4M82 42l-3-4M82 42l3-4"/>`,
};

export function boatSvg(key) {
  return `<svg class="boat-ill" viewBox="0 0 96 56" aria-hidden="true">${BOAT[key] || BOAT.xuong}</svg>`;
}
export const BOAT_KEYS = Object.keys(BOAT);
