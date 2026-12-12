// Kalkulator Denda & Sanksi Pajak (kalkulator-denda-pajak.html).
// UI saja: aturan & tarif dibaca dari data/sanksi-pajak/kalkulator.json (master database, tarif KMK diperbarui otomatis),
// rumus di core/sanctions.js. Dihitung di browser, tanpa data dikirim ke server.

import { html, raw, setHtml } from "../core/dom.js";
import { setPageMeta } from "../core/seo.js";
import { pathTo } from "../core/url.js";
import { icon } from "../components/icons.js";
import * as sx from "../core/sanctions.js";
import { tip } from "../components/tooltip.js";
import { bootChrome } from "./boot.js";

bootChrome();
setPageMeta({ title: "Kalkulator Denda Pajak", description: document.querySelector('meta[name="description"]')?.getAttribute("content") || "" });

const pad = (n) => String(n).padStart(2, "0");
const now = new Date();
const TODAY = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
const digits = (v) => Number(String(v || "").replace(/[^\d]/g, "")) || 0;
const fmtNum = new Intl.NumberFormat("id-ID");

// Penjelasan awam (tooltip petunjuk) per nama isian; isian boleh menimpanya lewat extra.help.
const FIELD_TIP = {
  situasi: "Pilih kejadian yang paling mirip dengan kondisi Anda. Kolom isian di bawahnya menyesuaikan.",
  pokok: "Jumlah pajak yang terlambat atau kurang dibayar, belum termasuk denda/bunga. Sanksi dihitung dari angka ini.",
  jt: "Batas terakhir pembayaran/pelaporan. Bunga mulai dihitung sehari setelah tanggal ini.",
  bayar: "Tanggal Anda membayar atau rencana membayar. Bunga dihitung per bulan sejak jatuh tempo sampai tanggal ini; sisa hari kurang dari sebulan tetap dihitung satu bulan.",
  akhir: "Bunga dalam surat ketetapan dihitung sejak akhir masa/tahun pajak (atau saat pajak terutang) sampai tanggal surat ketetapan terbit.",
  tglskp: "Tanggal terbit yang tertulis pada surat ketetapan dari kantor pajak atau Bapenda. Dipakai untuk menentukan aturan dan tarif yang berlaku.",
  jumlah: "Denda telat lapor dihitung per SPT. Isi berapa SPT (berapa masa pajak) yang terlambat dilaporkan.",
  sebab: "SKPKB adalah surat dari kantor pajak yang menyatakan masih ada pajak yang kurang dibayar. Sanksinya berbeda menurut penyebab terbitnya.",
  putusan: "Jumlah pajak yang tetap harus dibayar menurut keputusan keberatan atau putusan banding/PK.",
  dibayar: "Pajak yang sudah Anda lunasi sebelum mengajukan keberatan. Denda hanya dihitung dari sisanya.",
  tahap: "Mengungkapkan sendiri kesalahan sebelum kantor pajak menetapkannya membuat sanksinya lebih ringan dibanding ditemukan sendiri oleh pemeriksa.",
};
const labelTip = (name, o) => { const t = o.help ?? FIELD_TIP[name]; return t ? tip(t) : ""; };

// ---------------------------------------------------------------- definisi situasi
// field: [name, type, label, extra]  type: money | int | date | radio | select
const F = {
  pokok: (label = "Pokok pajak", hint = "") => ["pokok", "money", label, { hint }],
  date: (name, label, hint = "", value = "") => [name, "date", label, { hint, value }],
  bayar: () => ["bayar", "date", "Tanggal bayar / setor", { hint: "Tanggal pembayaran dilakukan atau rencana tanggal bayar.", value: TODAY }],
};
const late = (due, paid) => {
  if (!due || !paid) return { start: null, end: null }; // belum lengkap: dilewati tanpa pesan
  if (paid <= due) throw new sx.SanctionError("NOT_LATE", "Pembayaran tidak melewati jatuh tempo, jadi tidak ada bunga.");
  return { start: sx.addDays(due, 1), end: paid };
};
const after = (iso) => (iso ? sx.addDays(iso, 1) : null);

