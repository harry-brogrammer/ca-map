// Route result in the panel: one compact summary card (ETA, duration, distance, ≤ 4 chips, Đi thôi /
// Chạy thử), one call-to-action card for alternatives, a modern step list (big maneuver icon + one short
// line, bridges/gates as thin sub-rows, tap to expand the router's full text), then collapsed rows for
// bridges & gates, warnings ("Lưu ý (n)") and the router disclaimer ("Lưu ý an toàn", always present).
// Works for ok=true and ok=false router results.

import {
  esc, numVi, fmtDistance, fmtDuration, fmtClock, headroomClass, HEADROOM_COLORS, CONFIDENCE_VI,
  gateState, isLowConfidence,
} from "./format.js";
import { itemPoint } from "./nav.js";
import { groupSteps, headroomText, shortText, stepIcon } from "./steps.js";
import { maneuverSvg, uiSvg } from "./icons.js";

const ICO = (k) => uiSvg(k);
const MAX_SUBS = 2;

/** "02:00 ngày 17/12" -> { time: "02:00", day: "ngày 17/12" } */
function clockParts(iso, ref) {
  const s = fmtClock(iso, ref);
  const m = /^(\d{2}:\d{2})(?: (ngày .+))?$/.exec(s);
  return m ? { time: m[1], day: m[2] || "" } : { time: s, day: "" };
}

/**
 * ctx: { units, savedLabel, onFly(point), onSetDepart(iso), onNavigate(simulate), onLongerWait(maxWaitMin),
 *        onVessel(), disclaimer, toLabel, vesselLabel }
 */
export function renderResult(el, model, ctx) {
  if (!model) { el.innerHTML = ""; return; }
  const r = model.result || {};
  const units = ctx.units;
  const disclaimer = r.disclaimer || ctx.disclaimer || "";
  const parts = [];
  if (r.ok) parts.push(okSummary(r, model, ctx));
  else parts.push(failSummary(r, ctx));

  const alt = r.shorter_with_longer_wait;
  if (alt && alt.text) parts.push(longerWaitCta(alt));

  if (r.ok) {
    parts.push(stepList(model, ctx));
    const nb = (r.bridges || []).length + (r.gates || []).length;
    if (nb) {
      parts.push(fold("struct", "bridge", `Cầu, cống trên tuyến (${nb})`, "Màu: xanh dư ≥ 1 m, vàng sát, đỏ không qua", structList(r)));
    }
  } else {
    parts.push(reasonsFold(r, units));
  }
  const warns = r.warnings || [];
  if (warns.length) {
    parts.push(fold("warn", "warn", `Lưu ý (${warns.length})`, warns[0],
      `<ul>${warns.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>`));
  }
  parts.push(fold("safety", "info", "Lưu ý an toàn", disclaimer, `<p class="disclaimer-box">${esc(disclaimer)}</p>`, false));
  parts.push(`<p class="attrib">Bản đồ ${esc(r.attribution || "© OpenStreetMap contributors (ODbL)")}</p>`);
  el.innerHTML = parts.join("");

  el.onclick = (e) => {
    const row = e.target.closest(".step-row");
    if (row) {
      const li = row.closest(".step");
      const open = !li.classList.contains("open");
      li.classList.toggle("open", open);
      row.setAttribute("aria-expanded", String(open));
      li.querySelector(".step-detail").hidden = !open;
      return;
    }
    const fly = e.target.closest("[data-fly]");
    if (fly) {
      el.querySelectorAll("li.active").forEach((li) => li.classList.remove("active"));
      fly.closest("li")?.classList.add("active");
      ctx.onFly(fly.dataset.fly.split(",").map(Number));
      return;
    }
    const dep = e.target.closest("[data-depart]");
    if (dep) return ctx.onSetDepart(dep.dataset.depart);
    const lw = e.target.closest("[data-longer]");
    if (lw) return ctx.onLongerWait && ctx.onLongerWait(+lw.dataset.longer);
    const vb = e.target.closest("[data-vessel]");
    if (vb) return ctx.onVessel && ctx.onVessel();
    const navb = e.target.closest("[data-nav]");
    if (navb) return ctx.onNavigate(navb.dataset.nav === "sim");
  };
}

