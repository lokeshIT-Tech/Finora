// Loan amount added to a liability: cash you receive from a lender tracked under Liabilities.
// It is saved as an Income entry (category "Liability") tagged liab:<liability id>, so it shows in Transactions and raises the
// account balance, but Finora never counts it as income (see C.totals). Adding, editing or deleting it keeps that liability in step.
import * as S from './store.js';
import * as C from './calc.js';

export const LIAB_CAT = C.LIAB_CAT, isLiabAdd = C.isLiabAdd, liabId = C.liabId;
const r2 = v => Math.round(v * 100) / 100;

/** Add (or, with a negative amount, take back) loan amount on a liability: outstanding and the principal move together. */
export function adjust(id, delta) {
  const l = id && S.get('Liabilities', id); if (!l || !delta) return;
  const patch = { outstanding: Math.max(0, r2((Number(l.outstanding) || 0) + delta)) };
  if (delta > 0) patch.status = 'active';
  if (l.principal !== '' && l.principal != null) patch.principal = Math.max(0, r2((Number(l.principal) || 0) + delta));
  S.update('Liabilities', id, patch);
}

/** Records a loan amount received: the entry in Transactions plus the liability update. acc may be '' (money did not go to an account). */
export function addLoanAmount(l, { amount, date, acc, notes, description }) {
  const tx = S.add('Transactions', { date, type: 'Income', category: LIAB_CAT, description: description || `Loan received: ${l.name}`, amount, account_id: acc || '', to_account_id: '',
    tags: `liab:${l.id}`, notes: notes || '', source: 'Liability', exclude_reports: false });
  adjust(l.id, amount); return tx;
}
/** Edits an entry: the liability moves by the difference. */
export function editLoanAmount(tx, { amount, date, acc, notes }) {
  adjust(liabId(tx), amount - (Number(tx.amount) || 0));
  S.update('Transactions', tx.id, { amount, date, account_id: acc || '', notes: notes || '' });
}

/** Makes sure Liability is a default Income category (so it can be picked and filtered in Transactions), and turns anything saved
 *  under the old name "Borrowed" into "Liability". Safe to run on every load: it only writes when something needs changing. */
export function ensureLiabCategory() {
  if (!S.categories().length) return;   // data not loaded yet
  const inc = S.categories('income'), has = inc.find(c => c.name === LIAB_CAT), old = inc.find(c => /^\s*borrowed\s*$/i.test(c.name));
  const look = { icon: 'landmark', color: '#475569', exempt: true, hidden: false };   // neutral colour, and "Don't count in income totals" on, so the switch matches how loan money is treated
  S.bulk(() => {
    if (!has && old) S.update('Categories', old.id, { name: LIAB_CAT, ...look });
    else if (!has) S.add('Categories', { id: S.newId('Categories'), kind: 'income', name: LIAB_CAT, custom: false, sort_order: 12, ...look });
    else {
      if (old && !old.hidden) S.update('Categories', old.id, { hidden: true });
      if (S.setting('liab_cat_v88') !== '1') S.update('Categories', has.id, look);   // once: fixes the version made earlier (switch off, blue); after that the person's own choice stays
    }
    for (const t of S.all('Transactions')) if (t.type === 'Income' && /^\s*borrowed\s*$/i.test(t.category || '')) S.update('Transactions', t.id, { category: LIAB_CAT });
  });
  if (S.setting('liab_cat_v88') !== '1') S.setSetting('liab_cat_v88', '1');
}

export const liabAddTotal = txs => txs.filter(isLiabAdd).reduce((s, t) => s + C.txINR(t), 0);
export const loanAddList = id => S.all('Transactions').filter(t => liabId(t) === id).sort((a, b) => b.date.localeCompare(a.date));

/** One-time repair: an EMI payment recorded with "No account" used to be saved as "not in reports", so it never reached Overview or Insights. Put those back in the reports. */
export function fixLoanPayments() {
  if (S.setting('loanpay_v91') === '1') return;
  for (const t of S.all('Transactions')) if (t.type === 'Expense' && !t.account_id && /(^|,)\s*loan:/.test(t.tags || '') && [true, 'TRUE', 'true'].includes(t.exclude_reports)) S.update('Transactions', t.id, { exclude_reports: false });
  S.setSetting('loanpay_v91', '1');
}