const SCENARIOS = [
  {
    id: "lapor", group: "Pajak pusat", label: "Terlambat lapor SPT", short: "Denda telat lapor",
    fields: [
      ["spt", "select", "Jenis SPT", { options: [["MPPN", "SPT Masa PPN"], ["MLAIN", "SPT Masa lainnya (PPh 21/26, Unifikasi, dll.)"], ["TBADAN", "SPT Tahunan PPh Badan"], ["TOP", "SPT Tahunan PPh Orang Pribadi"]] }],
      ["jumlah", "int", "Jumlah SPT yang terlambat", { value: "1", hint: "Denda dikenakan untuk setiap SPT (setiap masa pajak) yang terlambat." }],
    ],
    run: (v) => ({ items: [{ label: "Denda terlambat lapor SPT", code: `KUP-DENDA-007-01-${v.spt}`, input: { count: v.jumlah || 1, versionDate: TODAY } }] }),
    notes: ["Tidak dikenai denda bila, antara lain, Wajib Pajak orang pribadi meninggal dunia, sudah tidak berusaha, WNA yang tidak lagi tinggal di Indonesia, BUT yang tidak lagi berkegiatan, atau terkena bencana yang ditetapkan Menteri Keuangan (Pasal 7 ayat 2 UU KUP)."],
  },
  {
    id: "bayar", group: "Pajak pusat", label: "Terlambat bayar / setor pajak", short: "Bunga telat bayar",
    fields: [
      ["jenis", "radio", "Jenis pembayaran", { options: [["masa", "Pajak bulanan (Masa)"], ["tahunan", "Kurang bayar SPT Tahunan"]] }],
      F.pokok("Pajak yang terlambat dibayar"),
      ["jt", "date", "Tanggal jatuh tempo", { hintBy: { jenis: { masa: "Batas akhir pembayaran/penyetoran pajak untuk masa tersebut.", tahunan: "Batas akhir lapor SPT Tahunan: 3 bulan setelah akhir tahun pajak (orang pribadi) atau 4 bulan (badan)." } } }],
      F.bayar(),
    ],
    run: (v) => ({ pokok: v.pokok, items: [{ label: "Bunga keterlambatan", code: v.jenis === "tahunan" ? "KUP-BUNGA-009-02B" : "KUP-BUNGA-009-02A", input: { base: v.pokok, ...late(v.jt, v.bayar) } }] }),
  },
  {
    id: "pembetulan", group: "Pajak pusat", label: "Pembetulan SPT (jadi kurang bayar)", short: "Bunga pembetulan SPT",
    fields: [
      ["jenis", "radio", "SPT yang dibetulkan", { options: [["tahunan", "SPT Tahunan"], ["masa", "SPT Masa"]] }],
      F.pokok("Tambahan pajak kurang bayar", "Selisih pajak yang harus dibayar akibat pembetulan."),
      ["jt", "date", "Tanggal awal", { hintBy: { jenis: { tahunan: "Batas akhir lapor SPT Tahunan yang dibetulkan.", masa: "Tanggal jatuh tempo pembayaran masa pajak yang dibetulkan." } } }],
      F.bayar(),
    ],
    run: (v) => ({ pokok: v.pokok, items: [{ label: "Bunga pembetulan SPT", code: v.jenis === "masa" ? "KUP-BUNGA-008-02A" : "KUP-BUNGA-008-02", input: { base: v.pokok, ...late(v.jt, v.bayar) } }] }),
  },
  {
    id: "faktur", group: "Pajak pusat", label: "Faktur pajak tidak dibuat / terlambat / tidak lengkap", short: "Denda faktur pajak",
    fields: [
      ["jenis", "radio", "Pelanggaran", { options: [["D", "Tidak dibuat / terlambat dibuat"], ["E", "Tidak diisi lengkap"]] }],
      ["pokok", "money", "Dasar Pengenaan Pajak (DPP)", { hint: "DPP pada faktur yang bermasalah." }],
      F.date("tgl", "Tanggal penyerahan", "Tanggal penyerahan barang/jasa yang seharusnya dibuatkan faktur.", TODAY),
    ],
    run: (v) => ({ items: [{ label: "Denda faktur pajak", code: `KUP-DENDA-014-04-${v.jenis}`, input: { base: v.pokok, versionDate: v.tgl } }] }),
  },
  {
    id: "skpkb", group: "Pajak pusat", label: "Menerima SKPKB (hasil pemeriksaan)", short: "Sanksi dalam SKPKB",
    fields: [
      ["sebab", "radio", "Penyebab SKPKB", { options: [["a", "Pajak kurang dibayar (temuan pemeriksaan)"], ["bcd", "SPT tidak dilaporkan setelah ditegur / pembukuan tidak dipenuhi"]] }],
      ["pajak", "select", "Jenis pajak", { show: "sebab:bcd", options: [["pph", "PPh kurang dibayar (1 tahun pajak)"], ["potput", "PPh tidak/kurang dipotong atau dipungut"], ["ppn", "PPN / PPnBM kurang dibayar"], ["setor", "PPh sudah dipotong/dipungut tetapi tidak disetor"]] }],
      F.pokok("Pokok pajak kurang dibayar"),
      ["akhir", "date", "Akhir masa / tahun pajak", { hint: "Contoh: masa Maret 2025 → 31 Maret 2025; tahun pajak 2024 → 31 Desember 2024. Untuk pajak yang terutang pada tanggal tertentu, isi tanggal terutangnya.", show: "sebab:a,pajak:pph|potput" }],
      F.date("tglskp", "Tanggal terbit SKPKB", "", TODAY),
    ],
    run: (v) => {
      if (v.sebab === "a") return { pokok: v.pokok, items: [{ label: "Bunga SKPKB", code: "KUP-BUNGA-013-02", input: { base: v.pokok, start: after(v.akhir), end: v.tglskp } }],
        notes: ["Untuk PPN/PPnBM: bila atas hasil pemeriksaan yang sama juga timbul kenaikan, hanya sanksi yang tertinggi yang diterapkan (Pasal 13 ayat 3a)."] };
      const map = { pph: ["Bunga SKPKB (PPh kurang dibayar)", "KUP-BUNGA-013-03-A"], potput: ["Bunga SKPKB (PPh tidak dipotong/dipungut)", "KUP-BUNGA-013-03-B"],
        ppn: ["Kenaikan SKPKB (PPN/PPnBM)", "KUP-KENAIKAN-013-03-C"], setor: ["Kenaikan SKPKB (PPh tidak disetor)", "KUP-KENAIKAN-013-03-D"] };
      const [label, code] = map[v.pajak];
      const bunga = code.includes("BUNGA");
      return { pokok: v.pokok, items: [{ label, code, input: bunga ? { base: v.pokok, start: after(v.akhir), end: v.tglskp, versionDate: v.tglskp } : { base: v.pokok, versionDate: v.tglskp } }] };
    },
  },
  {
    id: "skpkbt", group: "Pajak pusat", label: "Menerima SKPKBT (data baru)", short: "Kenaikan SKPKBT",
    fields: [
      F.pokok("Kekurangan pajak dalam SKPKBT"),
      F.date("tglskp", "Tanggal terbit SKPKBT", "", TODAY),
      ["sendiri", "radio", "Terbit karena pengakuan tertulis Anda sebelum pemeriksaan?", { options: [["tidak", "Tidak"], ["ya", "Ya"]] }],
    ],
    run: (v) => v.sendiri === "ya"
      ? { pokok: v.pokok, items: [], notes: ["Tidak dikenai kenaikan bila SKPKBT terbit berdasarkan keterangan tertulis Wajib Pajak atas kehendak sendiri, sebelum Direktur Jenderal Pajak mulai memeriksa (Pasal 15 ayat 3 UU KUP)."] }
      : { pokok: v.pokok, items: [{ label: "Kenaikan SKPKBT", code: "KUP-KENAIKAN-015-02", input: { base: v.pokok, versionDate: v.tglskp } }] },
  },
  {
    id: "tagihan", group: "Pajak pusat", label: "Terlambat melunasi SKPKB / STP / keputusan", short: "Bunga penagihan",
    fields: [
      F.pokok("Jumlah yang belum dilunasi"),
      F.date("jt", "Tanggal jatuh tempo pelunasan", "Tercantum pada surat ketetapan/keputusan."),
      F.bayar(),
    ],
    run: (v) => ({ pokok: v.pokok, items: [{ label: "Bunga terlambat melunasi", code: "KUP-BUNGA-019-01", input: { base: v.pokok, ...late(v.jt, v.bayar) } }],
      notes: ["Selama proses banding sampai putusan diterima, bunga ini tidak dikenakan atas jumlah yang belum dibayar (PP 50/2022)."] }),
  },
  {
    id: "upaya", group: "Pajak pusat", label: "Keberatan / banding / PK ditolak", short: "Denda keberatan & banding",
    fields: [
      ["jenis", "radio", "Upaya hukum", { options: [["keberatan", "Keberatan"], ["banding", "Banding"], ["pk", "Peninjauan kembali"]] }],
      ["putusan", "money", "Pajak menurut keputusan / putusan", { hint: "Jumlah pajak yang harus dibayar menurut Surat Keputusan Keberatan, Putusan Banding, atau Putusan PK." }],
      ["dibayar", "money", "Sudah dibayar sebelum keberatan", { hint: "Termasuk bagian yang disetujui maupun tidak disetujui saat pembahasan akhir." }],
      F.date("tgl", "Tanggal keputusan / putusan", "", TODAY),
    ],
    run: (v) => {
      const code = { keberatan: "KUP-DENDA-025-09", banding: "KUP-DENDA-027-05D", pk: "KUP-DENDA-027-05F" }[v.jenis];
      return { items: [{ label: `Denda ${v.jenis === "pk" ? "peninjauan kembali" : v.jenis}`, code, input: { base: Math.max(0, v.putusan - v.dibayar), versionDate: v.tgl } }],
        notes: v.jenis === "keberatan" ? ["Denda keberatan tidak dikenakan bila Anda mengajukan banding (Pasal 25 ayat 10 UU KUP); yang berlaku kemudian adalah denda banding."] : [] };
    },
  },
  {
    id: "ungkap", group: "Pajak pusat", label: "Mengungkapkan sendiri ketidakbenaran", short: "Sanksi pengungkapan",
    fields: [
      ["tahap", "radio", "Saat mengungkapkan", { options: [["periksa", "Selama pemeriksaan, sebelum SKP terbit"], ["bukper", "Saat pemeriksaan bukti permulaan"]] }],
      ["spt", "radio", "SPT yang diungkapkan", { show: "tahap:periksa", options: [["tahunan", "SPT Tahunan"], ["masa", "SPT Masa"]] }],
      F.pokok("Pajak kurang dibayar"),
      ["jt", "date", "Tanggal awal", { show: "tahap:periksa", hintBy: { spt: { tahunan: "Batas akhir lapor SPT Tahunan.", masa: "Tanggal jatuh tempo pembayaran." } } }],
      ["bayar", "date", "Tanggal bayar / pengungkapan", { value: TODAY }],
    ],
    run: (v) => v.tahap === "bukper"
      ? { pokok: v.pokok, items: [{ label: "Denda pengungkapan ketidakbenaran perbuatan", code: "KUP-DENDA-008-03A", input: { base: v.pokok, versionDate: v.bayar } }] }
      : { pokok: v.pokok, items: [{ label: "Bunga pengungkapan saat pemeriksaan", code: v.spt === "masa" ? "KUP-BUNGA-008-05-B" : "KUP-BUNGA-008-05-A", input: { base: v.pokok, ...late(v.jt, v.bayar) } }] },
  },
  {
    id: "daerah", group: "Pajak daerah", label: "Pajak daerah (PBJT, BPHTB, PKB, dll.)", short: "Sanksi pajak daerah",
    fields: [
      ["kasus", "select", "Situasi", { options: [["telat", "Pajak terlambat / kurang dibayar (STPD)"], ["bphtb", "BPHTB terlambat dibayar"], ["ketetapan", "SKPDKB / keputusan tidak dilunasi tepat waktu"],
        ["skpdkb", "SKPDKB hasil pemeriksaan"], ["jabatan", "SKPDKB secara jabatan (SPTPD tidak dilaporkan setelah ditegur)"], ["skpdkbt", "SKPDKBT (data baru)"], ["ppat", "PPAT / notaris: pelanggaran BPHTB"]] }],
      ["pjenis", "radio", "Jenis pajak", { show: "kasus:jabatan", options: [["pbjt", "PBJT atau PBBKB"], ["lain", "Pajak daerah lainnya"]] }],
      ["pokok", "money", "Pokok pajak", { show: "kasus:telat|bphtb|ketetapan|skpdkb|jabatan|skpdkbt" }],
      ["jt", "date", "Tanggal jatuh tempo", { show: "kasus:telat|bphtb|ketetapan" }],
      ["bayar", "date", "Tanggal bayar", { show: "kasus:telat|bphtb|ketetapan", value: TODAY }],
      ["akhir", "date", "Akhir masa pajak / saat terutang", { show: "kasus:skpdkb|jabatan" }],
      ["tglskp", "date", "Tanggal terbit SKPDKB / SKPDKBT", { show: "kasus:skpdkb|jabatan|skpdkbt", value: TODAY }],
      ["akta", "int", "Akta ditandatangani tanpa bukti bayar BPHTB", { show: "kasus:ppat", value: "0" }],
      ["laporan", "int", "Laporan akta yang terlambat", { show: "kasus:ppat", value: "0", hint: "Laporan wajib disampaikan paling lambat tanggal 10 bulan berikutnya." }],
    ],
    run: (v) => {
      const L = (label, code, input) => ({ label, code, input });
      switch (v.kasus) {
        case "telat": return { pokok: v.pokok, items: [L("Bunga STPD", "PD-BUNGA-078-04", { base: v.pokok, ...late(v.jt, v.bayar) })] };
        case "bphtb": return { pokok: v.pokok, items: [L("Bunga keterlambatan BPHTB", "PD-BUNGA-059-07", { base: v.pokok, ...late(v.jt, v.bayar) })] };
        case "ketetapan": return { pokok: v.pokok, items: [L("Bunga terlambat melunasi", "PD-BUNGA-078-05", { base: v.pokok, ...late(v.jt, v.bayar) })] };
        case "skpdkb": return { pokok: v.pokok, items: [L("Bunga SKPDKB", "PD-BUNGA-077-01", { base: v.pokok, start: after(v.akhir), end: v.tglskp })] };
        case "jabatan": return { pokok: v.pokok, items: [L("Bunga SKPDKB jabatan", "PD-BUNGA-077-02", { base: v.pokok, start: after(v.akhir), end: v.tglskp }),
          L("Kenaikan SKPDKB jabatan", v.pjenis === "pbjt" ? "PD-KENAIKAN-077-02-A" : "PD-KENAIKAN-077-02-B", { base: v.pokok, versionDate: v.tglskp })] };
        case "skpdkbt": return { pokok: v.pokok, items: [L("Kenaikan SKPDKBT", "PD-KENAIKAN-077-03", { base: v.pokok, versionDate: v.tglskp })] };
        case "ppat": return { items: [
          ...(v.akta > 0 ? [L("Denda akta tanpa bukti bayar BPHTB", "PD-DENDA-060-02-A", { count: v.akta, versionDate: TODAY })] : []),
          ...(v.laporan > 0 ? [L("Denda laporan akta terlambat", "PD-DENDA-060-02-B", { count: v.laporan, versionDate: TODAY })] : [])] };
        default: return { items: [] };
      }
    },
    notes: ["Memakai tarif nasional PP 35/2023 (berlaku sejak 16 Juni 2023). Perda/Perkada daerah Anda dapat mengatur rincian lain, dan denda keterlambatan lapor SPTPD ditetapkan masing-masing Perda, jadi tidak dihitung di sini."],
  },
];
const byId = Object.fromEntries(SCENARIOS.map((s) => [s.id, s]));

