import { goBack } from '../nav.js';
// Liabilities: FinBoom-style list (expandable rows) and a full loan page — summary, payoff progress, payments,
// cost of the loan, balance chart, EMI breakdown, prepayment calculator and a year-by-year amortization schedule.
import * as S from '../store.js';
import * as C from '../calc.js';
import { loanTypes } from '../types.js';
import { inr, pct, esc, sheet, options, formData, toast, confirmBox, niceDate, lineChart, stackChart, menu } from '../ui.js';
import { icon } from '../icons.js';
import { lucide } from '../caticons.js';
import { LOAN_ICON } from './assets.js';
import { exportCsv } from './accounts.js';
import * as SCH from '../schedule.js';
import { loanAddList, addLoanAmount, editLoanAmount, tempList, tempDue, mainOut, addTemp } from '../loanadd.js';

const ui = { open: new Set(), lf: 'all', sort: 'out', years: new Set(), schedOpen: false, pp: { every: 0, amt: '', mode: 'tenure' } };
const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'SGD', 'AED', 'CAD', 'AUD', 'JPY', 'CHF'];
const fmtD = d => d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '-';
/** Results under the prepayment calculator (redrawn alone while you type, so the keyboard stays open). */
function ppOut(T, R, mode) { const pp = { mode }; return !R ? '<p class="xs muted" style="margin:0">Enter an amount to see savings.</p>' : mode === 'tenure'
        ? `<div class="det-grid"><div><span class="micro">Months saved</span><p>${ym(T.n - R.months)}</p></div><div><span class="micro">New tenure</span><p>${ym(R.months)}</p></div>
            <div><span class="micro">Interest saved</span><p class="pos">${inr(R.saved, { full: true })}</p></div><div><span class="micro">New total interest</span><p>${inr(R.interest, { full: true })}</p></div>
            <div><span class="micro">Total prepaid</span><p>${inr(R.paid, { full: true })}</p></div><div><span class="micro">Debt-free by</span><p>${new Date(R.end).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })}</p></div></div>`
        : `<div class="det-grid"><div><span class="micro">New EMI</span><p>${inr(R.emi, { full: true })}</p></div><div><span class="micro">EMI lower by</span><p class="pos">${inr(T.emi - R.emi, { full: true })}</p></div>
            <div><span class="micro">Interest saved</span><p class="pos">${inr(R.saved, { full: true })}</p></div><div><span class="micro">New total interest</span><p>${inr(R.interest, { full: true })}</p></div>
            <div><span class="micro">Total prepaid</span><p>${inr(R.paid, { full: true })}</p></div><div><span class="micro">Debt-free by</span><p>${new Date(R.end).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })}</p></div></div>`; }
const ym = (n) => { const y = Math.floor(n / 12), m = n % 12; return n <= 0 ? '-' : `${y ? y + 'y ' : ''}${m}m`.trim(); };
const autoTrack = l => String(l.auto_track) !== 'false';
const loanIcon = l => `<span class="acc-tile" style="background:color-mix(in srgb, var(--blue) 10%, var(--card));color:var(--blue);width:1.75rem;height:1.75rem">${lucide(LOAN_ICON[l.type] || 'landmark', 'icon-svg i14')}</span>`;

/** The Recurring entry that pays this loan (added with it, or by Schedule recurring). */
export const loanRecurring = l => S.all('Recurring').find(r => String(r.tags || '').includes(`loan:${l.id}`) || (r.category === 'EMI & Loans' && (r.description || '').includes(l.name)));
/** How a loan type behaves, so each type asks only for what makes sense (a loan from a friend has no EMI or bank). */
export const loanKind = l => { const t = typeof l === 'string' ? l : l?.type;
  return t === 'Friends / Family' ? 'informal' : t === 'Credit Card' ? 'card' : t === 'Gold Loan' ? 'gold' : t === 'Other' ? 'other' : 'emi'; };
/** What the original amount is called for each kind of liability (a bank loan has a principal; money from friends or family is a total borrowed; a card has none). */
const amtLabel = k => ({ emi: 'Principal', gold: 'Loan amount', informal: 'Total borrowed', other: 'Total amount' })[k] || '';
const KIND_HELP = {
  emi: 'Add the loan amount, rate, start and end dates to see the EMI split, the point where principal overtakes interest, prepayment savings and the full schedule.',
  gold: 'Gold loans are often interest-only: you pay interest every month and the full amount at the end. Pick how yours is repaid.',
  informal: 'Only the amount is needed. Add interest or a repay-by date only if you agreed on them.',
  card: 'For a card balance you carry, or a card EMI. Card spends you pay in full each month belong in Accounts instead.',
  other: 'Fill in what applies. Rate and dates are optional.' };