// ------------------------------------------------------------------------------------------
// summary (ok)

function okSummary(r, model, ctx) {
  const units = ctx.units;
  const eta = clockParts(r.eta, r.departure);
  const chips = summaryChips(r);
  return `<div class="sum" data-peek>
    ${ctx.savedLabel ? `<span class="saved-tag">${ICO("saved")} Tuyến đã lưu lúc ${esc(ctx.savedLabel)} – cầu, cống có thể đã khác</span>` : ""}
    <div class="sum-top" data-grab><div class="sum-eta">${esc(eta.time)}<small>tới nơi${eta.day ? " " + esc(eta.day) : ""}</small></div></div>
    <div class="sum-line">${esc(fmtDuration(r.duration_min))}<span class="sep">·</span>${esc(fmtDistance((r.distance_km || 0) * 1000, units))}<span class="sep">·</span><span class="muted">đi ${esc(fmtClock(r.departure))}</span></div>
    ${chips.length ? `<div class="chips">${chips.join("")}</div>` : ""}
    <div class="actions">
      <button class="btn primary big" type="button" data-nav="gps" ${model.line ? "" : "disabled"}>${ICO("go")} Đi thôi</button>
      <button class="btn big outline" type="button" data-nav="sim" ${model.line ? "" : "disabled"}>${ICO("play")} Chạy thử</button>
      <button class="round" type="button" data-fly="fit" aria-label="Xem toàn tuyến" title="Xem toàn tuyến">${ICO("overview")}</button>
    </div></div>`;
}

/** At most 4 chips: wait / lock, lowest bridge headroom, estimated bridges, unknown gates. */
export function summaryChips(r) {
  const chips = [];
  const chip = (cls, icon, text) => `<span class="chip ${cls}">${maneuverSvg(icon)}${esc(text)}</span>`;
  const wait = +(r.wait_min || 0);
  const lock = +(r.lock_delay_min || 0);
  if (wait > 0) chips.push(chip("wait", "wait", `Chờ con nước, cống ~${fmtDuration(wait)}`));
  if (lock > 0) chips.push(chip("wait", "lock", `Qua âu ~${fmtDuration(lock)}`));
  const minH = r.min_bridge_headroom_m;
  if (minH != null) {
    const cls = headroomClass(minH);
    const t = minH < 0 ? "Có cầu không qua được" : minH < 1 ? `Cầu thấp nhất chỉ dư ${headroomText(minH)}` : `Cầu thấp nhất còn dư ${headroomText(minH)}`;
    chips.push(chip(cls, "bridge", t));
  }
  const nb = r.bridges_count ?? (r.bridges || []).length;
  if (nb) {
    const low = r.bridges_low_confidence ?? (r.bridges || []).filter((b) => isLowConfidence(b.confidence)).length;
    if (low) chips.push(chip("tight", "warn", `${low}/${nb} cầu là số ước tính`));
  }
  const unk = (r.gates || []).filter((g) => g.state === "unknown").length;
  if (unk) chips.push(chip("tight", "gate", `${unk} cống chưa rõ đóng/mở`));
  return chips.slice(0, 4);
}

