import { lucide } from '../caticons.js';
// Import: bulk-add assets (broker holdings or the standard template) and income & expenses (bank statements or the standard CSV).
// Files are read on the device; nothing is uploaded anywhere except into the user's own sheet.
import * as S from '../store.js';
import * as C from '../calc.js';
import { inr, esc, toast, options } from '../ui.js';
import { icon } from '../icons.js';

const ui = { market: 'IN', tab: 'assets', aMode: 'broker', update: true, broker: 'Zerodha', defCls: 'Stocks & Equity', sMode: 'h', tMode: 'bank', bank: 'HDFC Bank', preview: null };

const TILE = { Zerodha: ['#387ed1', 'Z'], Groww: ['#00d09c', 'G'], INDmoney: ['#000', 'IN'], Upstox: ['#6b2fa0', 'U'], 'ICICI Direct': ['#f37021', 'I'], CDSL: ['#0b4ea2', 'C'], 'Angel One': ['#e63946', 'A'],
  '5paisa': ['#0072bc', '5p'], Kuvera: ['#7b2ff7', 'K'], 'CAMS / KFintech': ['#1a6e8e', 'CAS'], Dhan: ['#d38c02', 'd'], 'Kotak Neo': ['#ed232a', 'K'], 'HDFC Securities': ['#004c8f', 'H'], Vested: ['#1abc9c', 'V'], 'Interactive Brokers': ['#d81b1b', 'IB'], 'Other / generic': ['#55514b', '•'],
  'HDFC Bank': ['#004c8f', 'HDFC'], SBI: ['#22409a', 'SBI'], 'ICICI Bank': ['#f37021', 'ICICI'], 'Axis Bank': ['#97144d', 'AXIS'], 'Kotak Mahindra Bank': ['#ed232a', 'KOTAK'], 'IDFC FIRST Bank': ['#9c1d26', 'IDFC'], 'Punjab National Bank': ['#a01c2c', 'PNB'], 'Yes Bank': ['#0055a5', 'YES'],
  'IndusInd Bank': ['#8b1d2c', 'IIB'], 'Federal Bank': ['#00539c', 'FED'], 'Bank of Baroda': ['#f26522', 'BOB'], 'Canara Bank': ['#00a0e3', 'CAN'], 'Union Bank of India': ['#d71f26', 'UBI'],
  'Bank of India': ['#ef7f1a', 'BOI'], 'Indian Bank': ['#1f3f8f', 'IB'], 'AU Small Finance Bank': ['#ec6608', 'AU'], 'RBL Bank': ['#1c2c64', 'RBL'], 'IDBI Bank': ['#00836c', 'IDBI'], 'Credit card statement': ['#334155', 'CC'] };
const tile = n => { const [c, t] = TILE[n] || ['#55514b', n.slice(0, 1)]; return `<span class="brand-tile" style="background:${c}">${esc(t)}</span>`; };
// Where to get the file — exact menu paths from each broker's own help pages. [steps, tip]
const BROKERS = {
  Zerodha: [['Open console.zerodha.com (or Kite app → tap your User ID → Console → Portfolio)', 'Portfolio → Holdings', 'Tap XLSX beside Download'], 'One file has two sheets — Equity and Mutual Funds (Coin). We read both.'],
  Groww: [['Groww app or groww.in → your profile', 'Reports → Stocks → Holdings statement', 'Pick today\'s date and download as Excel'], 'Mutual funds: Reports → Mutual funds → holdings / capital gains, as Excel.'],
  Upstox: [['Website: Upstox icon → My account → Reports → Holdings report', 'Filters → pick the date → Get Report', 'Download → Excel'], 'App: tap the Wallet icon → Reports → Holding Report.'],
  'Angel One': [['Angel One app → Portfolio', 'Choose Equity, Mutual Funds or SGB', 'Download the holdings statement as Excel'], ''],
  Dhan: [['web.dhan.co → Profile → Journal by Dhan', 'Holdings Summary → pick the date', 'Click CSV or Excel'], 'In the Dhan app you can only email it to yourself — download that attachment.'],
  'ICICI Direct': [['icicidirect.com → Portfolio → Equity (or Mutual Funds)', 'Use the Download / Export option', 'Save as Excel or CSV'], ''],
  'HDFC Securities': [['hdfcsec.com → Portfolio → Holdings', 'Export to Excel'], ''],
  Kuvera: [['kuvera.in → Portfolio', 'Use Download / Export on the holdings list'], 'If your account has no export, download a CAS from mfcentral.com instead.'],
  INDmoney: [['Indian stocks & funds: INDmoney app → Investments → Stocks or Mutual funds → ⋯ → Export holdings', 'US stocks: INDmoney → US Stocks → ⋯ → Export / Reports', 'Pick "US stocks" above for the US file so values are read in $'], ''],
  '5paisa': [['5paisa → Portfolio → Holdings', 'Download'], ''],
  'Kotak Neo': [['Kotak Neo → Portfolio → Holdings', 'Download (CSV)'], ''],
  Vested: [['Vested → Portfolio', 'Download holdings (CSV)'], 'Values are in USD — we keep the currency and convert with live rates.'],
  'Interactive Brokers': [['Client Portal → Performance & Reports → Statements', 'Activity statement → format CSV', 'We read the Open Positions section'], ''],
  CDSL: [['cdslindia.com → Easiest login → Holdings', 'Download (Excel)'], ''],
  'CAMS / KFintech': [['mfcentral.com or camsonline.com', 'Request a Consolidated Account Statement (CAS) — detailed', 'Choose Excel if offered'], 'PDF CAS files can\'t be read here yet.'],
  'Other / generic': [['Any CSV or Excel export', 'It needs a name column, and quantity or value columns'], 'Not sure? Download our template from Standard Import.'],
};
const BANKS = {
  'HDFC Bank': 'NetBanking → Accounts → Statement → choose period → Download as Excel/Delimited.',
  SBI: 'YONO / OnlineSBI → Account statement → choose period → Download Excel.',
  'ICICI Bank': 'Internet banking → Bank accounts → Statement → Download as XLS.',
  'Axis Bank': 'Internet banking → Accounts → Statement → Download CSV/Excel.',
  'Kotak Mahindra Bank': 'Net banking → Statement → Download CSV.',
  'IDFC FIRST Bank': 'Accounts → Statement → Download (Excel).',
  'Punjab National Bank': 'Accounts → Account statement → Download (Excel).',
  'Yes Bank': 'Accounts → Statement → Download (Excel/CSV).',
  'IndusInd Bank': 'Net banking → Accounts → Account statement → Download (Excel).',
  'Federal Bank': 'FedNet → Accounts → Statement → Download (Excel/CSV).',
  'Bank of Baroda': 'bob World → Accounts → Statement → Download (Excel).',
  'Canara Bank': 'Net banking → Accounts → Account statement → Download (Excel).',
  'Union Bank of India': 'Vyom / net banking → Accounts → Statement → Download (Excel).',
  'Bank of India': 'Star Connect → Accounts → Statement → Download (Excel).',
  'Indian Bank': 'IndOASIS / net banking → Accounts → Statement → Download (Excel).',
  'AU Small Finance Bank': 'AU 0101 → Accounts → Statement → Download (Excel).',
  'RBL Bank': 'Net banking → Accounts → Statement → Download (Excel).',
  'IDBI Bank': 'Net banking → Accounts → Statement → Download (Excel).',
  'Credit card statement': 'Your card\'s net banking / app → Statement → choose month → Download as Excel or CSV (PDF can\'t be read yet). Spends become expenses; payments become income — or mark them as transfers.',
  'Other / generic': 'Any CSV or Excel statement with a date column and either amount or debit/credit columns.',
};
// Default class for template rows without a class column → [category, asset_type]
const DEF_CLASS = { 'Stocks & Equity': ['Equity', 'Direct Stock'], 'Equity Funds': ['Equity', 'Equity Mutual Fund'], 'Gold & Silver': ['Commodities', 'Physical Gold / Silver'],
  'FD & RD': ['Debt', 'Bank FD'], 'EPF / PPF / NPS': ['Debt', 'EPF / VPF'], 'Real Estate': ['Real Estate', 'Property'], 'Cash & Savings': ['Cash & Savings', 'Savings Account'],
  International: ['Equity', 'Direct Stock'], Bonds: ['Debt', 'Bond / Debenture'], 'Debt Funds': ['Debt', 'Debt Mutual Fund'], 'Liquid Funds': ['Debt', 'Liquid Fund'],
  Crypto: ['Crypto', 'Crypto Token'], 'Employer Stock': ['Equity', 'ESOP / RSU'], SSY: ['Debt', 'SSY'], 'Arbitrage Funds': ['Equity', 'Arbitrage Fund'], Commodities: ['Commodities', 'Digital (ETF / SGB / MF)'],
  ULIP: ['Equity', 'ULIP'], 'Moneyback Insurance': ['Debt', 'Moneyback'], 'Endowment Plans': ['Debt', 'Endowment'], Other: ['Other', 'Other'] };

// Standard holdings template: one row per holding as it stands today.
const H_COLS = [['name', 'Holding name, e.g. Parag Parikh Flexi Cap Fund - Direct Growth or Apple Inc.'], ['ticker', 'Optional, for live prices: NSE symbol (HDFCBANK), AMFI:scheme code (AMFI:122639), US ticker (AAPL) or EXCHANGE:SYMBOL for other markets (LON:VOD)'],
  ['asset_class', 'Optional. Equity, Debt, Real Estate, Commodities, Cash & Savings, Crypto, Alternatives or Other. Guessed from the name if empty'],
  ['asset_type', 'Optional, e.g. Direct Stock, Equity Mutual Fund, ETF, Bank FD, PPF, Property'], ['units', 'Units or shares, all decimals kept (0.047593352). Empty for FDs, property and the like'],
  ['avg_price', 'Your average buy price per unit, in the holding\'s currency'], ['invested', 'Total you put in, in the holding\'s currency. Worked out from units × avg_price if empty'], ['current_value', 'What it is worth today, in its currency. Live prices replace it for linked stocks and funds'],
  ['currency', 'INR, USD, GBP, EUR… (default INR)'], ['fx_rate', 'Foreign holdings only: your average ₹ per 1 unit of the currency when you bought (e.g. 84.2). Empty = today\'s rate. Used for the ₹ invested and P&L'],
  ['bought_on', 'Purchase date, e.g. 2023-06-01. Needed for XIRR / CAGR'], ['interest_rate', 'For FDs, bonds, PPF: yearly rate in %'], ['maturity_date', 'For FDs and bonds'],
  ['geography', 'Optional: India, USA, Europe, UK, Global… Worked out from the currency if empty'], ['account', 'Optional. The account it\'s held in, by name'], ['notes', 'Optional']];
