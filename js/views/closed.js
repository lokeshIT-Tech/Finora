// Completed holdings: the full story of something you no longer hold, and the list of all of them.
import * as S from '../store.js';
import * as C from '../calc.js';
import * as R from '../returns.js';
import { inr, pct, esc, sheet, niceDate, privacy, fmtNum, fmtUnits, CLASS_COLORS } from '../ui.js';
import { icon } from '../icons.js';
import { isDeposit, bankOf } from './deposits.js';

const DEPOSIT_LIKE = /FD|Deposit|Bond|Debenture|Savings|PPF|EPF/i;
const day = d => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const money = v => inr(v, { full: true });
const span = (from, to) => {
  const n = Math.max(0, Math.round((new Date(to) - new Date(from)) / 864e5)), y = Math.floor(n / 365), m = Math.floor((n % 365) / 30.4);
  return n < 91 ? `${n} day${n === 1 ? '' : 's'}` : [y && `${y} year${y > 1 ? 's' : ''}`, m && `${m} month${m > 1 ? 's' : ''}`].filter(Boolean).join(' ');
};

/** How a finished holding ended, in the words that fit it. */
export function endedAs(a, sell) {
  if (a.asset_type === 'Loan Given') return 'Repaid';
  if (!isDeposit(a)) return 'Sold';
  const note = String(sell?.note || '');
  return /early/i.test(note) ? 'Withdrawn early' : /renew/i.test(note) ? 'Renewed' : 'Matured';
}
export const tradeLabel = (a, t) => t.kind === 'buy' ? (a.asset_type === 'Loan Given' ? 'Lent' : t.note === 'Instalment' ? 'Instalment' : 'Invested')
  : t.kind === 'dividend' ? (/interest/i.test(t.note || '') ? 'Interest' : 'Dividend') : endedAs(a, t);

/** Totals in rupees from the holding's trades. */
export function summary(a, trades) {
  const inRs = t => (Number(t.amount) || C.tradeValue(t)) * (a.currency && a.currency !== 'INR' ? Number(t.fx_rate) || C.fxRate(a.currency) : 1);
  const of = (...k) => trades.filter(t => k.includes(t.kind)), sum = xs => xs.reduce((s, t) => s + inRs(t), 0);
  const buys = of('buy'), outs = of('sell', 'repay'), divs = of('dividend');
  const fallback = C.assetInvested(a);
  const invested = sum(buys) || outs.reduce((s, t) => s + (Number(t.cost) || 0), 0) || fallback;
  const got = outs.length ? sum(outs) : fallback + (Number(a.realized_gain) || 0);
  const income = sum(divs), profit = got + income - invested;
  const dates = trades.map(t => t.date).filter(Boolean).sort();
  const start = [a.bought_on, dates[0]].filter(Boolean).sort()[0] || String(a.created_at || C.today()).slice(0, 10);
  const last = [...outs].sort((x, y) => x.date.localeCompare(y.date)).pop();
  const end = last?.date || dates[dates.length - 1] || String(a.updated_at || C.today()).slice(0, 10);
  const names = xs => [...new Set(xs.map(t => S.get('Accounts', t.account_id)?.name).filter(Boolean))].join(', ');
  // An older holding may have its purchase only as a bank entry, without a purchase row.
  const paid = S.all('Transactions').filter(t => t.type === 'Expense' && String(t.tags || '').split(',').includes(`asset:${a.id}`));
  return { invested, got, income, profit, start, end, last, from: names(buys) || names(paid), to: names([...outs, ...divs]) };
}

