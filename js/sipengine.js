// Orders, SIPs and recurring investments, filled the way your broker or fund house does it.
//
//  An order is a buy or sell on a date. It fills at the price OF THAT DATE:
//   • Funds (AMFI code): the NAV for that date. AMFI publishes it the same evening. If that day had no NAV (weekend,
//     holiday), the next NAV AMFI publishes is used. Until then the order shows as "Processing".
//   • Shares / ETFs on any exchange Google Finance covers: that day's closing price, or the next trading day's.
//   • You can always type the NAV / price yourself, and the order fills right away.
//  Filled orders become Trades and update the holding: units, average price, invested, P&L.
//  Statutory charges (stamp duty, STT, exchange, SEBI, GST, DP) are added from charges.js.
//
//  SIPs: a SIP-plan row with a holding and a schedule keeps one Recurring entry (tag sip:<planId>) in step. On each
//  SIP date an order is placed by itself (money leaves the account that day) and fills when the NAV is out.
//  An investment you record yourself for a fund (Record payment, Add expense → Investment) becomes an order too.
import * as S from './store.js';
import * as C from './calc.js';
import * as PX from './prices.js';
import * as CH from './charges.js';

const codeOf = a => a && PX.sourceOf(a.ticker) === 'AMFI' ? String(a.ticker).split(':')[1] : '';
export const isFund = a => !!codeOf(a);
const r2 = x => Math.round(x * 100) / 100;
const on = v => !(v === false || v === 'FALSE' || v === 'false');
export const isInvest = r => r.category === 'Investment' && r.asset_id && S.get('Assets', r.asset_id);
/** Can we look up this holding's price for a date? Funds always; listed shares when signed in with Google. */
export const canPrice = a => !!a && (isFund(a) || (!!a.ticker && /:/.test(a.ticker) && PX.sourceOf(a.ticker) !== 'CG' && !!S.getBackend()?.closes));
/** The next date this SIP will really invest (dates already paid by hand are skipped). */
export function nextSip(r) { const today = C.today(); for (const d of C.occurrences(r)) { if (r.end_date && d > r.end_date) return null; if (d >= today && d > (r.last_generated || '') && !paidByHand(r, d)) return d; } return null; }
/** When a processing fund order should fill: the NAV date it waits for (the next weekday on or after the order date —
 *  a holiday just moves it one more day) and when that NAV is out (AMFI publishes each NAV that evening, so by next morning). */
export function navWait(date) {
  const d = new Date(date + 'T00:00:00Z'); while ([0, 6].includes(d.getUTCDay())) d.setUTCDate(d.getUTCDate() + 1);
  const navDay = d.toISOString().slice(0, 10), by = new Date(d); by.setUTCDate(by.getUTCDate() + 1);
  const f = x => new Date(x + 'T00:00:00Z').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
  return { navDay, text: `Waiting for ${navDay === date ? 'that day\'s' : f(navDay) + '\'s'} NAV · AMFI publishes it that night, so it fills by ${f(by.toISOString().slice(0, 10))} morning` };
}
/** Recurring investments that place their own orders. */
export const isAuto = r => on(r.active) && !!isInvest(r) && canPrice(S.get('Assets', r.asset_id));
export const planOf = r => { const m = String(r.tags || '').match(/sip:(\S+)/); return m ? S.get('SipPlan', m[1]) : null; };
const isSipLike = o => /^(rec:|sip)/.test(o.source || '');

// ── Prices on a date ─────────────────────────────────────────────────
const istHour = () => { const n = new Date(); return new Date(n.getTime() + (330 + n.getTimezoneOffset()) * 60e3).getHours(); };
/** { price, date } an order on `date` gets, or null while it isn't published yet. */
export async function priceOn(a, date) {
  if (isFund(a)) { const r = await PX.navOn(codeOf(a), date); return r ? { price: r.nav, date: r.date } : null; }
  const b = S.getBackend();
  if (a?.ticker && b?.closes && /:/.test(a.ticker)) {
    const r = (await b.closes(a.ticker, date)).find(x => x.date >= date);
    // today's close counts only after the market has closed (Indian exchanges: 3:30 pm IST)
    if (r && !(r.date === C.today() && /^(NSE|BOM|BSE)$/i.test(PX.sourceOf(a.ticker)) && istHour() < 16)) return { price: r.close, date: r.date };
  }
  return null;
}

