// All the money maths. Pure functions over the store's data.
import * as S from './store.js';

export const today = () => new Date().toISOString().slice(0, 10);
export const ym = d => (d || today()).slice(0, 7);
export const monthStart = ymStr => `${ymStr}-01`;
export function addMonths(ymStr, n) {
  const [y, m] = ymStr.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}

const exemptSet = kind => new Set(S.categories(kind).filter(c => c.exempt).map(c => c.name));

/** Category actually used: typed one, else first matching rule, else Uncategorised. */
export function categoryOf(tx) {
  if (tx.category) return tx.type === 'Income' && LEGACY_LIAB.test(tx.category) ? LIAB_CAT : tx.category;
  if (tx.type === 'Transfer') return 'Transfer';
  return ruleFor(tx.description, tx.type) || 'Uncategorised';
}
/** Category from your categorisation rules: the first rule of this type (Expense / Income) with any of its comma-separated
 *  words in the description. Case doesn't matter. */
export function ruleFor(description, type) {
  const d = String(description || '').toLowerCase(); if (!d.trim()) return '';
  const r = S.all('Rules').find(r => (!r.type || !type || r.type === type) && String(r.contains || '').split(',').map(w => w.trim().toLowerCase()).filter(Boolean).some(w => d.includes(w)));
  return r ? r.category : '';
}

export function txInRange(from, to, { includeExcluded = false } = {}) {
  return S.all('Transactions').filter(t => t.date >= from && t.date <= to && (includeExcluded || !t.exclude_reports));
}
export const monthRange = ymStr => [monthStart(ymStr), `${ymStr}-31`];

/** An entry's amount in rupees: entries are kept in their account's currency (a USD wallet keeps dollars), reports add up rupees. */
export const txINR = t => (Number(t.amount) || 0) * fxRate(S.get('Accounts', t.account_id)?.currency || 'INR');
/** How an entry's amount reads: "₹1,250", or "$20.00 · ₹1,690" for an account in another currency. */
const SYM = { INR: '₹', USD: '$', EUR: '€', GBP: '£', JPY: '¥', SGD: 'S$', CAD: 'C$', AUD: 'A$' };
const fmtCur = (cur, v) => `${SYM[cur] || cur + ' '}${Number(v).toLocaleString('en-IN', { minimumFractionDigits: cur === 'INR' ? 0 : 2, maximumFractionDigits: 2 })}`;
export function txLabel(t, inrFn) {
  const cur = S.get('Accounts', t.account_id)?.currency || 'INR', a = Number(t.amount) || 0;
  // A transfer between currencies shows both sides: $2.00 → ₹184.40 (what left one account and what arrived in the other).
  const toCur = t.type === 'Transfer' && S.get('Accounts', t.to_account_id)?.currency || 'INR';
  if (t.type === 'Transfer' && Number(t.to_amount) > 0 && toCur !== cur) return `${fmtCur(cur, a)}<span class="xs muted" style="font-weight:400"> → ${fmtCur(toCur, t.to_amount)}</span>`;
  if (cur === 'INR') return inrFn(a, { full: true }).replace('−', '');
  const sym = { USD: '$', EUR: '€', GBP: '£', JPY: '¥', AED: 'AED ', SGD: 'S$', CAD: 'C$', AUD: 'A$', CHF: 'CHF ' }[cur] || cur + ' ';
  return `${sym}${a.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}<span class="xs muted" style="font-weight:400"> · ${inrFn(a * fxRate(cur)).replace('−', '')}</span>`;
}
/** Income / spending / invested for a list of transactions. */
/** Loan amount added to a liability (cash received from a lender, tagged liab:<liability id>): it adds to what you owe, so it is never income. */
export const LIAB_CAT = 'Liability';
export const liabId = t => (t?.type === 'Income' && /(^|,)\s*liab:([^,\s]+)/.exec(t.tags || '') || [])[2] || '';
/** Old entries saved under the category "Borrowed" (earlier versions) are the same thing as "Liability": loan money, not income. */
const LEGACY_LIAB = /^\s*(liability|borrowed)\s*$/i;
/** Follows the "Don't count in income totals" switch of the Liability category (on by default): entries saved under that category are loan money while it is on. Entries made with Add loan amount are always loan money. */
/** True when a category's "Don't count in totals" switch already keeps its entries out. Investments are reported on their own line, so they don't count here. */
export const catLeftOut = (category, type) => category !== 'Investment' && exemptSet(type === 'Income' ? 'income' : 'expense').has(category);
const liabExempt = () => { const c = S.categories('income').find(c => LEGACY_LIAB.test(c.name)); return !c || !!c.exempt; };
export const isLiabAdd = t => t?.type === 'Income' && (!!liabId(t) || (LEGACY_LIAB.test(t.category || '') && liabExempt()));
export const LOAN_CAT = 'EMI & Loans';
/** What was paid towards EMIs and loans in these entries (already part of spending; shown on its own as well). */
export const loansPaid = txs => (spendByCategory(txs).find(([c]) => c === LOAN_CAT) || [0, 0])[1];
/** Budget bar colour from how much of the plan is used: green while comfortable, blending smoothly into red, fully red once it is reached or passed. */
export const budgetColor = r => `color-mix(in srgb, var(--neg) ${Math.round(Math.max(0, Math.min(1, r)) * 100)}%, var(--brand))`;
export function totals(txs) {
  const exE = exemptSet('expense'), exI = exemptSet('income');
  let income = 0, spending = 0, invested = 0, liab = 0;
  for (const t of txs) {
    const c = categoryOf(t), a = txINR(t);
    if (isLiabAdd(t)) { liab += a; continue; }
    if (t.type === 'Income' && !exI.has(c)) income += a;
    if (t.type === 'Expense') {
      if (c === 'Investment') invested += a;
      else if (!exE.has(c)) spending += a;
    }
  }
  return { income, spending, invested, liab, saved: income - spending, leftover: income - spending - invested };
}

