// Dashboard layout: which cards the Overview shows and in what order. Saved in your sheet's Settings tab (`dash_layout`),
// so it follows you to every device. The extra cards (charts, portfolios, bills…) live here.
import * as S from '../store.js';
import * as C from '../calc.js';
import * as PF from '../portfolios.js';
import * as R from '../returns.js';
import * as SE from '../sipengine.js';
import { groupBars, inr, pct, esc, barChart, lineChart, pie, CLASS_COLORS, niceDate } from '../ui.js';
import { icon } from '../icons.js';

/** [key, name, what it shows, on by default, top area?] */
export const WIDGETS = [
  ['networth', 'Net worth', 'Your net worth today and the change since your last snapshot', true, true],
  ['nwtrend', 'Net worth chart', 'Your net worth over time, from your snapshots', true, true],
  ['quick', 'Quick add', 'Buttons for expense, asset, snapshot and import', true, true],
  ['month', 'This month', 'Money in, out and saved, with your budget pace', true, true],
  ['recent', 'Recent activity', 'Your last few entries', true, true],
  ['fixes', 'Quick fixes', 'Small things to tidy up, like missing loan terms', true, false],
  ['wealth', 'Wealth', 'Assets vs liabilities by class', true, false],
  ['inv', 'Investments', 'Gain, invested vs value, top holdings', true, false],
  ['goals', 'Goals', 'SIP your goals need vs what you invest, and each goal\'s progress', true, false],
  ['cashflow', 'Income vs spending', 'Bar chart of the last 6 months', true, false],
  ['alloc', 'Asset allocation', 'Donut of your holdings by class, with targets', true, false],
  ['portfolios', 'Portfolios', 'India / US / Gold (or your own groups) with P&L', false, false],
  ['spend', 'Top spending', 'Where this month\'s money went', false, false],
  ['upcoming', 'Upcoming: bills, SIPs & EMIs', 'Processing orders, recurring items, SIPs, loan EMIs, card dues and maturities in the next 30 days', true, false],
];
export const isTop = k => !!WIDGETS.find(w => w[0] === k)?.[4];

/** Saved order + on/off, with any newer cards added in their default state. */
export function layout() {
  const saved = S.settingJSON('dash_layout', null), out = [];
  if (Array.isArray(saved)) for (const [k, on] of saved) if (WIDGETS.some(w => w[0] === k) && !out.some(x => x[0] === k)) out.push([k, !!on]);
  for (const w of WIDGETS) if (!out.some(x => x[0] === w[0])) out.push([w[0], w[3]]);
  // v70 split the net worth card in two: older saved layouts get the chart right under the number, shown if the number is.
  if (Array.isArray(saved) && !saved.some(x => x[0] === '_v2')) { const i = out.findIndex(x => x[0] === 'nwtrend'), nw = out.find(x => x[0] === 'networth');
    const [t] = out.splice(i, 1); t[1] = t[1] || !!nw?.[1]; out.splice(out.findIndex(x => x[0] === 'networth') + 1, 0, t); }
  return out;
}
export const shown = k => layout().find(x => x[0] === k)?.[1] ?? true;
export const saveLayout = l => S.setSetting('dash_layout', JSON.stringify([...l.filter(x => x[0] !== '_v2'), ['_v2', 1]]));
export const resetLayout = () => S.setSetting('dash_layout', '');

const head = (label, href, link = 'Details →') => `<div class="row between base" style="margin-bottom:.75rem"><span class="label">${label}</span>${href ? `<a class="arrow-link" href="${href}">${link}</a>` : ''}</div>`;