// ── Orders ───────────────────────────────────────────────────────────
export const pending = assetId => S.all('Orders').filter(o => !assetId || o.asset_id === assetId).sort((x, y) => x.date.localeCompare(y.date));
/** Units you can still sell: held units minus pending sells. */
export const unitsFree = a => Math.max(0, (Number(a.units) || 0) - pending(a.id).filter(o => o.kind === 'sell').reduce((s, o) => s + (Number(o.units) || 0), 0));

/** Work a trade out: funds are bought by amount (stamp duty comes out of it); everything else by units × price. */
export function quote(a, kind, { amount, units, price, charges }) {
  const fund = isFund(a) || CH.kindOf(a) === 'mf', own = charges !== '' && charges != null && isFinite(Number(charges));
  const chg = (side, v) => { const c = CH.charges(a, side, v); return own ? { ...c, total: Number(charges) } : c; };
  if (kind === 'buy' && fund) {
    const amt = Number(amount) || 0, ch = chg('buy', amt);
    return { units: price > 0 && amt > 0 ? CH.mfUnits(amt, price, ch.total) : 0, gross: amt, charges: ch.total, items: ch.items, cost: amt };
  }
  const u = Number(units) || 0, gross = r2(u * (Number(price) || 0)), ch = chg(kind, gross);
  return kind === 'buy' ? { units: u, gross, charges: ch.total, items: ch.items, cost: r2(gross + ch.total) }
    : { units: u, gross, charges: ch.total, items: ch.items, net: r2(gross - ch.total) };
}

/** Place a buy or sell. With a price it fills now; without one it waits as Processing. */
export function place(o) {
  const a = S.get('Assets', o.asset_id); if (!a) return null;
  if (Number(o.price) > 0) return { filled: true, trade: fill(o, { price: Number(o.price), date: o.date }) };
  let tx_id = o.tx_id || '';
  // A fund purchase takes the money on the order date (the bank debit), even before units are allotted.
  if (o.kind === 'buy' && isFund(a) && Number(o.amount) > 0 && o.account_id && !tx_id)
    tx_id = cash(o, a, -Number(o.amount) * (Number(o.fx) || C.fxRate(a.currency || 'INR')), o.label || `${isSipLike(o) ? 'SIP' : 'Buy'} · ${a.name}`);
  const order = S.add('Orders', { asset_id: a.id, kind: o.kind, date: o.date, amount: o.amount || '', units: o.units || '', account_id: o.account_id || '', tx_id, note: o.note || '', source: o.source || '' });
  return { filled: false, order };
}

