// Grafik panel Statistik: SVG/HTML tanpa pustaka. Semua teks lewat html`` (di-escape) atau textContent.
// Warna: --viz-1 (pengunjung) & --viz-2 (klik WhatsApp), sudah diuji untuk buta warna di mode terang & gelap.

import { html, setHtml } from "../../core/dom.js";
import { num, niceMax, deadlinesOn } from "../../core/stats.js";

const dayF = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", timeZone: "UTC" });
const dayLongF = new Intl.DateTimeFormat("id-ID", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const isHour = (d) => d.days === 1;
export const slotLabel = (d, t, long = false) => (isHour(d) ? `${t.slice(11, 13)}.00` : (long ? dayLongF : dayF).format(new Date(t + "Z")));

/** Garis mini untuk kartu angka. */
export function sparkline(values, cls = "viz-1") {
  if (values.length < 2) return "";
  const max = Math.max(...values, 1), w = 120, h = 32;
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * (w - 8) + 4).toFixed(1)},${(h - 4 - (v / max) * (h - 8)).toFixed(1)}`);
  const [x, y] = pts[pts.length - 1].split(",");
  return html`<svg class="spark ${cls}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><polyline points="${pts.join(" ")}"/><circle cx="${x}" cy="${y}" r="3"/></svg>`;
}

/** Daftar berperingkat: tabel dengan batang, jadi angkanya selalu terbaca tanpa hover. rows: [{ name, n, extra?: [] }] */
export function barTable({ rows, head, caption, cls = "viz-1", empty }) {
  if (!rows.length) return html`<p class="viz-empty">${empty}</p>`;
  const max = Math.max(...rows.map((r) => r.n), 1);
  return html`<table class="bars ${cls} ${head.length > 2 ? "bars--multi" : ""}" style="--cols:${head.length - 1};--more:${Math.max(1, head.length - 2)}"><caption class="visually-hidden">${caption}</caption>
    <thead><tr>${head.map((h, i) => html`<th scope="col" ${i ? html`class="num"` : ""}>${h}</th>`)}</tr></thead>
    <tbody>${rows.map((r) => html`<tr><th scope="row"><span class="bars__name">${r.name}</span>
      <span class="bars__track" aria-hidden="true"><i style="width:${((r.n / max) * 100).toFixed(1)}%"></i></span></th>
      <td class="num">${num(r.n)}</td>${(r.extra || []).map((x) => html`<td class="num">${x}</td>`)}</tr>`)}</tbody></table>`;
}

/** Peta panas hari x jam (blok 2 jam). */
export function heatmap(cells) {
  const grid = Array.from({ length: 7 }, () => Array(12).fill(0));
  cells.forEach(([d, h, n]) => { grid[d - 1][Math.floor(h / 2)] += n; });
  const max = Math.max(...grid.flat());
  if (!max) return html`<p class="viz-empty">Belum ada kunjungan di periode ini.</p>`;
  const names = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"];
  const range = (i) => `${String(i * 2).padStart(2, "0")}.00–${String(i * 2 + 2).padStart(2, "0")}.00`;
  let best = [0, 0];
  grid.forEach((r, d) => r.forEach((n, h) => { if (n > grid[best[0]][best[1]]) best = [d, h]; }));
  return html`<p class="viz-note">Paling ramai: <b>${names[best[0]]} ${range(best[1])}</b> (${num(max)} tayangan).</p>
    <table class="heat"><caption class="visually-hidden">Tayangan halaman per hari dan jam, waktu WIB</caption>
      <thead><tr><td></td>${grid[0].map((_, i) => html`<th scope="col" aria-label="${range(i)}">${i % 2 ? "" : String(i * 2).padStart(2, "0")}</th>`)}</tr></thead>
      <tbody>${grid.map((r, d) => html`<tr><th scope="row" aria-label="${names[d]}">${names[d].slice(0, 3)}</th>${r.map((n, h) => html`
        <td data-l="${n ? Math.max(1, Math.ceil((n / max) * 5)) : 0}" data-viz-tip="${num(n)} tayangan" data-viz-sub="${names[d]}, ${range(h)}"><span class="visually-hidden">${num(n)}</span></td>`)}</tr>`)}</tbody></table>
    <p class="heat-key" aria-hidden="true">Sepi ${[0, 1, 2, 3, 4, 5].map((l) => html`<i data-l="${l}"></i>`)} Ramai</p>`;
}