function longerWaitCta(alt) {
  const earlier = alt.earlier_by_min != null ? fmtDuration(alt.earlier_by_min) : null;
  const stop = alt.longest_stop_min != null ? fmtDuration(alt.longest_stop_min) : null;
  const need = alt.longest_stop_min != null ? Math.min(720, Math.ceil(alt.longest_stop_min / 10) * 10 + 10) : null;
  const sub = [alt.distance_km != null ? `tuyến ngắn ${fmtDistance(alt.distance_km * 1000)}` : null, stop ? `chờ một lần ${stop}` : null]
    .filter(Boolean).join(", ");
  return `<div class="cta" title="${esc(alt.text)}"><div class="cta-ico">${ICO("shuffle")}</div>
    <div class="cta-txt"><b>Chịu chờ lâu hơn${earlier ? `, tới sớm hơn ${esc(earlier)}` : ""}</b><span>${esc(sub || alt.text)}</span></div>
    ${need ? `<button class="btn primary small" type="button" data-longer="${need}">Đi tuyến này</button>` : ""}</div>`;
}

// ------------------------------------------------------------------------------------------
// summary (no route)

function failSummary(r, ctx) {
  const ed = r.earliest_departure || {};
  const dep = fmtClock(r.departure);
  let title = "Không tìm được tuyến";
  let fix = "";
  if (ed.found && ed.depart) {
    title = `Lúc ${dep} chưa đi được`;
    const d = clockParts(ed.depart, r.departure);
    const e = ed.eta ? clockParts(ed.eta, ed.depart) : null;
    const extra = [e ? `tới nơi ${e.time}${e.day ? " " + e.day : ""}` : null, ed.distance_km != null ? fmtDistance(ed.distance_km * 1000, ctx.units) : null]
      .filter(Boolean).join(" · ");
    fix = `<div class="fix"><div class="fix-sub">Sớm nhất có thể đi lúc</div>
      <div class="fix-big">${esc(d.time)} <small>${esc(d.day)}</small></div>
      ${extra ? `<div class="fix-sub">${esc(extra)}</div>` : ""}
      <button class="btn primary big" type="button" data-depart="${esc(ed.depart)}">${ICO("clock")} Đặt giờ đi ${esc(d.time)}</button></div>`;
  } else if (ed.static_block) {
    title = "Ghe này không qua được";
    fix = `<div class="fix none"><b>Đổi giờ cũng không qua được.</b>
      <div class="fix-sub">Trên mọi tuyến đều có cầu quá thấp hoặc kênh quá hẹp so với ghe của bạn. Thử ghe thấp, nhỏ hơn hoặc chọn nơi khác.</div>
      <button class="btn outline" type="button" data-vessel>${ICO("boat")} Đổi ghe</button></div>`;
  } else if (ed.text) {
    fix = `<p class="note">${esc(ed.text)}</p>`;
  }
  return `<div class="fail" data-peek>
    ${ctx.savedLabel ? `<span class="saved-tag">${ICO("saved")} Tuyến đã lưu lúc ${esc(ctx.savedLabel)}</span>` : ""}
    <div class="fail-head" data-grab><div class="fail-ico">${maneuverSvg("warn")}</div>
      <div><div class="fail-title">${esc(title)}</div><div class="fail-sub">${esc(ctx.vesselLabel || "")}${ctx.vesselLabel ? " · " : ""}đi lúc ${esc(dep)}</div></div></div>
    ${fix}</div>`;
}

const cleanReason = (t) => String(t || "").replace(/^\d+_\d+: bề rộng/, "Kênh hẹp: bề rộng");

