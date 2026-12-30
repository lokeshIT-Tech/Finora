import { nav, setLayer, replaceRoute } from '../nav.js';
// Money: Transactions · Budget · Insights · Recurring
import * as S from '../store.js';
import * as C from '../calc.js';
import * as SE from '../sipengine.js';
import * as SCH from '../schedule.js';
import { inr, pct, esc, niceDate, monthLabel, sheet, options, formData, toast, confirmBox, bar, barChart, PALETTE, patchRender } from '../ui.js';
import { openTxForm, pickCategory } from './txform.js';
import { icon } from '../icons.js';
import { menu, checklist } from '../ui.js';
import { catEmoji, ACC_EMOJI } from '../cats.js';
import { catBadge, catStyle, lucide, accGlyph } from '../caticons.js';
import { exportCsv } from './accounts.js';
import { pickSheet } from './pickers.js';

const state = { type: 'All', month: null, q: '', bMonth: null, period: 'Month', from: '', to: '' };

export function subnav(active) {
  if (active === 'recurring') active = 'settings';
  const tabs = [['', 'Transactions'], ['budget', 'Budget'], ['insights', 'Insights'], ['settings', 'Settings']];
  return `<nav class="subnav">${tabs.map(([k, l]) => `<a href="#/money${k ? '/' + k : ''}" class="${k === active ? 'on' : ''}">${l}</a>`).join('')}</nav>`;
}

export function render(root, { sub, query }) {
  if (!sub && query?.get('noacc')) { tstate.noacc = true; tstate.period = 'all'; state.type = 'All'; replaceRoute('#/money'); }
  if (!sub && query?.get('category')) {   // deep link from Budget / Insights: #/money?type=Expense&category=X&from=..&to=..
    state.type = query.get('type') || 'All'; const cn = query.get('category');
    tstate.cat = new Set(state.type === 'Income' ? ['i|' + cn] : state.type === 'Expense' ? ['e|' + cn] : ['e|' + cn, 'i|' + cn]);
    if (query.get('from')) { tstate.period = 'custom'; tstate.from = query.get('from'); tstate.to = query.get('to') || C.today(); }
    replaceRoute('#/money');
  }
  if (sub === 'settings') return import('./more.js').then(m => m.renderMoneySettings(root));
  ({ '': transactions, budget, insights, recurring })[sub || '']?.(root);
}

// ── Review & generate due recurring entries ─────────────────────────
export function dueBanner() {
  const due = C.pendingRecurring().filter(d => !SE.isAuto(d.r));
  return due.length ? `<div class="banner-due"><span class="row" style="gap:.375rem">${lucide('calendar-clock', 'icon-svg i14')} ${due.length} recurring entr${due.length > 1 ? 'ies' : 'y'} pending</span><button class="btn small" data-review>Review &amp; generate</button></div>` : '';
}
export function reviewRecurring() {
  const due = C.pendingRecurring().filter(d => !SE.isAuto(d.r)).sort((a, b) => a.date.localeCompare(b.date));
  if (!due.length) return toast('Nothing due');
  const acc = id => S.get('Accounts', id)?.name || '';
  sheet('Review & generate', `<p class="hint">Untick anything you didn't pay. Change an amount for this time only.</p>
    <form id="rv"><ul class="list">${due.map((d, i) => `<li><label class="check"><input type="checkbox" name="on${i}" checked></label>
      <div class="grow"><b>${esc(d.r.description)}</b><span class="muted small">${niceDate(d.date)} · ${esc(d.r.category)}${d.r.account_id ? ' · ' + esc(acc(d.r.account_id)) : ''}</span></div>
      <input class="amt" name="amt${i}" type="number" step="any" value="${d.r.amount}" aria-label="Amount"></li>`).join('')}</ul>
    <button class="btn full">Create entries</button></form>`, { onMount(el, close) {
    el.querySelector('#rv').onsubmit = e => {
      e.preventDefault();
      const f = e.target; let n = 0; const last = {};
      due.forEach((d, i) => {
        last[d.r.id] = d.date > (last[d.r.id] || '') ? d.date : last[d.r.id];
        if (!f[`on${i}`].checked) return;
        const amt = Number(f[`amt${i}`].value) || 0;
        S.add('Transactions', { date: d.date, type: d.r.type, category: d.r.category, description: d.r.description, amount: amt, account_id: d.r.account_id,
          source: 'Recurring', recurring_id: d.r.id, notes: d.r.notes || '', tags: [d.r.tags, d.r.asset_id ? `asset:${d.r.asset_id} order` : ''].filter(Boolean).join(' ') });
        // PPF, EPF, NPS, RD, FD… (no price to buy units at): the payment raises the holding's value.
        if (SE.isInvest(d.r)) { const a = S.get('Assets', d.r.asset_id); S.update('Assets', a.id, { invested: (Number(a.invested) || 0) + amt, current_value: (Number(a.current_value) || 0) + amt }); }
        n++;
      });
      for (const [id, date] of Object.entries(last)) S.update('Recurring', id, { last_generated: date });
      close(); toast(`${n} entr${n === 1 ? 'y' : 'ies'} added`);
    };
  } });
}

// ── Transactions ────────────────────────────────────────────────────
window.addEventListener('mm:route', () => { if (!/money/.test(location.pathname + location.hash)) tstate.cat = new Set(); });   // leaving Money: next visit starts with all categories
const tstate = { acc: 'All', cat: new Set(), period: 'month', from: '', to: '', sort: 'new', min: '', max: '', sel: new Set(), search: false };
function txRange() {
  const t = C.today();
  if (tstate.period === 'month') return C.monthRange(state.month);
  if (tstate.period === 'last30') { const d = new Date(t); d.setDate(d.getDate() - 29); return [d.toISOString().slice(0, 10), t]; }
  if (tstate.period === '12m') { const d = new Date(t); d.setFullYear(d.getFullYear() - 1); d.setDate(d.getDate() + 1); return [d.toISOString().slice(0, 10), t]; }
  if (tstate.period === 'ytd') return [t.slice(0, 4) + '-01-01', t];
  if (tstate.period === '3m') return [C.monthRange(C.addMonths(C.ym(), -2))[0], t];
  if (tstate.period === 'custom') return [tstate.from || '0000-01-01', tstate.to || '9999-12-31'];
  return ['0000-01-01', '9999-12-31'];
}
/** Insights period: same look as the Transactions picker. */
function insPeriodSheet(root) {
  const ym = C.ym(), cur = state.period, years = [0, 1].map(k => String(Number(ym.slice(0, 4)) - k));
  const quick = [['Month', 'This month'], ['Last Mo', 'Last month'], ['12M', 'Last 12 months'], ['YTD', 'This year']];
  const mon = m => new Date(m + '-01T00:00:00').toLocaleDateString('en-IN', { month: 'short' });
  sheet('Insights for', `<div class="per"><p class="pk-h" style="margin-top:0">Quick picks</p><div class="per-chips">${quick.map(([k, l]) => `<button type="button" class="per-chip ${cur === k ? 'on' : ''}" data-pk="${k}">${l}</button>`).join('')}</div>
    ${years.map(y => `<p class="pk-h">${y}</p><div class="per-months">${Array.from({ length: 12 }, (_, i) => `${y}-${String(i + 1).padStart(2, '0')}`).map(m => `<button type="button" class="per-m ${cur === 'M:' + m || (cur === 'Month' && m === ym) ? 'on' : ''}" data-pk="${m === ym ? 'Month' : 'M:' + m}" ${m > ym ? 'disabled' : ''}>${mon(m)}</button>`).join('')}</div>`).join('')}
    ${customBlock(state.from || C.monthStart(C.ym()), state.to || C.today(), cur === 'Custom')}</div>`, { onMount(el, close) {
    bindCustom(el, close, (f, t) => { state.from = f; state.to = t; state.period = 'Custom'; insights(root); });
    el.onclick = e => { const k = e.target.closest('[data-pk]')?.dataset.pk; if (!k) return; close(); state.period = k; insights(root); };
  } });
}
/** Period picker: quick ranges as chips, then every month of the last two years, then a custom range. */
function periodSheet(root) {
  const cur = tstate.period === 'month' ? 'm:' + state.month : tstate.period, ym = C.ym();
  const quick = [['m:' + ym, 'This month'], ['m:' + C.addMonths(ym, -1), 'Last month'], ['3m', 'Last 3 months'], ['last30', 'Last 30 days'], ['12m', 'Last 12 months'], ['ytd', 'This year'], ['all', 'All time']];
  const years = [0, 1].map(k => String(Number(ym.slice(0, 4)) - k));
  const mon = m => new Date(m + '-01T00:00:00').toLocaleDateString('en-IN', { month: 'short' });
  const done = (f, t) => { tstate.from = f; tstate.to = t; tstate.period = 'custom'; transactions(root); };
  sheet('Show transactions for', `<div class="per">
    <p class="pk-h" style="margin-top:0">Quick picks</p><div class="per-chips">${quick.map(([k, l]) => `<button type="button" class="per-chip ${cur === k ? 'on' : ''}" data-pk="${k}">${l}</button>`).join('')}</div>
    ${years.map(y => `<p class="pk-h">${y}</p><div class="per-months">${Array.from({ length: 12 }, (_, i) => `${y}-${String(i + 1).padStart(2, '0')}`).map(m => `<button type="button" class="per-m ${cur === 'm:' + m ? 'on' : ''}" data-pk="m:${m}" ${m > ym ? 'disabled' : ''}>${mon(m)}</button>`).join('')}</div>`).join('')}
    ${customBlock(tstate.from || C.monthStart(C.ym()), tstate.to || C.today(), tstate.period === 'custom')}
    <p class="hint" style="margin:.75rem 0 0">Tip: with a month selected, ‹ and › step to the previous or next month.</p></div>`, { onMount(el, close) {
    bindCustom(el, close, done);
    el.onclick = e => { const k = e.target.closest('[data-pk]')?.dataset.pk; if (!k) return; close();
      if (k.startsWith('m:')) { tstate.period = 'month'; state.month = k.slice(2); } else tstate.period = k;
      transactions(root); };
  } });
}
/** Account filter: 'All', one id, or a Set of ids. */
const accSet = () => tstate.acc === 'All' ? null : typeof tstate.acc === 'string' ? new Set([tstate.acc]) : tstate.acc;
const accOk = t => { const s = accSet(); return !s || s.has(t.account_id) || s.has(t.to_account_id); };
const accLabel = () => { const s = accSet(); return !s ? 'All accounts' : s.size === 1 ? S.get('Accounts', [...s][0])?.name || 'Account' : `${s.size} accounts`; };
function txPeriodLabel() {
  if (tstate.period !== 'month') return { last30: 'Last 30 Days', '3m': 'Last 3 Months', '12m': 'Last 12 Months', ytd: 'Year to Date', all: 'All Time', custom: (() => { const f = tstate.from, t = tstate.to; if (f && t && f.slice(0, 7) === t.slice(0, 7) && f.endsWith('-01') && t >= C.monthRange(f.slice(0, 7))[1]) return monthLabel(f.slice(0, 7)); const d = x => x ? new Date(x).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '…'; return `${d(f)} – ${d(t)}`; })() }[tstate.period];
  const cur = C.ym();
  return state.month === cur ? 'This Month' : state.month === C.addMonths(cur, -1) ? 'Last Month' : new Date(state.month + '-01T00:00:00').toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
}
function filteredTx(ignoreType = false) {
  const [from, to] = txRange(), q = state.q.toLowerCase();
  const min = tstate.min === '' ? -Infinity : Number(tstate.min), max = tstate.max === '' ? Infinity : Number(tstate.max);
  const list = S.all('Transactions').filter(t => t.date >= from && t.date <= to)
    .filter(t => ignoreType || state.type === 'All' || t.type === state.type)
    .filter(accOk)
    .filter(t => !tstate.cat.size || tstate.cat.has((t.type === 'Income' ? 'i|' : 'e|') + C.categoryOf(t)))
    .filter(t => !tstate.noacc || (!t.account_id && t.type !== 'Transfer'))
    .filter(t => Number(t.amount) >= min && Number(t.amount) <= max)
    .filter(t => !q || `${t.description} ${C.categoryOf(t)} ${t.tags} ${t.notes} ${t.amount}`.toLowerCase().includes(q));
  const by = { new: (a, b) => (b.date + b.created_at).localeCompare(a.date + a.created_at), old: (a, b) => (a.date + a.created_at).localeCompare(b.date + b.created_at),
    big: (a, b) => b.amount - a.amount, small: (a, b) => a.amount - b.amount }[tstate.sort];
  return list.sort(by);
}

