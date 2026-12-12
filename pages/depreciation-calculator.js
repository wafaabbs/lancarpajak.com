// Kalkulator Penyusutan Fiskal (kalkulator-penyusutan.html). Membandingkan metode yang diakui pajak
// (garis lurus & saldo menurun) untuk jenis/kelompok harta yang dipilih. Rumus di core/depreciation.js;
// halaman ini hanya UI. Dihitung di browser, tanpa data dikirim ke server.

import { html, raw, setHtml } from "../core/dom.js";
import { setPageMeta } from "../core/seo.js";
import { pathTo } from "../core/url.js";
import { icon } from "../components/icons.js";
import * as dep from "../core/depreciation.js";
import * as aset from "../core/depreciation-assets.js";
import { tip } from "../components/tooltip.js";
import { rupiah, fmtPct } from "../core/tax.js";
import { bootChrome } from "./boot.js";

bootChrome();
setPageMeta({ title: "Kalkulator Penyusutan", description: document.querySelector('meta[name="description"]')?.getAttribute("content") || "" });

const MONTHS = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
const THIS_YEAR = new Date().getFullYear();
const pct = (n) => fmtPct(Math.round(n * 100) / 100);

const TIP = {
  aset: "Ketik nama barangnya (mis. laptop, mobil, AC, ruko). Kalkulator mencocokkan dengan daftar resmi di lampiran PMK 72/2023 lalu mengisi kelompok dan masa manfaatnya otomatis.",
  jenis: "Penyusutan = membagi harga aset ke beberapa tahun sebagai biaya, karena aset dipakai bertahun-tahun. Bangunan dan barang biasa punya aturan berbeda; tanah tidak disusutkan.",
  kelompok: "Kelompok menentukan masa manfaat aset menurut pajak: kelompok 1 = 4 tahun, 2 = 8 tahun, 3 = 16 tahun, 4 = 20 tahun. Makin lama masa manfaat, makin kecil biaya penyusutan per tahun.",
  masa: "Masa manfaat = berapa tahun aset dianggap bisa dipakai. Untuk bangunan permanen, pajak menetapkan 20 tahun, kecuali pembukuan Anda memakai masa yang lebih panjang.",
  harga: "Total uang yang keluar sampai aset siap dipakai: harga beli + ongkos kirim + biaya pasang. PPN yang bisa dikreditkan tidak ikut.",
  mulai: "Biasanya bulan aset dibeli. Tahun pertama hanya dihitung sebanyak bulan aset dipakai, jadi kalau beli Juli, tahun itu dihitung 6 bulan.",
  metode: "Garis lurus: biaya sama rata setiap tahun. Saldo menurun: biaya besar di awal, lalu mengecil. Total biayanya sama, yang beda hanya waktunya. Metode yang sudah dipilih harus dipakai terus untuk aset itu.",
  dwt: "DWT (deadweight tonnage) = kemampuan angkut kapal dalam ton, tertera di dokumen kapal. Kelompok kapal ditentukan dari angka ini.",
  usaha: "Beberapa aset digolongkan menurut bidang usaha pemakainya. Mis. truk biasa masuk kelompok 2, tetapi truk angkutan umum di usaha transportasi masuk kelompok 1.",
  tidakAda: "Menurut Pasal 4 ayat (1) PMK 72/2023, aset yang tidak tercantum di lampiran memakai masa manfaat kelompok 3 (16 tahun). Bila menurut Anda lebih cocok kelompok 1, 2, atau 4, Anda dapat mengajukan permohonan penetapan ke Direktur Jenderal Pajak (Pasal 4 ayat (2)).",
};
const SHORTCUTS = ["Laptop", "Telepon seluler", "Mobil", "Sepeda motor", "AC (pendingin ruangan)", "Meja kayu", "Bangunan permanen"];


const row = (name, label, ctl, hint = "", help = "") => html`
  <div class="calc-row" data-row="${name}"><span class="calc-row__label"><label for="${"f-" + name}">${label}</label>${help ? tip(help) : ""}</span>
    <div class="calc-row__ctl">${ctl}${hint ? html`<small class="calc-hint" data-hint="${name}">${hint}</small>` : ""}</div></div>`;
const radios = (name, label, items, help = "") => html`
  <div class="calc-row" data-row="${name}"><span class="calc-row__label"><span id="${"l-" + name}">${label}</span>${help ? tip(help) : ""}</span>
    <div class="calc-row__ctl calc-radios" role="radiogroup" aria-labelledby="${"l-" + name}">
      ${items.map(([v, t], i) => html`<label class="calc-radio"><input type="radio" name="${name}" value="${v}" ${i === 0 ? raw("checked") : ""}><span>${t}</span></label>`)}</div></div>`;


