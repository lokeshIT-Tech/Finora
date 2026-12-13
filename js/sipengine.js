// SIPs and other recurring investments, posted the way the fund house does it.
//  • A SIP is a Recurring entry (category Investment) linked to a holding. SIP-plan rows with a linked holding and a
//    SIP date create and keep that Recurring entry in step (tag sip:<planId>), so SIPs show under Recurring payments too.
//  • When an instalment is due and the holding is a fund with an AMFI code, it is posted on its own once the NAV is out:
//    the NAV of the SIP date, or the next business day's when that date is a weekend or holiday; units =
//    (amount − stamp duty 0.005%) ÷ NAV. It adds a buy trade, the cash entry and updates the holding.
//  • Other holdings (stocks, ETFs, gold…) still wait in "Review & generate", and are added at the last price.
import * as S from './store.js';
import * as C from './calc.js';
import * as PX from './prices.js';
import * as CH from './charges.js';

const codeOf = a => a && PX.sourceOf(a.ticker) === 'AMFI' ? String(a.ticker).split(':')[1] : '';
export const isInvest = r => r.category === 'Investment' && r.asset_id && S.get('Assets', r.asset_id);
/** True for recurring entries that post themselves (fund SIPs). */
export const isAuto = r => r.active !== false && r.active !== 'FALSE' && !!codeOf(isInvest(r) ? S.get('Assets', r.asset_id) : null);
export const planOf = r => { const m = String(r.tags || '').match(/sip:(\S+)/); return m ? S.get('SipPlan', m[1]) : null; };

/** Add one instalment to a holding: buy trade + cash entry + holding update. `px` is { nav, date } or a price number. */
export function postInvestment(r, date, amount, px, { recurring = true, tx: given = null } = {}) {
  const a = S.get('Assets', r.asset_id); if (!a || !(amount > 0)) return null;
  const price = typeof px === 'object' && px ? px.nav : Number(px) || 0, navDate = typeof px === 'object' && px ? px.date : '';
  const ch = CH.charges(a, 'buy', amount), mf = ch.kind === 'mf';
  const cost = mf || given ? amount : amount + ch.total;            // stamp duty comes out of a fund purchase; share charges are on top
  const units = price ? (mf ? CH.mfUnits(amount, price, ch.total) : Math.round(amount / price * 1e4) / 1e4) : 0;
  const tx = given || (r.account_id ? S.add('Transactions', { date, type: 'Expense', category: 'Investment', description: r.description || `SIP · ${a.name}`, amount: cost, account_id: r.account_id,
    source: recurring ? 'Recurring' : 'One-off', recurring_id: recurring ? r.id || '' : '', tags: [r.tags, `asset:${a.id}`].filter(Boolean).join(' ') }) : null);
  const u0 = Number(a.units) || 0, inv = (Number(a.invested) || 0) + cost, cur = Number(a.current_value) || 0;
  const patch = units ? { units: Math.round((u0 + units) * 1e4) / 1e4, invested: Math.round(inv * 100) / 100, avg_price: inv / (u0 + units) } : { invested: Math.round(inv * 100) / 100 };
  if (units) { const last = navDate && navDate >= (a.price_at || '') ? price : Number(a.last_price) || price; patch.current_value = Math.round((u0 + units) * last * 100) / 100;
    if (navDate && navDate >= (a.price_at || '')) Object.assign(patch, { last_price: price, price_at: navDate }); }
  else patch.current_value = cur + amount;
  if (a.status === 'closed') patch.status = 'active';
  S.update('Assets', a.id, patch);
  if (units) S.add('Trades', { asset_id: a.id, date, kind: 'buy', units, price: cost / units, amount: cost, account_id: r.account_id || '', note: recurring || given ? 'SIP' : '', tx_id: tx?.id || '', charges: ch.total || '', nav_date: navDate });
  return { units, nav: price, navDate, charges: ch.total, cost };
}

let running = null;
/** Post every fund SIP instalment whose NAV is out. Returns { posted, waiting: [{r, date}] }. */
export function postDueSips() {
  if (running) return running;
  running = (async () => {
    let posted = 0; const waiting = [];
    for (const r of S.all('Recurring').filter(isAuto)) {
      const a = S.get('Assets', r.asset_id), code = codeOf(a);
      for (const date of C.dueDates(r)) {
        let nav = null; try { nav = await PX.navOn(code, date); } catch { }
        if (!nav) { waiting.push({ r, date }); break; }          // keep order: later ones wait too
        postInvestment(S.get('Recurring', r.id) || r, date, Number(r.amount) || 0, nav);
        S.update('Recurring', r.id, { last_generated: date }); posted++;
      }
    }
    return { posted, waiting };
  })().finally(() => { running = null; });
  return running;
}
/** Instalments waiting for their NAV (date is today, a weekend, or the NAV isn't published yet). */
export const waitingSips = () => S.all('Recurring').filter(isAuto).flatMap(r => C.dueDates(r).slice(0, 1).map(date => ({ r, date })));