// ---------------------------------------------------------------- tampilan
function fieldHtml([name, type, label, o = {}]) {
  const id = "f-" + name;
  const hint = o.hint ? html`<small class="calc-hint" data-hint="${name}">${o.hint}</small>` : o.hintBy ? html`<small class="calc-hint" data-hint="${name}"></small>` : "";
  let ctl;
  if (type === "money") ctl = html`<div class="money"><span aria-hidden="true">Rp</span><input id="${id}" name="${name}" type="text" inputmode="numeric" autocomplete="off" placeholder="0" data-money></div>`;
  else if (type === "int") ctl = html`<input class="input sx-int" id="${id}" name="${name}" type="text" inputmode="numeric" autocomplete="off" value="${o.value || ""}" data-int>`;
  else if (type === "date") ctl = html`<input class="input sx-date" id="${id}" name="${name}" type="date" value="${o.value || ""}" min="1990-01-01" max="2100-12-31">`;
  else if (type === "select") ctl = html`<select class="select" id="${id}" name="${name}">${o.options.map(([v, t]) => html`<option value="${v}">${t}</option>`)}</select>`;
  if (type === "radio") {
    return html`<div class="calc-row" data-row="${name}" ${o.show ? raw(`data-show="${o.show}"`) : ""}><span class="calc-row__label"><span id="${"l-" + name}">${label}</span>${labelTip(name, o)}</span>
      <div class="calc-row__ctl calc-radios" role="radiogroup" aria-labelledby="${"l-" + name}">
        ${o.options.map(([v, t], i) => html`<label class="calc-radio"><input type="radio" name="${name}" value="${v}" ${i === 0 ? raw("checked") : ""}><span>${t}</span></label>`)}</div></div>`;
  }
  return html`<div class="calc-row" data-row="${name}" ${o.show ? raw(`data-show="${o.show}"`) : ""}><span class="calc-row__label"><label for="${id}">${label}</label>${labelTip(name, o)}</span>
    <div class="calc-row__ctl">${ctl}${hint}</div></div>`;
}

