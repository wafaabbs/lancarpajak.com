// Kalkulator Penyusutan Fiskal (kalkulator-penyusutan.html). Membandingkan metode yang diakui pajak
// (garis lurus & saldo menurun) untuk jenis/kelompok harta yang dipilih. Rumus di core/depreciation.js;
// halaman ini hanya UI. Dihitung di browser, tanpa data dikirim ke server.

import { html, raw, setHtml } from "../core/dom.js";
import { setPageMeta } from "../core/seo.js";
import { pathTo } from "../core/url.js";
import { icon } from "../components/icons.js";
import * as dep from "../core/depreciation.js";
import { rupiah, fmtPct } from "../core/tax.js";
import { bootChrome } from "./boot.js";

bootChrome();
setPageMeta({ title: "Kalkulator Penyusutan", description: document.querySelector('meta[name="description"]')?.getAttribute("content") || "" });

const MONTHS = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
const THIS_YEAR = new Date().getFullYear();
const pct = (n) => fmtPct(Math.round(n * 100) / 100);

const row = (name, label, ctl, hint = "") => html`
  <div class="calc-row" data-row="${name}"><label class="calc-row__label" for="${"f-" + name}">${label}</label>
    <div class="calc-row__ctl">${ctl}${hint ? html`<small class="calc-hint" data-hint="${name}">${hint}</small>` : ""}</div></div>`;
const radios = (name, label, items) => html`
  <div class="calc-row" data-row="${name}"><span class="calc-row__label" id="${"l-" + name}">${label}</span>
    <div class="calc-row__ctl calc-radios" role="radiogroup" aria-labelledby="${"l-" + name}">
      ${items.map(([v, t], i) => html`<label class="calc-radio"><input type="radio" name="${name}" value="${v}" ${i === 0 ? raw("checked") : ""}><span>${t}</span></label>`)}</div></div>`;

function formHtml() {
  return html`
    <form class="calc-panel" id="susut" data-calc="susut" novalidate>
      <h2 class="calc-title">Penyusutan &amp; amortisasi fiskal</h2>
      <div class="calc-grid">
        <div class="calc-form">
          ${row("jenis", "Jenis Harta", html`<select class="select" id="f-jenis" name="jenis">${Object.entries(dep.JENIS).map(([k, v]) => html`<option value="${k}">${v.label}</option>`)}</select>`,
            "Tanah tidak disusutkan. Bila membeli tanah beserta bangunan, masukkan nilai bangunannya saja.")}
          <div data-show="jenis:bukan|takberwujud">
            ${row("kelompok", "Kelompok Harta", html`<select class="select" id="f-kelompok" name="kelompok">${dep.KELOMPOK.map((k) => html`<option value="${k.id}">${k.label} – ${k.years} tahun</option>`)}</select>`,
              dep.KELOMPOK[0].contoh)}
          </div>
          <div data-show="jenis:permanen">
            ${radios("masa", "Masa Manfaat", [["tabel", "20 tahun (tarif 5%)"], ["aktual", "Masa manfaat sebenarnya"]])}
            <div data-show="masa:aktual">${row("masaAktual", "Masa Manfaat Sebenarnya", html`<div class="money"><input id="f-masaAktual" name="masaAktual" type="text" inputmode="numeric" autocomplete="off" placeholder="mis. 30" data-int><span aria-hidden="true">tahun</span></div>`,
              "Boleh dipakai bila masa manfaat bangunan menurut pembukuan lebih dari 20 tahun.")}</div>
          </div>
          ${row("harga", "Harga Perolehan", html`<div class="money"><span aria-hidden="true">Rp</span><input id="f-harga" name="harga" type="text" inputmode="numeric" autocomplete="off" placeholder="0" data-money></div>`,
            "Harga beli ditambah biaya sampai harta siap dipakai (ongkos kirim, pemasangan). PPN yang bisa dikreditkan tidak ikut dihitung.")}
          <div class="calc-row"><label class="calc-row__label" for="f-bulan">Mulai Disusutkan</label>
            <div class="calc-row__ctl"><div class="calc-pair">
              <select class="select" id="f-bulan" name="bulan" aria-label="Bulan">${MONTHS.map((m, i) => html`<option value="${i + 1}">${m}</option>`)}</select>
              <input class="input dep-year" name="tahun" type="number" inputmode="numeric" min="1990" max="2100" value="${THIS_YEAR}" aria-label="Tahun">
            </div><small class="calc-hint">Umumnya bulan harta dibeli atau selesai dibangun. Tahun pertama dihitung sebanding jumlah bulannya.</small></div></div>
          <div data-show="jenis:bukan|takberwujud">${radios("metode", "Metode", [["", "Bandingkan keduanya"], ["gl", "Garis lurus"], ["sm", "Saldo menurun"]])}</div>
          <div class="calc-actions"><button type="reset" class="btn btn--ghost btn--sm">Atur ulang</button><button type="submit" class="btn btn--accent btn--sm">${icon("calculator", { size: 16 })} Hitung</button></div>
        </div>
        <aside class="calc-result dep-result" aria-live="polite" data-result>
          <div class="calc-result__head"><span class="calc-badge">RINGKASAN PENYUSUTAN</span></div>
          <dl class="calc-out" data-out="summary"><div><dt>Masa manfaat</dt><dd>–</dd></div></dl>
          <p class="dep-insight" data-out="insight" hidden></p>
          <p class="calc-msg" data-out="msg" hidden></p>
          <p class="calc-note">${icon("book", { size: 14 })}<span>Dasar: Pasal 11 dan 11A UU PPh s.t.d.t.d. UU HPP serta PMK 72/2023. Metode yang dipilih harus dipakai secara konsisten untuk harta tersebut.</span></p>
        </aside>
      </div>
      <div class="dep-schedule" data-out="table" hidden></div>
    </form>`;
}

