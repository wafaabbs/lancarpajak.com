// Kalkulator Pajak (kalkulator-pajak.html). Pengguna memilih jenis pajak lewat kartu bergambar berpenjelasan awam
// (PPh 21, 23, 4(2), 22, 15, Badan, PPN, PPnBM). Setiap jenis = <form> sendiri; hasil dihitung langsung saat isian
// berubah (tombol Hitung tetap ada). Istilah teknis diberi tooltip petunjuk (components/tooltip.js, muncul saat
// kursor diam / fokus / ketuk). Semua rumus ada di core/tax.js; halaman ini hanya UI. Tanpa server, tanpa captcha.

import { html, raw, setHtml } from "../core/dom.js";
import { setPageMeta } from "../core/seo.js";
import { pathTo } from "../core/url.js";
import { icon } from "../components/icons.js";
import * as tax from "../core/tax.js";
import { tip } from "../components/tooltip.js";
import { bootChrome } from "./boot.js";

bootChrome();
setPageMeta({ title: "Kalkulator Pajak", description: document.querySelector('meta[name="description"]')?.getAttribute("content") || "" });

const { rupiah, fmtPct } = tax;
const MONTHS = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
const TABS = [
  { id: "pph21", label: "PPh 21", short: "Gaji & honor", icon: "user",
    intro: "Pajak penghasilan orang pribadi dari pekerjaan: gaji bulanan karyawan, honor bukan pegawai, pesangon, sampai hitungan akhir tahun. Yang memotong dan menyetor adalah pemberi kerja." },
  { id: "pph23", label: "PPh 23", short: "Jasa, sewa alat, dividen", icon: "briefcase",
    intro: "Dipotong oleh perusahaan saat membayar jasa, sewa alat/kendaraan, royalti, hadiah, bunga, atau dividen ke pihak lain. Penerima yang tidak punya NPWP dipotong dua kali lipat." },
  { id: "pph42", label: "PPh 4 (2)", short: "Pajak final: sewa, UMKM", icon: "home",
    intro: "Pajak final: sekali dipotong atau disetor, urusan pajak atas penghasilan itu selesai. Contohnya sewa tanah/bangunan 10%, jasa konstruksi, dan PPh final UMKM 0,5% dari omzet." },
  { id: "pph22", label: "PPh 22", short: "Impor & pembelian", icon: "receipt",
    intro: "Dipungut pada transaksi tertentu, misalnya impor barang, penjualan ke bendahara pemerintah, atau penjualan BBM. Umumnya menjadi kredit pajak yang mengurangi pajak tahunan." },
  { id: "pph15", label: "PPh 15", short: "Pelayaran & penerbangan", icon: "send",
    intro: "Cara hitung khusus (norma) untuk perusahaan pelayaran dan penerbangan: pajaknya persentase dari peredaran bruto, bukan dari laba." },
  { id: "badan", label: "PPh Badan", short: "Pajak laba perusahaan", icon: "chart",
    intro: "Pajak tahunan atas laba perusahaan (PT, CV, koperasi, dan sebagainya). Tarif umum 22%. Perusahaan beromzet sampai Rp50 miliar mendapat potongan 50% tarif untuk bagian omzet sampai Rp4,8 miliar." },
  { id: "ppn", label: "PPN", short: "Pajak atas belanja", icon: "tag",
    intro: "Pajak yang ditambahkan ke harga barang/jasa dan dibayar pembeli. Tarifnya 12%, tetapi untuk barang/jasa umum dikalikan DPP 11/12, sehingga efektif 11% dari harga." },
  { id: "ppnbm", label: "PPnBM", short: "Barang mewah", icon: "sparkles",
    intro: "Pajak tambahan di luar PPN untuk barang yang tergolong mewah, misalnya kendaraan bermotor tertentu. Besar tarifnya bergantung pada kelompok barang." },
];