function reasonsFold(r, units) {
  const reasons = r.no_route_reasons || [];
  const blocks = r.blocks_on_shortest_route || [];
  if (!reasons.length && !blocks.length) return "";
  const body = [];
  if (blocks.length) {
    body.push(`<b>Vướng trên tuyến ngắn nhất (${blocks.length})</b><ul class="list">${blocks.slice(0, 30).map((b) => {
      const p = itemPoint(b);
      return `<li><button type="button" ${p ? `data-fly="${p.join(",")}"` : ""}><span class="ico" style="background:var(--block)">${maneuverSvg(b.kind === "gate" ? "gate" : "bridge")}</span>
        <span><b>${esc(b.name || (b.kind === "gate" ? "Cống" : "Cầu không tên"))}</b><div class="meta">${esc(cleanReason(b.reason))}</div></span></button></li>`;
    }).join("")}</ul>`);
  }
  if (reasons.length) {
    body.push(`<b>Lý do</b><ul>${reasons.slice(0, 20).map((t) => `<li>${esc(cleanReason(t))}</li>`).join("")}</ul>`);
  }
  if (r.shortest_unconstrained_km) {
    body.push(`<p class="muted small" style="margin:0">Tuyến ngắn nhất nếu không vướng gì: ${esc(fmtDistance(r.shortest_unconstrained_km * 1000, units))}.</p>`);
  }
  const n = blocks.length || reasons.length;
  return fold("why", "warn", `Vì sao? (${n})`, cleanReason(blocks[0] ? blocks[0].reason : reasons[0]), body.join(""));
}

// ------------------------------------------------------------------------------------------
// steps

function stepList(model, ctx) {
  const instrs = model.instructions || [];
  if (!instrs.length) return `<p class="muted">Không có chỉ dẫn.</p>`;
  const groups = groupSteps(instrs, { units: ctx.units });
  const rows = groups.map((g, k) => stepRow(g, k, instrs, ctx)).join("");
  const est = (model.result.bridges || []).some((b) => isLowConfidence(b.confidence));
  return `<div class="sec-title"><h3>Các bước</h3><span class="muted small">${groups.filter((g) => g.kind !== "none").length} bước</span></div>
    <p class="hint" style="margin-top:-6px">Chạm vào bước để xem chi tiết.${est ? " Dấu ~ là số ước tính: tự quan sát trước khi qua cầu." : ""}</p>
    <ol class="steps">${rows}</ol>`;
}

function stepRow(g, k, instrs, ctx) {
  const lead = instrs[g.lead] || {};
  const hhmm = (iso) => (/T(\d{2}:\d{2})/.exec(iso || "") || [])[1] || "";
  let meta = g.meta || "";
  if (g.kind === "arrive" && ctx.toLabel) meta = [ctx.toLabel, meta].filter(Boolean).join(" · ");
  const subs = pickSubs(g.subs);
  const subHtml = subs.shown.map((s) => `<span class="sub t-${s.tone}"${s.lowconf ? ' title="Số tĩnh không ước tính – tự quan sát trước khi qua"' : ""}><span class="s-ico">${maneuverSvg(s.icon)}</span>
      <span>${esc(s.lowconf ? s.short.replace(/ dư (\d)/, " dư ~$1") : s.short)}</span></span>`).join("") +
    (subs.more ? `<span class="sub-more">+ ${subs.more} cầu, cống khác</span>` : "");
  const side = g.kind === "none" ? "" : `<span class="step-side">${g.dist ? `<b>${esc(g.dist)}</b>` : ""}<span>${esc(hhmm(g.time))}</span></span>`;
  const main = g.kind === "none" ? "" : `<span class="step-line">${esc(g.short)}</span>${meta ? `<span class="step-meta">${esc(meta)}</span>` : ""}`;
  // details: the router's full text for every merged instruction and sub-row
  const det = [];
  for (const i of g.idxs) if (instrs[i] && instrs[i].text) det.push(`<p>${esc(instrs[i].text)}</p>`);
  for (const s of g.subs) {
    const it = instrs[s.idx];
    if (it && it.text) det.push(`<p><b>${esc(s.short)}.</b> ${esc(it.text)}${it.kind === "gate" && it.reason ? " " + esc(it.reason) : ""}</p>`);
  }
  const p = lead.point || itemPoint(lead);
  if (p) det.push(`<button class="btn small outline" type="button" data-fly="${p.join(",")}">${ICO("pin")} Xem trên bản đồ</button>`);
  return `<li class="step" data-g="${k}">
    <button class="step-row" type="button" aria-expanded="false">
      ${g.kind === "none" ? "" : `<span class="m-ico t-${g.kind === "depart" ? "depart" : g.kind === "arrive" ? "arrive" : g.tone}">${maneuverSvg(g.icon)}</span>`}
      <span class="step-main" ${g.kind === "none" ? 'style="padding-left:58px"' : ""}>${main}${subHtml ? `<span class="subs">${subHtml}</span>` : ""}</span>
      ${side}
    </button>
    <div class="step-detail" hidden>${det.join("")}</div></li>`;
}