/** The completed holding page. `trades` newest first, `details` are [label, value] pairs about the product. */
export function completedPage(a, trades, details) {
  const s = summary(a, trades), up = s.profit >= 0, loan = a.asset_type === 'Loan Given', ret = R.ofAsset(a);
  const interest = DEPOSIT_LIKE.test(a.asset_type) || loan;
  const cell = (k, v, cls = '') => v ? `<div><span class="micro">${k}</span><p class="${cls}">${esc(v)}</p></div>` : '';
  const foreign = a.currency && a.currency !== 'INR';
  const row = t => {
    const acc = S.get('Accounts', t.account_id)?.name, out = t.kind !== 'buy';
    const v = C.tradeValue(t), rs = v * (foreign ? Number(t.fx_rate) || C.fxRate(a.currency) : 1);
    const info = [Number(t.units) && !privacy.hidden ? `${fmtUnits(t.units)} × ${fmtNum(t.price, 2, 4)}` : '', acc ? `${out ? 'to' : 'from'} ${esc(acc)}` : '',
      Number(t.charges) > 0 ? `charges ${foreign ? `${esc(a.currency)} ${fmtNum(t.charges, 0, 2)}` : money(t.charges)}` : ''].filter(Boolean).join(' · ');
    return `<div class="tl-row ${t.tx ? '' : 'tap'}" ${t.tx ? '' : `data-trow="${t.id}"`}><span class="tl-dot ${out ? 'in' : ''}"></span>
      <div class="grow" style="min-width:0"><b>${tradeLabel(a, t)}</b><span class="xs muted">${day(t.date)}${info ? ' · ' + info : ''}</span></div>
      <b class="${out ? 'pos' : ''}" style="white-space:nowrap">${out ? '+' : ''}${money(rs)}</b>
      ${t.tx ? '' : `<button class="icon-btn" data-trade="${t.id}" aria-label="Trade actions">${icon('more')}</button>`}</div>`;
  };
  return `
    <div class="pg-head" style="margin-bottom:.75rem"><div style="min-width:0"><h1>${esc(a.name)}</h1><p class="page-sub">${esc(a.asset_type)} · completed</p></div>
      <div class="pg-act"><button class="hbtn plain" data-t="back" aria-label="Back">${icon('chevr', 'icon-svg i16 flip')}</button><button class="hbtn plain" data-t="kebab" aria-label="More">${icon('more', 'icon-svg i16')}</button></div></div>
    <section class="card done-hero"><div class="row between start"><span class="type-tag" style="background:color-mix(in srgb, ${CLASS_COLORS[a.category] || '#999'} 14%, var(--card));color:${CLASS_COLORS[a.category] || 'var(--muted)'}">${esc(a.category)}</span>
        <span class="done-pill">${icon('check', 'icon-svg i12')} ${endedAs(a, s.last)} · ${day(s.end)}</span></div>
      <span class="label" style="display:block;margin-top:.875rem">You got back</span>
      <p class="big" style="font-size:1.875rem;margin:.125rem 0 .875rem">${money(s.got + s.income)}</p>
      <div class="done-three"><div><span class="micro">${loan ? 'Lent' : 'Invested'}</span><p>${money(s.invested)}</p></div>
        <div><span class="micro">${up ? (interest ? 'Interest earned' : 'Profit') : 'Loss'}</span><p class="${up ? 'pos' : 'neg'}">${inr(s.profit, { sign: true, full: true })}</p></div>
        <div><span class="micro">Return</span><p class="${up ? 'pos' : 'neg'}">${s.invested ? (up ? '+' : '') + pct(s.profit / s.invested, 1) : '—'}</p></div></div>
      ${ret.rate != null ? `<button class="ret-line" data-t="ret" style="margin-top:.75rem">${R.tag(ret)}${icon('chevr', 'icon-svg i12 muted')}</button>` : ''}</section>
    <section class="card"><p class="label" style="margin-bottom:.75rem">Summary</p><div class="det-grid">
      ${cell('Started on', day(s.start))}${cell('Ended on', day(s.end))}${cell('Held for', span(s.start, s.end))}
      ${isDeposit(a) ? cell('Bank account', S.get('Accounts', bankOf(a))?.name) : ''}
      ${cell('Interest rate', a.interest_rate ? a.interest_rate + '% a year' : '')}${cell('Paid from', s.from)}${cell('Money received in', s.to)}
      ${s.income ? cell(interest ? 'Paid out on the way' : 'Dividends', money(s.income)) : ''}</div></section>
    <section class="card p0"><p class="label" style="padding:1rem 1rem .25rem">What happened</p>${[...trades].reverse().map(row).join('') || '<p class="xs muted" style="padding:0 1rem 1rem">No entries recorded.</p>'}</section>
    <section class="card"><p class="label" style="margin-bottom:.75rem">Details</p><div class="det-grid">${details.map(([k, x]) => `<div><span class="micro">${esc(k)}</span><p>${esc(x)}</p></div>`).join('')}${a.notes ? `<div class="det-note"><span class="micro">Notes</span><p>${esc(a.notes)}</p></div>` : ''}</div></section>`;
}

/** Every completed holding, newest first; tapping one opens its page. */
export function pastSheet(list, open) {
  const rows = list.map(a => ({ a, s: summary(a, S.all('Trades').filter(t => t.asset_id === a.id)) })).sort((x, y) => y.s.end.localeCompare(x.s.end));
  sheet('Past holdings', `<div class="past-list">${rows.map(({ a, s }) => `<button type="button" class="past-row" data-past="${a.id}">
    <span class="grow" style="min-width:0"><b class="truncate">${esc(a.name)}</b><span class="xs muted">${esc(a.asset_type)} · ${day(s.end)}</span></span>
    <span style="text-align:right"><b>${money(s.got + s.income)}</b><span class="xs ${s.profit >= 0 ? 'pos' : 'neg'}">${inr(s.profit, { sign: true, full: true })}</span></span></button>`).join('')}</div>`,
    { sub: `${list.length} completed`, onMount(el, close) { el.addEventListener('click', e => { const id = e.target.closest('[data-past]')?.dataset.past; if (id) { close(); setTimeout(() => open(id), 250); } }); } });
}
