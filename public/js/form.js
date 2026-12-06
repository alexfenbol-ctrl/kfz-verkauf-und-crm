// Dreistufiges Formular: Validierung, Fehlerzustand (roter Ring + Shake), Senden, Weiterleitung auf /danke/
import { $, $$, store } from './util.js';
import { LEADS_ENDPOINT, KEYS } from './config.js';
import { toast } from './toast.js';
import { tr } from './i18n.js';

const ERR = ['ring-2', 'ring-red-400', 'animate-[shake_0.4s_ease-in-out]'];
const MSG = {
  fill: 'Bitte füllen Sie alle markierten Felder aus.',
  fail: 'Es gab ein Problem beim Senden. Bitte versuchen Sie es erneut oder rufen Sie uns an.',
  busy: 'Wird gesendet...'
};
export function initForm(brandBox) {
  const form = $('#lead'); if (!form) return;
  const steps = $$('[data-step]', form); let cur = 0;
  const fields = step => $$('[data-k]', step);
  const val = k => (k === 'brand' ? brandBox.brand.value : ($('[name="' + k + '"]', form)?.value || '')).trim();
  const required = c => /\*\s*$/.test($('label', c).textContent);
  const wrapOf = c => $('div.rounded-md', c);
  const mark = (c, bad) => {
    if (c.dataset.k === 'brand') return brandBox.brand.setError(bad);
    const w = wrapOf(c); if (!w) return; bad ? w.classList.add(...ERR) : w.classList.remove(...ERR);
  };
  const ok = (k, v) => k === 'email' ? /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) : k === 'phone' ? v.replace(/\D/g, '').length >= 6 : v !== '';
  const validate = () => {
    let first = null;
    for (const c of fields(steps[cur])) {
      const k = c.dataset.k, bad = required(c) && !ok(k, val(k));
      mark(c, false); if (bad) { void c.offsetWidth; mark(c, true); first = first || c; }
    }
    if (first) { toast(tr(MSG.fill)); const f = $('input,button', first); f && f.focus({ preventScroll: true }); }
    return !first;
  };
  const show = i => {
    steps[cur].hidden = true; cur = i; steps[cur].hidden = false;
    $('#ankauf-formular').scrollIntoView({ block: 'start', behavior: 'smooth' });
  };
  form.addEventListener('click', e => {
    if (e.target.closest('[data-next]') && validate()) show(cur + 1);
    else if (e.target.closest('[data-prev]')) show(cur - 1);
  });
  form.addEventListener('input', e => { const c = e.target.closest('[data-k]'); if (c) mark(c, false); });
  form.addEventListener('change', e => { const c = e.target.closest('[data-k]'); if (c) mark(c, false); });
  form.addEventListener('keydown', e => {
    if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.type !== 'hidden' && cur < steps.length - 1) { e.preventDefault(); $('[data-next]', steps[cur]).click(); }
  });
  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (form.elements.website.value || !validate()) return;
    const zustand = [['Kraftstoff', 'fuel'], ['Getriebe', 'transmission'], ['TÜV', 'tuev'], ['Serviceheft', 'serviceBook'], ['Unfall', 'accident'], ['Optische Mängel', 'cosmeticDefects']]
      .filter(([, k]) => val(k)).map(([l, k]) => `${l}: ${val(k)}`).join(' | ');
    const nachricht = [val('sellTime') && `Verkaufszeitraum: ${val('sellTime')}`, val('desiredPrice') && `Wunschpreis: ${val('desiredPrice')}€`, val('city') && `Stadt/PLZ: ${val('city')}`].filter(Boolean).join(' | ');
    const payload = { name: val('name'), phone: val('phone'), email: val('email'), marke: val('brand'), modell: val('model'), baujahr: val('year'), kilometerstand: val('mileage'), zustand, nachricht, status: 'Neu' };
    const btn = $('#submit'), label = btn.textContent;
    btn.disabled = true; btn.textContent = tr(MSG.busy);
    try {
      const r = await fetch(LEADS_ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      store.sset(KEYS.lead, '1'); window.gtag && window.gtag('event', 'generate_lead');
      location.href = '/danke/';
    } catch (err) {
      console.error('Lead submit failed', err);
      toast(tr(MSG.fail)); btn.disabled = false; btn.textContent = label;
    }
  });
}