function finderHtml() {
  return html`
    <section class="asset-finder" aria-labelledby="l-aset">
      <div class="asset-finder__head">
        <h3 class="asset-finder__title" id="l-aset">Aset apa yang mau disusutkan?${tip(TIP.aset)}</h3>
        <div class="seg" role="radiogroup" aria-label="Cara mengisi aset">
          <label class="seg__opt"><input type="radio" name="cara" value="cari" checked><span>${icon("search", { size: 14 })} Cari nama</span></label>
          <label class="seg__opt"><input type="radio" name="cara" value="daftar"><span>${icon("grid", { size: 14 })} Pilih dari daftar</span></label>
          <label class="seg__opt"><input type="radio" name="cara" value="manual"><span>${icon("sliders", { size: 14 })} Atur sendiri</span></label>
        </div>
      </div>
      <div data-show="cara:cari">
        <div class="asset-search">
          ${icon("search", { size: 16 })}
          <input class="asset-search__input" id="f-aset" type="search" autocomplete="off" spellcheck="false" placeholder="Ketik nama aset, mis. laptop, mobil, AC, ruko…"
            role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="asset-list" aria-label="Nama aset" data-asset-input>
          <ul class="asset-list" id="asset-list" role="listbox" aria-label="Hasil pencarian aset" hidden data-asset-list></ul>
        </div>
        <div class="asset-chips" aria-label="Aset yang sering dicari">
          <span>Sering dicari:</span>${SHORTCUTS.map((n) => html`<button type="button" class="asset-chip" data-asset-quick="${n}">${n}</button>`)}
        </div>
      </div>
      <div data-show="cara:daftar" class="asset-browse">
        ${row("usaha", "Bidang usaha", html`<select class="select" id="f-usaha" name="usaha">${aset.USAHA.map((u) => html`<option value="${u.id}">${u.label}</option>`)}</select>`, "", TIP.usaha)}
        ${row("asetDaftar", "Jenis aset", html`<select class="select" id="f-asetDaftar" name="asetDaftar" data-asset-select></select>`, "Daftar sesuai lampiran PMK 72/2023, dikelompokkan per kelompok.")}
      </div>
      <p class="asset-finder__manual" data-show="cara:manual">Pilih jenis harta dan kelompoknya sendiri di bawah. Cocok bila Anda sudah tahu golongannya.</p>
      <div class="asset-pick" data-asset-pick hidden></div>
      <div data-asset-dwt hidden>
        ${row("dwt", "Berat kapal", html`<div class="money"><input id="f-dwt" name="dwt" type="text" inputmode="numeric" autocomplete="off" placeholder="mis. 500" data-int><span aria-hidden="true">DWT</span></div>`, "", TIP.dwt)}
      </div>
    </section>`;
}