// Penjelasan awam untuk tooltip petunjuk (muncul saat kursor diam di ikon (i) atau istilah).
const TIP = {
  mode: "Bulanan: gaji karyawan tetap setiap bulan. Final: pesangon atau uang pensiun yang dibayar sekaligus, dan honor PNS/TNI/Polri dari APBN/APBD. Tidak final: bukan pegawai, pegawai tidak tetap, peserta kegiatan. Tahunan: hitung ulang di akhir tahun untuk bukti potong 1721-A1.",
  kode: "Kode jenis penghasilan yang tertulis di bukti potong. Pilih yang paling cocok dengan penghasilan yang dibayarkan.",
  gross: "Gross: pajak dipotong dari penghasilan penerima. Gross up: perusahaan menanggung pajaknya lewat tunjangan pajak, jadi penerima menerima jumlah utuh.",
  akumulasi: "Aktifkan bila di bulan yang sama orang ini sudah menerima penghasilan lain dari Anda yang sudah dipotong PPh 21, supaya tarif dihitung dari totalnya.",
  bruto: "Penghasilan kotor: semua yang diterima sebelum dipotong apa pun, termasuk tunjangan, lembur, dan bonus.",
  ptkp: "Penghasilan Tidak Kena Pajak, yaitu bagian penghasilan yang bebas pajak. TK = tidak kawin, K = kawin, angka = jumlah tanggungan (maks. 3). Contoh: K/1 = kawin dengan 1 tanggungan.",
  ter: "TER (Tarif Efektif Rata-rata) adalah tarif sederhana per bulan dari tabel PP 58/2023. Kategori A, B, atau C dipilih otomatis dari status PTKP.",
  duaTahun: "Centang bila orang yang sama sudah menerima pembayaran sejenis dalam 2 tahun terakhir. Jumlahnya digabung supaya tarif berlapisnya tepat.",
  golongan: "Golongan PNS (atau pangkat TNI/Polri) penerima honor dari APBN/APBD menentukan tarif final: 0%, 5%, atau 15%.",
  hari: "Jumlah hari orang itu bekerja dalam pembayaran ini, untuk menghitung rata-rata upah per hari.",
  jenisTahunan: "Pegawai tetap memakai biaya jabatan; pensiunan memakai biaya pensiun. Keduanya mengurangi penghasilan sebelum dihitung pajaknya.",
  metodeTahunan: "Setahun: pegawai bekerja sepanjang tahun (atau masuk/keluar di tengah tahun dan tetap di Indonesia). Disetahunkan: penghasilan beberapa bulan dihitung seolah setahun penuh, mis. ekspatriat yang pulang ke negaranya.",
  masa: "Bulan pertama dan terakhir orang ini menerima penghasilan dari Anda di tahun pajak ini.",
  obj: "Jenis transaksi atau penghasilan yang dibayarkan. Tarif pajak mengikuti pilihan ini.",
  dpp: "DPP (Dasar Pengenaan Pajak) adalah angka yang dikalikan tarif. Biasanya jumlah yang dibayarkan, tanpa PPN.",
  npwp: "Penerima tanpa NPWP (atau NIK yang belum terdaftar sebagai NPWP) dikenai tarif 100% lebih tinggi.",
  peredaran: "Omzet: total penjualan/pendapatan usaha selama setahun sebelum dikurangi biaya.",
  pkpBadan: "Penghasilan Kena Pajak = laba fiskal, yaitu laba setelah dikurangi biaya yang boleh dikurangkan menurut aturan pajak.",
  tbk: "Perusahaan terbuka yang paling sedikit 40% sahamnya diperdagangkan di bursa (dan memenuhi syarat lain) mendapat tarif 3% lebih rendah.",
  jenisPpn: "Barang/jasa umum memakai DPP 11/12 (efektif 11%). Barang mewah memakai tarif 12% penuh dari harga jual.",
  inklusif: "Belum termasuk: pajak ditambahkan di atas harga. Sudah termasuk: harga yang dibayar sudah mengandung pajak, kalkulator memisahkannya.",
  harga: "Harga barang/jasa yang ditagihkan ke pembeli.",
  tarifPpnbm: "Tarif PPnBM berbeda untuk setiap kelompok barang mewah dan ditetapkan PP/PMK. Cek kelompok barang Anda.",
  rate: "Persentase yang dikalikan dengan DPP. Untuk PPh 21 bulanan, ini tarif TER sesuai kategori dan penghasilan.",
};

// ---------------------------------------------------------------- potongan markup
const ptkpOptions = () => html`<option value="">Pilih PTKP</option>${Object.entries(tax.PTKP).map(([k, v]) => html`<option value="${k}">${k} – ${rupiah(v)}</option>`)}`;
const lbl = (name, label, help) => html`<span class="calc-row__label"><label for="${"f-" + name}">${label}</label>${help ? tip(help) : ""}</span>`;
const money = (name, label, { hint = "", readonly = false, help = "" } = {}) => html`
  <div class="calc-row" data-row="${name}">${lbl(name, label, help)}
    <div class="calc-row__ctl"><div class="money"><span aria-hidden="true">Rp</span><input id="${"f-" + name}" name="${name}" type="text" inputmode="numeric" autocomplete="off" placeholder="0" data-money ${readonly ? raw("readonly") : ""}></div>
    ${hint ? html`<small class="calc-hint">${hint}</small>` : ""}</div></div>`;
const select = (name, label, options, { hint = "", help = "" } = {}) => html`
  <div class="calc-row" data-row="${name}">${lbl(name, label, help)}
    <div class="calc-row__ctl"><select class="select" id="${"f-" + name}" name="${name}">${options}</select>${hint ? html`<small class="calc-hint">${hint}</small>` : ""}</div></div>`;
