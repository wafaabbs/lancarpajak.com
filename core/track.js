// Pencatat kunjungan & klik (dibaca di /admin/statistik.html; database: supabase/migrations/006).
// Tidak mengirim IP, nama, atau isi pesan. Kegagalan di sini tidak boleh memengaruhi halaman: semua galat diabaikan.
// Dipakai situs utama (pages/boot.js) dan halaman jasa (lewat antrean window.lpq).

import { SUPABASE, SITE } from "./config.js";

export const OPT_OUT_KEY = "lp_no_track";     // dipasang panel admin: browser admin tidak dihitung
const FORCE_KEY = "lp_track_test";            // hanya untuk uji lokal
const SESSION_MS = 30 * 60 * 1000;
const WA_PATH = new URL(SITE.contact.whatsapp.url).pathname;

const ALIAS = { ig: "instagram", "instagram.com": "instagram", fb: "facebook", "facebook.com": "facebook", wa: "whatsapp", adwords: "google" };
const HOSTS = [
  [/(^|\.)google\.[a-z.]+$/, "google"], [/(^|\.)(bing|yahoo|duckduckgo|ecosia|yandex)\./, "pencarian-lain"],
  [/(^|\.)instagram\.com$/, "instagram"], [/(^|\.)(facebook\.com|fb\.com|fb\.me)$/, "facebook"], [/(^|\.)(whatsapp\.com|wa\.me)$/, "whatsapp"],
  [/(^|\.)tiktok\.com$/, "tiktok"], [/(^|\.)(youtube\.com|youtu\.be)$/, "youtube"], [/(^|\.)(linkedin\.com|lnkd\.in)$/, "linkedin"],
  [/^(t\.co|x\.com|twitter\.com)$/, "x"], [/(^|\.)(chatgpt\.com|openai\.com|perplexity\.ai|claude\.ai)$|^(gemini|copilot)\./, "asisten-ai"],
];
const clean = (v, max = 80) => String(v ?? "").trim().toLowerCase().replace(/\s+/g, "-").slice(0, max);

/** Asal kunjungan dari query (UTM/iklan) lalu perujuk. null = perpindahan di dalam situs sendiri. */
export function classifySource(search = "", referrer = "", host = "") {
  const q = new URLSearchParams(search);
  let refHost = "";
  try { refHost = referrer ? new URL(referrer).hostname.toLowerCase() : ""; } catch (_) { /* perujuk rusak */ }
  const named = HOSTS.find(([re]) => refHost.match(re));
  const utm = clean(q.get("utm_source"), 60).replace(/[^a-z0-9._-]/g, "");
  if (utm || q.get("utm_campaign")) {
    return { source: ALIAS[utm] || utm || (named ? named[1] : "lainnya"), medium: clean(q.get("utm_medium"), 60), campaign: clean(q.get("utm_campaign")), content: clean(q.get("utm_content")) };
  }
  if (q.get("gclid")) return { source: "google", medium: "iklan" };
  if (named) return { source: named[1] };
  if (q.get("fbclid")) return { source: "facebook" };
  if (!refHost) return { source: "langsung" };
  if (refHost === host) return null;
  return { source: refHost.replace(/^www\./, "").slice(0, 60) };
}

/** Alamat ringkas & seragam: "/", "/article/<slug>", "/kalkulator-pajak", "/jasa". Kata pencarian tidak ikut dicatat. */
export function cleanPath(pathname, search = "", root = "/") {
  let p = pathname.startsWith(root) ? pathname.slice(root.length) : pathname.replace(/^\//, "");
  p = p.replace(/\.html$/, "").replace(/(^|\/)index$/, "").replace(/\/+$/, "");
  const slug = new URLSearchParams(search).get("slug");
  if (["article", "category", "page"].includes(p) && /^[a-z0-9-]{1,150}$/.test(slug || "")) p += "/" + slug;
  return "/" + p;
}

export const deviceOf = (width, touch) => (width < 700 ? "mobile" : touch && width < 1200 ? "tablet" : "desktop");

/** Posisi tautan WhatsApp di situs utama. */
export function placeOf(el) {
  if (el.closest("footer, .site-footer")) return "Footer";
  if (el.closest("[data-rail-root]")) return "Panel samping";
  if (el.closest("header, .site-header")) return "Header";
  return "Isi halaman";
}

const uuid = () => (crypto.randomUUID ? crypto.randomUUID()
  : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16)));