export function spendByCategory(txs) {
  const exE = exemptSet('expense');
  const m = {};
  for (const t of txs) if (t.type === 'Expense') {
    const c = categoryOf(t); if (exE.has(c)) continue;
    m[c] = (m[c] || 0) + txINR(t);
  }
  return Object.entries(m).sort((a, b) => b[1] - a[1]);
}
export function incomeByCategory(txs) {
  const m = {}, ex = exemptSet('income');
  for (const t of txs) if (t.type === 'Income' && !isLiabAdd(t)) { const c = categoryOf(t); if (!ex.has(c)) m[c] = (m[c] || 0) + txINR(t); }
  return Object.entries(m).sort((a, b) => b[1] - a[1]);
}

// ── Accounts ────────────────────────────────────────────────────────
export function accountFlows(acc) {
  const since = acc.balance_as_of || '0000-00-00';
  let inflow = 0, outflow = 0;
  for (const t of S.all('Transactions')) {
    if (t.date < since) continue;
    const a = Number(t.amount) || 0;
    if (t.account_id === acc.id) {
      if (t.type === 'Income') inflow += a; else outflow += a;     // Expense and Transfer-out
    }
    // a transfer into an account in another currency lands as to_amount (e.g. ₹84,500 out → $1,000 in)
    if (t.type === 'Transfer' && t.to_account_id === acc.id) inflow += Number(t.to_amount) > 0 ? Number(t.to_amount) : a;
  }
  return { inflow, outflow, balance: (Number(acc.opening_balance) || 0) + inflow - outflow };
}
export const accountBalance = acc => accountFlows(acc).balance;
export const activeAccounts = () => S.all('Accounts').filter(a => !a.archived);

// ── Wealth ──────────────────────────────────────────────────────────
/** Starting exchange rates (₹ per unit) until the user sets their own in Wealth → Allocation → Geography. */
export const FX = { INR: 1, USD: 84.5, EUR: 91, GBP: 107, SGD: 63, AED: 23, CAD: 61, AUD: 55, JPY: 0.56, CHF: 96 };
export function fxRate(cur) {
  if (!cur || cur === 'INR') return 1;
  const rates = S.settingJSON('fx_rates', {});
  return Number(rates[cur]) || FX[cur] || 1;
}
const GROWS = new Set(['Bank FD', 'Corporate FD', 'Recurring Deposit']);
const dayNo = d => Math.round(Date.parse(d) / 864e5);
/** The same day `n` months later (31 Jan + 1 month = 28/29 Feb). */
export function plusMonths(date, n) {
  const [y, m, d] = String(date).split('-').map(Number), last = new Date(Date.UTC(y, m + n, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))).toISOString().slice(0, 10);
}
/** Money `p` from one date to another the way banks work it out: whole compounding periods, then simple interest for the days left over. */
export function grow(p, rate, compounding, from, to) {
  if (!(to > from) || !(rate > 0)) return p;
  const r = rate / 100, n = { Monthly: 12, Quarterly: 4, 'Half-yearly': 2, Yearly: 1, Simple: 0 }[compounding || 'Quarterly'];
  if (!n) return p * (1 + r * (dayNo(to) - dayNo(from)) / 365);
  let k = 0; while (k < 1200 && plusMonths(from, (k + 1) * 12 / n) <= to) k++;
  return p * Math.pow(1 + r / n, k) * (1 + r * (dayNo(to) - dayNo(plusMonths(from, k * 12 / n))) / 365);
}
/** Instalment dates of a recurring deposit, monthly from the start, before it matures, up to `upTo`. */
export function rdDates(start, maturity, upTo) {
  const out = [];
  for (let i = 0; i < 600; i++) { const d = plusMonths(start, i); if (d > upTo || (maturity && d >= maturity)) break; out.push(d); }
  return out;
}
export const isRdPlan = a => a.asset_type === 'Recurring Deposit' && assetDetails(a).rd_plan === true && Number(assetDetails(a).instalment) > 0;
/** Principal and value of an FD / RD on a date. Banks pay whole rupees; the bank's own maturity figure wins when you've typed it. */
export function depositValue(a, on = today()) {
  const det = assetDetails(a), end = a.maturity_date && a.maturity_date < on ? a.maturity_date : on, rate = Number(a.interest_rate) || 0;
  let principal = Number(a.invested) || 0, value = principal;
  if (isRdPlan(a)) {
    const p = Number(det.instalment), ds = rdDates(a.bought_on, a.maturity_date, end);
    principal = p * ds.length; value = ds.reduce((x, d) => x + grow(p, rate, det.compounding, d, end), 0);
  } else if (!det.payout || det.payout === 'cumulative') value = grow(principal, rate, det.compounding, a.bought_on, end);
  if (!a.currency || a.currency === 'INR') value = Math.round(value);
  if (a.maturity_date && on >= a.maturity_date && Number(det.maturity_amount) > 0) value = Number(det.maturity_amount);
  return { principal, value };
}
/** Today's value in ₹. FDs/RDs with a rate grow on their own until maturity. */
export function assetValue(a) {
  if (a.status === 'closed') return 0;
  let v = Number(a.current_value) || 0;
  const det = assetDetails(a), rated = Number(a.interest_rate) > 0 && a.bought_on && Number(a.invested) > 0;
  if (GROWS.has(a.asset_type) && det.auto !== false && a.bought_on && (rated || Number(det.maturity_amount) > 0)) v = depositValue(a).value;
  else if (a.asset_type === 'Bond / Debenture' && det.auto && rated) {
    const end = a.maturity_date && a.maturity_date < today() ? a.maturity_date : today();
    v = grow(Number(a.invested), Number(a.interest_rate), det.compounding, a.bought_on, end);
  }
  return v * fxRate(a.currency);
}
/** Average ₹ rate paid for a foreign holding: each buy at the rate on its own date (today's rate if a trade has none). */
export function avgFx(a) {
  if (!a.currency || a.currency === 'INR') return 1;
  const now = fxRate(a.currency); let u = 0, i = 0;
  for (const t of S.all('Trades')) if (t.asset_id === a.id && t.kind === 'buy') { const x = Number(t.amount) || 0; u += x; i += x * (Number(t.fx_rate) || now); }
  return u ? i / u : now;
}
/** What you put in, in ₹ — foreign holdings at the rates you actually paid, so P&L includes the currency move. */
export const assetInvested = a => (Number(a.invested) || 0) * avgFx(a);
export const activeAssets = () => S.all('Assets').filter(a => a.status !== 'closed');
export const activeLiabilities = () => S.all('Liabilities').filter(l => l.status !== 'closed');
export function wealth() {
  const accs = activeAccounts().map(a => ({ a, bal: accountBalance(a) * fxRate(a.currency) }));
  const accAssets = accs.filter(x => x.bal > 0).reduce((s, x) => s + x.bal, 0);
  const accDebt = accs.filter(x => x.bal < 0).reduce((s, x) => s - x.bal, 0);
  const byClass = {};
  for (const a of activeAssets()) byClass[a.category || 'Other'] = (byClass[a.category || 'Other'] || 0) + assetValue(a);
  byClass['Cash & Savings'] = (byClass['Cash & Savings'] || 0) + accAssets;
  const byLiab = {};
  for (const l of activeLiabilities()) byLiab[l.type || 'Other'] = (byLiab[l.type || 'Other'] || 0) + (Number(l.outstanding) || 0);
  if (accDebt) byLiab['Credit Card'] = (byLiab['Credit Card'] || 0) + accDebt;
  const assets = Object.values(byClass).reduce((a, b) => a + b, 0);
  const liabilities = Object.values(byLiab).reduce((a, b) => a + b, 0);
  return { assets, liabilities, netWorth: assets - liabilities, byClass, byLiab };
}