const radios = (name, label, items, help = "") => html`
  <div class="calc-row" data-row="${name}"><span class="calc-row__label"><span id="${"l-" + name}">${label}</span>${help ? tip(help) : ""}</span>
    <div class="calc-row__ctl calc-radios" role="radiogroup" aria-labelledby="${"l-" + name}">
      ${items.map(([v, t], i) => html`<label class="calc-radio"><input type="radio" name="${name}" value="${v}" ${i === 0 ? raw("checked") : ""}><span>${t}</span></label>`)}</div></div>`;
const toggle = (name, label, { on = "Ada", off = "Tidak Ada", target = "", help = "" } = {}) => html`
  <div class="calc-row" data-row="${name}"><span class="calc-row__label"><span id="${"l-" + name}">${label}</span>${help ? tip(help) : ""}</span>
    <div class="calc-row__ctl calc-toggle-wrap"><label class="switch"><input type="checkbox" name="${name}" aria-labelledby="${"l-" + name}" data-toggle-target="${target}"><span class="switch__track"></span><span class="switch__text" data-on="${on}" data-off="${off}">${off}</span></label>
    ${target ? money(target, "", {}) : ""}</div></div>`;
const check = (name, text, help, { checked = false } = {}) => html`<div class="calc-row"><span class="calc-row__label"></span><div class="calc-row__ctl"><label class="calc-check"><input type="checkbox" name="${name}" ${checked ? raw("checked") : ""}> <span>${text}</span></label>${help ? tip(help) : ""}</div></div>`;
const intro = (id) => { const t = TABS.find((x) => x.id === id); return html`
  <div class="tax-intro"><span class="tax-intro__icon">${icon(t.icon, { size: 20 })}</span>
    <div><h2 class="calc-title">${t.label} <small>${t.short}</small></h2><p><b>Untuk apa?</b> ${t.intro}</p></div></div>`; };
const objOptions = (list) => html`${list.map((o) => html`<option value="${o.id}">${o.label} – ${fmtPct(o.rate)}</option>`)}`;

function resultPanel(id, title, { note = "" } = {}) {
  return html`
    <aside class="calc-result" aria-live="polite" data-result="${id}">
      <div class="calc-result__head"><span class="calc-badge">${title}</span></div>
      <dl class="calc-out">
        <div class="calc-out__main calc-out__hero"><dt data-out="label">Pajak terutang</dt><dd data-out="pph">–</dd></div>
        <div><dt>DPP ${tip(TIP.dpp)}</dt><dd data-out="dpp">–</dd></div>
        <div><dt>Tarif ${tip(TIP.rate)}</dt><dd data-out="rate">–</dd></div>
      </dl>
      <details class="calc-steps" open><summary>Rincian penghitungan</summary><ol data-out="steps"><li class="calc-muted">Isi formulir untuk melihat rincian.</li></ol></details>
      <p class="calc-msg" data-out="msg" hidden></p>
      ${note ? html`<p class="calc-note">${icon("book", { size: 14 })}<span>${note}</span></p>` : ""}
    </aside>`;
}

const submitRow = () => html`<div class="calc-actions"><button type="reset" class="btn btn--ghost btn--sm">Atur ulang</button><button type="submit" class="btn btn--accent btn--sm">${icon("calculator", { size: 16 })} Hitung</button></div>`;

