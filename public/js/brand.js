// Markenwahl: Suchfeld mit Liste (wie im Original)
import { $, $$ } from './util.js';
import { BRANDS } from './config.js';
import { tr, onLang } from './i18n.js';

const BTN = 'w-full text-left px-3 py-2 text-sm hover:bg-amber-50 transition-colors text-gray-700';
const PANEL = 'absolute z-50 top-full left-0 right-0 mt-1 bg-white border border-gray-200 rounded-lg shadow-xl max-h-64 overflow-hidden';
const INPUT = 'flex w-full rounded-md border px-3 py-2 ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm bg-gray-50 border-gray-200 text-sm h-9';

export function initBrand() {
  const box = $('[data-brand]'); if (!box) return () => '';
  const rel = $('.relative', box), trigger = $('[role=button]', rel), label = $('span', trigger);
  const hidden = document.createElement('input'); hidden.type = 'hidden'; hidden.name = 'brand'; box.appendChild(hidden);
  let panel = null, input = null, listEl = null;

  const fill = () => {
    const q = input.value.trim().toLowerCase();
    const hits = BRANDS.filter(b => b.toLowerCase().includes(q));
    listEl.innerHTML = '';
    if (!hits.length) { const p = document.createElement('div'); p.className = 'px-3 py-2 text-sm text-gray-500'; p.textContent = tr('Keine Marke gefunden'); listEl.appendChild(p); }
    for (const b of hits) { const x = document.createElement('button'); x.type = 'button'; x.className = BTN; x.textContent = b; listEl.appendChild(x); }
  };
  const close = () => { if (!panel) return; panel.remove(); panel = null; trigger.setAttribute('aria-expanded', 'false'); };
  const openPanel = () => {
    if (panel) return close();
    panel = document.createElement('div'); panel.className = PANEL;
    panel.innerHTML = `<div class="p-2 border-b border-gray-100"><input class="${INPUT}" autocomplete="off"></div><div class="overflow-y-auto max-h-48"></div>`;
    input = $('input', panel); listEl = $('.overflow-y-auto', panel);
    input.placeholder = tr('Marke eingeben...');
    rel.appendChild(panel); trigger.setAttribute('aria-expanded', 'true'); fill(); input.focus();
    input.addEventListener('input', fill);
    input.addEventListener('keydown', e => { if (e.key === 'Escape') { close(); trigger.focus(); } if (e.key === 'Enter') { e.preventDefault(); const f = $('button', listEl); if (f) f.click(); } });
    listEl.addEventListener('click', e => { const b = e.target.closest('button'); if (b) pick(b.textContent); });
  };
  const pick = v => {
    hidden.value = v; label.removeAttribute('data-t'); label.textContent = tr(v) === v ? v : tr(v);
    label.className = 'text-sm text-gray-900'; trigger.dataset.chosen = v; setError(false); close();
  };
  const setError = on => {
    const e = ['border-red-400', 'ring-2', 'ring-red-400', 'animate-[shake_0.4s_ease-in-out]'], n = ['border-gray-200', 'hover:border-gray-400'];
    if (on) { trigger.classList.remove(...n); trigger.classList.add(...e); } else { trigger.classList.remove(...e); trigger.classList.add(...n); }
  };
  trigger.addEventListener('click', openPanel);
  trigger.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openPanel(); } });
  document.addEventListener('mousedown', e => { if (panel && !rel.contains(e.target)) close(); });
  onLang(() => { if (input) { input.placeholder = tr('Marke eingeben...'); fill(); } });
  box.brand = { get value() { return hidden.value; }, setError, trigger };
  return box;
}
