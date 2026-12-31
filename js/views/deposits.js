// Fixed and recurring deposits: the extra form fields, paying instalments, maturity, early withdrawal and renewal.
import * as S from '../store.js';
import * as C from '../calc.js';
import { inr, esc, sheet, options, toast, niceDate } from '../ui.js';
import { icon } from '../icons.js';
import { lucide } from '../caticons.js';
import { paidFrom, creditTo } from './assets.js';

const TYPES = new Set(['Bank FD', 'Corporate FD', 'Recurring Deposit']);
export const isDeposit = a => TYPES.has(a.asset_type);
export const matured = a => !!a.maturity_date && a.maturity_date <= C.today();
const money = x => inr(x, { full: true });
const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const plusDays = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
const AFTER = [['credit', 'Put the money in this bank account'], ['ask', 'Just remind me'], ['renew_all', 'Renew principal + interest'], ['renew_principal', 'Renew principal, pay me the interest']];
// What can be picked at the bank. The first two both pay at the end: compounded every quarter, or simple interest (usual under 6 months).
const PAYOUT = [['cumulative', 'At maturity (compounded quarterly)'], ['simple', 'At maturity (simple interest)'], ['monthly', 'Every month'], ['quarterly', 'Every quarter']];
const periodic = v => v === 'monthly' || v === 'quarterly';
const payoutKey = det => periodic(det.payout) ? det.payout : det.compounding === 'Simple' ? 'simple' : 'cumulative';
/** The bank account a deposit sits in: interest and maturity money go back there. */
export const bankOf = a => a.account_id || C.assetDetails(a).to_account || '';
/** Asked first on the form. Money comes back to this account, so there is no separate "where does it go" question. */
export function bankField(existing, a) {
  const now = existing ? bankOf(a) || sourceAccount(a) : a.account_id || '';
  const list = C.activeAccounts().filter(x => x.type === 'Bank account' || x.id === now);
  return `<label id="dp-bank" hidden><span id="dp-bank-l">Bank account *</span><select name="bank">${options(list.map(x => [x.id, x.name]), now, { blank: 'Choose your bank' })}</select>
    <span class="hint" style="margin:0">${list.length ? 'Interest and maturity money come back to this account.' : 'Add your bank on the Accounts page first, then open this again.'}</span></label>`;
}
/** The account the deposit's money first came out of. */
function sourceAccount(a) {
  return C.assetDetails(a).paid_from || S.all('Trades').find(t => t.asset_id === a.id && t.kind === 'buy' && t.account_id)?.account_id
    || S.all('Transactions').find(t => t.type === 'Expense' && String(t.tags || '').split(/[\s,]+/).includes(`asset:${a.id}`))?.account_id || '';
}

