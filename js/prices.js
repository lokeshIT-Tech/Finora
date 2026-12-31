// Live prices for holdings.
//  • Mutual funds: AMFI's official NAVs, through the copy a GitHub job keeps (navdata.js). api.mfapi.in (an unofficial
//    copy) is the backup, and supplies NAVs older than that copy's 15 days, cross-checked with mf.captnemo.in.
//  • Crypto: CoinGecko.   • Currency rates: open.er-api.com.
//  • Stocks & ETFs (India, US, other exchanges): Google Finance, calculated inside your own Google Sheet.
//    Yahoo Finance blocks requests from browser apps, so it can't be used without a server.
import * as S from './store.js';
import * as C from './calc.js';
import * as ND from './navdata.js';

const MFAPI = 'https://api.mfapi.in/mf';
const CG = 'https://api.coingecko.com/api/v3';
let lists = {};

async function json(url, opts) { const r = await fetch(url, opts); if (!r.ok) throw new Error(`${r.status} from ${new URL(url).host}`); return r.json(); }
const loadList = async name => (lists[name] ||= json(`data/${name}.json`).catch(e => { delete lists[name]; throw e; }));

export const MF_TYPES = new Set(['Equity Mutual Fund', 'Hybrid Mutual Fund', 'Arbitrage Fund', 'Debt Mutual Fund', 'Liquid Fund']);
export const STOCK_TYPES = new Set(['Direct Stock', 'ETF', 'ESOP / RSU', 'Digital (ETF / SGB / MF)', 'REIT / InvIT']);
export const linkKind = type => MF_TYPES.has(type) ? 'mf' : type === 'Crypto Token' ? 'crypto' : STOCK_TYPES.has(type) ? 'stock' : null;
export const sourceOf = ticker => String(ticker || '').split(':')[0];
export const sourceLabel = t => ({ AMFI: 'AMFI', CG: 'CoinGecko' }[sourceOf(t)] || 'Google Finance');

// ── Search ──────────────────────────────────────────────────────────
/** Schemes matching the text: AMFI's list, or mfapi's search if that copy can't be read. */
async function mfHits(q) {
  try { return (await ND.match(q)).map(s => ({ schemeCode: s.code, schemeName: s.name, base: s.base, nav: s.nav, date: s.date, isin: s.isin, isin2: s.isin2 })); }
  catch { return (await json(`${MFAPI}/search?q=${encodeURIComponent(q)}`)).slice(0, 30); }
}
/** Mutual funds grouped by scheme; Direct-Growth is marked recommended. Includes the latest NAV. */
export async function searchMF(q) {
  if (q.trim().length < 3) return [];
  const hits = await mfHits(q.trim());
  const parse = full => {
    const n = full.replace(/dividend yield/gi, '');   // a kind of fund, not the dividend option
    const direct = /direct/i.test(n), growth = /growth|cumulative/i.test(n) && !/idcw|dividend/i.test(n);
    return { plan: direct ? 'Direct' : /regular/i.test(n) ? 'Regular' : '', option: growth ? 'Growth' : /idcw|dividend/i.test(n) ? 'IDCW' : '' };
  };
  const groups = new Map();
  for (const h of hits) {
    const base = h.base || ND.baseName(h.schemeName);
    const v = { code: String(h.schemeCode), name: h.schemeName, nav: h.nav, date: h.date, ...parse(h.schemeName) };
    (groups.get(base) || groups.set(base, []).get(base)).push(v);
  }
  const bare = [...groups.values()].slice(0, 12).filter(vars => vars.length > 1).flatMap(vars => vars.filter(v => !v.plan && !v.option).slice(0, 6));
  await Promise.all(bare.map(async v => { try { const n = (await json(`${MFAPI}/${v.code}/latest`)).meta?.scheme_name; if (n) Object.assign(v, parse(n), { name: n }); } catch {} }));
  const hasDirect = ([, vars]) => vars.some(v => v.plan === 'Direct') ? 0 : 1;   // funds you can buy directly before ETFs
  const out = [...groups.entries()].sort((a, b) => hasDirect(a) - hasDirect(b)).slice(0, 6).map(([base, vars]) => {
    vars.sort((a, b) => (b.plan === 'Direct') - (a.plan === 'Direct') || (b.option === 'Growth') - (a.option === 'Growth'));
    vars[0].recommended = vars[0].plan === 'Direct' && vars[0].option === 'Growth';
    return { base, variants: vars };
  });
  await Promise.all(out.flatMap(g => g.variants.slice(0, 4)).filter(v => !v.nav).map(async v => { try { const q = await quoteMF(v.code); v.nav = q.price; v.date = q.date; } catch {} }));
  return out;
}
/** Stocks & ETFs: NSE, US (stocks + ~6,000 ETFs) and ~13,500 companies on 40 other exchanges, shipped with the app. Words can be in any order
 *  ("invesco nasdaq 100", "nasdaq invesco"), symbols match exactly (QQQ, QQQM), and a Google Finance code
 *  (LON:VUSA, TYO:7203, KRX:005930 or 005930:KRX…) is offered as-is for any exchange in the world. */
