// Mesin hitung sanksi administratif pajak (fungsi murni, tanpa DOM, diuji di tests/unit).
// Semua angka (besaran denda, persentase, tarif bunga) dibaca dari data/sanksi-pajak/kalkulator.json,
// yang dibangun dari master database (data/sanksi-pajak/json) dan diperbarui otomatis tiap bulan.
// Tidak ada tarif yang ditulis di kode ini.
//
// Aturan penghitungan bunga (UU KUP Pasal 8(2b), 9(2c), 13(2b), 13(3c), 19(4); contoh PP 50/2022):
// - tarif = tarif per bulan yang berlaku pada TANGGAL DIMULAINYA penghitungan, dipakai untuk seluruh masa;
// - jumlah bulan = bulan penuh sejak tanggal mulai, sisa hari ("bagian dari bulan") dihitung penuh 1 bulan;
// - dibatasi maximum_period (umumnya 24 bulan).

export class SanctionError extends Error {
  constructor(code, message, detail = {}) { super(message); this.code = code; this.detail = detail; }
}

// ------------------------------------------------------------------ tanggal (ISO "YYYY-MM-DD", dihitung di UTC)
const ISO = /^\d{4}-\d{2}-\d{2}$/;
export function toDate(iso) {
  if (!ISO.test(String(iso || ""))) throw new SanctionError("BAD_DATE", "Tanggal belum diisi atau tidak valid.");
  const [y, m, d] = iso.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  if (t.getUTCMonth() !== m - 1) throw new SanctionError("BAD_DATE", "Tanggal tidak valid.");
  return t;
}
export const iso = (t) => t.toISOString().slice(0, 10);
export const addDays = (isoDate, n) => iso(new Date(toDate(isoDate).getTime() + n * 864e5));
export function addMonths(isoDate, n) {
  const t = toDate(isoDate);
  const y = t.getUTCFullYear(), m = t.getUTCMonth() + n, d = t.getUTCDate();
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return iso(new Date(Date.UTC(y, m, Math.min(d, last))));
}
export const lastDayOfMonth = (year, month) => iso(new Date(Date.UTC(year, month, 0))); // month 1-12

/** Jumlah bulan sanksi dari tanggal mulai s.d. tanggal akhir (keduanya ikut dihitung); bagian bulan = 1 bulan. */
export function countMonths(start, end) {
  if (toDate(end) < toDate(start)) return 0;
  let k = 0;
  while (addDays(addMonths(start, k + 1), -1) <= end) k++;
  return addDays(addMonths(start, k), -1) === end ? k : k + 1;
}

// ------------------------------------------------------------------ data
/** Versi aturan yang berlaku pada tanggal tertentu. */
export function selectRule(db, code, onDate) {
  const versions = db.rules.filter((r) => r.code === code);
  if (!versions.length) throw new SanctionError("NO_RULE", `Aturan ${code} tidak ditemukan.`);
  const r = versions.find((x) => x.eff <= onDate && (!x.exp || onDate <= x.exp));
  if (!r) {
    const first = versions.map((x) => x.eff).sort()[0];
    throw new SanctionError("NO_VERSION", onDate < first
      ? `Ketentuan ini baru berlaku sejak ${fmtDate(first)}. Untuk tanggal ${fmtDate(onDate)} berlaku aturan lain yang belum tersedia di kalkulator.`
      : `Tidak ada versi aturan ${code} untuk tanggal ${fmtDate(onDate)}.`, { code, onDate });
  }
  if (!r.ready) {
    throw new SanctionError("NOT_READY", `Perhitungan untuk tanggal ${fmtDate(onDate)} memakai aturan lama (${r.legal}) yang belum bisa dihitung otomatis: aturan peralihannya belum diverifikasi.`, { rule: r });
  }
  return r;
}

/** Tarif bunga per bulan yang berlaku pada tanggal tertentu untuk kelompok tarif & wilayah. */
export function findRate(db, groupId, onDate, region = "ID") {
  const hit = db.rates.filter((x) => x.g === groupId && x.region === region && x.s <= onDate && (!x.e || onDate <= x.e));
  if (hit.length === 1) return hit[0];
  if (hit.length > 1) throw new SanctionError("RATE_AMBIGUOUS", "Data tarif bunga tumpang tindih; hubungi admin.");
  throw new SanctionError("RATE_MISSING", `Tarif bunga untuk ${fmtMonth(onDate)} belum tersedia${db.kmk_rates_through ? ` (data tarif KMK tersedia s.d. ${fmtDate(db.kmk_rates_through)})` : ""}. KMK tarif bunga biasanya terbit menjelang awal bulan.`, { groupId, onDate });
}