function formHtml() {
  return html`
    <form class="calc-panel" id="susut" data-calc="susut" novalidate>
      <h2 class="calc-title">Penyusutan &amp; amortisasi fiskal</h2>
      <div class="calc-grid">
        <div class="calc-form">
          ${finderHtml()}
          ${row("jenis", "Jenis Harta", html`<select class="select" id="f-jenis" name="jenis">${Object.entries(dep.JENIS).map(([k, v]) => html`<option value="${k}">${v.label}</option>`)}</select>`,
            "Tanah tidak disusutkan. Bila membeli tanah beserta bangunan, masukkan nilai bangunannya saja.", TIP.jenis)}
          <div data-show="jenis:bukan|takberwujud">
            ${row("kelompok", "Kelompok Harta", html`<select class="select" id="f-kelompok" name="kelompok">${dep.KELOMPOK.map((k) => html`<option value="${k.id}">${k.label} – ${k.years} tahun</option>`)}</select>`,
              dep.KELOMPOK[0].contoh, TIP.kelompok)}
          </div>
          <div data-show="jenis:permanen">
            ${radios("masa", "Masa Manfaat", [["tabel", "20 tahun (tarif 5%)"], ["aktual", "Masa manfaat sebenarnya"]], TIP.masa)}
            <div data-show="masa:aktual">${row("masaAktual", "Masa Manfaat Sebenarnya", html`<div class="money"><input id="f-masaAktual" name="masaAktual" type="text" inputmode="numeric" autocomplete="off" placeholder="mis. 30" data-int><span aria-hidden="true">tahun</span></div>`,
              "Boleh dipakai bila masa manfaat bangunan menurut pembukuan lebih dari 20 tahun.")}</div>
          </div>
          ${row("harga", "Harga Perolehan", html`<div class="money"><span aria-hidden="true">Rp</span><input id="f-harga" name="harga" type="text" inputmode="numeric" autocomplete="off" placeholder="0" data-money></div>`,
            "Harga beli ditambah biaya sampai harta siap dipakai (ongkos kirim, pemasangan). PPN yang bisa dikreditkan tidak ikut dihitung.", TIP.harga)}
          <div class="calc-row"><span class="calc-row__label"><label for="f-bulan">Mulai Disusutkan</label>${tip(TIP.mulai)}</span>
            <div class="calc-row__ctl"><div class="calc-pair">
              <select class="select" id="f-bulan" name="bulan" aria-label="Bulan">${MONTHS.map((m, i) => html`<option value="${i + 1}">${m}</option>`)}</select>
              <input class="input dep-year" name="tahun" type="number" inputmode="numeric" min="1990" max="2100" value="${THIS_YEAR}" aria-label="Tahun">
            </div><small class="calc-hint">Umumnya bulan harta dibeli atau selesai dibangun. Tahun pertama dihitung sebanding jumlah bulannya.</small></div></div>
          <div data-show="jenis:bukan|takberwujud">${radios("metode", "Metode", [["", "Bandingkan keduanya"], ["gl", "Garis lurus"], ["sm", "Saldo menurun"]], TIP.metode)}</div>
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
    <p class="calc-disclaimer">${icon("sparkles", { size: 14 })}<span>Alat bantu edukasi. Pencarian aset mencocokkan nama dengan <a href="${aset.SUMBER.url}" target="_blank" rel="noopener noreferrer">lampiran PMK 72/2023</a>; periksa kembali teks lampiran yang ditampilkan dan bidang usaha Anda. Tahun buku dianggap sama dengan tahun kalender. Untuk kepastian, <a href="${pathTo("contact.html")}">hubungi kami</a>.</span></p>`;
}


// ---------------------------------------------------------------- pemilih aset
// `picked` = aset yang dipilih lewat pencarian/daftar. Mengubah jenis/kelompok secara manual menghapusnya.
let picked = null;
let options = [];      // hasil pencarian yang sedang tampil
let active = -1;

const kel = (id) => dep.KELOMPOK.find((k) => k.id === id);
const kelText = (id) => { const k = kel(id); return k ? `${k.label} · ${k.years} tahun` : ""; };
const optMeta = (o) => o.kind === "bangunan" ? (o.a.jenis ? `${dep.JENIS[o.a.jenis].label} · ${dep.JENIS[o.a.jenis].years} tahun` : "Tidak disusutkan")
  : o.kind === "tidakada" ? "Kelompok 3 · 16 tahun (Pasal 4 ayat (1))"
  : `${o.a.dwt ? "Kelompok menurut berat (DWT)" : kelText(o.a.kelompok)} · ${o.a.usahaLabel}`;

function searchOptions(q) {
  const out = [
    ...aset.searchBangunan(q).map((a) => ({ kind: "bangunan", a, name: a.name })),
    ...aset.searchAssets(q, 8).map((a) => ({ kind: "aset", a, name: a.name })),
  ];
  if (!out.length && q.trim().length >= 2) out.push({ kind: "tidakada", name: `“${q.trim()}” tidak ada di lampiran`, q: q.trim() });
  return out;
}

function renderList(form, q) {
  const list = form.querySelector("[data-asset-list]"), input = form.querySelector("[data-asset-input]");
  options = q.trim().length >= 2 ? searchOptions(q) : [];
  active = options.length ? 0 : -1;
  setHtml(list, html`${options.map((o, i) => html`
    <li class="asset-opt ${o.kind === "tidakada" ? "asset-opt--none" : ""}" role="option" id="${"asset-opt-" + i}" data-opt="${i}" aria-selected="${i === active ? "true" : "false"}">
      <b>${o.name}</b><small>${optMeta(o)}</small></li>`)}`);
  list.hidden = !options.length;
  input.setAttribute("aria-expanded", String(!list.hidden));
  input.setAttribute("aria-activedescendant", active >= 0 ? `asset-opt-${active}` : "");
}

