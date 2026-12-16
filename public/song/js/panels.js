// Sheets: layers, offline packages, settings, official data lists.

import { $, openSheet, toast, fillIcons } from "./ui.js";
import { uiSvg } from "./icons.js";
import { esc, numVi, gateState, GATE_STATE, HEADROOM_COLORS } from "./format.js";
import { api } from "./api.js";
import * as mv from "./mapview.js";
import { listDownloaded, downloadPackage, deletePackage, absUrl } from "./tilecache.js";
import { voiceStatus, voiceName, speak } from "./voice.js";
import { clearLastRoute } from "./store.js";

// ------------------------------------------------------------------------------------------
// layers

const LAYERS = [
  { key: "bridges", icon: "bridge", title: "Cầu", sub: "Tĩnh không ước tính; màu theo độ tin cậy của số liệu.",
    legend: [["#1b7a2e", "đã kiểm chứng"], ["#43a047", "chính thức"], ["#f2a900", "ước tính"], ["#ef6c00", "mặc định"], ["#9e9e9e", "chưa có"]] },
  { key: "gates", icon: "gate", title: "Cống, âu thuyền", sub: "Đóng hay mở lúc này (ước tính theo lịch vận hành, thông báo).",
    legend: Object.values(GATE_STATE).map((s) => [s.color, s.text]) },
  { key: "ferry", icon: "ferry", title: "Bến phà, bến đò", sub: "Tuyến phà và bến phà, bến đò." },
  { key: "levels", icon: "level", title: "Mực nước", sub: "Mực nước đã đo và bản tin dự báo, kèm nguồn và giờ phát hành.", official: true },
  { key: "salinity", icon: "salt", title: "Độ mặn", sub: "Bản tin dự báo độ mặn lớn nhất theo kỳ, kèm nguồn.", official: true,
    legend: [["#1b8a3a", "< 1 ‰"], ["#e0a100", "1–4 ‰"], ["#d32f2f", "≥ 4 ‰"]] },
];

const loaded = { gates: false, levels: false, salinity: false };
let levelsCache = null;
let salinityCache = null;

export async function applyLayer(key, on) {
  mv.setGroupVisible(key, on);
  if (!on) return;
  try {
    if (key === "gates" && !loaded.gates) {
      mv.setGatesLive(await api.gates());
      loaded.gates = true;
      mv.setGroupVisible("gates", true);
    } else if (key === "levels" && !loaded.levels) {
      levelsCache = await api.levels();
      mv.setLevels(levelsCache);
      loaded.levels = true;
    } else if (key === "salinity" && !loaded.salinity) {
      salinityCache = await api.salinity();
      mv.setSalinity(salinityRows(salinityCache));
      loaded.salinity = true;
    }
  } catch (e) {
    if (key !== "gates") toast(`Không tải được lớp ${key === "levels" ? "mực nước" : "độ mặn"}: ${e.message}`, 5000);
  }
}

function salinityRows(d) {
  if (!d) return [];
  if (Array.isArray(d)) return d;
  return d.forecast || d.rows || d.stations || [];
}

/** Reload server-backed layers (e.g. gate states change with time). */
export function refreshLiveLayers(settings) {
  loaded.gates = false;
  if (settings.layers.gates) applyLayer("gates", true);
}

export function openLayers(settings, save) {
  const body = $("#layers-body");
  body.innerHTML = `<div>` + LAYERS.map((l) => `
    <label class="toggle">
      <span class="lyr">${uiSvg(l.icon)}</span>
      <span class="txt"><b>${esc(l.title)}</b>${l.official ? '<span class="official">Số liệu chính thức của cơ quan KTTV</span>' : ""}
      <span class="sub-t">${esc(l.sub)}</span>
      ${l.legend ? `<span class="legend">${l.legend.map(([c, t]) => `<span><span class="sw" style="background:${c}"></span>${esc(t)}</span>`).join("")}</span>` : ""}
      ${l.official ? `<button class="btn small outline" type="button" data-list="${l.key}" style="margin-top:8px">Xem danh sách trạm</button>` : ""}
      </span>
      <input type="checkbox" data-layer="${l.key}" ${settings.layers[l.key] ? "checked" : ""} aria-label="${esc(l.title)}">
    </label>`).join("") + `</div>` +
    `<p class="hint">Cầu trên tuyến đã tìm: <span class="sw" style="background:${HEADROOM_COLORS.ok}"></span>dư ≥ 1 m
     <span class="sw" style="background:${HEADROOM_COLORS.tight}"></span>sát &lt; 1 m <span class="sw" style="background:${HEADROOM_COLORS.block}"></span>không qua được.</p>`;
  body.onchange = (e) => {
    const cb = e.target.closest("[data-layer]");
    if (!cb) return;
    settings.layers[cb.dataset.layer] = cb.checked;
    save();
    applyLayer(cb.dataset.layer, cb.checked);
  };
  body.onclick = (e) => {
    const b = e.target.closest("[data-list]");
    if (!b) return;
    e.preventDefault();
    if (b.dataset.list === "levels") openLevelsList();
    else openSalinityList();
  };
  openSheet("sheet-layers");
}