// ── Add / edit form ────────────────────────────────────────────────
export const tenureFields = () => `<div class="grid2" id="dp-tenure"><label>Or tenure: months<input name="ten_m" type="number" min="0" step="1" inputmode="numeric" placeholder="e.g. 12"></label><label>Days<input name="ten_d" type="number" min="0" step="1" inputmode="numeric" placeholder="e.g. 76"></label></div>`;
export function maturityFields(existing, a) {
  const det = C.assetDetails(a);
  return `<div id="dp-more"><label id="dp-payout">Interest paid<select name="payout">${options(PAYOUT, payoutKey(det))}</select></label>
    <label>On maturity<select name="on_maturity">${options(AFTER, det.on_maturity || (existing ? 'ask' : 'credit'))}</select></label>
    <label>Bank's maturity amount (optional)<input name="maturity_amount" type="number" step="any" inputmode="decimal" value="${esc(det.maturity_amount || '')}" placeholder="From your FD receipt"></label>
    <p class="xs" id="dp-est" style="margin:0"></p></div>`;
}
export function syncForm(el, f, ty, existing) {
  const dep = TYPES.has(ty), rd = ty === 'Recurring Deposit', $ = q => el.querySelector(q);
  $('#dp-more').hidden = !dep; $('#dp-tenure').hidden = !dep;
  // a deposit asks for its bank at the top instead of "Held in"; how it compounds follows from the term, so it isn't asked
  $('#dp-bank').hidden = !dep; if (dep) $('#af-held').hidden = true;
  $('#dp-bank-l').textContent = `Which bank is this ${rd ? 'RD' : 'FD'} with? *`;
  f.compounding.closest('label').hidden = dep; f.compounding.closest('.grid2').style.gridTemplateColumns = dep ? 'minmax(0,1fr)' : '';
  // paid from the same bank unless you pick cash or something else
  if (f.paid_from) {
    const auto2 = () => { if (!el.dataset.paid && (f.paid_from.dataset.auto || !f.paid_from.value)) { const v = TYPES.has(f.asset_type_now) ? f.bank.value : ''; f.paid_from.value = v; f.paid_from.dataset.auto = v ? '1' : ''; } };
    if (!el.dataset.payWired) { el.dataset.payWired = '1'; f.paid_from.addEventListener('change', () => { el.dataset.paid = '1'; }); f.bank.addEventListener('change', auto2); }
    f.asset_type_now = ty; auto2();
  }
  // the value works itself out, so it is only asked for when automatic updating is off
  const auto = dep && f.auto.checked;
  $('#af-cur-w').hidden = auto; $('#af-inv-l').closest('label').hidden = rd && (!existing || C.assetDetails(existing).rd_plan === true);
  $('#af-vals').style.gridTemplateColumns = auto ? 'minmax(0,1fr)' : '';
  if (!dep) return;
  $('#af-inv-l').textContent = 'Amount deposited *'; $('#af-inv-h').hidden = true;
  $('#af-start-l').textContent = rd ? 'First instalment' : 'Investment date';
  $('#dp-payout').hidden = rd;
  // An RD can't renew itself; with interest paid out on the way there is none left to add, so only the deposit renews.
  const offer = () => {
    const sel = f.on_maturity, paid = !rd && periodic(f.payout.value);
    [...sel.options].forEach(o => { o.hidden = o.disabled = (rd && o.value.startsWith('renew')) || (paid && o.value === 'renew_principal'); });
    if (paid && sel.value === 'renew_principal') sel.value = 'renew_all'; else if (sel.selectedOptions[0]?.disabled) sel.value = 'credit';
    [...sel.options].find(o => o.value === 'renew_all').textContent = paid ? 'Renew the deposit' : AFTER[2][1];
  };
  offer(); f.payout.onchange = offer;
  if (rd && !existing) f.compounding.value = 'Quarterly';
  if (!el.dataset.wired) {
    el.dataset.wired = '1'; let compTouched = !!existing;
    const tenure = () => { const s = f.inv_date.value || C.today(), m = Number(f.ten_m.value) || 0, d = Number(f.ten_d.value) || 0; if (m || d) f.maturity_date.value = plusDays(C.plusMonths(s, m), d); };
    // a select fires "input" before "change", so the pick is noted on both or the default would put itself back
    const picked = () => { compTouched = true; f.compounding.value = f.payout.value === 'simple' ? 'Simple' : 'Quarterly'; };
    f.payout.addEventListener('input', picked); f.payout.addEventListener('change', picked);
    const estimate = () => {
      const s = f.inv_date.value, e = f.maturity_date.value, rate = Number(f.interest_rate.value) || 0;
      // until you pick one, the usual bank practice: simple interest under six months, otherwise compounded every quarter
      if (!compTouched) {
        const short = f.asset_type_now !== 'Recurring Deposit' && s && e && days(s, e) < 181;
        if (!periodic(f.payout.value)) f.payout.value = short ? 'simple' : 'cumulative';
        f.compounding.value = short ? 'Simple' : 'Quarterly';
      }
      const isRd = f.asset_type_now === 'Recurring Deposit';
      if (isRd && !existing) f.compounding.value = 'Quarterly';
      const p = Number(isRd ? f.instalment.value : f.invested.value) || 0;
      const n = isRd && s && e ? C.rdDates(s, e, e).length : 0;
      $('#af-rd-h').textContent = isRd && n ? `${n} instalments, ${money(n * p)} in all. Each new one is taken from the “Paid from” account on its date.` : '';
      if (!p || !s || !e || e <= s || !rate) { $('#dp-est').textContent = ''; return; }
      const fake = { asset_type: isRd ? 'Recurring Deposit' : 'Bank FD', invested: p, interest_rate: rate, bought_on: s, maturity_date: e, currency: f.currency.value,
        details: { compounding: f.compounding.value, instalment: p, rd_plan: isRd, payout: !isRd && periodic(f.payout.value) ? f.payout.value : 'cumulative', maturity_amount: f.maturity_amount.value } };
      const r = C.depositValue(fake, e), paidOut = !isRd && periodic(f.payout.value);
      $('#dp-est').innerHTML = paidOut ? `${days(s, e)} days. Interest is about <b>${money(Math.round(p * rate / 100 / (f.payout.value === 'monthly' ? 12 : 4)))}</b> each ${f.payout.value === 'monthly' ? 'month' : 'quarter'}; ${money(p)} comes back at maturity.`
        : `${days(s, e)} days. At maturity you get about <b>${money(r.value)}</b> (interest ${money(r.value - r.principal)}).`;
    };
    el.addEventListener('input', e => { if (['ten_m', 'ten_d'].includes(e.target.name)) tenure(); else if (e.target.name === 'maturity_date') f.ten_m.value = f.ten_d.value = ''; estimate(); });
    el.addEventListener('change', e => { if (e.target.name === 'inv_date') tenure(); if (e.target.name === 'auto') syncForm(el, f, f.asset_type_now, existing); estimate(); });
    f.dpEstimate = estimate;
  }
  f.asset_type_now = ty; f.dpEstimate();
}
/** Puts the deposit's choices on the asset being saved; returns a message when something needed is missing. */
export function readForm(f, d, dd, existing) {
  const rd = d.asset_type === 'Recurring Deposit', end = d.maturity_date, start = d.bought_on;
  if (end && end <= start) return 'The maturity date must be after the start date';
  if (!d.account_id) return 'Choose the bank account for this deposit';
  dd.on_maturity = f.on_maturity.value; dd.to_account = d.account_id; dd.payout = !rd && periodic(f.payout.value) ? f.payout.value : 'cumulative';
  if (Number(f.maturity_amount.value) > 0) dd.maturity_amount = Number(f.maturity_amount.value); else delete dd.maturity_amount;
  if (dd.on_maturity !== 'ask' && !end) return 'Enter the maturity date or tenure';
  // payouts and instalments dated before today were already handled outside the app
  if (!existing) { dd.from = C.today(); dd.paid_from = f.paid_from?.value || ''; }
  if (rd && (!existing || dd.rd_plan)) {
    if (!(Number(f.instalment.value) > 0)) return 'Enter the monthly instalment';
    if (!end) return 'Enter the maturity date or tenure';
    dd.rd_plan = true; dd.instalment = Number(f.instalment.value);
    d.invested = dd.instalment * C.rdDates(start, end, C.today()).length; d.current_value = d.invested;
  } else {
    if (!(Number(d.invested) > 0)) return 'Enter the amount deposited';
    if (dd.auto) d.current_value = d.invested;
  }
  return '';
}