/** Fill an order at px = { price, date }: adds the Trade and the cash entry, and updates the holding. */
export function fill(o, px) {
  const a = S.get('Assets', o.asset_id); if (!a) return null;
  const q = quote(a, o.kind, { amount: o.amount, units: o.units, price: px.price, charges: o.charges });
  const units0 = Number(a.units) || 0, inv = Number(a.invested) || 0, avg = units0 ? inv / units0 : 0, fx = Number(o.fx) || 1;
  const newer = px.date >= (a.price_at || ''), mark = newer ? { last_price: px.price, price_at: px.date } : {};
  let tx_id = o.tx_id || '', t;
  if (o.kind === 'buy') {
    if (!(q.units > 0)) return null;
    if (!tx_id && o.account_id) tx_id = cash(o, a, -q.cost * fx, o.label || `${isSipLike(o) ? 'SIP' : 'Buy'} · ${a.name}`);
    const nu = units0 + q.units, ni = inv + C.tradeValue({ kind: 'buy', units: q.units, price: px.price, amount: q.cost, charges: q.charges });   // invested = units × NAV / price, charges kept apart (as brokers show it); in the holding's own currency (₹ via each trade's rate, see C.avgFx); the bank entry carries the charges
    S.update('Assets', a.id, { units: Math.round(nu * 1e9) / 1e9, invested: r2(ni), avg_price: ni / nu, current_value: r2(nu * (newer ? px.price : Number(a.last_price) || px.price)),
      ...mark, ...(a.status === 'closed' ? { status: 'active' } : {}) });
    t = { units: q.units, price: px.price, amount: q.cost };   // the NAV / price you actually got (AMFI, exchange), exactly as published
  } else {
    const su = Math.min(q.units, units0); if (!(su > 0)) return null;
    const net = q.net * su / q.units, gain = net - su * avg, nu = units0 - su;   // in the holding's currency, like its invested amount
    if (o.account_id) tx_id = cash(o, a, net * fx, `Sell · ${a.name}`);
    S.update('Assets', a.id, { units: Math.round(nu * 1e9) / 1e9, invested: r2(Math.max(0, inv - su * avg)), avg_price: nu ? avg : 0,
      current_value: r2(nu * (newer ? px.price : Number(a.last_price) || px.price)), realized_gain: r2((Number(a.realized_gain) || 0) + gain), status: nu > 0.0001 ? 'active' : 'closed', ...mark });
    t = { units: su, price: px.price, amount: r2(net), cost: r2(su * avg), gain: r2(gain) };
  }
  const trade = S.add('Trades', { asset_id: a.id, date: o.date, kind: o.kind, account_id: o.account_id || '', note: o.note || (isSipLike(o) ? 'SIP' : ''),
    tx_id, fx_rate: fx !== 1 ? fx : '', charges: q.charges || '', nav_date: px.date, source: o.source || '', ...t });   // source rec:<id> ties a SIP instalment to its SIP even with no 'Paid from' account
  if (o.id && S.get('Orders', o.id)) S.remove('Orders', o.id);
  return trade;
}
/** Cash entry in the account's own currency: `signed` is in rupees, a USD wallet gets dollars. */
function cash(o, a, signed, desc) {
  const accCur = S.get('Accounts', o.account_id)?.currency || 'INR';
  return S.add('Transactions', { date: o.date, type: signed < 0 ? 'Expense' : 'Income', category: signed < 0 ? 'Investment' : 'Investment Income', description: desc, amount: r2(Math.abs(signed) / C.fxRate(accCur)),
    account_id: o.account_id, source: o.recurring_id ? 'Recurring' : 'One-off', recurring_id: o.recurring_id || '', tags: [o.tags, `asset:${a.id}`, 'order'].filter(Boolean).join(' ') }).id;
}
/** Cancel a pending order; its bank debit is removed too. */
export function cancel(id) { const o = S.get('Orders', id); if (!o) return; if (o.tx_id && S.get('Transactions', o.tx_id)) S.remove('Transactions', o.tx_id); S.remove('Orders', id); }
/** Fill a pending order now with a NAV / price you typed. */
export const fillManual = (id, price) => { const o = S.get('Orders', id); return o && Number(price) > 0 ? fill(o, { price: Number(price), date: o.date }) : null; };

