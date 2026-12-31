// Statistik pengunjung, klik WhatsApp, dan data pemasaran (fungsi site_stats, supabase/migrations/006).

import { html, setHtml } from "../../core/dom.js";
import { SITE } from "../../core/config.js";
import { getParam } from "../../core/url.js";
import { MIN_SAMPLE, num, pct, change, changePoints, hasBaseline, insights, sourceName, pageName, campaignUrl, campaignSlug } from "../../core/stats.js";
import * as stats from "../../services/stats.js";
import { bootAdmin } from "./shell.js";
import { barTable, bindTips, heatmap, mountTrend, slotLabel, sparkline } from "./charts.js";
import { messageOf, toast } from "./ui.js";

const boot = await bootAdmin("stats");
if (!boot) throw new Error("Belum login.");
const main = boot.main;

const pick = (list, v, fallback) => (list.some(([k]) => String(k) === String(v)) ? list.find(([k]) => String(k) === String(v))[0] : fallback);
const state = { days: pick(stats.PERIODS, getParam("days"), 30), site: pick(stats.SITES, getParam("site"), "all") };

const seg = (name, list, active) => html`<div class="seg" role="group" aria-label="${name === "days" ? "Periode" : "Situs"}">${list.map(([v, label]) =>
  html`<button type="button" data-set="${name}" data-value="${v}" aria-pressed="${String(v) === String(active) ? "true" : "false"}">${label}</button>`)}</div>`;

setHtml(main, html`
  <div class="admin-head"><div><h1>Statistik</h1><p class="admin-head__lead">Siapa yang datang, dari mana, dan apa yang membuat mereka menekan tombol WhatsApp.</p></div></div>
  <div class="viz-filters" id="filters"></div>
  <div id="stats-body" aria-live="off"><p aria-busy="true">Memuat…</p></div>`);
const body = document.getElementById("stats-body");
const filters = document.getElementById("filters");
const paintFilters = () => setHtml(filters, html`${seg("days", stats.PERIODS, state.days)}${seg("site", stats.SITES, state.site)}`);

const card = (id, title, lead, content, cls = "") => html`<section class="panel viz-card ${cls}" aria-labelledby="h-${id}"><div><h2 id="h-${id}">${title}</h2>${lead ? html`<p class="viz-lead">${lead}</p>` : ""}</div>${content}</section>`;
const few = (n) => html`<span class="viz-few" title="Baru ${num(n)} pengunjung; butuh sekitar ${MIN_SAMPLE}">belum cukup</span>`;
const rate = (r) => (r.visitors < MIN_SAMPLE ? few(r.visitors) : pct(r.wa_visitors, r.visitors));

function kpi(label, value, delta, spark, hint) {
  return html`<div class="stat kpi"><span class="stat__label">${label}</span><strong class="stat__value">${value}</strong>
    <span class="kpi__delta" data-dir="${delta ? delta.dir : "none"}">${delta ? html`${{ up: "▲", down: "▼", flat: "■" }[delta.dir]} ${delta.text}` : "Belum ada pembanding"}</span>
    ${spark}<small>${hint}</small></div>`;
}

function funnel(f) {
  if (!f.visit) return html`<p class="viz-empty">Belum ada pengunjung halaman jasa di periode ini.</p>`;
  const steps = [["Buka halaman jasa", f.visit], ["Buka detail layanan", f.detail], ["Pilih paket omzet", f.tier], ["Klik WhatsApp", f.wa]];
  return html`<ol class="funnel">${steps.map(([name, n], i) => html`<li><span class="funnel__name">${name}</span><span class="funnel__track" aria-hidden="true"><i class="${i === 3 ? "viz-2" : "viz-1"}" style="width:${((n / f.visit) * 100).toFixed(1)}%"></i></span>
    <span class="funnel__n"><b>${num(n)}</b> ${pct(n, f.visit)}</span></li>`)}</ol>
    <p class="viz-note">Persentase dihitung dari semua pengunjung halaman jasa. Tahap boleh dilompati: ${num(f.wa_direct)} orang langsung klik WhatsApp tanpa membuka detail atau memilih paket.</p>`;
}