/** Show up to MAX_SUBS sub-rows, the important ones (not "ok") first, in route order. */
function pickSubs(subs) {
  if (subs.length <= MAX_SUBS) return { shown: subs, more: 0 };
  const imp = subs.filter((s) => s.tone !== "ok");
  const keep = new Set(imp.slice(0, MAX_SUBS).map((s) => s.idx));
  for (const s of subs) { if (keep.size >= MAX_SUBS) break; keep.add(s.idx); }
  const shown = subs.filter((s) => keep.has(s.idx));
  return { shown, more: subs.length - shown.length };
}

// ------------------------------------------------------------------------------------------
// folds

function fold(cls, icon, title, preview, body, open = false) {
  return `<details class="fold ${cls}" ${open ? "open" : ""}><summary>
    <span class="f-ico">${maneuverSvg(icon)}</span>
    <span class="f-txt">${esc(title)}${preview ? `<small>${esc(preview)}</small>` : ""}</span>
    <span class="chev">${ICO("down")}</span></summary>
    <div class="fold-body">${body}</div></details>`;
}

function structList(r) {
  const rows = [];
  for (const g of r.gates || []) {
    const p = itemPoint(g);
    const st = gateState(g.state);
    rows.push({ at: g.at_km ?? 0, html: `<li><button type="button" ${p ? `data-fly="${p.join(",")}"` : ""}>
      <span class="ico" style="background:${st.color}">${maneuverSvg(stepIcon({ kind: "gate", state: g.state }))}</span>
      <span><b>${esc(shortText({ kind: "gate", ...g }))}</b><div class="meta">${esc(st.text)}${g.reason ? " · " + esc(g.reason) : ""}</div></span></button></li>` });
  }
  for (const b of r.bridges || []) {
    const p = itemPoint(b);
    const cls = headroomClass(b.headroom_m);
    const conf = CONFIDENCE_VI[b.confidence] || b.confidence || "";
    rows.push({ at: b.at_km ?? 0, html: `<li><button type="button" ${p ? `data-fly="${p.join(",")}"` : ""}>
      <span class="ico" style="background:${HEADROOM_COLORS[cls]}${isLowConfidence(b.confidence) ? ";box-shadow:0 0 0 2px var(--fg)" : ""}">${maneuverSvg("bridge")}</span>
      <span><b>${esc(b.title || b.name || "Cầu không tên")}</b>
      <div class="meta">Tĩnh không ~${numVi(b.clearance_now_m, 1)} m · dư <b style="color:${HEADROOM_COLORS[cls]}">${b.headroom_m >= 0 ? "+" : ""}${numVi(b.headroom_m, 1)} m</b>
      · ${esc(conf)}${b.time ? " · qua lúc " + esc(fmtClock(b.time)) : ""}</div></span></button></li>` });
  }
  rows.sort((a, b) => a.at - b.at);
  const legend = `<div class="legend">
    <span><span class="sw" style="background:${HEADROOM_COLORS.ok}"></span>dư ≥ 1 m</span>
    <span><span class="sw" style="background:${HEADROOM_COLORS.tight}"></span>sát (&lt; 1 m)</span>
    <span><span class="sw" style="background:${HEADROOM_COLORS.block}"></span>không qua được</span>
    <span>viền đậm = chỉ ước tính</span></div>`;
  return legend + `<ul class="list">${rows.map((x) => x.html).join("")}</ul>`;
}