// ── Running it all ───────────────────────────────────────────────────
let running = null;
/** Place due SIP orders, turn fund investments recorded by hand into orders, and fill every order whose price is out. */
export function run() {
  if (running) return running;
  running = (async () => {
    let placed = 0, filled = 0;
    for (const r of S.all('Recurring').filter(isAuto)) {
      const dates = C.dueDates(r); if (!dates.length) continue;
      const plan = planOf(r);   // a SIP-plan SIP uses the stepped-up amount of each date (compounding every year)
      for (const date of dates) if (!paidByHand(r, date)) { place({ asset_id: r.asset_id, kind: 'buy', date, amount: plan ? instalment(plan, undefined, date) || Number(r.amount) || 0 : Number(r.amount) || 0, account_id: r.account_id, source: `rec:${r.id}`, recurring_id: r.id, tags: r.tags, label: r.description }); placed++; }
      S.update('Recurring', r.id, { last_generated: dates[dates.length - 1] });
    }
    for (const t of manualInvestments()) { place({ asset_id: t.asset, kind: 'buy', date: t.date, amount: Number(t.amount), account_id: t.account_id, tx_id: t.id, source: /\bsip:/.test(t.tags || '') ? 'sip' : 'manual' }); placed++; }
    const seen = {};
    for (const o of pending()) {
      const a = S.get('Assets', o.asset_id); if (!a) { S.remove('Orders', o.id); continue; }
      const k = a.id + '|' + o.date;
      if (!(k in seen)) { try { seen[k] = await priceOn(a, o.date); } catch { seen[k] = null; } }
      if (seen[k] && fill(o, seen[k])) filled++;
    }
    return { placed, filled, waiting: pending().length };
  })().finally(() => { running = null; });
  return running;
}
// Fund investments tagged with a holding that never became a trade or an order (from v40 on; older history is left alone).
const SINCE = '2026-12-13';
function manualInvestments() {
  const used = new Set([...S.all('Trades'), ...S.all('Orders')].map(t => t.tx_id).filter(Boolean)), out = [];
  for (const t of S.all('Transactions')) {
    if (t.type !== 'Expense' || C.categoryOf(t) !== 'Investment' || used.has(t.id) || String(t.created_at || t.date).slice(0, 10) < SINCE || t.recurring_id || /\border\b/.test(t.tags || '')) continue;
    const m = String(t.tags || '').match(/asset:(\S+)/), a = m && S.get('Assets', m[1]);
    if (a && isFund(a) && Number(t.amount) > 0) out.push({ ...t, asset: a.id });
  }
  return out;
}
/** This SIP period was already paid with "Record payment"? Then the automatic instalment is skipped (no double debit). */
/** Older fills saved "amount ÷ rounded units" as the NAV (₹274.52 for a 274.5596 NAV). Put back the NAV actually published
 *  for that day, and the stamp duty, without touching units or amounts. Runs once per trade. */
export async function repairNavs() {
  const bad = S.all('Trades').filter(t => t.kind === 'buy' || t.kind === 'sell').filter(t => { const a = S.get('Assets', t.asset_id), q = Number(t.units), amt = Number(t.amount);
    return a && isFund(a) && t.nav_date && q > 0 && amt > 0 && Math.abs(Number(t.price) - amt / q) < 1e-6 && !t.nav_fixed; });
  let n = 0;
  for (const t of bad.slice(0, 40)) { const a = S.get('Assets', t.asset_id);
    try { const r = await PX.navOn(codeOf(a), t.nav_date); if (!(r?.nav > 0)) continue;
      const stamp = t.kind === 'buy' ? CH.charges(a, 'buy', Number(t.amount)).total : Number(t.charges) || 0;
      S.update('Trades', t.id, { price: r.nav, charges: t.charges !== '' && t.charges != null ? t.charges : stamp, nav_fixed: true }); n++; } catch { }
  }
  return n;
}
export function paidByHand(r, date) {
  const p = planOf(r); if (!p) return false;
  const [from, to] = periodOf(r, date);
  return S.all('Transactions').some(t => !t.recurring_id && t.date >= from && t.date <= to && t.type === 'Expense' && sipTx(t, p));
}
/** A payment recorded for this SIP-plan row: tagged sip:<id>, or (older entries) "SIP · …" for its holding. */
const sipTx = (t, p) => { const tags = String(t.tags || '').split(/\s+/); return tags.includes(`sip:${p.id}`) || (!!p.asset_id && tags.includes(`asset:${p.asset_id}`) && /^SIP · /.test(t.description || '') && !t.recurring_id); };
/** [from, to] of the instalment period a date falls in. */
export function periodOf(r, date) {
  const f = r.frequency || 'Monthly', d = new Date(date + 'T00:00:00Z'), iso = x => x.toISOString().slice(0, 10);
  if (f === 'Daily') return [date, date];
  if (f === 'Fortnightly') { const s = new Date(d), e = new Date(d); s.setUTCDate(d.getUTCDate() - 7); e.setUTCDate(d.getUTCDate() + 7); return [iso(s), iso(e)]; }
  if (f === 'Weekly') { const s = new Date(d); s.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); const e = new Date(s); e.setUTCDate(s.getUTCDate() + 6); return [iso(s), iso(e)]; }
  const step = { Monthly: 1, Quarterly: 3, 'Half-yearly': 6, Yearly: 12 }[f] || 1, m = d.getUTCMonth() - (d.getUTCMonth() % step);
  return [iso(new Date(Date.UTC(d.getUTCFullYear(), m, 1))), iso(new Date(Date.UTC(d.getUTCFullYear(), m + step, 0)))];
}

