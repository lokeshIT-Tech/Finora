// 15 days runs every 15 days from the start date; Daily runs every (business) day — neither needs a weekday.
// The "how often, on which day" picker used by Recurring payments, SIPs and loan EMIs (laid out like Coin's SIP form):
//   tap a frequency → Daily · Weekly · 15 days · Monthly · Quarterly · Half-yearly · Yearly
//   then tap a weekday (Weekly only), or pick the date (Monthly), the month + date (Quarterly, Half-yearly, Yearly).
import { esc } from './ui.js';
import * as C from './calc.js';
import { FREQUENCIES } from './schema.js';

const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const FREQ_LABEL = { Daily: 'Daily', Weekly: 'Weekly', Fortnightly: '15 days', Monthly: 'Monthly', Quarterly: 'Quarterly', 'Half-yearly': 'Half-yearly', Yearly: 'Yearly' };
const nth = n => n + (['th', 'st', 'nd', 'rd'][(n % 10 > 3 || [11, 12, 13].includes(n % 100)) ? 0 : n % 10]);
const opt = (v, l, sel) => `<option value="${esc(v)}" ${String(sel) === String(v) ? 'selected' : ''}>${esc(l)}</option>`;
const days = sel => { const n = Number(sel); return Array.from({ length: 28 }, (_, i) => opt(i + 1, nth(i + 1), sel)).join('') + (n > 28 ? opt(n, nth(n), sel) : '') + opt('last', 'Last day', sel); };
let uid = 0;

/** Form fields for r = { frequency, day, weekday, month, biz, start_date }. `freqs` limits the choices. */
export function fields(r = {}, { freqs = FREQUENCIES, label = 'Frequency' } = {}) {
  const s = r.start_date || C.today(), f = freqs.includes(r.frequency) ? r.frequency : freqs.includes('Monthly') ? 'Monthly' : freqs[0], k = ++uid;
  const day = r.day || Math.min(28, Number(s.slice(8, 10))), wd = r.weekday === '' || r.weekday == null ? new Date(s + 'T00:00:00Z').getUTCDay() : Number(r.weekday), mo = Number(r.month) || Number(s.slice(5, 7));
  const biz = r.biz === true || r.biz === 'TRUE' || r.biz === 'true' || (r.biz === undefined && f === 'Daily');
  const chips = (name, list, sel) => list.map(([v, l]) => `<label class="chip-opt"><input type="radio" name="${name}" value="${esc(v)}" ${String(sel) === String(v) ? 'checked' : ''}><span>${esc(l)}</span></label>`).join('');
  return `<div class="sched" data-sk="${k}">
    <p class="flabel">${esc(label)}</p>
    <div class="chip-row" role="radiogroup" aria-label="${esc(label)}">${chips('frequency', freqs.map(x => [x, FREQ_LABEL[x] || x]), f)}</div>
    <div data-sf="Weekly"><p class="flabel">On</p><div class="chip-row wd" role="radiogroup" aria-label="Weekday">${chips('weekday', [1, 2, 3, 4, 5, 6, 0].map(i => [i, WD[i]]), wd)}</div></div>
    <div data-sf="Quarterly"><p class="flabel">Month of each quarter</p><div class="chip-row" role="radiogroup" aria-label="Month of the quarter">${chips('q_month', [1, 2, 3].map(i => [i, [0, 3, 6, 9].map(x => MON[x + i - 1].slice(0, 3)).join(' · ')]), ((mo - 1) % 3) + 1)}</div></div>
    <div class="sched-pair">
      <label data-sf="Half-yearly">Months<select name="h_month">${[1, 2, 3, 4, 5, 6].map(i => opt(i, `${MON[i - 1].slice(0, 3)} & ${MON[i + 5].slice(0, 3)}`, ((mo - 1) % 6) + 1)).join('')}</select></label>
      <label data-sf="Yearly">Month<select name="y_month">${MON.map((m, i) => opt(i + 1, m, mo)).join('')}</select></label>
      <label data-sf="Monthly Quarterly Half-yearly Yearly">Day<select name="day">${days(day)}</select></label>
    </div>
    <label class="check" data-sf="Daily"><input type="checkbox" name="biz" ${biz ? 'checked' : ''}> Business days only (Mon–Fri), like a daily SIP</label>
    <p class="hint sched-text"></p></div>`;
}
const val = (root, n) => { const els = root.querySelectorAll(`[name=${n}]`); if (!els.length) return ''; if (els[0].type === 'radio') return [...els].find(e => e.checked)?.value ?? ''; return els[0].value ?? ''; };
/** Show the right fields for the chosen frequency and keep the summary line current. */
export function bind(root, getStart = () => root.querySelector('[name=start_date]')?.value) {
  const box = root.matches?.('.sched') ? root : root.querySelector('.sched'); if (!box) return;
  const upd = () => { const f = val(box, 'frequency');
    box.querySelectorAll('[data-sf]').forEach(x => { x.hidden = !x.dataset.sf.split(' ').includes(f); });
    box.querySelector('.sched-pair').hidden = ![...box.querySelectorAll('.sched-pair > [data-sf]')].some(x => !x.hidden);
    box.querySelector('.sched-text').textContent = C.scheduleText({ ...read(box), start_date: getStart() || C.today() }); };
  box.addEventListener('change', upd);
  // The start date lives outside the picker: follow it as it is typed or picked, not only after saving.
  const scope = box.closest('form') || root; ['input', 'change'].forEach(ev => scope.addEventListener(ev, e => { if (!box.contains(e.target) && /date/.test(e.target.name || '')) upd(); }));
  upd();
}
/** { frequency, day, weekday, month, biz } from the form. */
export function read(root) {
  const box = root.matches?.('.sched') ? root : root.querySelector('.sched') || root, v = n => val(box, n), f = v('frequency') || 'Monthly';
  return { frequency: f, day: ['Monthly', 'Quarterly', 'Half-yearly', 'Yearly'].includes(f) ? v('day') : '', weekday: f === 'Weekly' ? v('weekday') : '',
    month: f === 'Quarterly' ? v('q_month') : f === 'Half-yearly' ? v('h_month') : f === 'Yearly' ? v('y_month') : '', biz: f === 'Daily' ? !!box.querySelector('[name=biz]')?.checked : '' };
}
/** The first date on or after `from` that the schedule falls on. */
export function firstOn(rule, from = C.today()) { for (const d of C.occurrences({ ...rule, start_date: from })) return d; return from; }
