// Navigation mode: follow GPS (or a simulated boat), announce instructions, detect
// off-route and re-route from the current position.
/* global maplibregl */

import { $, toast } from "./ui.js";
import { bearing, haversine, pointAlong, sliceLine } from "./geo.js";
import {
  RouteProgress, OffRouteDetector, nextInstructionIndex, dueStage, markStage, announcementText,
} from "./nav.js";
import { fmtDistance, fmtSpeed, firstSentence, toVnInputValue } from "./format.js";
import { speak, stopSpeaking, voiceStatus } from "./voice.js";
import * as mv from "./mapview.js";

let nav = null;

export function isNavigating() { return !!nav; }

/**
 * opts: { model, simulate, settings, speedKmh, reroute(fromLonLat) -> Promise<model|null>,
 *         onExit(), saveSettings() }
 */
export function startNavigation(opts) {
  if (nav) stopNavigation();
  const { model } = opts;
  if (!model || !model.line) { toast("Chưa có tuyến để dẫn đường."); return; }
  nav = {
    ...opts,
    progress: new RouteProgress(model.line),
    detector: new OffRouteDetector({ threshold: 80, needed: 3 }),
    announced: new Map(),
    follow: true,
    lastFix: null,
    rerouting: false,
    arrived: false,
    watchId: null,
    sim: null,
    wakeLock: null,
  };
  document.body.classList.add("navigating");
  $("#nav-top").hidden = false;
  $("#nav-bottom").hidden = false;
  $("#sim-ctrls").hidden = !opts.simulate;
  $("#sim-mult").value = String(opts.settings.simMult || 20);
  syncButtons();
  mv.closePopup();

  const map = mv.getMap();
  mv.updatePadding();
  map.easeTo({ zoom: Math.max(map.getZoom(), 14), center: model.line.coords[0], duration: 600 });

  const first = model.instructions.find((i) => i.kind === "depart");
  const vs = voiceStatus();
  const intro = (opts.simulate ? "Bắt đầu mô phỏng dẫn đường. " : "Bắt đầu dẫn đường. ") + (first ? firstSentence(first.text) : "");
  say(intro);
  if (opts.settings.voice && vs !== "voice") toast("Máy không có giọng đọc tiếng Việt: chỉ hiện chữ trên màn hình.", 5000);

  if (opts.simulate) startSim();
  else startGps();
  requestWakeLock();
}

export function stopNavigation() {
  if (!nav) return;
  if (nav.watchId != null) navigator.geolocation.clearWatch(nav.watchId);
  if (nav.sim) clearInterval(nav.sim.timer);
  if (nav.wakeLock) nav.wakeLock.release().catch(() => {});
  stopSpeaking();
  const onExit = nav.onExit;
  nav = null;
  document.body.classList.remove("navigating");
  $("#nav-top").hidden = true;
  $("#nav-top").classList.remove("offroute");
  $("#nav-bottom").hidden = true;
  mv.setUserPosition(null);
  mv.setTravelled(null);
  const map = mv.getMap();
  mv.updatePadding();
  map.easeTo({ bearing: 0, duration: 500 });
  onExit && onExit();
}

/** Recenter / resume following (locate button during navigation). */
export function recenter() {
  if (!nav) return false;
  nav.follow = true;
  if (nav.lastFix) camera(nav.lastFix.lonlat, nav.lastFix.heading, 400);
  return true;
}
export function userPanned() { if (nav) nav.follow = false; }

async function requestWakeLock() {
  try {
    if ("wakeLock" in navigator && nav) nav.wakeLock = await navigator.wakeLock.request("screen");
  } catch { /* not allowed (e.g. page hidden) – ignore */ }
}

function say(text) {
  const spoken = speak(text, nav && nav.settings.voice);
  return spoken;
}

function syncButtons() {
  $("#nav-voice").classList.toggle("on", !!nav.settings.voice);
  $("#nav-heading").classList.toggle("on", !!nav.settings.headingUp);
}

