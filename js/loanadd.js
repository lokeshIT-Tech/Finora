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

export const liabAddTotal = txs => txs.filter(isLiabAdd).reduce((s, t) => s + C.txINR(t), 0);
export const loanAddList = id => S.all('Transactions').filter(t => liabId(t) === id).sort((a, b) => b.date.localeCompare(a.date));