// ---------------------------------------------------------------- tren: dua panel, satu sumbu waktu
const PAD = { l: 40, r: 14 }, TOP = 30, H1 = 170, GAP = 44, H2 = 90, BOTTOM = 26;

function trendSvg(d, width) {
  const rows = d.trend, n = rows.length, w = Math.max(280, width), iw = w - PAD.l - PAD.r, step = iw / n;
  const x = (i) => PAD.l + step * (i + 0.5);
  const vMax = niceMax(Math.max(...rows.map((r) => r.visitors))), wMax = niceMax(Math.max(...rows.map((r) => r.wa)));
  const y1 = (v) => TOP + H1 - (v / vMax) * H1, base2 = TOP + H1 + GAP + H2, y2 = (v) => base2 - (v / wMax) * H2;
  const height = base2 + BOTTOM;
  const pts = rows.map((r, i) => `${x(i).toFixed(1)},${y1(r.visitors).toFixed(1)}`);
  const every = Math.max(1, Math.ceil(n / Math.max(3, Math.floor(iw / 64))));
  const bw = Math.min(24, Math.max(2, step - 2));
  const bar = (r, i) => { const top = y2(r.wa), h = base2 - top, c = Math.min(4, bw / 2, h), l = x(i) - bw / 2;
    return html`<path class="t-bar" d="M${l},${base2}V${top + c}Q${l},${top} ${l + c},${top}H${l + bw - c}Q${l + bw},${top} ${l + bw},${top + c}V${base2}Z"/>`; };
  const marks = isHour(d) ? [] : rows.map((r, i) => ({ i, list: deadlinesOn(r.t.slice(0, 10)) })).filter((m) => m.list.length && (n <= 31 || m.list.some((k) => k.major)));
  let lastX = -99;
  const markSvg = marks.map((m) => {
    const text = m.list.map((k) => k.name).join(", "), half = text.length * 3.1, cx = Math.min(w - half - 2, Math.max(half + 2, x(m.i)));
    const show = cx - half > lastX + 6;
    if (show) lastX = cx + half;
    return html`<line class="t-mark" x1="${x(m.i)}" x2="${x(m.i)}" y1="${TOP - 8}" y2="${base2}"/>${show ? html`<text class="t-marklabel" x="${cx}" y="${TOP - 13}" text-anchor="middle">${text}</text>` : ""}`;
  });
  const grid = (y, max) => [0, max / 2, max].map((v) => html`<line class="t-grid" x1="${PAD.l}" x2="${w - PAD.r}" y1="${y(v)}" y2="${y(v)}"/><text class="t-tick" x="${PAD.l - 8}" y="${y(v) + 4}" text-anchor="end">${num(v)}</text>`);
  return html`<svg width="${w}" height="${height}" viewBox="0 0 ${w} ${height}" role="img" aria-label="Tren pengunjung dan klik WhatsApp. Angka lengkap ada di tabel di bawah grafik.">
    ${grid(y1, vMax)}${grid(y2, wMax)}${markSvg}
    <text class="t-title" x="${PAD.l}" y="${TOP + H1 + GAP - 14}">Klik WhatsApp</text>
    <polygon class="t-area" points="${x(0)},${TOP + H1} ${pts.join(" ")} ${x(n - 1)},${TOP + H1}"/>
    <polyline class="t-line" points="${pts.join(" ")}"/>
    <circle class="t-dot" cx="${x(n - 1)}" cy="${y1(rows[n - 1].visitors)}" r="4"/>
    ${rows.map((r, i) => (r.wa ? bar(r, i) : ""))}
    ${rows.map((r, i) => (i % every === 0 ? html`<text class="t-tick" x="${x(i)}" y="${height - 6}" text-anchor="middle">${slotLabel(d, r.t)}</text>` : ""))}
    <line class="t-cross" data-cross y1="${TOP}" y2="${base2}" visibility="hidden"/><circle class="t-dot" data-dot r="5" visibility="hidden"/>
  </svg>`;
}

