// Returns: one annual % for a holding, an asset class, a portfolio or everything, worked out from the real money in and out.
// • One buy (a house, an FD, a single lump sum)          → CAGR
// • More than one buy or any sell (SIPs, top-ups)        → XIRR
// With a single buy the two give the same number; XIRR is CAGR extended to many dates, so the label tells you which case it is.
// Dividends, interest paid out and sale proceeds count as money back. Foreign holdings use the rupee rate of each trade.
import * as S from './store.js';
import * as C from './calc.js';
import { pct, esc } from './ui.js';

export const RET_DEFAULT = { mode: 'auto', short: 'auto', closed: false, on: {} };
/** Settings for this profile: mode 'auto' | 'xirr'; short 'auto' (under a year plain %, a year or more yearly) | 'annual' | 'plain';
 *  closed (count sold holdings); on {assetId: bool}. */
export function cfg() { const c = { ...RET_DEFAULT, ...S.settingJSON('ret_cfg', {}) }; c.on ||= {}; if (!['auto', 'annual', 'plain'].includes(c.short)) c.short = 'auto'; return c; }
export function saveCfg(c) { S.setSetting('ret_cfg', JSON.stringify(c)); }
/** Loans you gave are left out unless you switch them on: what comes back is repayment, not a return. */
export const defaultOn = a => a.asset_type !== 'Loan Given';
export const isOn = (a, c = cfg()) => (a.id in c.on ? !!c.on[a.id] : defaultOn(a));

const YEAR = 365 * 864e5;
const days = (a, b) => (new Date(b) - new Date(a)) / 864e5;

/** Money in (−) and out (+) for one holding, with today's value as the last inflow. null when it can't be worked out.
 *  local: in the holding's own currency (for a US-only view) instead of rupees. */
export function flowsOf(a, { local = false } = {}) {
  const foreign = a.currency && a.currency !== 'INR' && !local, fxNow = C.fxRate(a.currency || 'INR'), avg = foreign ? C.avgFx(a) || fxNow : 1;
  const trs = S.all('Trades').filter(t => t.asset_id === a.id && ['buy', 'sell', 'dividend', 'repay'].includes(t.kind) && Number(t.amount));
  const rate = t => foreign ? (Number(t.fx_rate) || avg) : 1;
  // An "Opening position" made from what you typed, with no purchase date, isn't a real date: returns would start the day you added it.
  const fake = t => t.note === 'Opening position' && !a.bought_on && t.date >= String(a.created_at || '9999').slice(0, 10);
  if (trs.some(fake)) return null;
  const f = trs.map(t => ({ date: t.date, amount: (t.kind === 'buy' ? -1 : 1) * Number(t.amount) * rate(t), trade: t.kind === 'buy' || t.kind === 'sell' }));
  for (const tx of S.all('Transactions')) if (tx.type === 'Income' && tx.category === 'Dividend' && (tx.tags || '').includes(`asset:${a.id}`) && !trs.some(o => o.tx_id === tx.id))
    f.push({ date: tx.date, amount: Number(tx.amount) || 0 });
  if (!f.some(x => x.amount < 0)) {   // no buy recorded: a one-off holding (FD, property, EPF…) from its purchase date and amount
    const inv = local && a.currency && a.currency !== 'INR' ? Number(a.invested) || 0 : C.assetInvested(a);
    if (!a.bought_on || !(inv > 0)) return null;
    f.unshift({ date: a.bought_on, amount: -inv, trade: true });
  }
  const v = a.status === 'closed' ? 0 : local && a.currency && a.currency !== 'INR' ? Number(a.current_value) || 0 : C.assetValue(a);
  if (v > 0) f.push({ date: C.today(), amount: v, end: true });
  return f;
}

/** Why a holding has no return yet, in plain words (or '' when it has one). */
export function whyNot(a) {
  if (!C.assetInvested(a) && !S.all('Trades').some(t => t.asset_id === a.id)) return 'No invested amount';
  const trs = S.all('Trades').filter(t => t.asset_id === a.id);
  if (!a.bought_on && (!trs.length || trs.every(t => t.note === 'Opening position'))) return 'Add a purchase date';
  return '';
}