// ------------------------------------------------------------------ hitung
const money = (v) => {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > 1e15) throw new SanctionError("BAD_AMOUNT", "Jumlah harus berupa angka positif (maks. Rp1.000 triliun).");
  return Math.round(n);
};
// Perkalian tepat dengan BigInt (pokok bisa ratusan miliar): base x (pct/100) x months, dibulatkan ke rupiah terdekat.
// pct dalam persen dengan presisi 4 desimal (mis. 1,02 -> 10200 / 1.000.000).
function pctMul(base, pct, months = 1) {
  const num = BigInt(Math.round(base)) * BigInt(Math.round(pct * 10000)) * BigInt(months);
  const q = num / 1000000n, r = num % 1000000n;
  return Number(r * 2n >= 1000000n ? q + 1n : q);
}

/**
 * Hitung satu sanksi.
 * input: { base, count, start, end, versionDate }
 *   base        dasar pengenaan (rupiah) — untuk persentase/bunga
 *   count       jumlah pelanggaran — untuk denda nominal (default 1)
 *   start, end  periode bunga (ISO; start = hari pertama penghitungan)
 *   versionDate tanggal penentu versi aturan (default: start, atau hari ini)
 *   rateDate    tanggal penentu tarif (default: start)
 */
export function computeSanction(db, code, input = {}) {
  const versionDate = input.versionDate || input.start || input.today;
  if (!versionDate) throw new SanctionError("BAD_DATE", "Tanggal belum diisi.");
  const rule = selectRule(db, code, versionDate);
  const out = { code, id: rule.id, rule, category: rule.cat, method: rule.method, amount: 0, steps: [] };
  switch (rule.method) {
    case "FIXED_AMOUNT": {
      const n = Math.max(1, Math.floor(Number(input.count) || 1));
      out.amount = rule.fixed * n;
      out.count = n;
      out.steps.push(n > 1 ? `${rp(rule.fixed)} × ${n}` : rp(rule.fixed));
      break;
    }
    case "PERCENTAGE_OF_TAX":
    case "TAX_INCREASE": {
      const base = money(input.base);
      out.base = base;
      out.amount = pctMul(base, rule.pct);
      out.steps.push(`${pctTxt(rule.pct)} × ${rp(base)}`);
      break;
    }
    case "MONTHLY_INTEREST": {
      const base = money(input.base);
      const start = iso(toDate(input.start)), end = iso(toDate(input.end));
      if (end < start) throw new SanctionError("BAD_PERIOD", "Tanggal akhir lebih awal dari tanggal mulai penghitungan; tidak ada bunga.");
      let rateDate = input.rateDate || start;
      // Peralihan HPP: bunga Pasal 13(3b) yang penghitungannya mulai sebelum 29 Okt 2021 memakai tarif periode 29-31 Okt 2021
      // (KMK 488/KMK.010/2021 Diktum KEDELAPAN; PP 50/2022 Pasal 71).
      if (rule.rg === "RG-KUP-ACUAN-20" && rateDate < "2021-10-29") rateDate = "2021-10-29";
      const rate = findRate(db, rule.rg, rateDate, rule.region);
      const raw = countMonths(start, end);
      const months = rule.maxm ? Math.min(raw, rule.maxm) : raw;
      Object.assign(out, { base, start, end, rate, rateDate, monthsRaw: raw, months, capped: months < raw });
      out.amount = pctMul(base, rate.v, months);
      out.steps.push(`${rp(base)} × ${pctTxt(rate.v)} × ${months} bulan`);
      break;
    }
    default:
      throw new SanctionError("MANUAL", "Sanksi ini tidak dihitung otomatis (besarannya ditetapkan pejabat, Perda, atau proses hukum).", { rule });
  }
  return out;
}

// ------------------------------------------------------------------ format
const rpFmt = new Intl.NumberFormat("id-ID");
export const rp = (n) => "Rp" + rpFmt.format(Math.round(n));
export const pctTxt = (n) => `${String(Number(n)).replace(".", ",")}%`;
const BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
export function fmtDate(isoDate) {
  const [y, m, d] = String(isoDate).split("-").map(Number);
  return `${d} ${BULAN[m - 1]} ${y}`;
}
export const fmtMonth = (isoDate) => { const [y, m] = String(isoDate).split("-").map(Number); return `${BULAN[m - 1]} ${y}`; };
export function pasalText(rule) {
  const law = rule.code.startsWith("PD-") ? "PP 35/2023" : rule.code.startsWith("PBB-") ? "UU PBB" : "UU KUP";
  return `Pasal ${rule.pasal}${rule.ayat ? ` ayat (${rule.ayat})` : ""}${rule.huruf ? ` huruf ${rule.huruf}` : ""} ${law}`;
}