function formHtml(sc) {
  return html`
    <form class="calc-panel" id="denda" data-calc="denda" data-scenario="${sc.id}" novalidate>
      <div class="calc-grid">
        <div class="calc-form">
          <div class="calc-row"><span class="calc-row__label"><label for="f-situasi">Situasi Anda</label>${tip(FIELD_TIP.situasi)}</span>
            <div class="calc-row__ctl"><select class="select" id="f-situasi" name="situasi">
              ${["Pajak pusat", "Pajak daerah"].map((g) => html`<optgroup label="${g}">${SCENARIOS.filter((s) => s.group === g).map((s) => html`<option value="${s.id}" ${s.id === sc.id ? raw("selected") : ""}>${s.label}</option>`)}</optgroup>`)}
            </select></div></div>
          <div class="sx-fields">${sc.fields.map(fieldHtml)}</div>
          <div class="calc-actions"><button type="reset" class="btn btn--ghost btn--sm">Atur ulang</button><button type="submit" class="btn btn--accent btn--sm">${icon("calculator", { size: 16 })} Hitung</button></div>
        </div>
        <aside class="calc-result" aria-live="polite" data-result>
          <div class="calc-result__head"><span class="calc-badge">PERKIRAAN SANKSI</span></div>
          <dl class="calc-out" data-out="summary"><div><dt>${sc.short}</dt><dd>–</dd></div></dl>
          <p class="calc-msg" data-out="msg" hidden></p>
          <div data-out="detail"></div>
          <div data-out="notes"></div>
        </aside>
      </div>
    </form>`;
}