/** Return for a set of holdings. Gives { rate, kind: 'XIRR'|'CAGR'|'ABS', days, trades, used[], skipped[], missing[], paid, back }. */
export function returnOf(assets, { c = cfg(), local = false, ignoreOn = false } = {}) {
  const used = [], skipped = [], missing = []; let flows = [], trades = 0;
  for (const a of assets) {
    if (a.status === 'closed' && !c.closed) continue;
    if (!ignoreOn && !isOn(a, c)) { skipped.push(a); continue; }
    const f = flowsOf(a, { local }); if (!f) { missing.push(a); continue; }
    used.push(a); flows = flows.concat(f); trades += f.filter(x => x.trade).length;
  }
  // CAGR only for the simplest case: money went in once and comes back once (today's value, or one sale). Any second buy,
  // a dividend or a part sale makes it a many-dates problem, so XIRR.
  const ins = flows.filter(x => x.amount < 0).length, outs = flows.filter(x => x.amount > 0).length;
  const out = { rate: null, kind: ins === 1 && outs <= 1 ? 'CAGR' : 'XIRR', days: 0, trades, flows: flows.length, used, skipped, missing, paid: 0, back: 0 };
  if (c.mode === 'xirr') out.kind = 'XIRR';
  if (!flows.length) return out;
  const start = flows.reduce((m, x) => x.date < m ? x.date : m, flows[0].date);
  out.days = Math.max(0, days(start, C.today()));
  out.paid = -flows.filter(x => x.amount < 0).reduce((s, x) => s + x.amount, 0);
  out.back = flows.filter(x => x.amount > 0).reduce((s, x) => s + x.amount, 0);
  if (!(out.paid > 0)) return out;
  // Automatic: under a year a yearly rate exaggerates (3% in 2 months reads as 19% a year), so show the plain return; from a year on, XIRR / CAGR.
  if (c.short === 'plain' || (out.days < 365 && c.short !== 'annual')) { out.kind = 'ABS'; out.rate = out.back / out.paid - 1; return out; }
  if (out.days < 7) return out;
  const r = C.xirr(flows);
  out.rate = r == null || !Number.isFinite(r) ? null : r;
  return out;
}
/** One holding (closed ones included, so its own page always shows it). */
export const ofAsset = (a, o = {}) => returnOf([a], { ...o, c: { ...cfg(), closed: true }, ignoreOn: true });

const LABEL = { XIRR: 'XIRR', CAGR: 'CAGR', ABS: 'Abs.' };
export const label = r => LABEL[r.kind] || 'XIRR';
export const fmt = r => r.rate == null ? '—' : `${r.rate >= 0 ? '+' : '−'}${pct(Math.abs(r.rate), 1)}`;
/** Small chip, e.g. "XIRR +12.4%". '' when there's nothing to show. */
export function tag(r, cls = '') {
  if (!r || r.rate == null) return '';
  const part = r.missing?.length ? ` Covers ${r.used.length} of ${r.used.length + r.missing.length} holdings: ${r.missing.length} without a purchase date.` : '';
  return `<span class="ret-tag ${r.rate >= 0 ? 'pos' : 'neg'} ${cls}${part ? ' part' : ''}" title="${esc(hint(r) + part)}"><i>${label(r)}</i>${fmt(r)}${part ? '<sup>*</sup>' : ''}</span>`;
}
/** One line on what the number is. */
export function hint(r) {
  if (r.kind === 'ABS') return r.days >= 365 ? 'Plain return: total gain on what you put in (you chose plain % in Returns settings).' : `Plain return: total gain on what you put in. Held ${Math.round(r.days)} days, under a year, so it isn't turned into a yearly rate.`;
  if (r.kind === 'CAGR') return 'CAGR: one investment and one value back, grown at this steady rate each year.';
  return `XIRR: yearly return over ${r.flows} dated amounts (buys, sales, dividends and today's value), each counted from its own date.`;
}
