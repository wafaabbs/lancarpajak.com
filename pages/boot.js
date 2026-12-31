// Inisialisasi bersama semua halaman publik: header, footer, alat baca, dan penanganan galat global.

import { mountHeader } from "../components/header.js";
import { mountFooter } from "../components/footer.js";
import { setHtml } from "../core/dom.js";
import { hydrateImages } from "../components/article-card.js";
import { mountRail } from "../components/rail.js";
import { initTooltips } from "../components/tooltip.js";
import { startTracking } from "../core/track.js";

let started = false;

export function bootChrome() {
  if (started) return;
  started = true;
  startTracking("main");
  mountHeader();      // tidak di-await: konten halaman tidak boleh menunggu menu
  mountFooter();
  mountRail();
  initTooltips();     // petunjuk data-tip untuk semua kalkulator & tool
}

/** Tampilkan markup aman ke elemen lalu pasang fallback gambar. */
export function render(el, content) {
  if (!el) return;
  setHtml(el, content);
  hydrateImages(el);
}