// Standard transactions template: one row per buy / sell / dividend. Amount is what left (buy) or reached (sell) your account, charges included.
const TR_COLS = [['date', 'Trade or NAV date, e.g. 2025-02-13'], ['type', 'Buy, Sell or Dividend'], ['name', 'Holding name. Rows with the same name (or ticker) make one holding'],
  ['ticker', 'Optional. NSE symbol (GOLDBEES), AMFI:scheme code (AMFI:122639) or US ticker (VOO) for live prices'], ['asset_class / asset_type', 'Optional, e.g. Equity / Equity Mutual Fund. Guessed from the name if empty'],
  ['units', 'Units or shares, all decimals kept (0.047593352)'], ['price', 'Price or NAV per unit, all decimals kept (274.5596)'], ['amount', 'Total paid (buy) or received (sell), charges included. Optional if units and price are there'],
  ['charges', 'Optional. Brokerage, STT, stamp duty, GST. Worked out from amount − units × price when empty'], ['currency', 'INR, USD… (default INR)'], ['fx_rate', 'For foreign trades: ₹ per 1 unit of the currency that day. Empty = market rate that day'],
  ['account', 'Optional. Which of your accounts the trade was paid from, by name. It labels the trade; no bank entry is added, so past balances stay as they are'], ['notes', 'Optional']];
const TR_TEMPLATE = 'date,type,name,ticker,asset_class,asset_type,units,price,amount,charges,currency,fx_rate,account,notes\n';
const guide = g => { const [steps, tip] = Array.isArray(g) ? g : [g.split(' → '), '']; return `<ol class="guide">${steps.map(x => `<li>${esc(x)}</li>`).join('')}</ol>${tip ? `<p class="xs muted" style="margin:.375rem 0 0">${esc(tip)}</p>` : ''}`; };
// ── File reading ────────────────────────────────────────────────────
export function parseCsv(text) {
  const rows = []; let row = [], cell = '', q = false;
  const sep = (text.split('\n')[0].match(/\t/g) || []).length > (text.split('\n')[0].match(/,/g) || []).length ? '\t' : ',';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true; else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(x => String(x).trim()));
}
export function toIsoDate(s) {
  if (typeof s === 'number' && s > 20000 && s < 80000) { const d = new Date(Date.UTC(1899, 11, 30) + s * 864e5); return d.toISOString().slice(0, 10); }   // Excel serial date
  s = String(s ?? '').trim(); let m;
  const mon = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  if ((m = s.match(/^(\d{1,2})[\/\-. ](\d{1,2})[\/\-. ](\d{2,4})/))) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; }
  if ((m = s.match(/^(\d{1,2})[\/\-. ]([A-Za-z]{3,4})[\/\-., ]+(\d{2,4})/)) && mon[m[2].toLowerCase()]) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return `${y}-${String(mon[m[2].toLowerCase()]).padStart(2, '0')}-${m[1].padStart(2, '0')}`; }
  return '';
}
async function loadXlsx() {             // SheetJS (Apache-2.0) ships with the app, so Excel works offline too
  if (window.XLSX) return window.XLSX;
  await new Promise((ok, bad) => { const s = document.createElement('script'); s.src = 'js/vendor/xlsx.full.min.js'; s.onload = ok; s.onerror = () => bad(new Error('Could not load the Excel reader. Save the file as CSV and try again.')); document.head.appendChild(s); });
  return window.XLSX;
}
/** Every sheet of the file as rows: [{ name, rows }]. Works out the type from the file itself, not only its name
 *  (files picked from Drive or WhatsApp on a phone often lose their extension). */
async function readSheets(file) {
  const buf = new Uint8Array(await file.arrayBuffer()), head = buf.slice(0, 8), n = file.name.toLowerCase();
  if (head[0] === 0x25 && head[1] === 0x50 && head[2] === 0x44 && head[3] === 0x46) throw new Error('This is a PDF. PDF statements can\'t be read yet — download the Excel or CSV version instead.');
  const zip = head[0] === 0x50 && head[1] === 0x4b, ole = head[0] === 0xd0 && head[1] === 0xcf;   // .xlsx is a zip; old .xls is OLE
  if (zip || ole || /\.(xlsx|xls|xlsm)$/.test(n)) {
    const X = await loadXlsx(); const wb = X.read(buf, { type: 'array' });
    return wb.SheetNames.map(name => ({ name, rows: X.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: '' }).filter(r => r.some(x => String(x).trim())) })).filter(sh => sh.rows.length);
  }
  let text = new TextDecoder('utf-8').decode(buf); if (text.includes('\ufffd')) text = new TextDecoder('windows-1252').decode(buf);
  return [{ name: file.name, rows: parseCsv(text.replace(/^\ufeff/, '')) }];
}
const num = v => { if (typeof v === 'number') return v; const s = String(v ?? '').replace(/[₹$,\s]/g, '').replace(/^\((.*)\)$/, '-$1'); const x = parseFloat(s); return isNaN(x) ? 0 : x; };
const norm = h => String(h ?? '').toLowerCase().replace(/[^a-z0-9%]+/g, ' ').trim();
/** Finds the header row (broker and bank exports often start with a few lines of account info). */
function findHeader(rows, keys) {
  let best = 0, bi = 0;
  rows.slice(0, 40).forEach((r, i) => { const hs = r.map(norm); const score = keys.filter(k => hs.some(h => k.some(w => h === w || h.startsWith(w + ' ')))).length; if (score > best) { best = score; bi = i; } });
  return best >= 2 ? bi : -1;
}
const pick = (hs, ...alts) => { for (const a of alts) { const i = hs.findIndex(h => h === a); if (i >= 0) return i; } for (const a of alts) { const i = hs.findIndex(h => h.startsWith(a)); if (i >= 0) return i; } return -1; };

