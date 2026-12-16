// Pure navigation logic (no DOM): route model, progress, next instruction,
// voice-announcement stages and off-route detection.

import { buildLine, locateOnLine } from "./geo.js";
import { firstSentence, speakDistance } from "./format.js";
import { annotateSteps, voiceText } from "./steps.js";

/** Pull the route LineString out of the router GeoJSON (kind=route). */
export function routeCoords(geojson) {
  const feats = (geojson && geojson.features) || [];
  const f =
    feats.find((x) => x.geometry && x.geometry.type === "LineString" && x.properties && x.properties.kind === "route") ||
    feats.find((x) => x.geometry && x.geometry.type === "LineString");
  if (f) return f.geometry.coordinates;
  const m = feats.find((x) => x.geometry && x.geometry.type === "MultiLineString");
  return m ? m.geometry.coordinates.flat() : null;
}

/** [lon, lat] of an instruction / bridge / gate / wait item (accepts `point` or `lon`/`lat`). */
export function itemPoint(it) {
  if (!it) return null;
  if (Array.isArray(it.point) && it.point.length >= 2) return [+it.point[0], +it.point[1]];
  if (it.lon != null && it.lat != null) return [+it.lon, +it.lat];
  return null;
}

/** Distance along route the router reports for an item, in metres (at_m or at_km). */
export function itemAtM(it) {
  if (it.at_m != null) return +it.at_m;
  if (it.at_km != null) return +it.at_km * 1000;
  return null;
}

/**
 * Attach `along` (m, measured on our polyline) to each instruction. Projection is
 * kept monotonic so an instruction never maps to an earlier pass of a looping route.
 */
export function prepareInstructions(line, instructions, distanceKm) {
  const list = (instructions || []).map((x) => ({ ...x, point: itemPoint(x), atM: itemAtM(x) }));
  if (!line || !line.coords.length) return list.map((x) => ({ ...x, along: x.atM ?? 0 }));
  const scale = distanceKm ? line.total / (distanceKm * 1000) : 1;
  let prev = 0;
  for (const it of list) {
    if (it.kind === "depart") { it.along = 0; continue; }
    if (it.kind === "arrive") { it.along = line.total; prev = line.total; continue; }
    if (!it.point) { it.along = it.atM != null ? it.atM * scale : prev; prev = it.along; continue; }
    const maxAlong = it.atM != null ? it.atM * scale + 3000 : Infinity;
    const r = locateOnLine(line, it.point, { minAlong: prev - 20, maxAlong });
    it.along = Math.max(prev, r.along);
    prev = it.along;
  }
  return list;
}

/** Build a navigation model from an /api/route response. */
export function buildRouteModel(resp) {
  const result = (resp && resp.result) || {};
  const coords = routeCoords(resp && resp.geojson);
  const line = coords && coords.length >= 2 ? buildLine(coords) : null;
  return {
    ok: !!result.ok,
    result,
    geojson: resp && resp.geojson,
    line,
    instructions: line ? annotateSteps(prepareInstructions(line, result.instructions, result.distance_km)) : [],
  };
}

/**
 * Index of the next instruction ahead of `along` (skips "depart"); the arrive
 * instruction is returned at the end; -1 if there is none.
 */
export function nextInstructionIndex(instrs, along, eps = 15) {
  for (let i = 0; i < instrs.length; i++) {
    const it = instrs[i];
    if (it.kind === "depart") continue;
    if (it.along > along + eps) return i;
  }
  // past every instruction: stay on the arrive instruction if any
  for (let i = instrs.length - 1; i >= 0; i--) if (instrs[i].kind === "arrive") return i;
  return -1;
}

export const STAGES = [
  { key: "far", dist: 500 },
  { key: "near", dist: 100 },
  { key: "now", dist: 30 },
];

/**
 * Which announcement is due for an instruction at `dist` metres ahead.
 * `done` is a Set of stage keys already spoken for that instruction. When the
 * boat jumps past several thresholds at once only the closest one is returned;
 * the caller should mark it and every farther stage as done (see markStage).
 */
export function dueStage(dist, done) {
  let due = null;
  for (const s of STAGES) if (dist <= s.dist) due = s;
  if (!due || done.has(due.key)) return null;
  return due.key;
}

export function markStage(done, key) {
  for (const s of STAGES) {
    done.add(s.key);
    if (s.key === key) break;
  }
  return done;
}

/**
 * Text to speak for a stage: the same short wording as the screen ("Còn 500 mét, quẹo phải vô
 * kênh Tẻ."). Falls back to the router's first sentence when the structured fields are missing.
 */
export function announcementText(instr, stage, dist, units = "metric") {
  if (instr.kind === "arrive") {
    return stage === "now" ? "Đã tới nơi." : `Còn ${speakDistance(dist, units)} là tới nơi.`;
  }
  const structured = instr.kind === "maneuver" ? instr.waterway && instr.turn_deg != null
    : instr.kind === "bridge" || instr.kind === "gate" ? (instr.title || instr.name) != null
      : instr.kind === "wait" ? !!instr.wait_s : false;
  if (structured) return voiceText(instr, stage, speakDistance(dist, units));
  const base = firstSentence(instr.text || "");
  if (stage === "now") return base;
  return `Còn ${speakDistance(dist, units)}. ${base}`;
}

/** Off-route if more than `threshold` m from the route for `needed` consecutive fixes. */
export class OffRouteDetector {
  constructor({ threshold = 80, needed = 3, maxAccuracy = 150 } = {}) {
    this.threshold = threshold;
    this.needed = needed;
    this.maxAccuracy = maxAccuracy;
    this.count = 0;
  }
  /** Returns true exactly once when the boat is judged off-route. */
  update(dist, accuracy = 0) {
    if (accuracy > this.maxAccuracy) return false; // unreliable fix: ignore
    if (dist > this.threshold) {
      this.count++;
      if (this.count === this.needed) return true;
    } else {
      this.count = 0;
    }
    return false;
  }
  reset() { this.count = 0; }
}

/** Tracks progress along a line, keeping it (mostly) monotonic. */
export class RouteProgress {
  constructor(line) {
    this.line = line;
    this.along = 0;
  }
  update(p) {
    const r = locateOnLine(this.line, p, { minAlong: this.along - 150, maxAlong: this.along + 8000 });
    // If the windowed match is poor, try the whole route (e.g. after a GPS gap).
    let best = r;
    if (r.dist > 80) {
      const g = locateOnLine(this.line, p);
      if (g.dist < r.dist - 40) best = g;
    }
    this.along = best.along;
    return { along: best.along, dist: best.dist, point: best.point, remaining: this.line.total - best.along };
  }
}