export function investments() {
  let invested = 0, value = 0;
  for (const a of activeAssets()) if (assetInvested(a) > 0) { invested += assetInvested(a); value += assetValue(a); }
  return { invested, value, gain: value - invested, pct: invested ? (value - invested) / invested : 0 };
}

export function snapshots() { return [...S.all('Snapshots')].sort((a, b) => a.date.localeCompare(b.date)); }

// ── Allocation ──────────────────────────────────────────────────────
/** Extra, type-specific fields of a holding (stored as JSON in the "details" column). */
export function assetDetails(a) { try { return typeof a.details === 'object' && a.details ? a.details : JSON.parse(a.details || '{}'); } catch { return {}; } }
/** Value of a holding split across asset classes (uses a custom split such as EPF 15% equity / 85% debt when set). */
export function classSplit(a) {
  const v = assetValue(a), sp = assetDetails(a).alloc;
  if (sp && typeof sp === 'object') { const t = Object.values(sp).reduce((x, y) => x + Number(y || 0), 0); if (t > 0) return Object.fromEntries(Object.entries(sp).filter(([, p]) => p > 0).map(([k, p]) => [k, v * p / t])); }
  return { [a.category || 'Other']: v };
}
export function allocation() {
  const by = {};
  for (const a of activeAssets()) if (!a.exclude_allocation) for (const [k, v] of Object.entries(classSplit(a))) by[k] = (by[k] || 0) + v;
  for (const a of activeAccounts()) if (!a.exclude_allocation) { const b = accountBalance(a); if (b > 0) by['Cash & Savings'] = (by['Cash & Savings'] || 0) + b; }
  const total = Object.values(by).reduce((x, y) => x + y, 0);
  return { by, total };
}

// ── Monthly investments (Investment transactions + holdings bought & flagged) ─
export function investedInMonth(ymStr) {
  const [from, to] = monthRange(ymStr);
  let v = 0;
  for (const t of txInRange(from, to)) if (t.type === 'Expense' && categoryOf(t) === 'Investment') v += txINR(t);
  const linked = new Set(S.all('Transactions').map(t => (t.tags || '').match(/asset:(\S+)/)?.[1]).filter(Boolean));
  for (const a of S.all('Assets')) if (a.count_monthly_investment && !linked.has(a.id) && a.bought_on >= from && a.bought_on <= to) v += assetInvested(a);
  return v;
}