/** True when the selection bar was already on screen (so it doesn't slide in again on every tap). */
export const barStill = (k, n) => { const was = window.__bulk === k; window.__bulk = n ? k : ''; return was; };
const signed = t => t.type === 'Income' ? C.txINR(t) : t.type === 'Expense' ? -C.txINR(t) : 0;

function transactions(root) {
  state.month = state.month || C.ym();
  const txs = filteredTx();
  const [from, to] = txRange();
  // In / Out / Invested / Liability follow every filter (account, period, category, amount, search); the Expense / Income tabs only choose which rows are listed.
  const tot = C.totals(filteredTx(true).filter(t => !t.exclude_reports));   // left-out entries stay listed but are not added up, as in Insights and Budget
  const accName = id => S.get('Accounts', id)?.name || '';
  const accEmoji = id => { const a = S.get('Accounts', id); return a ? accGlyph(a, ACC_EMOJI[a.type]) : ''; };
  for (const id of [...tstate.sel]) if (!txs.some(t => t.id === id)) tstate.sel.delete(id);
  const selSum = txs.filter(t => tstate.sel.has(t.id)).reduce((s, t) => s + signed(t), 0);
  const filtersOn = !!tstate.cat.size || tstate.sort !== 'new' || tstate.min !== '' || tstate.max !== '';
  root.innerHTML = `
  <div class="row between" style="margin-top:.75rem"><div><h1 style="margin:0">Transactions</h1><p class="page-sub">${txs.length} entr${txs.length === 1 ? 'y' : 'ies'}</p></div>
    <div class="row"><button class="icon-btn" data-search aria-label="Search">${icon('search')}</button><button class="icon-btn" data-kebab aria-label="More options">${icon('more')}</button></div></div>
  ${tstate.search || state.q ? `<input class="search full-search" type="search" placeholder="Search description, category, tags, amount…" value="${esc(state.q)}" aria-label="Search">` : ''}
  ${subnav('')}${dueBanner()}
  <div class="seg">${['Expense', 'Income', 'Transfer', 'All'].map(x => `<button data-type="${x}" class="${state.type === x ? 'on' : ''}">${x}</button>`).join('')}</div>
  <div class="filter-row">
    <button class="pill-btn fr-acc ${tstate.acc !== 'All' ? 'on' : ''}" data-accpick aria-haspopup="dialog">${icon('money', 'icon-svg i14')}<span class="truncate">${esc(accLabel())}</span>${icon('chev', 'icon-svg i12')}</button>
    <div class="period ${tstate.period === 'month' ? '' : 'wide'}">${tstate.period === 'month' ? '<button data-m="-1" aria-label="Previous month">‹</button>' : ''}<button class="period-l" data-period aria-haspopup="dialog" aria-label="Choose period: ${esc(txPeriodLabel())}">${lucide('calendar', 'icon-svg i14')}<span class="truncate">${esc(txPeriodLabel())}</span>${icon('chev', 'icon-svg i12')}</button>${tstate.period === 'month' ? `<button data-m="1" ${state.month < C.ym() ? '' : 'disabled'} aria-label="Next month">›</button>` : ''}</div>
    <button class="icon-btn round ${filtersOn ? 'on' : ''}" data-filter aria-label="Sort and filter">${icon('sliders')}</button>
  </div>
  ${tstate.noacc ? `<div class="chip-wrap" style="margin-top:.625rem"><span class="chip on">No account <button class="mini" data-clrnoacc aria-label="Clear filter">${icon('x', 'icon-svg i12')}</button></span></div>` : ''}
  ${tstate.cat.size ? `<div class="chip-scroll" style="margin-top:.625rem">${[...tstate.cat].map(k => `<span class="chip on">${catBadge(k.slice(2), k[0] === 'i' ? 'Income' : 'Expense', 'sm')} ${esc(k.slice(2))} <button class="mini" data-clrcat="${esc(k)}" aria-label="Remove ${esc(k.slice(2))}">${icon('x', 'icon-svg i12')}</button></span>`).join('')}${tstate.cat.size > 1 ? `<button class="chip" data-clrcat="*">Clear all</button>` : ''}</div>` : ''}
  <section class="card grid3 tight" style="margin:.75rem 0"><div><span class="label">Income</span><p class="pos" style="font-weight:600">${inr(tot.income, { full: true })}</p></div>
    <div><span class="label">Expenses</span><p class="neg" style="font-weight:600">${inr(tot.spending, { full: true })}</p></div>
    <div><span class="label">${tot.income - tot.spending < 0 ? 'Overspent' : 'Saved'}</span><p class="${tot.income - tot.spending < 0 ? 'neg' : ''}" style="font-weight:600">${inr(Math.abs(tot.income - tot.spending), { full: true })}</p></div></section>
  ${tstate.sel.size ? `<div class="row between xs" style="margin:.25rem 0 .5rem"><span><b>${tstate.sel.size}</b> selected</span><button class="link xs" data-selall>${tstate.sel.size === txs.length ? 'Clear' : 'Select all'}</button></div>` : ''}
  ${txs.length ? `<section class="card p0">${txs.map(x => { const cat = C.categoryOf(x), on = tstate.sel.has(x.id);
    return `<div class="tx-row ${on ? 'sel' : ''}" data-tx="${x.id}"><input type="checkbox" class="tx-check" data-check="${x.id}" ${on ? 'checked' : ''} aria-label="Select">
      <div class="grow"><div class="truncate" style="font-weight:500">${esc(x.description || cat)}</div>
        <div class="chips-line"><span class="cat-chip ${x.type === 'Income' ? 'g' : x.type === 'Transfer' ? 'b' : 'a'}">${lucide(catStyle(cat, x.type)[0], 'icon-svg i12')} ${esc(x.type === 'Transfer' ? 'Transfer' : cat)}</span>
          <span class="acc-chip">${accEmoji(x.account_id)} ${esc(accName(x.account_id))}${x.type === 'Transfer' ? ' → ' + esc(accName(x.to_account_id)) : ''}</span>
          <span class="xs muted">${new Date(x.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}${x.source === 'Recurring' ? ` · ${lucide('calendar-clock', 'icon-svg i12')} recurring` : ''}${x.exclude_reports ? ' · not in reports' : ''}</span></div></div>
      <b class="${x.type === 'Income' ? 'pos' : x.type === 'Expense' ? 'neg' : ''}" style="white-space:nowrap">${x.type === 'Income' ? '+' : x.type === 'Expense' ? '−' : ''}${C.txLabel(x, inr)}</b></div>`; }).join('')}</section>`
    : `<section class="card center"><p class="muted">No transactions in this period.</p></section>`}
  ${tstate.sel.size ? `<div class="bulk-bar ${barStill('tx', tstate.sel.size) ? 'still' : ''}"><div><b>${tstate.sel.size} selected</b><span class="xs ${selSum >= 0 ? 'pos' : 'neg'}">${selSum >= 0 ? '+' : '−'}${inr(Math.abs(selSum), { full: true })}</span></div>
    <button class="btn ghost small" data-bulk>${icon('more')} Actions</button><button class="hbtn danger" data-bulkdel aria-label="Delete selected">${lucide('trash-2', 'icon-svg i16')}</button><button class="icon-btn" data-clear aria-label="Clear selection">${icon('x')}</button></div>` : ''}`;

  root.onclick = async e => {
    const chk = e.target.closest('[data-check]');
    if (chk) { const id = chk.dataset.check; chk.checked ? tstate.sel.add(id) : tstate.sel.delete(id); return patchRender(root, transactions); }
    const b = e.target.closest('button');
    if (b?.dataset.type) { state.type = b.dataset.type; return transactions(root); }
    if (b?.dataset.m && !b.disabled) { state.month = C.addMonths(state.month, Number(b.dataset.m)); tstate.period = 'month'; return transactions(root); }
    if (b?.hasAttribute('data-search')) { tstate.search = !tstate.search; if (!tstate.search) state.q = ''; transactions(root); return root.querySelector('.full-search')?.focus(); }
    if (b?.hasAttribute('data-kebab')) return menu(b, [
      { label: 'Export CSV', icon: icon('download'), disabled: !txs.length, onClick: () => exportCsv(`finora-transactions-${C.today()}`, txs) },
      { label: 'Import from bank / CSV', icon: icon('up'), onClick: async () => { (await import('./importer.js')).presetTab('tx'); nav('#/more/import'); } },
      '-',
      { label: 'Manage recurring templates', icon: icon('repeat'), onClick: () => { nav('#/money/recurring'); } },
      { label: 'Money settings', icon: icon('settings'), onClick: () => { nav('#/money/settings'); } },
    ]);
    if (b?.hasAttribute('data-period')) return periodSheet(root);
    if (b?.hasAttribute('data-accpick')) return pickSheet('Accounts', accItems(), { multi: true, value: tstate.acc === 'All' ? null : accSet(), allLabel: 'All accounts', allIcon: icon('money', 'icon-svg i16'), onPick: v => { tstate.acc = v ? (v.size === 1 ? [...v][0] : v) : 'All'; transactions(root); } });
    if (b?.hasAttribute('data-filter')) return filterSheet(root);
    if (b?.hasAttribute('data-clrcat')) { const k = b.dataset.clrcat; if (k === '*') tstate.cat = new Set(); else { tstate.cat = new Set(tstate.cat); tstate.cat.delete(k); } return transactions(root); }
    if (b?.hasAttribute('data-clrnoacc')) { tstate.noacc = false; return transactions(root); }
    if (b?.hasAttribute('data-selall')) { if (tstate.sel.size === txs.length) tstate.sel.clear(); else txs.forEach(t => tstate.sel.add(t.id)); return patchRender(root, transactions); }
    if (b?.hasAttribute('data-clear')) { tstate.sel.clear(); return transactions(root); }
    if (b?.hasAttribute('data-bulkdel')) { const n = tstate.sel.size; if (await confirmBox(`Delete ${n} entr${n === 1 ? 'y' : 'ies'}? This can't be undone.`)) { tstate.sel.forEach(id => S.remove('Transactions', id)); tstate.sel.clear(); toast(`${n} deleted`); } return; }
    if (b?.hasAttribute('data-bulk')) return bulkMenu(b, root);
    if (b?.hasAttribute('data-review')) return reviewRecurring();
    const tx = e.target.closest('[data-tx]')?.dataset.tx; if (tx && !e.target.closest('input')) openTxForm(S.get('Transactions', tx));
  };
  root.onchange = e => { if (e.target.matches('[data-acc]')) { tstate.acc = e.target.value; transactions(root); } };
  const s = root.querySelector('.full-search');
  if (s) s.oninput = () => { state.q = s.value; const pos = s.selectionStart; transactions(root); const n = root.querySelector('.full-search'); n.focus(); n.setSelectionRange(pos, pos); };
  // Phone Back: first clears a selection, then closes the search — and stays on Transactions.
  if (root.isConnected) transactions.live = root; const live = transactions.live || root;   // detached copy (selection patch): Back acts on the real page
  setLayer('tx-search', !!(tstate.search || state.q), () => { tstate.search = false; state.q = ''; document.activeElement?.blur(); transactions(live); });
  setLayer('tx-sel', tstate.sel.size > 0, () => { tstate.sel.clear(); transactions(live); });
}