function guideHtml() {
  return html`
    <section class="dep-guide" aria-labelledby="dep-guide-title">
      <h2 id="dep-guide-title">Metode yang diakui pajak</h2>
      <div class="dep-guide__grid">
        <div><h3>Garis lurus</h3><p>Beban sama setiap tahun: harga perolehan dibagi masa manfaat. Cocok untuk harta yang manfaatnya merata dari tahun ke tahun. Satu-satunya metode untuk bangunan.</p></div>
        <div><h3>Saldo menurun</h3><p>Tarifnya dua kali garis lurus, dikalikan nilai sisa buku. Beban besar di awal lalu mengecil, dan sisa nilai buku dihabiskan sekaligus di tahun terakhir. Hanya untuk harta bukan bangunan dan harta tak berwujud.</p></div>
        <div><h3>Metode lain</h3><p>Jumlah angka tahun, unit produksi, atau masa manfaat versi akuntansi boleh dipakai di laporan keuangan, tetapi tidak diakui pajak. Selisihnya dikoreksi fiskal saat mengisi SPT.</p></div>
      </div>
    </section>`;
}

function pageHtml() {
  return html`
    <div class="calc">
      <div class="calc__head">
        <div class="calc__brand"><span class="tone-tile tone--accent">${icon("layers", { size: 18 })}</span><div><b>Kalkulator Penyusutan</b><small>Garis lurus &amp; saldo menurun</small></div></div>
      </div>
      <div class="calc__body">${formHtml()}</div>
    </div>
    ${guideHtml()}
    <p class="calc-disclaimer">${icon("sparkles", { size: 14 })}<span>Alat bantu edukasi. Contoh kelompok harta bersifat umum; penggolongan pasti mengikuti lampiran PMK 72/2023. Tahun buku dianggap sama dengan tahun kalender. Untuk kepastian, <a href="${pathTo("contact.html")}">hubungi kami</a>.</span></p>`;
}

// ---------------------------------------------------------------- perilaku
const digits = (v) => Number(String(v || "").replace(/[^\d]/g, "")) || 0;
const fmtNum = new Intl.NumberFormat("id-ID");

function syncVisibility(form) {
  const d = new FormData(form);
  const keys = new Set([...d].map(([k, v]) => `${k}:${v}`));
  const match = (spec) => spec.split(",").some((s) => { const [k, vals] = s.split(":"); return vals.split("|").some((v) => keys.has(`${k}:${v}`)); });
  form.querySelectorAll("[data-show]").forEach((el) => { el.hidden = !match(el.dataset.show); });
  const k = dep.KELOMPOK.find((x) => x.id === d.get("kelompok"));
  const hint = form.querySelector('[data-hint="kelompok"]');
  if (hint && k) hint.textContent = `Contoh: ${k.contoh}`;
}