function moveActive(form, d) {
  if (!options.length) return;
  active = (active + d + options.length) % options.length;
  form.querySelectorAll("[data-opt]").forEach((li, i) => li.setAttribute("aria-selected", String(i === active)));
  form.querySelector(`#asset-opt-${active}`)?.scrollIntoView({ block: "nearest" });
  form.querySelector("[data-asset-input]").setAttribute("aria-activedescendant", `asset-opt-${active}`);
}

function closeList(form) {
  const list = form.querySelector("[data-asset-list]");
  list.hidden = true;
  form.querySelector("[data-asset-input]").setAttribute("aria-expanded", "false");
}

/** Terapkan aset terpilih: isi jenis & kelompok otomatis. */
function applyPick(form, p) {
  picked = p;
  const f = form.elements;
  if (p?.kind === "aset") {
    f.jenis.value = "bukan";
    if (!p.a.dwt) f.kelompok.value = p.a.kelompok;
    else kapalKelompok(form);
  } else if (p?.kind === "bangunan" && p.a.jenis) {
    f.jenis.value = p.a.jenis;
  } else if (p?.kind === "tidakada") {
    f.jenis.value = "bukan"; f.kelompok.value = aset.TIDAK_TERCANTUM.kelompok;
  }
  renderPick(form);
  syncVisibility(form); compute(form);
}

function kapalKelompok(form) {
  if (picked?.kind !== "aset" || !picked.a.dwt) return null;
  const w = digits(form.elements.dwt.value);
  if (!w) { picked.k = null; return null; }
  const k = aset.kelompokKapal(picked.a.dwt, w);
  picked.k = k;
  form.elements.kelompok.value = k.kelompok;
  return k;
}

function renderPick(form) {
  const box = form.querySelector("[data-asset-pick]");
  const dwtRow = form.querySelector("[data-asset-dwt]");
  const p = picked;
  dwtRow.hidden = !(p?.kind === "aset" && p.a.dwt);
  box.hidden = !p;
  if (!p) return setHtml(box, html``);
  let badge, body;
  if (p.kind === "aset" && p.a.dwt) {
    badge = p.k ? kelText(p.k.kelompok) : "Isi berat kapal";
    body = html`<p>${p.a.dwt === "perahu" ? "Perahu layar: sampai 250 DWT kelompok 2; di atas 250 DWT kelompok 3." : "Kapal: sampai 100 DWT kelompok 2; di atas 100 s.d. 1.000 DWT kelompok 3; di atas 1.000 DWT kelompok 4."}</p>
      <small>${p.k ? aset.refText(p.k.ref) : "Lampiran huruf B, C, D"} PMK 72/2023 · ${p.a.usahaLabel}</small>`;
  } else if (p.kind === "aset") {
    badge = kelText(p.a.kelompok);
    body = html`<blockquote>${p.a.text}</blockquote><small>${aset.refText(p.a.ref)} PMK 72/2023 · Bidang usaha: ${p.a.usahaLabel}</small>
      ${p.a.ambigu ? html`<p class="asset-pick__warn">Lampiran menyebut dok terapung di kelompok 3 dan kelompok 4. Kalkulator memakai pilihan Anda; konfirmasikan ke KPP bila ragu.</p>` : ""}`;
  } else if (p.kind === "bangunan") {
    badge = p.a.jenis ? `${dep.JENIS[p.a.jenis].years} tahun` : "Tidak disusutkan";
    body = html`<blockquote>${p.a.text}</blockquote><small>Dasar: ${p.a.dasar}</small>`;
  } else {
    badge = kelText("3");
    body = html`<p>Aset ini tidak tercantum di lampiran PMK 72/2023, jadi memakai masa manfaat kelompok 3.${tip(TIP.tidakAda)}</p><small>Dasar: ${aset.TIDAK_TERCANTUM.dasar}</small>`;
  }
  setHtml(box, html`
    <div class="asset-pick__top">
      <span class="asset-pick__icon">${icon("check", { size: 16 })}</span>
      <div class="asset-pick__name"><small>Aset terpilih</small><b>${p.kind === "tidakada" ? p.q : p.name}</b></div>
      <span class="asset-pick__badge" data-out="kelompok">${badge}</span>
      <button type="button" class="asset-pick__clear" data-asset-clear aria-label="Hapus pilihan aset">${icon("close", { size: 14 })}</button>
    </div>
    <div class="asset-pick__body">${body}</div>`);
}