function pph21Panel() {
  const kodeBulanan = html`<option value="21-100-01">21-100-01 Pegawai Tetap</option><option value="21-100-02">21-100-02 Penerima Pensiun Berkala</option>`;
  const kodeFinal = html`${Object.entries(tax.FINAL).map(([k, v]) => html`<option value="${k}">${k} ${v.label}</option>`)}`;
  const kodeTF = html`${Object.entries(tax.TIDAK_FINAL).map(([k, v]) => html`<option value="${k}">${k} ${v.label}</option>`)}`;
  const lines = [
    ["h", "PENGHASILAN BRUTO"], [1, "Gaji/pensiun atau THT/JHT"], [2, "Tunjangan PPh"], [3, "Tunjangan lainnya, uang lembur, dan sebagainya"],
    [4, "Honorarium dan imbalan lain sejenisnya"], [5, "Premi asuransi yang dibayarkan pemberi kerja"], [6, "Penerimaan dalam bentuk natura dan kenikmatan lainnya yang dikenakan pemotongan PPh 21"],
    [7, "Tantiem, bonus, gratifikasi, jasa produksi, dan THR"], [8, "Jumlah penghasilan bruto (1 s.d. 7)", "c"],
    ["h", "PENGURANGAN"], [9, "Biaya jabatan/biaya pensiun", "c"], [10, "Iuran terkait pensiun atau hari tua"], [11, "Zakat/sumbangan keagamaan wajib melalui pemberi kerja"],
    [12, "Jumlah pengurangan (9 s.d. 11)", "c"],
    ["h", "PENGHITUNGAN PPh PASAL 21"], [13, "Jumlah penghasilan neto (8 – 12)", "c"], [14, "Penghasilan neto masa pajak sebelumnya"],
    [15, "Jumlah penghasilan neto untuk penghitungan PPh 21 (setahun/disetahunkan)", "c"], [16, "Penghasilan tidak kena pajak (PTKP)", "c"],
    [17, "Penghasilan kena pajak setahun/disetahunkan (15 – 16)", "c"], [18, "PPh 21 atas PKP setahun/disetahunkan", "c"],
    [19, "PPh 21 yang telah dipotong masa pajak sebelumnya"], [20, "PPh 21 terutang (18 – 19)", "c"],
  ];
  return html`
    <form class="calc-panel" id="pph21" data-calc="pph21" novalidate>
      ${intro("pph21")}
      <div class="calc-grid">
        <div class="calc-form">
          ${select("mode", "Jenis Pemotongan", html`<option value="bulanan">PPh 21 Bulanan</option><option value="final">PPh 21 Final</option><option value="tidakfinal">PPh 21 Tidak Final</option><option value="tahunan">PPh 21 Tahunan</option>`, { help: TIP.mode })}
          <div data-show="mode:bulanan">
            ${select("kdBulanan", "Kode Objek Pajak", kodeBulanan, { help: TIP.kode })}
            ${radios("grossBulanan", "Skema Penghitungan", [["0", "Gross"], ["1", "Gross Up"]], TIP.gross)}
            ${toggle("optAkBulanan", "Penghasilan yang telah dipotong PPh 21 pada masa pajak yang sama", { target: "akBulanan", help: TIP.akumulasi })}
            ${money("brutoBulanan", "Penghasilan Bruto", { hint: "Seluruh penghasilan bruto sebulan: gaji, tunjangan, lembur, bonus, premi yang dibayar pemberi kerja.", help: TIP.bruto })}
            ${select("ptkpBulanan", "PTKP", ptkpOptions(), { hint: "Menentukan kategori TER: A (TK/0, TK/1, K/0), B (TK/2, TK/3, K/1, K/2), C (K/3).", help: `${TIP.ptkp} ${TIP.ter}` })}
          </div>
          <div data-show="mode:final" hidden>
            ${select("kdFinal", "Kode Objek Pajak", kodeFinal, { help: TIP.kode })}
            <div data-show="kdFinal:21-401-01|21-401-02">${check("cbDuaTahun", "Transaksi dilakukan dalam kurun waktu 2 tahun", TIP.duaTahun)}</div>
            <div data-show="cbDuaTahun:on">${money("akFinal", "Akumulasi Penghasilan Bruto Sebelumnya")}</div>
            ${money("brutoFinal", "Penghasilan Bruto", { help: TIP.bruto })}
            <div data-show="kdFinal:21-402-01">${select("golongan", "Golongan", html`${tax.GOLONGAN.map((g) => html`<option value="${g.rate}">${g.label}</option>`)}`, { help: TIP.golongan })}</div>
          </div>
          <div data-show="mode:tidakfinal" hidden>
            ${select("kdTF", "Kode Objek Pajak", kodeTF, { help: TIP.kode })}
            <div data-show="kdTF:21-100-03">${select("jenisTF", "Jenis", html`<option value="harian">Upah harian/mingguan/satuan/borongan (TER harian)</option><option value="bulanan">Upah dibayar bulanan (TER bulanan)</option>`)}</div>
            <div data-hide="ptt-harian">
              ${radios("grossTF", "Skema Penghitungan", [["0", "Gross"], ["1", "Gross Up"]], TIP.gross)}
              ${toggle("optAkTF", "Penghasilan yang telah dipotong PPh 21 pada masa pajak yang sama", { target: "akTF", help: TIP.akumulasi })}
            </div>
            ${money("brutoTF", "Penghasilan Bruto", { help: TIP.bruto })}
            <div data-show="ptt-harian">${money("hariTF", "Jumlah Hari Kerja", { hint: "Untuk menghitung rata-rata upah sehari (batas Rp450.000 dan Rp2.500.000).", help: TIP.hari })}</div>
            <div data-show="ptt-bulanan">${select("ptkpTF", "PTKP", ptkpOptions(), { help: TIP.ptkp })}</div>
          </div>
          <div data-show="mode:tahunan" hidden>
            ${select("jenisTahunan", "Jenis PPh Tahunan", html`<option value="pegawai">PPh 21 Tahunan Pegawai Tetap (1721-A1)</option><option value="pensiunan">PPh 21 Tahunan Pensiunan (biaya pensiun)</option>`, { help: TIP.jenisTahunan })}
            ${select("ptkpTahunan", "PTKP", ptkpOptions(), { help: TIP.ptkp })}
            ${select("metode", "Penghitungan", html`<option value="setahun">Setahun</option><option value="disetahunkan">Disetahunkan</option>`, { hint: "Disetahunkan dipakai bila pegawai bekerja kurang dari setahun, mis. ekspatriat yang pulang ke negaranya.", help: TIP.metodeTahunan })}
            <div class="calc-row"><span class="calc-row__label"><span id="l-masa">Masa Penghasilan</span>${tip(TIP.masa)}</span>
              <div class="calc-row__ctl calc-pair" role="group" aria-labelledby="l-masa">
                <select class="select" name="masaAwal" aria-label="Masa awal">${MONTHS.map((m, i) => html`<option value="${i + 1}">${m}</option>`)}</select>
                <span aria-hidden="true">s.d.</span>
                <select class="select" name="masaAkhir" aria-label="Masa akhir">${MONTHS.map((m, i) => html`<option value="${i + 1}" ${i === 11 ? raw("selected") : ""}>${m}</option>`)}</select>
              </div></div>
          </div>
          <div data-hide="mode:tahunan">${submitRow()}</div>
        </div>
        <div data-hide="mode:tahunan">${resultPanel("pph21", "PENGHITUNGAN PPh PASAL 21", { note: "Dasar: PP 58/2023 dan PMK 168/2023 (TER), UU HPP (tarif Pasal 17), PP 68/2009 (pesangon/manfaat pensiun sekaligus)." })}</div>
      </div>
      <div data-show="mode:tahunan" hidden>
        <div class="calc-table-wrap">
          <table class="calc-table">
            <caption class="visually-hidden">Penghitungan PPh 21 tahunan</caption>
            <tbody>${lines.map(([n, label, kind]) => n === "h"
              ? html`<tr class="calc-table__group"><th colspan="3" scope="colgroup">${label}</th></tr>`
              : html`<tr class="${kind === "c" ? "is-calc" : ""}"><td class="calc-table__n">${n}</td><th scope="row">${label}</th>
                  <td><div class="money money--sm"><span aria-hidden="true">Rp</span><input name="${"a" + n}" type="text" inputmode="numeric" autocomplete="off" placeholder="0" aria-label="${label}" data-money ${kind === "c" ? raw("readonly tabindex=\"-1\"") : ""}></div></td></tr>`)}
            </tbody>
          </table>
        </div>
        <p class="calc-note">${icon("book", { size: 14 })}<span>Baris berlatar abu dihitung otomatis. Biaya jabatan 5% maks. Rp500.000 sebulan (biaya pensiun 5% maks. Rp200.000 sebulan). PKP dibulatkan ke bawah ke ribuan. Nilai negatif pada baris 20 berarti lebih dipotong.</span></p>
        ${submitRow()}
      </div>
    </form>`;
}