/** Custom dates inside the period sheet itself: tap to unfold (no second sheet, so no wait), presets, From / To, Show. */
export function customBlock(from, to, open) {
  return `<div class="cb ${open ? 'open' : ''}"><button type="button" class="cb-head" data-cbtoggle aria-expanded="${open}">${lucide('calendar', 'icon-svg i16')}<span class="grow">Custom dates</span>${icon('chev', 'icon-svg i14 cb-chev')}</button>
    <div class="cb-body"><div class="per-chips">${[['7', '7 days'], ['30', '30 days'], ['90', '90 days'], ['180', '6 months'], ['365', '1 year']].map(([n, l]) => `<button type="button" class="per-chip" data-back="${n}">${l}</button>`).join('')}</div>
      <div class="grid2" style="margin-top:.75rem"><label class="cb-f">From<input type="date" id="cb-from" value="${esc(from)}" max="${C.today()}"></label><label class="cb-f">To<input type="date" id="cb-to" value="${esc(to)}" max="${C.today()}"></label></div>
      <p class="hint neg" id="cb-err" hidden>“From” must be on or before “To”.</p><button type="button" class="btn full" style="margin-top:.75rem" data-cbgo>Show this period</button></div></div>`;
}
export function bindCustom(el, close, onOk) {
  const iso = d => d.toISOString().slice(0, 10), back = n => { const d = new Date(C.today() + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - n); return iso(d); };
  el.addEventListener('click', e => {
    if (e.target.closest('[data-cbtoggle]')) { const b = el.querySelector('.cb'); b.classList.toggle('open'); e.target.closest('[data-cbtoggle]').setAttribute('aria-expanded', b.classList.contains('open')); if (b.classList.contains('open')) setTimeout(() => b.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 180); e.stopPropagation(); return; }
    const n = e.target.closest('[data-back]')?.dataset.back; if (n) { el.querySelector('#cb-from').value = back(Number(n) - 1); el.querySelector('#cb-to').value = C.today(); el.querySelectorAll('[data-back]').forEach(x => x.classList.toggle('on', x.dataset.back === n)); e.stopPropagation(); return; }
    if (e.target.closest('[data-cbgo]')) { e.stopPropagation(); const f = el.querySelector('#cb-from').value, t = el.querySelector('#cb-to').value;
      if (!f || !t || f > t) { el.querySelector('#cb-err').hidden = false; return; } close(); onOk(f, t); }
  }, true);
}
/** From / To sheet with quick presets; checks the order and calls back with ISO dates. */
function dateRange(from, to, onOk) {
  const iso = d => d.toISOString().slice(0, 10), back = n => { const d = new Date(C.today() + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - n); return iso(d); };
  sheet('Custom dates', `<form class="form" id="dr"><div class="per-chips" style="margin-bottom:.75rem">${[['7', 'Last 7 days'], ['90', 'Last 90 days'], ['180', 'Last 6 months'], ['365', 'Last 1 year']].map(([n, l]) => `<button type="button" class="per-chip" data-back="${n}">${l}</button>`).join('')}</div>
    <div class="grid2"><label>From<input type="date" name="from" value="${esc(from)}" max="${C.today()}" required></label><label>To<input type="date" name="to" value="${esc(to)}" max="${C.today()}" required></label></div>
    <p class="hint neg" id="dr-err" hidden>“From” must be on or before “To”.</p><button class="btn full" style="margin-top:.5rem">Show this period</button></form>`, { onMount(el, close) {
    const f = el.querySelector('#dr');
    f.onclick = e => { const n = e.target.closest('[data-back]')?.dataset.back; if (n) { f.from.value = back(Number(n) - 1); f.to.value = C.today(); } };
    f.onsubmit = e => { e.preventDefault(); if (f.from.value > f.to.value) { el.querySelector('#dr-err').hidden = false; return; } close(); onOk(f.from.value, f.to.value); };
  } });
}
function customRange(root) { dateRange(tstate.from || C.monthStart(C.ym()), tstate.to || C.today(), (f, t) => { tstate.from = f; tstate.to = t; tstate.period = 'custom'; transactions(root); }); }