function pageHtml(sc, db) {
  return html`
    <div class="calc">
      <div class="calc__head">
        <div class="calc__brand"><span class="tone-tile tone--accent">${icon("receipt", { size: 18 })}</span><div><b>Kalkulator Denda Pajak</b><small>Denda, bunga &amp; kenaikan sesuai UU KUP dan PP 35/2023</small></div></div>
      </div>
      <div class="calc__body" data-form>${formHtml(sc)}</div>
    </div>
    <p class="calc-note sx-freshness">${icon("clock", { size: 14 })}<span>Tarif bunga KMK tersedia s.d. <b>${db.kmk_rates_through ? sx.fmtDate(db.kmk_rates_through) : "–"}</b>, diperbarui otomatis dari situs BKF Kemenkeu.</span></p>
    ${guideHtml()}
    <p class="calc-disclaimer">${icon("sparkles", { size: 14 })}<span>Alat bantu edukasi, bukan pengganti surat ketetapan resmi. Jumlah bulan dihitung sejak sehari setelah jatuh tempo (atau setelah akhir masa pajak); bagian dari bulan dihitung satu bulan penuh. Pembulatan tidak diatur dalam undang-undang, jadi hasil dibulatkan ke rupiah terdekat. Sanksi pidana tidak dihitung. Untuk kepastian, <a href="${pathTo("contact.html")}">hubungi kami</a>.</span></p>`;
}

