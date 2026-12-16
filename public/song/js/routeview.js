// Renders the route result (summary, instructions, bridges & gates, warnings, disclaimer)
// into the side panel. Works for ok=true and ok=false router results.

import {
  esc, numVi, fmtDistance, fmtDuration, fmtClock, headroomClass, HEADROOM_COLORS, CONFIDENCE_VI,
  gateState, isLowConfidence,
} from "./format.js";
import { itemPoint } from "./nav.js";

const KIND_ICON = { depart: "▶", maneuver: "↱", bridge: "⌒", gate: "▮", wait: "⏸", arrive: "⚑" };

let tab = "instr";

/**
 * ctx: { units, savedLabel, onFly(point, index?), onSetDepart(iso), onNavigate(simulate), disclaimer }
 */
export function renderResult(el, model, ctx) {
  if (!model) { el.innerHTML = ""; return; }
  const r = model.result || {};
  const units = ctx.units;
  const disclaimer = r.disclaimer || ctx.disclaimer || "";
  const parts = [];
  if (ctx.savedLabel) {
    parts.push(`<p class="note small">Tuyến đã lưu lúc ${esc(ctx.savedLabel)}. Trạng thái cầu, cống có thể đã thay đổi.</p>`);
  }
  if (r.ok) parts.push(okSummary(r, model, units));
  else parts.push(failSummary(r, units));

  if (r.shorter_with_longer_wait && r.shorter_with_longer_wait.text) {
    parts.push(`<p class="note">${esc(r.shorter_with_longer_wait.text)}</p>`);
  }

  if (r.ok) {
    const instrs = model.instructions || [];
    const nb = (r.bridges || []).length + (r.gates || []).length;
    const nw = (r.warnings || []).length;
    parts.push(`<div class="tabs" role="tablist">
      <button role="tab" data-tab="instr" class="${tab === "instr" ? "on" : ""}">Chỉ dẫn (${instrs.length})</button>
      <button role="tab" data-tab="struct" class="${tab === "struct" ? "on" : ""}">Cầu, cống (${nb})</button>
      <button role="tab" data-tab="warn" class="${tab === "warn" ? "on" : ""}">Cảnh báo (${nw})</button></div>`);
    parts.push(`<div data-pane="instr" ${tab === "instr" ? "" : "hidden"}>${instrList(instrs)}</div>`);
    parts.push(`<div data-pane="struct" ${tab === "struct" ? "" : "hidden"}>${structList(r)}</div>`);
    parts.push(`<div data-pane="warn" ${tab === "warn" ? "" : "hidden"}>${warnList(r.warnings)}</div>`);
  } else if ((r.warnings || []).length) {
    parts.push(`<h3>Cảnh báo</h3>${warnList(r.warnings)}`);
  }
  parts.push(`<p class="note disclaimer"><b>Lưu ý:</b> ${esc(disclaimer)}</p>`);
  parts.push(`<p class="small muted">${esc(r.attribution || "© OpenStreetMap contributors (ODbL)")}</p>`);
  el.innerHTML = parts.join("");

  el.onclick = (e) => {
    const t = e.target.closest("[data-tab]");
    if (t) {
      tab = t.dataset.tab;
      el.querySelectorAll("[data-tab]").forEach((b) => b.classList.toggle("on", b === t));
      el.querySelectorAll("[data-pane]").forEach((p) => { p.hidden = p.dataset.pane !== tab; });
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
    const navb = e.target.closest("[data-nav]");
    if (navb) return ctx.onNavigate(navb.dataset.nav === "sim");
  };
}

function okSummary(r, model, units) {
  const minH = r.min_bridge_headroom_m;
  const hc = headroomClass(minH);
  const chips = [];
  chips.push(`<span class="chip">Chờ: ${esc(fmtDuration(r.wait_min || 0))}</span>`);
  chips.push(`<span class="chip">Qua âu: ${esc(fmtDuration(r.lock_delay_min || 0))}</span>`);
  if (minH != null) chips.push(`<span class="chip ${hc}">Tĩnh không dư thấp nhất: ${minH >= 0 ? "+" : ""}${numVi(minH, 2)} m</span>`);
  if (r.bridges_count != null) {
    const low = r.bridges_low_confidence ?? (r.bridges || []).filter((b) => isLowConfidence(b.confidence)).length;
    chips.push(`<span class="chip ${low ? "tight" : ""}">${low}/${r.bridges_count} cầu chỉ có số ước tính</span>`);
  }
  if (r.national_route_km != null) chips.push(`<span class="chip">Luồng quốc gia: ${esc(fmtDistance(r.national_route_km * 1000, units))}</span>`);
  return `<div class="summary">
    <div class="big">${esc(fmtDuration(r.duration_min))} · ${esc(fmtDistance((r.distance_km || 0) * 1000, units))}</div>
    <div class="times">Xuất phát <b>${esc(fmtClock(r.departure))}</b> → đến <b>${esc(fmtClock(r.eta, r.departure))}</b></div>
    <div class="chips">${chips.join("")}</div>
    <div class="actions">
      <button class="btn primary big" data-nav="gps" ${model.line ? "" : "disabled"}>Bắt đầu dẫn đường</button>
      <button class="btn" data-nav="sim" ${model.line ? "" : "disabled"}>Mô phỏng</button>
      <button class="btn" data-fly="fit">Xem toàn tuyến</button>
    </div></div>`;
}

function failSummary(r, units) {
  const out = [`<div class="fail"><div class="title">Không tìm được tuyến lúc ${esc(fmtClock(r.departure))}</div>`];
  const ed = r.earliest_departure;
  if (ed && ed.found && ed.text) {
    out.push(`<p style="font-weight:700">${esc(ed.text)}</p>
      <button class="btn primary big" data-depart="${esc(ed.depart)}">Đặt giờ xuất phát này (${esc(fmtClock(ed.depart, r.departure))})</button>`);
  } else if (ed && ed.text) {
    out.push(`<p>${esc(ed.text)}</p>`);
  } else if (ed && ed.static_block) {
    out.push(`<p>Có vật cản cố định (cầu thấp hoặc kênh hẹp) – đổi giờ cũng không qua được với phương tiện này.</p>`);
  }
  out.push(`</div>`);
  const reasons = r.no_route_reasons || [];
  if (reasons.length) {
    const first = reasons.slice(0, 6);
    const rest = reasons.slice(6);
    out.push(`<h3>Lý do</h3><ul class="list">${first.map(reasonLi).join("")}</ul>`);
    if (rest.length) out.push(`<details><summary class="btn small" style="margin-top:6px">Xem thêm ${rest.length} lý do</summary><ul class="list">${rest.map(reasonLi).join("")}</ul></details>`);
  }
  const blocks = r.blocks_on_shortest_route || [];
  if (blocks.length) {
    out.push(`<h3>Vật cản trên tuyến ngắn nhất (${blocks.length})</h3><ul class="list">${blocks.slice(0, 30).map((b) => {
      const p = itemPoint(b);
      return `<li><button ${p ? `data-fly="${p.join(",")}"` : ""}><span class="ico" style="background:#d32f2f">!</span>
        <span><b>${esc(b.name || "Vật cản")}</b><div class="meta">${esc(b.reason || "")}</div></span></button></li>`;
    }).join("")}</ul>`);
  }
  if (r.shortest_unconstrained_km) {
    out.push(`<p class="small muted">Tuyến ngắn nhất nếu không có ràng buộc: ${esc(fmtDistance(r.shortest_unconstrained_km * 1000, units))}.</p>`);
  }
  return out.join("");
}

const reasonLi = (t) => `<li><div class="item"><span class="ico" style="background:#d32f2f">!</span><span>${esc(t)}</span></div></li>`;

function instrList(instrs) {
  if (!instrs.length) return `<p class="muted">Không có chỉ dẫn.</p>`;
  return `<ul class="list">${instrs.map((it, i) => {
    const p = it.point;
    let color = "var(--route)";
    if (it.kind === "bridge") color = HEADROOM_COLORS[headroomClass(it.headroom_m)];
    if (it.kind === "gate") color = gateState(it.state).color;
    if (it.kind === "wait") color = "#ef6c00";
    if (it.kind === "arrive") color = "#c62828";
    if (it.kind === "depart") color = "#1b8a3a";
    const meta = [it.time ? fmtClock(it.time) : null, it.at_km != null ? `km ${numVi(it.at_km, 1)}` : null].filter(Boolean).join(" · ");
    return `<li data-i="${i}"><button ${p ? `data-fly="${p.join(",")}"` : ""}>
      <span class="ico ${it.kind === "bridge" ? "bridge" : ""}" style="background:${color}">${KIND_ICON[it.kind] || "•"}</span>
      <span><span>${esc(it.text)}</span><div class="meta">${esc(meta)}</div></span></button></li>`;
  }).join("")}</ul>`;
}

function structList(r) {
  const rows = [];
  for (const g of r.gates || []) {
    const p = itemPoint(g);
    const st = gateState(g.state);
    rows.push({ at: g.at_km ?? 0, html: `<li><button ${p ? `data-fly="${p.join(",")}"` : ""}>
      <span class="ico" style="background:${st.color}">▮</span>
      <span><b>${esc(g.name || g.title)}</b> – ${esc(st.text)}<div class="meta">${esc(g.text || "")}${g.reason ? " " + esc(g.reason) : ""}</div></span></button></li>` });
  }
  for (const b of r.bridges || []) {
    const p = itemPoint(b);
    const cls = headroomClass(b.headroom_m);
    const conf = CONFIDENCE_VI[b.confidence] || b.confidence || "";
    rows.push({ at: b.at_km ?? 0, html: `<li><button ${p ? `data-fly="${p.join(",")}"` : ""}>
      <span class="ico bridge" style="background:${HEADROOM_COLORS[cls]}">⌒</span>
      <span><b>${esc(b.title || b.name || "Cầu không tên")}</b>
      <div class="meta">Tĩnh không ~${numVi(b.clearance_now_m, 2)} m, dư <b style="color:${HEADROOM_COLORS[cls]}">${b.headroom_m >= 0 ? "+" : ""}${numVi(b.headroom_m, 2)} m</b>
      · ${esc(conf)}${b.time ? " · qua lúc " + esc(fmtClock(b.time)) : ""}</div></span></button></li>` });
  }
  rows.sort((a, b) => a.at - b.at);
  const legend = `<div class="legend" style="margin:6px 0">
    <span><span class="sw" style="background:${HEADROOM_COLORS.ok}"></span>dư ≥ 1 m</span>
    <span><span class="sw" style="background:${HEADROOM_COLORS.tight}"></span>sát (&lt; 1 m)</span>
    <span><span class="sw" style="background:${HEADROOM_COLORS.block}"></span>không qua được</span>
    <span>viền đen = chỉ ước tính</span></div>`;
  return legend + (rows.length ? `<ul class="list">${rows.map((x) => x.html).join("")}</ul>` : `<p class="muted">Không qua cầu hay cống nào.</p>`);
}

function warnList(w) {
  if (!w || !w.length) return `<p class="muted">Không có cảnh báo.</p>`;
  return `<ul class="list">${w.map((t) => `<li><div class="item"><span class="ico" style="background:#e0a100;color:#222">!</span><span>${esc(t)}</span></div></li>`).join("")}</ul>`;
}
