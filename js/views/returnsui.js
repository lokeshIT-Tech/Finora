// Returns on screen: the settings sheet (what counts, how it's shown) and the slide-up detail for any group of holdings
// (an asset class, a portfolio, everything). The numbers are always worked out; only what counts and how it's labelled can be changed.
import * as S from '../store.js';
import * as C from '../calc.js';
import * as R from '../returns.js';
import { nav } from '../nav.js';
import { inr, pct, esc, sheet, toast, CLASS_COLORS } from '../ui.js';
import { lucide } from '../caticons.js';
import { icon } from '../icons.js';
import { ASSET_CLASSES } from '../schema.js';

const CLS_IC = { 'Equity': 'trending-up', 'Debt': 'landmark', 'Real Estate': 'house', 'Commodities': 'coins', 'Cash & Savings': 'wallet', 'Crypto': 'bitcoin', 'Alternatives': 'shapes', 'Other': 'circle-dashed' };
const money = x => `${x >= 0 ? '+' : '−'}${inr(Math.abs(x))}`;
const holdings = () => S.all('Assets').filter(a => a.status !== 'closed');

/** Big return line for a summary card: "XIRR +12.4% a year" with a ⓘ that opens the settings. */
export function kpi(r, { edit = true } = {}) {
  const v = r.rate == null ? '<span class="muted">—</span>' : `<b class="${r.rate >= 0 ? 'pos' : 'neg'}">${R.fmt(r)}</b>`;
  return `<span class="ret-kpi"><span class="ret-k">${R.label(r)}</span>${v}${edit ? `<button class="ret-edit" data-retedit aria-label="Returns settings">${icon('sliders', 'icon-svg i14')}</button>` : ''}</span>`;
}

/** Slide-up detail for a group: its return, money in and out, how it was worked out, and every holding with its own return. */
export function detail(title, assets, { color = '', sub = '', onDone } = {}) {
  const r = R.returnOf(assets), inv = assets.reduce((s, a) => s + C.assetInvested(a), 0), val = assets.reduce((s, a) => s + C.assetValue(a), 0), pl = val - inv;
  const rows = [...assets].sort((x, y) => C.assetValue(y) - C.assetValue(x)).map(a => {
    const ra = R.ofAsset(a), on = R.isOn(a), why = ra.rate == null ? R.whyNot(a) : '';
    return `<button class="rd-row" data-asset="${a.id}"><span class="grow" style="min-width:0"><b class="truncate">${esc(a.name)}</b><span class="xs muted">${esc(a.asset_type)}${ra.trades > 1 ? ` · ${ra.trades} trades` : ra.trades === 1 ? ' · 1 trade' : ''}${on ? '' : ' · not counted'}</span></span>
      <span class="rd-v"><span class="small">${inr(C.assetValue(a))}</span>${ra.rate != null ? R.tag(ra, on ? '' : 'off') : `<span class="xs muted">${esc(why || '—')}</span>`}</span></button>`; }).join('');
  sheet(title, `<div class="rd">
    <div class="rd-top" ${color ? `style="--c:${color}"` : ''}><div><span class="label">${r.rate == null ? 'Return' : R.label(r) === 'Abs.' ? 'Absolute return' : R.label(r) + ' · yearly return'}</span>
      <p class="rd-big ${r.rate == null ? 'muted' : r.rate >= 0 ? 'pos' : 'neg'}">${R.fmt(r)}</p><p class="xs muted" style="margin:0">${r.rate == null ? 'Not enough dated buys to work it out yet.' : esc(R.hint(r))}</p></div></div>
    <div class="rd-kpis"><div><span class="label">Invested</span><p>${inr(inv)}</p></div><div><span class="label">Current</span><p>${inr(val)}</p></div><div><span class="label">P&amp;L</span><p class="${pl >= 0 ? 'pos' : 'neg'}">${money(pl)}<span class="xs"> ${inv ? pct(pl / inv, 1) : ''}</span></p></div></div>
    ${r.used.length ? `<p class="xs muted rd-how">${r.used.length} holding${r.used.length === 1 ? '' : 's'} counted${r.skipped.length ? ` · ${r.skipped.length} switched off` : ''}${r.missing.length ? ` · <b>${r.missing.length} left out: no purchase date</b>` : ''}. ${r.kind === 'CAGR' ? 'One amount in and one value back, so this is CAGR.' : r.kind === 'XIRR' ? `${r.flows} dated amounts in total (buys, sales, dividends and today's values), so this is XIRR: all pooled into one list and solved together, not an average of each holding's return.` : ''}</p>` : ''}
    <p class="pk-h">Holdings</p><div class="pk-card">${rows || '<p class="muted small" style="padding:1rem">Nothing here yet.</p>'}</div>
    <div class="pk-foot"><button type="button" class="btn ghost grow" data-retedit>${icon('sliders', 'icon-svg i14')} What counts</button></div></div>`, { sub, onMount(el, close) {
    el.onclick = e => {
      const id = e.target.closest('[data-asset]')?.dataset.asset; if (id) { close(); return nav(`#/wealth/asset/${encodeURIComponent(id)}`); }
      if (e.target.closest('[data-retedit]')) { close(); settings(onDone, { only: assets, title }); }
    };
  } });
}