function guideHtml() {
  return html`
    <section class="dep-guide" aria-labelledby="sx-guide-title">
      <h2 id="sx-guide-title">Tiga jenis sanksi administrasi</h2>
      <div class="dep-guide__grid">
        <div><h3>Denda</h3><p>Jumlah tetap atau persentase yang dikenakan sekali. Contoh: telat lapor SPT Tahunan orang pribadi Rp100.000, atau 1% dari DPP untuk faktur pajak yang terlambat dibuat.</p></div>
        <div><h3>Bunga</h3><p>Dihitung per bulan keterlambatan, paling lama 24 bulan. Tarifnya ditetapkan Menteri Keuangan setiap bulan, dan yang dipakai adalah tarif pada bulan mulainya keterlambatan.</p></div>
        <div><h3>Kenaikan</h3><p>Persentase dari pajak yang kurang dibayar dalam surat ketetapan, misalnya 75% untuk PPN yang kurang dibayar dalam SKPKB atau 100% dalam SKPKBT.</p></div>
      </div>
    </section>`;
}

// ---------------------------------------------------------------- perilaku
function values(form, sc) {
  const d = new FormData(form);
  const v = {};
  for (const [name, type] of sc.fields) {
    const raw_ = d.get(name);
    v[name] = type === "money" || type === "int" ? digits(raw_) : (raw_ || "");
  }
  return v;
}

