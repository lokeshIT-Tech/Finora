// Statutory charges on buying and selling in India, worked out the way contract notes and fund statements do.
//  Mutual funds (from the AMC / RTA):
//   • Buy (lumpsum, SIP, STP, switch-in): stamp duty 0.005% of the amount, taken out before units are allotted.
//   • Redeem: no stamp duty; STT 0.001% on equity-oriented funds only; exit load if you set one.
//  Stocks, ETFs, REITs on NSE (delivery):
//   • STT 0.1% on buy and sell for shares (ETFs: 0.001% on sell only); stamp duty 0.015% on buy;
//   • exchange transaction charge 0.00297%; SEBI fee ₹10 per crore; GST 18% on (brokerage + exchange + SEBI);
//   • DP charge per scrip on sell (₹15.34 at Zerodha incl. GST). Brokerage: ₹0 by default (most discount brokers).
// Every rate can be changed in Settings → Charges, and every trade lets you override the total.
import * as S from './store.js';

export const DEFAULTS = { mf_stamp: 0.005, mf_stt_sell: 0.001, exit_load: 0, stt_delivery: 0.1, etf_stt_sell: 0.001, stamp_delivery: 0.015,
  exch: 0.00297, sebi_per_cr: 10, gst: 18, brokerage: 0, dp_sell: 15.34, apply: true };
export const cfg = () => ({ ...DEFAULTS, ...S.settingJSON('charges', {}) });

const MF = new Set(['Equity Mutual Fund', 'Hybrid Mutual Fund', 'Arbitrage Fund', 'Debt Mutual Fund', 'Liquid Fund']);
const EQ_MF = new Set(['Equity Mutual Fund', 'Arbitrage Fund']);           // equity-oriented: STT on redemption
const STOCK = new Set(['Direct Stock', 'REIT / InvIT', 'ESOP / RSU']);
const r2 = x => Math.round(x * 100) / 100;
export const kindOf = a => (a.currency && a.currency !== 'INR') ? null : MF.has(a.asset_type) || String(a.ticker || '').startsWith('AMFI:') ? 'mf'
  : a.asset_type === 'ETF' || a.asset_type === 'Digital (ETF / SGB / MF)' ? 'etf' : STOCK.has(a.asset_type) ? 'stock' : null;

/** { items: [[label, ₹]], total, note, mfStamp } for a trade of `amount` rupees. Empty for assets that have no standard charges. */
export function charges(a, side, amount) {
  const c = cfg(), k = kindOf(a), amt = Math.max(0, Number(amount) || 0), items = [];
  if (!k || !amt || c.apply === false) return { items, total: 0, kind: k };
  if (k === 'mf') {
    if (side === 'buy') items.push(['Stamp duty (0.005%)'.replace('0.005', c.mf_stamp), r2(amt * c.mf_stamp / 100)]);
    else { if (EQ_MF.has(a.asset_type) || /equity|index|nifty|sensex|flexi|cap|elss/i.test(a.name || '')) items.push([`STT (${c.mf_stt_sell}%)`, r2(amt * c.mf_stt_sell / 100)]);
      const el = Number(a.exit_load ?? c.exit_load) || 0; if (el) items.push([`Exit load (${el}%)`, r2(amt * el / 100)]); }
  } else {
    const brok = Number(c.brokerage) || 0, exch = r2(amt * c.exch / 100), sebi = r2(amt * c.sebi_per_cr / 1e7);
    const stt = k === 'stock' ? Math.round(amt * c.stt_delivery / 100) : side === 'sell' ? r2(amt * c.etf_stt_sell / 100) : 0;
    if (brok) items.push(['Brokerage', brok]);
    if (stt) items.push([`STT (${k === 'stock' ? c.stt_delivery : c.etf_stt_sell}%)`, stt]);
    items.push([`Exchange charges (${c.exch}%)`, exch], ['SEBI fee', sebi], [`GST (${c.gst}%)`, r2((brok + exch + sebi) * c.gst / 100)]);
    if (side === 'buy') items.push([`Stamp duty (${c.stamp_delivery}%)`, Math.round(amt * c.stamp_delivery / 100 * 100) / 100]);
    else if (Number(c.dp_sell)) items.push(['DP charge', Number(c.dp_sell)]);
  }
  const total = r2(items.reduce((s, [, v]) => s + v, 0));
  return { items: items.filter(([, v]) => v > 0), total, kind: k };
}
/** Units allotted for a fund purchase: (amount − stamp duty) / NAV, to 3 decimals like fund statements. */
export const mfUnits = (amount, nav, stamp) => nav > 0 ? Math.round((Number(amount) - Number(stamp || 0)) / nav * 1000) / 1000 : 0;
