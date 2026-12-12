// Uji unit (Node, tanpa browser): penyaring URL, renderer markdown (fuzz XSS), helper format, aturan nama slug.
import { renderMarkdown } from "../../core/markdown.js";
import { parseLink, slugOk } from "../../core/url.js";
import { slugify, pageCount, truncate } from "../../core/format.js";
import { html, raw, esc } from "../../core/dom.js";
import { lastTwo, perGram, trendOf } from "../../services/markets.js";
import * as tax from "../../core/tax.js";
import * as dep from "../../core/depreciation.js";
import * as da from "../../core/depreciation-assets.js";
import * as sx from "../../core/sanctions.js";
import * as mk from "../../core/market.js";
import { audit, bucketPathsIn, ORPHAN_GRACE_MS } from "../../core/thumbnail-audit.js";
import * as fk from "../../supabase/functions/fetch-fiskal/parse.js";
import { buildSingle, OUT as SINGLE_OUT } from "../../scripts/build-fetch-fiskal-single.mjs";
import { readFileSync } from "node:fs";
import { suite } from "../e2e/harness.mjs";

const t = suite("unit");

await t.section("parseLink: allowlist", async () => {
  for (const bad of ["javascript:alert(1)", " JaVaScRiPt:alert(1)", "\tjavascript:x", "data:text/html,<script>", "vbscript:x", "//evil.example/x",
    "http://insecure.example", "https://user:pw@example.com", "../etc/passwd", "a/../../b", "x\" onclick=\"y", "a b.html", "<script>", "", "   ", "ftp://x.y"]) {
    t.ok(!parseLink(bad).ok, `ditolak: ${JSON.stringify(bad)}`);
  }
  for (const [good, kind] of [["index.html", "internal"], ["category.html?slug=pajak", "internal"], ["https://example.com/a?b=1", "external"], ["mailto:a@b.co", "mailto"], ["#bagian-1", "hash"], ["/about", "internal"]]) {
    const r = parseLink(good);
    t.ok(r.ok && r.kind === kind, `diterima (${kind}): ${good}`);
  }
});