export function openLoanForm(existing = null, preset = {}) {
  const l = existing || { type: preset.type || 'Home Loan', name: '', lender: '', currency: 'INR', outstanding: '', interest_rate: '', emi: '', start_date: loanKind(preset.type || 'Home Loan') === 'informal' || preset.type === 'Credit Card' ? '' : C.today(), principal: '', first_emi_date: '', due_date: '', account_id: '', notes: '', account_no: '', collateral: '', repayment: '', min_due: '', bill_date: '' };
  const tracked = existing && autoTrack(existing);
  const tdue = existing ? tempDue(existing) : 0;
  // data-k: which kinds show a field; data-l-<kind>: its label for that kind
  const fld = (kinds, labels, input, extra = '') => `<label data-k="${kinds}" ${Object.entries(labels).map(([k, v]) => `data-l-${k}="${esc(v)}"`).join(' ')}><span class="fl">${esc(labels.all || Object.values(labels)[0])}</span>${input}${extra}</label>`;
  sheet(existing ? 'Edit liability' : 'Add liability', `<form id="lf" class="form">
    <div class="grid2"><label>Type *<select name="type">${options(loanTypes().includes(l.type) ? loanTypes() : [...loanTypes(), l.type], l.type)}</select></label><label>Currency<select name="currency">${options(CURRENCIES, l.currency || 'INR')}</select></label></div>
    <p class="hint" id="lf-help" style="margin-top:-.25rem"></p>
    <label>Name *<input name="name" value="${esc(l.name)}" required placeholder="e.g. Home Loan - SBI"></label>
    ${fld('informal card', { informal: 'Who you borrowed from', card: 'Card / bank' }, `<input name="lender" value="${esc(l.lender)}">`)}
    <div class="grid2"><label><span>Outstanding amount *${tracked ? ' <span class="chip-mini">Auto-tracked</span>' : ''}</span><input name="outstanding" type="number" step="any" value="${esc(tdue ? mainOut(l) : l.outstanding)}" required ${tracked ? 'readonly' : ''}></label>
      ${fld('emi gold informal card other', { emi: 'Interest rate (% a year)', gold: 'Interest rate (% a year)', informal: 'Interest (% a year, optional)', card: 'Interest rate (% a year)', other: 'Interest rate (% a year)' }, `<input name="interest_rate" type="number" step="any" value="${esc(l.interest_rate)}" placeholder="0 if none">`)}</div>
    ${tracked ? '<p class="hint" style="margin-top:-.25rem">Updated automatically from your payments. Use Record payment, or turn off auto-tracking on the loan page to edit it.</p>' : ''}
    ${fld('gold other', { gold: 'Repayment', other: 'Repayment' }, `<select name="repayment">${options([['emi', 'EMI (principal + interest every month)'], ['bullet', 'Interest only, principal at the end'], ['flexible', 'Flexible / when I can']], l.repayment || (loanKind(l) === 'gold' ? 'bullet' : 'emi'))}</select>`)}
    <div class="grid2">${fld('emi gold informal other', { emi: 'Loan amount (principal)', gold: 'Loan amount', informal: 'Amount borrowed', other: 'Amount borrowed' }, `<input name="principal" type="number" step="any" value="${esc(l.principal)}">`)}
      ${fld('emi gold informal other', { emi: 'Monthly EMI', gold: 'Monthly payment', informal: 'Monthly repayment (optional)', other: 'Monthly payment' }, `<input name="emi" type="number" step="any" value="${esc(l.emi)}" placeholder="worked out if blank">`)}
      ${fld('card', { card: 'Minimum due' }, `<input name="min_due" type="number" step="any" value="${esc(l.min_due)}">`)}</div>
    <div class="grid2">${fld('emi gold informal other', { emi: 'Start date', gold: 'Start date', informal: 'Date borrowed (optional)', other: 'Start date' }, `<input name="start_date" type="date" value="${esc(l.start_date)}">`)}
      ${fld('emi gold informal card other', { emi: 'Last EMI date (end of tenure)', gold: 'Due date (end of tenure)', informal: 'Repay by (optional)', card: 'Payment due date', other: 'End date' }, `<input name="due_date" type="date" value="${esc(l.due_date)}">`)}</div>
    ${fld('emi gold other', { emi: 'Or tenure', gold: 'Or tenure', other: 'Or tenure' }, `<span class="row gap"><input name="ten_y" type="number" min="0" step="1" placeholder="years" aria-label="Tenure years"><input name="ten_m" type="number" min="0" max="11" step="1" placeholder="months" aria-label="Tenure months"></span>`, '<span class="hint" style="margin:0">Fills the end date from the start date.</span>')}
    ${fld('emi gold', { emi: 'First EMI date' }, `<input name="first_emi_date" type="date" value="${esc(l.first_emi_date)}">`, '<span class="hint" style="margin:0">Optional. Set it if the first EMI came more than a month after the start (e.g. an education-loan moratorium), so the schedule matches your bank\'s.</span>')}
    <p class="xs amber" id="lf-miss" hidden></p>
    ${existing ? '' : fld('emi gold informal other', { emi: 'Where did the money go?', gold: 'Where did the money go?', informal: 'Where did the money go?', other: 'Where did the money go?' }, `<select name="recv_acc">${options(C.activeAccounts().map(a => [a.id, a.name]), '', { blank: 'Not added to any account' })}</select>`,
      '<span class="hint" style="margin:0">The loan amount is added to this account and shows in Transactions (not as income). Keep “Not added…” for an older loan that your balances already include.</span>')}
    ${(() => { const rec = existing && loanRecurring(existing); const d0 = l.first_emi_date || l.start_date || C.today();
      return rec ? `<p class="hint">${lucide('repeat', 'icon-svg i12')} In Recurring payments: ${esc(C.scheduleText(rec))}. Change it under Money → Recurring.</p>`
      : `<div class="lf-rec card-soft"><label class="switch"><span><b style="font-weight:500" id="lf-rect">Add the EMI to Recurring payments</b><span class="hint" style="display:block;margin:0">Reminds you before each one and adds it with one tap in Review &amp; generate.</span></span><input type="checkbox" class="toggle" name="mkrec" ${existing ? '' : 'checked'}></label>
        <div id="lf-recbox"><label>Paid from<select name="rec_acc">${options(C.activeAccounts().map(a => [a.id, a.name]), l.account_id, { blank: 'Choose the bank account' })}</select></label>
        ${SCH.fields({ frequency: 'Monthly', day: Math.min(28, Number(d0.slice(8, 10))) || '', start_date: d0 }, { freqs: ['Weekly', 'Fortnightly', 'Monthly', 'Quarterly'], label: 'Repeats' })}</div></div>`; })()}
    <details ${existing && (l.account_no || l.collateral || l.notes || (l.lender && !['informal', 'card'].includes(loanKind(l)))) ? 'open' : ''}><summary class="small">More details</summary>
      ${fld('emi gold other', { emi: 'Lender / bank', gold: 'Lender', other: 'Lender' }, `<input name="lender2" value="${esc(l.lender)}" placeholder="e.g. SBI, HDFC">`)}
      ${fld('emi gold card other', { emi: 'Loan account no.', gold: 'Loan account no.', card: 'Card ending', other: 'Account no.' }, `<input name="account_no" value="${esc(l.account_no)}" placeholder="e.g. GL20250401">`)}
      ${fld('emi gold other', { emi: 'Collateral / security', gold: 'Gold pledged (e.g. 40 g, 22K)', other: 'Collateral' }, `<input name="collateral" value="${esc(l.collateral)}">`)}
      <label><span class="fl" id="lf-accl">EMI paid from</span><select name="account_id">${options(C.activeAccounts().map(a => [a.id, a.name]), l.account_id, { blank: 'Choose later' })}</select></label>
      <label>Notes<input name="notes" value="${esc(l.notes)}"></label></details>
    <div class="row gap" style="margin-top:.75rem"><button type="button" class="btn ghost grow" data-close>Cancel</button><button class="btn grow">${existing ? 'Save changes' : 'Add liability'}</button></div></form>`,
  { onMount(el, close) {
    const f = el.querySelector('#lf');
    const apply = () => { const k = loanKind(f.type.value), rep = f.repayment.value;
      el.querySelectorAll('[data-k]').forEach(x => { const on = x.dataset.k.split(' ').includes(k) && !(k === 'gold' && x.querySelector('[name=first_emi_date]') && rep === 'bullet'); x.hidden = !on;
        const lab = x.getAttribute(`data-l-${k}`); if (lab) x.querySelector('.fl').textContent = lab; });
      el.querySelector('#lf-help').textContent = KIND_HELP[k];
      el.querySelector('#lf-accl').textContent = k === 'informal' ? 'Repaid from' : k === 'card' ? 'Paid from' : 'EMI paid from';
      f.name.placeholder = { informal: 'e.g. Ravi (friend)', card: 'e.g. HDFC Millennia balance', gold: 'e.g. Gold Loan - Muthoot' }[k] || 'e.g. Home Loan - SBI';
      // EMI-type loans: say what is still missing for the charts, instead of refusing to save
      const miss = k === 'emi' || (k !== 'informal' && k !== 'card' && rep !== 'flexible') ? [['principal', 'loan amount'], ['interest_rate', 'interest rate'], ['start_date', 'start date'], ['due_date', 'end date']].filter(([n]) => !f[n].value).map(x => x[1]) : [];
      const m = el.querySelector('#lf-miss'); m.hidden = !miss.length; m.textContent = miss.length ? `Add the ${miss.join(', ')} to see the EMI breakdown, prepayment savings and schedule (optional).` : ''; };
    const tenure = () => { const y = Number(f.ten_y.value) || 0, mo = Number(f.ten_m.value) || 0; if (!(y || mo) || !f.start_date.value) return;
      const d = new Date(f.start_date.value + 'T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() + y * 12 + mo); f.due_date.value = d.toISOString().slice(0, 10); apply(); };
    f.addEventListener('change', apply); f.addEventListener('input', e => { if (['ten_y', 'ten_m'].includes(e.target.name)) tenure(); else apply(); });
    if (!existing) f.type.addEventListener('change', () => { if (loanKind(f.type.value) === 'informal' && f.start_date.value === C.today()) f.start_date.value = ''; if (loanKind(f.type.value) === 'gold') f.repayment.value = 'bullet'; });
    apply();
    // Where the money went: the default account for a new loan, nothing for an old one (it is already in your balances).
    const ra = f.recv_acc;
    if (ra) { const defAcc = (C.activeAccounts().find(a => a.is_default) || C.activeAccounts()[0])?.id || '', recent = () => !f.start_date.value || f.start_date.value >= new Date(Date.now() - 45 * 864e5).toISOString().slice(0, 10); let touched = false;
      ra.addEventListener('change', e => { if (e.isTrusted) touched = true; });
      const fresh = () => { if (!touched) ra.value = recent() ? defAcc : ''; }; fresh(); f.start_date.addEventListener('change', fresh); }
    // EMI → Recurring payments, right while adding the loan
    const rb = el.querySelector('#lf-recbox');
    if (rb) { SCH.bind(rb, () => f.first_emi_date.value || f.start_date.value || C.today()); let dayTouched = false;
      const recUi = () => { const k = loanKind(f.type.value); rb.hidden = !f.mkrec.checked;
        el.querySelector('#lf-rect').textContent = k === 'card' ? 'Add the card payment to Recurring payments' : k === 'informal' ? 'Add the repayment to Recurring payments' : 'Add the EMI to Recurring payments';
        el.querySelector('.lf-rec').hidden = k === 'informal' && !Number(f.emi.value); };
      rb.querySelector('[name=day]').addEventListener('change', e => { if (e.isTrusted) dayTouched = true; });
      f.addEventListener('change', e => { if (!dayTouched && ['first_emi_date', 'start_date', 'due_date'].includes(e.target.name)) { const src = loanKind(f.type.value) === 'card' ? f.due_date.value : f.first_emi_date.value || f.start_date.value;
        if (src) { const ds = rb.querySelector('[name=day]'); ds.value = String(Math.min(28, Number(src.slice(8, 10)))); ds.dispatchEvent(new Event('change', { bubbles: true })); } } recUi(); });
      f.addEventListener('input', recUi); recUi(); }
    f.onsubmit = e => {
      e.preventDefault();
      const raw = formData(f), mk = !!f.mkrec?.checked && !el.querySelector('.lf-rec')?.hidden, rule = rb ? SCH.read(rb) : null, recAcc = raw.rec_acc || raw.account_id;
      const recvAcc = raw.recv_acc || ''; delete raw.recv_acc;
      for (const x of ['mkrec', 'rec_acc', 'frequency', 'weekday', 'q_month', 'h_month', 'y_month', 'day', 'biz']) delete raw[x];
      const d = raw, k = loanKind(d.type);
      if (k === 'emi' || k === 'gold' || k === 'other') d.lender = d.lender2 ?? d.lender;
      delete d.lender2; delete d.ten_y; delete d.ten_m;
      if (k === 'emi') d.repayment = 'emi'; if (k === 'informal') d.repayment = Number(d.emi) ? 'emi' : 'flexible'; if (k === 'card') d.repayment = 'flexible';
      for (const x of ['outstanding', 'interest_rate', 'emi', 'principal', 'min_due']) d[x] = d[x] === '' || d[x] == null ? '' : Number(d[x]);
      if (d.interest_rate === '') d.interest_rate = 0;
      if (tdue && d.outstanding !== '') d.outstanding = Math.round((d.outstanding + tdue) * 100) / 100;   // the field shows the main loan only
      if (k === 'card') { d.principal = ''; d.start_date = d.start_date || ''; d.emi = d.emi || ''; }
      if (k === 'informal' && !d.principal) d.principal = d.outstanding;
      if (!d.emi && d.principal && d.due_date && d.start_date && d.repayment !== 'flexible') { const T = C.loanTerms(d); if (T) d.emi = Math.round(T.emi); }
      if (mk && recAcc && !d.account_id) d.account_id = recAcc;
      const saved = existing ? (S.update('Liabilities', existing.id, d), S.get('Liabilities', existing.id)) : S.add('Liabilities', { ...d, status: 'active', auto_track: true });
      // New loan: the money you received goes to that account, as an entry in Transactions.
      if (!existing && saved && k !== 'card' && recvAcc) { const amt = Number(d.principal) || Number(d.outstanding) || 0;
        if (amt > 0) S.add('Transactions', { date: d.start_date || C.today(), type: 'Income', category: 'Liability', description: `Loan received: ${d.name}`, amount: amt, account_id: recvAcc, to_account_id: '', tags: `liab:${saved.id}`, notes: '', source: 'Liability', exclude_reports: false }); }
      let recMsg = '';
      if (mk && saved) {
        const amt = k === 'card' ? Number(d.min_due) || Number(d.outstanding) : Number(d.emi) || (C.loanTerms(saved) ? Math.round(C.loanTerms(saved).emi) : 0);
        if (amt > 0) { const from = [d.first_emi_date, C.today()].filter(Boolean).sort().pop();
          S.add('Recurring', { type: 'Expense', category: 'EMI & Loans', description: `${k === 'card' ? 'Card payment' : 'EMI'}: ${d.name}`, amount: amt, account_id: recAcc || '', ...rule,
            start_date: SCH.firstOn(rule, from), end_date: d.due_date || '', active: true, last_generated: '', tags: `loan:${saved.id}`, notes: 'Added with the loan' });
          recMsg = ' · EMI added to Recurring payments'; }
        else recMsg = ' · add the EMI amount to put it in Recurring payments';
      }
      toast((existing ? 'Changes saved' : 'Liability added') + recMsg); close(); try { preset.onSaved?.(saved); } catch (e) { console.warn(e); }
    };
  } });
}

/** Add loan amount to a liability (or edit / delete one of those entries). The amount goes to an account and to the amount owed; interest and everything else is worked out on the whole amount. */
export function openLoanAmountForm(l, tx = null, { fromTx = false } = {}) {
  const accs = C.activeAccounts();
  const defAcc = tx ? tx.account_id : (accs.find(a => a.is_default) || accs[0])?.id || '';
  sheet(tx ? 'Edit loan amount' : 'Add loan amount', `<form id="bf" class="form">
    <label>Amount received<input name="amount" type="number" step="any" inputmode="decimal" required value="${tx ? esc(tx.amount) : ''}" placeholder="₹0"></label>
    <label>Date<input name="date" type="date" value="${esc(tx?.date || C.today())}"></label>
    <label>Where did the money go?<select name="acc">${options(accs.map(a => [a.id, a.name]), defAcc, { blank: 'Not added to any account' })}</select></label>
    <label>Note (optional)<input name="notes" value="${esc(tx?.notes || '')}" placeholder="e.g. Year 2 fees"></label>
    ${tx && fromTx ? outRow(tx) : ''}
    <p class="hint" id="bf-h" style="margin:.25rem 0 0"></p>
    <div class="row gap" style="margin-top:.75rem">${tx ? `<button type="button" class="btn danger ghost" data-del>${lucide('trash-2')} Delete</button>` : '<button type="button" class="btn ghost grow" data-close>Cancel</button>'}<button class="btn grow">${tx ? 'Save changes' : 'Add amount'}</button></div></form>`,
  { sub: l.name, onMount(el, close) {
    const f = el.querySelector('#bf'), out = Number(l.outstanding) || 0;
    const note = () => { const a = Number(f.amount.value) || 0, d = a - (Number(tx?.amount) || 0);
      el.querySelector('#bf-h').textContent = a ? `Amount owed goes from ${inr(out, { full: true })} to ${inr(Math.max(0, out + d), { full: true })}. This is a liability, not income.` : ''; };
    f.addEventListener('input', note); note();
    f.onsubmit = e => {
      e.preventDefault();
      const d = formData(f), amount = Number(d.amount);
      if (!(amount > 0)) return toast('Enter the amount you received', 'err');
      if (tx) editLoanAmount(tx, { amount, date: d.date || C.today(), acc: d.acc, notes: d.notes, ...(f.out ? { exclude_reports: f.out.checked } : {}) });
      else addLoanAmount(l, { amount, date: d.date || C.today(), acc: d.acc, notes: d.notes });
      window.dispatchEvent(new Event('mm:txsaved')); toast(tx ? 'Changes saved' : `${inr(amount)} added to ${l.name}`); close();
    };
    el.querySelector('[data-del]')?.addEventListener('click', async () => { if (await confirmBox('This takes the amount off what you owe on this liability and off the account.')) { S.remove('Transactions', tx.id); window.dispatchEvent(new Event('mm:txsaved')); toast('Deleted'); close(); } });
  } });
}

function recordPayment(l) {
  const r = (Number(l.interest_rate) || 0) / 1200, out = mainOut(l), temp = tempDue(l), tr = autoTrack(l);
  sheet('Record payment', `<form id="rp" class="form">
    <label>Amount<input name="amount" type="number" step="any" value="${l.emi || ''}" required></label>
    <label>Date<input name="date" type="date" value="${C.today()}"></label>
    <label>Paid from<select name="acc">${options(C.activeAccounts().map(a => [a.id, a.name]), l.account_id, { blank: 'No account (just reduce the balance)' })}</select></label>
    <p class="hint" id="rp-split"></p><div class="row gap"><button type="button" class="btn ghost grow" data-close>Cancel</button><button class="btn grow">Record payment</button></div></form>`, { sub: l.name, onMount(el, close) {
    const f = el.querySelector('#rp');
    const split = () => { const a = Number(f.amount.value) || 0, int = Math.min(a, out * r);
      el.querySelector('#rp-split').textContent = tr ? `Interest ${inr(int, { full: true })} · Principal ${inr(a - int, { full: true })} → outstanding becomes ${inr(Math.max(0, out - (a - int)), { full: true })}` : 'Auto-tracking is off, so the outstanding amount stays as it is.'; };
    split(); f.amount.oninput = split;
    f.onsubmit = e => {
      e.preventDefault();
      const d = formData(f), a = Number(d.amount), int = Math.min(a, out * r);
      S.add('Transactions', { date: d.date, type: 'Expense', category: 'EMI & Loans', description: `EMI: ${l.name}`, amount: a, account_id: d.acc, tags: `loan:${l.id}${tr ? `,prin:${Math.round((a - int) * 100) / 100}` : ''}`, source: 'One-off', exclude_reports: false });
      if (tr) { const left = Math.max(0, out - (a - int)); S.update('Liabilities', l.id, { outstanding: Math.round((left + temp) * 100) / 100, account_id: d.acc || l.account_id, status: left + temp > 0 ? 'active' : 'closed' }); }
      toast('Payment recorded'); close();
    };
  } });
}

/** Temporary money: take some for a short while, or give it back. The total borrowed never changes. */
const isOut = v => [true, 'TRUE', 'true'].includes(v);
/** The same switch every transaction has; shown when a loan entry is edited from Transactions, not from its loan. */
const outRow = tx => `<label class="switch"><span>Leave out of reports</span><input type="checkbox" class="toggle" name="out" ${isOut(tx.exclude_reports) ? 'checked' : ''}></label>`;

export function openTempForm(l, kind, tx = null, { fromTx = false } = {}) {
  const accs = C.activeAccounts(), take = kind === 'take', due = tempDue(l), old = Number(tx?.amount) || 0;
  const defAcc = tx ? tx.account_id : (accs.find(a => a.is_default) || accs[0])?.id || '';
  const skip = !!tx && !take && isOut(tx.exclude_reports);   // a return counts unless switched off
  const showOut = !!tx && fromTx;
  sheet(tx ? (take ? 'Edit temporary money' : 'Edit return') : take ? 'Take temporary money' : 'Return temporary money', `<form id="tf" class="form">
    <label>${take ? 'Amount received' : 'Amount returned'}<input name="amount" type="number" step="any" inputmode="decimal" required value="${tx ? esc(tx.amount) : take ? '' : due || ''}" placeholder="₹0"></label>
    <label>Date<input name="date" type="date" value="${esc(tx?.date || C.today())}"></label>
    <label>${take ? 'Where did the money go?' : 'Paid from'}<select name="acc">${options(accs.map(a => [a.id, a.name]), defAcc, { blank: take ? 'Not added to any account' : 'No account' })}</select></label>
    <label>Note (optional)<input name="notes" value="${esc(tx?.notes || '')}"></label>
    ${showOut ? outRow(tx) : take ? '' : `<label class="switch"><span>Don't count in EMI &amp; Loans<span class="hint" style="display:block;margin:0">Turn on to keep this return out of spending and reports</span></span><input type="checkbox" class="toggle" name="skip" ${skip ? 'checked' : ''}></label>`}
    <p class="hint" id="tf-h" style="margin:.25rem 0 0"></p>
    <div class="row gap" style="margin-top:.75rem">${tx ? `<button type="button" class="btn danger ghost" data-del>${lucide('trash-2')} Delete</button>` : '<button type="button" class="btn ghost grow" data-close>Cancel</button>'}<button class="btn grow">${tx ? 'Save changes' : take ? 'Take money' : 'Return money'}</button></div></form>`,
  { sub: l.name, onMount(el, close) {
    const f = el.querySelector('#tf');
    const after = a => Math.max(0, Math.round((due + (take ? 1 : -1) * (a - old)) * 100) / 100);
    const note = () => { const a = Number(f.amount.value) || 0;
      el.querySelector('#tf-h').textContent = `Temporary to return: ${inr(due, { full: true })}${a && after(a) !== due ? ` → ${inr(after(a), { full: true })}` : ''}. Total borrowed does not change.`; };
    f.addEventListener('input', note); note();
    f.onsubmit = e => {
      e.preventDefault();
      const d = formData(f), amount = Number(d.amount), out = f.out ? f.out.checked : !!f.skip?.checked;
      if (!(amount > 0)) return toast('Enter the amount', 'err');
      if (!take && amount > due + old + 0.001) return toast(`Only ${inr(due + old, { full: true })} is waiting to be returned`, 'err');
      if (take && tx && due + amount - old < -0.001) return toast(`You already returned ${inr(old - due, { full: true })} of this`, 'err');
      if (tx) S.update('Transactions', tx.id, { amount, date: d.date || C.today(), account_id: d.acc || '', notes: d.notes || '', ...(f.out || f.skip ? { exclude_reports: out } : {}) });
      else addTemp(l, { kind, amount, date: d.date || C.today(), acc: d.acc, notes: d.notes, count: !out });
      window.dispatchEvent(new Event('mm:txsaved')); toast(tx ? 'Changes saved' : take ? 'Temporary money added' : 'Return recorded'); close();
    };
    el.querySelector('[data-del]')?.addEventListener('click', async () => { if (await confirmBox('This undoes the entry: the amount owed and the account go back to what they were before it.')) { S.remove('Transactions', tx.id); window.dispatchEvent(new Event('mm:txsaved')); toast('Deleted'); close(); } });
  } });
}

/** Shown only while temporary money is waiting to be returned: that amount, and everything owed on this liability. */
const tempSum = (l, due) => due ? `<dl class="temp-sum"><div><dt>Temporary outstanding</dt><dd>${inr(due, { full: true })}</dd></div><div class="tot"><dt>Total outstanding</dt><dd>${inr(Number(l.outstanding) || 0, { full: true })}</dd></div></dl>` : '';

async function paidOff(l) { if (await confirmBox(`It stops counting in your net worth and moves to Closed loans.${tempDue(l) ? ` This includes ${inr(tempDue(l), { full: true })} of temporary money.` : ''}`, 'Mark as paid off')) { if (tempDue(l)) addTemp(l, { kind: 'return', amount: tempDue(l), date: C.today(), acc: '', notes: 'Marked as paid off', count: false }); S.update('Liabilities', l.id, { status: 'closed', outstanding: 0 }); toast('Marked as paid off'); return true; } }
async function delLoan(l) { if (await confirmBox(`Delete ${l.name}? Recorded payments stay in Transactions.`)) { S.remove('Liabilities', l.id); toast('Deleted'); return true; } }

// ── List ────────────────────────────────────────────────────────────
export function renderLiabilities(el, act = null) {
  // Redraws (open a loan, change the sort) keep using the page header's button slot, so Export / Add never appear twice.
  if (act) renderLiabilities.act = act; else if (renderLiabilities.act?.isConnected) act = renderLiabilities.act;
  const list = S.all('Liabilities');
  const active = list.filter(l => l.status !== 'closed'), closed = list.filter(l => l.status === 'closed');
  const cards = C.activeAccounts().filter(a => a.type === 'Credit card').map(a => ({ a, bal: C.accountBalance(a) })).filter(x => x.bal < 0);
  const total = active.reduce((s, l) => s + (Number(l.outstanding) || 0), 0) + cards.reduce((s, x) => s - x.bal, 0);
  const by = { out: (a, b) => b.outstanding - a.outstanding, rate: (a, b) => b.interest_rate - a.interest_rate, emi: (a, b) => b.emi - a.emi, name: (a, b) => a.name.localeCompare(b.name) }[ui.sort];
  const rows = [...active].sort(by);
  const SORTN = { out: 'Outstanding', rate: 'Interest rate', emi: 'EMI', name: 'Name' };
  const prog = l => { const p = Number(l.principal) || 0; return p ? Math.max(0, Math.min(1, 1 - mainOut(l) / p)) : 0; };
  const actHtml = `<button class="hbtn" data-export aria-label="Export CSV">${icon('download', 'icon-svg i16')}</button><button class="hbtn primary" data-add aria-label="Add liability">${icon('plus', 'icon-svg i16')}</button>`;
  if (act) { act.innerHTML = actHtml; act.onclick = e => el.onclick(e); }
  el.innerHTML = `
  ${act ? '' : `<div class="row" style="justify-content:flex-end;gap:.375rem;margin-bottom:.625rem">${actHtml}</div>`}
  <div class="liab-total"><span class="label">Total liabilities</span><b class="neg">${inr(total, { full: true })}</b></div>
  ${(x => x ? `<p class="xs muted temp-note">Includes ${inr(x, { full: true })} temporary outstanding</p>` : '')(active.reduce((s, l) => s + tempDue(l), 0))}
  ${rows.length + cards.length ? `<div class="row" style="justify-content:flex-end;margin:.625rem 0"><button class="btn ghost small" data-sort>${icon('sliders', 'icon-svg i14')} ${SORTN[ui.sort]} ↓</button></div>
  <section class="liab-table"><div class="liab-head"><span>Name</span><span>Outstanding ↓</span></div>
    ${rows.map(l => { const op = ui.open.has(l.id);
      return `<div class="liab-row ${op ? 'open' : ''}"><button class="liab-main" data-tog="${l.id}">${icon('chevr', 'icon-svg i14 ' + (op ? 'rot' : ''))}${loanIcon(l)}
          <span class="grow" style="min-width:0;text-align:left"><b class="truncate" style="display:block;font-weight:500">${esc(l.name)}</b><span class="liab-chips">${autoTrack(l) ? '<span class="chip-mini">Tracked</span>' : ''}${tempDue(l) ? '<span class="chip-mini">Temporary</span>' : ''}</span></span>
          <span class="mini-bar"><i style="width:${prog(l) * 100}%"></i></span><b class="neg">${inr(l.outstanding, { full: true })}</b></button>
        ${op ? `<div class="liab-more"><div class="det-grid">${(k => [['Type', l.type], ['Outstanding', inr(mainOut(l), { full: true })], ...(amtLabel(k) ? [[amtLabel(k), l.principal ? inr(l.principal, { full: true }) : '-']] : []), ['Interest rate', Number(l.interest_rate) ? Number(l.interest_rate) + '%' : 'Interest-free'],
            k === 'card' ? ['Minimum due', l.min_due ? inr(l.min_due, { full: true }) : '-'] : [k === 'informal' ? 'Monthly repayment' : 'Monthly EMI', l.emi ? inr(l.emi, { full: true }) : '-'], k === 'informal' ? ['Repay by', fmtD(l.due_date)] : k === 'card' ? ['Payment due', fmtD(l.due_date)] : ['Start date', fmtD(l.start_date)]])(loanKind(l)).map(([k, v]) => `<div><span class="micro">${k}</span><p>${esc(v)}</p></div>`).join('')}</div>
          ${tempSum(l, tempDue(l))}
          <div class="liab-actions"><a class="btn small" href="#/wealth/loan/${l.id}">View details ${icon('chevr', 'icon-svg i12')}</a><button class="btn ghost small" data-edit="${l.id}">${icon('pencil', 'icon-svg i12')} Edit</button>
            ${loanKind(l) === 'card' ? '' : `<button class="btn ghost small" data-addloan="${l.id}">${icon('plus', 'icon-svg i12')} Add loan amount</button>`}<button class="btn ghost small ${loanKind(l) === 'card' ? 'wide' : ''}" data-pay="${l.id}">${lucide('wallet', 'icon-svg i12')} Add payment</button>
            <button class="btn ghost small" data-paid="${l.id}">${icon('check', 'icon-svg i12')} Paid off</button><button class="btn ghost small danger-ic" data-del="${l.id}">${lucide('trash-2', 'icon-svg i12')} Delete</button></div></div>` : ''}</div>`; }).join('')}
    ${cards.map(x => `<div class="liab-row"><a class="liab-main" href="#/accounts/${x.a.id}"><span style="width:14px"></span><span class="acc-tile" style="width:1.75rem;height:1.75rem;background:color-mix(in srgb, var(--neg) 10%, var(--card));color:var(--neg)">${lucide('credit-card', 'icon-svg i14')}</span>
      <span class="grow" style="text-align:left"><b class="truncate" style="display:block;font-weight:500">${esc(x.a.name)}</b><span class="xs muted">Credit card${x.a.credit_limit ? ` · ${inr(Number(x.a.credit_limit) + x.bal)} available` : ''}</span></span><b class="neg">${inr(-x.bal, { full: true })}</b></a></div>`).join('')}
    <div class="liab-foot">${rows.length + cards.length}/${rows.length + cards.length} liabilities</div></section>`
  : `<section class="card center" style="margin-top:1rem"><p class="big-icon">🏛️</p><b>No loans, nice!</b><p class="muted">Add home, car or personal loans to see what you owe, the interest in each EMI and when you'll be debt-free.</p><button class="btn" data-add>Add liability</button></section>`}
  ${closed.length ? `<p class="label" style="margin:1.25rem 0 .5rem">Closed loans</p><section class="liab-table">${closed.map(l => `<div class="liab-row"><a class="liab-main" href="#/wealth/loan/${l.id}"><span style="width:14px"></span>${loanIcon(l)}<span class="grow muted" style="text-align:left">${esc(l.name)}</span><span class="small pos">Paid off</span></a></div>`).join('')}</section>` : ''}`;
  el.onclick = async e => {
    const t = e.target.closest('[data-tog],[data-edit],[data-addloan],[data-pay],[data-paid],[data-del],[data-add],[data-sort],[data-export]'); if (!t) return;
    const d = t.dataset, get = id => S.get('Liabilities', id);
    if (d.tog) { ui.open.has(d.tog) ? ui.open.delete(d.tog) : ui.open.add(d.tog); return renderLiabilities(el); }
    if (d.edit) return openLoanForm(get(d.edit));
    if (d.addloan) return openLoanAmountForm(get(d.addloan));
    if (d.pay) return recordPayment(get(d.pay));
    if (d.paid) return paidOff(get(d.paid));
    if (d.del) return delLoan(get(d.del));
    if ('add' in d) return import('./assets.js').then(m => m.openAddPicker('liability'));
    if ('sort' in d) return menu(t, Object.entries(SORTN).map(([k, l]) => ({ label: l, icon: ui.sort === k ? icon('check') : '<span style="width:1rem"></span>', onClick: () => { ui.sort = k; renderLiabilities(el); } })));
    if ('export' in d) { const rowsCsv = list.map(l => ({ date: l.start_date, description: l.name, type: l.type, amount: l.outstanding, category: `${l.interest_rate}% · EMI ${l.emi}`, account_id: '', tags: l.status })); exportCsv(`finora-liabilities-${C.today()}`, rowsCsv); }
  };
}

// ── Loan page ───────────────────────────────────────────────────────
export function renderLoanPage(root, id) {
  const l = S.get('Liabilities', id);
  if (!l) { root.innerHTML = '<a class="back-link" href="#/wealth?tab=liabilities">← Liabilities</a><section class="card center" style="margin-top:1rem"><p class="muted">This liability no longer exists.</p></section>'; return; }
  const temp = tempDue(l), out = mainOut(l), P = Number(l.principal) || 0, T = C.loanTerms(l);
  const remainingM = T ? Math.max(0, T.n - T.past) : (l.due_date ? Math.max(0, (new Date(l.due_date).getFullYear() - new Date().getFullYear()) * 12 + new Date(l.due_date).getMonth() - new Date().getMonth()) : 0);
  const proj = C.amortize(out, l.interest_rate, l.emi);   // projection from today's balance and EMI (works without full terms)
  const paidPct = P ? Math.max(0, Math.min(1, 1 - out / P)) : 0;
  const payments = S.all('Transactions').filter(t => (t.tags || '').includes(`loan:${l.id}`) && !S.hasTempTag(t)).sort((a, b) => b.date.localeCompare(a.date));
  const tr = autoTrack(l), closedL = l.status === 'closed';
  const mon = d => new Date(d).toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
  const kind = loanKind(l), rateN = Number(l.interest_rate) || 0;
  const payLabel = kind === 'informal' ? 'Monthly repayment' : kind === 'card' ? 'Minimum due' : l.repayment === 'bullet' ? 'Monthly interest' : 'Monthly EMI', payV = kind === 'card' ? Number(l.min_due) : Number(l.emi) || (T ? Math.round(T.emi) : 0);

  let termsHtml = '';
  if (T) {
    const ratio = T.interest / T.P;
    const pts = [{ label: mon(T.start), value: T.P }, ...T.rows.map(r => ({ label: mon(r.date), value: r.balance }))];
    const step = Math.max(1, Math.ceil(pts.length / 60)), thin = pts.filter((_, i) => i % step === 0 || i === pts.length - 1);
    const todayIdx = Math.round(T.past / step);
    const years = {}; for (const r of T.rows) { const y = r.date.slice(0, 4); (years[y] ||= { i: 0, p: 0, rows: [] }); years[y].i += r.interest; years[y].p += r.principal; years[y].rows.push(r); }
    const ys = Object.keys(years), every = Math.max(1, Math.ceil(ys.length / 8));
    const pp = ui.pp, amt = Number(pp.amt) || 0, R = amt ? C.loanPrepay(T, amt, pp.every, pp.mode) : null;
    const cy = C.today().slice(0, 4);
    // When does each EMI start paying off more loan than interest? (month-exact, shown on the yearly chart)
    const cross = T.rows.find(r => r.principal > r.interest + 0.005), crossY = cross ? ys.indexOf(cross.date.slice(0, 4)) : -1, bullet = T.bullet;
    const crossTxt = bullet ? 'Interest-only loan: every payment is interest until the principal is repaid at the end.'
      : !T.rate ? 'Interest-free: every rupee you pay reduces the loan.'
      : !cross ? 'Interest is bigger than principal in every EMI of this loan. Prepaying is the fastest way out.'
      : cross.k === 1 ? 'From the very first EMI, more of each payment goes to the loan than to interest.'
      : `<b>Principal > interest from EMI #${cross.k}</b> (${new Date(cross.date).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })}). ${cross.date <= C.today() ? 'You are past this point: most of each EMI now reduces the loan.' : `Until then most of each EMI is interest${T.past ? `, ${cross.k - 1 - T.past} EMI${cross.k - 1 - T.past === 1 ? '' : 's'} to go` : ''}.`}`;
    termsHtml = `
    <section class="card"><div class="row between start"><div><b>Cost of this loan</b><p class="xs muted" style="margin:0">across full tenure</p></div></div>
      <div class="kv small" style="margin-top:.75rem"><span class="micro">Principal</span><b>${inr(T.P, { full: true })}</b></div>
      <div class="kv small"><span class="micro">Total interest</span><b class="amber">${inr(T.interest, { full: true })}</b></div>
      <div class="kv small"><span class="micro">Total payable</span><b>${inr(T.payable, { full: true })}</b></div>
      <div style="border-top:1px solid var(--line);margin-top:.75rem;padding-top:.75rem"><div class="row between xs"><span>Interest-to-principal ratio</span><span>₹1 borrowed → <b>₹${ratio.toFixed(2)}</b> in interest</span></div>
        <div class="split" style="margin:.5rem 0 .25rem;height:8px"><span style="flex:${T.P};background:var(--brand)" data-tip="Principal ${inr(T.P)}"></span><span style="flex:${T.interest};background:#d97706" data-tip="Interest ${inr(T.interest)}"></span></div>
        <div class="row between xs muted"><span>${pct(T.P / T.payable)} principal</span><span>${pct(T.interest / T.payable)} interest</span></div></div></section>
    <section class="card"><div class="row between"><b>Balance over time</b><span class="xs muted">Today: ${inr(out, { full: true })}</span></div>
      ${lineChart(thin, { h: 180, color: 'var(--neg)', dots: false, marker: Math.min(todayIdx, thin.length - 1), zero: true })}
      <p class="xs muted" style="margin:.25rem 0 0">Computed from loan terms. Prepayments or missed payments aren't reflected. Edit the outstanding amount to correct.</p></section>
    <section class="card"><div class="row between"><b>EMI breakdown</b><span class="xs muted">per year</span></div><p class="xs muted" style="margin:.125rem 0 .5rem">Early payments are mostly interest. Notice how the green principal portion grows over time.</p>
      ${stackChart(ys.map(y => ({ label: y, parts: [{ name: 'Principal', value: years[y].p, color: 'var(--brand)' }, { name: 'Interest', value: years[y].i, color: '#d97706' }] })), { every, mark: crossY >= 0 && cross.k > 1 && !bullet ? { i: crossY, text: 'Principal > interest', color: '#b45309' } : null })}
      <p class="xs" style="margin:.375rem 0 0">${crossTxt}</p>
      <div class="row xs" style="justify-content:center;gap:1rem;margin-top:.25rem"><span><i class="sq" style="background:#d97706"></i> Interest</span><span><i class="sq" style="background:var(--brand)"></i> Principal</span></div></section>
    ${bullet ? '' : `<section class="card" id="pp"><b>Prepayment calculator</b><p class="xs muted" style="margin:.125rem 0 .75rem">See how paying extra, once or on a schedule, affects your loan.</p>
      <p class="micro">How often</p><div class="chip-wrap" style="margin:.375rem 0 .75rem">${[[0, 'One-time'], [1, 'Monthly'], [3, 'Quarterly'], [6, 'Half-yearly'], [12, 'Yearly']].map(([k, n]) => `<button class="chip ${pp.every === k ? 'on' : ''}" data-ppe="${k}">${n}</button>`).join('')}</div>
      <p class="micro">Prepay amount</p><label class="amt-in" style="margin:.375rem 0 .75rem"><span>₹</span><input id="pp-amt" type="text" inputmode="decimal" autocomplete="off" placeholder="0" value="${pp.amt ? Number(pp.amt).toLocaleString('en-IN') : ''}" aria-label="Prepay amount"></label>
      <p class="micro">Apply as</p><div class="grid2" style="margin-top:.375rem">${[['tenure', 'Reduce tenure', 'Keep EMI · finish earlier'], ['emi', 'Reduce EMI', 'Keep tenure · lower payment']].map(([k, n, d]) => `<button class="pp-opt ${pp.mode === k ? 'on' : ''}" data-ppm="${k}"><b>${n}</b><span class="xs">${d}</span></button>`).join('')}</div>
      <div id="pp-out" style="border-top:1px solid var(--line);margin-top:.875rem;padding-top:.75rem">${ppOut(T, R, pp.mode)}</div></section>`}
    <section class="card p0"><div class="row between" style="padding:.875rem 1rem"><button class="sched-head" data-sched>${icon('chevr', 'icon-svg i14 ' + (ui.schedOpen ? 'rot' : ''))}<span style="text-align:left"><b>Amortization schedule</b><span class="xs muted" style="display:block">${T.n} payments · ${T.past} past per schedule</span></span></button>
        <button class="btn ghost sq-btn" data-schedcsv aria-label="Download schedule">${icon('download')}</button></div>
      ${ui.schedOpen ? ys.map(y => { const Y = years[y], past = Y.rows.filter(r => r.date <= C.today()).length, op = ui.years.has(y) || (!ui.years.size && y === cy);
        return `<div class="sched-year"><button class="sched-yh ${y === cy ? 'now' : ''}" data-year="${y}">${icon('chevr', 'icon-svg i12 ' + (op ? 'rot' : ''))}<b>${y}</b><span class="xs muted">(${past ? `${past}/${Y.rows.length} past` : `${Y.rows.length} payments`})</span>${y === cy ? '<span class="chip-mini green">Now</span>' : ''}</button>
          ${op ? `<table class="tbl sched"><thead><tr><th></th><th>#</th><th>Date</th><th>EMI</th><th>Balance</th></tr></thead><tbody>${Y.rows.map(r => { const isNow = r.k === T.past;
            return `<tr class="${isNow ? 'now' : ''}" data-tip="Interest ${inr(r.interest, { full: true })} · Principal ${inr(r.principal, { full: true })}"><td>${isNow ? '<i class="now-dot"></i>' : r.date <= C.today() ? icon('check', 'icon-svg i12 muted') : ''}</td><td class="muted">${r.k}</td>
              <td>${new Date(r.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</td><td>${inr(r.emi, { full: true })}</td><td>${inr(r.balance, { full: true })}</td></tr>`; }).join('')}</tbody></table>` : ''}</div>`; }).join('') : ''}</section>`;
  } else if (kind === 'informal' || kind === 'card' || l.repayment === 'flexible') {
    // No fixed EMI schedule: show what it takes to clear it, and what carrying it costs.
    const r = rateN / 1200, left = l.due_date ? Math.max(1, Math.round((new Date(l.due_date) - new Date()) / (30.44 * 864e5))) : 0, need = left ? (r ? out * r / (1 - Math.pow(1 + r, -left)) : out / left) : 0;
    termsHtml = `<section class="card"><b>${kind === 'card' ? 'Clearing this balance' : 'Repayment'}</b>
      <div class="det-grid" style="margin-top:.75rem">${rateN ? `<div><span class="micro">Interest each month</span><p class="amber">${inr(out * r, { full: true })}</p></div>` : '<div><span class="micro">Interest</span><p>None</p></div>'}
        ${left && l.due_date > C.today() ? `<div><span class="micro">To clear by ${fmtD(l.due_date)}</span><p>${inr(need, { full: true })} a month</p></div>` : ''}
        ${Number(l.emi) && isFinite(proj.months) && proj.months ? `<div><span class="micro">At ${inr(l.emi)} a month</span><p>Cleared in ${ym(proj.months)}</p></div>` : ''}
        ${P ? `<div><span class="micro">${amtLabel(kind) || 'Original amount'}</span><p>${inr(P, { full: true })}</p></div>` : ''}</div>
      ${kind === 'card' && rateN ? `<p class="xs muted" style="margin:.5rem 0 0">Paying only the minimum keeps most of this balance accruing ${rateN}% a year. Clearing it first usually beats investing.</p>` : ''}
      ${kind === 'informal' && !l.due_date ? '<p class="xs muted" style="margin:.5rem 0 0">No repay-by date set. Add one (Edit) to see a monthly amount that clears it in time.</p>' : ''}</section>`;
  } else {
    const pts = proj.rows.filter((_, i) => i % Math.max(1, Math.ceil(proj.rows.length / 40)) === 0).map(r => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + r.m); return { label: d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' }), value: r.balance }; });
    termsHtml = `
    ${pts.length > 1 ? `<section class="card"><div class="row between"><b>Projected balance</b><span class="xs muted">from today at ${inr(l.emi)}/mo</span></div>${lineChart([{ label: 'Now', value: out }, ...pts], { h: 160, color: 'var(--neg)', dots: false, zero: true })}
      <div class="det-grid" style="margin-top:.5rem"><div><span class="micro">Debt-free in</span><p>${isFinite(proj.months) ? ym(proj.months) : 'Never at this EMI'}</p></div><div><span class="micro">Interest still to pay</span><p class="amber">${isFinite(proj.months) ? inr(proj.interest, { full: true }) : '-'}</p></div></div></section>` : ''}
    <section class="unlock"><b>Add loan terms to unlock more</b><p class="xs muted">Set principal, interest rate, tenure (due date) and start date to see the balance chart, EMI breakdown, prepayment calculator and amortization schedule.</p>
      <button class="btn ghost small" data-a="edit">Add loan terms</button></section>`;
  }

  root.innerHTML = `<a class="back-link" href="#/wealth?tab=liabilities">← Liabilities</a>
  <h1 style="margin:.25rem 0 0">${esc(l.name)}</h1><p class="page-sub">${esc(l.type)}${closedL ? ' · Closed' : ''}</p>
  <section class="card" style="margin-top:.75rem"><div class="row between start"><div><b>${esc(l.name)}</b><p class="xs muted" style="margin:0">${esc([l.type, l.lender, l.account_no].filter(Boolean).join(' · '))}</p></div>
      <div class="row" style="gap:.125rem"><button class="icon-btn" data-a="edit" aria-label="Edit">${icon('pencil')}</button><button class="icon-btn danger-ic" data-a="del" aria-label="Delete">${lucide('trash-2')}</button></div></div>
    <div class="det-grid" style="margin-top:.875rem"><div><span class="micro">Outstanding</span><p class="neg" style="font-size:1.125rem">${inr(out, { full: true })}</p></div>${amtLabel(kind) ? `<div><span class="micro">${amtLabel(kind)}</span><p style="font-size:1.125rem">${P ? inr(P, { full: true }) : '-'}</p></div>` : ''}
      <div><span class="micro">${payLabel}</span><p style="font-size:1.125rem">${payV ? inr(payV, { full: true }) : '-'}</p></div>
      <div><span class="micro">Interest rate</span><p>${rateN ? rateN.toFixed(2) + '% a year' : 'Interest-free'}</p></div><div><span class="micro">Remaining</span><p>${remainingM ? ym(remainingM) : '-'}</p></div></div>
    ${tempSum(l, temp)}
    <div style="border-top:1px solid var(--line);margin-top:.875rem;padding-top:.875rem">${closedL ? '<button class="btn ghost small" data-a="open">Reopen</button>' : `<button class="btn ghost small" data-a="close">${icon('check', 'icon-svg i14')} Mark as paid off</button>`}</div></section>
  <section class="card"><div class="row between"><span class="label">Payoff progress</span><b>${P ? pct(paidPct, 1) : '-'}</b></div>
    <div class="bar" style="height:8px;margin:.625rem 0 .375rem"><span style="width:${paidPct * 100}%;background:var(--brand)" data-tip="${inr(P - out)} paid of ${inr(P)}"></span></div>
    <div class="row between xs muted"><span>${P ? inr(Math.max(0, P - out), { full: true }) + ' paid' : 'Add the principal to see progress'}</span><span>${inr(out, { full: true })} remaining</span></div>
    <div class="det-grid" style="margin-top:.875rem">${kind === 'card' ? '' : `<div><span class="micro">${kind === 'informal' ? 'Borrowed on' : 'Start'}</span><p>${fmtD(l.start_date)}</p></div>`}<div><span class="micro">${kind === 'informal' ? 'Repay by' : kind === 'card' ? 'Payment due' : 'Maturity'}</span><p>${fmtD(l.due_date || T?.end)}${!l.due_date && T ? ' <span class="xs muted">(from the EMI)</span>' : ''}</p></div>
      ${T?.next && !closedL ? `<div><span class="micro">Next EMI</span><p>${fmtD(T.next)}</p></div>` : ''}</div></section>
  ${(() => { const bl = kind === 'card' ? [] : loanAddList(l.id), pTot = payments.reduce((x, t) => x + Number(t.amount), 0), bTot = bl.reduce((x, t) => x + Number(t.amount), 0), tl = tempList(l.id);
    const items = [...payments.map(t => ({ t, k: 'pay' })), ...bl.map(t => ({ t, k: 'add' })), ...tl.map(t => ({ t, k: 'temp' }))].sort((x, y) => y.t.date.localeCompare(x.t.date) || String(y.t.created_at || '').localeCompare(String(x.t.created_at || '')));
    if (ui.lf === 'temp' && !tl.length) ui.lf = 'all';
    const shown = items.filter(i => ui.lf === 'all' || i.k === ui.lf);
    return `<section class="card"><div class="row between"><b>Loan transactions</b></div>
    ${closedL ? '' : `<div class="lt-actions"><button class="lt-box prim" data-a="pay">${lucide('wallet', 'icon-svg i16')}<span>Record payment</span></button>
      ${kind === 'card' ? '' : `<button class="lt-box" data-a="addloan">${icon('plus', 'icon-svg i16')}<span>Add loan amount</span></button>
      <button class="lt-box ${temp ? '' : 'wide'}" data-a="ttake">${lucide('refresh-cw', 'icon-svg i16')}<span>Take temporary</span></button>
      ${temp ? `<button class="lt-box" data-a="treturn">${lucide('wallet', 'icon-svg i16')}<span>Return temporary</span></button>` : ''}`}
      <button class="lt-box" data-a="rec">${lucide('calendar', 'icon-svg i16')}<span>Schedule recurring</span></button>
      <button class="lt-box track ${tr ? 'on' : ''}" data-a="track" aria-pressed="${tr}"><i class="lt-dot"></i><span>Auto-tracking<small>${tr ? 'On · tap to turn off' : 'Off · tap to turn on'}</small></span></button></div>`}
    <div class="lt-sum"><div><span class="micro">Paid</span><b>${inr(pTot, { full: true })}</b><span class="xs muted">${payments.length} payment${payments.length === 1 ? '' : 's'}</span></div>
      ${kind === 'card' ? '' : `<div><span class="micro">Loan added</span><b class="pos">${inr(bTot, { full: true })}</b><span class="xs muted">${bl.length} time${bl.length === 1 ? '' : 's'}</span></div>`}</div>
    ${kind === 'card' || !items.length ? '' : `<div class="lt-filter">${[['all', 'All'], ['pay', 'Payments'], ['add', 'Loan added'], ...(tl.length ? [['temp', 'Temporary']] : [])].map(([k, n]) => `<button class="${ui.lf === k ? 'on' : ''}" data-lf="${k}">${n}</button>`).join('')}</div>`}
    ${shown.length ? `<ul class="list lt-list">${shown.map(({ t, k }) => { const plus = k === 'add' || (k === 'temp' && t.type === 'Income'); return `<li data-tx="${t.id}"><span class="lt-ic ${plus ? 'add' : 'pay'}">${plus ? icon('plus', 'icon-svg i14') : lucide('wallet', 'icon-svg i14')}</span><div class="grow"><span>${k === 'pay' ? 'Payment' : k === 'add' ? 'Loan amount added' : plus ? 'Temporary taken' : 'Temporary returned'}</span><span class="xs muted" style="display:block">${fmtD(t.date)} · ${esc(S.get('Accounts', t.account_id)?.name || 'No account')}${t.notes ? ' · ' + esc(t.notes) : ''}</span></div><b class="${plus ? 'pos' : 'neg'}">${plus ? '+' : '−'}${inr(t.amount, { full: true })}</b></li>`; }).join('')}</ul>`
      : `<p class="xs muted" style="margin:.75rem 0 0">${items.length ? 'Nothing of this kind yet.' : 'No transactions yet. Record a payment, or add loan amount when you get more money from this lender; the amount owed, your account and Transactions all update.'}</p>`}</section>`; })()}
  ${termsHtml}
  ${l.collateral || l.notes ? `<section class="card"><div class="det-grid">${l.collateral ? `<div><span class="micro">Collateral</span><p>${esc(l.collateral)}</p></div>` : ''}${l.notes ? `<div><span class="micro">Notes</span><p>${esc(l.notes)}</p></div>` : ''}</div></section>` : ''}`;

  root.onclick = async e => {
    const tx = e.target.closest('[data-tx]')?.dataset.tx; if (tx) return (await import('./txform.js')).openTxForm(S.get('Transactions', tx), { fromLoan: true });
    const lf = e.target.closest('[data-lf]')?.dataset.lf; if (lf) { ui.lf = lf; return renderLoanPage(root, id); }
    const pe = e.target.closest('[data-ppe]')?.dataset.ppe; if (pe != null) { ui.pp.every = Number(pe); return renderLoanPage(root, id); }
    const pm = e.target.closest('[data-ppm]')?.dataset.ppm; if (pm) { ui.pp.mode = pm; return renderLoanPage(root, id); }
    if (e.target.closest('[data-sched]')) { ui.schedOpen = !ui.schedOpen; return renderLoanPage(root, id); }
    const yr = e.target.closest('[data-year]')?.dataset.year;
    if (yr) { if (!ui.years.size) ui.years.add(C.today().slice(0, 4)); ui.years.has(yr) ? ui.years.delete(yr) : ui.years.add(yr); if (!ui.years.size) ui.years.add('none'); return renderLoanPage(root, id); }
    if (e.target.closest('[data-schedcsv]') && T) {
      const csv = ['#,Date,EMI,Interest,Principal,Balance', ...T.rows.map(r => [r.k, r.date, r.emi.toFixed(2), r.interest.toFixed(2), r.principal.toFixed(2), r.balance.toFixed(2)].join(','))].join('\n');
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = `${l.name.replace(/[^\w -]/g, '')} schedule.csv`; a.click(); return;
    }
    const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
    if (a === 'edit') return openLoanForm(l);
    if (a === 'del') { if (await delLoan(l)) goBack('#/wealth?tab=liabilities'); return; }
    if (a === 'close') return paidOff(l);
    if (a === 'open') { S.update('Liabilities', l.id, { status: 'active' }); return; }
    if (a === 'pay') return recordPayment(l);
    if (a === 'addloan') return openLoanAmountForm(l);
    if (a === 'ttake') return openTempForm(l, 'take');
    if (a === 'treturn') return openTempForm(l, 'return');
    if (a === 'track') { S.update('Liabilities', l.id, { auto_track: !tr }); toast(tr ? 'Auto-tracking off: edit the outstanding amount yourself' : 'Auto-tracking on'); return; }
    if (a === 'rec') { const m = await import('./money.js'); const T = C.loanTerms(l); return m.openRecurringForm(null, { type: 'Expense', category: 'EMI & Loans', amount: l.emi || (T ? Math.round(T.emi) : ''), description: `EMI: ${l.name}`, account_id: l.account_id || '', date: T?.next || C.today() }); }
  };
  const inp = root.querySelector('#pp-amt');
  if (inp) inp.oninput = () => {                 // update only the results — re-drawing the page closed the phone keyboard
    const raw = inp.value.replace(/[^\d.]/g, ''), fromEnd = inp.value.length - inp.selectionStart;
    ui.pp.amt = raw; if (raw && !raw.endsWith('.')) { inp.value = Number(raw).toLocaleString('en-IN', { maximumFractionDigits: 2 }); const p = Math.max(0, inp.value.length - fromEnd); inp.setSelectionRange(p, p); }
    const L = S.get('Liabilities', id), T2 = L && C.loanTerms(L), amt = Number(raw) || 0;
    if (T2) root.querySelector('#pp-out').innerHTML = ppOut(T2, amt ? C.loanPrepay(T2, amt, ui.pp.every, ui.pp.mode) : null, ui.pp.mode);
  };
}