function syncVisibility(form, sc) {
  const d = new FormData(form);
  const keys = new Set([...d].map(([k, v]) => `${k}:${v}`));
  const match = (spec) => spec.split(",").some((s) => { const [k, vals] = s.split(":"); return vals.split("|").some((x) => keys.has(`${k}:${x}`)); });
  form.querySelectorAll("[data-show]").forEach((el) => { el.hidden = !match(el.dataset.show); });
  for (const [name, , , o = {}] of sc.fields) {
    if (!o.hintBy) continue;
    const [dep, map] = Object.entries(o.hintBy)[0];
    const el = form.querySelector(`[data-hint="${name}"]`);
    if (el) el.textContent = map[d.get(dep)] || "";
  }
}

const periodTxt = (r) => `${sx.fmtDate(r.start)} – ${sx.fmtDate(r.end)}`;

function itemDetail(it) {
  const r = it.res, rule = r.rule;
  const rows = [];
  if (r.method === "MONTHLY_INTEREST") {
    rows.push(["Periode", periodTxt(r)]);
    rows.push(["Jumlah bulan", r.capped ? `${r.months} (dibatasi; dihitung ${r.monthsRaw})` : String(r.months)]);
    rows.push(["Tarif per bulan", `${sx.pctTxt(r.rate.v)}${r.rate.kmk ? ` · KMK ${r.rate.kmk}` : " · tarif tetap"}`]);
  } else if (r.method === "FIXED_AMOUNT" && r.count > 1) rows.push(["Jumlah pelanggaran", String(r.count)]);
  else if (r.base !== undefined) rows.push(["Dasar pengenaan", sx.rp(r.base)]);
  rows.push(["Rumus", r.steps.join("")]);
  return html`
    <details class="calc-steps sx-item"><summary>${it.label}: ${sx.rp(r.amount)}</summary>
      <ol>${rows.map(([k, val]) => html`<li><span>${k}</span><b>${val}</b></li>`)}</ol>
      <p class="sx-basis">${icon("book", { size: 13 })}<span>${sx.pasalText(rule)} · ${rule.legal}${rule.url ? html` · <a href="${rule.url}" target="_blank" rel="noopener noreferrer">sumber</a>` : ""}${r.rate?.url && r.rate.kmk ? html` · <a href="${r.rate.url}" target="_blank" rel="noopener noreferrer">KMK tarif</a>` : ""}</span></p>
    </details>`;
}

function render(form, sc, out) {
  const q = (k) => form.querySelector(`[data-out="${k}"]`);
  const msg = q("msg");
  const errors = out?.errors || [];
  msg.hidden = !errors.length;
  msg.textContent = errors.join(" ");
  const ok = (out?.items || []).filter((x) => x.res);
  const notes = [...(out?.notes || []), ...(sc.notes || [])];
  setHtml(q("notes"), notes.length ? html`${notes.map((n) => html`<p class="calc-note">${icon("book", { size: 14 })}<span>${n}</span></p>`)}` : html``);
  if (!ok.length) {
    setHtml(q("summary"), html`<div><dt>${sc.short}</dt><dd data-out="total">${out?.zero ? "Rp0" : "–"}</dd></div>`);
    setHtml(q("detail"), html``);
    return;
  }
  const total = ok.reduce((a, x) => a + x.res.amount, 0);
  setHtml(q("summary"), html`
    ${ok.length > 1 ? ok.map((x) => html`<div><dt>${x.label}</dt><dd>${sx.rp(x.res.amount)}</dd></div>`) : ""}
    ${out.pokok ? html`<div><dt>Pokok pajak</dt><dd>${sx.rp(out.pokok)}</dd></div>` : ""}
    <div class="calc-out__main"><dt>Total sanksi ${tip("Sanksi pajak ada tiga macam: denda (jumlah tetap atau persentase, sekali kena), bunga (persen per bulan sesuai tarif KMK yang berlaku), dan kenaikan (tambahan persentase dari pajak yang kurang dibayar).")}</dt><dd data-out="total">${sx.rp(total)}</dd></div>
    ${out.pokok ? html`<div><dt>Pokok + sanksi</dt><dd data-out="grand">${sx.rp(out.pokok + total)}</dd></div>` : ""}`);
  setHtml(q("detail"), html`${ok.map(itemDetail)}`);
}