/** Accounts as picker rows, grouped by type, with today's balance. */
function accItems(list = C.activeAccounts()) {
  return [{ group: 'Accounts' }, ...list.map(a => ({ value: a.id, label: a.name, icon: accGlyph(a, ACC_EMOJI[a.type]), note: `${a.type || 'Account'} · ${inr(C.accountBalance(a))}` }))];
}
/** Categories as picker rows: Expense then Income, with their badges. */
function catItems() {
  return [{ group: 'Expense' }, ...S.categories('expense').filter(c => !c.hidden).map(c => ({ value: 'e|' + c.name, label: c.name, icon: catBadge(c.name, 'Expense', 'sm') })),
    { group: 'Income' }, ...S.categories('income').filter(c => !c.hidden).map(c => ({ value: 'i|' + c.name, label: c.name, icon: catBadge(c.name, 'Income', 'sm') }))];
}
const catTxt = set => !set.size ? 'All categories' : set.size === 1 ? [...set][0].slice(2) : `${set.size} categories`;
const catIc = set => set.size === 1 ? catBadge([...set][0].slice(2), [...set][0][0] === 'i' ? 'Income' : 'Expense', 'sm') : lucide('tag', 'icon-svg i16');
function filterSheet(root) {
  const draft = { sort: tstate.sort, cat: new Set(tstate.cat), min: tstate.min, max: tstate.max };
  const SORTS = [['new', 'Newest first', 'arrow-down'], ['old', 'Oldest first', 'arrow-up'], ['big', 'Largest amount', 'trending-up'], ['small', 'Smallest amount', 'trending-down']];
  sheet('Sort & filter', `<div class="ff">
    <p class="pk-h" style="margin-top:0">Sort by</p>
    <div class="ff-sorts">${SORTS.map(([k, l]) => `<button type="button" class="per-chip ff-sort ${draft.sort === k ? 'on' : ''}" data-sort="${k}">${l}</button>`).join('')}</div>
    <p class="pk-h">Category</p>
    <button type="button" class="ff-pick" data-cat><span class="ps-ic" id="ff-ic">${catIc(draft.cat)}</span><span class="grow" id="ff-cat">${esc(catTxt(draft.cat))}</span>${icon('chevr', 'icon-svg i14 muted')}</button>
    <button type="button" class="btn ghost small ff-multi" data-catmulti style="margin-top:.5rem;width:100%">${lucide('layers', 'icon-svg i14')} Select multiple categories</button>
    <p class="pk-h">Amount</p>
    <div class="ff-amt"><label><span>Min ₹</span><input type="number" inputmode="decimal" step="any" id="ff-min" value="${esc(draft.min)}" placeholder="0"></label><span class="muted">to</span><label><span>Max ₹</span><input type="number" inputmode="decimal" step="any" id="ff-max" value="${esc(draft.max)}" placeholder="No limit"></label></div>
    <div class="pk-foot"><button type="button" class="btn ghost" data-ffreset>Reset</button><button type="button" class="btn grow" data-ffok>Show results</button></div></div>`, { onMount(el, close) {
    el.addEventListener('click', e => {
      const so = e.target.closest('[data-sort]'); if (so) { draft.sort = so.dataset.sort; el.querySelectorAll('.ff-sort').forEach(b => b.classList.toggle('on', b === so)); return; }
      const setCat = set => { draft.cat = set; el.querySelector('#ff-cat').textContent = catTxt(set); el.querySelector('#ff-ic').innerHTML = catIc(set); };
      // One category: tap it and it applies, like before.
      if (e.target.closest('[data-cat]')) return pickSheet('Category', catItems(), { value: draft.cat.size === 1 ? [...draft.cat][0] : '', allLabel: 'All categories', allIcon: lucide('tag', 'icon-svg i16'), onPick: v => setCat(v ? new Set([v]) : new Set()) });
      // Several categories: nothing ticked to start with — tick the ones you want, then Apply.
      if (e.target.closest('[data-catmulti]')) return pickSheet('Select categories', catItems(), { multi: true, value: new Set(draft.cat), allLabel: 'Select all', allIcon: lucide('tag', 'icon-svg i16'), onPick: v => setCat(v && v.size < catItems().filter(x => !x.group).length ? new Set(v) : new Set()) });
      if (e.target.closest('[data-ffreset]')) { Object.assign(tstate, { cat: new Set(), sort: 'new', min: '', max: '' }); close(); return transactions(root); }
      if (e.target.closest('[data-ffok]')) { Object.assign(tstate, { sort: draft.sort, cat: draft.cat, min: el.querySelector('#ff-min').value, max: el.querySelector('#ff-max').value }); close(); transactions(root); }
    });
  } });
}

function bulkMenu(btn, root) {
  const ids = [...tstate.sel], rows = ids.map(id => S.get('Transactions', id)).filter(Boolean);
  const done = msg => { toast(msg); tstate.sel.clear(); };
  menu(btn, [
    { label: 'Change category', icon: icon('pie'), onClick: () => sheet('Change category', `<form class="form" id="bc"><label>Category<select name="c">${options([...S.categories('expense'), ...S.categories('income')].filter(c => !c.hidden).map(c => [c.name, `${c.name} (${c.kind})`]))}</select></label><button class="btn full">Apply to ${rows.length}</button></form>`,
      { onMount(el, close) { el.querySelector('#bc').onsubmit = e => { e.preventDefault(); rows.filter(r => r.type !== 'Transfer').forEach(r => S.update('Transactions', r.id, { category: e.target.c.value })); close(); done('Category updated'); }; } }) },
    { label: 'Add tags', icon: icon('plus'), onClick: () => sheet('Add tags', `<form class="form" id="bt"><label>Tags (comma separated)<input name="t" required placeholder="e.g. trip, goa"></label><button class="btn full">Add to ${rows.length}</button></form>`,
      { onMount(el, close) { el.querySelector('#bt').onsubmit = e => { e.preventDefault(); const add = e.target.t.value.split(',').map(x => x.trim()).filter(Boolean);
        rows.forEach(r => S.update('Transactions', r.id, { tags: [...new Set([...String(r.tags || '').split(',').map(x => x.trim()).filter(Boolean), ...add])].join(', ') })); close(); done('Tags added'); }; } }) },
    { label: 'Description', icon: icon('pencil'), onClick: () => sheet('Set description', `<form class="form" id="bd"><label>Description<input name="d" required></label><button class="btn full">Apply to ${rows.length}</button></form>`,
      { onMount(el, close) { el.querySelector('#bd').onsubmit = e => { e.preventDefault(); rows.forEach(r => S.update('Transactions', r.id, { description: e.target.d.value })); close(); done('Description updated'); }; } }) },
    { label: rows.every(r => r.exclude_reports) ? 'Include in reports' : 'Leave out of reports', icon: icon('eyeoff'), onClick: () => { const v = !rows.every(r => r.exclude_reports); rows.forEach(r => S.update('Transactions', r.id, { exclude_reports: v })); done(v ? 'Left out of reports' : 'Included in reports'); } },
    { label: 'Clone', icon: icon('repeat'), onClick: () => { let n = 0; rows.forEach(r => { const { id, created_at, updated_at, ...rest } = r; if (S.addCopy({ ...rest, recurring_id: '', source: rest.source === 'Liability' ? 'Liability' : 'One-off' })) n++; }); done(n === rows.length ? `${n} cloned` : `${n} cloned · ${rows.length - n} skipped: more than the temporary money waiting`); } },
  ]);
}

// ── CSV import ──────────────────────────────────────────────────────
function parseCsv(text) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim()));
}
function toIsoDate(s) {
  s = String(s).trim(); let m;
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  if ((m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/))) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; }
  const d = new Date(s); return isNaN(d) ? '' : d.toISOString().slice(0, 10);
}
function importCsv() {
  const inp = Object.assign(document.createElement('input'), { type: 'file', accept: '.csv,text/csv' });
  inp.onchange = async () => {
    const file = inp.files[0]; if (!file) return;
    const rows = parseCsv(await file.text()); if (rows.length < 2) return toast('That file has no rows', 'err');
    const head = rows[0].map(h => h.trim().toLowerCase());
    const col = (...names) => head.findIndex(h => names.includes(h));
    const ci = { date: col('date', 'txn date', 'transaction date', 'value date'), type: col('type'), cat: col('category'), desc: col('description', 'narration', 'details', 'remarks', 'particulars'),
      amt: col('amount', 'amount (inr)'), debit: col('debit', 'withdrawal', 'withdrawal amt.', 'dr'), credit: col('credit', 'deposit', 'deposit amt.', 'cr'), acc: col('account'), to: col('to_account', 'to account'), tags: col('tags'), notes: col('notes', 'note') };
    if (ci.date < 0 || (ci.amt < 0 && ci.debit < 0 && ci.credit < 0)) return toast('Need at least "date" and "amount" (or debit/credit) columns', 'err');
    const accByName = n => S.all('Accounts').find(a => a.name.toLowerCase() === String(n || '').trim().toLowerCase())?.id || '';
    const num = v => Number(String(v ?? '').replace(/[₹,\s]/g, '')) || 0;
    const parsed = rows.slice(1).map(r => {
      let amount = ci.amt >= 0 ? num(r[ci.amt]) : num(r[ci.credit]) - num(r[ci.debit]);
      let type = ci.type >= 0 ? String(r[ci.type]).trim() : '';
      if (!['Expense', 'Income', 'Transfer'].includes(type)) type = amount < 0 ? 'Expense' : (ci.amt >= 0 ? 'Expense' : 'Income');
      return { date: toIsoDate(r[ci.date]), type, category: ci.cat >= 0 ? r[ci.cat].trim() : '', description: ci.desc >= 0 ? r[ci.desc].trim() : '', amount: Math.abs(amount),
        account_id: ci.acc >= 0 ? accByName(r[ci.acc]) : typeof tstate.acc === 'string' && tstate.acc !== 'All' ? tstate.acc : (S.all('Accounts').find(a => a.is_default)?.id || ''),
        to_account_id: ci.to >= 0 ? accByName(r[ci.to]) : '', tags: ci.tags >= 0 ? r[ci.tags] : '', notes: ci.notes >= 0 ? r[ci.notes] : '', source: 'Import' };
    }).filter(t => t.date && t.amount > 0);
    const skipped = rows.length - 1 - parsed.length;
    sheet('Import from CSV', `<p><b>${parsed.length}</b> entries ready to import${skipped ? `, <span class="neg">${skipped} skipped</span> (no date or amount)` : ''}.</p>
      <p class="hint">Columns found: ${esc(head.join(', '))}. Missing categories are filled by your rules when shown.</p>
      <section class="card p0" style="max-height:14rem;overflow:auto">${parsed.slice(0, 8).map(t => `<div class="tx-row"><div class="grow"><div class="truncate">${esc(t.description || t.category || t.type)}</div><span class="xs muted">${t.date} · ${t.type}</span></div><b>${inr(t.amount, { full: true })}</b></div>`).join('')}${parsed.length > 8 ? `<p class="hint center">…and ${parsed.length - 8} more</p>` : ''}</section>
      <button class="btn full" id="imp-go" ${parsed.length ? '' : 'disabled'}>Import ${parsed.length} entries</button>`, { onMount(el, close) {
      el.querySelector('#imp-go').onclick = () => { parsed.forEach(t => S.add('Transactions', t)); close(); toast(`${parsed.length} entries imported`); };
    } });
  };
  inp.click();
}