// ── Asset parsing ───────────────────────────────────────────────────
const A_NAME = ['instrument', 'symbol', 'ticker', 'stock', 'scrip name', 'scrip', 'stock name', 'scheme name', 'scheme', 'fund name', 'security name', 'security', 'company name', 'company', 'trading symbol', 'tradingsymbol', 'name', 'asset name', 'fund'];
const A_QTY = ['qty', 'quantity', 'quantity available', 'available qty', 'total quantity', 'net qty', 'position', 'units', 'balance units', 'shares', 'no of shares', 'holding quantity', 'free quantity'];
const A_AVG = ['avg cost', 'average price', 'avg price', 'average buy price', 'average cost', 'buy avg', 'buy average', 'avg buy price', 'purchase nav', 'avg nav', 'average nav', 'avg trading price', 'purchase price', 'price per unit'];
const A_INV = ['invested', 'invested value', 'buy value', 'invested amount', 'cost value', 'total investment', 'purchase value', 'investment value', 'amount invested', 'total invested', 'cost basis', 'cost'];
const A_CUR = ['cur val', 'current value', 'closing value', 'market value', 'present value', 'current market value', 'value', 'valuation', 'total value'];
const A_LTP = ['ltp', 'closing price', 'previous closing price', 'prev close', 'current price', 'nav', 'last price', 'market price', 'current nav', 'close price', 'cmp', 'last traded price', 'mark price', 'close'];
// Platforms whose exports are in another currency when the file has no currency column.
const BROKER_CCY = { Vested: 'USD', 'Interactive Brokers': 'USD' };
// Brokers with both Indian and US accounts (INDmoney, Groww…): which side the file is from. A "($)" in the headers settles it anyway.
const TWO_MARKETS = new Set(['INDmoney', 'Groww', 'Dhan']);
const fileCcy = hdr => /\(\$\)|usd/i.test(hdr.join(' ')) ? 'USD' : TWO_MARKETS.has(ui.broker) ? (ui.market === 'US' ? 'USD' : 'INR') : BROKER_CCY[ui.broker] || 'INR';
const GEO = c => ({ INR: 'India', USD: 'USA', GBP: 'UK', EUR: 'Europe', JPY: 'Japan', HKD: 'Hong Kong', SGD: 'Singapore', CAD: 'Canada', AUD: 'Australia', CNY: 'China', TWD: 'Taiwan' }[c] || 'Global');
function parseAssets(rows, defCls) {
  const hi = findHeader(rows, [A_NAME, A_QTY, A_AVG, A_INV, A_CUR, A_LTP, ['isin']]);
  if (hi < 0) throw new Error('Couldn\'t find the columns. The file needs at least a name column and quantity or value columns.');
  const hs = rows[hi].map(norm);
  const c = { name: hs.includes('name') ? hs.indexOf('name') : pick(hs, ...A_NAME), qty: pick(hs, ...A_QTY), avg: pick(hs, ...A_AVG), inv: pick(hs, ...A_INV), cur: pick(hs, ...A_CUR), ltp: pick(hs, ...A_LTP), isin: pick(hs, 'isin'),
    cls: pick(hs, 'asset class', 'class'), type: pick(hs, 'asset type', 'type', 'product type', 'category'), ccy: pick(hs, 'currency'), date: pick(hs, 'bought on', 'purchase date', 'date', 'investment date'),
    rate: pick(hs, 'interest rate', 'rate'), hint: pick(hs, 'instrument type', 'sector', 'scheme type', 'sub category', 'category'), mat: pick(hs, 'maturity date', 'maturity'), fx: pick(hs, 'fx rate', 'exchange rate', 'avg fx', 'conversion rate', 'exchange rate inr'), geo: pick(hs, 'geography', 'country', 'region'), acc: pick(hs, 'account', 'held in'), notes: pick(hs, 'notes', 'note', 'remarks'), ticker: pick(hs, 'ticker', 'code', 'scheme code') };
  if (c.name < 0) throw new Error('No name column found (for example "Instrument", "Symbol", "Scheme Name" or "Name").');
  const fundFile = hs.some(h => /scheme|fund|nav|folio/.test(h));
  const [dCat, dType] = DEF_CLASS[defCls] || DEF_CLASS['Stocks & Equity'];
  const out = [];
  for (const r of rows.slice(hi + 1)) {
    const name = String(r[c.name] ?? '').trim().replace(/-(E|BE|BZ|SM|ST|IV|GB)$/, ''); if (!name || /^(total|grand total)/i.test(name)) continue;
    const hint = c.hint >= 0 ? String(r[c.hint] ?? '').trim() : '';
    const qty = c.qty >= 0 ? num(r[c.qty]) : 0, avg = c.avg >= 0 ? num(r[c.avg]) : 0, ltp = c.ltp >= 0 ? num(r[c.ltp]) : 0;
    let inv = c.inv >= 0 ? num(r[c.inv]) : 0, cur = c.cur >= 0 ? num(r[c.cur]) : 0;
    if (!inv && qty && avg) inv = qty * avg; if (!cur && qty && ltp) cur = qty * ltp; if (!cur) cur = inv; if (!inv) inv = cur;
    if (!cur && !inv) continue;
    const isin = c.isin >= 0 ? String(r[c.isin]).trim() : '';
    let cat = dCat, type = dType;
    const tv = c.type >= 0 ? String(r[c.type]).trim() : '', cv = c.cls >= 0 ? String(r[c.cls]).trim() : '';
    const known = Object.entries(C_TYPES()).find(([, ts]) => ts.includes(tv));
    if (known) { cat = cv && C_TYPES()[cv]?.includes(tv) ? cv : known[0]; type = tv; }
    else if (DEF_CLASS[cv] || DEF_CLASS[tv]) [cat, type] = DEF_CLASS[cv] || DEF_CLASS[tv];
    else [cat, type] = guessClass(name, isin, hint, fundFile, [cat, type]);
    out.push({ name, category: cat, asset_type: type, units: qty || '', avg_price: avg || (qty && inv ? inv / qty : ''), invested: Math.round(inv * 100) / 100, current_value: Math.round(cur * 100) / 100,
      last_price: ltp || '', currency: c.ccy >= 0 && /^[A-Z]{3}$/i.test(String(r[c.ccy]).trim()) ? String(r[c.ccy]).trim().toUpperCase() : fileCcy(rows[hi].map(String)), bought_on: c.date >= 0 ? toIsoDate(r[c.date]) : '',
      interest_rate: c.rate >= 0 ? num(r[c.rate]) || '' : '', maturity_date: c.mat >= 0 ? toIsoDate(r[c.mat]) : '', notes: c.notes >= 0 ? String(r[c.notes]).trim() : '',
      ticker: c.ticker >= 0 && String(r[c.ticker]).trim() ? String(r[c.ticker]).trim() : '', isin: /^IN[EF]/i.test(isin) ? isin.toUpperCase() : '',
      _fx: c.fx >= 0 ? num(r[c.fx]) || '' : '', _geo: c.geo >= 0 ? String(r[c.geo] ?? '').trim() : '', _acc: c.acc >= 0 ? String(r[c.acc] ?? '').trim() : '' });
  }
  return { rows: out, header: rows[hi] };
}
/** Asset class & type from the name / ISIN / the broker's own type column. ETFs like GOLDBEES and SILVERBEES go to Commodities. */
function guessClass(name, isin = '', hint = '', fundFile = false, dflt = ['Equity', 'Direct Stock']) {
  if ((/bees$|etf\b/i.test(name) || /^etf$/i.test(hint)) && !/\bfund\b/i.test(name))      // exchange-traded funds (GOLDBEES, ITBEES, NIFTYBEES…)
      return /gold|silv/i.test(name) ? ['Commodities', 'Digital (ETF / SGB / MF)'] : /liquid|gilt|bond|bharat bond/i.test(name) ? ['Debt', 'ETF'] : ['Equity', 'ETF'];
    else if (/^INF/i.test(isin) || fundFile || /fund|scheme|growth|direct plan|idcw/i.test(name)) {
    const t = name + ' ' + hint;
      if (/liquid|overnight|money market/i.test(t)) return ['Debt', 'Liquid Fund'];
      else if (/^debt|gilt|debt|bond|corporate|duration|credit risk|banking (&|and) psu|psu/i.test(t)) return ['Debt', 'Debt Mutual Fund'];
      else if (/arbitrage/i.test(t)) return ['Equity', 'Arbitrage Fund'];
      else if (/hybrid|balanced|asset allocation|multi asset|equity savings/i.test(t)) return ['Equity', 'Hybrid Mutual Fund'];
      else if (/gold|silver/i.test(t)) return ['Commodities', 'Digital (ETF / SGB / MF)'];
      else return ['Equity', 'Equity Mutual Fund'];
  } else if (/^INE/i.test(isin)) return /bees|etf/i.test(name) ? ['Equity', 'ETF'] : ['Equity', 'Direct Stock'];
    else if (!isin && /(gold|silver)(bees|etf|case|iete)|gold.*etf|silver.*etf/i.test(name)) return ['Commodities', 'Digital (ETF / SGB / MF)'];
    else if (!isin && /bees$|etf$/i.test(name)) return ['Equity', 'ETF'];
  return dflt;
}
let _types = null; const C_TYPES = () => (_types ||= JSON.parse(JSON.stringify(window.__ASSET_TYPES || {})));

// Where each broker keeps its list of executed trades. Zerodha's steps are from its support pages; the rest follow each app's usual menus.
const TRADEBOOKS = {
  Zerodha: [['console.zerodha.com → Reports → Tradebook', 'Segment: Equity for stocks & ETFs (Mutual funds for Coin)', 'Pick the date range → Download → CSV or XLSX'], 'Long history? Download one year at a time and import each file — trades already in Finora are skipped.'],
  Groww: [['Groww → Profile → Reports', 'Stocks → Order history / Transactions (Mutual funds → Transaction statement)', 'Choose the period → Download Excel']],
  Upstox: [['Upstox → My account → Reports', 'Trade report (Mutual funds → Trades)', 'Pick the financial year → Get report → Download Excel']],
  'Angel One': [['Angel One → Account → Reports', 'Trade history', 'Choose the dates → Download Excel']],
  Dhan: [['web.dhan.co → Profile → Journal by Dhan', 'Past trades / Trade history', 'Pick the dates → CSV or Excel']],
  'ICICI Direct': [['icicidirect.com → Portfolio & Reports', 'Trade book (Equity) or Transaction statement (MF)', 'Download Excel / CSV']],
  'HDFC Securities': [['hdfcsec.com → Reports', 'Trade book / Transaction statement', 'Download Excel']],
  Kuvera: [['kuvera.in → Portfolio → Transactions', 'Download / Export']],
  INDmoney: [['Indian stocks & funds: INDmoney → Investments → Stocks or Mutual funds → Transactions → Export', 'US stocks: INDmoney → US Stocks → Reports → Trades report (Excel)', 'Pick "US stocks" above for the US file: prices are in $ and each ticker (VOO, AAPL…) gets its live NASDAQ / NYSE price']],
  '5paisa': [['5paisa → Reports → Trade book', 'Download Excel']],
  'Kotak Neo': [['Kotak Neo → Reports → Trade book / Transaction statement', 'Download']],
  Vested: [['Vested → Account → Statements / Transactions', 'Download CSV'], 'US trades are in USD — the currency is kept and converted.'],
  'Interactive Brokers': [['Client Portal → Performance & Reports → Statements', 'Activity statement as CSV', 'We read the Trades section']],
  CDSL: [['cdslindia.com → Easiest → Transactions', 'Download (Excel)'], 'Shows quantity moves; prices may be missing — check them after import.'],
  'CAMS / KFintech': [['mfcentral.com → Statements → Detailed CAS', 'Choose Excel if offered'], 'Every SIP and redemption becomes a trade with its NAV.'],
  'Other / generic': [['Any CSV or Excel with a date, buy/sell, quantity and price (or NAV) column'], 'Amount instead of price also works.'],
};
const TRADEBOOK = TRADEBOOKS.Zerodha;

// ── Trade history (tradebook) ───────────────────────────────────────
/** Also reads a hand-kept sheet like your old Google Sheets: one tab per holding, its name in the first cell, rows of
 *  Date · (Exchange rate) · Invested amount · Units · Price — buys as negative amounts, no buy/sell column needed. */