function cashflow() {
  const months = Array.from({ length: 6 }, (_, i) => C.addMonths(C.ym(), i - 5));
  const rows = months.map(m => ({ m, ...C.totals(C.txInRange(...C.monthRange(m))) }));
  if (!rows.some(r => r.income || r.spending)) return `<section class="card">${head('Income vs spending', '#/money/insights')}<p class="muted small">Log income and expenses to see the last 6 months here.</p></section>`;
  const lbl = m => new Date(m + '-01T00:00:00').toLocaleDateString('en-IN', { month: 'short' });
  const shown = rows.slice(Math.min(rows.findIndex(r => r.income || r.spending), rows.length - 3));   // start at the first month with entries (at least 3 months)
  const groups = shown.map(r => ({ label: lbl(r.m), values: [{ name: 'Income', value: r.income, color: 'var(--pos)' }, { name: 'Spending', value: r.spending, color: 'var(--neg)' }] }));
  const avgSave = shown.reduce((s, r) => s + r.income - r.spending, 0) / shown.length;
  return `<section class="card">${head(`Income vs spending · ${shown.length} months`, '#/money/insights')}
    ${groupBars(groups, { h: 170 })}
    <div class="row wrap xs" style="gap:.25rem 1rem;margin-top:.375rem"><span class="row" style="gap:.375rem"><span class="sq" style="background:var(--pos)"></span>Income</span><span class="row" style="gap:.375rem"><span class="sq" style="background:var(--neg)"></span>Spending</span>
      <span class="grow" style="text-align:right">Saved on average <b class="${avgSave >= 0 ? 'pos' : 'neg'}">${inr(avgSave)}</b>/mo</span></div></section>`;
}
function alloc() {
  const thr = (Number(S.setting('rebalance_threshold')) || 5) / 100;
  const { by, total } = C.allocation(); if (!total) return `<section class="card">${head('Asset allocation', '#/wealth?tab=allocation')}<p class="muted small">Add holdings to see your mix.</p></section>`;
  const t = S.settingJSON('allocation_targets', {}), rows = Object.entries(by).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  return `<section class="card">${head('Asset allocation', '#/wealth?tab=allocation&view=asset&by=class', 'Details →')}
    <div class="dash-alloc"><div class="pie-box">${pie(rows.map(([k, v]) => ({ label: k, value: v, color: CLASS_COLORS[k] || '#64748b' })), 'Asset allocation')}</div>
    <div class="grow">${rows.map(([k, v]) => { const tg = Number(t[k]) || 0, d = v / total - tg / 100; return `<div class="legend-row"><span class="sq" style="background:${CLASS_COLORS[k] || '#64748b'}"></span><span class="grow truncate">${esc(k)}</span><span class="p">${pct(v / total, 1)}</span>${tg ? `<span class="xs ${({ g: 'pos', a: 'amber', r: 'neg' })[C.gapTone(d)]}" style="width:3.25rem;text-align:right">${d >= 0 ? '+' : '−'}${(Math.abs(d) * 100).toFixed(0)}%</span>` : ''}</div>`; }).join('')}
      ${Object.keys(t).length ? `<p class="xs muted" style="margin:.375rem 0 0">± is how far each class is from its target: green within ${pct(C.gapBands().g)}, amber up to ${pct(C.gapBands().a)}, red beyond.</p>` : ''}</div></div></section>`;
}
function portfolios() {
  const P = PF.summary(); if (!P.rows.length) return '';
  return `<section class="card">${head('Portfolios', '#/wealth?tab=allocation&view=asset&by=portfolio', 'Details →')}
    ${P.rows.sort((a, b) => b.val - a.val).map(x => `<div class="dash-pf"><div class="row between"><b class="small truncate">${esc(x.name)}</b><span class="small">${inr(x.val)} <span class="xs ${x.pl >= 0 ? 'pos' : 'neg'}">${x.pl >= 0 ? '+' : '−'}${inr(Math.abs(x.pl))} (${x.inv ? pct(x.pl / x.inv, 1) : '—'})</span></span></div>
      <div class="bar" style="height:5px;margin:.375rem 0 0"><span style="width:${x.share * 100}%" data-tip="${esc(x.name)}: ${pct(x.share, 1)}"></span>${x.t != null ? `<i class="tick" style="left:${x.t * 100}%" data-tip="Target ${pct(x.t)}"></i>` : ''}</div>
      <div class="row between xs muted" style="margin-top:.25rem"><span class="row" style="gap:.375rem">Invested ${inr(x.inv)}${R.tag(R.returnOf(x.items), 'sm')}</span><span>${pct(x.share, 1)}${x.t != null ? ` of ${pct(x.t)} target` : ''}</span></div></div>`).join('')}</section>`;
}
function nwtrend() {
  const sn = C.snapshots().slice(-24);
  if (sn.length < 2) return `<section class="card">${head('Net worth chart', '#/wealth?tab=insights&view=snapshots', 'Snapshots →')}<p class="muted small">Take a snapshot each month and your net worth chart builds up here.</p></section>`;
  return `<section class="card">${head('Net worth chart', '#/wealth?tab=insights&view=snapshots', 'History →')}${lineChart(sn.map(s => ({ label: new Date(s.date).toLocaleDateString('en-IN', { month: 'short', year: '2-digit' }), value: Number(s.net_worth) })), { h: 160, dots: sn.length < 14 })}</section>`;
}
function spend() {
  const list = C.spendByCategory(C.txInRange(...C.monthRange(C.ym()))).slice(0, 5), tot = list.reduce((s, [, v]) => s + v, 0);
  return `<section class="card">${head('Top spending this month', '#/money/insights')}
    ${list.length ? list.map(([c, v]) => `<div class="dash-pf"><div class="row between small"><span class="truncate">${esc(c)}</span><b>${inr(v)}</b></div><div class="bar" style="height:5px;margin:.375rem 0 0"><span style="width:${v / list[0][1] * 100}%;background:var(--neg)" data-tip="${esc(c)}: ${pct(v / tot)} of the top 5"></span></div></div>`).join('') : '<p class="muted small">No spending logged this month.</p>'}</section>`;
}
function upcoming() {
  const end = new Date(C.today()); end.setDate(end.getDate() + 30); const lim = end.toISOString().slice(0, 10), t0 = C.today(), items = [];
  for (const r of S.all('Recurring').filter(r => r.active)) { const d = r.category === 'Investment' && r.asset_id ? SE.nextSip(r) : C.dueDates(r)[0] || C.nextDue(r); if (d && d <= lim) items.push({ d, t: r.description, v: (r.type === 'Income' ? '+' : '') + inr(r.amount), cls: r.type === 'Income' ? 'pos' : '', tag: d < t0 ? 'Overdue' : r.category === 'Investment' && r.asset_id ? 'SIP' : '' }); }
  for (const l of S.all('Liabilities').filter(l => l.status !== 'closed')) { const T = C.loanTerms(l);
    if (T?.next && T.next <= lim && !S.all('Recurring').some(r => r.active && r.category === 'EMI & Loans' && (r.description || '').includes(l.name))) items.push({ d: T.next, t: `EMI · ${l.name}`, v: inr(l.emi || T.emi), tag: 'EMI' });
    if (l.type === 'Credit Card' && l.due_date >= t0 && l.due_date <= lim) items.push({ d: l.due_date, t: `Card due · ${l.name}`, v: inr(l.min_due || l.outstanding), tag: 'Card' }); }
  for (const a of C.activeAssets()) if (a.maturity_date && a.maturity_date >= t0 && a.maturity_date <= lim) items.push({ d: a.maturity_date, t: `${a.name} matures`, v: inr(C.assetValue(a)), cls: 'pos', tag: 'Maturity' });
  for (const o of S.all('Orders')) { const a = S.get('Assets', o.asset_id); if (a) items.push({ d: o.date, t: `${o.kind === 'sell' ? 'Sell' : 'Buy'} · ${a.name}`, v: Number(o.amount) ? inr(o.amount) : `${Number(o.units)} u`, tag: 'Processing' }); }
  items.sort((x, y) => x.d.localeCompare(y.d));
  return `<section class="card">${head('Next 30 days', '#/money/recurring', 'Recurring →')}
    ${items.length ? items.slice(0, 8).map(x => `<div class="row between small dash-due"><span class="truncate ${x.muted ? 'muted' : ''}"><span class="xs muted" style="display:inline-block;width:3.75rem">${new Date(x.d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</span>${esc(x.t)}${x.tag ? ` <span class="chip-mini ${x.tag === 'Overdue' ? 'neg' : ''}">${x.tag}</span>` : ''}</span><b class="${x.cls || ''}">${x.v}</b></div>`).join('')
      + (items.length > 8 ? `<p class="xs muted" style="margin:.375rem 0 0">+${items.length - 8} more</p>` : '')
      : '<p class="muted small">Nothing due in the next 30 days. Set up salary, bills and SIPs in Recurring.</p>'}</section>`;
}
export const EXTRA = { cashflow, alloc, portfolios, nwtrend, spend, upcoming };

/** Settings → Dashboard: switch cards on/off and move them up or down. */
export function settingsHtml() {
  const l = layout();
  return `<section class="card"><h2>Overview cards <span class="scope">${esc(settingsHtml.profile || 'This profile')} only</span></h2><p class="hint">Pick what this profile's Overview shows and the order. Each profile has its own dashboard: switch profile at the top to set up another one. Saved to the profile's Google Sheet, so every device gets the same dashboard.</p>
    <ul class="dash-set">${l.map(([k, on], i) => { const w = WIDGETS.find(x => x[0] === k); return `<li class="${on ? '' : 'off'}"><div class="grow" style="min-width:0"><b class="small">${esc(w[1])}</b>${w[4] ? ' <span class="chip-mini">Top</span>' : ''}<span class="xs muted" style="display:block">${esc(w[2])}</span></div>
      <button class="icon-btn" data-dmv="${i}|-1" aria-label="Move ${esc(w[1])} up" ${i ? '' : 'disabled'}>${icon('chev', 'icon-svg i14 flip')}</button><button class="icon-btn" data-dmv="${i}|1" aria-label="Move ${esc(w[1])} down" ${i < l.length - 1 ? '' : 'disabled'}>${icon('chev', 'icon-svg i14')}</button>
      <input type="checkbox" class="toggle" data-don="${esc(k)}" ${on ? 'checked' : ''} aria-label="Show ${esc(w[1])}"></li>`; }).join('')}</ul>
    <div class="row gap" style="margin-top:.75rem"><a class="btn ghost grow" href="#/">See Overview</a><button class="btn ghost" data-dreset>Reset to default</button></div></section>`;
}
export function settingsBind(root, rerender) {
  root.addEventListener('click', e => {
    const mv = e.target.closest('[data-dmv]')?.dataset.dmv;
    if (mv) { const [i, d] = mv.split('|').map(Number), l = layout(), j = i + d; if (j < 0 || j >= l.length) return; [l[i], l[j]] = [l[j], l[i]]; saveLayout(l); rerender(); }
    if (e.target.closest('[data-dreset]')) { resetLayout(); rerender(); }
  });
  root.addEventListener('change', e => { const k = e.target.dataset.don; if (!k) return; saveLayout(layout().map(([x, on]) => [x, x === k ? e.target.checked : on])); rerender(); });
}
