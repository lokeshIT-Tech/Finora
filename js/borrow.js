// Borrowed money: cash you receive from a lender tracked under Liabilities.
// It is saved as an Income entry (category "Borrowed") tagged borrow:<liability id>, so it shows in Transactions and raises the
// account balance, but Finora never counts it as income (see C.totals). Adding, editing or deleting it keeps that liability in step.
import * as S from './store.js';
import * as C from './calc.js';

export const BORROW_CAT = C.BORROW_CAT, isBorrow = C.isBorrow, borrowId = C.borrowId;
const r2 = v => Math.round(v * 100) / 100;

/** Add (or, with a negative amount, take back) borrowed money on a liability: outstanding and the total borrowed move together. */
export function adjust(id, delta) {
  const l = id && S.get('Liabilities', id); if (!l || !delta) return;
  const patch = { outstanding: Math.max(0, r2((Number(l.outstanding) || 0) + delta)) };
  if (delta > 0) patch.status = 'active';
  if (l.principal !== '' && l.principal != null) patch.principal = Math.max(0, r2((Number(l.principal) || 0) + delta));
  S.update('Liabilities', id, patch);
}

/** Records borrowed money: the entry in Transactions plus the liability update. acc may be '' (money did not go to an account). */
export function addBorrow(l, { amount, date, acc, notes, description }) {
  const tx = S.add('Transactions', { date, type: 'Income', category: BORROW_CAT, description: description || `Borrowed: ${l.name}`, amount, account_id: acc || '', to_account_id: '',
    tags: `borrow:${l.id}`, notes: notes || '', source: 'Borrowed', exclude_reports: false });
  adjust(l.id, amount); return tx;
}
/** Edits an entry: the liability moves by the difference. */
export function editBorrow(tx, { amount, date, acc, notes }) {
  adjust(borrowId(tx), amount - (Number(tx.amount) || 0));
  S.update('Transactions', tx.id, { amount, date, account_id: acc || '', notes: notes || '' });
}

export const borrowedTotal = txs => txs.filter(isBorrow).reduce((s, t) => s + C.txINR(t), 0);
export const borrowedList = id => S.all('Transactions').filter(t => borrowId(t) === id).sort((a, b) => b.date.localeCompare(a.date));