// ── Recurring ───────────────────────────────────────────────────────
const STEP = { Weekly: 0, Fortnightly: 0, Daily: 0, Monthly: 1, Quarterly: 3, 'Half-yearly': 6, Yearly: 12 };
const isoD = (y, m, d) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);
const plusDays = (s, n) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const dowOf = s => new Date(s + 'T00:00:00Z').getUTCDay();
/** Every date a recurring entry falls on, from its start date, in order.
 *  Daily (every day, or business days only with biz), Weekly / Fortnightly on a weekday (0 = Sunday),
 *  Monthly on a day (1–31, 'last'), Quarterly / Half-yearly on a month of the period (1–3 / 1–6) and day, Yearly on a month (1–12) and day.
 *  Entries saved before these options existed repeat on the start date's day, as before. */
export function* occurrences(r) {
  const f = r.frequency || 'Monthly', s = r.start_date; if (!s) return;
  if (f === 'Daily') { for (let d = s, i = 0; i < 20000; d = plusDays(d, 1), i++) if (!(isTrue(r.biz) && [0, 6].includes(dowOf(d)))) yield d; return; }
  if (f === 'Fortnightly') { for (let d = s, i = 0; i < 3000; d = plusDays(d, 15), i++) yield d; return; }   // every 15 days from the start
  if (f === 'Weekly') {
    const wd = r.weekday === '' || r.weekday == null ? dowOf(s) : Number(r.weekday); let d = s;
    while (dowOf(d) !== wd) d = plusDays(d, 1);
    for (let i = 0; i < 5000; i++, d = plusDays(d, 7)) yield d; return;
  }
  const step = STEP[f] || 1, day = r.day === 'last' ? 31 : Number(r.day) || Number(s.slice(8, 10));
  let y = Number(s.slice(0, 4)), m = Number(s.slice(5, 7)) - 1;
  if (step > 1 && Number(r.month)) { const off = (Number(r.month) - 1) % step; m = m - (m % step) + off; }
  for (let i = 0; i < 2000; i++) {
    const yy = y + Math.floor(m / 12), mm = ((m % 12) + 12) % 12, last = new Date(Date.UTC(yy, mm + 1, 0)).getUTCDate(), d = isoD(yy, mm, Math.min(day, last));
    if (d >= s) yield d; m += step;
  }
}
const isTrue = v => v === true || v === 'TRUE' || v === 'true' || v === 1 || v === '1';
/** "Every month on the 14th", "Every Monday", "Every business day"… */
export function scheduleText(r) {
  const f = r.frequency || 'Monthly', WD = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const day = r.day === 'last' ? 'last' : Number(r.day) || Number(String(r.start_date || '').slice(8, 10)) || 1, nth = n => n === 'last' ? 'last day' : n + (['th', 'st', 'nd', 'rd'][(n % 10 > 3 || [11, 12, 13].includes(n % 100)) ? 0 : n % 10]);
  const wd = r.weekday === '' || r.weekday == null ? (r.start_date ? dowOf(r.start_date) : 1) : Number(r.weekday);
  const mo = Number(r.month) || (r.start_date ? Number(r.start_date.slice(5, 7)) : 1);
  if (f === 'Daily') return isTrue(r.biz) ? 'Every business day (Mon–Fri)' : 'Every day';
  if (f === 'Weekly') return `Every ${WD[wd]}`;
  if (f === 'Fortnightly') return `Every 15 days${r.start_date ? `, from ${new Date(r.start_date + 'T00:00:00Z').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' })}` : ''}`;
  if (f === 'Monthly') return `Every month on the ${nth(day)}`;
  if (f === 'Quarterly') { const k = ((mo - 1) % 3); return `Every quarter on the ${nth(day)} of ${[0, 3, 6, 9].map(x => MON[x + k]).join(' / ')}`; }
  if (f === 'Half-yearly') { const k = ((mo - 1) % 6); return `Every 6 months on the ${nth(day)} of ${MON[k]} / ${MON[k + 6]}`; }
  return `Every year on ${day === 'last' ? 'the last day of' : day} ${MON[(mo - 1) % 12]}`;
}
/** How many times a month it falls, on average. */
export const perMonth = r => ({ Daily: isTrue(r.biz) ? 21.7 : 30.4, Weekly: 52 / 12, Fortnightly: 365 / 15 / 12, Monthly: 1, Quarterly: 1 / 3, 'Half-yearly': 1 / 6, Yearly: 1 / 12 })[r.frequency || 'Monthly'] ?? 1;
/** All occurrences from the start (or after last generated) up to `upTo`. */
export function dueDates(r, upTo = today()) {
  if (!r.active || r.active === 'FALSE' || !r.start_date) return [];
  const out = [];
  for (const d of occurrences(r)) {
    if (d > upTo || (r.end_date && d > r.end_date)) break;
    if (!r.last_generated || d > r.last_generated) out.push(d);
    if (out.length > 400) break;
  }
  return out;
}
export function nextDue(r, from = today()) {
  if (!r.active || r.active === 'FALSE' || !r.start_date) return null;
  for (const d of occurrences(r)) {
    if (r.end_date && d > r.end_date) return null;
    if (d > (r.last_generated || '') && d >= from) return d;
  }
  return null;
}
export const monthlyEquivalent = r => (Number(r.amount) || 0) * perMonth(r);
export function pendingRecurring() {
  return S.all('Recurring').flatMap(r => dueDates(r).map(date => ({ r, date })));
}

// ── Loans ───────────────────────────────────────────────────────────
export function amortize(outstanding, ratePct, emi, maxMonths = 600) {
  const r = (Number(ratePct) || 0) / 1200; let bal = Number(outstanding) || 0; const rows = [];
  emi = Number(emi) || 0;
  if (bal <= 0 || emi <= 0 || emi <= bal * r) return { rows, months: emi > 0 && bal > 0 ? Infinity : 0, interest: 0 };
  let interest = 0;
  for (let m = 1; m <= maxMonths && bal > 0.5; m++) {
    const int = bal * r, prin = Math.min(emi - int, bal);
    bal -= prin; interest += int;
    rows.push({ m, interest: int, principal: prin, balance: Math.max(0, bal) });
  }
  return { rows, months: rows.length, interest };
}
export function prepayment(outstanding, ratePct, emi, extra) {
  const base = amortize(outstanding, ratePct, emi);
  const after = Math.max(0, outstanding - extra);
  const tenure = amortize(after, ratePct, emi);
  const r = ratePct / 1200, n = base.months;
  const newEmi = n && isFinite(n) ? (r ? after * r / (1 - Math.pow(1 + r, -n)) : after / n) : 0;
  const lowerEmi = amortize(after, ratePct, newEmi);
  return { base, reduceTenure: { months: tenure.months, saved: base.interest - tenure.interest },
    reduceEmi: { emi: newEmi, saved: base.interest - lowerEmi.interest } };
}

// ── Goals ───────────────────────────────────────────────────────────
/** Calendar months from today to a date (10 years from today is exactly 120). */
export function monthsLeft(date) {
  if (!date) return 0;
  const a = new Date(today() + 'T00:00:00Z'), b = new Date(String(date).slice(0, 10) + 'T00:00:00Z');
  let m = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth(), d = b.getUTCDate() - a.getUTCDate();
  if (d < 0) { m--; d += 30.44; }
  return Math.max(0, m + d / 30.44);
}
/** Whole months from a past date to today (0 for today or a future date). */
export function monthsSince(date) {
  const a = new Date(String(date).slice(0, 10) + 'T00:00:00Z'), b = new Date(today() + 'T00:00:00Z');
  if (!(a < b)) return 0; let m = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth(); if (b.getUTCDate() < a.getUTCDate()) m--; return Math.max(0, m);
}
/** The SIP dates of a goal that have come round since its saved amount was typed. When the money goes into a holding,
 *  a date counts only once a buy is recorded there (a few days early or late is fine); until then it is "waiting". */
export function goalSips(g, asOf) {
  const day = Number(g.sip_day) || 0, out = { done: 0, waiting: '', next: '' };
  if (!(day >= 1 && day <= 31) || !(Number(g.monthly_contribution) > 0)) return null;
  const on = (y, m) => new Date(Date.UTC(y, m, Math.min(day, new Date(Date.UTC(y, m + 1, 0)).getUTCDate()))).toISOString().slice(0, 10);
  const early = d => new Date(Date.parse(d) - 3 * 864e5).toISOString().slice(0, 10);
  const now = today(), y = Number(asOf.slice(0, 4)), m0 = Number(asOf.slice(5, 7)) - 1;
  const buys = g.invest_id && S.get('Assets', g.invest_id) ? S.all('Trades').filter(t => t.asset_id === g.invest_id && t.kind === 'buy' && t.note !== 'Opening position') : null;
  for (let i = 0; i < 1200; i++) {
    const d = on(y, m0 + i);
    if (d <= asOf) continue;
    if (d > now) { out.next = d; break; }
    if (!buys || buys.some(t => t.date >= early(d) && t.date < early(on(y, m0 + i + 1)))) out.done++; else out.waiting = d;
  }
  return out;
}
export function goalStatus(g) {
  const w = wealth();
  let current, sinceSaved = 0, sips = null;
  const fx = fxRate(g.currency || 'INR');   // goals in another currency are compared in rupees
  const rr = (Number(g.expected_return) || 0) / 1200, sip = Number(g.monthly_contribution) || 0;
  if (g.track_by === 'Manual') {
    // "Saved so far" is what you had on the day you typed it; the SIP you run for the goal keeps adding to it every month
    // since then (with the expected return), so progress moves without you editing the goal each month.
    const asOf = String(g.saved_as_of || g.updated_at || g.created_at || today()).slice(0, 10), m = monthsSince(asOf);
    // With a SIP date set, the SIP is added on that date instead of a month after you typed the amount.
    sips = goalSips(g, asOf);
    const base = (Number(g.saved_manual) || 0) * fx, held = Math.floor(m), n = sips ? sips.done : held;
    current = rr ? base * Math.pow(1 + rr, held) + sip * (Math.pow(1 + rr, n) - 1) / rr : base + sip * n; sinceSaved = n;
  }
  else if (g.track_by === 'Net Worth') current = w.netWorth;
  else if (g.track_by === 'Linked') { const ids = String(g.linked_ids || '').split(',').filter(Boolean);
    current = ids.reduce((s, id) => { const a = S.get('Assets', id); if (a) return s + assetValue(a); const ac = S.get('Accounts', id); return s + (ac ? Math.max(0, accountBalance(ac)) : 0); }, 0); }
  else current = allocation().by[g.track_by] || w.byClass[g.track_by] || 0;
  const months = monthsLeft(g.target_date);
  const target = (Number(g.target_amount) || 0) * fx * Math.pow(1 + (Number(g.inflation) || 0) / 100, months / 12);
  const r = (Number(g.expected_return) || 0) / 1200;
  const grow = (pv, pmt, n) => r ? pv * Math.pow(1 + r, n) + pmt * (Math.pow(1 + r, n) - 1) / r : pv + pmt * n;
  const projected = grow(current, Number(g.monthly_contribution) || 0, months);
  let needed = 0;
  if (current < target) {
    if (months < 1) needed = target - current;
    else { const fvNow = r ? current * Math.pow(1 + r, months) : current; const gap = Math.max(0, target - fvNow);
      needed = r ? gap * r / (Math.pow(1 + r, months) - 1) : gap / months; }
  }
  const pct = target ? Math.min(1, current / target) : 0;
  const status = current >= target ? 'Done' : projected >= target ? 'On track' : 'Off track';
  return { current, target, months, projected, needed, pct, status, sinceSaved, sips, saved: g.track_by === 'Manual' ? (Number(g.saved_manual) || 0) * fx : current };
}

// ── Snapshots ───────────────────────────────────────────────────────
export function snapshotStats() {
  const s = snapshots();
  if (s.length < 2) return null;
  const first = s[0], last = s.at(-1);
  let best = null;
  for (let i = 1; i < s.length; i++) { const d = s[i].net_worth - s[i - 1].net_worth; if (!best || d > best.d) best = { d, date: s[i].date }; }
  return { growth: last.net_worth - first.net_worth, growthPct: first.net_worth ? (last.net_worth - first.net_worth) / Math.abs(first.net_worth) : 0,
    best, avg: (last.net_worth - first.net_worth) / (s.length - 1) };
}

// ── XIRR (Newton + bisection fallback) ──────────────────────────────
export function xirr(flows) {
  const f = flows.filter(x => x.date && Number(x.amount)).map(x => ({ t: new Date(x.date), a: Number(x.amount) })).sort((x, y) => x.t - y.t);
  if (!f.some(x => x.a < 0) || !f.some(x => x.a > 0)) return null;
  const t0 = f[0].t;
  const npv = r => f.reduce((s, x) => s + x.a / Math.pow(1 + r, (x.t - t0) / (365 * 864e5)), 0);
  let lo = -0.9999, hi = 100;
  if (npv(lo) * npv(hi) > 0) return null;
  for (let i = 0; i < 200; i++) { const mid = (lo + hi) / 2; if (npv(lo) * npv(mid) <= 0) hi = mid; else lo = mid; }
  return (lo + hi) / 2;
}

// ── Essentials ──────────────────────────────────────────────────────
export function essentials() {
  const m = ym();
  const months = [1, 2, 3].map(k => addMonths(m, -k)).filter(x => S.all('Transactions').some(t => t.date.startsWith(x)));
  const n = Math.max(1, months.length);
  // Savings rate counts only accounts marked "Count in savings rate" (all by default); entries with no account always count.
  const off = new Set(S.all('Accounts').filter(a => [true, 'TRUE', 'true'].includes(a.exclude_savings)).map(a => a.id));
  const counted = t => !off.size || !t.account_id || !off.has(t.account_id);
  const sum = months.reduce((acc, x) => { const t = totals(txInRange(...monthRange(x)).filter(counted)); acc.income += t.income; acc.spending += t.spending; acc.invested += t.invested; return acc; }, { income: 0, spending: 0, invested: 0 });
  const num = k => { const v = S.setting(k); return v === '' ? null : Number(v); };
  const income = num('profile_monthly_income') ?? sum.income / n;
  const expense = num('profile_monthly_expense') ?? sum.spending / n;
  const savings = num('profile_monthly_savings') ?? income - expense;
  const age = num('profile_age');
  const w = wealth();
  const ef = activeAssets().filter(a => a.emergency_fund).reduce((s, a) => s + assetValue(a), 0)
    + activeAccounts().filter(a => a.emergency_fund).reduce((s, a) => s + Math.max(0, accountBalance(a)), 0);
  const emi = activeLiabilities().reduce((s, l) => s + (Number(l.emi) || 0), 0);
  const efTarget = Number(S.setting('emergency_months_target')) || 6, srTarget = (Number(S.setting('savings_rate_target')) || 20) / 100;
  const clamp = x => Math.max(0, Math.min(100, Math.round(x)));
  const nwYears = expense ? w.netWorth / (expense * 12) : 0, nwTarget = age ? Math.max(1, (age - 20) / 2) : 10;
  const checks = [
    { key: 'runway', name: 'Emergency fund runway', value: expense ? ef / expense : 0, fmt: v => v.toFixed(1) + ' months', target: `${efTarget} months`,
      score: clamp((expense ? ef / expense : 0) / efTarget * 100), tip: 'Months your emergency-fund holdings and accounts can cover your expenses.' },
    { key: 'savings', name: 'Savings rate', value: income ? savings / income : 0, fmt: v => (v * 100).toFixed(0) + '%', target: `${Math.round(srTarget * 100)}%+`,
      score: clamp((income ? savings / income : 0) / srTarget * 100), tip: 'Share of your income you keep each month.' },
    { key: 'emi', name: 'EMI to income', value: income ? emi / income : 0, fmt: v => (v * 100).toFixed(0) + '%', target: 'Under 30%',
      score: clamp(income ? (emi / income <= 0.3 ? 100 : 100 - (emi / income - 0.3) / 0.3 * 100) : (emi ? 0 : 100)), tip: 'Loan EMIs as a share of income. Lenders get uneasy above 40%.' },
    { key: 'debt', name: 'Debt to assets', value: w.assets ? w.liabilities / w.assets : 0, fmt: v => (v * 100).toFixed(0) + '%', target: 'Under 30%',
      score: clamp(w.assets ? (w.liabilities / w.assets <= 0.3 ? 100 : 100 - (w.liabilities / w.assets - 0.3) / 0.5 * 100) : 100), tip: 'How much of what you own is funded by loans.' },
    { key: 'invest', name: 'Investment rate', value: income ? sum.invested / n / income : 0, fmt: v => (v * 100).toFixed(0) + '%', target: '20%+',
      score: clamp((income ? sum.invested / n / income : 0) / 0.2 * 100), tip: 'Share of income going into investments.' },
    { key: 'nw', name: 'Net worth ÷ yearly expenses', value: nwYears, fmt: v => v.toFixed(1) + ' years', target: `${nwTarget.toFixed(0)}+ years`,
      score: clamp(nwYears / nwTarget * 100), tip: 'Years your net worth could fund your lifestyle. The target grows with age.' },
  ];
  const score = Math.round(checks.reduce((s, c) => s + c.score, 0) / checks.length);
  return { income, expense, savings, age, ef, emi, months: months.length, checks, score, autoIncome: sum.income / n, autoExpense: sum.spending / n, autoExpenseAll: months.reduce((x, k) => x + totals(txInRange(...monthRange(k))).spending, 0) / n };   // all accounts: for runway and cover
}
export const grade = s => s >= 80 ? 'Healthy' : s >= 50 ? 'Needs work' : 'At risk';

// ── Loan terms (principal, rate, start, due date) ───────────────────
const addMo = (iso, n) => {   // pure date arithmetic: no time zones involved
  let [y, m, d] = iso.split('-').map(Number); m += n; y += Math.floor((m - 1) / 12); m = ((m - 1) % 12 + 12) % 12 + 1;
  const dim = new Date(Date.UTC(y, m, 0)).getUTCDate(); return `${y}-${String(m).padStart(2, '0')}-${String(Math.min(d, dim)).padStart(2, '0')}`; };
const monthsBetween = (a, b) => { const x = new Date(a), y = new Date(b); return (y.getFullYear() - x.getFullYear()) * 12 + y.getMonth() - x.getMonth(); };
/** Full schedule from the loan's terms, or null when terms are missing. EMI is worked out from principal, rate and tenure, like the bank's. */
export function loanTerms(l) {
  const P = Number(l.principal) || 0, rate = Number(l.interest_rate) || 0, start = l.start_date; let end = l.due_date;
  // No end date but an EMI: the tenure follows from principal, rate and EMI (bank statements often show only these).
  if (!end && P && start && Number(l.emi) > 0 && l.repayment !== 'bullet') { const r0 = rate / 1200, e = Number(l.emi);
    const n0 = r0 ? (e > P * r0 ? Math.ceil(-Math.log(1 - P * r0 / e) / Math.log(1 + r0)) : 0) : Math.ceil(P / e);
    if (n0 > 0 && n0 < 720) end = addMo(l.first_emi_date || addMo(start, 1), n0 - 1); }
  if (!P || !start || !end || end <= start || l.repayment === 'flexible' || l.type === 'Credit Card') return null;
  const first = l.first_emi_date || addMo(start, 1);
  const n = Math.max(1, monthsBetween(first, end) + 1), r = rate / 1200, bullet = l.repayment === 'bullet';
  // Bullet (interest-only, e.g. most gold loans): interest every month, the whole principal on the last date.
  const emi = bullet ? P * r : r ? P * r / (1 - Math.pow(1 + r, -n)) : P / n;
  const rows = []; let bal = P;
  for (let k = 1; k <= n; k++) { const int = bal * r, prin = k === n ? bal : bullet ? 0 : Math.min(emi - int, bal); bal = Math.max(0, bal - prin); rows.push({ k, date: addMo(first, k - 1), emi: int + prin, interest: int, principal: prin, balance: bal }); }
  const t = today(), past = rows.filter(x => x.date <= t).length;
  const interest = rows.reduce((s, x) => s + x.interest, 0);
  return { P, rate, emi, n, rows, past, interest, payable: P + interest, first, next: rows[past]?.date || null, start, end, bullet };
}
/** Prepayment on the scheduled path: extra paid once (now) or every `every` months, applied after the current instalment. */
export function loanPrepay(T, extra, every = 0, mode = 'tenure') {
  const r = T.rate / 1200; let bal = T.past ? T.rows[T.past - 1].balance : T.P, emi = T.emi, interest = T.rows.slice(0, T.past).reduce((s, x) => s + x.interest, 0), paid = 0, k = T.past;
  const take = x => { const v = Math.min(x, bal); bal -= v; paid += v; };
  take(extra);
  if (mode === 'emi') { const left = T.n - k; emi = r ? bal * r / (1 - Math.pow(1 + r, -left)) : bal / Math.max(1, left); }
  let lastDate = T.rows[Math.max(0, k - 1)]?.date || T.first;
  while (bal > 0.5 && k < T.n + 600) { k++; const int = bal * r; interest += int; bal = Math.max(0, bal - Math.min(emi - int, bal)); lastDate = addMo(T.first, k - 1);
    if (every && bal > 0.5 && (k - T.past) % every === 0) take(extra); }
  return { months: k, saved: T.interest - interest, interest, paid, end: lastDate, emi };
}


// ── Emergency fund: one answer for "does this count?", shared by Essentials and the switch on each account / holding.
// Until you choose, Finora counts the suggested ones (bank and cash accounts, FDs, liquid and debt funds). Once you flip any
// switch or save the Essentials list, exactly the switched-on ones count (ef_mode = manual), even if that is none.
const EF_LIQUID = new Set(['Savings Account', 'Cash', 'Bank FD', 'Corporate FD', 'Recurring Deposit', 'Liquid Fund', 'Debt Mutual Fund', 'Arbitrage Fund']);
export const efOn = v => v === true || v === 'TRUE' || v === 'true';
export function efPool() {
  return [...activeAccounts().filter(a => a.type !== 'Credit card').map(a => ({ id: a.id, kind: a.type, name: a.name, group: 'Accounts', v: Math.max(0, accountBalance(a) * fxRate(a.currency)), flag: efOn(a.emergency_fund), auto: a.type !== 'Broker', tab: 'Accounts' })),
    ...activeAssets().filter(a => a.asset_type !== 'Loan Given').map(a => { const liquid = a.category === 'Cash & Savings' || EF_LIQUID.has(a.asset_type);
      return { id: a.id, kind: a.asset_type, name: a.name, group: liquid ? 'Liquid investments' : 'Other investments', v: assetValue(a), flag: efOn(a.emergency_fund), auto: liquid, tab: 'Assets' }; })];
}
export function efChosen(pool = efPool()) {
  const legacy = String(S.setting('ef_ids') || '').split(',').filter(Boolean);
  if (legacy.length) return { items: pool.filter(c => legacy.includes(c.id)), how: 'chosen by you', manual: true };
  const picked = pool.filter(c => c.flag);
  return S.setting('ef_mode') === 'manual' || picked.length ? { items: picked, how: 'chosen by you', manual: true } : { items: pool.filter(c => c.auto), how: 'suggested', manual: false };
}
/** Is this account / holding counted in the emergency fund right now? For a new one (no id yet), what it would be by default. */
export function efCounts(id, kind = { tab: 'Accounts', type: 'Bank account' }) {
  const pool = efPool(), ch = efChosen(pool);
  if (id && pool.some(c => c.id === id)) return ch.items.some(c => c.id === id);
  if (ch.manual) return false;
  return kind.tab === 'Accounts' ? !['Broker', 'Credit card'].includes(kind.type) : kind.category === 'Cash & Savings' || EF_LIQUID.has(kind.asset_type);
}
/** Switch one account / holding in or out. The first switch turns the current (suggested) list into your own choice, so
 *  everything else that was counted stays counted. */
export function setEmergency(id, on) {
  const pool = efPool(), ch = efChosen(pool);
  S.bulk(() => {
    if (!ch.manual || String(S.setting('ef_ids') || '')) { for (const c of ch.items) if (!c.flag) S.update(c.tab, c.id, { emergency_fund: true }); if (S.setting('ef_ids')) S.setSetting('ef_ids', ''); }
    if (S.setting('ef_mode') !== 'manual') S.setSetting('ef_mode', 'manual');
    const tab = S.get('Accounts', id) ? 'Accounts' : 'Assets', row = S.get(tab, id);
    if (row && efOn(row.emergency_fund) !== on) S.update(tab, id, { emergency_fund: on });
  });
}

// ── Target vs actual colours ────────────────────────────────────────
/** How far off target counts as fine (green), drifting (amber) and needing a rebalance (red). Both in fractions; amber > green always. */
export function gapBands() {
  const g = Math.max(0.001, (Number(S.setting('rebalance_threshold')) || 5) / 100);
  let a = (Number(S.setting('rebalance_red')) || 0) / 100; if (!(a > g)) a = g * 2;
  return { g, a };
}
export const gapTone = gap => { const { g, a } = gapBands(), x = Math.abs(gap); return x <= g + 1e-9 ? 'g' : x <= a + 1e-9 ? 'a' : 'r'; };

/** A trade's amount the way the broker's allotment / contract note states it (Zerodha's email):
 *  a buy is what left your bank less its charges (₹1,310 − ₹0.07 stamp duty = ₹1,309.93), a sell is what reached
 *  your bank plus its charges. With no charges recorded: units × price, else the stored amount (FDs, dividends).
 *  Coin's transaction history instead shows units × NAV (₹1,309.97): units are rounded to 3 decimals, so it is a
 *  few paise off. Units, current value and XIRR are the same either way. */
export function tradeValue(t) {
  const amt = Number(t.amount) || 0, ch = Number(t.charges) || 0, u = Number(t.units) || 0, p = Number(t.price) || 0;
  if (ch > 0 && t.kind === 'buy') return Math.round((amt - ch) * 100) / 100;
  if (ch > 0 && t.kind === 'sell') return Math.round((amt + ch) * 100) / 100;
  if (u > 0 && p > 0 && (t.kind === 'buy' || t.kind === 'sell')) return Math.round(u * p * 100) / 100;
  return amt;
}
