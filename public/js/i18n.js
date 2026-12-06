// DE/EN: Das HTML ist deutsch; Übersetzungen kommen aus i18n.json (DE-Text -> EN-Text).
import { $, $$, store } from './util.js';
import { KEYS, WA_NUMBER, WA_MESSAGE } from './config.js';

const ACTIVE = 'rounded overflow-hidden transition-all duration-200 ring-2 ring-amber-400 scale-110 shadow-md'.split(' ');
const INACTIVE = 'rounded overflow-hidden transition-all duration-200 opacity-60 scale-95 hover:opacity-90 hover:scale-105'.split(' ');
export const state = { lang: store.get(KEYS.lang) === 'en' ? 'en' : 'de', map: null };
const listeners = [];
export const onLang = fn => listeners.push(fn);
/** übersetzt einen deutschen Text in die aktuelle Sprache */
export const tr = de => (state.lang === 'en' && state.map && state.map[de]) || de;

function apply() {
  const { lang } = state;
  document.documentElement.lang = lang;
  for (const el of $$('[data-t]')) { el.dataset.de ??= el.textContent.trim(); el.textContent = tr(el.dataset.de); }
  for (const el of $$('[data-tph]')) { el.dataset.de ??= el.placeholder; el.placeholder = tr(el.dataset.de); }
  for (const el of $$('[data-talt]')) { el.dataset.de ??= el.alt; el.alt = tr(el.dataset.de); }
  for (const o of $$('select option')) { o.dataset.de ??= o.textContent; o.textContent = tr(o.dataset.de); }
  const msg = encodeURIComponent(WA_MESSAGE[lang]);
  for (const a of $$('[data-wa]')) a.href = `https://wa.me/${WA_NUMBER}?text=${msg}`;
  for (const b of $$('[data-lang]')) {
    const on = b.dataset.lang === lang;
    b.setAttribute('aria-pressed', String(on));
    b.className = (on ? ACTIVE : INACTIVE).join(' ');
  }
  listeners.forEach(fn => fn(lang));
}

export async function initI18n() {
  for (const b of $$('[data-lang]')) b.addEventListener('click', async () => {
    state.lang = b.dataset.lang; store.set(KEYS.lang, state.lang);
    await load(); apply();
  });
  await load(); if (state.lang === 'en') apply(); else for (const b of $$('[data-lang]')) b.className = (b.dataset.lang === 'de' ? ACTIVE : INACTIVE).join(' ');
}
async function load() {
  if (state.lang !== 'en' || state.map) return;
  try { state.map = (await (await fetch('/i18n.json')).json()).map; }
  catch { state.map = {}; }
}