/** Gambar tren ke `el`, menyesuaikan lebar layar; garis bidik mengikuti kursor, sentuhan, dan tombol panah. */
export function mountTrend(el, d) {
  const rows = d.trend, n = rows.length;
  let at = -1;
  const draw = () => { setHtml(el, trendSvg(d, el.clientWidth)); at = -1; };
  const point = (i) => {
    at = Math.max(0, Math.min(n - 1, i));
    const svg = el.querySelector("svg"), w = svg.viewBox.baseVal.width, x = PAD.l + ((w - PAD.l - PAD.r) / n) * (at + 0.5), r = rows[at];
    const vMax = niceMax(Math.max(...rows.map((q) => q.visitors))), cross = svg.querySelector("[data-cross]"), dot = svg.querySelector("[data-dot]");
    cross.setAttribute("x1", x); cross.setAttribute("x2", x); cross.setAttribute("visibility", "visible");
    dot.setAttribute("cx", x); dot.setAttribute("cy", TOP + H1 - (r.visitors / vMax) * H1); dot.setAttribute("visibility", "visible");
    const box = svg.getBoundingClientRect(), due = isHour(d) ? [] : deadlinesOn(r.t.slice(0, 10));
    showTip(box.left + x, box.top + TOP + 10, slotLabel(d, r.t, true), [["viz-1", num(r.visitors), "pengunjung"], ["viz-2", num(r.wa), "klik WhatsApp"], ...due.map((k) => ["", "Tenggat", k.name])]);
  };
  const off = () => { hideTip(); el.querySelectorAll("[data-cross],[data-dot]").forEach((q) => q.setAttribute("visibility", "hidden")); };
  const move = (e) => { const b = el.getBoundingClientRect(); point(Math.floor(((e.clientX - b.left - PAD.l) / (b.width - PAD.l - PAD.r)) * n)); };
  el.tabIndex = 0;
  el.addEventListener("pointermove", move); el.addEventListener("pointerdown", move);
  el.addEventListener("pointerleave", off); el.addEventListener("blur", off);
  el.addEventListener("keydown", (e) => {
    const go = { ArrowLeft: at < 0 ? n - 1 : at - 1, ArrowRight: at < 0 ? 0 : at + 1, Home: 0, End: n - 1 }[e.key];
    if (go !== undefined) { e.preventDefault(); point(go); }
    if (e.key === "Escape") off();
  });
  let w = 0;
  const ro = new ResizeObserver(() => { if (el.isConnected && el.clientWidth !== w) { w = el.clientWidth; draw(); } });
  ro.observe(el);
}

// ---------------------------------------------------------------- tooltip bersama
let box;
function showTip(x, y, title, rows) {
  if (!box) { box = document.createElement("div"); box.className = "viz-tip"; box.setAttribute("aria-live", "polite"); document.body.append(box); }
  setHtml(box, html`${rows.map(([cls, v, name]) => html`<div class="viz-tip__row">${cls ? html`<i class="${cls}"></i>` : ""}<b>${v}</b> ${name}</div>`)}<small>${title}</small>`);
  box.hidden = false;
  const r = box.getBoundingClientRect();
  box.style.left = `${Math.max(8, Math.min(innerWidth - r.width - 8, x + 14 + r.width > innerWidth ? x - r.width - 14 : x + 14))}px`;
  box.style.top = `${Math.max(8, Math.min(innerHeight - r.height - 8, y))}px`;
}
function hideTip() { if (box) box.hidden = true; }

/** Tooltip untuk elemen ber-atribut data-viz-tip di dalam root. */
export function bindTips(root) {
  root.addEventListener("pointerover", (e) => {
    const c = e.target.closest("[data-viz-tip]");
    if (!c) return;
    const r = c.getBoundingClientRect();
    showTip(r.right - 8, r.bottom + 4, c.dataset.vizSub, [["", c.dataset.vizTip, ""]]);
  });
  root.addEventListener("pointerout", (e) => { if (e.target.closest("[data-viz-tip]")) hideTip(); });
}