// ── SIP plan ↔ Recurring ─────────────────────────────────────────────
export const planRule = p => ({ frequency: p.frequency || 'Monthly', day: p.sip_day || '', weekday: p.weekday ?? '', month: p.month || '', biz: (p.frequency || 'Monthly') === 'Daily' });
/** Step-ups that have happened: each year on step_month/step_day after the SIP was added, the amount grows by step_pct. */
export function stepsDone(p, on = C.today()) {
  const pct = Number(p.step_pct) || 0, m = Number(p.step_month), d = Number(p.step_day); if (!pct || !m || !d) return 0;
  const from = String(p.step_from || p.created_at || on).slice(0, 10); let n = 0;   // step_from: when the amount was last set by hand
  for (let y = Number(from.slice(0, 4)); y <= Number(on.slice(0, 4)); y++) { const last = new Date(Date.UTC(y, m, 0)).getUTCDate(), dt = `${y}-${String(m).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`; if (dt > from && dt <= on) n++; }
  return n;
}
/** Next step-up date (or ''). */
export function nextStep(p, on = C.today()) {
  const m = Number(p.step_month), d = Number(p.step_day); if (!Number(p.step_pct) || !m || !d) return '';
  for (let y = Number(on.slice(0, 4)); y < Number(on.slice(0, 4)) + 2; y++) { const last = new Date(Date.UTC(y, m, 0)).getUTCDate(), dt = `${y}-${String(m).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`; if (dt > on) return dt; }
  return '';
}
/** The SIP's own amount per instalment before step-ups: the rupees you set (older plans: their share of the monthly budget).
 *  A "share" over 100% can only be rupees typed into the old % box, so it is read as rupees. */
export const baseAmount = (p, budget = Number(S.setting('sip_budget')) || 0) => Number(p.amount) > 0 ? Number(p.amount)
  : Number(p.percent) > 100 ? Number(p.percent) : budget * (Number(p.percent) || 0) / 100 / C.perMonth(planRule(p));
/** Instalment amount on a date: the base amount grown by every yearly step-up so far (1000 → 1100 → 1210 at 10%). */
export const instalment = (p, budget = Number(S.setting('sip_budget')) || 0, on = C.today()) =>
  Math.round(baseAmount(p, budget) * Math.pow(1 + (Number(p.step_pct) || 0) / 100, stepsDone(p, on)));