// ── What happens on its own ────────────────────────────────────────
/** RD instalments, interest payouts and maturity. Entry ids come from the deposit and the date, so nothing is booked twice. */
export function run() {
  let made = 0;
  for (const id of S.all('Assets').filter(a => isDeposit(a) && a.status !== 'closed').map(a => a.id)) {
    let a = S.get('Assets', id); const det = C.assetDetails(a), today = C.today();
    const save = patch => { S.update('Assets', id, patch); a = S.get('Assets', id); };
    if (C.isRdPlan(a)) {
      const p = Number(det.instalment), all = C.rdDates(a.bought_on, a.maturity_date, today);
      for (const d of all.filter(d => d > (det.done || ''))) {
        const own = d >= (det.from || a.bought_on), acc = own ? det.paid_from : '';
        if (S.get('Trades', `dtr_${id}_${d}`)) continue;
        const tx = acc ? paidFrom(acc, p, d, a, `RD instalment: ${a.name}`, undefined, `dep_${id}_${d}`) : null; if (tx) made++;
        S.add('Trades', { id: `dtr_${id}_${d}`, asset_id: id, date: d, kind: 'buy', amount: p, account_id: acc || '', tx_id: tx?.id || '', note: 'Instalment' });
      }
      const last = all[all.length - 1] || '';
      if (last > (det.done || '') || Number(a.invested) !== p * all.length) { det.done = last; save({ invested: p * all.length, current_value: p * all.length, details: JSON.stringify(det) }); }
    }
    if (det.payout && det.payout !== 'cumulative' && det.to_account && Number(a.interest_rate) > 0) {
      const step = det.payout === 'monthly' ? 1 : 3, inv = Number(a.invested) || 0, rate = Number(a.interest_rate) / 100, end = a.maturity_date;
      let gain = 0, done = det.done || '';
      for (let i = 1, prev = a.bought_on; i <= 600; i++) {
        let d = C.plusMonths(a.bought_on, i * step), amt = Math.round(inv * rate * step / 12);
        if (end && d >= end) { d = end; amt = Math.round(inv * rate * days(prev, end) / 365); }   // the last, shorter stretch
        if (d > today) break;
        if (d > (det.done || '') && d >= (det.from || d) && amt > 0 && !S.get('Trades', `dtr_${id}_i${d}`)) {
          const tx = creditTo(det.to_account, amt, d, a, `Interest: ${a.name}`, undefined, `dep_${id}_i${d}`);
          if (tx) { S.update('Transactions', tx.id, { category: 'Interest', exclude_reports: false }); made++; }
          S.add('Trades', { id: `dtr_${id}_i${d}`, asset_id: id, date: d, kind: 'dividend', amount: amt, account_id: det.to_account, tx_id: tx?.id || '', note: 'Interest payout' }); gain += amt;
        }
        if (d > done) done = d;
        prev = d; if (end && d >= end) break;
      }
      if (done !== (det.done || '')) { det.done = done; save({ details: JSON.stringify(det), realized_gain: (Number(a.realized_gain) || 0) + gain }); }
    }
    if (!matured(a) || !det.to_account) continue;
    const amount = C.depositValue(a, a.maturity_date).value;
    if (det.on_maturity === 'credit') { close(a, { date: a.maturity_date, amount, acc: det.to_account }); made++; }
    else if (String(det.on_maturity).startsWith('renew') && a.asset_type !== 'Recurring Deposit') { renew(a, det.on_maturity, amount, det.to_account); made++; }
  }
  return made;
}
/** The money comes back: a bank entry, a closing record and the holding moves to past holdings. */
export function close(a, { date, amount, acc, charges = 0, note = '', early = false, noEntry = false }) {
  if (S.get('Assets', a.id)?.status === 'closed') return;
  const inv = Number(a.invested) || 0;
  const tx = noEntry ? null : creditTo(acc, amount, date, a, `${early ? 'Withdrawn early' : 'Matured'}: ${a.name}`, undefined, `dep_${a.id}_close`);
  S.add('Trades', { id: `dtr_${a.id}_close`, asset_id: a.id, date, kind: 'sell', amount, cost: inv, gain: amount - inv, charges: charges || '', account_id: acc || '', tx_id: tx?.id || '', note: note || (early ? 'Withdrawn early' : 'Matured') });
  S.update('Assets', a.id, { current_value: 0, status: 'closed', realized_gain: (Number(a.realized_gain) || 0) + amount - inv });
}
/** A new deposit for the same length of time starts on the maturity date; the old one is closed. */
function renew(a, mode, amount, acc) {
  const det = C.assetDetails(a), inv = Number(a.invested) || 0, all = mode === 'renew_all', start = a.maturity_date;
  let months = 0; while (months < 600 && C.plusMonths(a.bought_on, months + 1) <= start) months++;
  const end = plusDays(C.plusMonths(start, months), days(C.plusMonths(a.bought_on, months), start));
  if (!(end > start)) return;
  const id = `${a.id}_r`, p = all ? amount : inv;
  delete det.maturity_amount; delete det.done; det.from = start; det.paid_from = '';
  if (!S.get('Assets', id)) {
    S.add('Assets', { ...a, id, invested: p, current_value: p, bought_on: start, maturity_date: end, realized_gain: 0, status: 'active', details: JSON.stringify(det) });
    S.add('Trades', { id: `dtr_${id}`, asset_id: id, date: start, kind: 'buy', amount: p, note: 'Renewed' });
  }
  if (!all && amount > inv) { const tx = creditTo(acc, amount - inv, start, a, `Interest: ${a.name}`, undefined, `dep_${a.id}_close`); if (tx) S.update('Transactions', tx.id, { category: 'Interest', exclude_reports: false }); }
  close(a, { date: start, amount, note: 'Renewed', noEntry: true });
}

