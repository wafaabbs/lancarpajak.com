// Pratinjau lokal panel Statistik dengan DATA CONTOH: node tests/preview-statistik.mjs  (butuh @electric-sql/pglite, lihat tests/sql)
// Migrasi 006 dijalankan di Postgres dalam memori; tidak ada koneksi ke Supabase sungguhan. Tutup proses = data hilang.
// Halaman /jasa/ dan situs utama di alamat yang sama benar-benar tercatat, jadi klik WhatsApp langsung terlihat di panel.
import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { REPO, loadSdkSource } from "./e2e/harness.mjs";
import { seed, ADMIN } from "./e2e/fixtures.mjs";

const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json",
  ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg", ".ico": "image/x-icon", ".woff2": "font/woff2" };

export const BASE_SQL = `
  create role anon nologin; create role authenticated nologin; grant usage on schema public to anon, authenticated;
  create schema auth;
  create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  grant usage on schema auth to anon, authenticated;
  create function public.wafa_is_admin() returns boolean language sql stable as $$ select coalesce(auth.jwt() -> 'app_metadata' ->> 'role' = 'admin', false) $$;
  create table public.articles (id bigint generated always as identity primary key, title text, slug text unique, status text default 'published');
  grant select on public.articles to anon, authenticated;`;

/** ~110 hari kunjungan rekaan yang masuk akal: ramai di jam kerja & malam, naik di sekitar tenggat pajak. */
export function demoEvents(now = new Date()) {
  let s = 42;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const pick = (list) => { let r = rnd() * list.reduce((a, [, w]) => a + w, 0); for (const [v, w] of list) if ((r -= w) <= 0) return v; return list[0][0]; };
  const id = () => "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (c ^ (Math.floor(rnd() * 16) & (15 >> (c / 4)))).toString(16));
  const TIERS = [["Paket Kurang dari 2,5 M", 30, 800000], ["Paket 2,5 M – 5 M", 24, 1300000], ["Paket 5 M – 7,5 M", 12, 1800000], ["Paket 7,5 M – 10 M", 7, 2300000], ["Paket Lebih dari 20 M", 4, 4500000]];
  const HOURS = [1, 0, 0, 0, 1, 2, 4, 6, 9, 12, 13, 10, 9, 11, 12, 10, 8, 6, 8, 13, 16, 14, 8, 3].map((w, h) => [h, w]);
  const PAGES = [["/", 30], ["/article/tenggat-lapor-spt-tahunan-2027", 16], ["/article/cara-lapor-spt-nihil", 11], ["/article/pph-final-umkm-terbaru", 9], ["/kalkulator-pajak", 14], ["/kalkulator-denda-pajak", 8], ["/kalkulator-penyusutan", 4], ["/kabar-fiskal", 4]];
  const out = [], known = [];
  for (let back = 110; back >= 0; back--) {
    const day = new Date(now.getTime() - back * 864e5), wib = new Date(day.getTime() + 7 * 36e5), dow = wib.getUTCDay(), date = wib.getUTCDate();
    const rush = [13, 14, 15, 18, 19, 20, 29, 30].includes(date) ? 1.35 : 1;
    const visits = Math.round((14 + (110 - back) * 0.22) * (dow === 0 || dow === 6 ? 0.6 : 1) * rush * (0.8 + rnd() * 0.4));
    for (let i = 0; i < visits; i++) {
      const visitor = known.length > 20 && rnd() < 0.22 ? known[Math.floor(rnd() * known.length)] : id();
      known.push(visitor);
      const src = pick([[{ source: "instagram", medium: "bio", campaign: "bio-instagram" }, 17], [{ source: "instagram", medium: "story", campaign: "reminder-bpa1-desember" }, back < 12 ? 14 : 0],
        [{ source: "instagram", medium: "feed", campaign: "pph-final-umkm" }, back < 45 ? 8 : 0], [{ source: "google" }, 34], [{ source: "langsung" }, 20], [{ source: "whatsapp" }, 9], [{ source: "facebook", medium: "iklan", campaign: "paket-badan-usaha" }, back < 30 ? 10 : 0], [{ source: "asisten-ai" }, 3]]);
      const base = { visitor, session: id(), device: pick([["mobile", 76], ["desktop", 21], ["tablet", 3]]), ...src };
      let t = Date.UTC(wib.getUTCFullYear(), wib.getUTCMonth(), date, pick(HOURS), Math.floor(rnd() * 60)) - 7 * 36e5;
      const add = (site, kind, p, extra = {}) => { if (t <= now.getTime()) out.push({ ...base, site, kind, path: p, at: new Date(t).toISOString(), ...extra }); t += 15000 + rnd() * 60000; };
      let toJasa = src.campaign ? rnd() < 0.8 : false;
      if (!toJasa) {
        const p = pick(PAGES);
        add("main", "view", p);
        if (p.startsWith("/kalkulator") && rnd() < 0.7) add("main", "tool", p);
        if (p === "/" && rnd() < 0.09) add("main", "banner", p, { item: pick([["Kalkulator Denda Pajak", 5], ["Jasa SPT Tahunan", 3]]) });
        if (rnd() < 0.3) add("main", "view", pick(PAGES));
        if (rnd() < 0.03) add("main", "social", p, { item: pick([["instagram", 4], ["linkedin", 1]]) });
        if (rnd() < 0.02) add("main", "wa", p, { label: pick([["Header", 4], ["Panel samping", 2], ["Footer", 2]]) });
        toJasa = rnd() < 0.17;
      }
      if (!toJasa) continue;
      add("jasa", "view", "/jasa");
      const want = pick([["Paket Badan Usaha", 40], ["SPT Tahunan OP", 34], ["Layanan Pajak Lainnya", 16], ["Konsultasi Gratis", 10]]);
      const opened = rnd() < 0.46, tier = want === "Paket Badan Usaha" && rnd() < 0.6 ? pick(TIERS.map((x) => [x, x[1]])) : null;
      if (opened) add("jasa", "detail", "/jasa", { item: want });
      if (tier) add("jasa", "tier", "/jasa", { item: tier[0], amount: tier[2] });
      const chance = (opened ? 0.24 : 0.07) + (tier ? 0.08 : 0) + (src.source === "whatsapp" ? 0.1 : 0) - (src.medium === "iklan" ? 0.05 : 0);
      if (rnd() < chance) add("jasa", "wa", "/jasa", { label: opened ? "Pop-up detail" : pick([["Hero", 4], ["Tombol melayang", 4], ["Bar bawah HP", 5], ["Menu atas", 1], ["Penutup", 1], ["Custom Paket", 2]]), item: tier ? tier[0] : opened ? want : pick([["Konsultasi Gratis", 5], ["Custom Paket", 2]]) });
    }
  }
  return out;
}