/** What the SIP puts in over a month on average, at today's stepped amount. */
export const monthlyOf = (p, budget) => instalment(p, budget) * C.perMonth(planRule(p));
export const sipRecurring = p => S.all('Recurring').find(x => String(x.tags || '').includes(`sip:${p.id}`));
export const hasSchedule = p => { const f = p.frequency || 'Monthly'; return f === 'Daily' || f === 'Fortnightly' || (f === 'Weekly' ? p.weekday !== '' && p.weekday != null : !!Number(p.sip_day) || p.sip_day === 'last'); };
/** Keep one Recurring entry per SIP-plan row that has a holding and a schedule. */
export function syncPlans() {
  const plans = S.all('SipPlan'), recs = S.all('Recurring');
  for (const p of plans) {
    const r = recs.find(x => String(x.tags || '').includes(`sip:${p.id}`)), amt = instalment(p), rule = planRule(p);
    if (!(p.asset_id && hasSchedule(p) && amt > 0 && on(p.auto))) { if (r) S.remove('Recurring', r.id); continue; }
    const a = S.get('Assets', p.asset_id), fields = { type: 'Expense', category: 'Investment', description: `SIP · ${p.instrument || a?.name || ''}`, amount: amt, account_id: p.account_id || '', asset_id: p.asset_id, active: true, ...rule };
    if (r) { if (Object.entries(fields).some(([k, v]) => String(r[k] ?? '') !== String(v))) S.update('Recurring', r.id, fields); }
    else {
      // Starts at the next SIP date from today: a date that already went by isn't charged afterwards.
      let start = C.today(); for (const d of C.occurrences({ ...rule, start_date: C.today() })) { start = d; break; }
      S.add('Recurring', { ...fields, start_date: start, end_date: '', last_generated: '', tags: `sip:${p.id}`, notes: 'From your SIP plan' });
    }
  }
  for (const r of recs) { const m = String(r.tags || '').match(/sip:(\S+)/); if (m && !plans.some(p => p.id === m[1])) S.remove('Recurring', r.id); }
}
/** A SIP-plan row's instalments: filled trades and processing orders, newest first. */
export function history(p) {
  if (!p.asset_id) return [];
  const r = sipRecurring(p), tx = id => id && S.get('Transactions', id);
  // Instalments the SIP placed: tied by source rec:<id> (from v76), by their bank entry, or (filled before v76 with no 'Paid from'
  // account, so no bank entry) by the "SIP" note the SIP gives its own buys, on one of its SIP dates. Your own Buy entries never match.
  const dates = r ? new Set((() => { const out = []; for (const d of C.occurrences(r)) { if (d > C.today()) break; out.push(d); } return out; })()) : new Set();
  const mine = t => { const x = tx(t.tx_id); return (r && (x?.recurring_id === r.id || t.source === `rec:${r.id}` || (!t.source && t.note === 'SIP' && dates.has(t.date) && (!x || (!x.recurring_id && !/\bsip:/.test(x.tags || '')))))) || (!!x && sipTx(x, p)); };
  return [...pending(p.asset_id).filter(o => o.kind === 'buy' && mine(o)).map(o => ({ ...o, state: 'processing' })),
    ...S.all('Trades').filter(t => t.asset_id === p.asset_id && t.kind === 'buy' && mine(t)).map(t => ({ ...t, state: 'done' }))].sort((x, y) => y.date.localeCompare(x.date));
}
/** What a SIP-plan row put in during [from, to] (done + processing). */
export const paidIn = (p, from, to) => history(p).filter(t => t.date >= from && t.date <= to).reduce((s, t) => s + (Number(t.amount) || 0), 0);

/** v71: holdings' invested now leaves out charges (like Zerodha / Coin). Once per profile, take the charges of
 *  earlier buys back out of each holding's invested amount (in proportion to the units still held after any sells). */
export function migrateCharges() {
  if (S.setting('inv_ex_charges') === '1') return 0;
  let n = 0;
  S.bulk(() => {
    for (const a of S.all('Assets')) {
      const tr = S.all('Trades').filter(t => t.asset_id === a.id), buys = tr.filter(t => t.kind === 'buy' && Number(t.charges) > 0);
      if (!buys.length) continue;
      const ch = buys.reduce((s2, t) => s2 + Number(t.charges), 0), bought = tr.filter(t => t.kind === 'buy').reduce((s2, t) => s2 + (Number(t.units) || 0), 0);
      const share = tr.some(t => t.kind === 'sell') && bought > 0 ? Math.min(1, (Number(a.units) || 0) / bought) : 1, inv = Number(a.invested) || 0;
      const ni = Math.max(0, r2(inv - ch * share)); if (Math.abs(ni - inv) < 0.005) continue;
      S.update('Assets', a.id, { invested: ni, avg_price: Number(a.units) ? ni / Number(a.units) : a.avg_price }); n++;
    }
    S.setSetting('inv_ex_charges', '1');
  });
  return n;
}