function compute(form, sc, db) {
  const v = values(form, sc);
  let plan;
  try { plan = sc.run(v); } catch (e) { return render(form, sc, { errors: [e.code === "NOT_LATE" ? e.message : "Periksa kembali isian tanggal."] }); }
  const errors = [];
  const items = [];
  const needsBase = (it) => it.input && "base" in it.input;
  for (const it of plan.items || []) {
    if (needsBase(it) && !it.input.base) continue;                                       // pokok belum diisi
    if (it.input && "start" in it.input && (!it.input.start || !it.input.end)) continue; // tanggal belum lengkap
    try { items.push({ ...it, res: sx.computeSanction(db, it.code, it.input) }); }
    catch (e) { errors.push(e instanceof sx.SanctionError ? e.message : "Terjadi kesalahan perhitungan."); }
  }
  const zero = !errors.length && !(plan.items || []).length && plan.notes?.length;
  render(form, sc, { ...plan, items, errors, zero });
}

function mount(root, db, id) {
  const sc = byId[id] || SCENARIOS[0];
  setHtml(root.querySelector("[data-form]"), formHtml(sc));
  const form = root.querySelector("#denda");
  syncVisibility(form, sc);
  form.addEventListener("input", (e) => {
    const t = e.target;
    if (t.matches("[data-money], [data-int]")) t.value = t.value.trim() === "" ? "" : fmtNum.format(digits(t.value));
    syncVisibility(form, sc); compute(form, sc, db);
  });
  form.addEventListener("change", (e) => {
    if (e.target.name === "situasi") {
      history.replaceState(null, "", "#" + e.target.value);
      mount(root, db, e.target.value);
      root.querySelector("#f-situasi")?.focus();
      return;
    }
    syncVisibility(form, sc); compute(form, sc, db);
  });
  form.addEventListener("submit", (e) => {
    e.preventDefault(); compute(form, sc, db);
    const res = form.querySelector("[data-result]");
    if (res && res.getBoundingClientRect().top > innerHeight) res.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  form.addEventListener("reset", () => setTimeout(() => { form.querySelector("#f-situasi").value = sc.id; syncVisibility(form, sc); compute(form, sc, db); }));
  compute(form, sc, db);
}

async function start() {
  const root = document.getElementById("calc-root");
  setHtml(root, html`<p class="calc-note">${icon("clock", { size: 14 })}<span>Memuat aturan &amp; tarif terbaru…</span></p>`);
  let db;
  try {
    const res = await fetch(pathTo("data/sanksi-pajak/kalkulator.json"), { credentials: "omit", cache: "no-cache" });
    if (!res.ok) throw new Error(String(res.status));
    db = await res.json();
    if (!Array.isArray(db.rules) || !Array.isArray(db.rates)) throw new Error("format");
  } catch (_) {
    setHtml(root, html`<p class="alert alert--error">Data aturan sanksi gagal dimuat. Muat ulang halaman atau coba lagi nanti.</p>`);
    return;
  }
  const id = location.hash.slice(1);
  setHtml(root, pageHtml(byId[id] || SCENARIOS[0], db));
  mount(root, db, byId[id] ? id : SCENARIOS[0].id);
  // Tautan langsung / tombol kembali: #lapor, #bayar, #daerah, ...
  addEventListener("hashchange", () => {
    const next = location.hash.slice(1);
    if (byId[next] && root.querySelector("#denda")?.dataset.scenario !== next) mount(root, db, next);
  });
}

start();
