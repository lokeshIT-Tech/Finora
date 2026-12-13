// NSE / BSE trading holidays on weekdays (equity segment). On these days no NAV is published either, so a SIP,
// purchase or redemption dated on one gets the next business day's NAV — exactly like a weekend.
//  2026: NSE's official circular (incl. the 15 Jan Maharashtra civic-election holiday added later).
//  2027: tentative, from the government calendar, until NSE publishes its circular. Edit in Settings → Investing.
// For funds the app still goes by the NAV dates AMFI actually publishes, so a missing holiday here can't give a wrong NAV.
import * as S from './store.js';

const BUILT_IN = {
  '2026-01-15': 'Municipal Corporation Election (Maharashtra)', '2026-01-26': 'Republic Day', '2026-03-03': 'Holi', '2026-03-26': 'Shri Ram Navami',
  '2026-03-31': 'Shri Mahavir Jayanti', '2026-04-03': 'Good Friday', '2026-04-14': 'Dr. Baba Saheb Ambedkar Jayanti', '2026-05-01': 'Maharashtra Day',
  '2026-05-28': 'Bakri Id', '2026-06-26': 'Muharram', '2026-09-14': 'Ganesh Chaturthi', '2026-10-02': 'Mahatma Gandhi Jayanti', '2026-10-20': 'Dussehra',
  '2026-11-10': 'Diwali Balipratipada', '2026-11-24': 'Guru Nanak Jayanti', '2026-12-25': 'Christmas',
  // 2027 — tentative
  '2027-01-26': 'Republic Day', '2027-03-10': 'Id-ul-Fitr (tentative)', '2027-03-22': 'Holi (tentative)', '2027-03-26': 'Good Friday (tentative)',
  '2027-04-14': 'Dr. Baba Saheb Ambedkar Jayanti (tentative)', '2027-04-15': 'Ram Navami (tentative)', '2027-04-19': 'Mahavir Jayanti (tentative)',
  '2027-05-17': 'Bakri Id (tentative)', '2027-06-16': 'Muharram (tentative)', '2027-10-29': 'Diwali (tentative)' };
export const TENTATIVE_FROM = '2027';

/** Your changes: { 'YYYY-MM-DD': 'name' } to add, { 'YYYY-MM-DD': '' } to remove a built-in one. */
export const custom = () => S.settingJSON('market_holidays', {}) || {};
export function all() {
  const out = { ...BUILT_IN };
  for (const [d, n] of Object.entries(custom())) { if (n) out[d] = n; else delete out[d]; }
  return out;
}
const iso = d => d.toISOString().slice(0, 10);
const dow = s => new Date(s + 'T00:00:00Z').getUTCDay();
export const holidayName = s => all()[s] || '';
export const isWeekend = s => [0, 6].includes(dow(s));
export const isOpen = s => !isWeekend(s) && !holidayName(s);
/** Why the market is shut on `s` ('' when open). */
export const closedReason = s => holidayName(s) || (isWeekend(s) ? new Date(s + 'T00:00:00Z').toLocaleDateString('en-IN', { weekday: 'long', timeZone: 'UTC' }) : '');
/** The first trading day on or after `s`. */
export function nextOpen(s) { const d = new Date(s + 'T00:00:00Z'); for (let i = 0; i < 20 && !isOpen(iso(d)); i++) d.setUTCDate(d.getUTCDate() + 1); return iso(d); }
/** The last trading day on or before `s`. */
export function prevOpen(s) { const d = new Date(s + 'T00:00:00Z'); for (let i = 0; i < 20 && !isOpen(iso(d)); i++) d.setUTCDate(d.getUTCDate() - 1); return iso(d); }
/** Weekday holidays between `from` and `to` (inclusive), sorted. */
export const between = (from, to) => Object.entries(all()).filter(([d]) => d >= from && d <= to && !isWeekend(d)).sort(([a], [b]) => a.localeCompare(b));
export function setCustom(date, name) { const c = custom(); c[date] = name; S.setSetting('market_holidays', JSON.stringify(c)); }
export const builtIn = d => d in BUILT_IN;
