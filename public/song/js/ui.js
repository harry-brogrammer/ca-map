// Small DOM helpers shared by the UI modules.
import { uiSvg } from "./icons.js";

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

let toastTimer = null;
export function toast(msg, ms = 3500) {
  const el = $("#toast");
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, ms);
}

let openId = null;
let lastFocus = null;
export function openSheet(id) {
  closeSheet();
  const el = document.getElementById(id);
  if (!el) return;
  lastFocus = document.activeElement;
  $("#backdrop").hidden = false;
  el.hidden = false;
  openId = id;
  const f = el.querySelector("[data-close]");
  if (f) f.focus({ preventScroll: true });
}
export function closeSheet() {
  if (!openId) return;
  const id = openId;
  document.getElementById(openId).hidden = true;
  $("#backdrop").hidden = true;
  openId = null;
  document.dispatchEvent(new CustomEvent("sheetclose", { detail: id }));
  if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
}
export function sheetOpen() { return openId; }

export function initSheets() {
  $("#backdrop").addEventListener("click", closeSheet);
  document.addEventListener("click", (e) => {
    if (e.target.closest("[data-close]")) closeSheet();
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeSheet(); });
}

export function debounce(fn, ms) {
  let t = null;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

export function isMobile() { return window.matchMedia("(max-width: 759px)").matches; }

/** Fill every <i data-icon="name"> under root with its inline SVG (icons.js, one drawing style). */
export function fillIcons(root = document) {
  for (const el of root.querySelectorAll("i[data-icon]")) {
    if (el.firstElementChild) continue;
    const k = el.dataset.icon;
    el.innerHTML = uiSvg(k);
    el.setAttribute("aria-hidden", "true");
  }
}
