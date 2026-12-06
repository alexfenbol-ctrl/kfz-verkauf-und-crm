// Cookie-Banner; Google Analytics wird erst nach Zustimmung geladen.
import { $ } from './util.js';
import { store, } from './util.js';
import { GA_ID, KEYS } from './config.js';
function loadGA() {
  if (window.gtag) return;
  window.dataLayer = window.dataLayer || [];
  window.gtag = function () { window.dataLayer.push(arguments); };
  window.gtag('js', new Date()); window.gtag('config', GA_ID, { anonymize_ip: true });
  const s = document.createElement('script'); s.async = true;
  s.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA_ID; document.head.appendChild(s);
}
export function initConsent() {
  const cc = $('#cc'); if (!cc) return;
  const choice = store.get(KEYS.consent);
  if (choice === 'yes') loadGA(); else if (choice === null) cc.hidden = false;
  $('#cc-yes').onclick = () => { store.set(KEYS.consent, 'yes'); cc.hidden = true; loadGA(); };
  $('#cc-no').onclick = () => { store.set(KEYS.consent, 'no'); cc.hidden = true; };
  document.addEventListener('click', e => { if (e.target.closest('#cc-open')) { e.preventDefault(); cc.hidden = false; } });
}