let ctx = null;
const last = new Map();

function allowed() {
  if (localStorage.getItem(FORCE_KEY)) return true;
  if (localStorage.getItem(OPT_OUT_KEY)) return false;
  if (location.hostname !== new URL(SITE.url).hostname) return false;       // lokal/pratinjau tidak dihitung
  return !navigator.webdriver && !/bot|crawl|spider|slurp|headless|lighthouse|preview/i.test(navigator.userAgent);
}

/** Sesi berakhir setelah 30 menit diam atau saat datang lagi dari kampanye/situs lain. */
function readSession() {
  const now = Date.now();
  const src = classifySource(location.search, document.referrer, location.hostname);
  let s = null;
  try { s = JSON.parse(localStorage.getItem("lp_ses") || "null"); } catch (_) { /* rusak: buat baru */ }
  const alive = s && s.id && now - s.t < SESSION_MS;
  const arrived = src && src.source !== "langsung" && (!s || src.source !== s.src?.source || (src.campaign || "") !== (s.src?.campaign || ""));
  if (!alive || arrived) s = { id: uuid(), src: src || { source: "langsung" } };
  s.t = now;
  localStorage.setItem("lp_ses", JSON.stringify(s));
  return s;
}

/** Catat satu kejadian. Klik ganda yang sama dalam 2 detik dihitung sekali. */
export function track(kind, { label, item, amount } = {}) {
  if (!ctx) return;
  try {
    const key = [kind, label, item].join("|"), now = Date.now();
    if (kind !== "view" && now - (last.get(key) || 0) < 2000) return;
    last.set(key, now);
    const s = readSession();
    fetch(`${SUPABASE.url}/rest/v1/rpc/log_event`, {
      method: "POST", keepalive: true,
      headers: { "content-type": "application/json", apikey: SUPABASE.anonKey },
      body: JSON.stringify({ e: { kind, label, item, amount, site: ctx.site, path: ctx.path, device: ctx.device, visitor: ctx.visitor, session: s.id, ...s.src } }),
    }).catch(() => {});
  } catch (_) { /* statistik tidak boleh mengganggu halaman */ }
}

function onClick(e) {
  const a = e.target.closest?.("a[href]");
  if (!a) return;
  let url;
  try { url = new URL(a.href, location.href); } catch (_) { return; }
  if (a.matches(".ads__frame")) track("banner", { item: a.querySelector("img")?.alt || a.getAttribute("href") });
  if (url.hostname === "wa.me" && url.pathname === WA_PATH && ctx.site === "main") track("wa", { label: placeOf(a) });   // halaman jasa mencatat sendiri, lengkap dengan layanannya
  if (SITE.social.some((s) => new URL(s.url).pathname === url.pathname.replace(/\/$/, "") && url.hostname.endsWith(new URL(s.url).hostname))) {
    track("social", { item: SITE.social.find((s) => url.hostname.endsWith(new URL(s.url).hostname)).id });
  }
}

/** Mulai mencatat halaman ini. Aman dipanggil lebih dari sekali. */
export function startTracking(site = "main") {
  if (ctx) return;
  try {
    if (!allowed()) return;
    let visitor = localStorage.getItem("lp_vid");
    if (!visitor) localStorage.setItem("lp_vid", (visitor = uuid()));
    const path = document.querySelector(".notfound__code") ? "/404" : cleanPath(location.pathname, location.search, new URL("../", import.meta.url).pathname);
    ctx = { site, visitor, path, device: deviceOf(Math.min(screen.width, innerWidth), navigator.maxTouchPoints > 0) };
    track("view");
    document.addEventListener("click", onClick, true);
    if (path.startsWith("/kalkulator-")) {
      document.querySelector("main")?.addEventListener("input", () => track("tool"), { once: true });
    }
  } catch (_) { ctx = null; }
}
