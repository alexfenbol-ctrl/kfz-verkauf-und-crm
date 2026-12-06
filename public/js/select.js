// Dropdowns im Stil von shadcn/Radix Select: Button + verstecktes <select> + Popup-Liste
import { $, $$ } from './util.js';
import { tr, onLang } from './i18n.js';

const CHECK = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-check h-4 w-4"><path d="M20 6 9 17l-5-5"></path></svg>';
const LIST = 'relative z-50 max-h-96 min-w-[8rem] overflow-hidden rounded-md border bg-popover text-popover-foreground shadow-md animate-in fade-in-0 zoom-in-95 slide-in-from-top-2 translate-y-1';
const ITEM = 'relative flex w-full cursor-default select-none items-center rounded-sm py-1.5 pl-8 pr-2 text-sm outline-none focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50';
let open = null;   // { trigger, wrap }

export function closeSelect() {
  if (!open) return;
  open.trigger.setAttribute('aria-expanded', 'false'); open.trigger.dataset.state = 'closed';
  open.wrap.remove(); open = null;
}
function position(trigger, wrap, vp) {
  const r = trigger.getBoundingClientRect(), below = innerHeight - r.bottom - 12, above = r.top - 12;
  const h = Math.min(vp.scrollHeight + 10, 384), down = below >= h || below >= above;
  vp.style.maxHeight = Math.min(h, down ? below : above) - 10 + 'px';
  wrap.style.minWidth = r.width + 'px'; wrap.style.left = r.left + 'px';
  wrap.style.top = (down ? r.bottom + 4 : r.top - wrap.offsetHeight - 4) + 'px';
}
function openSelect(trigger, sel) {
  if (open && open.trigger === trigger) return closeSelect();
  closeSelect();
  const wrap = document.createElement('div'); wrap.style.cssText = 'position:fixed;z-index:50;left:0;top:0';
  const list = document.createElement('div'); list.setAttribute('role', 'listbox'); list.className = LIST; list.dataset.state = 'open'; list.dataset.side = 'bottom';
  const vp = document.createElement('div'); vp.className = 'p-1';
  vp.style.overflowY = 'auto';
  for (const o of sel.options) {
    const it = document.createElement('div'); it.setAttribute('role', 'option'); it.tabIndex = -1; it.className = ITEM; it.dataset.value = o.value;
    const on = o.value === sel.value && sel.dataset.set === '1';
    it.setAttribute('aria-selected', String(on)); if (on) it.dataset.state = 'checked';
    it.innerHTML = `<span class="absolute left-2 flex h-3.5 w-3.5 items-center justify-center">${on ? CHECK : ''}</span><span></span>`;
    it.lastChild.textContent = o.textContent;
    it.addEventListener('mouseenter', () => it.focus());
    it.addEventListener('click', () => { choose(sel, trigger, o.value); closeSelect(); trigger.focus(); });
    vp.appendChild(it);
  }
  list.appendChild(vp); wrap.appendChild(list); document.body.appendChild(wrap);
  trigger.setAttribute('aria-expanded', 'true'); trigger.dataset.state = 'open';
  open = { trigger, wrap }; position(trigger, wrap, vp);
  (vp.querySelector('[aria-selected=true]') || vp.firstChild).focus();
  list.addEventListener('keydown', e => {
    const items = [...vp.children], i = items.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); items[Math.min(i + 1, items.length - 1)].focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); items[Math.max(i - 1, 0)].focus(); }
    else if (e.key === 'Home') { e.preventDefault(); items[0].focus(); }
    else if (e.key === 'End') { e.preventDefault(); items.at(-1).focus(); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); document.activeElement.click(); }
    else if (e.key === 'Escape') { e.preventDefault(); closeSelect(); trigger.focus(); }
    else if (e.key === 'Tab') closeSelect();
  });
}
function choose(sel, trigger, value) {
  sel.value = value; sel.dataset.set = '1';
  sel.dispatchEvent(new Event('change', { bubbles: true }));
  sync(sel, trigger);
}
function sync(sel, trigger) {
  const span = trigger.querySelector('span');
  if (sel.dataset.set === '1') {
    span.removeAttribute('data-t'); trigger.removeAttribute('data-placeholder');
    span.textContent = sel.selectedOptions[0].textContent;
  }
}
export function initSelects() {
  const pairs = $$('select[name]').map(sel => [sel, sel.parentElement.querySelector('button[role=combobox]')]).filter(p => p[1]);
  for (const [sel, trigger] of pairs) {
    sel.selectedIndex = -1; sel.value = '';
    trigger.addEventListener('click', () => openSelect(trigger, sel));
    trigger.addEventListener('keydown', e => { if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); openSelect(trigger, sel); } });
  }
  document.addEventListener('mousedown', e => { if (open && !open.wrap.contains(e.target) && !open.trigger.contains(e.target)) closeSelect(); });
  addEventListener('resize', closeSelect); addEventListener('scroll', e => { if (open && !open.wrap.contains(e.target)) closeSelect(); }, true);
  onLang(() => { closeSelect(); for (const [sel, trigger] of pairs) sync(sel, trigger); });
}