// ── Budget ──────────────────────────────────────────────────────────
function budget(root) {
  state.bMonth = state.bMonth || C.ym();
  const m = state.bMonth, cur = m === C.ym();
  const cats = S.categories('expense').filter(c => !c.exempt && !c.hidden).map(c => c.name);
  const plan = Object.fromEntries(S.all('Budgets').filter(b => b.month === m).map(b => [b.category, Number(b.amount) || 0]));
  const spent = Object.fromEntries(C.spendByCategory(C.txInRange(...C.monthRange(m))));
  const planned = Object.entries(plan).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const totalPlan = planned.reduce((s, [, v]) => s + v, 0), inPlan = planned.reduce((s, [c]) => s + (spent[c] || 0), 0);
  const unplanned = Object.entries(spent).filter(([c, v]) => !plan[c] && v > 0).sort((a, b) => b[1] - a[1]);
  const outside = unplanned.reduce((s, [, v]) => s + v, 0);
  const days = new Date(Number(m.slice(0, 4)), Number(m.slice(5)), 0).getDate(), day = cur ? Number(C.today().slice(8)) : days;
  const used = totalPlan ? inPlan / totalPlan : 0;
  root.innerHTML = `<div class="row between" style="margin-top:.75rem"><div><h1 style="margin:0">Budget</h1><p class="page-sub">Plan your month, then watch how it goes</p></div>
    <a class="icon-btn" href="#/money/settings" aria-label="Budget rules">${icon('settings')}</a></div>${subnav('budget')}
  <div class="row" style="gap:.25rem;margin-bottom:.75rem"><button class="icon-btn" data-m="-1" aria-label="Previous month">${icon('chevr', 'icon-svg flip')}</button><b style="font-size:1.125rem">${esc(monthLabel(m))}</b><button class="icon-btn" data-m="1" aria-label="Next month">${icon('chevr')}</button></div>
  ${planned.length ? `<section class="card"><div class="row between start"><div><span class="xs muted">Spent this month</span><p class="big" style="font-size:1.75rem;margin:.25rem 0">${inr(inPlan + outside, { full: true })}</p>
      <span class="xs muted">${inr(inPlan, { full: true })} in plan of ${inr(totalPlan, { full: true })}</span></div><button class="btn ghost small" data-plan>${icon('pencil', 'icon-svg i14')} Edit</button></div>
    <div class="bar" style="height:8px;margin-top:.875rem"><span style="width:${Math.min(1, used) * 100}%;background:${C.budgetColor(used)}" data-tip="Plan used: ${pct(used)} · ${inr(inPlan)} of ${inr(totalPlan)}"></span></div>
    <div class="row between xs" style="margin-top:.375rem"><span class="muted">${pct(used)} of plan used</span><b class="${inPlan > totalPlan ? 'neg' : ''}">${inPlan <= totalPlan ? inr(totalPlan - inPlan, { full: true }) + ' left in plan' : inr(inPlan - totalPlan, { full: true }) + ' over plan'}</b></div>
    ${outside ? `<div class="row between small" style="margin-top:.875rem;padding-top:.75rem;border-top:1px solid var(--line)"><span><b>${inr(outside, { full: true })}</b> spent outside your plan</span><button class="link small" data-review-out>Review ${icon('chevr', 'icon-svg i12')}</button></div>` : ''}
    <p class="xs muted" style="margin-top:.75rem">Day ${day} of ${days}</p></section>
  ${planned.map(([c, v]) => { const sp = spent[c] || 0, f = v ? sp / v : 0, proj = cur && day ? sp / day * days : sp;
    const col = C.budgetColor(f);
    return `<section class="card tight bud-cat" data-cat="${esc(c)}"><div class="row between"><span class="row" style="gap:.5rem">${catBadge(c, 'Expense', 'sm')}<b style="font-weight:600">${esc(c)}</b></span><span class="xs muted">${pct(f)}</span></div>
      <div class="bar" style="height:6px;margin:.625rem 0 .375rem"><span style="width:${Math.min(1, f) * 100}%;background:${col}" data-tip="${esc(c)}: ${inr(sp)} of ${inr(v)}"></span></div>
      <div class="row between xs"><span class="${sp > v ? 'neg' : 'muted'}">${inr(sp, { full: true })} / ${inr(v, { full: true })}</span><span class="${sp > v ? 'neg' : 'muted'}">${sp > v ? inr(sp - v, { full: true }) + ' over' : inr(v - sp, { full: true }) + ' left'}</span></div>
      ${cur && sp > 0 ? `<p class="xs ${proj > v ? 'amber' : 'pos'}" style="margin-top:.375rem">${icon(proj > v ? 'trendup' : 'check', 'icon-svg i12')} ${proj > v ? `On track to spend ${inr(proj)} this month` : `On pace · about ${inr(proj)} by month end`}</p>` : ''}</section>`; }).join('')}`
  : `<section class="card center"><p class="big-icon">🧾</p><b>No plan for ${esc(monthLabel(m))} yet</b><p class="muted">Pick the categories you want to watch and set an amount for each. Auto-suggest uses your last 3 months.</p><button class="btn" data-plan>Create monthly plan</button></section>`}
  ${unplanned.length ? `<section class="card" id="not-in"><div class="row between"><div><b>Not in your budget</b><p class="xs muted">${unplanned.length} categor${unplanned.length === 1 ? 'y' : 'ies'} you spent in but never planned for.</p></div><b>${inr(outside)}</b></div>
    ${unplanned.map(([c, v]) => `<div class="row between" style="padding:.5rem 0;border-top:1px solid var(--line);margin-top:.5rem"><span class="row" style="gap:.5rem">${catBadge(c, 'Expense', 'sm')} ${esc(c)}</span><span class="row gap"><span class="small">${inr(v)}</span><button class="btn ghost small" data-addcat="${esc(c)}" data-v="${v}">${icon('plus', 'icon-svg i14')} Add</button></span></div>`).join('')}</section>` : ''}
  <p class="hint">Investment and Credit Card Payment aren't counted as spending. Change this in Money → Settings.</p>`;
  root.onclick = e => {
    const bc = !e.target.closest('button') && e.target.closest('.bud-cat')?.dataset.cat;
    if (bc) { const [f, t] = C.monthRange(m); nav(`#/money?type=Expense&category=${encodeURIComponent(bc)}&from=${f}&to=${t}`); return; }
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.m) { state.bMonth = C.addMonths(m, Number(b.dataset.m)); budget(root); }
    if (b.hasAttribute('data-plan')) planSheet(m, cats, plan);
    if (b.hasAttribute('data-review-out')) root.querySelector('#not-in')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (b.dataset.addcat) { S.add('Budgets', { month: m, category: b.dataset.addcat, amount: Math.ceil(Number(b.dataset.v) / 500) * 500 || 500 }); toast(`${b.dataset.addcat} added to your plan`); }
  };
}

