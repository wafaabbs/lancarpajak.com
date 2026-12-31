// Uji statistik ujung-ke-ujung: pencatat (browser) -> log_event -> site_stats -> panel admin. Lokal, Postgres dalam memori.
//   node tests/stats.test.mjs [data|catat|panel]   (tanpa argumen = semua; SHOTS_DIR=folder untuk menyimpan tangkapan layar)
import path from "node:path";
import { launch, suite, loadSdkSource } from "./e2e/harness.mjs";
import { startPreview, demoDb } from "./preview-statistik.mjs";
import { classifySource, cleanPath, deviceOf } from "../core/track.js";
import { change, changePoints, insights, deadlinesOn, campaignUrl, niceMax, hasBaseline } from "../core/stats.js";

const only = process.argv[2];
const part = (name) => !only || only === name;
const t = suite("statistik");
const V = "11111111-1111-4111-8111-111111111111", S = "22222222-2222-4222-8222-222222222222";
const SHOTS = process.env.SHOTS_DIR;

if (part("data")) await t.section("fungsi murni", async () => {
  const src = (q, r) => classifySource(q, r, "lancarpajak.site");
  t.eq(src("?utm_source=IG&utm_medium=bio&utm_campaign=Bio", "").source, "instagram", "utm ig -> instagram");
  t.eq(src("?utm_source=IG&utm_campaign=Promo Jan", "").campaign, "promo-jan", "nama kampanye dirapikan");
  t.eq(src("", "https://www.google.co.id/").source, "google", "google.co.id");
  t.eq(src("", "https://l.instagram.com/?u=x").source, "instagram", "pengalih instagram");
  t.eq(src("?fbclid=1", "https://l.instagram.com/").source, "instagram", "fbclid dari instagram tetap instagram");
  t.eq(src("", "https://evilgoogle.com/").source, "evilgoogle.com", "domain mirip google tidak dianggap google");
  t.eq(src("", ""), { source: "langsung" }, "tanpa perujuk");
  t.eq(src("", "https://lancarpajak.site/x"), null, "pindah halaman di situs sendiri");
  t.eq(["/index.html", "/", "/jasa/", "/kalkulator-pajak.html"].map((p) => cleanPath(p)), ["/", "/", "/jasa", "/kalkulator-pajak"], "alamat diseragamkan");
  t.eq(cleanPath("/article.html", "?slug=a-b&q=rahasia"), "/article/a-b", "slug artikel, tanpa kata pencarian");
  t.eq([deviceOf(390, true), deviceOf(820, true), deviceOf(1280, true)], ["mobile", "tablet", "desktop"], "perangkat");
  t.eq(change(120, 100).text, "Naik 20%", "perubahan");
  t.eq(changePoints(0.09, 0.084).text, "Naik 0,6 poin", "perubahan rasio dalam poin");
  t.eq([change(5, 0), change(5, 4, false)], [null, null], "tanpa pembanding tidak ada persentase");
  t.eq(deadlinesOn("2027-01-15").map((d) => d.name), ["Setor PPh"], "tanggal 15");
  t.eq([deadlinesOn("2027-01-31").length, deadlinesOn("2027-02-01").map((d) => d.name)], [0, ["PPN"]], "31 Jan 2027 (Minggu) bergeser ke Senin");
  t.eq(campaignUrl("https://lancarpajak.site", "jasa/", { source: "instagram", medium: "story", name: "Kalender Pajak Januari!" }), "https://lancarpajak.site/jasa/?utm_source=instagram&utm_medium=story&utm_campaign=kalender-pajak-januari", "link kampanye");
  t.eq([0, 7, 45, 130].map(niceMax), [4, 8, 60, 200], "sumbu bulat");
  t.ok(insights({ cur: { visitors: 5 }, prev: {}, sources: [], wa_items: [] })[0].startsWith("Baru ada 5"), "data sedikit tidak disimpulkan");
});

