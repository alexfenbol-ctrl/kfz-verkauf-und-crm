import { $ } from './util.js';
import { initConsent } from './consent.js';
import { initI18n } from './i18n.js';
import { initSelects } from './select.js';
import { initBrand } from './brand.js';
import { initFaq } from './faq.js';
import { initForm } from './form.js';

const yr = $('#yr'); if (yr) yr.textContent = new Date().getFullYear();
initConsent();
if ($('#lead')) { initSelects(); const b = initBrand(); initFaq(); initForm(b); }
initI18n();
