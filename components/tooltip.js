// Tooltip petunjuk bersama untuk SEMUA kalkulator & tool (dan tool yang dibuat nanti).
// Cara pakai di markup: elemen apa pun dengan atribut data-tip="teks penjelasan awam".
//   ${tip("Penjelasan...")}            -> ikon (i) kecil yang bisa difokus
//   ${term("DPP", "Penjelasan...")}    -> istilah bergaris titik-titik
// Perilaku:
// - Mouse: muncul sendiri setelah kursor diam di atasnya (SHOW_DELAY), tanpa klik; hilang saat kursor pergi.
// - Keyboard: muncul saat elemen difokus (Tab), hilang saat blur atau Escape.
// - Sentuh (HP): ketuk untuk menampilkan, ketuk di luar untuk menutup.
// Satu elemen tooltip dipakai ulang; isi ditulis via textContent (aman dari HTML injection).
// initTooltips() dipanggil otomatis oleh bootChrome() untuk semua halaman publik.

import { html } from "../core/dom.js";

const SHOW_DELAY = 350;
const HIDE_DELAY = 120;
let box, current = null, showTimer = 0, hideTimer = 0, started = false, seq = 0;

/** Ikon (i) bertooltip, untuk diletakkan setelah label. */
export const tip = (text, label = "Penjelasan") =>
  html`<span class="tip" tabindex="0" role="button" data-tip="${text}" aria-label="${label}: ${text}"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="M12 11v6M12 7.5v.01"/></svg></span>`;

/** Istilah bergaris titik-titik yang menampilkan penjelasan saat disorot. */
export const term = (word, text) => html`<span class="tip-term" tabindex="0" data-tip="${text}">${word}</span>`;

function ensureBox() {
  if (box) return box;
  box = document.createElement("div");
  box.className = "tooltip";
  box.id = "lp-tooltip";
  box.setAttribute("role", "tooltip");
  box.hidden = true;
  box.addEventListener("pointerenter", () => clearTimeout(hideTimer));
  box.addEventListener("pointerleave", () => scheduleHide());
  document.body.appendChild(box);
  return box;
}

function place(el) {
  const r = el.getBoundingClientRect();
  const b = box.getBoundingClientRect();
  const gap = 10, margin = 8;
  let top = r.top - b.height - gap, below = false;
  if (top < margin) { top = r.bottom + gap; below = true; }
  let left = r.left + r.width / 2 - b.width / 2;
  left = Math.max(margin, Math.min(left, document.documentElement.clientWidth - b.width - margin));
  const arrow = Math.max(12, Math.min(r.left + r.width / 2 - left, b.width - 12));
  box.style.top = `${Math.round(top + scrollY)}px`;
  box.style.left = `${Math.round(left + scrollX)}px`;
  box.style.setProperty("--tip-arrow", `${Math.round(arrow)}px`);
  box.classList.toggle("tooltip--below", below);
}

export function showTip(el) {
  const text = el?.getAttribute("data-tip");
  if (!text) return;
  clearTimeout(hideTimer); clearTimeout(showTimer);
  ensureBox();
  if (current && current !== el) current.removeAttribute("aria-describedby");
  current = el;
  box.textContent = text;
  box.hidden = false;
  box.classList.remove("is-in");
  place(el);
  el.setAttribute("aria-describedby", box.id);
  requestAnimationFrame(() => box.classList.add("is-in"));
}

export function hideTip() {
  clearTimeout(showTimer); clearTimeout(hideTimer);
  if (!box || box.hidden) return;
  box.hidden = true;
  box.classList.remove("is-in");
  current?.removeAttribute("aria-describedby");
  current = null;
}

function scheduleHide() { clearTimeout(hideTimer); hideTimer = setTimeout(hideTip, HIDE_DELAY); }
const target = (e) => e.target instanceof Element ? e.target.closest("[data-tip]") : null;

export function initTooltips() {
  if (started || typeof document === "undefined") return;
  started = true;
  document.addEventListener("pointerover", (e) => {
    if (e.pointerType === "touch") return;
    const el = target(e);
    if (!el) return;
    if (el === current) { clearTimeout(hideTimer); return; }
    clearTimeout(showTimer);
    const id = ++seq;
    showTimer = setTimeout(() => { if (id === seq) showTip(el); }, current ? 60 : SHOW_DELAY);
  });
  document.addEventListener("pointerout", (e) => {
    if (e.pointerType === "touch") return;
    const el = target(e);
    if (!el || (e.relatedTarget instanceof Node && el.contains(e.relatedTarget))) return;
    clearTimeout(showTimer); seq++;
    if (el === current) scheduleHide();
  });
  document.addEventListener("focusin", (e) => { const el = target(e); if (el) showTip(el); });
  document.addEventListener("focusout", (e) => { if (target(e) === current) scheduleHide(); });
  // Sentuh: ketuk ikon/istilah untuk membuka; ketuk di luar menutup.
  document.addEventListener("click", (e) => {
    const el = target(e);
    if (el && (el.classList.contains("tip") || el.classList.contains("tip-term"))) {
      e.preventDefault();
      current === el && !box?.hidden ? hideTip() : showTip(el);
      return;
    }
    if (!(e.target instanceof Node && box?.contains(e.target))) hideTip();
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") hideTip(); });
  addEventListener("scroll", () => { if (current && !box.hidden) place(current); }, { passive: true });
  addEventListener("resize", hideTip);
  // Bila elemen pemicu hilang dari DOM (mis. formulir dirender ulang), tutup tooltip.
  new MutationObserver(() => { if (current && !current.isConnected) hideTip(); }).observe(document.body, { childList: true, subtree: true });
}
