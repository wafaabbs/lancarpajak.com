// Aturan & rumus penyusutan/amortisasi fiskal (fungsi murni, tanpa DOM, diuji di tests/unit).
// Dasar: Pasal 11 dan 11A UU PPh s.t.d.t.d. UU HPP; PMK 72/2023 (kelompok harta & masa manfaat).
// - Harta berwujud bukan bangunan & harta tak berwujud: garis lurus ATAU saldo menurun (dipilih, lalu taat asas).
// - Bangunan: hanya garis lurus (permanen 20 tahun atau masa manfaat sebenarnya bila lebih panjang; tidak permanen 10 tahun).
// - Penyusutan dimulai pada bulan perolehan; tahun pertama dihitung sebanding jumlah bulan (tahun buku = tahun kalender).
// - Saldo menurun: pada akhir masa manfaat, nilai sisa buku disusutkan sekaligus.
// Metode komersial lain (jumlah angka tahun, unit produksi, dsb.) tidak diakui fiskal.

export const KELOMPOK = [
  { id: "1", label: "Kelompok 1", years: 4, contoh: "Komputer, laptop, printer, ponsel, mebel kayu/rotan, peralatan kantor kecil, sepeda motor." },
  { id: "2", label: "Kelompok 2", years: 8, contoh: "Mebel & peralatan logam, AC, mobil, bus, truk, kontainer." },
  { id: "3", label: "Kelompok 3", years: 16, contoh: "Mesin industri tertentu (mis. pertambangan selain migas), kapal & alat angkut tertentu." },
  { id: "4", label: "Kelompok 4", years: 20, contoh: "Mesin berat konstruksi, lokomotif, kapal & alat angkut berukuran besar." },
];

export const JENIS = {
  bukan: { label: "Harta berwujud bukan bangunan", kelompok: true, methods: ["gl", "sm"] },
  takberwujud: { label: "Harta tak berwujud (amortisasi)", kelompok: true, methods: ["gl", "sm"] },
  permanen: { label: "Bangunan permanen", years: 20, methods: ["gl"] },
  tidakpermanen: { label: "Bangunan tidak permanen", years: 10, methods: ["gl"] },
};

export const METHOD_LABEL = { gl: "Garis lurus", sm: "Saldo menurun" };

/** Tarif (%) per metode untuk masa manfaat tertentu: garis lurus 100/n, saldo menurun 2 x garis lurus. */
export const rateOf = (method, years) => (method === "sm" ? 200 : 100) / years;

const pos = (v) => (Number.isFinite(Number(v)) ? Math.max(0, Number(v)) : 0);

/** Masa manfaat & metode yang berlaku untuk pilihan jenis/kelompok. Melempar Error bila pilihan tidak sah. */
export function ketentuan({ jenis, kelompok, masaAktual = 0 }) {
  const j = JENIS[jenis];
  if (!j) throw new Error("Jenis harta tidak dikenal.");
  if (j.kelompok) {
    const k = KELOMPOK.find((x) => x.id === String(kelompok));
    if (!k) throw new Error("Pilih kelompok harta.");
    return { years: k.years, methods: j.methods };
  }
  if (jenis === "permanen" && masaAktual) {
    const n = Math.floor(pos(masaAktual));
    if (n <= 20) throw new Error("Masa manfaat sebenarnya hanya dipakai bila lebih dari 20 tahun.");
    if (n > 100) throw new Error("Masa manfaat maksimal 100 tahun.");
    return { years: n, methods: j.methods };
  }
  return { years: j.years, methods: j.methods };
}

/**
 * Jadwal penyusutan fiskal per tahun pajak.
 * @returns {{ method, years, rate, rows: {year, months, depreciation, accumulated, bookValue}[] }}
 */
export function schedule({ cost, years, method = "gl", startMonth = 1, startYear }) {
  const c = Math.round(pos(cost));
  const n = Math.floor(pos(years));
  const m0 = Math.min(12, Math.max(1, Math.floor(pos(startMonth)) || 1));
  const y0 = Math.floor(pos(startYear)) || new Date().getFullYear();
  if (!c) throw new Error("Isi harga perolehan.");
  if (!n) throw new Error("Masa manfaat tidak sah.");
  const rate = rateOf(method, n);
  const rows = [];
  let left = n * 12, book = c, acc = 0, year = y0;
  let months = 13 - m0;
  while (left > 0) {
    months = Math.min(months, left);
    left -= months;
    let dep;
    if (left === 0) dep = book;                                   // akhir masa manfaat: sisa disusutkan sekaligus
    else if (method === "sm") dep = Math.round((book * rate * months) / 1200);
    else dep = Math.round((c * rate * months) / 1200);
    dep = Math.min(dep, book);
    book -= dep; acc += dep;
    rows.push({ year, months, depreciation: dep, accumulated: acc, bookValue: book });
    year += 1; months = 12;
  }
  return { method, years: n, rate, rows };
}

/** Jadwal untuk semua metode yang diizinkan bagi jenis harta tersebut. */
export function compareMethods({ jenis, kelompok, masaAktual = 0, cost, startMonth, startYear, only = "" }) {
  const k = ketentuan({ jenis, kelompok, masaAktual });
  const methods = only && k.methods.includes(only) ? [only] : k.methods;
  return { years: k.years, methods, schedules: methods.map((method) => schedule({ cost, years: k.years, method, startMonth, startYear })) };
}

/** Jumlah penyusutan pada k tahun pajak pertama. */
export const firstYearsTotal = (s, k) => s.rows.slice(0, k).reduce((a, r) => a + r.depreciation, 0);