function fillDaftar(form) {
  const sel = form.querySelector("[data-asset-select]");
  const list = aset.assetsByUsaha(form.elements.usaha.value);
  const groups = [...new Set(list.map((a) => a.kelompok || "dwt"))].sort();
  setHtml(sel, html`<option value="">— pilih aset —</option>${groups.map((g) => html`
    <optgroup label="${g === "dwt" ? "Kapal & perahu (kelompok menurut DWT)" : kelText(g)}">
      ${list.filter((a) => (a.kelompok || "dwt") === g).map((a) => html`<option value="${a.id}">${a.name}</option>`)}</optgroup>`)}`);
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
    <div class="dep-schedule__head">
      <h3 class="dep-schedule__title">Jadwal penyusutan per tahun${tip("Klik baris tahun untuk melihat rincian penyusutan setiap bulannya. Beban per bulan dalam satu tahun sama rata; selisih pembulatan rupiah masuk ke bulan terakhir sehingga jumlahnya sama dengan angka tahunan.")}</h3>
      <button type="button" class="btn btn--ghost btn--sm" data-months-all aria-pressed="false">${icon("calendar", { size: 14 })} <span>Tampilkan semua bulan</span></button>
    </div>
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
            return html`<tr class="dep-year-row" data-year="${i}"><th scope="row"><button type="button" class="dep-toggle" data-year-toggle="${i}" aria-expanded="false" aria-label="${"Rincian bulanan tahun " + r0.year}">${icon("chevronRight", { size: 14 })}<span>${r0.year}</span></button></th><td>${r0.months}</td>
              ${s.map((x) => { const r = x.rows[i]; return r ? html`<td>${rupiah(r.depreciation)}</td><td>${rupiah(r.accumulated)}</td><td>${rupiah(r.bookValue)}</td>` : html`<td>–</td><td>–</td><td>–</td>`; })}</tr>`;
          })}
        </tbody>
        <tfoot><tr><th scope="row" colspan="2">Jumlah</th>${s.map((x) => html`<td>${rupiah(x.rows.reduce((a, r) => a + r.depreciation, 0))}</td><td></td><td></td>`)}</tr></tfoot>
      </table>
    </div>`;
}

// ---------------------------------------------------------------- rincian bulanan
let lastRes = null;
const openYears = new Set();   // tahun yang sedang dibuka; dipertahankan saat angka dihitung ulang

function monthRowsHtml(res, i) {
  const per = res.schedules.map((x) => (x.rows[i] ? dep.monthlyRows(x, i) : []));
  const ref = per.find((m) => m.length) || [];
  return html`${ref.map((m0, k) => html`<tr class="dep-month" data-of="${i}">
    <th scope="row">${MONTHS[m0.month - 1]} ${m0.year}</th><td>1</td>
    ${per.map((m) => { const x = m[k]; return x ? html`<td>${rupiah(x.depreciation)}${x.lumpSum ? html`<span class="dep-lump" data-tip="Bulan terakhir masa manfaat: sisa nilai buku disusutkan sekaligus (saldo menurun)." tabindex="0">*</span>` : ""}</td><td>${rupiah(x.accumulated)}</td><td>${rupiah(x.bookValue)}</td>` : html`<td>–</td><td>–</td><td>–</td>`; })}</tr>`)}`;
}

function setYear(table, i, open) {
  const row = table.querySelector(`tr[data-year="${i}"]`);
  if (!row || !lastRes) return;
  let months = table.querySelectorAll(`tr.dep-month[data-of="${i}"]`);
  if (open && !months.length) {
    row.insertAdjacentHTML("afterend", monthRowsHtml(lastRes, i).toString());   // markup dari html`` (sudah di-escape)
    months = table.querySelectorAll(`tr.dep-month[data-of="${i}"]`);
  }
  months.forEach((m) => { m.hidden = !open; });
  row.classList.toggle("is-open", open);
  row.querySelector("[data-year-toggle]").setAttribute("aria-expanded", String(open));
  open ? openYears.add(i) : openYears.delete(i);
}

function syncAllButton(table) {
  const btn = table.querySelector("[data-months-all]");
  if (!btn) return;
  const all = table.querySelectorAll("tr[data-year]").length;
  const on = all > 0 && openYears.size >= all;
  btn.setAttribute("aria-pressed", String(on));
  btn.querySelector("span").textContent = on ? "Sembunyikan rincian bulan" : "Tampilkan semua bulan";
}

function render(form, res, err) {
  const out = (k) => form.querySelector(`[data-out="${k}"]`);
  const msg = out("msg"), table = out("table"), insight = out("insight");
  msg.hidden = !err; msg.textContent = err || "";
  if (!res) {
    setHtml(out("summary"), html`<div><dt>Masa manfaat</dt><dd>–</dd></div>`);
    insight.hidden = true; table.hidden = true; setHtml(table, html``);
    return;
  }
  const first = res.schedules[0].rows[0];
  setHtml(out("summary"), html`
    ${picked && picked.kind !== "tidakada" ? html`<div><dt>Aset</dt><dd>${picked.name}</dd></div>` : ""}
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
  lastRes = res;
  setHtml(table, tableHtml(res));
  table.hidden = false;
  const years = table.querySelectorAll("tr[data-year]").length;
  [...openYears].forEach((i) => (i < years ? setYear(table, i, true) : openYears.delete(i)));
  syncAllButton(table);
}