export function bindNavControls() {
  $("#nav-stop").addEventListener("click", stopNavigation);
  $("#nav-voice").addEventListener("click", () => {
    if (!nav) return;
    nav.settings.voice = !nav.settings.voice;
    nav.saveSettings && nav.saveSettings();
    if (!nav.settings.voice) stopSpeaking();
    toast(nav.settings.voice ? (voiceStatus() === "voice" ? "Đã bật giọng nói" : "Máy không có giọng tiếng Việt – chỉ hiện chữ") : "Đã tắt giọng nói");
    syncButtons();
  });
  $("#nav-heading").addEventListener("click", () => {
    if (!nav) return;
    nav.settings.headingUp = !nav.settings.headingUp;
    nav.saveSettings && nav.saveSettings();
    syncButtons();
    if (!nav.settings.headingUp) mv.getMap().easeTo({ bearing: 0, duration: 400 });
    else if (nav.lastFix) camera(nav.lastFix.lonlat, nav.lastFix.heading, 400);
  });
  $("#sim-mult").addEventListener("change", (e) => {
    if (!nav) return;
    nav.settings.simMult = +e.target.value;
    nav.saveSettings && nav.saveSettings();
  });
  $("#sim-pause").addEventListener("click", (e) => {
    if (!nav || !nav.sim) return;
    nav.sim.paused = !nav.sim.paused;
    e.target.textContent = nav.sim.paused ? "Chạy tiếp" : "Tạm dừng";
  });
  $("#sim-off").addEventListener("click", () => {
    if (!nav || !nav.sim) return;
    nav.sim.offTicks = 8; // push the fake boat ~150 m off the route for a few fixes
    toast("Mô phỏng: đẩy ghe lệch khỏi tuyến…");
  });
}

// ------------------------------------------------------------------------------------------
// position sources

function startGps() {
  if (!("geolocation" in navigator)) {
    toast("Thiết bị không hỗ trợ định vị. Dùng “Mô phỏng” để thử.", 6000);
    return;
  }
  nav.watchId = navigator.geolocation.watchPosition(
    (pos) => {
      if (!nav) return;
      const c = pos.coords;
      onFix({
        lonlat: [c.longitude, c.latitude],
        accuracy: c.accuracy,
        heading: c.heading != null && !Number.isNaN(c.heading) && (c.speed || 0) > 0.5 ? c.heading : null,
        speedKmh: c.speed != null ? c.speed * 3.6 : null,
      });
    },
    (err) => {
      const msg = err.code === 1 ? "Bạn chưa cho phép truy cập vị trí." : "Không lấy được vị trí GPS.";
      toast(msg + " Có thể dùng “Mô phỏng” để thử tuyến.", 6000);
    },
    { enableHighAccuracy: true, maximumAge: 1000, timeout: 30000 },
  );
}

function startSim() {
  const TICK = 500;
  nav.sim = { along: 0, paused: false, offTicks: 0, timer: null };
  const step = () => {
    if (!nav || !nav.sim || nav.sim.paused || nav.rerouting) return;
    const line = nav.model.line;
    const mult = +(nav.settings.simMult || 20);
    const mps = (nav.speedKmh || 10) / 3.6;
    nav.sim.along = Math.min(line.total, nav.sim.along + mps * mult * (TICK / 1000));
    const p = pointAlong(line, nav.sim.along);
    let lonlat = p.point;
    if (nav.sim.offTicks > 0) {
      nav.sim.offTicks--;
      lonlat = offset(lonlat, (p.bearing + 90) % 360, 150);
    }
    onFix({ lonlat, accuracy: 5, heading: p.bearing, speedKmh: nav.speedKmh || 10, simMult: mult, simulated: true });
    if (nav && nav.sim.along >= line.total) { clearInterval(nav.sim.timer); }
  };
  nav.sim.timer = setInterval(step, TICK);
  step();
}

function offset(lonlat, brg, meters) {
  const R = 6371008.8, b = (brg * Math.PI) / 180;
  const dLat = (meters * Math.cos(b)) / R;
  const dLon = (meters * Math.sin(b)) / (R * Math.cos((lonlat[1] * Math.PI) / 180));
  return [lonlat[0] + (dLon * 180) / Math.PI, lonlat[1] + (dLat * 180) / Math.PI];
}

// ------------------------------------------------------------------------------------------
// per-fix logic