async function openLevelsList() {
  $("#h-info").textContent = "Mực nước – số liệu chính thức";
  const body = $("#info-body");
  body.innerHTML = `<p><span class="spinner"></span> Đang tải…</p>`;
  openSheet("sheet-info");
  try {
    levelsCache = levelsCache || await api.levels();
    const st = levelsCache.stations || [];
    body.innerHTML = `<p class="note"><span class="official">Số liệu chính thức của cơ quan KTTV</span><br>${esc(levelsCache.note || "")}</p>` +
      st.map((s) => `<div class="pkg">${mv.levelHtml(s)}</div>`).join("");
  } catch (e) {
    body.innerHTML = `<p class="note err">${esc(e.message)}</p>`;
  }
}

async function openSalinityList() {
  $("#h-info").textContent = "Độ mặn – số liệu chính thức";
  const body = $("#info-body");
  body.innerHTML = `<p><span class="spinner"></span> Đang tải…</p>`;
  openSheet("sheet-info");
  try {
    salinityCache = salinityCache || await api.salinity();
    const rows = salinityRows(salinityCache);
    body.innerHTML = `<p class="note"><span class="official">Số liệu chính thức của cơ quan KTTV</span><br>${esc(salinityCache.note || "")}</p>
      <table class="kv"><tr><th>Trạm</th><th>Thời kỳ</th><th>Mặn lớn nhất</th><th>Phát hành</th></tr>
      ${rows.map((r) => `<tr><td>${esc(r.station)}</td><td>${esc(dm(r.period_start))}–${esc(dm(r.period_end))}</td>
        <td><b>${numVi(r.salinity_max_permille, 1)} ‰</b></td>
        <td>${esc(mv.fmtIssued(r.issued_at))}${r.source_url && /^https?:/.test(r.source_url) ? ` · <a href="${esc(r.source_url)}" target="_blank" rel="noopener noreferrer">nguồn</a>` : ""}<br><span class="muted">${esc(r.source || "")}</span></td></tr>`).join("")}</table>`;
  } catch (e) {
    body.innerHTML = `<p class="note err">${esc(e.message)}</p>`;
  }
}
const dm = (d) => (d ? String(d).split("-").reverse().slice(0, 2).join("/") : "");

// ------------------------------------------------------------------------------------------
// offline packages

const downloading = new Map(); // url -> {loaded,total,ctl}

const mb = (b) => (b ? `${numVi(b / 1048576, b < 10485760 ? 1 : 0)} MB` : "–");

let offlineOpts = {};
export async function openOffline(meta, opts = {}) {
  offlineOpts = opts;
  openSheet("sheet-offline");
  await renderOffline(meta);
}