function flatPanel(id, title, list, { npwp = false, grossUp = false, note, label = "Penghasilan Bruto / DPP" }) {
  return html`
    <form class="calc-panel" id="${id}" data-calc="${id}" novalidate hidden>
      ${intro(id)}
      <div class="calc-grid">
        <div class="calc-form">
          ${select("obj", "Objek Pajak", objOptions(list), { help: TIP.obj })}
          ${grossUp ? radios("gross", "Skema Penghitungan", [["0", "Gross"], ["1", "Gross Up"]], TIP.gross) : ""}
          ${money("dpp", label, { help: id === "pph15" ? TIP.peredaran : TIP.dpp })}
          ${npwp ? check("npwp", "Penerima penghasilan memiliki NPWP (atau NIK terintegrasi)", TIP.npwp, { checked: true }) : ""}
          ${submitRow()}
        </div>
        ${resultPanel(id, `PENGHITUNGAN ${title.toUpperCase()}`, { note })}
      </div>
    </form>`;
}

function badanPanel() {
  return html`
    <form class="calc-panel" id="badan" data-calc="badan" novalidate hidden>
      ${intro("badan")}
      <div class="calc-grid">
        <div class="calc-form">
          ${money("peredaran", "Peredaran Bruto Setahun", { hint: "Fasilitas Pasal 31E berlaku untuk peredaran bruto sampai Rp50 miliar.", help: TIP.peredaran })}
          ${money("pkp", "Penghasilan Kena Pajak", { help: TIP.pkpBadan })}
          ${check("tbk", "Perseroan terbuka (≥40% saham di bursa) – tarif 19%", TIP.tbk)}
          ${submitRow()}
        </div>
        ${resultPanel("badan", "PENGHITUNGAN PPh BADAN", { note: "Dasar: Pasal 17 ayat (1) huruf b dan Pasal 31E UU PPh s.t.d.t.d. UU HPP (tarif 22%)." })}
      </div>
    </form>`;
}