function parseTrades(rows, sheetName = '') {
  const keys = [['trade date', 'date', 'order execution time', 'transaction date', 'trade_date', 'execution date and time', 'execution date', 'order date', 'trade time'], ['trade type', 'type', 'buy sell', 'transaction type', 'side', 'action', 'order type', 'transaction description', 'transaction'], ['quantity', 'qty', 'units', 'shares'],
    ['price', 'nav', 'trade price', 'rate', 'average price', 'execution price', 'share price', 'price per unit', 'share price unit'], ['symbol', 'ticker', 'tradingsymbol', 'stock name', 'scheme name', 'scheme', 'fund name', 'company', 'instrument', 'security name', 'name', 'scrip']];
  const hi = findHeader(rows, keys); if (hi < 0) throw new Error('Couldn\'t find trade columns. A tradebook needs date, buy/sell, quantity and price.');
  const hs = rows[hi].map(norm);
  const c = { date: pick(hs, ...keys[0]), side: pick(hs, ...keys[1]), qty: pick(hs, ...keys[2]), price: pick(hs, ...keys[3]), name: pick(hs, ...keys[4]), isin: pick(hs, 'isin'), amt: pick(hs, 'amount', 'value', 'trade value', 'invested amount', 'investment amount'),
    id: pick(hs, 'trade id', 'trade_id', 'order id'), seg: pick(hs, 'segment', 'instrument type', 'series'), st: pick(hs, 'order status', 'status'), ccy: pick(hs, 'currency'), fee: pick(hs, 'commission', 'charges', 'brokerage', 'total charges', 'fees'), fx: pick(hs, 'exchange rate', 'fx rate', 'conversion rate', 'exchange rate inr'),
    tk: pick(hs, 'ticker'), cls: pick(hs, 'asset class'), atype: pick(hs, 'asset type'), acc: pick(hs, 'account'), notes: pick(hs, 'notes', 'note', 'remarks') };
  if (c.tk >= 0 && c.name === c.tk && hs.includes('name')) c.name = hs.indexOf('name');   // standard template: name and ticker are separate columns
  if (c.date < 0 || c.qty < 0) throw new Error('Need at least a date and a quantity (units) column.');
  // No name column: the holding's name is the title above the table (first cell), else the tab name.
  const title = c.name < 0 ? (rows.slice(0, hi).flat().find(x => String(x ?? '').trim() && !/^\d/.test(String(x))) || sheetName) : '';
  if (c.name < 0 && !title) throw new Error('Need a name column (or the holding\'s name above the table).');
  const dflCcy = fileCcy(rows[hi].map(String));
  const amtSigned = c.amt >= 0 && rows.slice(hi + 1, hi + 30).some(r => num(r[c.amt]) < 0);   // buys written as negative amounts
  const out = [];
  for (const r of rows.slice(hi + 1)) {
    const name = (c.name >= 0 ? String(r[c.name] ?? '') : String(title)).trim().replace(/-(E|BE|BZ|SM|ST|IV|GB)$/, '');
    let side = c.side >= 0 ? String(r[c.side] ?? '').trim().toLowerCase() : '';
    if (!side) { const u = num(r[c.qty]), a = c.amt >= 0 ? num(r[c.amt]) : 0; side = amtSigned ? (a < 0 ? 'buy' : a > 0 ? 'sell' : '') : u > 0 ? 'buy' : u < 0 ? 'sell' : ''; }
    if (!name || /^total/i.test(name)) continue;
    if (c.st >= 0 && /cancel|reject|fail|pending/i.test(String(r[c.st] ?? ''))) continue;   // only executed orders
    const kind = /^(div|dividend|interest)/.test(side) ? 'dividend' : /^(b|buy|purchase|sip|bought|switch in|subscription)/.test(side) ? 'buy' : /^(s|sell|sold|redemption|redeem|switch out)/.test(side) ? 'sell' : null; if (!kind) continue;
    const q = Math.abs(num(r[c.qty])); let p = c.price >= 0 ? num(r[c.price]) : 0; const amt = c.amt >= 0 ? Math.abs(num(r[c.amt])) : 0; if (!p && amt && q) p = amt / q;
    const date = toIsoDate(r[c.date]); if (!date || (kind === 'dividend' ? !amt : !q || !p)) continue;
    // Charges: the column, else what the amount paid adds over units × price (buys) or falls short of it (sells), when that gap is small.
    let fee = c.fee >= 0 ? Math.abs(num(r[c.fee])) || 0 : 0;
    if (!fee && kind !== 'dividend' && amt) { const gap = kind === 'buy' ? amt - q * p : q * p - amt; if (gap > 0.004 && gap < 0.05 * amt) fee = Math.round(gap * 100) / 100; }
    const txt = i => i >= 0 ? String(r[i] ?? '').trim() : '';
    const ccy = c.ccy >= 0 && /^[A-Z]{3}$/i.test(String(r[c.ccy]).trim()) ? String(r[c.ccy]).trim().toUpperCase() : c.fx >= 0 && num(r[c.fx]) > 1 ? 'USD' : dflCcy;
    out.push({ name, isin: c.isin >= 0 && /^IN[EF]/i.test(String(r[c.isin])) ? String(r[c.isin]).trim().toUpperCase() : '', kind, units: q, price: p, date, tid: c.id >= 0 ? String(r[c.id] ?? '').trim() : '', seg: c.seg >= 0 ? String(r[c.seg] ?? '') : '',
      ccy, fx: c.fx >= 0 ? Math.abs(num(r[c.fx])) || '' : '', fee, amount: amt || (kind === 'buy' ? q * p + fee : q * p - fee),
      ticker: txt(c.tk), cls: txt(c.cls), atype: txt(c.atype), acc: txt(c.acc), notes: txt(c.notes) });
  }
  return out;
}
const bareTk = t => String(t || '').toUpperCase().replace(/^.*:/, '').replace(/\.(NS|BO)$/, '');
/** Class & type for a group: the file's own columns when they are valid, else guessed from the name. */
function classOf(g) {
  const T = C_TYPES(), known = g.atype && Object.entries(T).find(([, ts]) => ts.includes(g.atype));
  if (known) return [g.cls && T[g.cls]?.includes(g.atype) ? g.cls : known[0], g.atype];
  if (DEF_CLASS[g.cls]) return DEF_CLASS[g.cls];
  return guessClass(g.name, g.isin, g.seg, /mf|mutual/i.test(g.seg));
}
/** Groups trades by holding and works out what will change. */
function planTrades(trades) {
  const live = S.all('Assets').filter(a => a.status !== 'closed' || true), groups = new Map();
  for (const t of trades) { const k = t.ticker ? 'T:' + bareTk(t.ticker) : t.isin || normName(t.name); if (!groups.has(k)) groups.set(k, { name: t.name, isin: t.isin, seg: t.seg, ccy: 'INR', trades: [] }); const g0 = groups.get(k); g0.trades.push(t); if (t.ccy && t.ccy !== 'INR') g0.ccy = t.ccy;
    for (const f of ['ticker', 'cls', 'atype']) if (t[f] && !g0[f]) g0[f] = t[f]; }
  return [...groups.values()].map(g => {
    g.trades.sort((x, y) => x.date.localeCompare(y.date));
    const a = ui.update ? (g.ticker && live.find(x => x.ticker && bareTk(x.ticker) === bareTk(g.ticker))) || findExisting({ name: g.name, isin: g.isin, category: classOf(g)[0] }, live) : null;
    const have = a ? S.all('Trades').filter(t => t.asset_id === a.id) : [];
    const key = t => t.kind === 'dividend' ? `${t.date}|dividend|${Math.round(Number(t.amount) * 100)}` : `${t.date}|${t.kind}|${Math.round(Number(t.units) * 1e4)}|${Math.round(Number(t.price) * 100)}`;
    const seen = new Set(have.filter(t => t.note !== 'Opening position').map(key));
    const fresh = g.trades.filter(t => !seen.has(key(t)));
    const net = g.trades.reduce((s2, t) => s2 + (t.kind === 'buy' ? t.units : t.kind === 'sell' ? -t.units : 0), 0);
    return { ...g, _on: fresh.length > 0, asset: a?.id || '', fresh, skipped: g.trades.length - fresh.length, net, from: g.trades[0].date, to: g.trades.at(-1).date };
  });
}
/** Rebuilds a holding from its trades (average-cost method), keeping any units bought before the tradebook starts as an opening position. */
export function rebuildFromTrades(assetId, target) {
  const a = S.get('Assets', assetId); if (!a) return;
  S.all('Trades').filter(t => t.asset_id === assetId && t.note === 'Opening position').forEach(t => S.remove('Trades', t.id));
  const list = S.all('Trades').filter(t => t.asset_id === assetId && (t.kind === 'buy' || t.kind === 'sell')).sort((x, y) => (x.date + (x.kind === 'buy' ? 0 : 1)).localeCompare(y.date + (y.kind === 'buy' ? 0 : 1)));
  let units = 0, inv = 0, real = 0;
  const unitsT = list.reduce((s2, t) => s2 + (t.kind === 'buy' ? 1 : -1) * (Number(t.units) || 0), 0);
  // Units held before the first trade in the file (bought earlier than the tradebook covers).
  const gap = target && Number(target.units) - unitsT > 0.001 ? Number(target.units) - unitsT : 0;   // ignore rounding dust (it made a 0-unit trade at a huge price)
  if (gap > 0 && list.length) {
    const invT = (() => { let u = 0, i = 0; for (const t of list) { const q = Number(t.units) || 0; if (t.kind === 'buy') { u += q; i += C.tradeValue(t) || q * Number(t.price); } else if (u > 0) { i -= q * i / u; u -= q; } } return i; })();
    let p0 = Math.max(0, (Number(target.invested) || 0) - invT) / gap; if (!(p0 > 0) || p0 > 50 * (Number(target.avg_price) || list[0].price)) p0 = Number(target.avg_price) || list[0].price;
    const d0 = new Date(list[0].date); d0.setDate(d0.getDate() - 1);
    S.add('Trades', { asset_id: assetId, date: d0.toISOString().slice(0, 10), kind: 'buy', units: Math.round(gap * 1e9) / 1e9, price: p0, amount: Math.round(gap * p0 * 100) / 100, account_id: '', note: 'Opening position' });
    list.unshift({ kind: 'buy', units: gap, price: p0 });
  }
  for (const t of list) {
    const q = Number(t.units) || 0, p = Number(t.price) || (q ? Number(t.amount) / q : 0), amt = Number(t.amount) || q * p;   // amount paid / received, charges included
    if (t.kind === 'buy') { units += q; inv += C.tradeValue({ ...t, amount: amt }); }   // invested leaves out charges, like brokers
    else { const avg = units ? inv / units : 0, cost = Math.min(q, units) * avg, gain = amt - cost; units = Math.max(0, units - q); inv = Math.max(0, inv - cost); real += gain;
      if (t.id && (Math.abs((Number(t.cost) || 0) - cost) > 0.01)) S.update('Trades', t.id, { cost: Math.round(cost * 100) / 100, gain: Math.round(gain * 100) / 100 }); }
  }
  const divs = S.all('Trades').filter(t => t.asset_id === assetId && t.kind === 'dividend').reduce((s2, t) => s2 + (Number(t.amount) || 0), 0);
  const px = Number(a.last_price) || (Number(a.units) ? Number(a.current_value) / Number(a.units) : 0) || list.at(-1)?.price || 0;
  const first = list.find(t => t.date)?.date;
  S.update('Assets', assetId, { units: Math.round(units * 1e9) / 1e9, invested: Math.round(inv * 100) / 100, avg_price: units ? inv / units : 0, current_value: Math.round(units * px * 100) / 100,
    realized_gain: Math.round((real + divs) * 100) / 100, status: units > 1e-6 ? 'active' : 'closed', ...(first && (!a.bought_on || first < a.bought_on) ? { bought_on: first } : {}) });
}

