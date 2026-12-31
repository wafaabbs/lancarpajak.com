// Perhitungan & kalimat untuk panel Statistik (murni, tanpa DOM; diuji di tests/unit).

export const MIN_SAMPLE = 30;      // di bawah ini persentase terlalu mudah melonjak untuk disimpulkan

const SOURCE_NAMES = {
  langsung: "Langsung / tidak diketahui", google: "Google", instagram: "Instagram", facebook: "Facebook", whatsapp: "WhatsApp", tiktok: "TikTok",
  youtube: "YouTube", linkedin: "LinkedIn", x: "X (Twitter)", email: "Email", "pencarian-lain": "Mesin pencari lain", "asisten-ai": "Asisten AI (ChatGPT dll.)", lainnya: "Lainnya",
};
const PAGE_NAMES = {
  "/": "Beranda", "/jasa": "Halaman jasa", "/article": "Daftar artikel", "/alat": "Peralatan", "/kabar-fiskal": "Kabar Fiskal", "/investasi": "Investasi",
  "/about": "Tentang", "/contact": "Kontak", "/kalkulator-pajak": "Kalkulator pajak", "/kalkulator-penyusutan": "Kalkulator penyusutan",
  "/kalkulator-denda-pajak": "Kalkulator denda pajak", "/404": "Halaman tidak ditemukan", "/lainnya": "Lainnya",
};
const nf = new Intl.NumberFormat("id-ID");
const pf = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 });

export const num = (n) => nf.format(Math.round(Number(n) || 0));
export const pct = (part, whole) => (whole > 0 ? `${pf.format((part / whole) * 100)}%` : "–");
export const sourceName = (s) => SOURCE_NAMES[s] || s;
export const pageName = (path, title) => title || PAGE_NAMES[path] || String(path).replace(/^\/(article|category|page)\//, "").replace(/-/g, " ");

/** Apakah periode pembanding tercakup penuh oleh data yang sudah terkumpul? */
export const hasBaseline = (d) => Boolean(d.since && new Date(d.since) <= new Date(d.compare_from));

/** Perubahan terhadap periode sebelumnya: { dir, text }; null bila pembanding belum layak. */
export function change(cur, prev, comparable = true) {
  if (!comparable || !(prev > 0)) return null;
  const r = ((cur - prev) / prev) * 100;
  if (Math.abs(r) < 0.5) return { dir: "flat", text: "Tetap" };
  return { dir: r > 0 ? "up" : "down", text: `${r > 0 ? "Naik" : "Turun"} ${nf.format(Math.round(Math.abs(r)))}%` };
}

/** Perubahan rasio dalam poin persentase (9% dari 8,4% = naik 0,6 poin), supaya tidak tertukar dengan persen kenaikan. */
export function changePoints(cur, prev, comparable = true) {
  if (!comparable) return null;
  const p = Math.round((cur - prev) * 1000) / 10;
  if (p === 0) return { dir: "flat", text: "Tetap" };
  return { dir: p > 0 ? "up" : "down", text: `${p > 0 ? "Naik" : "Turun"} ${pf.format(Math.abs(p))} poin` };
}

/** Maksimal 3 kalimat sorotan; hanya menyimpulkan bila datanya cukup. */
export function insights(d) {
  const { cur, prev } = d, out = [];
  if (cur.visitors < MIN_SAMPLE) {
    return [`Baru ada ${num(cur.visitors)} pengunjung di periode ini. Tunggu sampai sekitar ${MIN_SAMPLE} sebelum menarik kesimpulan, atau pilih periode yang lebih panjang.`];
  }
  if (cur.wa === 0) out.push(`Belum ada klik WhatsApp dari ${num(cur.visitors)} pengunjung di periode ini.`);
  else {
    const c = prev.wa >= 5 ? change(cur.wa, prev.wa, hasBaseline(d)) : null;
    out.push(c && c.dir !== "flat" ? `Klik WhatsApp ${c.text.toLowerCase()} menjadi ${num(cur.wa)}, dari ${num(prev.wa)} di periode sebelumnya.` : `Ada ${num(cur.wa)} klik WhatsApp dari ${num(cur.wa_visitors)} pengunjung.`);
    const top = [...d.sources].sort((a, b) => b.wa - a.wa)[0];
    if (top && top.wa >= 3) out.push(`Klik WhatsApp terbanyak datang dari ${sourceName(top.source)}: ${num(top.wa)} dari ${num(cur.wa)}.`);
    const best = d.wa_items.find((x) => !/^Konsultasi/.test(x.item));
    if (best && best.n >= 3) out.push(`Layanan yang paling sering ditanyakan: ${best.item} (${num(best.n)} klik).`);
  }
  return out.slice(0, 3);
}

/** Tenggat pajak bulanan & tahunan pada satu tanggal (YYYY-MM-DD). Sabtu/Minggu digeser ke Senin; libur nasional tidak dihitung. */
export function deadlinesOn(iso) {
  const day = new Date(`${iso}T00:00:00Z`), out = [];
  if ([0, 6].includes(day.getUTCDay())) return out;
  const back = day.getUTCDay() === 1 ? [0, 1, 2] : [0];        // Senin menampung tenggat Sabtu & Minggu
  for (const k of back) {
    const d = new Date(day.getTime() - k * 864e5), dd = d.getUTCDate(), mm = d.getUTCMonth() + 1;
    const lastDay = new Date(d.getTime() + 864e5).getUTCDate() === 1;
    if (dd === 15) out.push({ name: "Setor PPh", major: false });
    if (dd === 20) out.push({ name: "Lapor PPh", major: false });
    if (lastDay) out.push({ name: "PPN", major: false });
    if (mm === 3 && dd === 31) out.push({ name: "SPT Pribadi", major: true });
    if (mm === 4 && dd === 30) out.push({ name: "SPT Badan", major: true });
  }
  return out;
}

const slug = (s) => String(s ?? "").normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);

/** Link kampanye ber-UTM. */
export function campaignUrl(base, path, { source, medium, name, content }) {
  const u = new URL(path, base.endsWith("/") ? base : base + "/");
  u.searchParams.set("utm_source", slug(source));
  if (medium) u.searchParams.set("utm_medium", slug(medium));
  u.searchParams.set("utm_campaign", slug(name));
  if (slug(content)) u.searchParams.set("utm_content", slug(content));
  return u.href;
}
export const campaignSlug = slug;

/** Batas atas sumbu yang bulat dan 3 garis bantu. */
export function niceMax(max) {
  if (max <= 4) return 4;
  const p = 10 ** Math.floor(Math.log10(max));
  return [1, 2, 4, 6, 8, 10].map((k) => k * p).find((v) => v >= max);
}