function ppnPanel(id, luxury) {
  return html`
    <form class="calc-panel" id="${id}" data-calc="${id}" novalidate hidden>
      ${intro(id)}
      <div class="calc-grid">
        <div class="calc-form">
          ${luxury ? select("tarif", "Tarif PPnBM", html`${tax.PPNBM_RATES.map((r) => html`<option value="${r}">${fmtPct(r)}</option>`)}`, { hint: "Tarif mengikuti kelompok barang mewah dalam PP/PMK yang berlaku.", help: TIP.tarifPpnbm })
            : select("jenis", "Jenis Penyerahan", html`<option value="umum">Barang/jasa kena pajak umum (DPP nilai lain 11/12)</option><option value="mewah">Barang mewah (PPN 12% x harga jual)</option>`, { help: TIP.jenisPpn })}
          ${radios("inklusif", "Harga", [["0", "Belum termasuk pajak"], ["1", "Sudah termasuk pajak"]], TIP.inklusif)}
          ${money("harga", "Harga Jual / Nilai Penggantian", { help: TIP.harga })}
          ${submitRow()}
        </div>
        ${resultPanel(id, luxury ? "PENGHITUNGAN PPnBM" : "PENGHITUNGAN PPN", { note: "Dasar: UU PPN s.t.d.t.d. UU HPP dan PMK 131/2024 (tarif 12%; DPP nilai lain 11/12 untuk selain barang mewah)." })}
      </div>
    </form>`;
}

function pageHtml() {
  return html`
    <div class="calc">
      <div class="calc__head tax-head">
        <div class="calc__brand"><span class="tone-tile tone--accent">${icon("calculator", { size: 18 })}</span><div><b>Mau hitung pajak apa?</b><small>Pilih jenisnya di bawah. Arahkan kursor (atau ketuk) ikon ⓘ untuk penjelasan istilah.</small></div></div>
      </div>
      <nav class="tax-picker" aria-label="Jenis pajak">
        ${TABS.map((t) => html`<button type="button" class="tax-card" data-tab="${t.id}" aria-controls="${t.id}" aria-pressed="false" data-tip="${t.intro}">
          <span class="tax-card__icon">${icon(t.icon, { size: 18 })}</span>
          <span class="tax-card__text"><b>${t.label}</b><small>${t.short}</small></span>
        </button>`)}
      </nav>
      <div class="calc__body">
        ${pph21Panel()}
        ${flatPanel("pph23", "PPh 23", tax.PPH23, { npwp: true, grossUp: true, note: "Dasar: Pasal 23 UU PPh dan PMK 141/2015. Tanpa NPWP tarif 100% lebih tinggi." })}
        ${flatPanel("pph42", "PPh 4 (2)", tax.PPH42, { grossUp: true, note: "Final. Dasar: PP 34/2017 (sewa tanah/bangunan), PP 9/2022 (jasa konstruksi), PP 55/2022 (UMKM), dan ketentuan sektoral lain." })}
        ${flatPanel("pph22", "PPh 22", tax.PPH22, { npwp: true, label: "Nilai Impor / Harga Pembelian", note: "Dasar: PMK 34/2017 s.t.d.t.d. PMK terakhir. Tanpa NPWP tarif 100% lebih tinggi (selain impor)." })}
        ${flatPanel("pph15", "PPh 15", tax.PPH15, { label: "Peredaran Bruto", note: "Norma penghitungan khusus untuk wajib pajak tertentu (pelayaran dan penerbangan)." })}
        ${badanPanel()}
        ${ppnPanel("ppn", false)}
        ${ppnPanel("ppnbm", true)}
      </div>
    </div>
    <p class="calc-disclaimer">${icon("sparkles", { size: 14 })}<span>Alat bantu edukasi. Hasil bersifat simulasi dan dapat berbeda dari bukti potong resmi bila ada fasilitas, ketentuan peralihan, atau perubahan peraturan. Untuk kepastian, rujuk peraturan terkait atau <a href="${pathTo("contact.html")}">hubungi kami</a>.</span></p>`;
}

// ---------------------------------------------------------------- perilaku
const parseMoney = (v) => Number(String(v || "").replace(/[^\d]/g, "")) || 0;
const fmtInput = new Intl.NumberFormat("id-ID");
const formatMoneyInput = (input) => {
  const n = parseMoney(input.value);
  input.value = input.value.trim() === "" ? "" : fmtInput.format(n);
};