function render(d) {
  const { cur, prev } = d, ok = hasBaseline(d), t = d.trend, showJasa = state.site !== "main", showMain = state.site !== "jasa";
  const per = (k) => sparkline(t.map((r) => r[k]), k === "wa" ? "viz-2" : "viz-1");
  const curRate = cur.visitors ? cur.wa_visitors / cur.visitors : 0, prevRate = prev.visitors ? prev.wa_visitors / prev.visitors : 0;
  const total = d.devices.reduce((a, x) => a + x.n, 0);
  if (!d.since) {
    setHtml(body, html`<div class="state"><h2>Belum ada data</h2><p>Pencatatan sudah aktif. Angka muncul setelah ada kunjungan dari browser yang tidak dipakai untuk masuk admin.</p></div>`);
    return;
  }
  setHtml(body, html`
    <section class="viz-insight" aria-label="Sorotan"><h2>Sorotan</h2><ul>${insights(d).map((s) => html`<li>${s}</li>`)}</ul></section>
    <div class="stats kpis">
      ${kpi("Pengunjung unik", num(cur.visitors), change(cur.visitors, prev.visitors, ok), per("visitors"), `${num(d.returning)} di antaranya pernah datang sebelumnya`)}
      ${kpi("Tayangan halaman", num(cur.views), change(cur.views, prev.views, ok), per("views"), cur.visitors ? `${(cur.views / cur.visitors).toFixed(1).replace(".", ",")} halaman per pengunjung` : "")}
      ${kpi("Klik WhatsApp", num(cur.wa), change(cur.wa, prev.wa, ok), per("wa"), `dari ${num(cur.wa_visitors)} orang`)}
      ${kpi("Rasio klik WhatsApp", pct(cur.wa_visitors, cur.visitors), cur.visitors >= MIN_SAMPLE && prev.visitors >= MIN_SAMPLE ? changePoints(curRate, prevRate, ok) : null, "", cur.visitors < MIN_SAMPLE ? "Data belum cukup untuk disimpulkan" : "pengunjung yang menekan tombol WhatsApp")}
    </div>
    ${card("trend", state.days === 1 ? "Pengunjung per jam" : "Pengunjung per hari", state.days === 1 ? "Waktu WIB." : `Garis tegak menandai tenggat pajak${state.days === 90 ? " SPT Tahunan" : ""}. Libur nasional belum diperhitungkan.`, html`
      <div class="trend" id="trend"></div>
      <details class="viz-table"><summary>Lihat sebagai tabel</summary><div class="table-wrap"><table class="table"><thead><tr><th scope="col">Waktu</th><th scope="col">Pengunjung</th><th scope="col">Tayangan</th><th scope="col">Klik WhatsApp</th></tr></thead>
      <tbody>${[...t].reverse().map((r) => html`<tr><th scope="row">${slotLabel(d, r.t, true)}</th><td>${num(r.visitors)}</td><td>${num(r.views)}</td><td>${num(r.wa)}</td></tr>`)}</tbody></table></div></details>`)}
    <div class="viz-grid">
      ${card("src", "Asal pengunjung", "Kanal mana yang membawa calon klien, bukan sekadar pengunjung.", barTable({ caption: "Asal pengunjung", head: ["Asal", "Pengunjung", "Klik WA", "Rasio"],
        rows: d.sources.map((r) => ({ name: sourceName(r.source), n: r.visitors, extra: [num(r.wa), rate(r)] })), empty: "Belum ada data." }))}
      ${showJasa ? card("fun", "Perjalanan di halaman jasa", "Di mana calon klien berhenti.", funnel(d.funnel)) : ""}
      ${showJasa ? card("item", "Layanan yang ditanyakan", "Klik WhatsApp di halaman jasa, menurut layanan.", barTable({ caption: "Klik WhatsApp per layanan", cls: "viz-2", head: ["Layanan", "Klik WA"], rows: d.wa_items.map((r) => ({ name: r.item, n: r.n })), empty: "Belum ada klik WhatsApp di halaman jasa." })) : ""}
      ${card("pos", "Tombol WhatsApp yang diklik", "Menurut posisinya di halaman.", barTable({ caption: "Klik WhatsApp per posisi tombol", cls: "viz-2", head: ["Posisi", "Klik WA"], rows: d.wa_labels.map((r) => ({ name: r.item, n: r.n })), empty: "Belum ada klik WhatsApp." }))}
      ${showJasa ? card("tier", "Paket omzet yang dilihat", "Urut dari kelas omzet terkecil.", barTable({ caption: "Pemilih per paket omzet", head: ["Paket", "Pengunjung"], rows: d.tiers.map((r) => ({ name: r.item, n: r.n })), empty: "Belum ada yang memilih paket." })) : ""}
      ${showJasa ? card("det", "Detail layanan yang dibuka", "", barTable({ caption: "Pembuka detail layanan", head: ["Layanan", "Pengunjung"], rows: d.details.map((r) => ({ name: r.item, n: r.n })), empty: "Belum ada detail yang dibuka." })) : ""}
      ${card("heat", "Kapan orang aktif", "Untuk memilih jam posting dan jam siaga membalas WhatsApp (WIB).", heatmap(d.heat))}
      ${showMain ? card("cont", "Konten yang mengantar ke halaman jasa", "Artikel dan kalkulator yang dibaca sebelum orang membuka halaman jasa.", barTable({ caption: "Konten yang mengantar ke halaman jasa", head: ["Konten", "Ke jasa", "Pembaca", "Klik WA"],
        rows: d.content.filter((r) => r.to_jasa > 0).map((r) => ({ name: pageName(r.path, r.title), n: r.to_jasa, extra: [num(r.visitors), num(r.wa)] })), empty: "Belum ada pembaca yang lanjut ke halaman jasa." })) : ""}
      ${card("page", "Halaman terpopuler", "", barTable({ caption: "Halaman terpopuler", head: ["Halaman", "Tayangan", "Pengunjung"], rows: d.pages.map((r) => ({ name: pageName(r.path, r.title), n: r.views, extra: [num(r.visitors)] })), empty: "Belum ada data." }))}
      ${showMain ? card("tool", "Kalkulator yang dipakai", "Dihitung saat pengunjung mulai mengisi.", barTable({ caption: "Pemakai kalkulator", head: ["Kalkulator", "Pengunjung"], rows: d.tools.map((r) => ({ name: pageName(r.item), n: r.n })), empty: "Belum ada kalkulator yang dipakai." })) : ""}
      ${showMain ? card("ban", "Klik banner beranda", "", barTable({ caption: "Klik banner", head: ["Banner", "Klik"], rows: d.banners.map((r) => ({ name: r.item, n: r.n })), empty: "Belum ada klik banner." })) : ""}
      ${card("dev", "Perangkat dan media sosial", "", html`${barTable({ caption: "Perangkat", head: ["Perangkat", "Pengunjung", "Porsi"], rows: d.devices.map((r) => ({ name: { mobile: "HP", tablet: "Tablet", desktop: "Laptop / PC" }[r.item] || r.item, n: r.n, extra: [pct(r.n, total)] })), empty: "Belum ada data." })}
        ${d.social.length ? barTable({ caption: "Klik media sosial", head: ["Klik ke media sosial", "Klik"], rows: d.social.map((r) => ({ name: sourceName(r.item), n: r.n })) }) : ""}`)}
    </div>
    ${card("camp", "Hasil kampanye", "Feed, story, atau iklan yang memakai link dari pembuat link di bawah.", barTable({ caption: "Hasil kampanye", head: ["Kampanye", "Pengunjung", "Klik WA", "Rasio"],
      rows: d.campaigns.map((r) => ({ name: [r.campaign, sourceName(r.source), r.medium].filter(Boolean).join(" · "), n: r.visitors, extra: [num(r.wa), rate(r)] })), empty: "Belum ada kunjungan dari link kampanye. Buat link pertama di bawah." }))}
    <p class="hint">Klik WhatsApp berarti tombolnya ditekan, belum tentu pesan terkirim. Orang yang sama di HP dan laptop terhitung dua. Browser ini tidak dihitung karena dipakai untuk masuk admin.</p>`);
  mountTrend(document.getElementById("trend"), d);
}