if (part("data")) await t.section("database: hak akses & validasi", async () => {
  const d = await demoDb({ events: [] });
  const n = async () => (await d.db.query("select count(*)::int n from public.site_events")).rows[0].n;
  const denied = async (role, claims, sql) => { try { await d.call(role, claims, sql); return false; } catch (e) { return e.code === "42501"; } };
  const ok = { site: "jasa", kind: "wa", path: "/jasa", visitor: V, session: S, label: "Hero", item: "SPT Tahunan OP", amount: 350000, source: "instagram" };
  await d.log(ok);
  t.eq(await n(), 1, "anon mencatat lewat log_event");
  for (const [bad, why] of [[{ ...ok, kind: "hapus" }, "jenis tak dikenal"], [{ ...ok, site: "x" }, "situs tak dikenal"], [{ ...ok, visitor: "bukan-uuid" }, "visitor rusak"], [{ ...ok, session: null }, "tanpa sesi"], [[1], "bukan objek"], [{ ...ok, item: "x".repeat(5000) }, "terlalu besar"]]) {
    await d.log(bad); t.eq(await n(), 1, `ditolak diam-diam: ${why}`);
  }
  await d.log({ ...ok, path: "/<script>", source: "a b<", device: "tv" });
  t.eq((await d.db.query("select path, source, device from public.site_events order by id desc limit 1")).rows[0], { path: "/lainnya", source: "lainnya", device: "desktop" }, "nilai aneh dinetralkan");
  for (let i = 0; i < 45; i++) await d.log(ok);
  t.eq(await n(), 40, "maks. 40 catatan/menit per pengunjung");
  await d.call("authenticated", { app_metadata: { role: "admin" } }, "select public.log_event($1::jsonb)", [JSON.stringify({ ...ok, visitor: S })]);
  t.eq(await n(), 40, "sesi admin tidak dihitung");
  t.ok(await denied("anon", {}, "select * from public.site_events"), "anon tidak bisa membaca tabel");
  t.ok(await denied("anon", {}, "insert into public.site_events (site, kind, path, visitor, session) values ('main','view','/',gen_random_uuid(),gen_random_uuid())"), "anon tidak bisa menulis langsung");
  t.ok(await denied("anon", {}, "select public.site_stats('all', 7)"), "anon tidak bisa membaca ringkasan");
  t.ok(await denied("authenticated", { user_metadata: { role: "admin" } }, "select public.site_stats('all', 7)"), "admin palsu ditolak");
  t.eq((await d.call("authenticated", {}, "select * from public.site_events")).length, 0, "pengguna biasa melihat 0 baris");
  t.ok(await denied("authenticated", { app_metadata: { role: "admin" } }, "delete from public.site_events"), "admin pun tidak bisa menghapus lewat API");
  await d.db.close();
});

if (part("data")) await t.section("database: angka ringkasan", async () => {
  const ago = (h) => new Date(Date.now() - h * 36e5).toISOString(), A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const e = (h, visitor, site, kind, p, x = {}) => ({ at: ago(h), visitor, session: visitor, site, kind, path: p, source: "google", device: "mobile", ...x });
  const d = await demoDb({ events: [
    e(50, A, "main", "view", "/article/cara-lapor-spt-nihil"), e(49.9, A, "jasa", "view", "/jasa"), e(49.8, A, "jasa", "detail", "/jasa", { item: "SPT Tahunan OP" }), e(49.7, A, "jasa", "wa", "/jasa", { label: "Pop-up detail", item: "SPT Tahunan OP" }), e(49.6, A, "jasa", "wa", "/jasa", { label: "Hero", item: "Konsultasi Gratis" }),
    e(48, B, "jasa", "view", "/jasa", { source: "instagram" }), e(47.9, B, "jasa", "wa", "/jasa", { source: "instagram", label: "Hero" }), e(47, B, "main", "view", "/article/cara-lapor-spt-nihil", { source: "instagram" }),
    e(24 * 9, B, "main", "view", "/", {}) ] });
  const s = await d.stats("all", 7);
  t.eq(s.cur, { wa: 3, views: 4, visitors: 2, wa_visitors: 2 }, "total periode ini");
  t.eq([s.prev.visitors, s.returning], [1, 1], "periode sebelumnya & pengunjung kembali");
  t.eq(s.funnel, { wa: 2, tier: 0, visit: 2, detail: 1, wa_direct: 1 }, "perjalanan di halaman jasa");
  t.eq(s.content, [{ wa: 1, path: "/article/cara-lapor-spt-nihil", title: "Cara Lapor SPT Nihil", to_jasa: 1, visitors: 2 }], "konten -> jasa hanya bila artikel dibaca lebih dulu");
  t.eq(s.trend.length, 7, "7 titik harian");
  t.eq(s.trend.reduce((a, r) => a + r.wa, 0), 3, "jumlah tren = total");
  t.eq((await d.stats("main", 7)).cur.wa, 0, "saring website utama");
  t.eq((await d.stats("all", 999)).days, 30, "periode tak dikenal -> 30 hari");
  t.eq(hasBaseline(s), false, "data belum menutupi periode pembanding");
  await d.db.close();
});