const EX_CUR = { NSE: ['INR', 'India'], BOM: ['INR', 'India'], NASDAQ: ['USD', 'USA'], NYSE: ['USD', 'USA'], NYSEARCA: ['USD', 'USA'], NYSEAMERICAN: ['USD', 'USA'], BATS: ['USD', 'USA'], OTCMKTS: ['USD', 'USA'],
  LON: ['GBP', 'UK'], ETR: ['EUR', 'Germany'], FRA: ['EUR', 'Germany'], EPA: ['EUR', 'France'], AMS: ['EUR', 'Netherlands'], EBR: ['EUR', 'Belgium'], BIT: ['EUR', 'Italy'], BME: ['EUR', 'Spain'],
  SWX: ['CHF', 'Switzerland'], STO: ['SEK', 'Sweden'], CPH: ['DKK', 'Denmark'], HEL: ['EUR', 'Finland'], OSL: ['NOK', 'Norway'], ELI: ['EUR', 'Portugal'], ISE: ['EUR', 'Ireland'], VIE: ['EUR', 'Austria'], WSE: ['PLN', 'Poland'],
  TYO: ['JPY', 'Japan'], HKG: ['HKD', 'Hong Kong'], SHA: ['CNY', 'China'], SHE: ['CNY', 'China'], TPE: ['TWD', 'Taiwan'], KRX: ['KRW', 'South Korea'], KOSDAQ: ['KRW', 'South Korea'],
  SGX: ['SGD', 'Singapore'], KLSE: ['MYR', 'Malaysia'], BKK: ['THB', 'Thailand'], IDX: ['IDR', 'Indonesia'], ASX: ['AUD', 'Australia'], NZE: ['NZD', 'New Zealand'],
  TSE: ['CAD', 'Canada'], CVE: ['CAD', 'Canada'], BVMF: ['BRL', 'Brazil'], BMV: ['MXN', 'Mexico'], JSE: ['ZAR', 'South Africa'], TADAWUL: ['SAR', 'Saudi Arabia'], TLV: ['ILS', 'Israel'],
  IST: ['TRY', 'Turkey'], QSE: ['QAR', 'Qatar'], DFM: ['AED', 'UAE'], ADX: ['AED', 'UAE'], MUTF: ['USD', 'USA'], MUTF_IN: ['INR', 'India'], INDEXNSE: ['INR', 'India'], CURRENCY: ['', ''] };