function visibilityKeys(form) {
  const d = new FormData(form);
  const keys = new Set();
  for (const [k, v] of d) keys.add(`${k}:${v}`);
  form.querySelectorAll("input[type=checkbox]").forEach((c) => { if (c.checked) keys.add(`${c.name}:on`); });
  if (form.id === "pph21") {
    const ptt = d.get("kdTF") === "21-100-03";
    if (ptt && d.get("jenisTF") === "harian") keys.add("ptt-harian");
    if (ptt && d.get("jenisTF") === "bulanan") keys.add("ptt-bulanan");
  }
  return keys;
}

function syncVisibility(form) {
  const keys = visibilityKeys(form);
  const match = (spec) => spec.split(",").some((s) => {
    if (s.includes(":")) { const [k, vals] = s.split(":"); return vals.split("|").some((v) => keys.has(`${k}:${v}`)); }
    return keys.has(s);
  });
  // data-show="nama:nilai1|nilai2,kunciLain" -> tampil bila salah satu syarat cocok; data-hide kebalikannya
  form.querySelectorAll("[data-show]").forEach((el) => { el.hidden = !match(el.dataset.show); });
  form.querySelectorAll("[data-hide]").forEach((el) => { el.hidden = match(el.dataset.hide); });
  form.querySelectorAll("[data-toggle-target]").forEach((c) => {
    const row = c.closest(".calc-toggle-wrap");
    const t = row && row.querySelector(".calc-row");
    if (t) t.hidden = !c.checked;
    const txt = c.parentElement.querySelector(".switch__text");
    if (txt) txt.textContent = c.checked ? txt.dataset.on : txt.dataset.off;
  });
}

function showResult(form, r, { label = "Pajak terutang" } = {}) {
  const box = form.querySelector("[data-result]");
  if (!box) return;
  const out = (k) => box.querySelector(`[data-out="${k}"]`);
  const msg = out("msg");
  if (!r) {
    ["dpp", "rate", "pph"].forEach((k) => { out(k).textContent = "–"; });
    setHtml(out("steps"), html`<li class="calc-muted">Isi formulir untuk melihat rincian.</li>`);
    msg.hidden = true;
    return;
  }
  if (r.error) { msg.textContent = r.error; msg.hidden = false; return; }
  msg.hidden = true;
  out("dpp").textContent = rupiah(r.dpp);
  out("rate").textContent = r.rate == null ? "Progresif" : fmtPct(r.rate);
  out("label").textContent = label;
  out("pph").textContent = rupiah(r.pph);
  setHtml(out("steps"), html`${r.steps.map(([k, v]) => html`<li><span>${k}</span><b>${typeof v === "number" ? rupiah(v) : v}</b></li>`)}`);
}

function compute(form) {
  const d = new FormData(form);
  const m = (k) => parseMoney(d.get(k));
  const on = (k) => d.get(k) === "on";
  const id = form.id;
  try {
    if (id === "pph21") {
      const mode = d.get("mode");
      if (mode === "tahunan") return computeTahunan(form, d);
      if (mode === "bulanan") {
        if (!m("brutoBulanan")) return showResult(form, null);
        if (!d.get("ptkpBulanan")) return showResult(form, { error: "Pilih status PTKP untuk menentukan kategori TER." });
        return showResult(form, tax.pph21Bulanan({ bruto: m("brutoBulanan"), ptkp: d.get("ptkpBulanan"), akumulasi: on("optAkBulanan") ? m("akBulanan") : 0, grossUp: d.get("grossBulanan") === "1" }), { label: "PPh 21" });
      }
      if (mode === "final") {
        if (!m("brutoFinal")) return showResult(form, null);
        return showResult(form, tax.pph21Final({ kode: d.get("kdFinal"), bruto: m("brutoFinal"), akumulasi: on("cbDuaTahun") ? m("akFinal") : 0, golongan: d.get("golongan") }), { label: "PPh 21 Final" });
      }
      if (!m("brutoTF")) return showResult(form, null);
      const ptt = d.get("kdTF") === "21-100-03";
      if (ptt && d.get("jenisTF") === "bulanan" && !d.get("ptkpTF")) return showResult(form, { error: "Pilih status PTKP untuk menentukan kategori TER." });
      return showResult(form, tax.pph21TidakFinal({
        kode: d.get("kdTF"), jenis: d.get("jenisTF"), bruto: m("brutoTF"), hari: m("hariTF") || 1, ptkp: d.get("ptkpTF"),
        akumulasi: on("optAkTF") ? m("akTF") : 0, grossUp: d.get("grossTF") === "1",
      }), { label: "PPh 21" });
    }
    if (["pph23", "pph42", "pph22", "pph15"].includes(id)) {
      const list = { pph23: tax.PPH23, pph42: tax.PPH42, pph22: tax.PPH22, pph15: tax.PPH15 }[id];
      const obj = list.find((o) => o.id === d.get("obj"));
      if (!m("dpp")) return showResult(form, null);
      const hasNpwpBox = !!form.querySelector("[name=npwp]");
      return showResult(form, tax.flatTax({ rate: obj.rate, dpp: m("dpp"), npwp: !hasNpwpBox || on("npwp"), npwpMatters: obj.npwpMatters !== false, grossUp: d.get("gross") === "1" }));
    }
    if (id === "badan") {
      if (!m("pkp")) return showResult(form, null);
      if (!m("peredaran")) return showResult(form, { error: "Isi peredaran bruto untuk menentukan fasilitas Pasal 31E." });
      return showResult(form, tax.pphBadan({ peredaran: m("peredaran"), pkp: m("pkp"), tbk: on("tbk") }), { label: "PPh Badan" });
    }
    if (id === "ppn" || id === "ppnbm") {
      if (!m("harga")) return showResult(form, null);
      const luxury = id === "ppnbm" || d.get("jenis") === "mewah";
      const r = tax.ppn({ harga: m("harga"), inklusif: d.get("inklusif") === "1", mewah: luxury, ppnbmRate: id === "ppnbm" ? Number(d.get("tarif")) : 0 });
      return showResult(form, { dpp: r.dpp, rate: id === "ppnbm" ? Number(d.get("tarif")) : luxury ? 12 : 11, pph: id === "ppnbm" ? r.ppnbm : r.ppn, steps: r.steps },
        { label: id === "ppnbm" ? "PPnBM" : "PPN" });
    }
  } catch (e) {
    showResult(form, { error: e.message });
  }
}