/** Returns settings. only: limit the holdings list to one group (a portfolio, a class) — the choices are still saved per holding. */
export function settings(onDone, { only = null, title = '' } = {}) {
  const c = R.cfg(), list = only || holdings(), draft = { ...c, on: { ...c.on } };
  const rowFor = a => { const ra = R.ofAsset(a), why = ra.rate == null ? R.whyNot(a) : '';
    return `<label class="pk-row"><span class="pk-ic" style="color:${CLASS_COLORS[a.category] || 'var(--muted)'}">${lucide(CLS_IC[a.category] || 'circle-dashed', 'icon-svg i16')}</span><span class="pk-t"><b>${esc(a.name)}</b><span>${ra.rate != null ? `${R.label(ra)} ${R.fmt(ra)} · ${ra.trades} trade${ra.trades === 1 ? '' : 's'}` : esc(why || 'Can\'t be worked out yet')}</span></span>
      <span class="pk-v">${inr(C.assetValue(a))}</span><input type="checkbox" class="toggle" value="${a.id}" ${R.isOn(a, draft) ? 'checked' : ''} aria-label="Count ${esc(a.name)}"></label>`; };
  const groups = ASSET_CLASSES.map(k => [k, list.filter(a => a.category === k)]).filter(([, x]) => x.length);
  const seg = (k, opts) => `<div class="wseg ret-seg" data-k="${k}">${opts.map(([v, l]) => `<button type="button" data-v="${v}" class="${draft[k] === v ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  sheet('Returns', `<div class="pk ret-set">
    <div class="pk-sum"><span class="xs muted">${only ? esc(title) + ' · ' : 'All your investments · '}with these choices</span><b id="rs-big"></b><span class="xs muted" id="rs-sub"></span></div>
    <p class="pk-h">How the yearly return is named</p>
    ${seg('mode', [['auto', 'CAGR or XIRR'], ['xirr', 'Always XIRR']])}
    <p class="hint" id="rs-mode"></p>
    <p class="pk-h">Holdings under a year old</p>
    <div class="pk-card ret-opts" data-k="short">${[
      ['auto', 'Automatic', 'Recommended', 'Under a year: plain gain % (Abs.). A year or more: yearly return (XIRR or CAGR). A yearly rate over a few weeks exaggerates: 3% in 2 months would read as 19% a year.'],
      ['annual', 'Always yearly rate', '', 'XIRR or CAGR from day one, even for a fund bought last month. Expect big swings until a year has passed.'],
      ['plain', 'Always plain %', '', 'Total gain on what you put in, however long you have held it. Easy to read but ignores time: 50% over 10 years shows as 50%.']]
      .map(([v, t, b, d]) => `<button type="button" class="ro-opt ${draft.short === v ? 'on' : ''}" data-v="${v}"><span class="ro-dot"></span><span class="grow"><b>${t}${b ? ` <span class="chip-mini green">${b}</span>` : ''}</b><span>${d}</span></span></button>`).join('')}</div>
    <div class="pk-card" style="margin-top:.75rem"><label class="pk-row"><span class="pk-ic">${icon('repeat', 'icon-svg i16')}</span><span class="pk-t"><b>Count sold holdings</b><span>For a lifetime return</span></span><input type="checkbox" class="toggle" id="rs-closed" ${draft.closed ? 'checked' : ''}></label></div>
    <p class="hint" style="margin:1rem 0 0">Switch off anything that shouldn't be in the return, like a loan you gave or a holding without real dates. The numbers themselves are always worked out from your trades.</p>
    ${groups.map(([k, xs]) => `<p class="pk-h">${esc(k)}</p><div class="pk-card">${xs.map(rowFor).join('')}</div>`).join('') || '<p class="muted small">No holdings yet.</p>'}
    <div class="pk-foot"><button type="button" class="btn ghost" data-reset>Reset</button><button type="button" class="btn grow" data-save>Save</button></div></div>`, { onMount(el, close) {
    const read = () => { for (const i of el.querySelectorAll('.pk-row input[value]')) { const a = S.get('Assets', i.value); if (!a) continue; if (i.checked === R.defaultOn(a)) delete draft.on[a.id]; else draft.on[a.id] = i.checked; } draft.closed = el.querySelector('#rs-closed').checked; };
    const paint = () => {
      read(); const r = R.returnOf(only ? only : S.all('Assets'), { c: draft });
      el.querySelector('#rs-big').innerHTML = r.rate == null ? '—' : `<span class="${r.rate >= 0 ? 'pos' : 'neg'}">${R.label(r)} ${R.fmt(r)}</span>`;
      el.querySelector('#rs-sub').textContent = `${r.used.length} counted${r.skipped.length ? ` · ${r.skipped.length} off` : ''}${r.missing.length ? ` · ${r.missing.length} without a date` : ''}`;
      el.querySelector('#rs-mode').textContent = draft.mode === 'auto' ? 'One buy and nothing back yet (a house, an FD, a lump sum) shows CAGR. More buys, a sale or a dividend (SIPs, top-ups, dividend stocks) show XIRR. With one buy and one value both give the same number.' : 'Everything is labelled XIRR. For a single buy, XIRR equals CAGR.';
    };
    el.addEventListener('change', paint);
    el.addEventListener('click', e => { const b = e.target.closest('.ret-seg button, .ret-opts .ro-opt'); if (!b) return; draft[b.closest('[data-k]').dataset.k] = b.dataset.v; b.parentNode.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); paint(); });
    paint();
    el.querySelector('[data-reset]').onclick = () => { const on = { ...c.on }; if (only) only.forEach(a => delete on[a.id]); R.saveCfg(only ? { ...c, on } : { ...R.RET_DEFAULT }); close(); toast('Returns reset'); onDone?.(); };
    el.querySelector('[data-save]').onclick = () => { read(); R.saveCfg(draft); close(); toast('Returns updated'); onDone?.(); };
  } });
}

/** One holding: its return, how it was worked out (every dated flow), and whether it counts in the bigger totals. */
export function assetSheet(a, onDone) {
  const r = R.ofAsset(a), f = R.flowsOf(a) || [], foreign = a.currency && a.currency !== 'INR', rl = foreign ? R.ofAsset(a, { local: true }) : null;
  const c = R.cfg(), on = R.isOn(a, c), d = x => new Date(x + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  const rows = [...f].sort((x, y) => x.date.localeCompare(y.date)).map(x => `<div class="rf-row"><span class="xs muted">${d(x.date)}</span><span class="small">${x.end ? 'Value today' : x.amount < 0 ? 'Invested' : x.trade ? 'Sold' : 'Received'}</span><b class="small ${x.amount < 0 ? '' : 'pos'}">${x.amount < 0 ? '−' : '+'}${inr(Math.abs(x.amount), { full: true })}</b></div>`).join('');
  sheet('Return', `<div class="rd">
    <div class="rd-top"><div><span class="label">${r.rate == null ? 'Return' : r.kind === 'ABS' ? 'Absolute return' : R.label(r) + ' · yearly return'}</span>
      <p class="rd-big ${r.rate == null ? 'muted' : r.rate >= 0 ? 'pos' : 'neg'}">${R.fmt(r)}</p><p class="xs muted" style="margin:0">${r.rate == null ? esc(R.whyNot(a) || 'Not enough dated buys yet.') : esc(R.hint(r))}</p>
      ${rl?.rate != null ? `<p class="xs" style="margin:.5rem 0 0"><span class="muted">In ${esc(a.currency)}, without the rupee move:</span> <b class="${rl.rate >= 0 ? 'pos' : 'neg'}">${R.label(rl)} ${R.fmt(rl)}</b></p>` : ''}</div></div>
    ${rows ? `<p class="pk-h">Money in and out${foreign ? ' (in ₹ at each trade\'s rate)' : ''}</p><div class="pk-card rf">${rows}</div>` : ''}
    <div class="pk-card" style="margin-top:1rem"><label class="pk-row"><span class="pk-t"><b>Count in overall returns</b><span>Asset class, portfolio and dashboard returns</span></span><input type="checkbox" class="toggle" id="ra-on" ${on ? 'checked' : ''}></label></div>
    <p class="hint" style="margin:.75rem 0 0">${r.kind === 'CAGR' ? 'One buy and nothing else back yet, so this is CAGR: the steady yearly rate from what you paid to what it\'s worth today.' : r.kind === 'XIRR' ? 'More than one buy, a sale or a dividend, so this is XIRR: every amount counts from its own date, like a CAGR for many dates.' : ''} Edit a trade or the purchase date to change it.</p></div>`, { onMount(el) {
    el.querySelector('#ra-on').onchange = e => { const c2 = R.cfg(); if (e.target.checked === R.defaultOn(a)) delete c2.on[a.id]; else c2.on[a.id] = e.target.checked; R.saveCfg(c2); toast(e.target.checked ? 'Counted in overall returns' : 'Left out of overall returns'); onDone?.(); };
  } });
}
