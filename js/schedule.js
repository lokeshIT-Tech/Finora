// The "how often, on which day" picker used by Recurring payments, SIPs and loan EMIs.
//   Daily (every day / business days) · Weekly & Fortnightly (which weekday) · Monthly (which date or last day)
//   Quarterly & Half-yearly (which month of the period + date) · Yearly (month + date)
import { esc } from './ui.js';
import * as C from './calc.js';
import { FREQUENCIES } from './schema.js';

const WD = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const opt = (v, l, sel) => `<option value="${esc(v)}" ${String(sel) === String(v) ? 'selected' : ''}>${esc(l)}</option>`;
const days = sel => Array.from({ length: 31 }, (_, i) => opt(i + 1, String(i + 1), sel)).join('') + opt('last', 'Last day', sel);

/** Form fields for r = { frequency, day, weekday, month, biz, start_date }. `freqs` limits the choices. */
export function fields(r = {}, { freqs = FREQUENCIES, label = 'Repeats' } = {}) {
  const s = r.start_date || C.today(), f = r.frequency || 'Monthly';
  const day = r.day || Number(s.slice(8, 10)), wd = r.weekday === '' || r.weekday == null ? new Date(s + 'T00:00:00Z').getUTCDay() : r.weekday, mo = r.month || Number(s.slice(5, 7));
  const biz = r.biz === true || r.biz === 'TRUE' || r.biz === 'true';
  return `<div class="sched">
    <label>${esc(label)}<select name="frequency">${freqs.map(x => opt(x, x, f)).join('')}</select></label>
    <div class="grid2 sched-row">
      <label data-sf="Weekly Fortnightly">On<select name="weekday">${WD.map((w, i) => opt(i, w, wd)).join('')}</select></label>
      <label data-sf="Quarterly"><span>Month of each quarter</span><select name="q_month">${[1, 2, 3].map(k => opt(k, `${['1st', '2nd', '3rd'][k - 1]}: ${[0, 3, 6, 9].map(x => MON[x + k - 1].slice(0, 3)).join(', ')}`, ((mo - 1) % 3) + 1)).join('')}</select></label>
      <label data-sf="Half-yearly"><span>Months</span><select name="h_month">${[1, 2, 3, 4, 5, 6].map(k => opt(k, `${MON[k - 1].slice(0, 3)} & ${MON[k + 5].slice(0, 3)}`, ((mo - 1) % 6) + 1)).join('')}</select></label>
      <label data-sf="Yearly">Month<select name="y_month">${MON.map((m, i) => opt(i + 1, m, mo)).join('')}</select></label>
      <label data-sf="Monthly Quarterly Half-yearly Yearly">Date<select name="day">${days(day)}</select></label>
    </div>
    <label class="check" data-sf="Daily"><input type="checkbox" name="biz" ${biz ? 'checked' : ''}> Business days only (Mon–Fri), like a daily SIP</label>
    <p class="hint sched-text"></p></div>`;
}
/** Show the right fields for the chosen frequency and keep the summary line current. */
export function bind(root, getStart = () => root.querySelector('[name=start_date]')?.value) {
  const f = root.querySelector('[name=frequency]'); if (!f) return;
  const upd = () => { root.querySelectorAll('[data-sf]').forEach(x => { x.hidden = !x.dataset.sf.split(' ').includes(f.value); });
    root.querySelector('.sched-text').textContent = C.scheduleText({ ...read(root), start_date: getStart() || C.today() }); };
  root.addEventListener('change', upd); upd();
}
/** { frequency, day, weekday, month, biz } from the form. */
export function read(root) {
  const v = n => root.querySelector(`[name=${n}]`)?.value ?? '', f = v('frequency') || 'Monthly';
  return { frequency: f, day: ['Monthly', 'Quarterly', 'Half-yearly', 'Yearly'].includes(f) ? v('day') : '', weekday: ['Weekly', 'Fortnightly'].includes(f) ? v('weekday') : '',
    month: f === 'Quarterly' ? v('q_month') : f === 'Half-yearly' ? v('h_month') : f === 'Yearly' ? v('y_month') : '', biz: f === 'Daily' ? !!root.querySelector('[name=biz]')?.checked : '' };
}
/** The first date on or after `from` that the schedule falls on (for a sensible start date). */
export function firstOn(rule, from = C.today()) { for (const d of C.occurrences({ ...rule, start_date: from })) return d; return from; }