// ── Transaction parsing ─────────────────────────────────────────────
function parseTx(rows) {
  const keys = [['date', 'txn date', 'transaction date', 'value date', 'tran date', 'posting date'], ['narration', 'description', 'details', 'remarks', 'particulars', 'transaction details', 'transaction remarks', 'transaction description', 'merchant'],
    ['debit', 'withdrawal', 'withdrawal amt', 'withdrawal amount', 'dr', 'debit amount'], ['credit', 'deposit', 'deposit amt', 'deposit amount', 'cr', 'credit amount'], ['amount', 'amount inr', 'transaction amount'], ['balance', 'closing balance']];
  const hi = findHeader(rows, keys); if (hi < 0) throw new Error('Couldn\'t find a date column and an amount (or debit/credit) column.');
  const hs = rows[hi].map(norm);
  const c = { date: pick(hs, ...keys[0]), desc: pick(hs, ...keys[1]), debit: pick(hs, ...keys[2]), credit: pick(hs, ...keys[3]), amt: pick(hs, ...keys[4]), type: pick(hs, 'type', 'dr cr', 'cr dr'),
    cat: pick(hs, 'category'), acc: pick(hs, 'account'), tags: pick(hs, 'tags'), notes: pick(hs, 'notes', 'note') };
  if (c.date < 0 || (c.amt < 0 && c.debit < 0 && c.credit < 0)) throw new Error('Need a date column and an amount (or debit/credit) column.');
  const accByName = n => S.all('Accounts').find(a => a.name.toLowerCase() === String(n || '').trim().toLowerCase())?.id || '';
  return rows.slice(hi + 1).map(r => {
    let amount, type = c.type >= 0 ? String(r[c.type]).trim() : '';
    if (c.amt >= 0) { const raw = String(r[c.amt] ?? ''); amount = num(raw.replace(/\s*(dr|cr)\.?$/i, ''));
      if (/^(dr|debit|d)$/i.test(type) || /dr\.?$/i.test(raw.trim())) amount = -Math.abs(amount); else if (/^(cr|credit|c)$/i.test(type) || /cr\.?$/i.test(raw.trim())) amount = Math.abs(amount);
      else if (c.debit < 0 && c.credit < 0 && c.type < 0 && amount > 0 && /card|credit/i.test(hs.join(' '))) amount = -amount; }   // card statements: plain amounts are spends
    else amount = num(r[c.credit]) - num(r[c.debit]);
    if (!['Expense', 'Income', 'Transfer'].includes(type)) type = amount < 0 ? 'Expense' : 'Income';
    return { date: toIsoDate(r[c.date]), type, category: c.cat >= 0 ? String(r[c.cat]).trim() : '', description: c.desc >= 0 ? String(r[c.desc]).trim().replace(/\s+/g, ' ') : '', amount: Math.abs(amount),
      account_id: c.acc >= 0 ? accByName(r[c.acc]) : '', tags: c.tags >= 0 ? String(r[c.tags]) : '', notes: c.notes >= 0 ? String(r[c.notes]) : '', source: 'Import' };
  }).filter(t => t.date && t.amount > 0);
}

// ── Page ────────────────────────────────────────────────────────────
const log = () => S.settingJSON('import_log', []);
const tradeMode = () => ui.aMode === 'trades' || (ui.aMode === 'standard' && ui.sMode === 't');   // broker tradebook or the standard transactions template
// Every import is kept (newest first, up to 100) so you can always see what came in and when; the list shows the last 3.
function addLog(kind, file, n) { const sub = kind === 'assets' ? (tradeMode() ? 'trades' : 'holdings') : 'tx';
  const l = [{ kind, sub, file, n, at: new Date().toISOString() }, ...log()].slice(0, 100); S.setSetting('import_log', JSON.stringify(l)); }