function compute(form) {
  const d = new FormData(form);
  const cost = digits(d.get("harga"));
  if (picked?.kind === "bangunan" && !picked.a.jenis) return render(form, null, "Tanah tidak disusutkan. Bila membeli tanah beserta bangunan, cari \"bangunan\" dan masukkan nilai bangunannya saja.");
  if (picked?.kind === "aset" && picked.a.dwt && !picked.k) return render(form, null, cost ? "Isi berat kapal (DWT) untuk menentukan kelompoknya." : "");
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
  fillDaftar(form);
  syncVisibility(form);
  const input = form.querySelector("[data-asset-input]");
  const list = form.querySelector("[data-asset-list]");
  input.addEventListener("input", () => renderList(form, input.value));
  input.addEventListener("focus", () => { if (input.value.trim().length >= 2) renderList(form, input.value); });
  input.addEventListener("blur", () => setTimeout(() => closeList(form), 120));
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (list.hidden) renderList(form, input.value); else moveActive(form, e.key === "ArrowDown" ? 1 : -1);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (!list.hidden && options[active]) choose(options[active]);
    } else if (e.key === "Escape" && !list.hidden) { e.stopPropagation(); closeList(form); }
  });
  list.addEventListener("mousedown", (e) => e.preventDefault());   // jaga fokus di kotak cari
  list.addEventListener("click", (e) => {
    const li = e.target.closest("[data-opt]");
    if (li) choose(options[Number(li.dataset.opt)]);
  });
  function choose(o) {
    input.value = o.kind === "tidakada" ? o.q : o.name;
    closeList(form);
    applyPick(form, o);
  }
  form.addEventListener("click", (e) => {
    const table = form.querySelector('[data-out="table"]');
    const yt = e.target.closest("[data-year-toggle]");
    const yr = !yt && !e.target.closest("button, a, [data-tip]") && e.target.closest("tr.dep-year-row");
    if (yt || yr) {
      const i = Number((yt || yr).dataset.yearToggle ?? yr.dataset.year);
      setYear(table, i, !openYears.has(i)); syncAllButton(table); return;
    }
    if (e.target.closest("[data-months-all]")) {
      const rows = [...table.querySelectorAll("tr[data-year]")].map((r) => Number(r.dataset.year));
      const open = openYears.size < rows.length;
      rows.forEach((i) => setYear(table, i, open)); syncAllButton(table); return;
    }
    const q = e.target.closest("[data-asset-quick]");
    if (q) {
      const o = searchOptions(q.dataset.assetQuick).find((x) => x.name === q.dataset.assetQuick);
      if (o) { input.value = o.name; applyPick(form, o); }
    }
    if (e.target.closest("[data-asset-clear]")) {
      input.value = ""; form.elements.asetDaftar.value = "";
      applyPick(form, null); input.focus();
    }
  });
  form.addEventListener("change", (e) => {
    const n = e.target.name;
    if (n === "usaha") { fillDaftar(form); }
    else if (n === "asetDaftar") {
      const a = aset.ASSETS.find((x) => x.id === e.target.value);
      applyPick(form, a ? { kind: "aset", a, name: a.name } : null);
    } else if ((n === "jenis" || n === "kelompok") && picked) { picked = null; renderPick(form); }
    else if (n === "cara" && e.target.value === "manual" && picked) { picked = null; renderPick(form); }
  }, true);
  form.elements.dwt.addEventListener("input", () => { kapalKelompok(form); renderPick(form); });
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
  form.addEventListener("reset", () => setTimeout(() => { picked = null; openYears.clear(); closeList(form); fillDaftar(form); renderPick(form); syncVisibility(form); compute(form); }));
}

const root = document.getElementById("calc-root");
setHtml(root, pageHtml());
bind(root.querySelector("#susut"));