if (only === "data") process.exit(t.summary() ? 0 : 1);
const { server, demo, origin } = await startPreview();
const b = await launch({ origin, sdkSource: await loadSdkSource() });
const count = async (where) => (await demo.db.query(`select count(*)::int n from public.site_events where created_at > now() - interval '2 minutes' and ${where}`)).rows[0].n;
const until = async (fn, ms = 4000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await new Promise((r) => setTimeout(r, 60)); } return false; };
try {
  if (part("catat")) await t.section("pencatat di halaman jasa", async () => {
    await demo.db.exec("delete from public.site_events where created_at > now() - interval '3 minutes'");
    await b.open("/jasa/?utm_source=ig&utm_medium=story&utm_campaign=uji", { width: 390, height: 844, mobile: true });
    t.ok(await until(() => count("site='jasa' and kind='view' and campaign='uji' and source='instagram' and device='mobile'")), "kunjungan + kampanye tercatat");
    await b.eval("window.open=()=>null;document.addEventListener('click',e=>{if(e.target.closest('a[target=_blank]'))e.preventDefault()});document.querySelector('.hero [data-wa]').click()");
    t.ok(await until(() => count("kind='wa' and label='Hero' and item='Konsultasi Gratis'")), "klik WA hero");
    await b.eval("document.querySelector('.fab').click();document.querySelector('#mbar [data-wa]').click();document.querySelector('#rWa').click();document.querySelector('.final [data-wa]').click()");
    for (const l of ["Tombol melayang", "Bar bawah HP", "Paket", "Penutup"]) t.ok(await until(() => count(`kind='wa' and label='${l}'`)), `klik WA: ${l}`);
    await b.eval("document.querySelector('#chips [data-t=\"2\"]').click();openModal('op')");
    t.ok(await until(() => count("kind='tier' and item='Paket 5 M – 7,5 M' and amount=1800000")), "pilih paket");
    t.ok(await until(() => count("kind='detail' and item='SPT Tahunan OP'")), "buka detail");
    await b.eval("document.querySelector('#mWa').click()");
    t.ok(await until(() => count("kind='wa' and label='Pop-up detail' and item='SPT Tahunan OP'")), "klik WA di pop-up");
    await b.eval("document.querySelector('.hero [data-wa]').click();document.querySelector('.hero [data-wa]').click()");
    await b.settle(300);
    t.ok((await count("kind='wa' and label='Hero'")) <= 2, "klik beruntun tidak dihitung ganda");
    t.eq(b.state.errors, [], "tanpa galat di konsol");
  });

  if (part("catat")) await t.section("pencatat di website utama", async () => {
    await b.open("/index.html", {});
    t.ok(await until(() => count("site='main' and kind='view' and path='/'")), "beranda tercatat");
    await b.waitFor("document.querySelector('a[href*=\"wa.me/62\"]')");
    await b.eval("document.addEventListener('click',e=>e.preventDefault());document.querySelector('footer a[href*=\"wa.me/62\"]').click()");
    t.ok(await until(() => count("site='main' and kind='wa' and label='Footer'")), "klik WA footer");
    await b.open("/kalkulator-pajak.html", { clearStorage: false });
    await b.waitFor("document.querySelector('main input')");
    await b.eval("document.querySelector('main input').dispatchEvent(new Event('input',{bubbles:true}))");
    t.ok(await until(() => count("kind='tool' and path='/kalkulator-pajak'")), "pemakaian kalkulator");
    // salinan modul baru tanpa penanda uji: alamat selain lancarpajak.site tidak boleh dicatat
    const before = await count("kind='view'");
    await b.eval("localStorage.removeItem('lp_track_test');import('/core/track.js?baru').then(m=>m.startTracking('main'))");
    await b.settle(400);
    t.eq(await count("kind='view'"), before, "kunjungan di alamat lokal tidak dihitung");
  });

  if (part("panel")) await t.section("panel admin", async () => {
    await b.open("/admin/statistik.html", { height: 1000 });
    await b.waitFor("document.querySelector('.trend svg')");
    t.eq(await b.eval("document.querySelector('.admin__nav [aria-current]').textContent"), "Statistik", "menu aktif");
    t.eq(await b.eval("document.querySelectorAll('.kpi').length"), 4, "4 angka utama");
    t.eq(await b.eval("localStorage.getItem('lp_no_track')"), "1", "browser admin ditandai tidak dihitung");
    await b.eval("document.getElementById('trend').focus();document.getElementById('trend').dispatchEvent(new KeyboardEvent('keydown',{key:'End'}))");
    t.ok(/pengunjung/.test(await b.eval("document.querySelector('.viz-tip').textContent")), "tooltip lewat keyboard");
    await b.eval("document.activeElement.blur()");
    if (SHOTS) await b.screenshot(path.join(SHOTS, "statistik-terang.png"));
    await b.click('[data-set="site"][data-value="jasa"]');
    await b.waitFor("!document.getElementById('h-tool')");
    t.ok(await b.eval("!!document.getElementById('h-fun')"), "saring halaman jasa");
    for (const days of [1, 7, 90]) { await b.click(`[data-set="days"][data-value="${days}"]`); await b.waitFor("!document.querySelector('.is-loading')"); t.ok(await b.eval("!!document.querySelector('.trend svg')"), `periode ${days}`); }
    await b.type("#m-name", "Uji Kampanye");
    t.ok((await b.eval("document.getElementById('m-url').textContent")).endsWith("utm_campaign=uji-kampanye"), "pembuat link");
    t.eq(b.state.errors, [], "tanpa galat di konsol");
    for (const w of [360, 1280]) {
      await b.open("/admin/statistik.html", { width: w, height: 900, mobile: w < 700, colorScheme: "dark" });
      await b.waitFor("document.querySelector('.trend svg')");
      t.ok(await b.eval("document.documentElement.scrollWidth<=innerWidth"), `tanpa scroll horizontal (${w}px)`, String(await b.eval("document.documentElement.scrollWidth")));
      if (SHOTS) await b.screenshot(path.join(SHOTS, `statistik-gelap-${w}.png`));
      if (SHOTS && w === 360) for (const id of ["trend", "h-src", "h-heat"]) { await b.eval(`document.getElementById('${id}').scrollIntoView()`); await b.settle(200); await b.screenshot(path.join(SHOTS, `hp-${id}.png`), { full: false }); }
    }
    await b.open("/admin/dashboard.html");
    await b.waitFor("document.getElementById('week')");
    t.ok(true, "ringkasan 7 hari di dashboard");
    if (SHOTS) await b.screenshot(path.join(SHOTS, "dashboard.png"));
  });
} finally { await b.close(); server.close(); }
process.exit(t.summary() ? 0 : 1);