/** Open the Import page on a given tab ('assets' or 'tx') — used by the three-dot menus in Assets and Transactions. */
export function presetTab(tab) { ui.tab = tab; ui.preview = null; ui.acc = ''; ui._qs = true; }
export async function render(root) {
  const qs = new URLSearchParams(location.search); if (qs.get('tab') === 'tx' && !ui._qs) { ui.tab = 'tx'; ui.acc = qs.get('acc') || ''; ui._qs = true; }
  window.__ASSET_TYPES ||= (await import('../schema.js')).ASSET_TYPES;
  const seg = (items, cur, attr, cls = '') => `<div class="wseg ${cls}">${items.map(([k, l]) => `<button data-${attr}="${k}" class="${cur === k ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  const picker = (id, list, cur) => `<div class="row" style="gap:.5rem"><span class="small" style="font-weight:500">${id === 'broker' ? 'Broker' : 'Bank'}</span><button class="brand-pick" data-pick="${id}" aria-label="Change ${id} (currently ${esc(cur)})">${tile(cur)}<span>${esc(cur)}</span>${icon('chev', 'icon-svg i14 muted')}</button></div>`;
  const drop = (hint) => `<label class="dropzone" id="dz"><svg class="icon-svg i24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="m17 8-5-5-5 5"/><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/></svg>${ui.busy ? `<b>${esc(ui.busy)}</b><span class="spin"></span>` : `<b>Tap to choose your file</b><span class="xs muted">or drag &amp; drop · ${hint}</span>`}<input type="file" id="file" hidden></label>${ui.err ? `<p class="imp-err">${icon('alert', 'icon-svg i14')} ${esc(ui.err)}</p>` : ''}`;
  const P = ui.preview;
  let body;
  if (ui.tab === 'assets') {
    const trNote = ui.update ? '<div class="inote"><b>Update by Name mode:</b> trades go into the holding you already have with the same name, ticker or ISIN (GOLDBEES, “Parag Parikh Flexi Cap…”), and that holding is rebuilt from them. Trades already in Finora are skipped. Names you don\'t have yet become new holdings.</div>'
        : '<div class="inote plain"><b>Append mode:</b> every name in the file becomes a new holding with its trades, even if you already have one with the same name.</div>';
    const what = tradeMode() ? 't' : 'h', src = ui.aMode === 'standard' ? 'std' : 'broker', bk = what === 't' ? (ui.broker in TRADEBOOKS ? ui.broker : 'Zerodha') : ui.broker;
    const holdNote = ui.update ? 'Holdings with the same name get their units, value and price updated. Holdings not in the file are left as they are; new names are added.'
      : 'Every row is added as a new holding, even if one with the same name exists.';
    const txNote = ui.update ? 'Trades go into the holding you already have with the same name, ticker or ISIN, and it is rebuilt from them. Trades already in Finora are skipped; new names become new holdings.'
      : 'Every name in the file becomes a new holding with its trades, even if you already have one with that name.';
    const opt = (attr, v, on, ic, t, sub) => `<button type="button" class="imp-opt ${on ? 'on' : ''}" data-${attr}="${v}"><span class="imp-oic">${ic}</span><span class="grow"><b>${t}</b><span>${sub}</span></span><span class="imp-radio"></span></button>`;
    body = `<div class="imp-steps">
      <p class="imp-step"><span>1</span>What are you importing?</p>
      <div class="imp-opts">${opt('what', 'h', what === 'h', lucide('layout-grid', 'icon-svg i16'), 'Holdings', 'What you own today: units, value, price')}
        ${opt('what', 't', what === 't', icon('repeat', 'icon-svg i16'), 'Transactions', 'Every buy, sell and dividend, for XIRR and history')}</div>
      <p class="imp-step"><span>2</span>From where?</p>
      <div class="imp-opts">${opt('src', 'broker', src === 'broker', lucide('landmark', 'icon-svg i16'), 'Your broker\'s file', what === 't' ? 'Tradebook or transaction report: Zerodha, Groww, INDmoney…' : 'Holdings statement: Zerodha, Groww, INDmoney…')}
        ${opt('src', 'std', src === 'std', icon('sheet', 'icon-svg i16'), 'Finora template', 'Our CSV with one row per ' + (what === 't' ? 'trade' : 'holding') + ': fill it from any sheet')}</div>
      <p class="imp-step"><span>3</span>If it's already in Finora</p>
      ${seg([['1', 'Update by Name'], ['0', 'Add as new']], ui.update ? '1' : '0', 'up', 'imp-up')}
      <p class="xs muted" style="margin:.5rem 0 0">${what === 't' ? txNote : holdNote}</p>
      <p class="imp-step"><span>4</span>${src === 'std' ? 'Download the template, fill it, upload' : 'Upload the file'}</p></div>
    ${src === 'broker' ? `<section class="icard">
        <div style="margin-bottom:.875rem">${picker('broker', what === 't' ? TRADEBOOKS : BROKERS, bk)}${TWO_MARKETS.has(bk) ? `<div style="margin-top:.875rem">${seg([['IN', 'Indian stocks & funds'], ['US', 'US stocks']], ui.market, 'mk', 'small')}</div>` : ''}</div>
        ${drop(what === 't' ? 'CSV or Excel · up to 5,000 trades' : 'CSV or Excel · up to 500 rows')}
        <p class="xs muted" style="margin:.75rem 0 0">${what === 't' ? 'We read the date, buy/sell, quantity and price (or NAV) columns, so any broker\'s trade report works.' : 'We work out the columns from the file, so most brokers and platforms work.'}</p>
        <details class="where"><summary>${icon('chev', 'icon-svg i14')} Where do I get this file from ${esc(bk)}?</summary>${guide(what === 't' ? (TRADEBOOKS[bk] || TRADEBOOK) : BROKERS[bk])}</details></section>`
      : what === 't' ? `<section class="icard"><div class="row between" style="gap:.75rem;flex-wrap:wrap"><span class="small muted" style="flex:1 1 12rem">One row per buy, sell or dividend. Each holding is rebuilt from its rows: units, average price, invested and realised gain.</span>
          <button class="btn ghost small" data-tpltr>${icon('download', 'icon-svg i14')} Transactions template</button></div>
          <details class="where"><summary>${icon('chev', 'icon-svg i14')} What goes in each column?</summary><ul class="guide tpl-cols">${TR_COLS.map(([k, v]) => `<li><b>${k}</b> ${esc(v)}</li>`).join('')}</ul><p class="xs muted" style="margin:.5rem 0 .25rem">Example rows (the template itself is empty):</p><pre class="tpl-ex">2024-10-29,Buy,ICICI Prudential Nifty 50 Index Fund - Direct Growth,AMFI:120620,Equity,Equity Mutual Fund,1.976,253.0777,499.98,0.02,INR,,HDFC Savings,SIP
2025-06-10,Sell,Nippon India ETF Gold BeES,NSE:GOLDBEES,Commodities,ETF,2,95.5,190.8,0.2,INR,,,
2025-09-20,Dividend,Invesco NASDAQ 100 ETF,QQQM,Equity,ETF,,,0.03,,USD,89.1,,</pre></details>
          <div style="margin-top:1rem">${drop('.csv, .xlsx · up to 5,000 rows')}</div></section>`
      : `<section class="icard"><div class="row between" style="gap:.75rem;flex-wrap:wrap"><span class="small muted" style="flex:1 1 12rem">One row per holding with what you have today. Works for any class: stocks, funds, gold, FD, EPF / PPF / NPS…</span>
          <button class="btn ghost small" data-tpl>${icon('download', 'icon-svg i14')} Holdings template</button></div>
          <details class="where"><summary>${icon('chev', 'icon-svg i14')} What goes in each column?</summary><ul class="guide tpl-cols">${H_COLS.map(([k, v]) => `<li><b>${k}</b> ${esc(v)}</li>`).join('')}</ul><p class="xs muted" style="margin:.5rem 0 .25rem">Example rows (the template itself is empty):</p><pre class="tpl-ex">HDFC Bank,HDFCBANK,Equity,Direct Stock,10,1600,16000,17250,INR,,2024-04-15,,,India,Zerodha,
Apple Inc.,AAPL,Equity,Direct Stock,0.5,190,95,116,USD,84.2,2025-04-11,,,USA,INDmoney,
SBI FD 3yr,,Debt,Bank FD,,,100000,107300,INR,,2024-01-10,7.1,2027-01-10,,,</pre></details>
          <div style="margin-top:1rem">${drop('.csv, .xlsx · up to 500 rows')}</div></section>`}`;
  } else {
    body = `<div style="margin:0 0 1rem">${seg([['bank', 'Import from Bank'], ['standard', 'Standard Import']], ui.tMode, 'tm')}</div>
      ${ui.tMode === 'bank' ? `<section class="icard"><b>Upload statement</b><div style="margin:.75rem 0">${drop('CSV or Excel · up to 2,000 rows')}</div>
          <p class="xs muted" style="margin:0 0 .875rem">We work out the date, narration and debit/credit columns from the file.</p>
          <div style="border-top:1px solid var(--line);padding-top:1rem">${picker('bank', BANKS, ui.bank)}</div>
          <label class="small" style="display:block;margin-top:.75rem">Add entries to account<select id="tacc" class="sel-inline" style="display:block;width:100%;margin-top:.375rem">${options(C.activeAccounts().map(a => [a.id, a.name]), ui.acc || S.all('Accounts').find(a => a.is_default)?.id || '', { blank: 'No account' })}</select></label>
          <details class="where"><summary>${icon('chev', 'icon-svg i14')} Where do I get this file from ${esc(ui.bank)}?</summary>${guide(BANKS[ui.bank])}</details></section>`
      : `<section class="icard"><b>Step 1: Download Template</b><p class="small muted">Columns: date, type (Expense / Income / Transfer), category, description, amount, account, tags, notes.</p>
          <button class="btn ghost" data-tpltx>${icon('download', 'icon-svg i14')} Download CSV Template</button></section>
        <section class="icard"><b>Step 2: Upload File</b><div style="margin-top:.75rem">${drop('.csv, .xlsx · Max 2,000 rows')}</div></section>`}`;
  }
  const lg = log();
  root.innerHTML = `<div style="margin-top:.75rem"><h1 style="margin:0">Import</h1><p class="page-sub">Bulk import assets, income &amp; expenses</p></div>
    <div style="margin:.75rem 0 1.25rem">${seg([['assets', 'Assets'], ['tx', 'Income &amp; Expenses']], ui.tab, 'tab')}</div>
    ${P ? previewHtml(P) : body}
    <details class="icard recent-imp" ${ui.logOpen ? 'open' : ''}><summary>${icon('chevr', 'icon-svg i14')}<b class="grow">Recent imports</b><span class="xs muted">${lg.length ? `${lg.length} in total` : 'none yet'}</span></summary>
      ${lg.length ? `<div class="imp-log">${(ui.logAll ? lg : lg.slice(0, 3)).map(x => { const sub = x.sub || (x.kind === 'assets' ? 'holdings' : 'tx');
        const [ic, label, unit] = { holdings: ['layers', 'Holdings', 'holding'], trades: ['repeat', 'Trade history', 'trade'], tx: ['receipt', 'Income & expenses', 'entr'] }[sub] || ['layers', 'Import', 'row'];
        const d = new Date(x.at), today = new Date().toDateString() === d.toDateString();
        return `<div class="imp-log-row"><span class="il-ic ${sub}">${lucide(ic, 'icon-svg i16')}</span><span class="grow" style="min-width:0"><b class="truncate" style="display:block;font-weight:500">${esc(x.file)}</b>
          <span class="il-meta">${label} · ${x.n} ${unit === 'entr' ? (x.n === 1 ? 'entry' : 'entries') : unit + (x.n === 1 ? '' : 's')}</span><span class="il-when">${today ? 'Today' : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' })}, ${d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}</span></span></div>`; }).join('')}</div>
        ${lg.length > 3 ? `<button class="il-more" data-logall>${ui.logAll ? 'Show last 3' : `Show all ${lg.length} imports`}</button>` : ''}` : ''}</details>`;

  const go = () => render(root);
  root.onclick = e => {
    const pk = e.target.closest('[data-pick]'); if (pk) return pickBrand(pk, pk.dataset.pick === 'broker' ? (tradeMode() ? TRADEBOOKS : BROKERS) : BANKS, pk.dataset.pick === 'broker' ? ui.broker : ui.bank, v => { ui[pk.dataset.pick] = v; go(); });
    const t = e.target.closest('[data-tab],[data-am],[data-what],[data-src],[data-sm],[data-mk],[data-up],[data-tm],[data-tpl],[data-tpltr],[data-tpltx],[data-cancel],[data-import],[data-all]'); if (!t) return;
    const d = t.dataset;
    if (d.tab) { ui.tab = d.tab; ui.preview = null; return go(); }
    if (d.am) { ui.aMode = d.am; return go(); }
    if (d.what || d.src) { const what = d.what || (tradeMode() ? 't' : 'h'), src = d.src || (ui.aMode === 'standard' ? 'std' : 'broker');
      if (src === 'std') { ui.aMode = 'standard'; ui.sMode = what; } else ui.aMode = what === 't' ? 'trades' : 'broker'; ui.preview = null; ui.err = ''; return go(); }
    if (d.sm) { ui.sMode = d.sm; ui.preview = null; ui.err = ''; return go(); }
    if (d.mk) { ui.market = d.mk; return go(); }
    if (d.up) { ui.update = d.up === '1'; return go(); }
    if (d.tm) { ui.tMode = d.tm; return go(); }
    if ('tpl' in d) return download('Finora holdings template.csv', 'name,ticker,asset_class,asset_type,units,avg_price,invested,current_value,currency,fx_rate,bought_on,interest_rate,maturity_date,geography,account,notes\n');
    if ('tpltr' in d) return download('Finora transactions template.csv', TR_TEMPLATE);
    if ('tpltx' in d) return download('Finora income and expenses template.csv', 'date,type,category,description,amount,account,tags,notes\n');
    if ('cancel' in d) { ui.preview = null; return go(); }
    if ('all' in d) { const on = !ui.preview.rows.every(r => r._on); ui.preview.rows.forEach(r => (r._on = on)); return go(); }
    if ('import' in d) { if (t.disabled) return; return doImport(go); }
  };
  root.onchange = e => {
    if (e.target.id === 'broker') { ui.broker = e.target.value; return go(); }
    if (e.target.id === 'bank') { ui.bank = e.target.value; return go(); }
    if (e.target.id === 'defcls') ui.defCls = e.target.value;
    if (e.target.matches('[data-row]')) { ui.preview.rows[Number(e.target.dataset.row)]._on = e.target.checked; return counts(root); }   // no redraw: the list keeps its scroll position
  };
  // Bind the picker directly: on phones the page can redraw (sync on return from the file chooser) before a bubbling change event arrives.
  root.querySelector('.recent-imp')?.addEventListener('toggle', e => { ui.logOpen = e.target.open; });
  root.querySelector('[data-logall]')?.addEventListener('click', e => { e.preventDefault(); ui.logAll = !ui.logAll; go(); });
  root.querySelectorAll('details.where').forEach(d => { d.open = !!ui.whereOpen; d.addEventListener('toggle', () => { ui.whereOpen = d.open; }); });
  const fi = root.querySelector('#file'); if (fi) fi.onchange = () => { const f = fi.files[0]; fi.value = ''; if (f) handle(f, go); };
  const dz = root.querySelector('#dz');
  if (dz) { dz.ondragover = e => { e.preventDefault(); dz.classList.add('over'); }; dz.ondragleave = () => dz.classList.remove('over');
    dz.ondrop = e => { e.preventDefault(); dz.classList.remove('over'); if (e.dataTransfer.files[0]) handle(e.dataTransfer.files[0], go); }; }
}