function planSheet(m, cats, plan) {
  const src = [...new Set(S.all('Budgets').map(b => b.month))].filter(x => x < m).sort().at(-1) || C.addMonths(m, -1);
  const prev = Object.fromEntries(S.all('Budgets').filter(b => b.month === src).map(b => [b.category, b.amount]));
  const srcLabel = src === C.addMonths(m, -1) ? 'last month' : monthLabel(src);
  const avg = {};
  for (let k = 1; k <= 3; k++) for (const [c, v] of C.spendByCategory(C.txInRange(...C.monthRange(C.addMonths(m, -k))))) avg[c] = (avg[c] || 0) + v / 3;
  const rows = { ...plan };
  sheet(`Monthly plan · ${monthLabel(m)}`, `<form id="bp" class="bp">
    <div class="bp-tools"><button type="button" class="per-chip" data-fill="auto">${icon('calculator', 'icon-svg i14')} Use my averages</button><button type="button" class="per-chip" data-fill="copy" ${Object.keys(prev).length ? '' : 'disabled title="No earlier month has a plan yet"'}>${lucide('copy', 'icon-svg i14')} ${Object.keys(prev).length ? `Copy ${esc(srcLabel)}` : 'Nothing to copy yet'}</button></div>
    <p class="hint" style="margin:.5rem 0 0">“Use my averages” sets each category to what you spent on average over the last 3 months. ${Object.keys(prev).length ? `“Copy” brings over your plan from ${esc(srcLabel)}.` : '“Copy” works once an earlier month has a plan.'}</p>
    <p class="pk-h" id="bp-h">Your plan</p><div id="bp-rows"></div>
    <div class="bp-add" id="bp-add"><button type="button" class="bp-add-h" data-addtoggle aria-expanded="false"><span class="bp-plus">${icon('plus', 'icon-svg i16')}</span><span class="grow"><b>Add categories</b><span class="xs muted" id="bp-left"></span></span>${icon('chev', 'icon-svg i14 cb-chev')}</button>
      <div class="bp-add-b"><input class="search" id="bp-q" placeholder="Search categories" autocomplete="off"><div id="bp-list" class="bpa-list"></div>
        <div class="bp-new" id="bp-new"><input id="bp-nn" placeholder="New category, e.g. Pets" maxlength="40"><button type="button" class="btn small" data-nc-add>Create</button></div>
        <a class="link xs row" style="gap:.25rem;margin-top:.5rem" href="#/money/settings" data-manage>${icon('sliders', 'icon-svg i12')} Manage categories</a></div></div>
    <div class="pk-foot"><div class="bp-tot"><span class="xs muted">Total plan</span><b id="bp-total"></b></div><button class="btn grow">Save budget</button></div></form>`, { onMount(el, close) {
    const draw = () => {
      const keys = Object.keys(rows);
      el.querySelector('#bp-h').textContent = `Your plan · ${keys.length} categor${keys.length === 1 ? 'y' : 'ies'}`;
      el.querySelector('#bp-rows').innerHTML = keys.length ? `<div class="pk-card">${keys.map(c => `<div class="bp-row"><span class="ps-ic">${catBadge(c, 'Expense', 'sm')}</span><span class="grow" style="min-width:0"><b class="truncate">${esc(c)}</b>${avg[c] ? `<span class="xs muted">avg ${inr(avg[c])}/mo</span>` : '<span class="xs muted">no spending yet</span>'}</span>
        <label class="bp-amt"><span>₹</span><input data-c="${esc(c)}" type="number" inputmode="decimal" min="0" step="any" value="${rows[c] || ''}" placeholder="0" aria-label="${esc(c)} budget"></label><button type="button" class="bp-x" data-rm="${esc(c)}" aria-label="Remove ${esc(c)}">${icon('x', 'icon-svg i14')}</button></div>`).join('')}</div>`
        : '<p class="hint">No categories yet. Tap one below or use Auto-suggest.</p>';
      list(); total();
    };
    const list = () => {
      const q = el.querySelector('#bp-q').value.trim().toLowerCase(), left = cats.filter(c => !(c in rows)), show = left.filter(c => !q || c.toLowerCase().includes(q)).sort((a, b) => (avg[b] || 0) - (avg[a] || 0));
      el.querySelector('#bp-left').textContent = left.length ? `${left.length} not in the plan` : 'All categories are in the plan';
      el.querySelector('#bp-list').innerHTML = show.length ? show.map(c => `<button type="button" class="bp-li" data-add="${esc(c)}"><span class="ps-ic">${catBadge(c, 'Expense', 'sm')}</span><span class="grow truncate">${esc(c)}</span>${avg[c] ? `<span class="xs muted">avg ${inr(avg[c])}</span>` : ''}<span class="bp-li-add">${icon('plus', 'icon-svg i14')}</span></button>`).join('')
        : `<p class="hint" style="margin:.5rem .25rem">${q ? 'No match. Create it below.' : 'Nothing left to add.'}</p>`;
      if (q && !show.length) el.querySelector('#bp-nn').value = el.querySelector('#bp-q').value.trim();
    };
    const total = () => { el.querySelector('#bp-total').textContent = inr(Object.values(rows).reduce((s, v) => s + (Number(v) || 0), 0), { full: true }); };
    draw();
    el.addEventListener('input', e => { if (e.target.dataset.c) { rows[e.target.dataset.c] = e.target.value; total(); } if (e.target.id === 'bp-q') list(); });
    el.addEventListener('click', e => {
      const k = e.target.closest('[data-fill]')?.dataset.fill;
      if (k === 'auto') {   // every category you spent on, rounded sensibly; ones with no spending keep what you typed
        const round = v => v >= 1000 ? Math.round(v / 100) * 100 : Math.round(v / 10) * 10;
        let n = 0; for (const c of cats) if (avg[c] > 0) { rows[c] = round(avg[c]); n++; }
        const kept = Object.keys(rows).filter(c => !(avg[c] > 0)); draw();
        toast(n ? `${n} categor${n === 1 ? 'y' : 'ies'} set to your 3-month average${kept.length ? ` · ${kept.length} with no spending kept as is` : ''}` : 'No spending in the last 3 months to average yet');
      }
      if (k === 'copy') {
        if (!Object.keys(prev).length) toast(`No earlier plan to copy. Set this one, and next month can copy it.`);
        else { for (const c of Object.keys(rows)) delete rows[c]; Object.assign(rows, prev); draw(); toast(`Copied ${Object.keys(prev).length} categories from ${srcLabel}`); }
      }
      if (e.target.closest('[data-addtoggle]')) { const b = el.querySelector('#bp-add'); b.classList.toggle('open'); e.target.closest('[data-addtoggle]').setAttribute('aria-expanded', b.classList.contains('open')); if (b.classList.contains('open')) setTimeout(() => b.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 200); }
      const ad = e.target.closest('[data-add]')?.dataset.add; if (ad) { rows[ad] = Math.round((avg[ad] || 0) / 100) * 100 || ''; draw(); toast(`${ad} added to the plan`); }
      const rm = e.target.closest('[data-rm]')?.dataset.rm; if (rm) { delete rows[rm]; draw(); }
      if (e.target.closest('[data-nc-add]')) addNew();
      if (e.target.closest('[data-manage]')) close();
    });
    const addNew = () => {
      const name = el.querySelector('#bp-nn').value.trim(); if (!name) return;
      const ex = S.categories('expense').find(c => c.name.toLowerCase() === name.toLowerCase());
      if (!ex) { S.add('Categories', { id: S.newId('Categories'), kind: 'expense', name, exempt: false, hidden: false, custom: true, sort_order: 100 + S.categories('expense').length }); cats.push(name); }
      rows[ex?.name || name] = ''; el.querySelector('#bp-nn').value = ''; el.querySelector('#bp-q').value = ''; draw(); toast(ex ? `${ex.name} added to the plan` : `Category “${name}” created`);
      el.querySelector(`[data-c="${CSS.escape(ex?.name || name)}"]`)?.focus();
    };
    el.querySelector('#bp-nn').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addNew(); } });
    el.querySelector('#bp').onsubmit = e => {
      e.preventDefault();
      const existing = S.all('Budgets').filter(b => b.month === m);
      existing.forEach(b => { if (!(Number(rows[b.category]) > 0)) S.remove('Budgets', b.id); });
      Object.entries(rows).forEach(([c, v]) => { v = Number(v) || 0; if (!v) return; const row = existing.find(b => b.category === c);
        if (row) { if (Number(row.amount) !== v) S.update('Budgets', row.id, { amount: v }); } else S.add('Budgets', { month: m, category: c, amount: v }); });
      close(); toast('Budget saved');
    };
  } });
}