/** "005930:KRX", "KRX:005930", or a pasted google.com/finance/quote/… link → "KRX:005930" (null if it isn't a code). */
export function normaliseCode(raw) {
  let t = String(raw || '').trim(); const u = t.match(/google\.[a-z.]+\/finance\/quote\/([^?#\s]+)/i); if (u) t = decodeURIComponent(u[1]);
  const m = t.match(/^([A-Za-z0-9_.\-&]+):([A-Za-z0-9_.\-&]+)$/); if (!m) return null;
  const [x, y] = [m[1].toUpperCase(), m[2].toUpperCase()];
  if (EX_CUR[x]) return `${x}:${y}`;
  if (EX_CUR[y]) return `${y}:${x}`;                       // Google's own web address writes SYMBOL:EXCHANGE
  return /^[A-Z_]{2,9}$/.test(x) ? `${x}:${y}` : null;
}
export const exchangeInfo = code => EX_CUR[String(code).split(':')[0].toUpperCase()] || ['', 'Other'];
export async function searchStocks(q, market = 'all') {
  const raw = q.trim(); q = raw.toLowerCase(); if (q.length < 2) return [];
  const out = [];
  const code = normaliseCode(raw);                                // a Google Finance code typed or pasted
  if (code) { const [ex, sym] = code.split(':'), [cur, geo] = exchangeInfo(ex);
    out.push({ sym, name: 'Google Finance code', ex, code, cur: cur || 'USD', geo: geo || 'Other', direct: true, sc: -1 }); }
  const [nse, us, gl] = await Promise.all([loadList('nse'), loadList('us'), loadList('global').catch(() => [])]);
  const words = q.replace(/[^a-z0-9& ]+/g, ' ').split(/\s+/).filter(Boolean);
  const initials = n => n.replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(w => w && !/^(the|of|and|inc|ltd|limited|corp|corporation|plc|sa|ag|nv|se|group|holdings?)$/.test(w)).map(w => w[0]).join('');
  const score = (sym, name) => { const s = sym.toLowerCase(), n = name.toLowerCase();
    if (s === q) return 0; if (s.startsWith(q)) return 1; if (n.startsWith(q)) return 2; if (n.includes(' ' + q) || n.includes(q)) return 3;
    if (words.length > 1 && words.every(w => n.includes(w) || s === w)) return 3.5;            // all words, any order
    if (q.length >= 3 && /^[a-z]+$/.test(q) && initials(n).startsWith(q)) return 3.8;         // TSMC, LVMH, BYD…
    return s.includes(q) ? 4 : 9; };
  // Only real matches count (raw score < 9); bigger companies then rank a little higher.
  const a = nse.map(([s, n, k]) => { const r = score(s, n); return r < 9 && { sym: s, name: n, ex: 'NSE', etf: k === 'F', code: `NSE:${s}`, cur: 'INR', geo: 'India', sc: r }; }).filter(Boolean);
  const b = us.map(([s, n, ex, cap, k]) => { const r = score(s, n); return r < 9 && { sym: s, name: n, ex, etf: k === 'F', code: `${ex}:${s}`, cur: 'USD', geo: 'USA', sc: r - (cap > 10000 ? 0.5 : 0) - (cap > 500000 ? 0.3 : 0) }; }).filter(Boolean);
  // Korea, Taiwan, China, Hong Kong, Japan, Europe, Canada, Australia… (about 13,500 companies, biggest first)
  const g = gl.map(([s, n, ex, rk]) => { const r = score(s, n); if (r >= 9) return null; const [cur, geo] = exchangeInfo(ex); return { sym: s, name: n, ex, code: `${ex}:${s}`, cur, geo, sc: r - rk * 0.15 }; }).filter(Boolean);
  const seen = new Set(out.map(x => x.code));
  const pool = market === 'india' ? a : market === 'us' ? b : market === 'global' ? g : [...a, ...b, ...g];
  // How well it matches comes first (whole word or exact symbol, then start of a word, then anything); India before others at each level.
  const tokens = t => t.toLowerCase().split(/[^a-z0-9&]+/).filter(Boolean), want = tokens(q);
  const level = x => { const s = x.sym.toLowerCase(), have = tokens(x.name);
    if (s === q || (want.length && want.every(w => have.includes(w))) || (q.length >= 3 && initials(x.name.toLowerCase()) === q)) return 0;
    return s.startsWith(q) || (want.length && want.every(w => have.some(h => h.startsWith(w)))) ? 1 : 2; };
  const place = x => ['NSE', 'BOM', 'BSE'].includes(x.ex) ? 0 : 1;
  const byName = x => initials(x.name.toLowerCase()) === q ? 0 : 1;   // "sbi" is State Bank of India before the SBI ETFs
  out.push(...pool.filter(x => !seen.has(x.code)).map(x => ({ ...x, rank: level(x) * 2 + place(x) })).sort((x, y) => x.rank - y.rank || byName(x) - byName(y) || x.sc - y.sc || x.name.length - y.name.length).slice(0, 15));
  return out;
}
/** Look a Google Finance code up through your sheet: { price, currency, name } or null. */
export async function checkCode(code) { const q = await quoteStocks([code]); const r = q[code]; return r && (r.price > 0 || r.name) ? r : null; }
export async function searchCrypto(q) {
  if (q.trim().length < 2) return [];
  const r = await json(`${CG}/search?query=${encodeURIComponent(q.trim())}`);
  return (r.coins || []).slice(0, 8).map(c => ({ id: c.id, name: c.name, sym: c.symbol, rank: c.market_cap_rank, code: `CG:${c.id}` }));
}

// ── Quotes ──────────────────────────────────────────────────────────
/** Latest NAV. AMFI's figure wins; mfapi is asked only when the AMFI copy can't be read, lacks the scheme or has
 *  stopped updating, and then only a newer date is taken. `via` says which one answered. */
export async function quoteMF(code) {
  let amfi = null, stale = true;
  try { const [f, old] = await Promise.all([ND.fund(code), ND.isStale()]); stale = old; if (f) amfi = { price: f.n, date: f.d, via: 'AMFI' }; } catch {}
  if (amfi && !stale) return amfi;
  let other = null;
  try {
    const r = await json(`${MFAPI}/${code}/latest?t=${Math.floor(Date.now() / 60000)}`, { cache: 'no-store' }), d = r.data?.[0];
    if (d && Number(d.nav) > 0) { const [dd, mm, yy] = d.date.split('-'); other = { price: Number(d.nav), date: `${yy}-${mm}-${dd}`, name: r.meta?.scheme_name, via: 'mfapi' }; }
  } catch {}
  if (amfi && !(other && other.date > amfi.date)) return amfi;
  if (other) return other;
  throw new Error('No NAV');
}
/** Funds whose shown NAV came from the backup (this phone only), so the holding can say so. */
const BK = 'mm_nav_backup';
const backups = () => { try { return JSON.parse(localStorage.getItem(BK) || '{}'); } catch { return {}; } };
function markSource(a, q) {
  const m = backups(); if (q.via === 'mfapi') m[a.id] = q.date; else if (m[a.id]) delete m[a.id]; else return;
  localStorage.setItem(BK, JSON.stringify(m));
}
export const priceLabel = a => sourceOf(a.ticker) === 'AMFI' && backups()[a.id] === a.price_at ? 'mfapi (backup)' : sourceLabel(a.ticker);
/** An older figure from the backup never replaces a newer NAV already saved. */
const isOlderBackup = (a, q) => q.via === 'mfapi' && q.date < (a.price_at || '');
/** Full NAV history for a scheme, oldest first [{date, nav}] (cached for this session). */
const navCache = {};
export async function navHistory(code, fresh = false) {
  const c = navCache[code]; if (c && !fresh && Date.now() - c.at < 30 * 60e3) return c.rows;
  const r = await json(`${MFAPI}/${code}?t=${Math.floor(Date.now() / 60000)}`, { cache: 'no-store' });
  const rows = (r.data || []).map(d => { const [dd, mm, yy] = d.date.split('-'); return { date: `${yy}-${mm}-${dd}`, nav: Number(d.nav) }; }).filter(x => x.nav > 0).sort((x, y) => x.date.localeCompare(y.date));
  navCache[code] = { at: Date.now(), rows }; return rows;
}
/** The NAV a purchase or redemption made on `date` gets: that day's NAV, or the next business day's if the date is a
 *  weekend or market holiday (no NAV is published then). null while that NAV isn't out yet.
 *  Dates inside the AMFI copy's 15 days come from AMFI; older ones from mfapi, cross-checked with captnemo. */
export async function navOn(code, date) {
  conflicts.delete(`${code}|${date}`);
  let f = null;
  try {
    const m = await ND.meta();
    if (date >= m.from) {
      f = await ND.fund(code);
      const hit = f?.h.find(([d]) => d >= date);
      if (hit) return { date: hit[0], nav: hit[1], via: 'AMFI' };
      if (f?.h.length && !(await ND.isStale())) return null;      // AMFI hasn't published it yet: wait
    } else f = await ND.fund(code);
  } catch {}
  return oldNavOn(code, date, f?.i);
}
const conflicts = new Set();
/** True when the two old-history services disagree about this order's NAV, so it waits for you to type it. */
export const navConflict = (code, date) => conflicts.has(`${code}|${date}`);
async function oldNavOn(code, date, isin) {
  // The next NAV is only a few days away (weekend, holidays). Anything much later means the fund had no NAV then
  // (not launched yet, or a gap in the data), so nothing is filled.
  const near = hit => hit && Date.parse(hit.date) - Date.parse(date) <= 12 * 864e5 ? hit : null;
  const fromMfapi = async () => {
    let rows = await navHistory(code);
    if (!rows.length || rows[rows.length - 1].date < date) rows = await navHistory(code, true);
    return near(rows.find(x => x.date >= date));
  };
  const fromCaptnemo = async () => {
    const r = await json(`https://mf.captnemo.in/nav/${encodeURIComponent(isin)}`, { cache: 'no-store' });
    const list = Object.values(r).find(v => Array.isArray(v) && Array.isArray(v[0])) || [];
    const hit = list.map(([d, n]) => ({ date: String(d).slice(0, 10), nav: Number(n) })).filter(x => x.nav > 0 && x.date >= date).sort((x, y) => x.date.localeCompare(y.date))[0];
    return near(hit);
  };
  const [a, b] = await Promise.allSettled([fromMfapi(), isin ? fromCaptnemo() : Promise.resolve(null)]);
  const x = a.value || null, y = b.value || null;
  if (x && y && (x.date !== y.date || Math.abs(x.nav - y.nav) > 0.01)) { conflicts.add(`${code}|${date}`); return null; }
  if (!x && !y && a.status === 'rejected') throw a.reason;
  return x || y;
}
export async function quoteCrypto(ids) {
  if (!ids.length) return {};
  const r = await json(`${CG}/simple/price?ids=${ids.map(encodeURIComponent).join(',')}&vs_currencies=inr`);
  return Object.fromEntries(Object.entries(r).map(([id, v]) => [id, { price: v.inr, currency: 'INR' }]));
}
/** Google Finance codes → price, through the user's own sheet. Empty in demo mode. */
export async function quoteStocks(codes) {
  const b = S.getBackend();
  if (!codes.length || !b?.quotes) return {};
  return b.quotes(codes);
}
/** ₹ per 1 unit of `cur` on a past date (European Central Bank reference rate, via frankfurter.app). Cached. */
export async function fxOn(cur, date) {
  if (!cur || cur === 'INR') return 1;
  if (!date || date >= C.today()) return C.fxRate(cur);
  const k = `mm_fx_${cur}_${date}`, hit = Number(localStorage.getItem(k)); if (hit > 0) return hit;
  // ECB reference rates (frankfurter.dev); currencies the ECB doesn't cover (AED, TWD, SAR…) come from the daily currency-api.
  let v = 0;
  try { v = Number((await json(`https://api.frankfurter.dev/v1/${date}?from=${encodeURIComponent(cur)}&to=INR`)).rates?.INR); } catch {}
  if (!(v > 0)) { const c = cur.toLowerCase(); v = Number((await json(`https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@${date}/v1/currencies/${c}.min.json`))[c]?.inr); }
  if (!(v > 0)) throw new Error('No rate for that date');
  localStorage.setItem(k, String(v)); return v;
}
/** The rate you actually paid: your latest transfer from a rupee account into an account in `cur`, on or before `date`
 *  (₹ sent ÷ amount received). Null when you haven't recorded one. */
export function transferRate(cur, date) {
  const acc = id => S.get('Accounts', id), ccy = id => acc(id)?.currency || 'INR';
  const hits = S.all('Transactions').filter(t => t.type === 'Transfer' && t.to_account_id && t.date <= (date || '9999') && ccy(t.to_account_id) === cur && ccy(t.account_id) === 'INR' && Number(t.amount) > 0 && Number(t.to_amount) > 0)
    .sort((a, b) => (b.date + (b.created_at || '')).localeCompare(a.date + (a.created_at || '')));
  return hits.length ? { rate: Number(hits[0].amount) / Number(hits[0].to_amount), date: hits[0].date } : null;
}
/** Rate for a foreign trade: what your own transfer paid if you recorded one, otherwise the market rate on that date. */
export async function tradeFx(cur, date) {
  if (!cur || cur === 'INR') return { rate: 1, src: 'inr' };
  const t = transferRate(cur, date); if (t) return { rate: t.rate, src: 'transfer', on: t.date };
  return { rate: await fxOn(cur, date), src: 'date' };
}
/** ₹ per unit of each currency. */
export async function fxRates() {
  const r = await json('https://open.er-api.com/v6/latest/INR');
  return Object.fromEntries(Object.entries(r.rates || {}).filter(([k, v]) => v > 0 && k !== 'INR').map(([k, v]) => [k, Math.round(1 / v * 10000) / 10000]));
}

// ── Linking holdings to a live price automatically ────────────────
// Imported holdings arrive with a symbol (GOLDBEES) or a fund name + ISIN but no price link, so they never updated
// and the app fell back to the last trade price. Link them: NSE symbol → Google Finance; fund ISIN → its AMFI scheme.
const failKey = 'mm_link_fail';
const failed = () => { try { return JSON.parse(localStorage.getItem(failKey) || '{}'); } catch { return {}; } };
export async function findLink(a) {
  const kind = /\bfund\b|scheme/i.test(a.name) && !/etf|bees/i.test(a.name) ? 'mf' : linkKind(a.asset_type);
  if (kind === 'stock' || (!kind && /^INE/i.test(a.isin || ''))) {
    const sym = String(a.name).trim().toUpperCase().replace(/-(E|BE|BZ|SM|ST)$/, ''), nm = String(a.name).trim().toLowerCase();
    const [nse, us] = await Promise.all([loadList('nse'), loadList('us')]);
    const inNse = () => { const h = nse.find(([s]) => s === sym) || nse.find(([, n]) => n.toLowerCase() === nm); return h && { ticker: `NSE:${h[0]}`, currency: 'INR', geography: a.geography || 'India' }; };
    const inUs = () => { const h = us.find(([s]) => s === sym) || us.find(([, n]) => n.toLowerCase() === nm || n.toLowerCase().replace(/[.,]/g, '') === nm.replace(/[.,]/g, '')); return h && { ticker: `${h[2]}:${h[0]}`, currency: 'USD', geography: a.geography || 'USA' }; };
    return (a.currency && a.currency !== 'INR') || /usa|us\b/i.test(a.geography || '') ? inUs() || inNse() || null : inNse() || inUs() || null;
  }
  if (kind === 'mf') {
    const q = String(a.name).replace(/\s*-\s*(direct|regular)?\s*plan.*$/i, '').replace(/\b(direct|growth|option|plan|idcw)\b/gi, '').replace(/\s+/g, ' ').trim();
    if (a.isin) try { const s = (await ND.schemes()).find(x => x.isin === a.isin || x.isin2 === a.isin); if (s) return { ticker: `AMFI:${s.code}`, currency: 'INR' }; } catch {}
    const hits = (await mfHits(q)).slice(0, 25);
    if (!hits.length) return null;
    const isIdcw = n => /idcw|dividend/i.test(n.replace(/dividend yield/gi, ''));
    const wantDirect = !/regular/i.test(a.name), wantIdcw = isIdcw(a.name);
    const rank = h => (/direct/i.test(h.schemeName) === wantDirect ? 0 : 2) + (isIdcw(h.schemeName) === wantIdcw ? 0 : 1) + (/bonus|segregated/i.test(h.schemeName) ? 3 : 0);
    hits.sort((x, y) => rank(x) - rank(y));
    if (a.isin) for (const h of hits.slice(0, 8)) {          // confirm with the ISIN when we have one
      try { const m = (await json(`${MFAPI}/${h.schemeCode}/latest`)).meta || {}; if ([m.isin_growth, m.isin_div_reinvestment].includes(a.isin)) return { ticker: `AMFI:${h.schemeCode}`, currency: 'INR' }; } catch {}
    }
    return rank(hits[0]) === 0 ? { ticker: `AMFI:${hits[0].schemeCode}`, currency: 'INR' } : null;
  }
  return null;
}
/** Link every unlinked holding that we can, then fetch prices. Returns how many were linked. */
export async function linkAll() {
  const f = failed(), todo = C.activeAssets().filter(a => !a.ticker && Number(a.units) > 0 && !f[a.id]);
  let n = 0;
  for (const a of todo) {
    try { const l = await findLink(a); if (l) { S.update('Assets', a.id, l); n++; } else f[a.id] = Date.now(); } catch { /* offline: try again next time */ }
  }
  localStorage.setItem(failKey, JSON.stringify(f));
  return n;
}

/** Fetch today's price for one holding (the Refresh button on a holding). */
export async function refreshOne(a) {
  if (!a.ticker) { const l = await findLink(a); if (!l) throw new Error('No live price found for this holding'); S.update('Assets', a.id, l); a = S.get('Assets', a.id); }
  const src = sourceOf(a.ticker); let q;
  if (src === 'AMFI') q = await quoteMF(a.ticker.slice(5));
  else if (src === 'CG') q = (await quoteCrypto([a.ticker.slice(3)]))[a.ticker.slice(3)];
  else { if (!S.getBackend()?.quotes) throw new Error('Share & ETF prices update when signed in with Google'); q = (await quoteStocks([a.ticker]))[a.ticker]; }
  if (q?.currency === 'GBX') q = { ...q, price: q.price / 100, currency: 'GBP' };
  if (!(q?.price > 0)) throw new Error('No price came back — try again in a moment');
  if (src === 'AMFI') { if (isOlderBackup(a, q)) return { ...q, price: Number(a.last_price) || q.price }; markSource(a, q); }
  S.update('Assets', a.id, { last_price: q.price, price_at: q.date || C.today(), current_value: Math.round(Number(a.units) * q.price * 100) / 100 });
  return q;
}

// ── Refresh everything ──────────────────────────────────────────────
let running = null, runFor = '';
const dueKey = () => `mm_px_at_${S.profileKey()}`;   // each profile waits its own 3 hours
/** Exchange rates refresh on their own, much more often than prices (every ~10 minutes while the app is open):
 *  live market rates first, Google Finance (CURRENCY:XXXINR via your sheet) for anything missing, and open.er-api's
 *  daily reference rates last. Rates you typed yourself stay. */
const FX_KEEP = ['USD', 'EUR', 'GBP', 'SGD', 'AED', 'CAD', 'AUD', 'JPY', 'CHF', 'HKD', 'CNY', 'SAR', 'KWD', 'QAR', 'TWD', 'KRW', 'ZAR', 'NZD', 'SEK', 'THB', 'MYR', 'IDR', 'BHD', 'OMR', 'DKK', 'NOK', 'PLN', 'BRL', 'MXN', 'ILS', 'TRY'];
let fxRunning = null;
export function refreshFx({ force = false } = {}) {
  if (fxRunning) return fxRunning;
  if (!force && Date.now() - (Number(localStorage.getItem('mm_fx_at')) || 0) < 10 * 60e3) return Promise.resolve(false);
  return fxRunning = (async () => {
    const live = {}; let src = '';
    // 1. Live market rates (Coinbase's public rates: same as Google Finance to 2 decimals, no sign-in needed).
    try { const j = await json('https://api.coinbase.com/v2/exchange-rates?currency=INR'), r = j?.data?.rates || {};
      for (const c of FX_KEEP) { const v = Number(r[c]); if (v > 0) live[c] = Math.round(1 / v * 10000) / 10000; } if (Object.keys(live).length) src = 'Live market rate'; } catch {}
    // 2. Anything missing: Google Finance through your sheet, then the daily reference rate.
    let miss = FX_KEEP.filter(c => !live[c]);
    if (miss.length) try {
      if (S.getBackend()?.quotes) { const q = await quoteStocks(miss.map(c => `CURRENCY:${c}INR`)); for (const c of miss) { const v = q[`CURRENCY:${c}INR`]?.price; if (v > 0) live[c] = Math.round(v * 10000) / 10000; } src ||= 'Google Finance'; }
    } catch {}
    miss = FX_KEEP.filter(c => !live[c]);
    if (miss.length) try { const r = await fxRates(); for (const c of miss) if (r[c]) live[c] = r[c]; src ||= 'Daily reference rate'; } catch {}
    if (!Object.keys(live).length) throw new Error('No exchange rates');
    const manual = S.settingJSON('fx_manual', {});
    S.setSetting('fx_live', JSON.stringify(live));
    S.setSetting('fx_rates', JSON.stringify({ ...live, ...Object.fromEntries(Object.entries(manual).filter(([, v]) => Number(v) > 0)) }));
    S.setSetting('fx_at', new Date().toISOString()); S.setSetting('fx_src', src);
    localStorage.setItem('mm_fx_at', String(Date.now()));
    return true;
  })().finally(() => { fxRunning = null; });
}
/** Last business day whose NAV should be out by now (AMFI publishes in the evening, so before 9 pm IST use the day before). */
export function expectedNavDate(now = new Date()) {
  const ist = new Date(now.getTime() + (330 + now.getTimezoneOffset()) * 60e3), d = new Date(Date.UTC(ist.getFullYear(), ist.getMonth(), ist.getDate()));
  if (ist.getHours() < 21) d.setUTCDate(d.getUTCDate() - 1);
  while ([0, 6].includes(d.getUTCDay())) d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}
/** True when a linked fund still shows a NAV older than the one that should be out. */
export const navsBehind = () => { const e = expectedNavDate(); return C.activeAssets().some(a => sourceOf(a.ticker) === 'AMFI' && Number(a.units) > 0 && (a.price_at || '') < e); };
export const lastRefresh = () => Number(localStorage.getItem('mm_px_at') || 0);
/** Gives foreign trades that have no exchange rate the rate on their own date (older or hand-typed trades). */
let fxFilling = null;
export function fillTradeFx() {
  return fxFilling || (fxFilling = (async () => {
    let n = 0;
    try {
      const todo = S.all('Trades').filter(t => !Number(t.fx_rate) && ['buy', 'sell', 'dividend'].includes(t.kind)).map(t => [t, S.get('Assets', t.asset_id)]).filter(([, a]) => a && a.currency && a.currency !== 'INR').slice(0, 300);
      for (const [t, a] of todo) { try { const v = (await tradeFx(a.currency, t.date)).rate; if (v > 0) { S.update('Trades', t.id, { fx_rate: Math.round(v * 10000) / 10000 }); n++; } } catch { } }
    } catch {}
    fxFilling = null; return n;
  })());
}
export function refreshAll({ force = false } = {}) {
  // A refresh asked for while another runs (e.g. right after an import linked new holdings) runs again afterwards,
  // instead of returning the older run that started before those links existed.
  fillTradeFx();   // cheap when nothing is missing; rates are cached per day
  if (!force) refreshFx().catch(() => {});   // rates keep their own, shorter clock
  if (running) return force || runFor !== S.profileKey() ? running.then(() => refreshAll({ force })) : running;
  const since = Date.now() - Number(localStorage.getItem(dueKey()) || 0), who = runFor = S.profileKey();
  if (!force && since < 3 * 3600e3 && !(navsBehind() && since > 20 * 60e3)) return Promise.resolve({ skipped: true });
  running = (async () => {
    const res = { updated: 0, failed: 0, stocksSkipped: 0 };
    try { await refreshFx({ force: true }); } catch { res.failed++; }
    try { await linkAll(); } catch {}
    const linked = C.activeAssets().filter(a => a.ticker && Number(a.units) > 0);
    const apply = (a, q) => {
      if (q?.currency === 'GBX') q = { ...q, price: q.price / 100, currency: 'GBP' };   // London quotes come in pence
      if (!(q?.price > 0)) { res.failed++; return; }
      if (sourceOf(a.ticker) === 'AMFI') { if (isOlderBackup(a, q)) return; markSource(a, q); }
      const patch = { last_price: q.price, price_at: q.date || C.today(), current_value: Math.round(Number(a.units) * q.price * 100) / 100 };
      if (q.currency && q.currency !== a.currency && /^[A-Z]{3}$/.test(q.currency)) patch.currency = q.currency;
      if (Math.abs(Number(a.last_price) - q.price) > 1e-9 || a.price_at !== patch.price_at) { S.update('Assets', a.id, patch); res.updated++; }
    };
    await Promise.all(linked.filter(a => sourceOf(a.ticker) === 'AMFI').map(async a => { try { apply(a, await quoteMF(a.ticker.slice(5))); } catch { res.failed++; } }));
    const coins = linked.filter(a => sourceOf(a.ticker) === 'CG');
    try { const q = await quoteCrypto([...new Set(coins.map(a => a.ticker.slice(3)))]); coins.forEach(a => apply(a, q[a.ticker.slice(3)])); } catch { res.failed += coins.length; }
    const stocks = linked.filter(a => !['AMFI', 'CG'].includes(sourceOf(a.ticker)));
    if (stocks.length) {
      if (!S.getBackend()?.quotes) res.stocksSkipped = stocks.length;
      else try { const q = await quoteStocks([...new Set(stocks.map(a => a.ticker))]); stocks.forEach(a => apply(a, q[a.ticker])); } catch { res.failed += stocks.length; }
    }
    if (S.profileKey() === who) { localStorage.setItem(dueKey(), String(Date.now())); localStorage.setItem('mm_px_at', String(Date.now())); }   // switched away: not done, ask again next time
    return res;
  })().finally(() => { running = null; });
  return running;
}