/** After an import: link the holdings to live prices (NSE / AMFI) and fetch today's price. */
/** Foreign trades without an exchange rate get the rate on their own date (ECB reference via frankfurter.app). */
async function fillFx() { try { const PX = await import('../prices.js'); const n = await PX.fillTradeFx(); if (n) toast(`Exchange rates added to ${n} foreign trade${n === 1 ? '' : 's'}`); } catch {} }
async function linkPrices() { fillFx(); try { const PX = await import('../prices.js'); const n = await PX.linkAll(); await PX.refreshAll({ force: true }); if (n) toast(`Live prices linked for ${n} holding${n === 1 ? '' : 's'}`); } catch {} }
function counts(root) {
  const P = ui.preview; if (!P) return; const on = P.rows.filter(r => r._on).length, upd = P.rows.filter(r => r._on && r._match).length;
  if (P.kind === 'trades') { const nT = P.rows.filter(r => r._on).reduce((s2, r) => s2 + r.fresh.length, 0), b = root.querySelector('[data-import]'); if (b) { b.disabled = !nT; b.textContent = `Import ${nT} trade${nT === 1 ? '' : 's'}`; } const all = root.querySelector('[data-all]'); if (all) all.checked = on === P.rows.length; return; }
  const b = root.querySelector('[data-import]'); if (b) { b.disabled = !on; b.textContent = P.kind === 'assets' ? `Import ${on} holding${on === 1 ? '' : 's'}` : `Import ${on} entr${on === 1 ? 'y' : 'ies'}`; }
  const all = root.querySelector('[data-all]'); if (all) all.checked = on === P.rows.length;
  const sum = root.querySelector('[data-sum]'); if (sum && P.kind === 'assets') sum.textContent = `${P.rows.length} holdings found · ${on - upd} new${upd ? ` · ${upd} will update existing` : ''}. Untick any you don't want.`;
}
function pickBrand(anchor, list, cur, onPick) {
  document.querySelector('.brand-pop')?.remove();
  const p = document.createElement('div'); p.className = 'brand-pop';
  p.innerHTML = `<label class="bp-search">${icon('search', 'icon-svg i14 muted')}<input placeholder="Search…" aria-label="Search"></label><div class="bp-list"></div>`;
  const draw = q => { p.querySelector('.bp-list').innerHTML = Object.keys(list).filter(n => !q || n.toLowerCase().includes(q)).map(n => `<button data-b="${esc(n)}" class="${n === cur ? 'on' : ''}">${tile(n)}<span class="grow">${esc(n)}</span>${n === cur ? icon('check', 'icon-svg i14') : ''}</button>`).join('') || '<p class="xs muted" style="padding:.5rem">No match</p>'; };
  draw(''); document.body.appendChild(p);
  const r = anchor.getBoundingClientRect(), h = Math.min(360, p.offsetHeight);
  p.style.left = Math.max(8, Math.min(innerWidth - p.offsetWidth - 8, r.left)) + 'px';
  p.style.top = (r.top - h - 6 > 8 ? r.top - h - 6 : r.bottom + 6) + 'px';
  const inp = p.querySelector('input'); inp.focus(); inp.oninput = () => draw(inp.value.toLowerCase());
  const close = () => { p.remove(); document.removeEventListener('pointerdown', out, true); };
  const out = e => { if (!p.contains(e.target)) close(); };
  setTimeout(() => document.addEventListener('pointerdown', out, true));
  p.onclick = e => { const b = e.target.closest('[data-b]')?.dataset.b; if (b) { close(); onPick(b); } };
  p.onkeydown = e => { if (e.key === 'Escape') close(); };
}

function download(name, text) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' })); a.download = name; a.click(); }

/** "Parag Parikh Flexi Cap Fund - Direct Plan - Growth" and "PARAG PARIKH FLEXI CAP FUND - DIRECT PLAN" are the same holding. */
const NOISE = new Set(['fund', 'direct', 'plan', 'growth', 'option', 'regular', 'the', 'gr', 'dir', 'idcw', 'dividend', 'reinvestment', 'payout', 'ltd', 'limited', 'of', 'and', 'nse', 'bse', 'eq']);
const tokens = n => String(n || '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').split(' ').filter(w => w && !NOISE.has(w));
export const normName = n => tokens(n).join(' ');
function findExisting(r, live) {
  if (r.isin) { const a = live.find(x => x.isin && x.isin.toUpperCase() === r.isin); if (a) return a; }
  const t = tokens(r.name); if (!t.length) return null;
  const sym = r.name.toUpperCase();
  const byTicker = /^[A-Z0-9.&-]{1,12}$/.test(sym) && live.find(a => a.ticker && a.ticker.toUpperCase().replace(/^.*:/, '').replace(/\.(NS|BO)$/, '') === sym); if (byTicker) return byTicker;   // VOO ↔ NYSEARCA:VOO
  const initials = n => tokens(n).map(w => w[0]).join('');
  return live.find(a => normName(a.name) === t.join(' '))
    || (t.length === 1 && t[0].length >= 3 ? live.find(a => initials(a.name) === t[0] && tokens(a.name).length >= 3) : null)           // TSMC ↔ Taiwan Semiconductor Manufacturing Company
    || (live.find(a => { const u = tokens(a.name); return u.length === 1 && u[0].length >= 3 && initials(r.name) === u[0] && t.length >= 3; })) || live.find(a => a.ticker && a.ticker.toUpperCase().replace(/^.*:/, '').replace(/\.(NS|BO)$/, '') === sym)
    || live.find(a => { const u = tokens(a.name); if (u.length < 2 || t.length < 2) return false; const [s1, s2] = u.length <= t.length ? [u, t] : [t, u]; return s1.every(w => s2.includes(w)) && a.category === r.category; }) || null;
}
async function usList() { try { const r = await fetch('data/us.json'); return Object.fromEntries((await r.json()).map(x => [x[0], x])); } catch { return null; } }
async function handle(file, go) {
  ui.busy = `Reading ${file.name}…`; ui.err = ''; go();
  try {
    const sheets = await readSheets(file);
    if (!sheets.length) throw new Error('That file is empty.');
    if (ui.tab === 'assets' && tradeMode()) {
      let trades = [], errs = [];
      for (const sh of sheets) { try { trades.push(...parseTrades(sh.rows, sh.name)); } catch (e) { errs.push(`${sh.name}: ${e.message}`); } }
      if (!trades.length) throw new Error(errs[0] || 'No buy or sell trades found in that file.');
      if (trades.length > 5000) throw new Error('That file has more than 5,000 trades. Import one year at a time.');
      ui.preview = { kind: 'trades', file: file.name, rows: planTrades(trades), n: trades.length, us: trades.some(t => t.ccy === 'USD') ? await usList() : null };
    } else if (ui.tab === 'assets') {
      let list = [], errs = [];
      for (const sh of sheets) { try { list.push(...parseAssets(sh.rows, ui.aMode === 'standard' ? ui.defCls : 'Stocks & Equity').rows.map(r => ({ ...r, _sheet: sheets.length > 1 ? sh.name : '' }))); } catch (e) { errs.push(e.message); } }
      // Zerodha's file has Equity, Mutual Funds AND a Combined sheet — keep each holding once.
      const seenK = new Set(); list = list.filter(r => { const k = r.isin || normName(r.name); if (seenK.has(k)) return false; seenK.add(k); return true; });
      if (!list.length) throw new Error(errs[0] || 'No holdings found in that file.');
      if (list.length > 500) throw new Error('That file has more than 500 rows. Split it and import in parts.');
      const live = S.all('Assets').filter(a => a.status !== 'closed');
      // Update mode: matching holdings are updated. Append mode: they'd be duplicates, so they start unticked.
      list.forEach(r => { const m = findExisting(r, live)?.id || ''; r._match = ui.update ? m : ''; r._dupe = !ui.update && !!m; r._on = !r._dupe; });
      if (list.some(r => r.currency === 'USD')) { const us = await usList(); if (us) list.forEach(r => { if (r.currency !== 'USD' || r._match) return;
          const tk = r.ticker && !/:/.test(r.ticker) && us[r.ticker.toUpperCase()]; if (tk) { r.ticker = `${tk[2]}:${tk[0]}`; return; }   // ticker column given: keep the name the file has
          const h = !r.ticker && us[String(r.name).toUpperCase()]; if (h) { r.ticker = `${h[2]}:${h[0]}`; r.name = `${h[1]} (${h[0]})`; if (h[4] === 'F') r.asset_type = 'ETF'; } }); }
      ui.preview = { kind: 'assets', file: file.name, rows: list, sheets: sheets.length };
    } else {
      let list = [], errs = [];
      for (const sh of sheets) { try { list.push(...parseTx(sh.rows)); } catch (e) { errs.push(e.message); } }
      if (!list.length) throw new Error(errs[0] || 'No entries with a date and amount found in that file.');
      if (list.length > 2000) throw new Error('That file has more than 2,000 rows. Split it and import in parts.');
      const acc = document.querySelector('#tacc')?.value || ui.acc || '';
      const seen = new Set(S.all('Transactions').map(t => `${t.date}|${t.amount}|${(t.description || '').toLowerCase()}`));
      list.forEach(t => { if (!t.account_id) t.account_id = acc; t._dup = seen.has(`${t.date}|${t.amount}|${(t.description || '').toLowerCase()}`); t._on = !t._dup; });
      ui.preview = { kind: 'tx', file: file.name, rows: list };
    }
  } catch (err) { ui.err = err.message; toast(err.message, 'err'); }
  ui.busy = ''; go();
}