async function renderOffline(meta) {
  const routingNote = offlineOpts.local
    ? "Bản web tìm đường ngay trên máy bạn; dữ liệu tìm đường được lưu lại sau lần dùng đầu tiên."
    : "<b>Tìm đường vẫn cần kết nối tới máy chủ caMap</b>; tuyến đã tìm gần nhất được lưu và xem lại được khi ngoại tuyến.";
  const body = $("#offline-body");
  const pkgs = (meta && meta.packages) || [];
  const have = await listDownloaded();
  let est = "";
  try {
    const e = await navigator.storage.estimate();
    est = `Đã dùng ${mb(e.usage)} / còn trống khoảng ${mb(e.quota - e.usage)}.`;
  } catch { /* ignore */ }
  body.innerHTML = `
    <p class="note">Tải trước khi còn sóng để ra sông vẫn xem được bản đồ.
      ${routingNote}</p>
    ${pkgs.length ? "" : `<p class="note warn">Chưa có danh sách gói (cần kết nối máy chủ lần đầu).</p>`}
    ${pkgs.map((p) => {
      const url = absUrl(p.url);
      const h = have.get(url);
      const d = downloading.get(url);
      return `<div class="pkg" data-url="${esc(url)}">
        <div class="top"><div><b>${esc(p.name || p.id)}</b><div class="small muted">${mb(p.bytes)}${h ? ` · đã tải${h.downloadedAt ? " " + esc(new Date(h.downloadedAt).toLocaleDateString("vi-VN")) : ""}` : ""}</div></div>
        ${d ? `<button class="btn small outline" type="button" data-cancel>Hủy</button>`
          : h ? `<button class="btn small outline" type="button" data-del>Xóa</button>` : `<button class="btn primary small" type="button" data-dl data-bytes="${p.bytes || 0}">${uiSvg("download")} Tải</button>`}
        </div>
        ${d ? `<progress max="${d.total || 1}" value="${d.loaded}"></progress><div class="small muted" data-pct>${pct(d)}</div>` : ""}
      </div>`;
    }).join("")}
    <p class="hint">${esc(est)} Gói “Tổng quan” (nhỏ) được tải kèm tự động.</p>`;
  body.onclick = async (e) => {
    const box = e.target.closest(".pkg");
    if (!box) return;
    const url = box.dataset.url;
    if (e.target.closest("[data-dl]")) {
      startDownload(meta, url, +e.target.closest("[data-dl]").dataset.bytes);
      const ov = pkgs.find((p) => /overview/.test(p.id || p.url));
      if (ov && absUrl(ov.url) !== url && !have.has(absUrl(ov.url)) && !downloading.has(absUrl(ov.url))) startDownload(meta, absUrl(ov.url), ov.bytes);
      renderOffline(meta);
    } else if (e.target.closest("[data-cancel]")) {
      downloading.get(url)?.ctl.abort();
    } else if (e.target.closest("[data-del]")) {
      await deletePackage(url);
      toast("Đã xóa gói bản đồ.");
      renderOffline(meta);
    }
  };
}

const pct = (d) => (d.total ? `${Math.floor((d.loaded / d.total) * 100)}% · ${mb(d.loaded)} / ${mb(d.total)}` : mb(d.loaded));

async function startDownload(meta, url, bytes) {
  if (downloading.has(url)) return;
  try { await navigator.storage?.persist?.(); } catch { /* ignore */ }
  const ctl = new AbortController();
  const d = { loaded: 0, total: bytes || 0, ctl };
  downloading.set(url, d);
  let lastPaint = 0;
  try {
    await downloadPackage(url, {
      expectedBytes: bytes,
      signal: ctl.signal,
      onProgress: (loaded, total) => {
        d.loaded = loaded; d.total = total;
        const now = performance.now();
        if (now - lastPaint < 150) return;
        lastPaint = now;
        const box = document.querySelector(`.pkg[data-url="${CSS.escape(url)}"]`);
        if (box) {
          const pr = box.querySelector("progress");
          if (pr) { pr.max = total || 1; pr.value = loaded; }
          const t = box.querySelector("[data-pct]");
          if (t) t.textContent = pct(d);
        }
      },
    });
    toast("Đã tải xong gói bản đồ ngoại tuyến.");
  } catch (e) {
    toast(ctl.signal.aborted ? "Đã hủy tải." : `Lỗi tải: ${e.message}`, 5000);
  } finally {
    downloading.delete(url);
    if (!$("#sheet-offline").hidden) renderOffline(meta);
  }
}

// ------------------------------------------------------------------------------------------
// settings