await t.section("renderMarkdown: tidak ada vektor XSS", async () => {
  const payloads = [
    "<script>window.__pwned=1</script>", "<img src=x onerror=window.__pwned=1>", "[x](javascript:alert(1))", "[x](  javascript:alert(1))",
    "[x](JaVaScRiPt:alert(1))", "![x](javascript:alert(1))", "[x](data:text/html;base64,PHNjcmlwdD4=)", "<a href=\"javascript:alert(1)\">x</a>",
    "[x](https://ok.example \"t\" onclick=\"alert(1)\")", "**<b onmouseover=alert(1)>x</b>**", "`<script>`", "> <iframe src=//evil></iframe>",
    "- <svg onload=alert(1)>", "| a | b |\n|---|---|\n| <img src=x onerror=1> | y |", "```\n<script>alert(1)</script>\n```",
    "[a](https://x.example/)](javascript:alert(1))", "![a](https://x.example/a.png\" onerror=\"alert(1))", "<style>*{display:none}</style>",
    "[x](//evil.example)", "[x](vbscript:msgbox(1))", "&lt;script&gt;alert(1)&lt;/script&gt;", "<<script>script>alert(1)<</script>/script>",
  ];
  // Periksa TAG nyata di keluaran (teks yang di-escape, mis. "&lt;img onerror=" , bukan tag dan aman).
  const ALLOWED = new Set(["p", "br", "strong", "em", "code", "pre", "a", "img", "figure", "figcaption", "ul", "ol", "li", "blockquote", "h1", "h2", "h3", "h4", "h5", "h6", "hr", "table", "thead", "tbody", "tr", "th", "td", "div", "span"]);
  const unsafe = (out) => {
    for (const m of out.matchAll(/<\/?([a-z0-9]+)((?:\s[^>]*)?)>/gi)) {
      if (!ALLOWED.has(m[1].toLowerCase())) return true;
      if (/\son[a-z]+\s*=/i.test(m[2])) return true;
      for (const a of m[2].matchAll(/\s(?:href|src)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)) {
        const v = (a[1] ?? a[2] ?? a[3] ?? "").trim();
        if (!/^(https:|mailto:|#|[A-Za-z0-9_./?=&%#~+,@!$*()-]+$)/i.test(v) || /^(javascript|data|vbscript):/i.test(v)) return true;
      }
    }
    return false;
  };
  const dangerous = { test: unsafe };
  for (const p of payloads) {
    const out = renderMarkdown(p).html;
    t.ok(!dangerous.test(out), `aman: ${JSON.stringify(p).slice(0, 60)}`, out.slice(0, 120));
  }
  // fuzz acak: gabungan potongan berbahaya
  const bits = ["<", ">", "\"", "'", "`", "[", "]", "(", ")", "!", "*", "_", "#", "-", "|", "\n", "javascript:", "onerror=", "<script>", "</script>", "<img src=x ", "https://a.b/", "&", "\\"];
  let seed = 1234567;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  let bad = 0;
  for (let i = 0; i < 3000; i++) {
    let s = ""; const n = 3 + Math.floor(rnd() * 25);
    for (let k = 0; k < n; k++) s += bits[Math.floor(rnd() * bits.length)];
    if (dangerous.test(renderMarkdown(s).html)) { bad++; if (bad < 4) console.log("   contoh bocor:", JSON.stringify(s)); }
  }
  t.eq(bad, 0, "3000 masukan acak: tidak ada elemen/atribut berbahaya");
});

await t.section("renderMarkdown: fitur baca", async () => {
  const r = renderMarkdown("## Satu\n\nteks **tebal** dan *miring* [tautan](https://x.example)\n\n### Dua\n\n- a\n- b\n\n1. x\n2. y\n\n> kutip\n\n| h1 | h2 |\n|---|---|\n| a | b |\n");
  t.eq(r.headings.map((h) => h.text), ["Satu", "Dua"], "heading terkumpul untuk daftar isi");
  t.ok(/<h3[^>]*id="satu"/.test(r.html) || /id="satu"/.test(r.html), "heading punya id (anchor)");
  t.ok(/<strong>tebal<\/strong>/.test(r.html) && /<em>miring<\/em>/.test(r.html), "tebal & miring");
  t.ok(/rel="noopener noreferrer"/.test(r.html), "tautan luar memakai rel aman");
  t.ok(/<table/.test(r.html) && /<blockquote/.test(r.html) && /<ol/.test(r.html), "tabel, kutipan, daftar bernomor");
  t.eq(renderMarkdown("").html, "", "kosong -> kosong");
});

await t.section("dom: html`` meng-escape otomatis", async () => {
  t.eq(String(html`<p>${"<b>x</b>"}</p>`), "<p>&lt;b&gt;x&lt;/b&gt;</p>", "teks di-escape");
  t.eq(String(html`<a title="${'" onclick="x'}">`), '<a title="&quot; onclick=&quot;x">', "atribut di-escape");
  t.eq(String(html`${raw("<i>ok</i>")}`), "<i>ok</i>", "raw dipercaya hanya bila eksplisit");
  t.eq(esc("`"), "&#96;", "backtick di-escape");
});

await t.section("format & slug", async () => {
  t.eq(slugify("Syarat & Ketentuan  Kami!"), "syarat-ketentuan-kami", "slugify");
  t.eq(slugify("PPh 21 — Dasar"), "pph-21-dasar", "slugify dash");
  t.ok(slugOk("a-b-1") && !slugOk("A-b") && !slugOk("a b") && !slugOk("a--b") && !slugOk("\"><img>"), "slugOk ketat");
  t.eq(pageCount(0, 12), 1, "pageCount minimal 1");
  t.eq(pageCount(25, 12), 3, "pageCount");
  t.ok(truncate("a".repeat(300), 100).length <= 101, "truncate");
});

await t.section("data pasar: validasi data eksternal", async () => {
  const p = lastTwo([{ date: "2026-10-30", rate: 18128 }, { date: "2026-10-29", rate: 18183 }, { date: "x", rate: 1 }, { date: "2026-10-31", rate: "9" }, { date: "2026-11-02", rate: -5 }]);
  t.ok(p && p.value === 18128 && p.prev === 18183 && p.date === "2026-10-30", "dua titik terakhir yang sah, terurut tanggal");
  t.eq(lastTwo("bukan array"), null, "masukan rusak -> null");
  t.ok(Math.abs(perGram({ xau: { idr: 31.1034768 } }, "xau") - 1) < 1e-9, "troy ons -> gram");
  t.eq(perGram({ xau: { idr: "<img>" } }, "xau"), null, "angka tidak sah ditolak");
  t.eq([trendOf(2, 1), trendOf(1, 2), trendOf(1, 1), trendOf(1, null)].join(","), "up,down,flat,", "arah tren");
});

await t.section("kalkulator pajak: rumus", async () => {
  t.eq(Object.values(tax.TER).map((r) => r.length).join(","), "44,40,41", "jumlah lapisan TER A/B/C sesuai PP 58/2023");
  t.ok(Object.values(tax.TER).every((rows) => rows.every((r, i) => i === 0 || (r[0] > rows[i - 1][0] && r[1] > rows[i - 1][1]))), "batas & tarif TER naik monoton");
  t.eq(tax.pph21Bulanan({ bruto: 10e6, ptkp: "TK/0" }).pph, 200000, "TER A Rp10 jt -> 2%");
  t.eq(tax.pph21Bulanan({ bruto: 10e6, ptkp: "K/1" }).pph, 150000, "TER B Rp10 jt -> 1,5%");
  t.eq(tax.pph21Bulanan({ bruto: 15e6, ptkp: "K/3" }).pph, 750000, "TER C Rp15 jt -> 5%");
  t.eq(tax.pph21Bulanan({ bruto: 5.4e6, ptkp: "TK/0" }).pph, 0, "batas atas lapisan 0% inklusif");
  const g = tax.pph21Bulanan({ bruto: 10e6, ptkp: "TK/0", grossUp: true });
  t.ok(g.tunjangan === g.pph && g.rate === 2.25, "gross up: tunjangan = PPh, tarif ikut lapisan baru");
  t.eq(tax.pph21Bulanan({ bruto: 5e6, ptkp: "TK/0", akumulasi: 5e6 }).pph, 200000, "akumulasi masa yang sama");
  t.eq(tax.pasal17(300e6), 44e6, "Pasal 17 berlapis");
  t.eq(tax.pasal17(6e9), 1794e6, "lapisan 35% di atas Rp5 M");
  t.eq(tax.pph21TidakFinal({ kode: "21-100-07", bruto: 10e6 }).pph, 250000, "bukan pegawai: 50% x Pasal 17");
  t.eq(tax.pph21TidakFinal({ kode: "21-100-13", bruto: 10e6 }).pph, 500000, "peserta kegiatan: 100% x Pasal 17");
  t.eq(tax.pph21TidakFinal({ kode: "21-100-03", jenis: "harian", bruto: 2e6, hari: 5 }).pph, 0, "upah harian <= Rp450 rb -> 0");
  t.eq(tax.pph21TidakFinal({ kode: "21-100-03", jenis: "harian", bruto: 5e6, hari: 5 }).pph, 25000, "upah harian Rp1 jt -> 0,5%");
  t.eq(tax.pph21Final({ kode: "21-401-01", bruto: 150e6 }).pph, 10e6, "pesangon berlapis");
  t.eq(tax.pph21Final({ kode: "21-401-01", bruto: 50e6, akumulasi: 50e6 }).pph, 2.5e6, "pesangon dengan akumulasi 2 tahun");
  t.eq(tax.pph21Final({ kode: "21-402-01", bruto: 1e6, golongan: 15 }).pph, 150000, "honor APBN golongan IV");
  const a1 = tax.pph21Tahunan({ gaji: 120e6, ptkp: "TK/0", metode: "setahun", masaAwal: 1, masaAkhir: 12 }).lines;
  t.ok(a1[9] === 6e6 && a1[17] === 60e6 && a1[20] === 3e6, "1721-A1: biaya jabatan maks Rp6 jt, PKP, PPh terutang");
  const a1b = tax.pph21Tahunan({ gaji: 60e6, ptkp: "TK/0", metode: "disetahunkan", masaAwal: 1, masaAkhir: 6 }).lines;
  t.ok(a1b[9] === 3e6 && a1b[15] === 114e6 && a1b[18] === 1.5e6, "disetahunkan: neto x 12/n, PPh x n/12");
  t.eq(tax.pphBadan({ peredaran: 4.8e9, pkp: 1e9 }).pph, 110e6, "Pasal 31E penuh (<= Rp4,8 M)");
  t.eq(tax.pphBadan({ peredaran: 10e9, pkp: 1e9 }).pph, 167.2e6, "Pasal 31E proporsional");
  t.eq(tax.pphBadan({ peredaran: 60e9, pkp: 1e9 }).pph, 220e6, "tanpa fasilitas di atas Rp50 M");
  t.eq(tax.ppn({ harga: 1e6 }).ppn, 110000, "PPN 12% x DPP nilai lain 11/12");
  t.eq(tax.ppn({ harga: 1.11e6, inklusif: true }).dpp, 1e6, "harga termasuk PPN");
  const lux = tax.ppn({ harga: 1e6, mewah: true, ppnbmRate: 20 });
  t.ok(lux.ppn === 120000 && lux.ppnbm === 200000, "barang mewah: PPN 12% penuh + PPnBM");
  t.eq(tax.flatTax({ rate: 2, dpp: 1e6, npwp: false }).pph, 40000, "PPh 23 tanpa NPWP +100%");
  t.eq(tax.flatTax({ rate: 2, dpp: 980000, grossUp: true }).pph, 20000, "gross up tarif tunggal");
});

await t.section("kalkulator penyusutan: rumus fiskal", async () => {
  const seq = (s) => s.rows.map((r) => r.depreciation / 1e6).join(",");
  t.eq(dep.KELOMPOK.map((k) => k.years).join(","), "4,8,16,20", "masa manfaat kelompok 1–4");
  t.eq([1, 2, 3, 4].map((i) => dep.rateOf("sm", dep.KELOMPOK[i - 1].years)).join(","), "50,25,12.5,10", "saldo menurun = 2 x garis lurus");
  t.eq(seq(dep.schedule({ cost: 100e6, years: 4, method: "gl", startMonth: 1, startYear: 2026 })), "25,25,25,25", "garis lurus kelompok 1 mulai Januari");
  t.eq(seq(dep.schedule({ cost: 100e6, years: 4, method: "sm", startMonth: 1, startYear: 2026 })), "50,25,12.5,12.5", "saldo menurun: sisa disusutkan sekaligus di tahun terakhir");
  const gl7 = dep.schedule({ cost: 100e6, years: 4, method: "gl", startMonth: 7, startYear: 2026 });
  t.ok(seq(gl7) === "12.5,25,25,25,12.5" && gl7.rows[0].months === 6 && gl7.rows.at(-1).year === 2030, "garis lurus mulai Juli: tahun pertama & terakhir 6 bulan");
  t.eq(seq(dep.schedule({ cost: 100e6, years: 4, method: "sm", startMonth: 7, startYear: 2026 })), "25,37.5,18.75,9.375,9.375", "saldo menurun mulai Juli");
  const odd = dep.schedule({ cost: 999999, years: 8, method: "sm", startMonth: 11, startYear: 2026 });
  t.ok(odd.rows.at(-1).bookValue === 0 && odd.rows.reduce((a, r) => a + r.depreciation, 0) === 999999 && odd.rows.every((r) => Number.isInteger(r.depreciation)), "pembulatan rupiah: total tepat sama dengan harga perolehan");
  const b = dep.compareMethods({ jenis: "permanen", cost: 1e9, startMonth: 1, startYear: 2026 });
  t.ok(b.methods.join() === "gl" && b.years === 20 && b.schedules[0].rows[0].depreciation === 50e6, "bangunan permanen: hanya garis lurus 5%");
  t.eq(dep.compareMethods({ jenis: "permanen", masaAktual: 40, cost: 1e9, startMonth: 1, startYear: 2026 }).schedules[0].rows[0].depreciation, 25e6, "masa manfaat sebenarnya 40 tahun");
  let refused = false;
  try { dep.ketentuan({ jenis: "permanen", masaAktual: 15 }); } catch (_) { refused = true; }
  t.ok(refused, "masa manfaat sebenarnya <= 20 tahun ditolak");
  t.eq(dep.compareMethods({ jenis: "tidakpermanen", cost: 1e8, startMonth: 1, startYear: 2026 }).years, 10, "bangunan tidak permanen 10 tahun");
  t.eq(dep.compareMethods({ jenis: "takberwujud", kelompok: "2", cost: 8e7, startMonth: 1, startYear: 2026, only: "sm" }).methods.join(), "sm", "amortisasi: pilih satu metode");
  for (const method of ["gl", "sm"]) {
    const sc = dep.schedule({ cost: 99999999, years: 4, method, startMonth: 7, startYear: 2026 });
    const ok = sc.rows.every((r, i) => { const m = dep.monthlyRows(sc, i); return m.length === r.months && m.reduce((a, x) => a + x.depreciation, 0) === r.depreciation && m[m.length - 1].bookValue === r.bookValue && m[m.length - 1].accumulated === r.accumulated; });
    t.ok(ok, `rincian bulanan ${method}: jumlah per bulan = angka tahunan, nilai buku akhir cocok`);
  }
  const smM = dep.schedule({ cost: 100e6, years: 4, method: "sm", startMonth: 7, startYear: 2026 });
  t.eq(dep.monthlyRows(smM, 0).map((m) => m.month).join(","), "7,8,9,10,11,12", "tahun pertama mulai bulan perolehan");
  const lastM = dep.monthlyRows(smM, smM.rows.length - 1);
  t.ok(lastM[lastM.length - 1].lumpSum && lastM[lastM.length - 1].bookValue === 0 && lastM[0].depreciation === 390625, "saldo menurun tahun terakhir: sisa nilai buku sekaligus di bulan terakhir");
});

await t.section("kalkulator penyusutan: daftar aset PMK 72/2023", async () => {
  const first = (q) => da.searchAssets(q)[0];
  t.ok(first("laptop").name === "Laptop" && first("laptop").kelompok === "1" && first("laptop").ref === "A.1.b", "laptop -> kelompok 1 (lampiran A.1.b)");
  t.eq(da.searchAssets("laptop").length, 1, "kata kunci spesifik tidak menyeret isi baris lampiran lain");
  t.ok(first("hp").name === "Telepon seluler" && first("hp").kelompok === "1", "alias sehari-hari: hp -> telepon seluler, kelompok 1");
  t.ok(first("mobil").name === "Mobil" && first("mobil").kelompok === "2", "mobil -> kelompok 2 (semua jenis usaha)");
  t.ok(da.searchAssets("truk").some((a) => a.kelompok === "1" && a.usaha === "transport"), "truk angkutan umum di usaha transportasi -> kelompok 1");
  t.ok(first("ac").kelompok === "2" && first("meja kayu").kelompok === "1" && first("meja logam").kelompok === "2", "AC & meja logam kelompok 2, meja kayu kelompok 1");
  t.ok(first("pesawat terbang").kelompok === "3" && first("lokomotif").kelompok === "4", "pesawat terbang kelompok 3, lokomotif kelompok 4");
  t.eq(da.searchAssets("zzqx").length, 0, "aset tak dikenal: tidak ada hasil");
  t.ok(da.TIDAK_TERCANTUM.kelompok === "3", "tidak tercantum di lampiran -> kelompok 3 (Pasal 4 ayat (1))");
  t.eq([50, 100, 101, 1000, 1001].map((w) => da.kelompokKapal("kapal", w).kelompok).join(","), "2,2,3,3,4", "kapal: <=100 DWT k2, <=1.000 k3, >1.000 k4");
  t.eq([250, 251].map((w) => da.kelompokKapal("perahu", w).kelompok).join(","), "2,3", "perahu layar: <=250 DWT k2, >250 k3");
  let bad = false; try { da.kelompokKapal("kapal", 0); } catch (_) { bad = true; }
  t.ok(bad, "DWT kosong ditolak");
  t.ok(da.ASSETS.filter((a) => a.dwt).every((a) => a.kelompok === null && a.refs.length >= 2), "kapal digabung lintas kelompok, kelompok ditentukan DWT");
  t.ok(da.ASSETS.every((a) => a.dwt || ["1", "2", "3", "4"].includes(a.kelompok)), "semua aset non-kapal punya kelompok 1–4");
  t.ok(da.GROUPS.every((g) => /^[A-D]\.\d+(\.[a-h])?$/.test(g.ref) && "ABCD".indexOf(g.ref[0]) + 1 === Number(g.kelompok)), "huruf lampiran A–D sesuai kelompok 1–4");
  t.eq(da.searchBangunan("ruko")[0]?.jenis, "permanen", "ruko -> bangunan permanen");
  t.ok(da.searchBangunan("tanah")[0]?.jenis === null, "tanah tidak disusutkan");
  t.eq(da.refText("A.1.b"), "Lampiran huruf A angka 1 huruf b", "teks referensi lampiran");
});

await t.section("kalkulator denda pajak: mesin sanksi", async () => {
  const db = JSON.parse(readFileSync(new URL("../../data/sanksi-pajak/kalkulator.json", import.meta.url), "utf8"));
  const err = (fn) => { try { fn(); return null; } catch (e) { return e.code || e.message; } };
  t.eq(sx.countMonths("2022-04-05", "2023-05-10"), 14, "contoh PP 50/2022: 5 Apr 2022 s.d. 10 Mei 2023 = 14 bulan");
  t.eq(sx.countMonths("2022-04-05", "2024-03-20"), 24, "contoh PP 50/2022: 5 Apr 2022 s.d. 20 Mar 2024 = 24 bulan");
  t.ok(sx.countMonths("2026-01-16", "2026-01-16") === 1 && sx.countMonths("2026-01-16", "2026-02-15") === 1 && sx.countMonths("2026-01-16", "2026-02-16") === 2, "bagian dari bulan dihitung penuh 1 bulan");
  t.eq(sx.computeSanction(db, "KUP-DENDA-007-01-MPPN", { count: 2, versionDate: "2026-12-01" }).amount, 1e6, "denda telat lapor SPT Masa PPN Rp500.000 x 2");
  t.eq(sx.computeSanction(db, "KUP-DENDA-007-01-TOP", { versionDate: "2026-04-01" }).amount, 100000, "denda telat lapor SPT Tahunan OP Rp100.000");
  const late = sx.computeSanction(db, "KUP-BUNGA-009-02A", { base: 10e6, start: "2026-11-16", end: "2026-12-20" });
  t.ok(late.rate.v === 1.02 && late.months === 2 && late.amount === 204000, "telat setor Masa: tarif KMK Nov 2026 (1,02%) x 2 bulan");
  const cap = sx.computeSanction(db, "KUP-BUNGA-009-02A", { base: 1e8, start: "2024-01-16", end: "2026-12-10" });
  t.ok(cap.monthsRaw === 35 && cap.months === 24 && cap.capped && cap.amount === Math.round(1e8 * cap.rate.v / 100 * 24), "maksimal 24 bulan; tarif dari bulan mulai penghitungan");
  t.eq(err(() => sx.computeSanction(db, "KUP-BUNGA-009-02A", { base: 1e6, start: "2019-05-16", end: "2019-06-20" })), "NOT_READY", "periode sebelum UU Cipta Kerja: versi 2%/bulan belum siap -> ditolak");
  t.eq(err(() => sx.computeSanction(db, "KUP-BUNGA-009-02A", { base: 1e6, start: "2099-01-16", end: "2099-02-20" })), "RATE_MISSING", "tarif bulan yang belum terbit -> ditolak, tidak memakai tarif terdekat");
  const hpp = sx.computeSanction(db, "KUP-BUNGA-013-03-A", { base: 1e8, start: "2021-01-01", end: "2022-03-01", versionDate: "2022-03-01" });
  t.ok(hpp.rate.v === 2.18 && hpp.months === 15 && hpp.amount === 32700000, "peralihan HPP: bunga 13(3b) mulai sebelum 29 Okt 2021 memakai tarif 29-31 Okt 2021");
  t.eq(err(() => sx.computeSanction(db, "KUP-BUNGA-013-03-A", { base: 1e8, start: "2020-01-01", end: "2021-06-01", versionDate: "2021-06-01" })), "NO_VERSION", "SKPKB terbit sebelum UU HPP: bunga 13(3b) belum ada");
  t.eq(sx.computeSanction(db, "KUP-DENDA-025-09", { base: 50e6, versionDate: "2023-01-01" }).amount, 15e6, "denda keberatan 30% (UU HPP)");
  t.eq(err(() => sx.computeSanction(db, "KUP-DENDA-025-09", { base: 50e6, versionDate: "2020-01-01" })), "NOT_READY", "denda keberatan sebelum HPP (50%) belum siap");
  t.eq(sx.computeSanction(db, "KUP-KENAIKAN-013-03-C", { base: 4e7, versionDate: "2025-01-01" }).amount, 3e7, "kenaikan PPN 75%");
  t.eq(sx.computeSanction(db, "KUP-DENDA-014-04-D", { base: 2e8, versionDate: "2025-06-01" }).amount, 2e6, "denda faktur 1% DPP");
  const pd = sx.computeSanction(db, "PD-BUNGA-078-04", { base: 10e6, start: "2025-01-11", end: "2025-03-05" });
  t.ok(pd.rate.v === 1 && pd.months === 2 && pd.amount === 200000, "pajak daerah STPD 1%/bulan (tarif nasional PP 35/2023)");
  const big = sx.computeSanction(db, "KUP-BUNGA-009-02A", { base: 987654321098765, start: "2026-11-16", end: "2027-11-15", rateDate: "2026-11-16" }).amount;
  t.eq(big, Number((987654321098765n * 10200n * 12n + 500000n) / 1000000n), "pokok sangat besar dihitung tepat (BigInt)");
  t.eq(err(() => sx.computeSanction(db, "PD-DENDA-070-01", { versionDate: "2025-01-01" })), "NOT_READY", "denda SPTPD (besaran dari Perda) tidak dihitung");
  t.ok(!/\b(0[.,]\d\d|1[.,]0[0-9]|2[.,]18)\b/.test(readFileSync(new URL("../../core/sanctions.js", import.meta.url), "utf8").replace(/^\s*\/\/.*$/gm, "").replace(/"\d{4}-\d{2}-\d{2}"/g, "")), "tidak ada tarif bunga yang di-hardcode di mesin hitung");
});

await t.section("Kabar Fiskal: pembaca HTML sumber", async () => {
  const item = (inner) => `<div class="single-list profil-single-list informasi-list-item"><div class="inner">${inner}</div></div>`;
  const page = (items) => `<main><section class="beranda-content-card"><div class="profil-pager"><ul class="pagination"><li><a href="?x=2">2</a></li></ul></div>${items}</section></main>`;
  const berita = fk.parseSource("list", page(
    item(`<h1><a class="hover-blue" href="/baca/2026/10/29/4621-djsef-dan-batii">DJSEF dan BaTii &ndash; Budaya Kerja</a></h1><p>Jakarta, 29 Oktober 2026 &ndash; isi panjang yang tidak diambil...</p>`) +
    item(`<h1><a href="/publikasi/siaran-pers-detil/638">Siaran Pers Tanpa Tanggal URL</a></h1><p>SP &ndash; 9 /DJSEF/2026 Jakarta, 1 Oktober 2026 &ndash; ...</p>`) +
    item(`<h1><a href="https://evil.example/x">Host lain</a></h1>`) +
    item(`<h1><a href="javascript:alert(1)">Skema berbahaya</a></h1>`) +
    item(`<h1><a href="/baca/2026/10/29/4621-djsef-dan-batii">Duplikat</a></h1>`)));
  t.eq(berita.length, 2, "hanya tautan sah di host sumber, tanpa duplikat");
  t.ok(berita[0].title === "DJSEF dan BaTii – Budaya Kerja" && berita[0].published_at === "2026-10-29" && berita[0].url === "https://fiskal.kemenkeu.go.id/baca/2026/10/29/4621-djsef-dan-batii", "berita: judul (entitas di-decode), tanggal dari URL, URL absolut");
  t.ok(berita[0].subtitle === null && !JSON.stringify(berita).includes("isi panjang"), "isi/cuplikan artikel TIDAK diambil");
  t.eq(berita[1].published_at, "2026-10-01", "siaran pers: tanggal dari teks");
  const agenda = fk.parseSource("agenda", page(item(`<h1> Konferensi Pers APBN KiTa</h1><p><small><em class="fa fa-calendar"></em></small>&nbsp;&nbsp;09 Oktober 2026<br><small></small>&nbsp;&nbsp;Jakarta</p>`)), "https://fiskal.kemenkeu.go.id/informasi-publik/agenda");
  t.ok(agenda.length === 1 && agenda[0].published_at === "2026-10-09" && agenda[0].subtitle === "Lokasi: Jakarta" && /\/informasi-publik\/agenda#konferensi-pers-apbn-kita-2026-10-09$/.test(agenda[0].url), "agenda: tanggal, lokasi, URL unik ke halaman agenda");
  const pmk = fk.parseSource("pmk", page(item(`<h1>Peraturan Menteri Keuangan Nomor 77 Tahun 2026</h1><p>PPN DITANGGUNG PEMERINTAH</p><div class="informasi-action-links"><a class="view-pdf" href="/files/peraturan/file/1792717984_pmk_77_2026.pdf">Baca</a></div>`)));
  t.ok(pmk[0].subtitle === "PPN DITANGGUNG PEMERINTAH" && pmk[0].url.endsWith("1792717984_pmk_77_2026.pdf") && pmk[0].published_at === "2026-10-23", "PMK: perihal, PDF, tanggal dari stempel berkas (WIB)");
  const info = fk.parseSource("infografik", `<h1 class="jumbo-header">Infografik</h1><object data="/files/infografik-kem/file/1784627528_kemppkf_infografis_2027-pemutakhiran.pdf" type="application/pdf"></object>`);
  t.ok(info.length === 1 && info[0].title === "Infografik: KEM-PPKF infografis 2027 pemutakhiran" && info[0].published_at === "2026-07-21", "infografik: satu PDF terbaru");
  const kurs = fk.parseSource("kurs", `<div class="informasi-highlight-box informasi-document-meta"><p><strong>KMK Nomor 51/MK/EF.2/2026</strong></p><p class="text-muted"><em>Tanggal berlaku: 28 Oktober 2026 - 03 November 2026</em></p><div class="informasi-action-links"><a class="view-pdf" href="/files/kurs/file/1793091898_nilai_kurs.pdf">Baca</a></div></div></div>`);
  t.ok(kurs.length === 1 && kurs[0].title === "Kurs Pajak – KMK Nomor 51/MK/EF.2/2026" && kurs[0].subtitle === "Berlaku 28 Oktober 2026 – 03 November 2026" && kurs[0].published_at === "2026-10-28", "kurs pajak: nomor KMK, masa berlaku, tanggal mulai");
  t.eq(fk.parseSource("list", "<html><body>tata letak baru</body></html>").length, 0, "tata letak berubah -> [] (bukan data rusak)");
  t.eq(fk.parseSource("list", page(item(`<h1><a href="/baca/x"><script>alert(1)</script><b>Judul</b> aman</a></h1>`)))[0].title, "Judul aman", "tag & skrip dibuang dari judul");
  t.eq([fk.dateFromText("31 Februari 2026"), fk.dateFromText("9 Okt 2026"), fk.dateFromPath("/baca/2026/13/01/x")].join(","), ",2026-10-09,", "tanggal tidak sah ditolak");
  t.eq(fk.absolute("//fiskal.kemenkeu.go.id.evil.example/a"), null, "host menyerupai ditolak");
  t.ok(readFileSync(SINGLE_OUT, "utf8").replace(/\r\n/g, "\n") === buildSingle(), "index.single.ts (untuk Dashboard) sama dengan index.ts + parse.js terbaru — jalankan scripts/build-fetch-fiskal-single.mjs bila gagal");
});

await t.section("audit thumbnail: konversi, yatim, rusak", async () => {
  const U = (p) => "https://sjgsrposlucbkabxaodm.supabase.co/storage/v1/object/public/thumbnails/" + p;
  const now = Date.parse("2026-11-05T12:00:00Z"), old = "2026-10-01T00:00:00Z", fresh = new Date(now - 60000).toISOString();
  t.ok([...bucketPathsIn(`a ![x](${U("a%20b.png")}) b <img src="${U("c.jpg")}?v=1"> ${U("c.jpg")}`)].join() === "a b.png,c.jpg", "path di markdown/HTML ditemukan, di-decode, tanpa duplikat & query");
  t.ok(bucketPathsIn("https://lain.example/x.png").size === 0 && bucketPathsIn(null).size === 0, "URL luar / kosong diabaikan");
  const f = (path, mimetype, created_at = old) => ({ path, mimetype, size: 1000, created_at });
  const r = audit({
    now,
    files: [f("a.png", "image/png"), f("b.webp", "image/webp"), f("c.jpg", "image/jpeg"), f("isi.png", "image/png"), f("banner.jpg", "image/jpeg"),
      f("hal.png", "image/png"), f("yatim.png", "image/png"), f("baru.png", "image/png", fresh), f(".emptyFolderPlaceholder", null), f("lama/sub.jpg", "image/jpeg")],
    articles: [
      { id: 1, title: "A", thumbnail_url: U("a.png"), content: "" },
      { id: 2, title: "B", thumbnail_url: U("b.webp"), content: `![](${U("c.jpg")})` },
      { id: 3, title: "C", thumbnail_url: U("c.jpg"), content: `![](${U("isi.png")})` },
      { id: 4, title: "D", thumbnail_url: U("a.png"), content: "" },
      { id: 5, title: "E", thumbnail_url: U("hilang.png"), content: "" },
      { id: 6, title: "F", thumbnail_url: "https://luar.example/x.png", content: "" },
    ],
    banners: [{ id: 1, title: "Promo", image_url: U("banner.jpg") }],
    pages: [{ id: 1, title: "Tentang", content: `![](${U("hal.png")})` }],
  });
  t.ok(r.convert.map((c) => c.file.path).sort().join() === "a.png,c.jpg", "hanya thumbnail non-WEBP yang dikonversi", JSON.stringify(r.convert.map((c) => c.file.path)));
  t.ok(r.convert.find((c) => c.file.path === "a.png").articles.map((a) => a.id).join() === "1,4", "satu file dipakai dua artikel: dikonversi sekali, keduanya diperbarui");
  t.ok(r.convert.find((c) => c.file.path === "c.jpg").usedElsewhere.length === 1, "file yang juga disebut di isi artikel ditandai (file lama tidak dihapus)");
  t.ok(r.orphans.map((x) => x.path).sort().join() === "lama/sub.jpg,yatim.png", "yatim = tidak dirujuk di thumbnail/isi/banner/halaman", JSON.stringify(r.orphans.map((x) => x.path)));
  t.ok(r.recent.map((x) => x.path).join() === "baru.png" && ORPHAN_GRACE_MS > 0, "file yang baru diunggah tidak ditawarkan untuk dihapus");
  t.ok(!r.files.some((x) => x.path === ".emptyFolderPlaceholder"), "penanda folder Supabase diabaikan");
  t.ok(r.broken.length === 1 && r.broken[0].article.id === 5, "thumbnail yang filenya hilang terdeteksi; URL luar bukan urusan bucket");
  t.ok(r.webpCount === 1 && r.files.length === 9, "ringkasan jumlah file & WEBP");
});

await t.section("data saham & indeks: validasi, peringkat, format", async () => {
  const q = (o) => ({ symbol: "BBCA.JK", name: "Bank Central Asia", group: "saham", price: 5050, prev: 4930, dp: 0, volume: 1000, spark: [1, 2, null, "x", 3], ...o });
  const n = mk.normalizeQuote(q());
  t.ok(n && n.code === "BBCA" && Math.abs(n.pct - 2.434) < 0.001 && n.change === 120, "kutipan valid: kode, perubahan, persen dihitung ulang");
  t.eq(n.spark, [1, 2, 3], "titik sparkline cacat dibuang");
  for (const bad of [q({ symbol: "javascript:alert(1)" }), q({ symbol: "<x>" }), q({ price: -1 }), q({ price: "5050" }), q({ name: "" }), q({ group: "lain" }), null, "x"]) {
    t.eq(mk.normalizeQuote(bad), null, `ditolak: ${JSON.stringify(bad && bad.symbol)} ${JSON.stringify(bad && bad.price)}`);
  }
  t.eq(mk.normalizeQuote(q({ prev: 0 })).pct, null, "tanpa penutupan sebelumnya -> persen kosong, bukan Infinity");
  const s = mk.normalizeSummary({ updated_at: "bukan tanggal", items: [q(), q({ symbol: "BBRI.JK", price: 10, prev: 20 }), q({ group: "dunia", symbol: "^GSPC", region: "Mars" }), { evil: 1 }] });
  t.ok(s.all.length === 3 && s.byGroup.saham.length === 2 && s.updatedAt === null && s.byGroup.dunia[0].region === null, "ringkasan dikelompokkan; kawasan/tanggal asing dibuang");
  const list = [q({ symbol: "A.JK", price: 110, prev: 100, volume: 10 }), q({ symbol: "B.JK", price: 90, prev: 100, volume: 1000 }), q({ symbol: "C.JK", price: 100, prev: 100, volume: null }), q({ symbol: "D.JK", price: 130, prev: 100, volume: 5 })].map(mk.normalizeQuote);
  t.eq(mk.rankStocks(list, "gainers").map((x) => x.code), ["D", "A"], "naik tertinggi");
  t.eq(mk.rankStocks(list, "losers").map((x) => x.code), ["B"], "turun terdalam");
  t.eq(mk.rankStocks(list, "active").map((x) => x.code), ["B", "A", "D"], "teraktif menurut nilai; tanpa volume tidak ikut");
  t.eq(mk.sortBy(list, "volume", "desc").map((x) => x.code), ["B", "A", "D", "C"], "urut volume; kosong di bawah");
  t.eq(mk.breadth(list), { up: 2, down: 1, flat: 1 }, "luas pasar");
  t.eq([mk.fmtPct(1.234), mk.fmtPct(-0.5), mk.fmtPct(null), mk.fmtChange(-12.5, 1), mk.fmtNum(5016.157, 2)], ["+1,23%", "−0,50%", "—", "−12,5", "5.016,16"], "format id-ID");
  t.eq(mk.fmtStamp(1793844000, 25200, "1d"), "09.00", "jam pada zona bursa (WIB), bukan zona peramban");
  t.ok(/^M2 30 L50 2 L98 30$/.test(mk.sparkPath([1, 2, 1], 100, 32)) && mk.sparkPath([1]) === "", "jalur sparkline", mk.sparkPath([1, 2, 1], 100, 32));
  const g = mk.chartGeometry([10, 12, 11], 9, 1000, 300, 0);
  t.ok(g && g.baseY === 300 && g.xs.length === 3 && g.xs[2] === 100 && g.ticks[0].value === 12, "geometri grafik menyertakan garis acuan");
  t.eq(mk.normalizeChart({ points: [[2, 5], [1, 4], ["x", 1], [3, -1]], gmtoffset: 99999999 }), { points: [[1, 4], [2, 5]], base: 4, gmtoffset: 0 }, "deret grafik divalidasi & diurutkan");
});

process.exit(t.summary() ? 0 : 1);