let seq = 0;
async function refresh() {
  const id = ++seq;
  paintFilters();
  body.classList.add("is-loading");
  try {
    const d = await stats.load(state);
    if (id === seq) render(d);
  } catch (error) {
    if (id !== seq) return;
    setHtml(body, error.kind === "schema"
      ? html`<div class="alert alert--warn" role="status">Statistik belum aktif. Migrasi 006 perlu dijalankan dulu di Supabase (lihat supabase/README.md).</div>`
      : html`<div class="alert alert--error" role="alert">Statistik tidak dapat dimuat: ${messageOf(error)}</div>`);
  } finally { if (id === seq) body.classList.remove("is-loading"); }
}

filters.addEventListener("click", (e) => {
  const b = e.target.closest("[data-set]");
  if (!b) return;
  const key = b.dataset.set, value = b.dataset.value;
  state[key] = key === "days" ? Number(value) : value;
  history.replaceState(null, "", `?days=${state.days}&site=${state.site}`);
  refresh().then(() => filters.querySelector(`[data-set="${key}"][data-value="${value}"]`)?.focus({ preventScroll: true }));
});
bindTips(main);

// ---------------------------------------------------------------- pembuat link kampanye
const maker = document.createElement("section");
maker.className = "panel viz-card";
maker.setAttribute("aria-labelledby", "h-maker");
setHtml(maker, html`<div><h2 id="h-maker">Pembuat link kampanye</h2><p class="viz-lead">Pakai link ini di bio, story, atau iklan supaya hasilnya terlihat di tabel Hasil kampanye.</p></div>
  <form id="maker" class="maker" autocomplete="off">
    <div class="field-row">
      <div class="field"><label class="label" for="m-path">Tujuan</label><select id="m-path" name="path"><option value="jasa/">Halaman jasa</option><option value="">Beranda</option><option value="article.html">Daftar artikel</option><option value="alat.html">Peralatan</option></select></div>
      <div class="field"><label class="label" for="m-source">Dipasang di</label><select id="m-source" name="source"><option value="instagram">Instagram</option><option value="facebook">Facebook</option><option value="whatsapp">WhatsApp</option><option value="tiktok">TikTok</option><option value="google">Google</option><option value="linkedin">LinkedIn</option><option value="email">Email</option></select></div>
      <div class="field"><label class="label" for="m-medium">Jenis</label><select id="m-medium" name="medium"><option value="bio">Bio / profil</option><option value="story">Story</option><option value="feed">Feed</option><option value="pesan">Pesan / broadcast</option><option value="iklan">Iklan berbayar</option></select></div>
    </div>
    <div class="field"><label class="label" for="m-name">Nama kampanye</label><input id="m-name" name="name" maxlength="60" required placeholder="mis. Kalender Pajak Januari 2027"></div>
    <div class="maker__out"><output id="m-url" for="m-path m-source m-medium m-name">Isi nama kampanye untuk membuat link.</output><button class="btn btn--primary" type="submit" disabled>Salin link</button></div>
  </form>`);
main.append(maker);
const form = maker.querySelector("form"), out = maker.querySelector("output"), copy = maker.querySelector("button");
const link = () => { const f = Object.fromEntries(new FormData(form)); return campaignSlug(f.name) ? campaignUrl(SITE.url, f.path, f) : ""; };
form.addEventListener("input", () => { const url = link(); out.textContent = url || "Isi nama kampanye untuk membuat link."; copy.disabled = !url; });
form.addEventListener("submit", async (e) => {
  e.preventDefault();
  try { await navigator.clipboard.writeText(link()); toast("Link disalin."); }
  catch (_) { getSelection().selectAllChildren(out); toast("Tekan Ctrl+C untuk menyalin link yang ditandai.", "warn"); }
});

await refresh();