function previewHtml(P) {
  const on = P.rows.filter(r => r._on).length;
  if (P.kind === 'trades') {
    const nT = P.rows.filter(r => r._on).reduce((s2, r) => s2 + r.fresh.length, 0);
    return `<section class="icard"><div class="imp-head"><b class="imp-file">${esc(P.file)}</b><button class="link small" data-cancel>Choose another file</button></div>
      <p class="small muted" style="margin:.25rem 0 .75rem">${P.n} trades in ${P.rows.length} holding${P.rows.length === 1 ? '' : 's'}${P.us ? '. Prices in US$; each ticker is linked to its live NASDAQ / NYSE price' : ''}. Untick any you don't want.</p>
      <div class="imp-table"><div class="imp-row head"><input type="checkbox" data-all ${on === P.rows.length ? 'checked' : ''} aria-label="Select all"><span class="grow">Holding</span><span>Trades</span></div>
      ${P.rows.map((r, i) => `<label class="imp-row"><input type="checkbox" data-row="${i}" ${r._on ? 'checked' : ''} ${r.fresh.length ? '' : 'disabled'}><span class="grow" style="min-width:0"><span class="truncate" style="display:block">${esc(r.asset ? S.get('Assets', r.asset)?.name || r.name : r.name)}</span>
        <span class="xs muted">${new Date(r.from).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })} – ${new Date(r.to).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })} · ${r.asset ? '<b style="color:var(--amber)">updates your holding</b>' : 'new holding'}${r.skipped ? ` · ${r.skipped} already in Finora` : ''}</span></span>
        <span class="small" style="text-align:right"><b>${r.fresh.length}</b><span class="xs muted" style="display:block">${r.fresh.filter(t => t.kind === 'buy').length} buy · ${r.fresh.filter(t => t.kind === 'sell').length} sell${r.fresh.some(t => t.kind === 'dividend') ? ` · ${r.fresh.filter(t => t.kind === 'dividend').length} div` : ''}</span></span></label>`).join('')}</div>
      <div class="row gap" style="margin-top:.875rem"><button class="btn ghost grow" data-cancel>Cancel</button><button class="btn grow" data-import ${nT ? '' : 'disabled'}>Import ${nT} trade${nT === 1 ? '' : 's'}</button></div></section>`;
  }
  if (P.kind === 'assets') {
    const upd = P.rows.filter(r => r._on && r._match).length;
    return `<section class="icard"><div class="imp-head"><b class="imp-file">${esc(P.file)}</b><button class="link small" data-cancel>Choose another file</button></div>
      <p class="small muted" data-sum style="margin:.25rem 0 .75rem">${P.rows.length} holdings found · ${on - upd} new${upd ? ` · ${upd} will update existing` : ''}. Untick any you don't want.</p>
      <div class="imp-table"><div class="imp-row head"><input type="checkbox" data-all ${on === P.rows.length ? 'checked' : ''} aria-label="Select all"><span class="grow">Name</span><span>Units</span><span>Value</span></div>
      ${P.rows.map((r, i) => `<label class="imp-row"><input type="checkbox" data-row="${i}" ${r._on ? 'checked' : ''}><span class="grow" style="min-width:0"><span class="truncate" style="display:block">${esc(r.name)}</span><span class="xs muted">${esc(r.asset_type)}${r._dupe ? ' · <b class="amber">already in Finora — skipped</b>' : ''}${r._dupe ? ' · <b style="color:var(--amber)">already in Finora — skipped</b>' : ''}${r._match ? ' · <b style="color:var(--amber)">updates existing</b>' : ''}</span></span>
        <span class="small">${r.units ? Number(r.units).toLocaleString('en-IN', { maximumFractionDigits: 8 }) : '-'}</span><span class="small"><b>${inr(r.current_value)}</b><span class="xs muted" style="display:block">inv ${inr(r.invested)}</span></span></label>`).join('')}</div>
      <div class="row gap" style="margin-top:.875rem"><button class="btn ghost grow" data-cancel>Cancel</button><button class="btn grow" data-import ${on ? '' : 'disabled'}>Import ${on} holding${on === 1 ? '' : 's'}</button></div></section>`;
  }
  const dup = P.rows.filter(r => r._dup).length, inc = P.rows.filter(r => r._on && r.type === 'Income').reduce((s, r) => s + r.amount, 0), exp = P.rows.filter(r => r._on && r.type === 'Expense').reduce((s, r) => s + r.amount, 0);
  return `<section class="icard"><div class="imp-head"><b class="imp-file">${esc(P.file)}</b><button class="link small" data-cancel>Choose another file</button></div>
    <p class="small muted" style="margin:.25rem 0 .75rem">${P.rows.length} entries · <span class="pos">${inr(inc)} in</span> · <span class="neg">${inr(exp)} out</span>${dup ? ` · ${dup} look already imported (unticked)` : ''}. Categories are filled by your rules where they match.</p>
    <div class="imp-table"><div class="imp-row head"><input type="checkbox" data-all ${on === P.rows.length ? 'checked' : ''} aria-label="Select all"><span class="grow">Description</span><span>Amount</span></div>
    ${P.rows.slice(0, 300).map((t, i) => `<label class="imp-row"><input type="checkbox" data-row="${i}" ${t._on ? 'checked' : ''}><span class="grow" style="min-width:0"><span class="truncate" style="display:block">${esc(t.description || t.category || t.type)}</span><span class="xs muted">${t.date}${t._dup ? ' · already imported?' : ''}</span></span>
      <b class="small ${t.type === 'Income' ? 'pos' : ''}">${t.type === 'Income' ? '+' : '−'}${inr(t.amount, { full: true })}</b></label>`).join('')}${P.rows.length > 300 ? `<p class="hint center">…and ${P.rows.length - 300} more</p>` : ''}</div>
    <div class="row gap" style="margin-top:.875rem"><button class="btn ghost grow" data-cancel>Cancel</button><button class="btn grow" data-import ${on ? '' : 'disabled'}>Import ${on} entr${on === 1 ? 'y' : 'ies'}</button></div></section>`;
}

const accByName = n => n ? S.all('Accounts').find(a => a.name.toLowerCase() === String(n).trim().toLowerCase())?.id || '' : '';
async function doImport(go) {
  const P = ui.preview, list = P.rows.filter(r => r._on);
  if (P.kind === 'trades') {
    let n = 0, made = 0;
    // Foreign trades: the rate you paid on your own INR → USD transfer (latest one on or before the trade), else the market rate that day.
    const foreign = list.flatMap(g => g.fresh.filter(t => (g.ccy || 'INR') !== 'INR' && !(t.fx > 0)).map(t => [t, g.ccy]));
    if (foreign.length) {
      const btn = document.querySelector('[data-import]'); if (btn) { btn.disabled = true; btn.textContent = 'Getting exchange rates…'; }
      try { const PX = await import('../prices.js'), memo = {};
        for (const [t, c] of foreign) { const k = c + t.date; try { memo[k] ||= await PX.tradeFx(c, t.date); t.fx = Math.round(memo[k].rate * 10000) / 10000; } catch { } }
      } catch { }
    }
    S.bulk(() => {
      for (const g of list) {
        let id = g.asset, target = null;
        // The holding's own units are the target only when it has no real trades yet (it came from a holdings import): the file then may start mid-way.
        if (id) { const a = S.get('Assets', id); if (!S.all('Trades').some(t => t.asset_id === id && t.note !== 'Opening position' && t.kind !== 'dividend')) target = { units: a.units, invested: a.invested, avg_price: a.avg_price }; if (!a.isin && g.isin) S.update('Assets', id, { isin: g.isin }); }
        else { let [category, asset_type] = classOf(g), name = g.name, link = {};
          if (g.ticker) { const tk = g.ticker.toUpperCase(), h = g.ccy === 'USD' && P.us?.[bareTk(tk)];
            link = { ticker: /:/.test(tk) ? tk : h ? `${h[2]}:${h[0]}` : g.ccy === 'INR' ? `NSE:${tk}` : tk };
            if (h && bareTk(name) === h[0]) { name = `${h[1]} (${h[0]})`; if (h[4] === 'F' && !g.atype) asset_type = 'ETF'; } }   // a bare ticker as the name gets the full name
          const us = !g.ticker && g.ccy === 'USD' && P.us?.[g.name.toUpperCase()];   // US ticker → its exchange, full name and live price (like NSE codes for Zerodha)
          if (us) { name = `${us[1]} (${us[0]})`; link = { ticker: `${us[2]}:${us[0]}` }; if (us[4] === 'F') asset_type = 'ETF'; }
          id = S.add('Assets', { ...link, name, isin: g.isin, category, asset_type, units: 0, invested: 0, current_value: 0, currency: g.ccy || 'INR', geography: GEO(g.ccy || 'INR'), status: 'active', realized_gain: 0, count_monthly_investment: false, bought_on: g.from }).id; made++; }
        for (const t of g.fresh) { const dv = t.kind === 'dividend';
          S.add('Trades', { asset_id: id, date: t.date, kind: t.kind, units: dv ? '' : t.units, price: dv ? '' : t.price, amount: Math.round((t.amount || t.units * t.price) * 100) / 100, account_id: accByName(t.acc),
            note: 'Imported from tradebook' + (t.notes ? ` · ${t.notes}` : ''), fx_rate: t.fx || '', charges: t.fee || '' }); n++; }
        rebuildFromTrades(id, target);
      }
    });
    linkPrices();
    addLog('assets', P.file, n); toast(`${n} trades imported${made ? ` · ${made} new holding${made === 1 ? '' : 's'}` : ''} · saving to your sheet`);
    ui.preview = null; return go();
  }
  if (P.kind === 'assets') {
    let added = 0, updated = 0; const trades = [];
    S.bulk(() => {
      for (const r of list) {
        const { _on, _match, _sheet, _dupe, _fx, _geo, _acc, ...a } = r;
        if (a.ticker && !/:/.test(a.ticker) && (!a.currency || a.currency === 'INR')) a.ticker = /^\d+$/.test(a.ticker) ? `AMFI:${a.ticker}` : `NSE:${a.ticker.toUpperCase()}`;
        if (_match) { const ex = S.get('Assets', _match), hasHistory = S.all('Trades').some(t => t.asset_id === _match && String(t.note || '').startsWith('Imported from tradebook'));
          if (hasHistory) { if (a.isin && !ex.isin) S.update('Assets', _match, { isin: a.isin }); rebuildFromTrades(_match, { units: a.units || ex.units, invested: a.invested, avg_price: a.avg_price }); if (a.last_price) S.update('Assets', _match, { last_price: a.last_price, current_value: Math.round(Number(S.get('Assets', _match).units) * a.last_price * 100) / 100 }); updated++; continue; }
          S.update('Assets', _match, { isin: ex.isin || a.isin || '', units: a.units || ex.units, avg_price: a.avg_price || ex.avg_price, invested: a.invested, current_value: a.current_value, last_price: a.last_price || ex.last_price }); updated++; }
        else { const row = S.add('Assets', { ...a, geography: _geo || GEO(a.currency), account_id: accByName(_acc), status: 'active', realized_gain: 0, count_monthly_investment: false, bought_on: a.bought_on || C.today() });
          trades.push({ asset_id: row.id, date: a.bought_on || C.today(), kind: 'buy', units: a.units, price: a.avg_price, amount: a.invested, account_id: '', note: 'Opening position', fx_rate: a.currency && a.currency !== 'INR' ? _fx || '' : '' }); added++; }
      }
      trades.forEach(t => S.add('Trades', t));   // after the assets, so each table goes to the sheet in one request
    });
    linkPrices();
    addLog('assets', P.file, list.length); toast(`${added} added${updated ? `, ${updated} updated` : ''} · saving to your sheet`);
  } else {
    S.bulk(() => { for (const r of list) { const { _on, _dup, ...t } = r; S.add('Transactions', t); } });
    addLog('tx', P.file, list.length); toast(`${list.length} entries imported · saving to your sheet`);
  }
  ui.preview = null; go();
}
