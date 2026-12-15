// Bottom-sheet pickers used across Money: one list with icons, a check on what's chosen, grouped, with an "All …" row.
// Single choice closes on tap; multiple choice has Select all / Clear and an Apply button.
import { sheet, esc } from '../ui.js';
import { icon } from '../icons.js';

/** items: [{ group: 'Bank accounts' } | { value, label, icon, note }]. value: current value (single) or a Set / null for all (multi). */
export function pickSheet(title, items, { multi = false, value = '', allLabel = 'All', allIcon = '', onPick, sub = '' } = {}) {
  const opts = items.filter(x => !x.group), sel = multi ? new Set(value ? [...value] : opts.map(o => o.value)) : null;
  const row = (o, on) => `<button type="button" class="pk-row ps-row ${on ? 'on' : ''}" data-v="${esc(o.value)}">${o.icon ? `<span class="ps-ic">${o.icon}</span>` : ''}
    <span class="pk-t"><b>${esc(o.label)}</b>${o.note ? `<span>${esc(o.note)}</span>` : ''}</span>${multi ? '<span class="ps-box"></span>' : `<span class="ps-check">${on ? icon('check', 'icon-svg i16') : ''}</span>`}</button>`;
  const body = () => {
    let html = '', open = false;
    const close = () => { if (open) { html += '</div>'; open = false; } };
    for (const x of items) {
      if (x.group) { close(); html += `<p class="pk-h">${esc(x.group)}</p><div class="pk-card">`; open = true; continue; }
      if (!open) { html += '<div class="pk-card">'; open = true; }
      html += row(x, multi ? sel.has(x.value) : String(value) === String(x.value));
    }
    close(); return html;
  };
  sheet(title, `<div class="ps">${multi ? `<div class="ps-top"><span class="xs muted" id="ps-n"></span><span class="row" style="gap:.25rem"><button type="button" class="link xs" data-psall>Select all</button><button type="button" class="link xs" data-psnone>Clear</button></span></div>`
      : `<div class="pk-card" style="margin-bottom:.25rem">${row({ value: '', label: allLabel, icon: allIcon }, value === '' || value === 'All' || value == null)}</div>`}
    <div id="ps-list">${body()}</div>
    ${multi ? '<div class="pk-foot"><button type="button" class="btn grow" data-psok>Apply</button></div>' : ''}</div>`, { sub, onMount(el, close) {
    const count = () => { if (!multi) return; el.querySelector('#ps-n').textContent = sel.size === opts.length ? `All ${opts.length} selected` : `${sel.size} of ${opts.length} selected`; el.querySelector('[data-psok]').disabled = !sel.size; };
    const paint = () => el.querySelectorAll('.ps-row').forEach(r => r.classList.toggle('on', sel.has(r.dataset.v)));
    count();
    el.addEventListener('click', e => {
      if (e.target.closest('[data-psall]')) { opts.forEach(o => sel.add(o.value)); paint(); return count(); }
      if (e.target.closest('[data-psnone]')) { sel.clear(); paint(); return count(); }
      if (e.target.closest('[data-psok]')) { close(); return onPick?.(sel.size === opts.length ? null : new Set(sel)); }
      const r = e.target.closest('.ps-row'); if (!r) return;
      if (!multi) { close(); return onPick?.(r.dataset.v); }
      sel.has(r.dataset.v) ? sel.delete(r.dataset.v) : sel.add(r.dataset.v); r.classList.toggle('on'); count();
    });
  } });
}