function tableHtml(res) {
  const s = res.schedules;
  const len = Math.max(...s.map((x) => x.rows.length));
  const two = s.length > 1;
  return html`
    <h3 class="dep-schedule__title">Jadwal penyusutan per tahun</h3>
    <div class="calc-table-wrap">
      <table class="calc-table dep-table ${two ? "dep-table--two" : ""}">
        <caption class="visually-hidden">Jadwal penyusutan fiskal per tahun pajak</caption>
        <thead>
          <tr><th scope="col" rowspan="2">Tahun</th><th scope="col" rowspan="2">Bulan</th>${s.map((x) => html`<th scope="colgroup" colspan="3" class="dep-table__method">${dep.METHOD_LABEL[x.method]} (${pct(x.rate)})</th>`)}</tr>
          <tr>${s.map(() => html`<th scope="col">Penyusutan</th><th scope="col">Akumulasi</th><th scope="col">Nilai sisa buku</th>`)}</tr>
        </thead>
        <tbody>
          ${Array.from({ length: len }, (_, i) => {
            const r0 = s.find((x) => x.rows[i])?.rows[i];
            return html`<tr><th scope="row">${r0.year}</th><td>${r0.months}</td>
              ${s.map((x) => { const r = x.rows[i]; return r ? html`<td>${rupiah(r.depreciation)}</td><td>${rupiah(r.accumulated)}</td><td>${rupiah(r.bookValue)}</td>` : html`<td>–</td><td>–</td><td>–</td>`; })}</tr>`;
          })}
        </tbody>
        <tfoot><tr><th scope="row" colspan="2">Jumlah</th>${s.map((x) => html`<td>${rupiah(x.rows.reduce((a, r) => a + r.depreciation, 0))}</td><td></td><td></td>`)}</tr></tfoot>
      </table>
    </div>`;
}

function render(form, res, err) {
  const out = (k) => form.querySelector(`[data-out="${k}"]`);
  const msg = out("msg"), table = out("table"), insight = out("insight");
  msg.hidden = !err; if (err) msg.textContent = err;
  if (!res) {
    setHtml(out("summary"), html`<div><dt>Masa manfaat</dt><dd>–</dd></div>`);
    insight.hidden = true; table.hidden = true; setHtml(table, html``);
    return;
  }
  const first = res.schedules[0].rows[0];
  setHtml(out("summary"), html`
    <div><dt>Masa manfaat</dt><dd>${res.years} tahun</dd></div>
    <div><dt>Mulai disusutkan</dt><dd>${MONTHS[13 - first.months - 1]} ${first.year}</dd></div>
    ${res.schedules.map((s) => html`<div><dt>Tarif ${dep.METHOD_LABEL[s.method].toLowerCase()}</dt><dd>${pct(s.rate)}</dd></div>`)}
    ${res.schedules.map((s) => html`<div class="calc-out__main"><dt>${dep.METHOD_LABEL[s.method]} · tahun ${first.year}</dt><dd data-method="${s.method}">${rupiah(s.rows[0].depreciation)}</dd></div>`)}`);
  if (res.schedules.length > 1) {
    const [gl, sm] = res.schedules;
    const k = Math.min(3, gl.rows.length - 1);
    const a = dep.firstYearsTotal(sm, k), b = dep.firstYearsTotal(gl, k);
    insight.textContent = `Dalam ${k} tahun pertama, saldo menurun membebankan ${rupiah(a)}, sedangkan garis lurus ${rupiah(b)}. Total keduanya sama; yang berbeda hanya waktu pembebanannya.`;
    insight.hidden = false;
  } else insight.hidden = true;
  setHtml(table, tableHtml(res));
  table.hidden = false;
}

function compute(form) {
  const d = new FormData(form);
  const cost = digits(d.get("harga"));
  if (!cost) return render(form, null);
  try {
    const jenis = d.get("jenis");
    const res = dep.compareMethods({
      jenis, kelompok: d.get("kelompok"), cost,
      masaAktual: jenis === "permanen" && d.get("masa") === "aktual" ? digits(d.get("masaAktual")) : 0,
      startMonth: Number(d.get("bulan")), startYear: Number(d.get("tahun")) || THIS_YEAR,
      only: dep.JENIS[jenis].kelompok ? d.get("metode") : "",
    });
    render(form, res);
  } catch (e) {
    render(form, null, e.message);
  }
}

function bind(form) {
  syncVisibility(form);
  form.addEventListener("input", (e) => {
    if (e.target.matches("[data-money], [data-int]")) {
      const t = e.target;
      t.value = t.value.trim() === "" ? "" : fmtNum.format(digits(t.value));
    }
    syncVisibility(form); compute(form);
  });
  form.addEventListener("change", () => { syncVisibility(form); compute(form); });
  form.addEventListener("submit", (e) => {
    e.preventDefault(); compute(form);
    const res = form.querySelector("[data-result]");
    if (res && res.getBoundingClientRect().top > innerHeight) res.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  form.addEventListener("reset", () => setTimeout(() => { syncVisibility(form); compute(form); }));
}

const root = document.getElementById("calc-root");
setHtml(root, pageHtml());
bind(root.querySelector("#susut"));