// ── Insights ────────────────────────────────────────────────────────
/** Short observations shown one at a time, like FinBoom's insight cards. */
function insightList(t, left, exp, spends) {
  const out = [];
  if (t.liab) out.push({ tone: 'red', icon: 'alert', go: '#/money?type=Income&category=Liability', html: `<b>${inr(t.liab)} came in as loan amounts (liability), not income.</b> ${left < 0 || t.spending + t.invested > t.income ? `Without it you spent and invested ${inr(t.spending + t.invested - t.income)} more than you earned, so part of this period was paid with loan money.` : `It is kept out of income and Saved, and it adds to what you owe.`} Tap to see these entries.` });
  if (t.income) out.push(left >= 0
    ? { tone: 'blue', icon: 'bulb', html: `<b>${inr(left)} (${pct(left / t.income)}) of income is left over.</b> That's income minus spending and investments, so it's still in your accounts or went somewhere not logged yet. If you invested it, pick "Investment" as the category.` }
    : { tone: 'red', icon: 'alert', html: `<b>You spent and invested ${inr(-left)} more than you earned.</b> Check for big one-off costs or income that wasn't logged.` });
  if (t.income) { const r = t.invested / t.income; out.push(r >= 0.2
    ? { tone: 'green', icon: 'bulb', html: `<b>${pct(r)} invested this period.</b> Keep it consistent and let compounding do the rest.` }
    : { tone: 'amber', icon: 'bulb', html: `<b>Only ${pct(r)} of income was invested.</b> Aim for 20% or more; an automatic SIP right after payday makes it easy.` }); }
  if (exp.length && t.spending) { const [c, v] = exp[0]; if (v / t.spending >= 0.4) out.push({ tone: 'amber', icon: 'alert', html: `<b>${esc(c)} is ${pct(v / t.spending)} of your spending.</b> Tap to see every ${esc(c)} entry.`, go: `#/money?type=Expense&category=${encodeURIComponent(c)}` }); }
  const big = [...spends].sort((a, b) => C.txINR(b) - C.txINR(a))[0];
  if (big && t.spending && C.txINR(big) / t.spending >= 0.25) out.push({ tone: 'blue', icon: 'bulb', html: `<b>One expense made up ${pct(big.amount / t.spending)} of spending:</b> ${esc(big.description || C.categoryOf(big))}, ${inr(big.amount)}.` });
  return out;
}
function periodRange() {
  const m = C.ym();
  switch (state.period) {
    case 'Last Mo': { const p = C.addMonths(m, -1); return [C.monthStart(p), `${p}-31`, 1, monthLabel(p)]; }
    case '12M': return [C.monthStart(C.addMonths(m, -11)), C.today(), 12, 'Last 12 months'];
    case 'YTD': return [`${m.slice(0, 4)}-01-01`, C.today(), Number(m.slice(5)), `Year to date ${m.slice(0, 4)}`];
    case 'Custom': { const f = state.from || C.monthStart(m), t = state.to || C.today();
      const n = Math.max(1, (Number(t.slice(0, 4)) - Number(f.slice(0, 4))) * 12 + Number(t.slice(5, 7)) - Number(f.slice(5, 7)) + 1); return [f, t, n, `${niceDate(f)} – ${niceDate(t)}`]; }
    default: if (state.period.startsWith('M:')) { const p = state.period.slice(2); return [C.monthStart(p), C.monthRange(p)[1], 1, monthLabel(p)]; }
      return [C.monthStart(m), C.today(), 1, monthLabel(m)];
  }
}
/** A "by category" card laid out like FinBoom: title and "% of …" on top, then colour square · name · % · amount · chevron, bar under. */
function catCard(title, right, list, total, kind, empty, inner = false) {
  const rows = list.map(([c, v], i) => { const col = kind === 'Income' ? (i ? PALETTE[i % PALETTE.length] : 'var(--pos)') : PALETTE[i % PALETTE.length], p = total ? v / total : 0;
    return `<div class="cat-line cl2" data-cat="${esc(c)}" data-kind="${kind}" ${inner ? 'data-life="1"' : ''} role="button" tabindex="0"><div class="cl-top"><i style="background:${col}"></i><span class="grow truncate">${esc(c)}</span><span class="xs muted cl-p">${pct(p)}</span><b class="cl-v">${inr(v)}</b>${icon('chevr', 'icon-svg i12 muted')}</div>${bar(p, col, `${c}: ${inr(v)} · ${pct(p)}`)}</div>`; }).join('');
  return `<section class="card ${inner ? 'inner' : ''}"><div class="row between cc-head"><p class="eyebrow" style="margin:0">${esc(title)}</p><span class="xs muted">${esc(right)}</span></div>${rows || `<p class="muted small">${empty}</p>`}</section>`;
}
function insights(root) {
  const [from, to, n, label] = periodRange();
  const inAcc = x => !state.iAccs || state.iAccs.has(x.account_id) || state.iAccs.has(x.to_account_id);
  const inCat = x => !state.iCats || x.type === 'Transfer' || state.iCats.has(C.categoryOf(x));
  const txs = C.txInRange(from, to).filter(inAcc).filter(inCat), t = C.totals(txs);
  const trend = Array.from({ length: 6 }, (_, i) => C.addMonths(C.ym(), i - 5)).map(m => ({ label: new Date(m + '-01T00:00:00').toLocaleDateString('en-IN', { month: 'short', year: '2-digit' }),
    value: C.totals(C.txInRange(...C.monthRange(m)).filter(inAcc).filter(inCat)).spending, m }));
  const exp = C.spendByCategory(txs), inc = C.incomeByCategory(txs.filter(x => x.type === 'Income'));
  const exE = new Set(S.categories('expense').filter(c => c.exempt).map(c => c.name));
  const spends = txs.filter(x => x.type === 'Expense' && !exE.has(C.categoryOf(x)));
  const rec = spends.filter(x => x.source === 'Recurring').reduce((s, x) => s + C.txINR(x), 0);
  const biggest = [...spends].sort((a, b) => C.txINR(b) - C.txINR(a)).slice(0, 5);
  const life = C.spendByCategory(S.all('Transactions').filter(x => !x.exclude_reports));
  const left = t.income - t.spending - t.invested;
  const lastExp = [...S.all('Transactions')].filter(x => x.type === 'Expense').sort((a, b) => b.date.localeCompare(a.date))[0];
  const recEntries = S.all('Recurring').filter(r => r.active && r.type === 'Expense' && r.category !== 'Investment');
  const per = n === 1 ? '1-month' : `${n}-month`;
  root.innerHTML = `<h1>Money insights</h1><p class="muted">${esc(label)}${lastExp ? ' · last expense ' + niceDate(lastExp.date) : ''}</p>${subnav('insights')}
  <div class="filter-row ins-filters">
    <button class="pill-btn" data-iperiod>${lucide('calendar', 'icon-svg i14')} <span class="truncate">${esc({ Month: 'This Month', 'Last Mo': 'Last Month', '12M': 'Last 12 Months', YTD: 'Year to Date', Custom: label }[state.period] || label)}</span> ${icon('chev', 'icon-svg i12')}</button>
    <button class="pill-btn ${state.iAccs ? 'on' : ''}" data-iaccs>${icon('money', 'icon-svg i14')} <span class="truncate">${state.iAccs ? `${state.iAccs.size} account${state.iAccs.size === 1 ? '' : 's'}` : 'All accounts'}</span> ${icon('chev', 'icon-svg i12')}</button>
    <button class="pill-btn ${state.iCats ? 'on' : ''}" data-icats>${lucide('tag', 'icon-svg i14')} <span class="truncate">${state.iCats ? `${state.iCats.size} categor${state.iCats.size === 1 ? 'y' : 'ies'}` : 'All categories'}</span> ${icon('chev', 'icon-svg i12')}</button></div>
  <div class="mi-stats">
    <div class="mi-stat"><span class="mi-ic pos-bg">${icon('trendup', 'icon-svg i18')}</span><div><span class="xs muted">Total Income</span><b class="pos">${inr(t.income)}</b><span class="xs muted">${inr(t.income / n)}/mo</span></div></div>
    <div class="mi-stat"><span class="mi-ic neg-bg">${icon('trenddown', 'icon-svg i18')}</span><div><span class="xs muted">Total Expenses</span><b class="neg">${inr(t.spending)}</b><span class="xs muted">${inr(t.spending / n)}/mo</span></div></div>
    ${t.invested ? `<div class="mi-stat"><span class="mi-ic neu-bg">${lucide('briefcase', 'icon-svg i18')}</span><div><span class="xs muted">Invested</span><b>${inr(t.invested)}</b><span class="xs muted">${inr(t.invested / n)}/mo · ${pct(t.income ? t.invested / t.income : 0)}</span></div></div>` : ''}
    ${C.loansPaid(txs) ? `<div class="mi-stat"><span class="mi-ic neu-bg">${lucide('credit-card', 'icon-svg i18')}</span><div><span class="xs muted">EMI & Loans</span><b>${inr(C.loansPaid(txs))}</b><span class="xs muted">${inr(C.loansPaid(txs) / n)}/mo · paid</span></div></div>` : ''}
    ${t.liab ? `<div class="mi-stat"><span class="mi-ic neu-bg">${lucide('landmark', 'icon-svg i18')}</span><div><span class="xs muted">Liability</span><b>${inr(t.liab)}</b><span class="xs muted">added · not income</span></div></div>` : ''}</div>
  ${(() => { const ins = insightList(t, left, exp, spends); const hidden = sessionStorage.getItem('mm_ins_x_' + from + to); if (!ins.length || hidden) return '';
    const k = (state.insIdx || 0) % ins.length, it = ins[k];
    return `<div class="ins-stack"><section class="insight-card tone-${it.tone}" data-ins-go="${esc(it.go || '')}"><span class="ins-ic">${icon(it.icon, 'icon-svg i16')}</span><p class="grow">${it.html}</p>
      <span class="ins-act">${ins.length > 1 ? `<button class="mini" data-insn aria-label="Next insight">${icon('chevr', 'icon-svg i14')}</button>` : ''}<button class="mini" data-insx aria-label="Dismiss">${icon('x', 'icon-svg i14')}</button></span></section></div>`; })()}
  <section class="card"><div class="row between"><span class="label">Spending · last 6 months</span><span class="xs muted">tap a bar</span></div>${barChart(trend, { h: 150, color: 'var(--neg)' })}</section>
  ${catCard(`Expenses by category · ${per}`, '% of expenses', exp, t.spending, 'Expense', 'No spending in this period.')}
  ${catCard(`Income by category · ${per}`, '% of income', inc, t.income, 'Income', 'No income in this period.')}
  <section class="card"><p class="eyebrow">Recurring vs one-off · ${per}</p><p class="hint" style="margin-top:.25rem">Recurring counts spends added from your recurring entries. Rent or an EMI you add by hand shows as one-off.</p>
    <div class="ro-grid"><div class="ro-box"><span class="ro-ic blue">${lucide('repeat', 'icon-svg i16')}</span><div><span class="xs muted">From recurring entries</span><b>${inr(rec)}</b><span class="xs muted">${pct(t.spending ? rec / t.spending : 0)}${n > 1 ? ` · ${inr(rec / n)}/mo` : ''}</span></div></div>
      <div class="ro-box"><span class="ro-ic amber">${lucide('zap', 'icon-svg i16')}</span><div><span class="xs muted">One-off</span><b>${inr(Math.max(0, t.spending - rec))}</b><span class="xs muted">${pct(t.spending ? (t.spending - rec) / t.spending : 0)}</span></div></div></div>
    ${recEntries.length ? `<p class="eyebrow pad">Your recurring entries</p>${recEntries.map(r => `<div class="ro-line small"><span class="grow">${esc(r.description)} <span class="muted">· ${esc(r.category)}</span></span><b>${inr(r.amount, { full: true })}</b></div>`).join('')}` : ''}</section>
  <section class="card"><p class="eyebrow">Biggest single expenses · ${per}</p>${biggest.length ? `<ul class="list">${biggest.map((x, i) => `<li data-tx="${x.id}"><span class="qi">${i + 1}</span><div class="grow" style="min-width:0"><b class="truncate" style="display:block">${esc(x.description || C.categoryOf(x))}</b><span class="muted small">${esc(C.categoryOf(x))} · ${niceDate(x.date)}</span></div><b class="neg nowrap">${C.txLabel(x, inr)}</b></li>`).join('')}</ul>` : '<p class="muted">None.</p>'}</section>
  <section class="card life-card"><button class="life-head" data-life aria-expanded="${state.life ? 'true' : 'false'}"><span class="life-ic">${lucide('infinity', 'icon-svg i18')}</span><span class="grow"><b>Lifetime totals</b><span class="xs muted">Everything since you started, by category</span></span>${icon('chev', 'icon-svg i14 ' + (state.life ? 'flip' : ''))}</button>
    ${state.life ? (() => { const all = S.all('Transactions').filter(x => !x.exclude_reports && inAcc(x) && inCat(x)), lt = C.totals(all), saved = lt.income - lt.spending;
      const linc = C.incomeByCategory(all.filter(x => x.type === 'Income'));
      return `<div class="life-tiles"><div><span class="xs muted">Income</span><b class="pos">${inr(lt.income)}</b></div><div><span class="xs muted">Expenses</span><b class="neg">${inr(lt.spending)}</b></div>
        <div><span class="xs muted">Invested</span><b class="blue">${inr(lt.invested)}</b><span class="xs muted">${pct(lt.income ? lt.invested / lt.income : 0)} of income</span></div><div><span class="xs muted">${saved >= 0 ? 'Saved' : 'Overspent'}</span><b class="${saved < 0 ? 'neg' : ''}">${inr(Math.abs(saved))}</b><span class="xs muted">${saved >= 0 ? pct(lt.income ? saved / lt.income : 0) + ' savings rate' : 'spent more than income'}</span></div></div>
        ${catCard('Expenses by category · lifetime', '% of expenses', life, lt.spending, 'Expense', 'Nothing yet.', true)}${catCard('Income by category · lifetime', '% of income', linc, lt.income, 'Income', 'Nothing yet.', true)}`; })() : ''}</section>`;
  root.onchange = null;
  root.onclick = e => {
    if (e.target.closest('[data-iperiod]')) return insPeriodSheet(root);
    if (e.target.closest('[data-iaccs]')) return pickSheet('Accounts', accItems(S.all('Accounts').filter(a => a.status !== 'closed' && !a.archived)), { multi: true, value: state.iAccs, allLabel: 'All accounts', allIcon: icon('money', 'icon-svg i16'), onPick: v => { state.iAccs = v; insights(root); } });
    if (e.target.closest('[data-icats]')) return pickSheet('Categories', catItems(), { multi: true, value: state.iCats, allLabel: 'All categories', allIcon: lucide('tag', 'icon-svg i16'), onPick: v => { state.iCats = v; insights(root); } });
    if (e.target.closest('button[data-life]')) { state.life = !state.life; return insights(root); }
    if (e.target.closest('[data-insx]')) { sessionStorage.setItem('mm_ins_x_' + from + to, '1'); return insights(root); }
    if (e.target.closest('[data-insn]')) { state.insIdx = (state.insIdx || 0) + 1; return insights(root); }
    const ig = e.target.closest('[data-ins-go]'); if (ig) { const g = ig.dataset.insGo; nav(g ? g : `#/money?type=All&category=&from=${from}&to=${to}`); return; }
    const cat = e.target.closest('[data-cat]')?.dataset.cat;   // open the Transactions page filtered to it, like FinBoom
    if (cat) { const kind = e.target.closest('[data-kind]')?.dataset.kind || (S.categories('income').some(c => c.name === cat) ? 'Income' : 'Expense');
      const life = !!e.target.closest('[data-life="1"]'); return nav(`#/money?type=${kind}&category=${encodeURIComponent(cat)}&from=${life ? '2000-01-01' : from}&to=${life ? C.today() : to}`); }
    const tx = e.target.closest('[data-tx]')?.dataset.tx; if (tx) openTxForm(S.get('Transactions', tx));
  };
}