export async function loadPglite() {
  try { return (await import("@electric-sql/pglite")).PGlite; } catch (_) { return (await import(pathToFileURL(path.join(process.env.PGLITE_DIR, "dist", "index.js")).href)).PGlite; }
}
export async function demoDb({ events = demoEvents() } = {}) {
  const db = new (await loadPglite())();
  await db.exec(BASE_SQL);
  await db.exec(await readFile(path.join(REPO, "supabase/migrations/006_site_stats.sql"), "utf8"));
  await db.exec(`insert into public.articles (title, slug) values ('Tenggat Lapor SPT Tahunan 2027', 'tenggat-lapor-spt-tahunan-2027'), ('Cara Lapor SPT Nihil', 'cara-lapor-spt-nihil'), ('PPh Final UMKM Terbaru', 'pph-final-umkm-terbaru')`);
  await db.query(`insert into public.site_events (created_at, site, kind, path, label, item, amount, source, medium, campaign, device, visitor, session)
    select at, site, kind, path, label, item, amount, source, medium, campaign, device, visitor, session from jsonb_to_recordset($1::jsonb)
    as x(at timestamptz, site text, kind text, path text, label text, item text, amount int, source text, medium text, campaign text, device text, visitor uuid, session uuid)`, [JSON.stringify(events)]);
  const call = (role, claims, sql, params) => db.transaction(async (tx) => {
    await tx.query(`set local role ${role}`);
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims)]);
    return (await tx.query(sql, params)).rows;
  });
  return { db, call,
    log: (e) => call("anon", {}, "select public.log_event($1::jsonb)", [JSON.stringify(e)]),
    stats: async (site, days) => (await call("authenticated", { app_metadata: { role: "admin" } }, "select public.site_stats($1, $2) as d", [site, days]))[0].d };
}

export async function startPreview(port = 0) {
  const demo = await demoDb();
  const sdk = await loadSdkSource() + `\n;(()=>{const make=window.supabase.createClient;window.supabase.createClient=()=>{const c=make(),rpc=c.rpc;
    c.rpc=async(n,a)=>n!=="site_stats"?rpc(n,a):{data:await (await fetch("/__stats?site="+a.p_site+"&days="+a.p_days)).json(),error:null};return c;};})();`;
  const boot = `try{if(!sessionStorage.getItem("__DBSTATE")){${seed({ user: ADMIN })}}localStorage.setItem("lp_track_test","1")}catch(e){}`;
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://x");
      if (url.pathname === "/__stats") { res.writeHead(200, { "content-type": MIME[".json"] }); return res.end(JSON.stringify(await demo.stats(url.searchParams.get("site"), Number(url.searchParams.get("days"))))); }
      if (url.pathname === "/rest/v1/rpc/log_event") { let b = ""; for await (const c of req) b += c; await demo.log(JSON.parse(b).e); res.writeHead(204); return res.end(); }
      if (url.pathname === "/__sdk.js") { res.writeHead(200, { "content-type": MIME[".js"] }); return res.end(sdk); }
      if (url.pathname === "/__boot.js") { res.writeHead(200, { "content-type": MIME[".js"] }); return res.end(boot); }
      let file = path.join(REPO, decodeURIComponent(url.pathname));
      if (!file.startsWith(REPO) || /[\\/]\.git/.test(file)) throw new Error("ditolak");
      const st = await stat(file).catch(() => null);
      if (st?.isDirectory()) { if (!url.pathname.endsWith("/")) { res.writeHead(302, { location: url.pathname + "/" + url.search }); return res.end(); } file = path.join(file, "index.html"); }
      else if (!st) file += ".html";
      let body = await readFile(file);
      if (file.endsWith(".html")) body = String(body).replace("<head>", '<head><script src="/__boot.js"></script>').replace(/https:\/\/unpkg\.com\/@supabase\/[^"]+/, "/__sdk.js");
      if (file.endsWith(path.join("core", "config.js"))) body = String(body).replace(/url: "https:\/\/[a-z]+\.supabase\.co"/, `url: location.origin`);
      res.writeHead(200, { "content-type": MIME[path.extname(file)] || "application/octet-stream", "cache-control": "no-store" });
      res.end(body);
    } catch (e) { res.writeHead(404); res.end("not found"); }
  });
  await new Promise((r) => server.listen(port, "127.0.0.1", r));
  return { server, demo, origin: `http://127.0.0.1:${server.address().port}` };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { origin } = await startPreview(Number(process.env.PORT) || 4173);
  console.log(`Pratinjau (data contoh):\n  ${origin}/admin/statistik.html\n  ${origin}/jasa/`);
}