// ── SIP plan ↔ Recurring ─────────────────────────────────────────────
const dayIn = (ym, day) => { const last = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0).getDate(); return `${ym}-${String(Math.min(Number(day), last)).padStart(2, '0')}`; };
/** Keep one Recurring entry per SIP-plan row that has a holding and a SIP date (amount = budget × share). */
export function investedIn(p, m) {
  const [from, to] = C.monthRange(m), name = String(p.instrument || '').toLowerCase().trim(); let v = 0;
  for (const t of C.txInRange(from, to)) if (t.type === 'Expense' && C.categoryOf(t) === 'Investment' && ((name && (t.description || '').toLowerCase().includes(name)) || (p.asset_id && (t.tags || '').includes(`asset:${p.asset_id}`)))) v += Number(t.amount) || 0;
  if (p.asset_id) for (const tr of S.all('Trades')) if (tr.asset_id === p.asset_id && tr.kind === 'buy' && !tr.tx_id && tr.note !== 'Opening position' && tr.date >= from && tr.date <= to) v += Number(tr.amount) || 0;
  return v;
}
export function syncPlans(alreadyThisMonth = p => investedIn(p, C.ym())) {
  const budget = Number(S.setting('sip_budget')) || 0, plans = S.all('SipPlan'), recs = S.all('Recurring');
  for (const p of plans) {
    const r = recs.find(x => String(x.tags || '').includes(`sip:${p.id}`)), amt = Math.round(budget * (Number(p.percent) || 0) / 100);
    const want = p.asset_id && Number(p.sip_day) && amt > 0 && p.auto !== false && p.auto !== 'FALSE';
    if (!want) { if (r) S.remove('Recurring', r.id); continue; }
    const a = S.get('Assets', p.asset_id), fields = { type: 'Expense', category: 'Investment', description: `SIP · ${p.instrument || a?.name || ''}`, amount: amt, account_id: p.account_id || '',
      frequency: 'Monthly', asset_id: p.asset_id, active: true };
    if (r) {
      const start = dayIn(r.start_date.slice(0, 7), p.sip_day), ch = Object.entries({ ...fields, start_date: start }).some(([k, v]) => String(r[k] ?? '') !== String(v));
      if (ch) S.update('Recurring', r.id, { ...fields, start_date: start });
    } else {
      const ym = C.today().slice(0, 7), start = dayIn(ym, p.sip_day);
      // This month's instalment already recorded by hand? Then start counting from next month.
      const done = start <= C.today() && alreadyThisMonth(p) >= amt * 0.95;
      S.add('Recurring', { ...fields, start_date: start, end_date: '', last_generated: done ? start : '', tags: `sip:${p.id}`, notes: 'Created from the SIP plan' });
    }
  }
  for (const r of recs) { const m = String(r.tags || '').match(/sip:(\S+)/); if (m && !plans.some(p => p.id === m[1])) S.remove('Recurring', r.id); }
}

// ── Payments that never reached the holding ────────────────────────
/** Investment entries tagged with a holding (e.g. "Record this month's") that have no buy trade on it. */
export function unlinked(assetId, name = '', since = '') {
  const linked = new Set(S.all('Trades').map(t => t.tx_id).filter(Boolean)), nm = String(name || '').toLowerCase().trim();
  const a = S.get('Assets', assetId), d90 = new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10);
  const from = since || [(a?.created_at || '').slice(0, 10), d90].sort().pop();
  return S.all('Transactions').filter(t => t.type === 'Expense' && C.categoryOf(t) === 'Investment' && !linked.has(t.id) && !t.recurring_id && t.date >= from
    && (String(t.tags || '').split(/\s+/).includes(`asset:${assetId}`) || (nm && !/asset:/.test(t.tags || '') && (t.description || '').toLowerCase().includes(nm))));
}
/** Add such entries to the holding, at the NAV of their date (funds) or the last price. */
export async function attach(assetId, name = '') {
  const a = S.get('Assets', assetId), code = codeOf(a); let n = 0, wait = 0;
  for (const t of unlinked(assetId, name).sort((x, y) => x.date.localeCompare(y.date))) {
    let px = Number(a.last_price) || 0;
    if (code) { try { px = await PX.navOn(code, t.date); } catch { px = null; } if (!px) { wait++; continue; } }
    postInvestment({ asset_id: assetId, account_id: t.account_id, description: t.description }, t.date, Number(t.amount), px, { recurring: false, tx: t }); n++;
  }
  return { n, wait };
}