// ── Recurring ───────────────────────────────────────────────────────
export function openRecurringForm(existing = null, preset = {}) {
  const r = existing || { type: preset.type || 'Expense', description: preset.description || '', category: preset.category || '', amount: preset.amount || '',
    account_id: preset.account_id || '', frequency: 'Monthly', start_date: preset.date || C.today(), end_date: '', active: true, asset_id: '', tags: '', notes: '' };
  const accounts = C.activeAccounts().map(a => [a.id, a.name]);
  const holdings = C.activeAssets().filter(a => a.asset_type !== 'Loan Given').map(a => [a.id, a.name]);
  const fromPlan = String(r.tags || '').includes('sip:');
  sheet(existing ? 'Edit recurring entry' : 'New recurring entry', `<form id="rf" class="form">
    <div class="seg">${['Expense', 'Income'].map(x => `<label><input type="radio" name="type" value="${x}" ${r.type === x ? 'checked' : ''}><span>${x}</span></label>`).join('')}</div>
    <label>Amount<input name="amount" type="number" step="any" value="${esc(r.amount)}" required></label>
    <label>Description<input name="description" value="${esc(r.description)}" required placeholder="e.g. Rent, Salary, Netflix"></label>
    <p class="flabel">Category</p><button type="button" class="picker" id="rf-catb"></button><input type="hidden" name="category" value="${esc(r.category)}">
    <label>Account (optional)<select name="account_id">${options(accounts, r.account_id, { blank: 'None' })}</select></label>
    ${SCH.fields(r)}
    <div class="grid2"><label>Starts from<input name="start_date" type="date" value="${esc(r.start_date)}" required></label>
      <label>Ends on (optional)<input name="end_date" type="date" value="${esc(r.end_date)}"></label></div>
    <label>Notes<input name="notes" value="${esc(r.notes || '')}" placeholder="Optional"></label>
    <label id="rf-hold">Adds to holding (Investment only)<select name="asset_id">${options(holdings, r.asset_id, { blank: 'None' })}</select>
      <span class="xs muted" style="font-weight:400">Funds and listed shares are bought on their own at each date's NAV / closing price (shown as Processing until it's published). PPF, EPF, NPS and the like wait for you to confirm.</span></label>
    ${fromPlan ? '<p class="xs amber">This SIP comes from your SIP plan: change its amount, date or account there (Wealth → SIP plan), or it will be set back.</p>' : ''}
    <div class="row gap">${existing ? '<button type="button" class="btn danger ghost" id="del">Delete</button>' : ''}<button class="btn grow">Save</button></div></form>`, { onMount(el, close) {
    const f = el.querySelector('#rf'), btn = el.querySelector('#rf-catb');
    const kind = () => f.type.value === 'Income' ? 'income' : 'expense';
    const fill = () => {             // the chosen category stays chosen (the old dropdown snapped back to the first one)
      const v = f.category.value;
      btn.innerHTML = v ? `<span class="row" style="gap:.5rem">${catBadge(v, f.type.value, 'sm')}${esc(v)}</span>${icon('chev', 'icon-svg i16 muted')}` : `<span class="muted">Choose…</span>${icon('chev', 'icon-svg i16 muted')}`;
      el.querySelector('#rf-hold').hidden = !(f.type.value === 'Expense' && v === 'Investment'); };
    fill(); SCH.bind(f);
    btn.onclick = () => pickCategory(kind(), f.category.value, name => { f.category.value = name; fill(); });
    f.onchange = e => { if (e.target.name === 'type') { f.category.value = ''; fill(); } };
    f.onsubmit = e => { e.preventDefault(); const raw = formData(f), rule = SCH.read(f);
      const d = { type: raw.type, amount: Number(raw.amount), description: raw.description, category: raw.category, account_id: raw.account_id, start_date: raw.start_date, end_date: raw.end_date, asset_id: raw.asset_id || '', notes: raw.notes || '', ...rule };
      if (!d.category) return toast('Choose a category', 'err');
      if (d.category !== 'Investment') d.asset_id = '';
      if (existing) S.update('Recurring', existing.id, d);
      else S.add('Recurring', { ...d, active: true, last_generated: preset.generatedThrough || '' });
      close(); toast('Saved'); };
    el.querySelector('#del')?.addEventListener('click', async () => { if (await confirmBox('Delete this recurring entry? Entries already added stay.')) { S.remove('Recurring', existing.id); close(); } });
  } });
}

function recurring(root) {
  const list = S.all('Recurring');
  const mIn = list.filter(r => r.active && r.type === 'Income').reduce((s, r) => s + C.monthlyEquivalent(r), 0);
  const mOut = list.filter(r => r.active && r.type === 'Expense').reduce((s, r) => s + C.monthlyEquivalent(r), 0);
  root.innerHTML = `<h1>Recurring payments</h1><p class="muted">Rent, salary, bills and SIPs that repeat. You confirm each one when it's due; fund SIPs add themselves once the NAV is out.</p>${subnav('recurring')}${dueBanner()}
  <section class="card stat-grid"><div><p class="eyebrow">Monthly in</p><p class="mid pos">${inr(mIn)}</p></div><div><p class="eyebrow">Monthly out</p><p class="mid neg">${inr(mOut)}</p></div>
    <div><p class="eyebrow">Active</p><p class="mid">${list.filter(r => r.active).length} of ${list.length}</p></div></section>
  ${list.length ? `<section class="card flush"><ul class="list">${list.map(r => { const nx = C.nextDue(r), auto = SE.isAuto(r), due = C.dueDates(r).length;
    return `<li data-rec="${r.id}">${catBadge(r.category || (r.type === 'Income' ? 'Salary' : 'Other'), r.type)}<div class="grow ${r.active ? '' : 'muted'}"><b>${esc(r.description)}</b>${String(r.tags || '').includes('sip:') ? ' <span class="chip-mini">SIP plan</span>' : auto ? ' <span class="chip-mini">Auto</span>' : ''}
      <span class="muted small">${esc(C.scheduleText(r))} · ${esc(r.category)}${r.active ? (due ? (auto ? '' : ` · <span class="neg">${due} due</span>`) : nx ? ' · next ' + niceDate(nx) : '') : ' · paused'}</span></div>
      <div style="text-align:right"><b>${inr(r.amount, { full: true })}</b><button class="link small" data-toggle="${r.id}" style="display:block;margin-left:auto">${r.active ? 'Pause' : 'Resume'}</button></div></li>`; }).join('')}</ul></section>`
    : `<section class="card center"><p class="muted">No recurring entries yet. Add rent, salary or a subscription once, then confirm it each time it falls due.</p></section>`}
  <button class="btn full" data-add>+ Add recurring entry</button>`;
  root.onclick = e => {
    const t = e.target.dataset.toggle;
    if (t) { e.stopPropagation(); const r = S.get('Recurring', t); S.update('Recurring', t, { active: !r.active }); return; }
    if (e.target.closest('[data-review]')) return reviewRecurring();
    if (e.target.closest('[data-add]')) return openRecurringForm();
    const id = e.target.closest('[data-rec]')?.dataset.rec; if (id) openRecurringForm(S.get('Recurring', id));
  };
}