function computeTahunan(form, d) {
  const m = (k) => parseMoney(d.get(k));
  const ptkp = d.get("ptkpTahunan");
  const set = (n, v) => { const el = form.querySelector(`[name="a${n}"]`); if (el) el.value = v ? fmtInput.format(v) : v === 0 ? "0" : ""; };
  if (!ptkp) { [8, 9, 12, 13, 15, 16, 17, 18, 20].forEach((n) => set(n, "")); return; }
  const r = tax.pph21Tahunan({
    gaji: m("a1"), tunjPph: m("a2"), tunjLain: m("a3"), honor: m("a4"), premi: m("a5"), natura: m("a6"), bonus: m("a7"),
    iuran: m("a10"), zakat: m("a11"), netoSebelumnya: m("a14"), pphSebelumnya: m("a19"),
    pensiunan: d.get("jenisTahunan") === "pensiunan", ptkp, metode: d.get("metode"), masaAwal: d.get("masaAwal"), masaAkhir: d.get("masaAkhir"),
  });
  [8, 9, 12, 13, 15, 16, 17, 18].forEach((n) => set(n, r.lines[n]));
  const last = form.querySelector('[name="a20"]');
  last.value = (r.lines[20] < 0 ? "-" : "") + fmtInput.format(Math.abs(r.lines[20]));
  last.closest("tr").classList.toggle("is-negative", r.lines[20] < 0);
}

function selectTab(id, { focus = false, push = true } = {}) {
  const tab = TABS.find((t) => t.id === id) || TABS[0];
  document.querySelectorAll(".calc-panel").forEach((p) => { p.hidden = p.id !== tab.id; });
  document.querySelectorAll("[data-tab]").forEach((b) => {
    const on = b.dataset.tab === tab.id;
    b.classList.toggle("is-active", on);
    b.setAttribute("aria-pressed", String(on));
    if (on && b.parentElement.scrollWidth > b.parentElement.clientWidth) {
      b.parentElement.scrollTo({ left: b.offsetLeft - 16, behavior: "smooth" });   // seluler: kartu aktif tetap terlihat
    }
  });
  if (push && location.hash !== "#" + tab.id) history.replaceState(null, "", "#" + tab.id);
  if (focus) document.getElementById(tab.id)?.querySelector("select, input")?.focus();
}

function bind(root) {
  root.querySelectorAll("form[data-calc]").forEach((form) => {
    syncVisibility(form);
    form.addEventListener("input", (e) => {
      if (e.target.matches("[data-money]")) formatMoneyInput(e.target);
      syncVisibility(form);
      compute(form);
    });
    form.addEventListener("change", () => { syncVisibility(form); compute(form); });
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      compute(form);
      const res = form.querySelector("[data-result]");
      if (res && res.getBoundingClientRect().top > innerHeight) res.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    form.addEventListener("reset", () => setTimeout(() => { syncVisibility(form); compute(form); showResult(form, null); }));
  });
  root.addEventListener("click", (e) => {
    const t = e.target.closest("[data-tab]");
    if (t) selectTab(t.dataset.tab, { focus: e.detail === 0 });
  });
  window.addEventListener("hashchange", () => selectTab(location.hash.slice(1), { push: false }));
}

const root = document.getElementById("calc-root");
setHtml(root, pageHtml());
bind(root);
selectTab(location.hash.slice(1) || "pph21", { push: false });