// ── Holding page and menu ──────────────────────────────────────────
export function actions(a) {
  if (!isDeposit(a) || a.status === 'closed') return '';
  const m = matured(a);
  return `<div class="row gap" style="margin-top:1rem"><button class="btn small grow" data-dp="${a.id}">${m ? `Receive ${money(C.assetValue(a))}` : 'Withdraw early'}</button>
    ${m && a.asset_type !== 'Recurring Deposit' ? `<button class="btn small ghost grow" data-dprenew="${a.id}">Renew</button>` : ''}</div>`;
}
export function detailRows(a) {
  if (!isDeposit(a)) return [];
  const det = C.assetDetails(a), r = a.maturity_date && Number(a.interest_rate) > 0 ? C.depositValue(a, a.maturity_date) : null;
  return [['Monthly instalment', C.isRdPlan(a) ? money(det.instalment) : ''], ['At maturity', r && a.status !== 'closed' ? money(r.value) : ''], ['Interest paid', PAYOUT.find(x => x[0] === (C.isRdPlan(a) ? 'cumulative' : payoutKey(det)))[1]],
    ['On maturity', a.status !== 'closed' ? AFTER.find(x => x[0] === (det.on_maturity || 'ask'))[1] : ''], ['Comes back to', det.to_account !== bankOf(a) ? S.get('Accounts', det.to_account)?.name : '']];
}
export const menuItems = a => [{ label: matured(a) ? 'Receive money' : 'Withdraw early', icon: lucide('landmark'), onClick: () => openClose(a) },
  ...(matured(a) && a.asset_type !== 'Recurring Deposit' ? [{ label: 'Renew', icon: icon('plus'), onClick: () => openRenew(a) }] : [])];