function onFix(fix) {
  if (!nav) return;
  const prev = nav.lastFix;
  if (fix.heading == null && prev && haversine(prev.lonlat, fix.lonlat) > 5) fix.heading = bearing(prev.lonlat, fix.lonlat);
  if (fix.heading == null && prev) fix.heading = prev.heading;
  nav.lastFix = fix;

  const model = nav.model;
  const r = nav.progress.update(fix.lonlat);
  mv.setUserPosition(fix.lonlat, fix.heading);
  mv.setTravelled(sliceLine(model.line, 0, r.along));
  if (nav.follow) camera(fix.lonlat, fix.heading, fix.simulated ? 480 : 900);

  // off-route -> re-route (needs the server)
  if (!nav.rerouting && nav.detector.update(r.dist, fix.accuracy)) {
    reroute(fix.lonlat);
    return;
  }
  const top = $("#nav-top");
  if (!nav.rerouting) top.classList.toggle("offroute", r.dist > 80);

  // next instruction
  const instrs = model.instructions;
  const i = nextInstructionIndex(instrs, r.along);
  const units = nav.settings.units;
  if (i >= 0) {
    const it = instrs[i];
    const dist = Math.max(0, it.along - r.along);
    const done = nav.announced.get(i) || new Set();
    nav.announced.set(i, done);
    const stage = dueStage(dist, done);
    if (stage) {
      markStage(done, stage);
      say(announcementText(it, stage, dist, units));
    }
    const d = fmtDistance(dist, units).split(" ");
    $("#nav-dist").firstChild.nodeValue = d[0];
    $("#nav-dist-unit").textContent = d.slice(1).join(" ");
    if (!nav.rerouting) $("#nav-text").textContent = r.dist > 80 ? `Lệch tuyến ${fmtDistance(r.dist, units)} – quay lại tuyến màu tím.` : it.text;
    const nxt = instrs[i + 1];
    $("#nav-then").textContent = nxt ? "Sau đó: " + firstSentence(nxt.text) : "";
  }
  // footer
  $("#nav-remain").textContent = fmtDistance(r.remaining, units);
  const etaMs = Date.now() + (r.remaining / ((nav.speedKmh || 10) / 3.6)) * 1000;
  $("#nav-eta").textContent = toVnInputValue(new Date(etaMs)).slice(11, 16);
  $("#nav-speed").textContent = fix.speedKmh != null ? fmtSpeed(fix.speedKmh, units) + (fix.simMult > 1 ? ` ×${fix.simMult}` : "") : "–";
  // banner height changes with the text: keep the boat clear of it
  if (!nav.padTick || ++nav.padTick % 10 === 0) { nav.padTick = nav.padTick || 1; mv.updatePadding(); }

  if (!nav.arrived && r.remaining < 25) {
    nav.arrived = true;
    $("#nav-text").textContent = "Đã đến điểm đích.";
    const arrive = instrs.findIndex((x) => x.kind === "arrive");
    const done = nav.announced.get(arrive);
    if (!done || !done.has("now")) say("Đã đến điểm đích.");
    if (nav.sim) clearInterval(nav.sim.timer);
  }
}

function camera(lonlat, heading, duration) {
  const map = mv.getMap();
  const opts = { center: lonlat, duration };
  if (nav && nav.settings.headingUp && heading != null) opts.bearing = heading;
  map.easeTo(opts);
}

async function reroute(lonlat) {
  nav.rerouting = true;
  const top = $("#nav-top");
  top.classList.add("offroute");
  $("#nav-text").textContent = "Lệch tuyến – đang tìm đường lại…";
  say("Bạn đã lệch tuyến. Đang tìm đường lại.");
  let model = null;
  try {
    model = await nav.reroute(lonlat);
  } catch (e) {
    if (!nav) return;
    $("#nav-text").textContent = "Lệch tuyến – không tìm lại được đường: " + (e.message || "");
    say("Không tìm lại được đường. Hãy quay lại tuyến cũ.");
  }
  if (!nav) return;
  if (model && model.ok && model.line) {
    nav.model = model;
    nav.progress = new RouteProgress(model.line);
    nav.announced = new Map();
    const r = nav.progress.update(lonlat);
    if (nav.sim) { nav.sim.along = r.along; nav.sim.offTicks = 0; }
    top.classList.remove("offroute");
    $("#nav-text").textContent = "Đã tìm đường mới.";
    say("Đã tìm đường mới.");
  } else if (model && !model.ok) {
    $("#nav-text").textContent = "Không có tuyến mới từ vị trí này. Hãy quay lại tuyến cũ.";
    if (nav.sim) nav.sim.offTicks = 0;
  }
  nav.detector.reset();
  nav.rerouting = false;
}