export function openSettings(settings, save, meta, { onChange }) {
  const body = $("#settings-body");
  const vs = voiceStatus();
  const margin = settings.safety_margin_m ?? meta?.safety_margin_m ?? 0.5;
  body.innerHTML = `
    <div class="field"><span class="lbl">Đơn vị đường dài</span>
      <div class="seg" data-set="units">
        <button data-v="metric" class="${settings.units === "metric" ? "on" : ""}">km / m</button>
        <button data-v="nautical" class="${settings.units === "nautical" ? "on" : ""}">Hải lý</button></div></div>
    <div class="field"><span class="lbl">Chế độ đêm</span>
      <div class="seg" data-set="night">
        <button data-v="auto" class="${settings.night === "auto" ? "on" : ""}">Tự động<small>18:00–6:00</small></button>
        <button data-v="on" class="${settings.night === "on" ? "on" : ""}">Bật</button>
        <button data-v="off" class="${settings.night === "off" ? "on" : ""}">Tắt</button></div></div>
    <div>
    <label class="toggle"><span class="lyr">${uiSvg("sound")}</span>
      <span class="txt"><b>Giọng nói dẫn đường</b><span class="sub-t">${vs === "voice" ? "Giọng: " + esc(voiceName()) : vs === "text-only" ? "Máy chưa có giọng tiếng Việt – chỉ hiện chữ. (Cài giọng Tiếng Việt trong cài đặt máy để nghe.)" : "Trình duyệt không hỗ trợ giọng nói."}</span>
      <button class="btn small outline" type="button" data-test-voice style="margin-top:8px" ${vs === "voice" ? "" : "disabled"}>Nghe thử</button></span>
      <input type="checkbox" data-check="voice" ${settings.voice ? "checked" : ""} aria-label="Giọng nói dẫn đường"></label>
    <label class="toggle"><span class="lyr">${uiSvg("heading")}</span>
      <span class="txt"><b>Bản đồ xoay theo hướng đi</b><span class="sub-t">Khi dẫn đường</span></span>
      <input type="checkbox" data-check="headingUp" ${settings.headingUp ? "checked" : ""} aria-label="Bản đồ xoay theo hướng đi"></label>
    </div>
    <div class="field"><label for="set-margin">Chừa thêm khi qua cầu (m)</label>
      <input id="set-margin" type="number" inputmode="decimal" step="0.1" min="0" max="3" value="${margin}">
      <small>Biên an toàn cộng vào chiều cao ghe khi xét cầu. Mặc định ${numVi(meta?.safety_margin_m ?? 0.5, 1)} m.</small></div>
    <div class="field"><label for="set-sim">Tốc độ chạy thử (lần tốc độ ghe)</label>
      <select id="set-sim">${[1, 5, 20, 60, 200].map((m) => `<option value="${m}" ${+settings.simMult === m ? "selected" : ""}>${m}×</option>`).join("")}</select></div>
    <button class="btn outline" type="button" data-clear-route>Xóa tuyến đã lưu</button>
    <h3>Giới thiệu</h3>
    <p class="hint" style="color:var(--fg)">caMap gợi ý tuyến đường thủy cho xuồng, ghe, sà lan ở Miền Tây và TP.HCM. Không cần tài khoản; mọi xử lý vị trí nằm trên máy của bạn.</p>
    <p class="disclaimer-box">${esc(meta?.disclaimer || "")}</p>
    <p class="hint">Bản đồ: ${esc(meta?.attribution || "© OpenStreetMap contributors (ODbL)")}. Số liệu mực nước, độ mặn: trích nguyên văn bản tin của cơ quan khí tượng thủy văn, kèm nguồn. caMap không tự dự báo mực nước.</p>`;
  const segs = body.querySelectorAll("[data-set]");
  segs.forEach((seg) => seg.addEventListener("click", (e) => {
    const b = e.target.closest("[data-v]");
    if (!b) return;
    settings[seg.dataset.set] = b.dataset.v;
    seg.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
    save(); onChange(seg.dataset.set);
  }));
  body.querySelectorAll("[data-check]").forEach((cb) => cb.addEventListener("change", () => {
    settings[cb.dataset.check] = cb.checked; save(); onChange(cb.dataset.check);
  }));
  $("#set-margin").addEventListener("change", (e) => {
    const v = parseFloat(e.target.value);
    settings.safety_margin_m = Number.isFinite(v) ? Math.max(0, Math.min(3, v)) : null;
    save(); onChange("safety_margin_m");
  });
  $("#set-sim").addEventListener("change", (e) => { settings.simMult = +e.target.value; save(); });
  body.querySelector("[data-test-voice]").addEventListener("click", (e) => {
    e.preventDefault();
    speak("Còn 500 mét, quẹo phải vô kênh Tẻ.", true);
  });
  body.querySelector("[data-clear-route]").addEventListener("click", async () => {
    await clearLastRoute(); toast("Đã xóa tuyến đã lưu."); onChange("lastRoute");
  });
  openSheet("sheet-settings");
}

export { gateState };