export function openClose(a) {
  const early = !matured(a), accs = C.activeAccounts().map(x => [x.id, x.name]), det = C.assetDetails(a);
  const value = on => Number(a.interest_rate) > 0 || det.maturity_amount ? C.depositValue(a, on).value : Math.round(Number(a.current_value) || 0);
  const start = early ? C.today() : a.maturity_date, inv = Number(a.invested) || 0;
  sheet(early ? 'Withdraw early' : 'Receive money', `<form class="form" id="dw">
    <label>Date the bank paid<input name="date" type="date" value="${start}" min="${a.bought_on}" max="${C.today()}" required></label>
    <label>Bank's charges / penalty / tax (optional)<input name="charges" type="number" step="any" min="0" inputmode="decimal" placeholder="0"></label>
    <label>Amount that reached you<input name="amount" type="number" step="any" min="0" inputmode="decimal" value="${value(start)}" required></label>
    <p class="xs muted" id="dw-sum" style="margin:-.25rem 0 0"></p>
    <label>Into account<select name="acc">${options(accs, det.to_account || a.account_id || sourceAccount(a) || a.account_id, { blank: 'No account (only close it)' })}</select></label>
    ${early ? '<p class="xs muted">Banks usually pay a lower rate when you break a deposit. Type the amount your bank actually paid.</p>' : ''}
    <div class="row gap" style="margin-top:.75rem"><button type="button" class="btn ghost grow" data-close>Cancel</button><button class="btn grow">${early ? 'Withdraw' : 'Receive'}</button></div></form>`, { sub: a.name, onMount(el, done) {
    const f = el.querySelector('#dw'); let own = false;
    const draw = () => { const g = (Number(f.amount.value) || 0) - inv;
      el.querySelector('#dw-sum').innerHTML = `You deposited ${money(inv)} · ${g >= 0 ? `interest <b class="pos">${money(g)}</b>` : `<b class="neg">${money(-g)} less than you put in</b>`}`; };
    f.addEventListener('input', e => { if (e.target.name === 'amount') own = true;
      else if (!own && ['charges', 'date'].includes(e.target.name)) f.amount.value = Math.max(0, value(f.date.value || start) - (Number(f.charges.value) || 0));
      draw(); });
    draw();
    f.onsubmit = e => { e.preventDefault(); const amount = Number(f.amount.value);
      if (!(amount > 0)) return toast('Enter the amount that reached you', 'err');
      S.bulk(() => close(a, { date: f.date.value, amount, acc: f.acc.value, charges: Number(f.charges.value) || 0, early }));
      done(); toast(f.acc.value ? `${money(amount)} added to ${S.get('Accounts', f.acc.value)?.name}` : 'Deposit closed'); };
  } });
}
export function openRenew(a) {
  const det = C.assetDetails(a), amount = C.depositValue(a, a.maturity_date).value;
  sheet('Renew deposit', `<form class="form" id="dr"><p class="small">Starts ${niceDate(a.maturity_date)} for the same length of time, at ${esc(a.interest_rate)}%. Edit the new one if the bank's rate changed.</p>
    <label>Renew<select name="mode">${options([['renew_all', `Principal + interest (${money(amount)})`], ['renew_principal', `Principal only (${money(a.invested)})`]], 'renew_all')}</select></label>
    <label id="dr-acc">Interest goes into<select name="acc">${options(C.activeAccounts().map(x => [x.id, x.name]), det.to_account || a.account_id || sourceAccount(a), { blank: 'Choose an account' })}</select></label>
    <div class="row gap" style="margin-top:.75rem"><button type="button" class="btn ghost grow" data-close>Cancel</button><button class="btn grow">Renew</button></div></form>`, { sub: a.name, onMount(el, done) {
    const f = el.querySelector('#dr'), sync = () => { el.querySelector('#dr-acc').hidden = f.mode.value === 'renew_all'; };
    f.mode.addEventListener('change', sync); sync();
    f.onsubmit = e => { e.preventDefault(); if (f.mode.value === 'renew_principal' && !f.acc.value) return toast('Choose an account for the interest', 'err');
      S.bulk(() => renew(a, f.mode.value, amount, f.acc.value)); done(); toast('Deposit renewed'); };
  } });
}
document.addEventListener('click', e => {
  const c = e.target.closest('[data-dp]'), r = e.target.closest('[data-dprenew]'); if (!c && !r) return;
  const a = S.get('Assets', c ? c.dataset.dp : r.dataset.dprenew); if (a) (c ? openClose : openRenew)(a);
});
