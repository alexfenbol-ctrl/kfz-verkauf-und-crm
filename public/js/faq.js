// Akkordeon: immer nur ein Eintrag offen, mit Höhen-Animation
import { $$ } from './util.js';
export function initFaq() {
  const btns = $$('[data-faq]');
  const set = (btn, open) => {
    const item = btn.closest('[data-state]'), panel = document.getElementById(btn.getAttribute('aria-controls'));
    btn.setAttribute('aria-expanded', String(open)); btn.dataset.state = open ? 'open' : 'closed';
    item.dataset.state = open ? 'open' : 'closed'; panel.dataset.state = open ? 'open' : 'closed';
    if (open) { panel.hidden = false; panel.style.setProperty('--radix-accordion-content-height', panel.scrollHeight + 'px'); }
    else { panel.style.setProperty('--radix-accordion-content-height', panel.scrollHeight + 'px'); panel.addEventListener('animationend', function f() { if (panel.dataset.state === 'closed') panel.hidden = true; panel.removeEventListener('animationend', f); }); }
  };
  for (const b of btns) b.addEventListener('click', () => {
    const was = b.getAttribute('aria-expanded') === 'true';
    btns.forEach(x => x !== b && x.getAttribute('aria-expanded') === 'true' && set(x, false));
    set(b, !was);
  });
}
