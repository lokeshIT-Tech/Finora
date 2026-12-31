import { nav, goBack, setLayer, replaceRoute } from '../nav.js';
import * as T from '../types.js';
// Holdings: add / edit / buy / sell / repayments, and the Assets tab list.
import * as S from '../store.js';
import * as C from '../calc.js';
import { ASSET_CLASSES, ASSET_TYPES, GEOGRAPHIES } from '../schema.js';
import { inr, pct, esc, sheet, options, formData, toast, confirmBox, niceDate, CLASS_COLORS, menu, pickIcon, colorField, bindColorFields, privacy, patchRender, fmtNum, fmtUnits } from '../ui.js';
import { icon } from '../icons.js';
import { lucide } from '../caticons.js';
import * as PX from '../prices.js';
import * as CH from '../charges.js';
import * as SE from '../sipengine.js';
import * as R from '../returns.js';
import * as DP from './deposits.js';
import * as CL from './closed.js';
import * as RU from './returnsui.js';

export const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'SGD', 'AED', 'CAD', 'AUD', 'JPY', 'CHF', 'HKD', 'CNY', 'TWD', 'KRW', 'ZAR', 'NZD', 'SEK', 'SAR', 'KWD', 'QAR', 'DKK', 'NOK', 'PLN', 'MYR', 'THB', 'IDR', 'BRL', 'MXN', 'ILS', 'TRY', 'BHD', 'OMR'];
const RATE_TYPES = new Set(['Bank FD', 'Corporate FD', 'Recurring Deposit', 'Loan Given', 'Bond / Debenture']);
const accOpts = sel => options(C.activeAccounts().map(a => [a.id, a.name]), sel, { blank: "Don't deduct from an account" });

/** Money that left an account to buy a holding: an Investment expense (or a hidden one for loans given). */
export function paidFrom(accountId, amount, date, asset, label, fx, id) {
  if (!accountId || !(amount > 0)) return;
  amount = Math.round(amount * (fx || C.fxRate(asset.currency || 'INR')) / C.fxRate(S.get('Accounts', accountId)?.currency || 'INR') * 100) / 100;
  const lent = asset.asset_type === 'Loan Given';
  return S.add('Transactions', { id, date, type: 'Expense', category: lent ? 'Transfers & Remittance' : 'Investment', description: label || asset.name,
    amount, account_id: accountId, tags: `asset:${asset.id}`, source: 'One-off', exclude_reports: lent });
}
export function creditTo(accountId, amount, date, asset, label, fx, id) {
  if (!accountId || !(amount > 0)) return;
  amount = Math.round(amount * (fx || C.fxRate(asset.currency || 'INR')) / C.fxRate(S.get('Accounts', accountId)?.currency || 'INR') * 100) / 100;
  return S.add('Transactions', { id, date, type: 'Income', category: asset.asset_type === 'Loan Given' ? 'Self Transfer' : 'Investment Proceeds', description: label,
    amount, account_id: accountId, tags: `asset:${asset.id}`, source: 'One-off', exclude_reports: false });
}

// Which fields each kind of holding needs (mirrors the add-asset forms per type).
const CONTRIB = new Set(['PPF', 'EPF / VPF', 'NPS', 'SSY', 'Retirement Account', 'Govt. Savings Scheme']);
const PREMIUM = new Set(['Endowment', 'Moneyback', 'Annuity', 'ULIP']);
const RATED = new Set(['Bank FD', 'Corporate FD', 'Recurring Deposit', 'Bond / Debenture']);
const UNIT_TYPES = new Set(['Direct Stock', 'Equity Mutual Fund', 'Hybrid Mutual Fund', 'Arbitrage Fund', 'ETF', 'ESOP / RSU', 'Unlisted Equity', 'Debt Mutual Fund', 'Liquid Fund',
  'Bond / Debenture', 'Digital (ETF / SGB / MF)', 'Crypto Token', 'PMS / AIF', 'REIT / InvIT']);
const SPLITTABLE = new Set(['EPF / VPF', 'NPS', 'ETF', 'Hybrid Mutual Fund', 'ULIP', 'Retirement Account', 'Equity Mutual Fund', 'Debt Mutual Fund', 'PMS / AIF']);
const NO_COUNT = new Set([...CONTRIB, ...PREMIUM, 'Loan Given']);
const SPLIT_PRESETS = { 'Equity': { Equity: 100 }, 'Debt': { Debt: 100 }, 'Hybrid - Aggressive': { Equity: 75, Debt: 25 }, 'Hybrid - Conservative': { Equity: 25, Debt: 75 },
  'Hybrid - Balanced': { Equity: 50, Debt: 50 }, 'Gold / Commodity': { Commodities: 100 } };
const invLabel = t => t === 'Property' || t === 'REIT / InvIT' ? 'Purchase price' : CONTRIB.has(t) ? 'Total contributions' : PREMIUM.has(t) ? 'Premiums paid'
  : RATED.has(t) && t !== 'Bond / Debenture' ? 'Principal amount' : t === 'Savings Account' || t === 'Cash' ? 'Amount deposited' : t === 'Loan Given' ? 'Original amount lent' : 'Total invested';
const invHint = t => t === 'Property' ? 'Enables gain/loss tracking against current value' : CONTRIB.has(t) ? 'Enables gain/loss tracking against corpus'
  : PREMIUM.has(t) || (RATED.has(t) && t !== 'Bond / Debenture') ? 'Enables gain/loss tracking against maturity value' : t === 'Savings Account' ? 'Optional — for tracking deposits vs interest earned'
  : t === 'Loan Given' ? 'The first amount you gave. Lending more later is recorded on the loan itself.' : 'Auto-calculated from units × price';

export function openAssetForm(existing = null, preset = {}) {
  const a = existing ? { ...existing } : { category: preset.category || 'Equity', asset_type: preset.asset_type || 'Equity Mutual Fund', name: '', units: '', avg_price: '', bought_on: C.today(),
    invested: '', current_value: '', currency: 'INR', account_id: '', geography: 'India', count_monthly_investment: '', emergency_fund: false,
    exclude_allocation: false, interest_rate: '', maturity_date: '', counterparty: '', expected_back: '', tags: '', notes: '', ticker: '', last_price: '', price_at: '', details: '' };
  const det = C.assetDetails(a);
  const t = a.asset_type, gold = t === 'Physical Gold / Silver', dig = t === 'Digital (ETF / SGB / MF)';
  const tIcon = typeIcon(a.category, a.asset_type);
  sheet(existing ? `Edit · ${a.name}` : 'Add asset', `${existing ? '' : '<p class="page-sub" style="margin-top:-.25rem">Step 2 of 2</p>'}<form id="af" class="form">
    <div class="type-card"><span class="tt-ic" style="color:${CLASS_COLORS[a.category]};background:color-mix(in srgb, ${CLASS_COLORS[a.category] || '#999'} 13%, var(--card))">${lucide(tIcon)}</span>
      <b class="grow" id="af-tname">${esc(t)}</b><button type="button" class="btn ghost small" data-change>Change</button></div>
    <div class="grid2" id="af-sel" hidden><label>Asset class<select name="category" id="af-cat">${options(ASSET_CLASSES, a.category)}</select></label><label>Type<select name="asset_type" id="af-type"></select></label></div>
    <p class="group-label">Asset details: <span id="af-tname2">${esc(t)}</span></p>
    <div id="af-metal" hidden><p class="flabel">Metal type</p><div class="seg full" id="af-metal-seg"></div><input type="hidden" name="metal" value="${esc(det.metal || 'Gold')}">
      <div id="af-purity"><p class="flabel">Purity</p><div class="seg full">${['24K', '22K', '18K'].map(p => `<button type="button" data-purity="${p}" class="${(det.purity || '24K') === p ? 'on' : ''}">${p}</button>`).join('')}</div><input type="hidden" name="purity" value="${esc(det.purity || '24K')}"></div></div>
    <div id="af-link" hidden><p class="flabel">Link to live price <span class="beta">Beta</span></p>
      <div class="link-box"><span id="af-linked"></span><input type="search" id="af-q" autocomplete="off" aria-label="Search to link a live price"></div>
      <div class="link-res" id="af-res" hidden></div>
      <p class="hint" id="af-link-h">Search ticker to auto-fill name and link live price.</p><p class="xs" id="af-price"></p>
      <input type="hidden" name="ticker" value="${esc(a.ticker)}"><input type="hidden" name="last_price" value="${esc(a.last_price)}"><input type="hidden" name="price_at" value="${esc(a.price_at)}"></div>
    ${DP.bankField(existing, a)}
    <div class="grid2"><label>Name *<input name="name" value="${esc(a.name)}" required placeholder="e.g. SBI FD 3yr"></label>
      <label>Currency<select name="currency">${options(CURRENCIES, a.currency || 'INR')}</select></label></div>
    <label id="af-bought"><span id="af-date-l">Bought on</span><input type="date" name="bought_on" value="${esc(a.bought_on)}"><span class="hint" style="margin:0">Units held on this date. Blank means today.</span></label>
    ${existing ? '' : `<div id="af-buy" hidden><p class="flabel">How did you buy it?</p>
      <div class="seg full" id="af-mode-seg"><button type="button" data-mode="one" class="on">One purchase</button><button type="button" data-mode="avg">Several buys (average)</button></div>
      <p class="hint" id="af-mode-h" style="margin:.375rem 0 0"></p>
      <div id="af-one" style="margin-top:.75rem"><div class="grid2"><label id="af-amt-w">Amount invested<input name="buy_amt" type="number" step="any" inputmode="decimal" placeholder="e.g. 5000"></label>
        <label id="af-bu-w"><span id="af-bu-l">No. of shares</span><input name="buy_units" type="number" step="any" inputmode="decimal" placeholder="0"></label>
        <label><span id="af-bp-l">NAV</span><input name="buy_px" type="number" step="any" inputmode="decimal" placeholder="Link it above first"><span class="xs muted" id="af-bp-src"></span></label></div>
        <details class="tf-ch" id="af-ch-w"><summary class="small">Charges &amp; taxes: <b id="af-ch-tot">₹0.00</b> <span class="xs muted">(tap to see or change)</span></summary>
          <div id="af-ch-items" class="xs muted" style="margin:.375rem 0"></div><label class="amt-in"><span class="nowrap">Total ₹</span><input name="buy_ch" inputmode="decimal" autocomplete="off" value="0" aria-label="Charges"></label></details>
        <div class="tf-sum" id="af-sum"></div>
        <label>Note for this buy<input name="buy_note" placeholder="Optional, e.g. first lump sum"></label></div></div>`}
    <div class="grid2" id="af-units"><label><span id="af-u-l">Units held</span><input name="units" type="number" step="any" value="${esc(a.units)}"></label>
      <label><span id="af-p-l">Avg. purchase price</span><input name="avg_price" type="number" step="any" value="${esc(a.avg_price)}"></label></div>
    <label id="af-held">Held in account<select name="account_id">${options(C.activeAccounts().map(x => [x.id, x.name]), a.account_id, { blank: 'None' })}</select></label>
    <div class="grid2" id="af-vals"><label id="af-cur-w"><span id="af-cur-l">Current value *</span><input name="current_value" type="number" step="any" value="${esc(a.current_value)}" placeholder="Total value"></label>
      <label><span id="af-inv-l">Total invested</span><input name="invested" type="number" step="any" value="${esc(a.invested)}"></label></div>
    <p class="hint" id="af-inv-h" style="margin-top:-.25rem"></p>
    ${existing ? '' : `<div class="fx-box" id="af-fx" hidden><div class="row between"><b class="small">Exchange rate</b><span class="xs muted" id="af-fx-src">on the purchase date</span></div>
      <div class="seg seg-sm" id="af-fxm" style="margin-top:.5rem"><button type="button" class="on" data-fxm="day">That day's rate</button><button type="button" data-fxm="own">My own rate</button></div>
      <label class="amt-in" style="margin-top:.5rem"><span class="nowrap" id="af-fx-l">1 USD = ₹</span><input name="fx" inputmode="decimal" autocomplete="off" aria-label="Exchange rate"></label>
      <p class="xs muted" id="af-fx-inr" style="margin:.375rem 0 0"></p></div>`}
    <div id="af-loan" hidden><p class="flabel">Borrower &amp; dates</p><label>Who owes you<input name="counterparty" value="${esc(a.counterparty)}"></label>
      <div class="grid2"><label>Expected back by<input type="date" name="expected_back" value="${esc(a.expected_back)}"></label><label>Interest rate (%)<input name="loan_rate" type="number" step="any" value="${t === 'Loan Given' ? esc(a.interest_rate) : ''}"></label></div></div>
    ${existing ? '' : `<label id="af-from"><span id="af-from-l">Paid from (optional)</span><select name="paid_from">${accOpts('')}</select><span class="hint" style="margin:0">Pick an account to deduct what you paid. Skip it for something you already owned.</span></label>`}
    <div id="af-count"><p class="flabel">Count this in your monthly investments?</p><div class="seg full"><button type="button" data-count="1" class="${a.count_monthly_investment === true ? 'on' : ''}">Yes, count it</button><button type="button" data-count="0" class="${a.count_monthly_investment === false ? 'on' : ''}">No, just track it</button></div>
      <input type="hidden" name="count_monthly_investment" value="${a.count_monthly_investment === '' ? '' : a.count_monthly_investment ? '1' : '0'}"><p class="neg xs" id="af-count-e" hidden>Choose one to continue</p></div>
    <div id="af-rate" class="rate-box" hidden><div class="grid2"><label>Interest rate (%)<input name="interest_rate" type="number" step="any" value="${t === 'Loan Given' ? '' : esc(a.interest_rate)}" placeholder="e.g. 7.1"></label>
        <label>Compounding<select name="compounding">${options(['Quarterly', 'Monthly', 'Half-yearly', 'Yearly', ['Simple', 'Simple interest (no compounding)']], det.compounding || 'Quarterly')}</select></label></div>
      <div class="grid2"><label><span id="af-start-l">Investment date</span><input type="date" name="inv_date" value="${esc(a.bought_on)}"></label><label>Maturity date<input name="maturity_date" type="date" value="${esc(a.maturity_date)}"></label></div>
      ${DP.tenureFields()}
      <label class="check"><input type="checkbox" name="auto" ${det.auto === false ? '' : 'checked'}> <span>Keep the value updated automatically<span class="hint" style="display:block;margin:0">Updates daily from the rate and dates.</span></span></label>
      <div id="af-rd" hidden><label>Monthly instalment<input name="instalment" type="number" step="any" inputmode="decimal" value="${esc(det.instalment || '')}"></label><p class="xs muted" id="af-rd-h" style="margin:0"></p></div>
      ${DP.maturityFields(existing, a)}</div>
    <div id="af-split-w" hidden><button type="button" class="link small" data-split>${icon('sliders', 'icon-svg i14')} Customize asset allocation split</button>
      <div id="af-split" class="rate-box" hidden><div class="row between"><b class="small">Asset allocation</b><button type="button" class="link xs" data-split-reset>Reset &amp; close</button></div>
        <div class="chip-wrap" style="margin:.5rem 0">${Object.keys(SPLIT_PRESETS).map(k => `<button type="button" class="chip" data-preset="${esc(k)}">${esc(k)}</button>`).join('')}</div>
        <div id="af-split-rows"></div><p class="xs" id="af-split-t"></p></div></div>
    <details id="af-more"><summary>Add details (geography, tags, notes)</summary>
      <label>Geography<select name="geography">${options(GEOGRAPHIES, a.geography || 'India')}</select></label>
      <label>Sub-class<input name="subclass" list="af-subs" value="${esc(det.subclass || '')}" placeholder="e.g. Large cap, Flexi cap, Index, Gilt"><datalist id="af-subs">${['Large cap', 'Mid cap', 'Small cap', 'Flexi / Multi cap', 'Index', 'Sectoral / Thematic', 'International', 'ELSS', 'Value / Contra', 'Dividend yield', 'Liquid', 'Short duration', 'Corporate bond', 'Gilt', 'Dynamic bond', 'Aggressive hybrid', 'Balanced advantage', 'Gold', 'Silver', 'Residential', 'Commercial', 'Land'].map(x => `<option value="${x}">`).join('')}</datalist></label>
      <label>Tags<input name="tags" value="${esc(a.tags)}" placeholder="comma, separated"></label>
      <label>Notes<input name="notes" value="${esc(a.notes)}"></label>
      <label class="switch">Exclude from allocation<input type="checkbox" class="toggle" name="exclude_allocation" ${a.exclude_allocation ? 'checked' : ''}></label>
      <label class="switch">Part of emergency fund<input type="checkbox" class="toggle" name="emergency_fund" ${C.efCounts(existing?.id, { tab: 'Assets', category: a.category, asset_type: a.asset_type }) ? 'checked' : ''}></label>
    </details>
    <div class="entry-actions">${existing ? '<button type="button" class="btn danger ghost" id="del">Delete</button>' : '<button type="button" class="btn ghost grow" data-saveadd>Save &amp; Add</button>'}<button class="btn grow">Save</button></div>
  </form>`, { onMount(el, close) {
    const f = el.querySelector('#af'), cat = f.querySelector('#af-cat'), type = f.querySelector('#af-type');
    let split = det.alloc ? { ...det.alloc } : null, again = false;
    const show = (id, on) => { const n = el.querySelector(id); if (n) n.hidden = !on; };
    let mode = 'one', bpEdited = false, chEd = false, bpLook = 0;
    const one = () => !existing && mode === 'one' && !!PX.linkKind(type.value) && type.value !== 'Physical Gold / Silver' && type.value !== 'ESOP / RSU' && type.value !== 'Unlisted Equity';
    const fake = () => ({ asset_type: type.value, category: cat.value, ticker: f.ticker.value, currency: f.currency.value, name: f.name.value });
    const isFundT = () => PX.MF_TYPES.has(type.value) || SE.isFund(fake());
    const sync = () => {
      const ty = type.value, loan = ty === 'Loan Given', isGold = ty === 'Physical Gold / Silver', isDig = ty === 'Digital (ETF / SGB / MF)', rated = RATED.has(ty) && !loan;
      el.querySelector('#af-tname').textContent = ty; el.querySelector('#af-tname2').textContent = ty;
      show('#af-metal', isGold || isDig);
      el.querySelector('#af-metal-seg').innerHTML = (isDig ? ['Gold', 'Silver', 'Both'] : ['Gold', 'Silver']).map(m => `<button type="button" data-metal="${m}" class="${f.metal.value === m ? 'on' : ''}">${m}</button>`).join('');
      show('#af-purity', isGold && f.metal.value === 'Gold');
      show('#af-units', UNIT_TYPES.has(ty) || isGold);
      show('#af-bought', UNIT_TYPES.has(ty) || isGold);
      el.querySelector('#af-u-l').textContent = isGold ? 'Weight (grams)' : ty === 'Direct Stock' || ty === 'Unlisted Equity' ? 'No. of shares' : ty === 'ESOP / RSU' ? 'Shares / RSUs' : 'Units held';
      el.querySelector('#af-p-l').textContent = isGold ? 'Price per gram' : PX.MF_TYPES.has(ty) || ty === 'ETF' ? 'Avg. NAV' : 'Avg. purchase price';
      show('#af-held', !isGold && !CONTRIB.has(ty) && !PREMIUM.has(ty) && ty !== 'Property');
      el.querySelector('#af-inv-l').textContent = invLabel(ty);
      el.querySelector('#af-inv-h').textContent = isGold ? 'Auto-calculated from weight × price per gram' : invHint(ty);
      el.querySelector('#af-cur-l').textContent = loan ? 'Still owed to you *' : 'Current value *';
      show('#af-loan', loan); show('#af-rate', rated); show('#af-rd', ty === 'Recurring Deposit');
      DP.syncForm(el, f, ty, existing);
      show('#af-count', !NO_COUNT.has(ty) && !rated);
      show('#af-split-w', SPLITTABLE.has(ty));
      const fl = el.querySelector('#af-from-l'); if (fl) fl.textContent = loan ? 'Lent from' : 'Paid from (optional)';
      syncBuy();
    };
    // New holding with a price feed: record it as a real first buy (NAV / price of the purchase date, charges, FX, note), like Buy does.
    function syncBuy() {
      const buy = el.querySelector('#af-buy'); if (!buy) return;
      const can = !!PX.linkKind(type.value) && !['Physical Gold / Silver', 'ESOP / RSU', 'Unlisted Equity'].includes(type.value);
      buy.hidden = !can; const on = can && mode === 'one', fund = isFundT();
      el.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('on', b.dataset.mode === mode));
      show('#af-one', on); show('#af-units', !on && (UNIT_TYPES.has(type.value) || type.value === 'Physical Gold / Silver')); show('#af-vals', !on); show('#af-inv-h', !on);
      show('#af-amt-w', on && fund); show('#af-bu-w', on && !fund);
      el.querySelector('#af-bu-l').textContent = type.value === 'Direct Stock' ? 'No. of shares' : 'Units';
      el.querySelector('#af-bp-l').textContent = fund ? 'NAV on that date' : 'Price on that date';
      el.querySelector('#af-mode-h').textContent = on ? (fund ? 'Enter what you paid. Units come from that day\'s NAV, less stamp duty, as the fund house allots them.' : 'Enter the shares and the price is that day\'s close. Charges are added like a real buy.')
        : 'For holdings bought over many dates: enter today\'s units, your average price and the total invested.';
      const dl = el.querySelector('#af-date-l'); if (dl) dl.textContent = on ? 'Purchase date' : 'Bought on';
      const dh = el.querySelector('#af-bought .hint'); if (dh) dh.textContent = on ? 'The NAV / price and exchange rate of this date are used.' : 'Units held on this date. Blank means today.';
      if (on) lookPx();
    }
    async function lookPx() {
      if (!one() || bpEdited) return drawBuy();
      const fa = fake(), date = f.bought_on.value || C.today(), my = ++bpLook, src = el.querySelector('#af-bp-src');
      if (!fa.ticker) { f.buy_px.value = ''; src.textContent = ''; f.buy_px.placeholder = 'Link it above, or type it'; return drawBuy(); }
      src.textContent = 'looking up…'; f.buy_px.placeholder = 'Looking up…';
      let px = null; try { px = await SE.priceOn(fa, date); } catch { px = null; }
      if (my !== bpLook) return;
      if (px) { f.buy_px.value = px.price; src.textContent = px.date === date ? '' : `Next NAV used: ${niceDate(px.date)}`; }
      else { f.buy_px.value = ''; src.textContent = PX.navConflict(fa.ticker.split(':')[1], date) ? 'Old NAV sources disagree. Type it.' : isFundT() || SE.canPrice(fa) ? 'not out yet' : 'type it'; f.buy_px.placeholder = isFundT() || SE.canPrice(fa) ? 'Optional: fills on its own' : 'Enter the price'; }
      drawBuy();
    }
    function drawBuy() {
      if (!one()) return; const fa = fake(), fund = isFundT(), p = Number(f.buy_px.value) || 0, sym = f.currency.value && f.currency.value !== 'INR' ? f.currency.value + ' ' : '₹';
      const q = SE.quote(fa, 'buy', { amount: Number(f.buy_amt.value) || 0, units: Number(f.buy_units.value) || 0, price: p, charges: chEd ? f.buy_ch.value : '' });
      if (!chEd) f.buy_ch.value = (q.charges || 0).toFixed(2);
      el.querySelector('#af-ch-items').innerHTML = (q.items || []).length ? q.items.map(([l, v]) => `<div class="row between"><span>${esc(l)}</span><span>₹${v.toFixed(2)}</span></div>`).join('') : 'No charges';
      el.querySelector('#af-ch-tot').textContent = '₹' + (Number(f.buy_ch.value) || 0).toFixed(2);
      const amt = fund ? Number(f.buy_amt.value) || 0 : (Number(f.buy_units.value) || 0) * p + (Number(f.buy_ch.value) || 0), lines = [];
      if (fund && amt && p) lines.push(`<div class="row between"><span>Units allotted</span><b>${fmtUnits(q.units)}</b></div><div class="row between muted"><span>(${sym}${amt} − ${sym}${(Number(f.buy_ch.value) || 0).toFixed(2)}) ÷ ${sym}${p}</span></div>`);
      else if (!fund && Number(f.buy_units.value) && p) lines.push(`<div class="row between"><span>You paid with charges</span><b>${sym}${amt.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</b></div>`);
      else if (!p && (Number(f.buy_amt.value) || Number(f.buy_units.value))) lines.push(`<span class="amber">${fund || SE.canPrice(fa) ? `The ${fund ? 'NAV' : 'closing price'} for ${niceDate(f.bought_on.value || C.today())} isn't available yet. It's saved as processing and fills on its own, or type it above.` : 'Type the price you paid.'}</span>`);
      if (f.fx && f.currency.value !== 'INR' && amt) lines.push(`<div class="row between muted"><span>In rupees</span><span>${inr(amt * (Number(f.fx.value) || C.fxRate(f.currency.value)), { full: true })}</span></div>`);
      el.querySelector('#af-sum').innerHTML = lines.join('');
    }
    el.querySelector('#af-buy')?.addEventListener('click', e => { const m = e.target.closest('[data-mode]')?.dataset.mode; if (m) { mode = m; syncBuy(); } });
    if (!existing) {
      f.bought_on.addEventListener('change', () => { bpEdited = false; lookPx(); });
      f.buy_px.addEventListener('input', () => { bpEdited = !!f.buy_px.value; el.querySelector('#af-bp-src').textContent = bpEdited ? 'your price' : ''; drawBuy(); });
      f.buy_ch.addEventListener('input', () => { chEd = true; drawBuy(); });
      ['buy_amt', 'buy_units', 'currency', 'fx'].forEach(n => f[n]?.addEventListener('input', drawBuy));
      f.ticker.addEventListener('change', () => { bpEdited = false; lookPx(); });
      new MutationObserver(() => { bpEdited = false; lookPx(); }).observe(el.querySelector('#af-linked'), { childList: true, subtree: true, characterData: true });
    }
    const fillTypes = keep => { const l = T.assetTypesFor(cat.value); type.innerHTML = options(l.length ? l : ['Other'], keep); sync(); };
    fillTypes(a.asset_type);
    cat.onchange = () => fillTypes(T.assetTypesFor(cat.value)[0]); type.onchange = sync;
    liveLink(el, f, type, a);
    const drawSplit = () => {
      const rows = el.querySelector('#af-split-rows'), cur = split || { [cat.value]: 100 };
      rows.innerHTML = Object.entries(cur).map(([k, v]) => `<div class="row gap" style="margin:.25rem 0"><select data-sk="${esc(k)}" style="flex:1">${options(ASSET_CLASSES, k)}</select><input data-sv="${esc(k)}" type="number" min="0" max="100" value="${v}" style="width:5rem"><span>%</span></div>`).join('')
        + '<button type="button" class="link xs" data-split-add>+ Add class</button>';
      const tot = Object.values(cur).reduce((x, y) => x + Number(y || 0), 0);
      el.querySelector('#af-split-t').innerHTML = `Total: ${tot}% ${tot === 100 ? '<span class="pos">✓</span>' : '<span class="neg">(should be 100%)</span>'}`;
    };
    el.querySelector('#af-split').addEventListener('input', e => { if (e.target.dataset.sv) { split = split || { [cat.value]: 100 }; split[e.target.dataset.sv] = Number(e.target.value) || 0; drawSplit(); } });
    el.querySelector('#af-split').addEventListener('change', e => { if (e.target.dataset.sk) { split = split || { [cat.value]: 100 }; const v = split[e.target.dataset.sk]; delete split[e.target.dataset.sk]; split[e.target.value] = (split[e.target.value] || 0) + v; drawSplit(); } });
    if (split) { el.querySelector('#af-split').hidden = false; drawSplit(); }
    el.addEventListener('click', e => {
      const m = e.target.closest('[data-metal]')?.dataset.metal; if (m) { f.metal.value = m; sync(); }
      const p = e.target.closest('[data-purity]')?.dataset.purity; if (p) { f.purity.value = p; el.querySelectorAll('[data-purity]').forEach(b => b.classList.toggle('on', b.dataset.purity === p)); }
      const c = e.target.closest('[data-count]')?.dataset.count; if (c != null) { f.count_monthly_investment.value = c; el.querySelectorAll('[data-count]').forEach(b => b.classList.toggle('on', b.dataset.count === c)); el.querySelector('#af-count-e').hidden = true; }
      if (e.target.closest('[data-split]')) { el.querySelector('#af-split').hidden = false; split = split || { [cat.value]: 100 }; drawSplit(); }
      if (e.target.closest('[data-split-reset]')) { split = null; el.querySelector('#af-split').hidden = true; }
      if (e.target.closest('[data-split-add]')) { split = split || { [cat.value]: 100 }; const k = ASSET_CLASSES.find(x => !(x in split)); if (k) split[k] = 0; drawSplit(); }
      const pr = e.target.closest('[data-preset]')?.dataset.preset; if (pr) { split = { ...SPLIT_PRESETS[pr] }; drawSplit(); }
      if (e.target.closest('[data-change]')) { if (existing) el.querySelector('#af-sel').hidden = !el.querySelector('#af-sel').hidden; else { close(); setTimeout(() => openAddPicker('asset'), 260); } }
      if (e.target.closest('[data-saveadd]')) { again = true; f.requestSubmit(); }
    });
    // Foreign holding: rupee rate on the purchase date (editable), like "Invested (₹) = Invested ($) × rate" in a sheet.
    const fxBox = el.querySelector('#af-fx'); let fxEdited = false;
    const fxShow = () => {
      if (!fxBox) return; const c = f.currency.value, r = Number(f.fx.value), inv = one() ? (isFundT() ? Number(f.buy_amt.value) : Number(f.buy_units.value) * Number(f.buy_px.value) + (Number(f.buy_ch.value) || 0)) || 0 : Number(f.invested.value) || (Number(f.units.value) * Number(f.avg_price.value)) || 0;
      fxBox.hidden = !c || c === 'INR'; if (fxBox.hidden) return;
      el.querySelector('#af-fx-l').textContent = `1 ${c} = ₹`;
      el.querySelector('#af-inv-l').textContent = `Total invested (${c})`; el.querySelector('#af-cur-l').textContent = `Current value (${c}) *`;
      el.querySelector('#af-fx-inr').innerHTML = inv && r ? `${c} ${inv.toLocaleString('en-IN', { maximumFractionDigits: 2 })} × ₹${r} = <b>${inr(inv * r, { full: true })}</b> invested` : 'Type the amount to see it in rupees.';
    };
    const fxLoad = async () => {
      if (!fxBox) return; const c = f.currency.value; if (!c || c === 'INR') return fxShow();
      const d = f.bought_on.value || C.today(), src = el.querySelector('#af-fx-src');
      if (!fxEdited) f.fx.value = Math.round(C.fxRate(c) * 100) / 100;
      src.textContent = 'checking…';
      try { const v = await PX.fxOn(c, d); if (!fxEdited) f.fx.value = Math.round(v * 100) / 100; src.textContent = d >= C.today() ? 'today · live' : `on ${niceDate(d)}`; }
      catch { src.textContent = 'today\'s rate (offline)'; }
      fxShow();
    };
    if (fxBox) {
      f.currency.addEventListener('change', () => { fxEdited = false; el.querySelectorAll('[data-fxm]').forEach(b => b.classList.toggle('on', b.dataset.fxm === 'day')); fxLoad(); });
      f.bought_on.addEventListener('change', () => { if (!fxEdited) fxLoad(); });
      const fxMode = m => el.querySelectorAll('[data-fxm]').forEach(b => b.classList.toggle('on', b.dataset.fxm === m));
      f.fx.addEventListener('input', () => { fxEdited = true; fxMode('own'); fxShow(); });
      el.querySelector('#af-fxm').onclick = e => { const m = e.target.closest('[data-fxm]')?.dataset.fxm; if (!m) return; fxMode(m);
        if (m === 'day') { fxEdited = false; fxLoad(); } else { fxEdited = true; f.fx.focus(); f.fx.select(); el.querySelector('#af-fx-src').textContent = 'your rate, e.g. from your bank or broker'; } };
      ['invested', 'units', 'avg_price', 'buy_amt', 'buy_units', 'buy_px', 'buy_ch'].forEach(n => f[n]?.addEventListener('input', () => setTimeout(fxShow)));
      fxLoad();
    }
    f.units.addEventListener('input', () => { if (type.value === 'Physical Gold / Silver' && f.units.value && f.avg_price.value) f.invested.value = Math.round(f.units.value * f.avg_price.value * 100) / 100; });
    f.avg_price.addEventListener('input', () => f.units.dispatchEvent(new Event('input')));
    f.onsubmit = e => {
      e.preventDefault();
      const ty = type.value;
      const countVis = !el.querySelector('#af-count').hidden, first = one();
      if (first) { const fund = isFundT(), fa = fake();
        if (fund ? !(Number(f.buy_amt.value) > 0) : !(Number(f.buy_units.value) > 0)) { toast(fund ? 'Enter the amount invested' : 'Enter the units', 'err'); again = false; return; }
        if (!(Number(f.buy_px.value) > 0) && !(fund || SE.canPrice(fa))) { toast('Enter the price you paid', 'err'); again = false; return; } }
      if (countVis && f.count_monthly_investment.value === '') { el.querySelector('#af-count-e').hidden = false; el.querySelector('#af-count').scrollIntoView({ behavior: 'smooth', block: 'center' }); again = false; return; }
      const fd = formData(f);
      const d = { name: fd.name, category: cat.value, asset_type: ty, currency: fd.currency, account_id: DP.isDeposit({ asset_type: ty }) ? fd.bank : el.querySelector('#af-held').hidden ? '' : fd.account_id, geography: fd.geography, tags: fd.tags, notes: fd.notes,
        exclude_allocation: fd.exclude_allocation, emergency_fund: fd.emergency_fund, counterparty: fd.counterparty, expected_back: fd.expected_back,
        ticker: PX.linkKind(ty) ? fd.ticker : '', last_price: PX.linkKind(ty) && fd.last_price !== '' ? Number(fd.last_price) : '', price_at: PX.linkKind(ty) ? fd.price_at : '' };
      const num = v => v === '' || v == null ? '' : Number(v);
      d.units = el.querySelector('#af-units').hidden ? '' : num(fd.units); d.avg_price = el.querySelector('#af-units').hidden ? '' : num(fd.avg_price);
      d.bought_on = !el.querySelector('#af-rate').hidden ? (fd.inv_date || C.today()) : (fd.bought_on || C.today());
      d.interest_rate = ty === 'Loan Given' ? num(fd.loan_rate) : el.querySelector('#af-rate').hidden ? '' : num(fd.interest_rate);
      d.maturity_date = el.querySelector('#af-rate').hidden ? '' : fd.maturity_date;
      d.invested = num(fd.invested); d.current_value = num(fd.current_value);
      if (d.invested === '' && d.units && d.avg_price) d.invested = Math.round(d.units * d.avg_price * 100) / 100;
      if (d.current_value === '') d.current_value = d.invested || 0;
      if (d.invested === '') d.invested = d.current_value;
      d.count_monthly_investment = countVis ? fd.count_monthly_investment === '1' : false;
      const dd = { ...det };
      if (ty === 'Physical Gold / Silver' || ty === 'Digital (ETF / SGB / MF)') { dd.metal = fd.metal; if (fd.metal === 'Gold' && ty === 'Physical Gold / Silver') dd.purity = fd.purity; else delete dd.purity; }
      if (!el.querySelector('#af-rate').hidden) { dd.compounding = fd.compounding; dd.auto = !!fd.auto; }
      if (DP.isDeposit(d)) { const bad = DP.readForm(f, d, dd, existing); if (bad) { toast(bad, 'err'); again = false; return; } }
      if (split && !el.querySelector('#af-split-w').hidden) dd.alloc = split; else delete dd.alloc;
      if (fd.subclass) dd.subclass = fd.subclass.trim(); else delete dd.subclass;
      d.details = Object.keys(dd).length ? JSON.stringify(dd) : '';
      const paid = fd.paid_from;
      const ef = !!d.emergency_fund && d.emergency_fund !== 'false'; delete d.emergency_fund;   // applied through the shared emergency-fund rule
      let saved;
      if (existing) { S.update('Assets', existing.id, d); saved = existing.id; toast('Asset updated'); }
      else {
        const fxR = d.currency && d.currency !== 'INR' ? Number(fd.fx) || C.fxRate(d.currency) : '';
        if (first) {   // a real first buy through the same engine as Buy: that day's NAV / price, charges, FX, cash entry, note
          const row = S.add('Assets', { ...d, units: 0, avg_price: 0, invested: 0, current_value: 0, status: 'active', realized_gain: 0 }); saved = row.id;
          const fund = isFundT(), r = SE.place({ asset_id: row.id, kind: 'buy', date: d.bought_on || C.today(), amount: fund ? Number(fd.buy_amt) : 0, units: fund ? 0 : Number(fd.buy_units),
            account_id: paid || '', note: fd.buy_note || '', fx: fxR || 1, price: Number(fd.buy_px) || '', charges: chEd && Number(fd.buy_px) ? Number(fd.buy_ch) || 0 : '' });
          toast(r?.filled ? `Added · ${fmtUnits(r.trade?.units)} units at ${fund ? 'NAV ' : ''}${fmtNum(Number(r.trade?.price), 2, 4)}` : 'Added · the buy fills when that day\'s price is out');
          if (ef !== C.efCounts(saved)) C.setEmergency(saved, ef); close(); if (again) setTimeout(() => openAddPicker('asset'), 280); return;
        }
        const row = S.add('Assets', { ...d, status: 'active', realized_gain: 0 }); saved = row.id;
        if (dd.rd_plan) { DP.run(); toast('Recurring deposit added'); if (ef !== C.efCounts(saved)) C.setEmergency(saved, ef); close(); if (again) setTimeout(() => openAddPicker('asset'), 280); return; }
        const txId = paidFrom(paid, Number(d.invested), d.bought_on || C.today(), row, undefined, fxR || undefined)?.id || '';
        S.add('Trades', { asset_id: row.id, date: d.bought_on || C.today(), kind: 'buy', units: d.units || '', price: d.avg_price || '', amount: Number(d.invested) || 0, account_id: paid || '', note: 'Opening position', tx_id: txId, fx_rate: fxR });
        toast('Asset added successfully');
      }
      if (DP.isDeposit(d)) DP.run();
      if (ef !== C.efCounts(saved)) C.setEmergency(saved, ef);
      close();
      if (again) setTimeout(() => openAddPicker('asset'), 280);
    };
    el.querySelector('#del')?.addEventListener('click', async () => { if (await confirmBox('Delete this holding? Linked transactions stay.')) { S.remove('Assets', existing.id); S.all('Trades').filter(x => x.asset_id === existing.id).forEach(x => S.remove('Trades', x.id)); close(); toast('Deleted'); } });
  } });
}

/** Record a buy, sell or repayment.
 *  Holdings with a price feed (funds on AMFI, shares/ETFs on any exchange): the date picks that day's NAV / closing price;
 *  if it isn't published yet (today before it comes out, a weekend or holiday) the order is saved as "Processing" and
 *  fills on its own with that day's price, or the next one published. The NAV / price can always be typed in.
 *  Funds are bought by amount (units = (amount − stamp duty) ÷ NAV); shares by units × price; sells by units × NAV / price.
 *  Statutory charges are shown and can be changed. Holdings without a price (FD, property, money lent…) take just an amount. */
function tradeForm(a, kind) {
  const loan = a.asset_type === 'Loan Given', foreign = a.currency && a.currency !== 'INR';
  const fund = !loan && SE.isFund(a), priced = !loan && (fund || SE.canPrice(a) || Number(a.units) > 0 || UNIT_TYPES.has(a.asset_type));
  const byAmount = kind === 'buy' && (fund || CH.kindOf(a) === 'mf'), ck = loan ? null : CH.kindOf(a), sym = foreign ? a.currency + ' ' : '₹';
  const pxName = fund || CH.kindOf(a) === 'mf' ? 'NAV' : 'Price per unit', free = SE.unitsFree(a);
  const title = { buy: loan ? 'Lend more' : 'Buy', sell: loan ? 'Record repayment' : 'Sell' }[kind];
  const fmt = x => Number(x).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  let px = null, pxEdited = false, chEdited = false, looking = 0;
  sheet(title, `<form id="tf" class="form">
    <label>Date<input name="date" type="date" value="${C.today()}" max="${C.today()}"></label>
    ${!priced ? `<label>${kind === 'buy' ? (loan ? 'Amount lent' : 'Amount added') : loan ? 'Amount received' : 'Amount received'}${foreign ? ` (${esc(a.currency)})` : ''}<input name="amount" type="number" step="any" inputmode="decimal" placeholder="0" required></label>
      ${kind === 'sell' && !loan ? '<label class="check"><input type="checkbox" name="all"> Sold completely (move to past holdings)</label>' : ''}`
    : `${byAmount ? `<label>Amount${foreign ? ` (${esc(a.currency)})` : ''}<input name="amount" type="number" step="any" inputmode="decimal" placeholder="e.g. 5000" required></label>`
        : `<label><span class="row between" style="width:100%"><span>Units</span>${kind === 'sell' ? `<button type="button" class="link xs" data-all>All ${fmtUnits(free)}</button>` : ''}</span><input name="units" type="number" step="any" inputmode="decimal" placeholder="0" required></label>`}
      <label><span class="row between" style="width:100%"><span>${pxName}${foreign ? ` (${esc(a.currency)})` : ''}</span><span class="xs muted" id="px-src"></span></span><input name="price" type="number" step="any" inputmode="decimal" placeholder="Looking up…"></label>
      <div class="tf-sum" id="tf-sum"></div>`}
    ${ck && priced ? `<details class="tf-ch"><summary class="small">Charges &amp; taxes: <b id="ch-tot">₹0.00</b> <span class="xs muted">(tap to see or change)</span></summary>
      <div id="ch-items" class="xs muted" style="margin:.375rem 0"></div>
      <label class="amt-in"><span class="nowrap">Total ₹</span><input name="charges" inputmode="decimal" autocomplete="off" value="0" aria-label="Charges"></label></details>` : ''}
    ${foreign ? `<div class="fx-box"><div class="row between"><b class="small">Exchange rate</b><span class="xs muted" id="fx-src">on the trade date</span></div>
      <label class="amt-in" style="margin-top:.5rem"><span class="nowrap">1 ${esc(a.currency)} = ₹</span><input name="fx" inputmode="decimal" autocomplete="off" value="${C.fxRate(a.currency)}" aria-label="Exchange rate"></label></div>` : ''}
    <label>${kind === 'buy' ? 'Paid from' : 'Credited to'}<select name="acc">${options(C.activeAccounts().map(x => [x.id, x.name]), '', { blank: 'No bank account (holding only)' })}</select></label>
    <label>Note<input name="note" placeholder="Optional"></label>
    <div class="row gap" style="justify-content:flex-end;margin-top:.75rem"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn" id="tf-go">${esc(title)}</button></div></form>`, { sub: a.name, onMount(el, close) {
    const f = el.querySelector('#tf'), $ = q => el.querySelector(q);
    const price = () => Number(f.price?.value) || 0, fxv = () => foreign ? Number(f.fx?.value) || C.fxRate(a.currency) : 1;
    const calc = () => SE.quote(a, kind, { amount: Number(f.amount?.value) || 0, units: Number(f.units?.value) || 0, price: price() });
    const draw = () => {
      if (!priced) return;
      const q = calc(), p = price(), go = $('#tf-go');
      if (ck) { const items = q.items || []; if (!chEdited) f.charges.value = (q.charges || 0).toFixed(2);
        $('#ch-items').innerHTML = items.length ? items.map(([l, v]) => `<div class="row between"><span>${esc(l)}</span><span>₹${v.toFixed(2)}</span></div>`).join('') : 'No charges'; $('#ch-tot').textContent = '₹' + fmt(Number(f.charges.value) || 0); }
      const ch = ck ? Number(f.charges.value) || 0 : 0, lines = [];
      if (!p) lines.push(`<span class="amber">${looking ? `Looking up the ${pxName.toLowerCase()}…` : `<b>Processing:</b> the ${pxName === 'NAV' ? 'NAV' : 'closing price'} for ${f.date.value === C.today() ? 'today' : niceDate(f.date.value)} isn't published yet. It fills on its own with that day's ${pxName === 'NAV' ? 'NAV' : 'closing price'} (or the next one after a weekend or holiday). Or type it above.`}</span>`);
      else if (byAmount) { const amt = Number(f.amount.value) || 0; if (amt) lines.push(`<div class="row between"><span>Units</span><b>${SE.quote(a, kind, { amount: amt, price: p }).units.toFixed(3)}</b></div><div class="row between muted"><span>(₹${fmt(amt)} − ₹${fmt(ch)} stamp duty) ÷ ${sym}${p}</span></div>`); }
      else { const u = Number(f.units.value) || 0; if (u) { const gross = u * p; lines.push(`<div class="row between"><span>Value</span><b>${sym}${fmt(gross)}</b></div>`,
        `<div class="row between"><span>${kind === 'buy' ? 'You pay with charges' : 'You receive after charges'}</span><b>${sym}${fmt(kind === 'buy' ? gross + ch : gross - ch)}</b></div>`); if (kind === 'sell' && u > free + 1e-6) lines.push(`<span class="neg">You hold ${free} units${free < Number(a.units) ? ' (some are in pending sells)' : ''}.</span>`); } }
      if (foreign && fxv() !== 1) { const tot = byAmount ? Number(f.amount.value) || 0 : (Number(f.units?.value) || 0) * p; if (tot) lines.push(`<div class="row between muted"><span>In rupees</span><span>${inr(tot * fxv(), { full: true })}</span></div>`); }
      $('#tf-sum').innerHTML = lines.join('') || `<span class="muted">${byAmount ? 'Enter the amount.' : 'Enter the units.'}</span>`;
      go.textContent = p ? title : `${title} · processing`;
    };
    const look = async () => {
      if (!priced || pxEdited) return draw();
      const date = f.date.value, my = ++looking; px = null; f.price.value = ''; f.price.placeholder = 'Looking up…'; $('#px-src').textContent = ''; draw();
      try { px = await SE.priceOn(a, date); } catch { px = null; }
      if (my !== looking) return; looking = 0;
      if (px) { f.price.value = px.price; $('#px-src').textContent = px.date === date ? niceDate(px.date) : `${niceDate(date)} had none · ${niceDate(px.date)}'s`; }
      else if (!SE.canPrice(a) && Number(a.last_price)) { f.price.value = a.last_price; $('#px-src').textContent = 'last price · change it'; }
      else { $('#px-src').textContent = PX.navConflict(String(a.ticker).split(':')[1], date) ? 'old sources disagree' : fund || SE.canPrice(a) ? 'not published yet' : 'type it'; f.price.placeholder = fund || SE.canPrice(a) ? 'Optional: type it to fill now' : 'Enter the price'; }
      draw();
    };
    // Foreign holdings: the rate on the trade date (editable).
    let fxEdited = false;
    const fxLoad = async () => { if (!foreign || fxEdited) return; const src = $('#fx-src'); src.textContent = 'Looking up…';
      try { const v = await PX.fxOn(a.currency, f.date.value); if (!fxEdited) { f.fx.value = Math.round(v * 100) / 100; src.textContent = f.date.value >= C.today() ? 'today · live' : `on ${niceDate(f.date.value)}`; draw(); } }
      catch { src.textContent = 'today\'s rate'; } };
    f.date.addEventListener('change', () => { pxEdited = false; look(); fxLoad(); });
    f.price?.addEventListener('input', () => { pxEdited = !!f.price.value; $('#px-src').textContent = pxEdited ? 'your price' : ''; draw(); });
    f.charges?.addEventListener('input', () => { chEdited = true; $('#ch-tot').textContent = '₹' + fmt(Number(f.charges.value) || 0); draw(); });
    f.fx?.addEventListener('input', () => { fxEdited = true; $('#fx-src').textContent = 'your rate'; draw(); });
    f.addEventListener('input', e => { if (['units', 'amount'].includes(e.target.name)) draw(); });
    el.querySelector('[data-all]')?.addEventListener('click', () => { f.units.value = free; draw(); });
    look(); fxLoad();
    f.onsubmit = e => {
      e.preventDefault();
      const date = f.date.value || C.today(), acc = f.acc.value, note = f.note.value.trim(), fx = fxv();
      if (!priced) {   // amount-only holdings (FD, gold, money lent…)
        const amt = Number(f.amount.value); if (!(amt > 0)) return toast('Enter an amount', 'err');
        const inv = Number(a.invested) || 0, cur = Number(a.current_value) || 0, trade = { asset_id: a.id, date, kind, account_id: acc, note, amount: amt, fx_rate: foreign ? fx : '' };
        let patch;
        if (kind === 'buy') { patch = { invested: inv + amt, current_value: cur + amt }; trade.tx_id = paidFrom(acc, amt, date, a, loan ? `Lent more: ${a.name}` : `Added to ${a.name}`, fx)?.id || ''; }
        else if (loan) { const left = Math.max(0, cur - amt); patch = { current_value: left, status: left > 0 ? 'active' : 'closed' }; trade.tx_id = creditTo(acc, amt, date, a, `Repayment: ${a.name}`, fx)?.id || ''; trade.kind = 'repay'; }
        else { const all = f.all?.checked || amt >= cur, cost = all ? inv : inv * amt / (cur || 1);
          patch = all ? { current_value: 0, realized_gain: (Number(a.realized_gain) || 0) + amt - inv, status: 'closed' } : { current_value: Math.max(0, cur - amt), invested: Math.max(0, inv - cost) };
          Object.assign(trade, { cost, gain: amt - cost }); trade.tx_id = creditTo(acc, amt, date, a, `Sold ${a.name}`, fx)?.id || ''; }
        S.update('Assets', a.id, patch); S.add('Trades', trade); toast(`${title} recorded`); return close();
      }
      const amount = Number(f.amount?.value) || 0, units = Number(f.units?.value) || 0, p = price();
      if (byAmount ? !(amount > 0) : !(units > 0)) return toast(byAmount ? 'Enter the amount' : 'Enter the units', 'err');
      if (kind === 'sell' && units > free + 1e-6) return toast(`You can sell up to ${free} units`, 'err');
      if (!p && !(fund || SE.canPrice(a))) return toast(`Enter the ${pxName.toLowerCase()}`, 'err');
      // charges you typed replace the worked-out ones
      const r = SE.place({ asset_id: a.id, kind, date, amount, units, account_id: acc, note, fx, price: p || '', charges: ck && chEdited && p ? Number(f.charges.value) || 0 : '' });
      toast(r?.filled ? `${title}: ${r.trade ? Number(r.trade.units).toFixed(3) + ' units' : 'saved'}` : `${title} order saved · processing until the ${pxName === 'NAV' ? 'NAV' : 'price'} is out`);
      close();
    };
  } });
}
/** Pending orders on a holding: shown on its page with Enter NAV / Cancel. */
function ordersCard(a) {
  const list = SE.pending(a.id); if (!list.length) return '';
  const fund = SE.isFund(a);
  return `<section class="card"><p class="label" style="margin-bottom:.25rem">Processing</p><p class="xs muted" style="margin:0 0 .25rem">Waiting for the ${fund ? 'NAV' : 'closing price'} of the order date. They fill on their own, usually the next morning.</p>
    ${list.map(o => `<div class="ord-row"><div class="grow"><span class="cat-chip ${o.kind === 'sell' ? 'neg' : 'pos'}">${o.kind === 'sell' ? 'Sell' : 'Buy'}</span> <span class="chip-proc">Processing</span>
      <div class="xs muted" style="margin-top:.25rem">${niceDate(o.date)} · ${Number(o.amount) ? inr(o.amount, { full: true }) : fmtUnits(o.units) + ' units'}${String(o.source || '').startsWith('rec:') ? ' · SIP' : ''}</div>${fund ? `<div class="xs amber" style="margin-top:.125rem">${PX.navConflict(String(a.ticker).split(':')[1], o.date) ? 'The two old NAV sources disagree. Enter the NAV yourself.' : SE.navWait(o.date).text}</div>` : ''}</div>
      <button class="btn small ghost" data-ofill="${o.id}">Enter ${fund ? 'NAV' : 'price'}</button><button class="icon-btn" data-ocancel="${o.id}" aria-label="Cancel order">${icon('x', 'icon-svg i14')}</button></div>`).join('')}</section>`;
}
async function deleteTrade(tr) {
  const a = S.get('Assets', tr.asset_id); if (!a || !(await confirmBox(`Delete this trade? The holding is adjusted back${tr.tx_id ? ' and its cash entry is removed' : ''}.`))) return false;
  const u = Number(tr.units) || 0, amt = Number(tr.amount) || 0, units = Number(a.units) || 0, inv = Number(a.invested) || 0;
  let patch = {};
  if (tr.kind === 'buy') { const nu = Math.max(0, units - u), ni = Math.max(0, inv - C.tradeValue(tr)); patch = u ? { units: nu, invested: ni, avg_price: nu ? ni / nu : 0, current_value: Number(a.last_price) ? nu * a.last_price : Math.max(0, a.current_value - amt) } : { invested: ni, current_value: Math.max(0, a.current_value - amt) }; }
  else if (tr.kind === 'sell' && !u && a.status === 'closed') { patch = { status: 'active', current_value: inv, realized_gain: (Number(a.realized_gain) || 0) - (Number(tr.gain) || 0) };
    if (DP.isDeposit(a)) patch.details = JSON.stringify({ ...C.assetDetails(a), on_maturity: 'ask' }); }   // don't let it pay itself out again straight away
  else if (tr.kind === 'sell') { const nu = units + u, ni = inv + (Number(tr.cost) || 0); patch = { units: u ? nu : a.units, invested: ni, avg_price: nu ? ni / nu : a.avg_price, current_value: Number(a.current_value) + amt, realized_gain: (Number(a.realized_gain) || 0) - (Number(tr.gain) || 0), status: 'active' }; }
  else if (tr.kind === 'repay') patch = { current_value: Number(a.current_value) + amt, status: 'active' };
  else if (tr.kind === 'dividend') patch = { realized_gain: (Number(a.realized_gain) || 0) - amt };
  if (tr.tx_id && S.get('Transactions', tr.tx_id)) S.remove('Transactions', tr.tx_id);
  if (Object.keys(patch).length) S.update('Assets', a.id, patch);
  S.remove('Trades', tr.id); toast('Trade deleted'); return true;
}

export function openAssetDetail(id) { nav(`#/wealth/asset/${encodeURIComponent(id)}`); }

/** Full-page holding view: value, units, Buy / Sell / Dividend, details and the complete trade history. */
export function renderAssetPage(root, id) {
  const a = S.get('Assets', id); if (!a) { root.innerHTML = '<a class="back-link" href="#/wealth">← Assets</a><section class="card center" style="margin-top:1rem"><p class="muted">This holding no longer exists.</p></section>'; return; }
  const v = C.assetValue(a), inv = C.assetInvested(a), g = v - inv, loan = a.asset_type === 'Loan Given';
  // Today's price per unit: the live price when linked, otherwise value ÷ units.
  const pxNow = Number(a.last_price) || (Number(a.units) > 0 ? v / Number(a.units) / (C.fxRate(a.currency) || 1) : 0);
  const foreignA = a.currency && a.currency !== 'INR';
  // Returns like your sheets: XIRR on every holding; for foreign holdings the rupee view — average vs current exchange rate,
  // and how much of the gain came from the stock vs from the rupee moving.
  const trs = S.all('Trades').filter(t => t.asset_id === a.id), fxNow = C.fxRate(a.currency || 'INR');
  const ret = R.ofAsset(a), retL = foreignA ? R.ofAsset(a, { local: true }) : null;
  let fxCard = '';
  if (foreignA && Number(a.units) > 0) {
    const buys = trs.filter(t => t.kind === 'buy'), usd = buys.reduce((s2, t) => s2 + (Number(t.amount) || 0), 0), inrPaid = buys.reduce((s2, t) => s2 + (Number(t.amount) || 0) * (Number(t.fx_rate) || fxNow), 0);
    const avgFx = C.avgFx(a), invF = Number(a.invested) || 0, valF = Number(a.current_value) || 0, invI = invF * avgFx, valI = valF * fxNow;
    const stockGain = (valF - invF) * fxNow, fxGain = invF * (fxNow - avgFx), c = a.currency, f2 = x => `${c} ${Number(x).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
    const pv = x => privacy.hidden ? '••••' : x, sg = x => `${x >= 0 ? '+' : '−'}${inr(Math.abs(x), { full: true })}`;
    fxCard = `<section class="card"><p class="label" style="margin-bottom:.75rem">In rupees · ${esc(c)} → INR</p><div class="det-grid">
      <div><span class="micro">Invested</span><p>${pv(f2(invF))}<span class="xs muted" style="display:block">${inr(invI, { full: true })}</span></p></div>
      <div><span class="micro">Value now</span><p>${pv(f2(valF))}<span class="xs muted" style="display:block">${inr(valI, { full: true })}</span></p></div>
      <div><span class="micro">Avg exchange rate</span><p>₹${avgFx.toFixed(2)}</p></div><div><span class="micro">Current exchange rate</span><p>₹${fxNow.toFixed(2)} <span class="xs ${fxNow >= avgFx ? 'pos' : 'neg'}">${fxNow >= avgFx ? '▲' : '▼'} ${pct(Math.abs(fxNow / avgFx - 1), 1)}</span></p></div>
      <div><span class="micro">Gain from the ${/etf|fund/i.test(a.asset_type) ? 'fund' : 'stock'}</span><p class="${stockGain >= 0 ? 'pos' : 'neg'}">${sg(stockGain)}</p></div>
      <div><span class="micro">Gain from the ${esc(c)} rate</span><p class="${fxGain >= 0 ? 'pos' : 'neg'}">${sg(fxGain)}</p></div></div>
      <p class="xs muted" style="margin:.625rem 0 0">Each trade's rate is the one on its date (set when you record it, editable). Trades without one use today's rate.</p></section>`;
  }
  const pxLabel = PX.MF_TYPES.has(a.asset_type) || /fund|nps/i.test(a.asset_type) ? 'Current NAV' : 'Current price';
  const priv = x => privacy.hidden ? '••••' : `${a.currency && a.currency !== 'INR' ? a.currency + ' ' : '₹'}${fmtNum(x, 2, Math.abs(x) >= 1 ? 4 : 6)}`;
  const repaid = loan && inv ? 1 - v / inv : 0, cur = a.currency && a.currency !== 'INR' ? a.currency + ' ' : '₹';
  ensureHistory(a);
  const own = S.all('Trades').filter(t => t.asset_id === a.id);
  const divs = S.all('Transactions').filter(t => t.type === 'Income' && t.category === 'Dividend' && (t.tags || '').includes(`asset:${a.id}`) && !own.some(o => o.tx_id === t.id)).map(t => ({ id: t.id, tx: true, date: t.date, kind: 'dividend', amount: t.amount, note: t.description }));
  const trades = [...own, ...divs].sort((x, y) => (y.date + (y.created_at || '')).localeCompare(x.date + (x.created_at || '')));
  const tradable = UNIT_TYPES.has(a.asset_type) || a.asset_type === 'Physical Gold / Silver' || a.asset_type === 'Loan Given' || Number(a.units) > 0;   // FinBoom shows Buy/Sell and Trades only for these
  const det0 = C.assetDetails(a);
  const days = a.maturity_date ? Math.round((new Date(a.maturity_date) - new Date(C.today())) / 864e5) : null;
  const det = [['Product type', a.asset_type], ['Sub-class', det0.subclass || ''], ['Instrument code', a.ticker ? a.ticker.replace(/^(AMFI|CG):/, '') : ''], ['Currency', a.currency || 'INR'],
    ['Purchase price', Number(a.avg_price) ? cur + fmtNum(a.avg_price, 2, 4) : ''], ['Purchase date', a.bought_on ? niceDate(a.bought_on) : ''],
    ['Interest rate', a.interest_rate ? a.interest_rate + '%' : ''], ['Compounding', RATED.has(a.asset_type) && !DP.isDeposit(a) && a.interest_rate ? det0.compounding || 'Quarterly' : ''], ['Metal', det0.metal ? det0.metal + (det0.purity ? ' · ' + det0.purity : '') : ''], ['Matures on', a.maturity_date ? `${niceDate(a.maturity_date)}${days > 0 ? ` · in ${days} days` : ' · matured'}` : ''],
    ...DP.detailRows(a), ['Owed by', a.counterparty], ['Geography', a.geography], ['Price source', a.ticker ? PX.sourceLabel(a.ticker) : ''], [DP.isDeposit(a) ? 'Bank account' : 'Held in', S.get('Accounts', DP.isDeposit(a) ? DP.bankOf(a) : a.account_id)?.name]].filter(([, x]) => x);
  // Something you no longer hold tells its whole story instead of a ₹0 value.
  if (a.status === 'closed') root.innerHTML = CL.completedPage(a, trades, det.filter(([k]) => !['Purchase date', 'Interest rate', 'Matures on', 'At maturity', 'On maturity', 'Comes back to', 'Price source', 'Purchase price', 'Bank account', 'Interest paid'].includes(k))
    .concat(a.maturity_date ? [['Maturity date', niceDate(a.maturity_date)]] : []));
  else root.innerHTML = `
    <div class="pg-head" style="margin-bottom:.75rem"><div style="min-width:0"><h1>${esc(a.name)}</h1><p class="page-sub">${esc(a.asset_type)}</p></div>
      <div class="pg-act"><button class="hbtn plain" data-t="back" aria-label="Back">${lucide('arrow-left', 'icon-svg i16')}</button><button class="hbtn" data-t="edit" aria-label="Edit">${icon('pencil', 'icon-svg i16')}</button><button class="hbtn plain" data-t="kebab" aria-label="More">${icon('more', 'icon-svg i16')}</button></div></div>
    <section class="card"><div class="row between start"><div><span class="type-tag" style="background:color-mix(in srgb, ${CLASS_COLORS[a.category] || '#999'} 14%, var(--card));color:${CLASS_COLORS[a.category] || 'var(--muted)'}">${esc(a.category)}</span>
        <p class="big" style="font-size:1.875rem;margin:.5rem 0 .25rem">${inr(v, { full: true })}</p>
        <p class="small ${loan ? 'muted' : g >= 0 ? 'pos' : 'neg'}">${loan ? `${pct(repaid)} repaid` : `${icon(g >= 0 ? 'trendup' : 'trenddown', 'icon-svg i14')} ${inr(g, { sign: true, full: true })} (${inv ? (g >= 0 ? '+' : '') + pct(g / inv, 1) : '0%'})`}</p>
        ${loan ? '' : `<button class="ret-line" data-t="ret">${ret.rate != null ? `${R.tag(ret)}${retL?.rate != null ? `<span class="xs muted">in ${esc(a.currency)} ${R.fmt(retL)}</span>` : ''}` : `<span class="xs muted">${esc(R.whyNot(a) || 'Return shows after your first dated buy')}</span>`}${icon('chevr', 'icon-svg i12 muted')}</button>`}</div>
      <div style="text-align:right"><span class="label">${loan ? 'Lent' : 'Invested'}</span><p style="font-weight:600;margin-top:.25rem">${inr(inv, { full: true })}</p>
        ${pxNow && !(Number(a.units) > 0) ? `<span class="label" style="display:block;margin-top:.625rem">${pxLabel}</span><p style="font-weight:600;margin-top:.25rem">${priv(pxNow)}</p>` : ''}</div></div>
      ${Number(a.units) ? `<div class="grid3" style="margin-top:1rem;padding-top:.875rem;border-top:1px solid var(--line)"><div><span class="label">Units</span><p style="font-weight:500">${fmtUnits(a.units)}</p></div>
        <div><span class="label">Avg cost</span><p style="font-weight:500">${priv(Number(a.avg_price) || 0)}</p></div>
        <div><span class="label">${pxLabel}</span><p style="font-weight:500">${pxNow ? `${priv(pxNow)}${Number(a.avg_price) ? `<span class="xs ${pxNow >= a.avg_price ? 'pos' : 'neg'}" style="display:block">${pxNow >= a.avg_price ? '▲' : '▼'} ${pct(Math.abs(pxNow / a.avg_price - 1), 1)} vs cost</span>` : ''}` : '—'}</p></div></div>` : ''}
      ${PX.linkKind(a.asset_type) && Number(a.units) > 0 || a.ticker ? `<div class="px-bar"><span class="px-src">${a.ticker ? `${icon('check', 'icon-svg i12')} ${esc(PX.priceLabel(a))}${Number(a.last_price) ? ` · ${esc(a.price_at ? niceDate(a.price_at) : 'today')}` : ' · not fetched yet'}` : `${icon('alert', 'icon-svg i12')} No live price linked — showing your last trade price`}</span>
        <button class="btn small px-btn" data-t="${a.ticker ? 'refresh' : 'link'}">${lucide(a.ticker ? 'refresh-cw' : 'link', 'icon-svg i14')} ${a.ticker ? 'Refresh price' : 'Find live price'}</button></div>`
        : ['Bank FD', 'Corporate FD', 'Recurring Deposit'].includes(a.asset_type) && a.interest_rate ? '<p class="xs muted" style="margin-top:.5rem">Worked out from the interest rate and dates. Updated daily.</p>' : ''}
      ${DP.actions(a)}
      ${a.status !== 'closed' && tradable ? `<div class="row gap" style="margin-top:1rem"><button class="btn small grow" data-t="buy">${icon('plus', 'icon-svg i14')} ${loan ? 'Lend more' : 'Buy'}</button><button class="btn small ghost grow" data-t="sell">${loan ? 'Repayment' : 'Sell'}</button>
        ${loan ? '' : '<button class="btn small ghost grow" data-t="dividend">Dividend</button>'}</div>` : ''}</section>
    ${ordersCard(a)}
    ${fxCard}
    <section class="card"><p class="label" style="margin-bottom:.75rem">Details</p><div class="det-grid">${det.map(([k, x]) => `<div><span class="micro">${esc(k)}</span><p>${esc(x)}</p></div>`).join('')}${a.notes ? `<div class="det-note"><span class="micro">Notes</span><p>${esc(a.notes)}</p></div>` : ''}</div></section>
    ${!tradable && !trades.some(t => t.note !== 'Opening position') ? '' : `<section class="card p0"><p class="label" style="padding:1rem 1rem .25rem">Trades</p>${trades.map(t => `<div class="tx-row ${t.tx ? '' : 'tap'}" ${t.tx ? '' : `data-trow="${t.id}"`}><div class="grow"><span class="cat-chip ${t.kind === 'sell' || t.kind === 'repay' || t.kind === 'dividend' ? 'g' : 'b'}">${esc(t.kind.toUpperCase())}</span> <span class="xs muted">${new Date(t.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }).toUpperCase()}</span>${t.note === 'Opening position' ? ' <span class="xs muted">· first purchase</span>' : ''}
        <div class="xs muted" style="margin-top:.25rem">${[Number(t.units) ? `${fmtUnits(t.units)} × ${priv(Number(t.price))}` : '', foreignA && Number(t.fx_rate) ? `₹${Number(t.fx_rate).toFixed(2)}/${esc(a.currency)}` : '', t.note && t.note !== 'Opening position' ? esc(t.note) : '', t.account_id && S.get('Accounts', t.account_id) ? esc(S.get('Accounts', t.account_id).name) : '', Number(t.gain) ? `<span class="${t.gain >= 0 ? 'pos' : 'neg'}">${inr(t.gain, { sign: true })} realised</span>` : '', t.kind === 'buy' && Number(t.units) && pxNow && !privacy.hidden ? (() => { const pl = Math.round((Number(t.units) * pxNow - C.tradeValue(t)) * 100) / 100; return `<span class="${pl >= 0 ? 'pos' : 'neg'}" data-tip="These units at today's price minus what you paid">${pl >= 0 ? '+' : '−'}${foreignA ? `${esc(a.currency)} ${Math.abs(pl).toLocaleString('en-IN', { maximumFractionDigits: 2 })}` : inr(Math.abs(pl))} P&amp;L</span>`; })() : ''].filter(Boolean).join(' · ')}</div></div>
        <span style="text-align:right"><b>${foreignA ? priv(C.tradeValue(t)) : privacy.hidden ? '••••' : '₹' + fmtNum(C.tradeValue(t), Number.isInteger(C.tradeValue(t)) ? 0 : 2, 2)}</b>${foreignA && !privacy.hidden ? `<span class="xs muted" style="display:block">${inr(C.tradeValue(t) * (Number(t.fx_rate) || C.fxRate(a.currency)), { full: true })}</span>` : ''}${Number(t.charges) > 0 && (t.kind === 'buy' || t.kind === 'sell') && !privacy.hidden ? `<span class="xs muted" style="display:block">${t.kind === 'buy' ? '+' : '−'} ${foreignA ? Number(t.charges).toLocaleString('en-IN', { maximumFractionDigits: 2 }) : inr(Number(t.charges), { full: true })} charges</span>` : ''}</span>${t.tx ? '' : `<button class="icon-btn" data-trade="${t.id}" aria-label="Trade actions">${icon('more')}</button>`}</div>`).join('') || '<p class="xs muted" style="padding:0 1rem 1rem">No trades yet.</p>'}</section>`}
`;
  root.onclick = async e => {
    const of = e.target.closest('[data-ofill]')?.dataset.ofill, oc = e.target.closest('[data-ocancel]')?.dataset.ocancel;
    if (oc) { if (await confirmBox('Cancel this order? Its bank entry is removed too.', 'Cancel order')) { SE.cancel(oc); toast('Order cancelled'); } return; }
    if (of) return sheet(`Enter the ${SE.isFund(a) ? 'NAV' : 'price'}`, `<form class="form" id="ofm"><p class="small muted" style="margin-top:0">For the order of ${niceDate(S.get('Orders', of).date)}. Use the ${SE.isFund(a) ? 'NAV on your fund statement' : 'price on your contract note'}.</p>
      <label>${SE.isFund(a) ? 'NAV' : 'Price'}<input name="p" type="number" step="any" inputmode="decimal" required></label><div class="row gap"><button type="button" class="btn ghost grow" data-close>Cancel</button><button class="btn grow">Fill order</button></div></form>`,
      { center: true, onMount(mm, close) { mm.querySelector('#ofm').onsubmit = ev => { ev.preventDefault(); const t = SE.fillManual(of, ev.target.p.value); close(); toast(t ? `Filled: ${Number(t.units).toFixed(3)} units` : 'Could not fill this order', t ? '' : 'err'); }; } });
    const tro = e.target.closest('[data-trow]'); if (tro && !e.target.closest('[data-trade]')) return tradeDetail(a, S.get('Trades', tro.dataset.trow));
    const tr = e.target.closest('[data-trade]')?.dataset.trade;
    if (tr) return menu(e.target.closest('[data-trade]'), [{ label: 'Edit', icon: icon('pencil'), onClick: () => editTrade(S.get('Trades', tr)) }, { label: 'Delete', icon: icon('x'), danger: true, onClick: () => deleteTrade(S.get('Trades', tr)) }]);
    const tb = e.target.closest('[data-t]'), t = tb?.dataset.t; if (!t) return;
    if (t === 'back') { goBack('#/wealth'); return; }
    if (t === 'ret') return RU.assetSheet(a, () => renderAssetPage(root, id));
    if (t === 'kebab') return menu(tb, [{ label: 'Delete', icon: icon('x'), danger: true, onClick: async () => { if (await confirmBox(`Delete ${a.name}? Its trades go too; linked transactions stay.`)) { S.all('Trades').filter(x => x.asset_id === id).forEach(x => S.remove('Trades', x.id)); S.remove('Assets', id); goBack('#/wealth'); toast('Deleted'); } } }]);
    if (t === 'link') { tb.disabled = true; tb.textContent = 'Searching…'; try { const l = await PX.findLink(a); if (!l) { toast('No match found — edit the holding and search for it', 'err'); return openAssetForm(a); } S.update('Assets', a.id, l); const q = await PX.refreshOne(S.get('Assets', a.id)); toast(`Live price linked: ${priv(q.price)}`); } catch (err) { tb.disabled = false; tb.textContent = 'Find live price'; toast(err.message, 'err'); } return; }
    if (t === 'refresh') { tb.disabled = true; tb.innerHTML = `${lucide('refresh-cw', 'icon-svg i14 spin-ic')} Refreshing…`;
      try { const q = await PX.refreshOne(a); toast(`${a.name.length > 24 ? a.name.slice(0, 24) + '…' : a.name}: ${priv(q.price)}`); } catch (err) { toast(err.message, 'err'); tb.disabled = false; tb.innerHTML = `${lucide('refresh-cw', 'icon-svg i14')} Refresh price`; } return; }
    if (t === 'edit') return openAssetForm(a);
    if (t === 'dividend') return dividendForm(a);
    tradeForm(a, t);
  };
}

/** Older holdings have no trade rows: add the first purchase (and any buys logged as tagged transactions) so the history is complete. */
function ensureHistory(a) {
  // Repair: an earlier tradebook import could leave a 0-unit "opening position" at an absurd price.
  S.all('Trades').filter(t => t.asset_id === a.id && t.note === 'Opening position' && !(Number(t.units) > 1e-6) && (Number(t.price) > 1e6 || !(Number(t.amount) >= 0.01))).forEach(t => S.remove('Trades', t.id));
  // A closed amount-only holding keeps its `invested` figure; counting it again added a second "first purchase".
  if (a.status === 'closed' && !Number(a.units)) {
    const ts = S.all('Trades').filter(t => t.asset_id === a.id), outs = ts.filter(t => t.kind === 'sell'), open = ts.find(t => t.note === 'Opening position' && !Number(t.units));
    const extra = open && outs.length && outs.every(t => Number(t.cost) > 0) ? ts.filter(t => t.kind === 'buy').reduce((s, t) => s + (Number(t.amount) || 0), 0) - outs.reduce((s, t) => s + Number(t.cost), 0) : 0;
    if (extra > 0.5) { const left = Math.round(((Number(open.amount) || 0) - extra) * 100) / 100; if (left > 0.5) S.update('Trades', open.id, { amount: left }); else S.remove('Trades', open.id); }
  }
  if (ensureHistory.done.has(a.id)) return; ensureHistory.done.add(a.id);
  const own = S.all('Trades').filter(t => t.asset_id === a.id);
  const linked = new Set(S.all('Trades').map(t => t.tx_id).filter(Boolean));
  if (!own.length) for (const t of S.all('Transactions').filter(t => (t.tags || '').includes(`asset:${a.id}`) && !linked.has(t.id) && !(t.type === 'Income' && t.category === 'Dividend'))) {
    S.add('Trades', { asset_id: a.id, date: t.date, kind: t.type === 'Income' ? 'sell' : 'buy', units: '', price: '', amount: Number(t.amount) || 0, account_id: t.account_id || '', note: t.description || '', tx_id: t.id });
  }
  if (own.some(t => t.note === 'Opening position')) return;
  const all = S.all('Trades').filter(t => t.asset_id === a.id);
  const bu = all.filter(t => t.kind === 'buy'), se = all.filter(t => t.kind === 'sell');
  const units0 = (Number(a.units) || 0) - bu.reduce((s, t) => s + (Number(t.units) || 0), 0) + se.reduce((s, t) => s + (Number(t.units) || 0), 0);
  const held = a.status === 'closed' && !Number(a.units) ? 0 : Number(a.invested) || 0;
  const amt0 = held - bu.reduce((s, t) => s + (Number(t.amount) || 0), 0) + se.reduce((s, t) => s + (Number(t.cost) || Number(t.amount) || 0), 0);
  // Rounding dust between the holding and its trades (fractional US shares, paise) is not a missing purchase.
  const scale = Math.max(1, Number(a.units) || 0) , invScale = Math.max(1, Number(a.invested) || 0);
  if (!(units0 > 1e-4 * scale) && !(amt0 > Math.max(0.01, 0.001 * invScale))) return;
  const first = [...all].sort((x, y) => x.date.localeCompare(y.date))[0];
  let date = a.bought_on || (a.created_at || C.today()).slice(0, 10); if (first && first.date < date) date = first.date;
  S.add('Trades', { asset_id: a.id, date, kind: 'buy', units: units0 > 0 ? Math.round(units0 * 1e9) / 1e9 : '', price: units0 > 0 && amt0 > 0 ? amt0 / units0 : '', amount: Math.max(0, Math.round(amt0 * 100) / 100), account_id: '', note: 'Opening position' });
}
ensureHistory.done = new Set();

/** Everything about one trade: what you paid, what it's worth today, how long you've held it, tax status, how it compares. */
export function tradeDetail(a, tr) {
  if (!tr) return;
  const cur = a.currency && a.currency !== 'INR' ? a.currency + ' ' : '₹', fund = /fund|nps|ulip/i.test(a.asset_type || '');
  const money = v => (privacy.hidden ? '••••' : cur + fmtNum(v, 0, 2));
  const price = v => privacy.hidden ? '••••' : cur + fmtNum(v, 2, Math.abs(v) >= 1 ? 4 : 6);   // NAVs and prices exactly as published (274.5596), never rounded to 2 places
  const niceDate = d => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  const nowPx = Number(a.last_price) || (Number(a.units) ? Number(a.current_value) / Number(a.units) : 0);
  const days = d => Math.max(0, Math.round((new Date(C.today()) - new Date(d)) / 864e5));
  const span = n => { const y = Math.floor(n / 365), m = Math.floor((n % 365) / 30.4); return n < 31 ? `${n} day${n === 1 ? '' : 's'}` : [y && `${y} year${y > 1 ? 's' : ''}`, m && `${m} month${m > 1 ? 's' : ''}`].filter(Boolean).join(' '); };
  // FIFO lots: which units of each buy are still held, and which buys each sale came from.
  const all = S.all('Trades').filter(t => t.asset_id === a.id && (t.kind === 'buy' || t.kind === 'sell')).sort((x, y) => (x.date + (x.kind === 'buy' ? 0 : 1)).localeCompare(y.date + (y.kind === 'buy' ? 0 : 1)));
  const lots = [], soldFrom = {};
  for (const t of all) { const q = Number(t.units) || 0;
    if (t.kind === 'buy') lots.push({ id: t.id, date: t.date, left: q, price: Number(t.price) || (q ? Number(t.amount) / q : 0) });
    else { let need = q; soldFrom[t.id] = []; for (const l of lots) { if (need <= 0) break; const take = Math.min(l.left, need); if (take > 0) { l.left -= take; need -= take; soldFrom[t.id].push({ ...l, take }); } } } }
  const lot = lots.find(l => l.id === tr.id);
  const eqLike = a.category === 'Equity' || /etf|gold|silver|sgb/i.test(a.asset_type || '');
  const ltDays = eqLike ? 365 : 730, debtSlab = /debt mutual|liquid fund/i.test(a.asset_type || '') && tr.date >= '2023-04-01';
  const taxLine = (d0, d1 = C.today()) => { if (debtSlab) return ['Taxed at your slab rate', 'Debt funds bought after 1 Apr 2023 have no long-term benefit.'];
    const held = Math.round((new Date(d1) - new Date(d0)) / 864e5), lt = new Date(d0); lt.setDate(lt.getDate() + ltDays + 1);
    return held > ltDays ? ['Long-term', `Held over ${eqLike ? '12' : '24'} months — long-term capital gains rate.`] : ['Short-term', `${d1 === C.today() ? 'Turns long-term' : 'Would have turned long-term'} on ${niceDate(lt.toISOString().slice(0, 10))}${d1 === C.today() ? ` · in ${Math.round((lt - new Date(C.today())) / 864e5)} days` : ''}.`]; };
  const row = (k, v, cls = '') => v === '' || v == null ? '' : `<div><span class="micro">${esc(k)}</span><p class="${cls}">${v}</p></div>`;
  const q = Number(tr.units) || 0, p = Number(tr.price) || (q ? Number(tr.amount) / q : 0), amt = Number(tr.amount) || q * p, d = days(tr.date);
  const val = C.tradeValue({ ...tr, amount: amt }), acc = S.get('Accounts', tr.account_id)?.name;   // val: units × NAV / price · amt: what left / reached your bank
  const charges = Number(tr.charges) > 0 ? Number(tr.charges) : q && p && Math.abs(amt - q * p) > 0.5 ? Math.abs(amt - q * p) : 0;
  let body = '';
  if (tr.kind === 'buy') {
    const left = lot ? lot.left : q, valNow = Math.round(left * nowPx * 100) / 100, gain = Math.round((valNow - (q ? val * left / q : left * p)) * 100) / 100, gPct = p ? nowPx / p - 1 : 0;
    const rc = R.cfg(), yearly = rc.short === 'annual' ? d >= 7 : rc.short === 'auto' && d >= 365, cagr = yearly && p && nowPx ? Math.pow(nowPx / p, 365 / d) - 1 : null, avg = Number(a.avg_price) || 0, [tl, td] = taxLine(tr.date);
    const lo = Math.min(p, nowPx, avg || p) * .97, hi = Math.max(p, nowPx, avg || p) * 1.03, pos = v => ((v - lo) / (hi - lo || 1) * 100).toFixed(1);
    body = `<div class="td-hero"><span class="cat-chip b">BUY</span><p class="big" style="font-size:1.625rem;margin:.375rem 0 .125rem">${money(val)}</p>
        <p class="small muted">${fmtUnits(q)} units × ${price(p)} · ${niceDate(tr.date)}</p></div>
      ${nowPx ? `<section class="td-card"><p class="label">Today</p><div class="det-grid">
        ${row(a.ticker ? (fund ? 'Current NAV' : 'Current price') : 'Last known price', `${price(nowPx)} <span class="xs ${gPct >= 0 ? 'pos' : 'neg'}">${gPct >= 0 ? '▲' : '▼'} ${pct(Math.abs(gPct), 1)}</span>`)}
        ${row('Value of these units', money(valNow))}
        ${row(gain >= 0 ? 'Gain on this buy' : 'Loss on this buy', `${gain >= 0 ? '+' : '−'}${money(Math.abs(gain)).replace(/^-/, '')}`, gain >= 0 ? 'pos' : 'neg')}
        ${a.ticker ? '' : '<p class="xs amber" style="grid-column:1/-1;margin:0">Not linked to a live price yet — tap “Find live price” on the holding.</p>'}
        ${cagr != null ? row('Yearly return (CAGR)', `${cagr >= 0 ? '+' : ''}${pct(cagr, 1)}`, cagr >= 0 ? 'pos' : 'neg') : row(d < 365 ? `Return so far · ${Math.round(d)} days` : 'Return so far', p && nowPx ? `${nowPx >= p ? '+' : ''}${pct(nowPx / p - 1, 1)}` : '—', nowPx >= p ? 'pos' : 'neg')}</div>
        <div class="td-scale"><div class="td-track"><span class="td-m buy" style="left:${pos(p)}%" data-tip="You bought at ${price(p)}"></span>${avg ? `<span class="td-m avg" style="left:${pos(avg)}%" data-tip="Your average cost ${price(avg)}"></span>` : ''}<span class="td-m now" style="left:${pos(nowPx)}%" data-tip="Price now ${price(nowPx)}"></span></div>
          <div class="row between xs muted" style="margin-top:.375rem"><span><i class="dot buy"></i> Bought ${price(p)}</span>${avg ? `<span><i class="dot avg"></i> Avg ${price(avg)}</span>` : ''}<span><i class="dot now"></i> Now ${price(nowPx)}</span></div></div></section>` : '<p class="hint">Add a current price (or link a live price) to see what this buy is worth today.</p>'}
      <section class="td-card"><p class="label">This buy</p><div class="det-grid">
        ${row('Bought on', `${niceDate(tr.date)}<span class="xs muted" style="display:block">${span(d)} ago</span>`)}
        ${row(fund ? 'NAV paid' : 'Price paid', price(p))}${row('Units', fmtUnits(q))}${row(fund ? 'Amount invested' : 'Trade value', money(val))}
        ${charges ? row(fund ? 'Stamp duty & charges' : 'Charges & taxes', money(charges)) + row('Total paid', money(amt)) : ''}
        ${a.currency && a.currency !== 'INR' ? row('Exchange rate then', `₹${(Number(tr.fx_rate) || C.fxRate(a.currency)).toFixed(2)}<span class="xs muted" style="display:block">now ₹${C.fxRate(a.currency).toFixed(2)}</span>`) + row('Total paid in rupees', privacy.hidden ? '••••' : inr(amt * (Number(tr.fx_rate) || C.fxRate(a.currency)), { full: true })) : ''}${row('Still held', lot ? `${left.toLocaleString('en-IN', { maximumFractionDigits: 4 })} of ${fmtUnits(q)}` : '')}
        ${avg ? row('vs your average cost', `${p <= avg ? 'Below' : 'Above'} by ${price(Math.round(Math.abs(avg - p) * 1e4) / 1e4)}`, p <= avg ? 'pos' : 'amber') : ''}${row('Paid from', acc ? esc(acc) : '')}</div></section>
      ${left > 0 ? `<section class="td-card"><p class="label">Tax status</p><p style="margin:.25rem 0 0"><b>${tl}</b></p><p class="xs muted" style="margin:.125rem 0 0">${td}</p></section>` : ''}`;
  } else if (tr.kind === 'sell') {
    const from = soldFrom[tr.id] || [], cost = from.length ? from.reduce((s2, l) => s2 + l.take * l.price, 0) : Number(tr.cost) || 0, gain = amt - cost;   // first in, first out — the way capital gains are taxed in India
    const first = from[0]?.date, heldD = first ? Math.round((new Date(tr.date) - new Date(first)) / 864e5) : null, [tl, td] = first ? taxLine(first, tr.date) : ['', ''];
    const ifHeld = q * nowPx;
    body = `<div class="td-hero"><span class="cat-chip g">SELL</span><p class="big" style="font-size:1.625rem;margin:.375rem 0 .125rem">${money(val)}</p>
        <p class="small muted">${fmtUnits(q)} units × ${price(p)} · ${niceDate(tr.date)}</p></div>
      <section class="td-card"><p class="label">Result</p><div class="det-grid">
        ${charges ? row('Charges & taxes', money(charges)) + row('You received', money(amt)) : ''}
        ${row('Cost (first in, first out)', money(cost))}${row(gain >= 0 ? 'Profit booked' : 'Loss booked', `${gain >= 0 ? '+' : '−'}${money(Math.abs(gain))}`, gain >= 0 ? 'pos' : 'neg')}
        ${row('Return', cost ? `${gain >= 0 ? '+' : ''}${pct(gain / cost, 1)}` : '', gain >= 0 ? 'pos' : 'neg')}${row('Held for', heldD != null ? span(heldD) : '')}
        ${tl ? row('Tax type', tl) : ''}${nowPx ? row('If you had kept them', `${money(ifHeld)} <span class="xs ${ifHeld > amt ? 'neg' : 'pos'}">${ifHeld > amt ? 'missed ' : 'saved '}${money(Math.abs(ifHeld - amt))}</span>`) : ''}</div>
        ${td ? `<p class="xs muted" style="margin:.625rem 0 0">${td}</p>` : ''}</section>
      ${from.length ? `<section class="td-card"><p class="label">Came from these buys (first in, first out)</p>${from.map(l => `<div class="kv small"><span>${niceDate(l.date)} · ${l.take.toLocaleString('en-IN', { maximumFractionDigits: 4 })} @ ${price(l.price)}</span><span class="${p >= l.price ? 'pos' : 'neg'}">${p >= l.price ? '+' : '−'}${money(Math.abs(l.take * (p - l.price)))}</span></div>`).join('')}</section>` : ''}`;
  } else {
    const inv = Number(a.invested) || 0;
    body = `<div class="td-hero"><span class="cat-chip g">${esc(tr.kind.toUpperCase())}</span><p class="big" style="font-size:1.625rem;margin:.375rem 0 .125rem">${money(amt)}</p><p class="small muted">${niceDate(tr.date)}</p></div>
      <section class="td-card"><div class="det-grid">${row('Yield on your cost', inv ? pct(amt / inv, 2) : '')}${row('Received in', acc ? esc(acc) : '')}${row('Note', tr.note ? esc(tr.note) : '')}</div></section>`;
  }
  if (tr.note && tr.kind !== 'dividend') body += `<p class="xs muted" style="margin:.5rem 0 0">${esc(tr.note)}</p>`;
  sheet(a.name, `${body}${tr.note && !/^(Opening position|Imported from tradebook)$/.test(tr.note) ? `<section class="td-card"><p class="label">Note</p><p style="margin:.25rem 0 0;white-space:pre-wrap">${esc(String(tr.note).replace(/^Imported from tradebook · /, ''))}</p></section>` : ''}<div class="row gap" style="margin-top:1rem"><button class="btn ghost grow" data-td="del">${icon('x', 'icon-svg i14')} Delete</button><button class="btn grow" data-td="edit">${icon('pencil', 'icon-svg i14')} Edit trade</button></div>`, { sub: a.asset_type, onMount(el, close) {
    el.querySelector('[data-td=edit]').onclick = () => { close(); setTimeout(() => editTrade(tr), 260); };
    el.querySelector('[data-td=del]').onclick = () => { close(); setTimeout(() => deleteTrade(tr), 260); };
  } });
}

/** FIFO totals for a holding from its trades: units held, cost of those units, profit booked on sells (dividends added),
 *  and the cost/profit of each sell. Used to apply an edited trade as a change (so holdings whose history is incomplete stay right). */
function fifo(assetId, override) {
  const list = S.all('Trades').filter(t => t.asset_id === assetId).map(t => override && t.id === override.id ? { ...t, ...override } : t)
    .filter(t => t.kind === 'buy' || t.kind === 'sell' || t.kind === 'dividend')
    .sort((x, y) => (x.date + ({ buy: 0, sell: 1, dividend: 2 })[x.kind]).localeCompare(y.date + ({ buy: 0, sell: 1, dividend: 2 })[y.kind]));
  const lots = [], sells = {}; let real = 0;
  for (const t of list) { const q = Number(t.units) || 0, amt = Number(t.amount) || 0;
    if (t.kind === 'dividend') { real += amt; continue; }
    if (t.kind === 'buy') { lots.push({ left: q, cost: C.tradeValue(t), q }); continue; }   // cost without charges, as brokers show it
    let need = q, cost = 0; for (const l of lots) { if (need <= 1e-9) break; const take = Math.min(l.left, need); if (take > 0) { cost += l.q ? l.cost * take / l.q : 0; l.left -= take; need -= take; } }
    if (!q) cost = Number(t.cost) || 0;
    sells[t.id] = { cost, gain: amt - cost }; real += amt - cost; }
  return { units: lots.reduce((x, l) => x + l.left, 0), invested: lots.reduce((x, l) => x + (l.q ? l.cost * l.left / l.q : 0), 0), real, sells };
}

/** Edit any trade. Buy / sell: date, units, price (or NAV), charges, the account and (for foreign holdings) the exchange rate;
 *  the total updates as you type. Saving fixes the trade, its cash entry in the account, and the holding (units, cost,
 *  average, profit booked). Dividends have their own form; loan repayments and amount-only entries edit amount, date and account. */
export function editTrade(tr) {
  if (!tr) return;
  const a = S.get('Assets', tr.asset_id); if (!a) return;
  if (tr.kind === 'dividend') return dividendForm(a, tr);
  const isBuy = tr.kind === 'buy', isSell = tr.kind === 'sell', foreign = a.currency && a.currency !== 'INR', sym = foreign ? a.currency + ' ' : '₹';
  const unitBased = (isBuy || isSell) && Number(tr.units) > 0, fund = SE.isFund(a), pxName = fund || CH.kindOf(a) === 'mf' ? 'NAV' : 'Price per unit';
  const q0 = Number(tr.units) || 0, amt0 = Number(tr.amount) || 0, p0 = Number(tr.price) || (q0 ? amt0 / q0 : 0);
  const ch0 = Number(tr.charges) >= 0 && tr.charges !== '' ? Number(tr.charges) : unitBased ? Math.max(0, Math.round((isBuy ? amt0 - q0 * p0 : q0 * p0 - amt0) * 100) / 100) : 0;
  const accs = C.activeAccounts().filter(x => !(isBuy && x.type === 'Broker' && false));
  const opening = tr.note === 'Opening position';
  const done = isSell && a.status === 'closed' && DP.isDeposit(a);
  const kindLabel = done ? CL.endedAs(a, tr) : { buy: 'Buy', sell: 'Sell', repay: 'Repayment' }[tr.kind] || tr.kind;
  const oldTx = tr.tx_id && S.get('Transactions', tr.tx_id);
  const fmt = x => Number(x || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  sheet(done ? 'Edit money received' : `Edit ${kindLabel.toLowerCase()}`, `<form class="form" id="et">
    <div class="et-head"><span class="cat-chip ${isBuy ? 'b' : 'g'}">${esc(kindLabel.toUpperCase())}</span>${opening ? '<span class="xs muted">Opening position (units you held before your first recorded trade)</span>' : ''}</div>
    <label>Date<input name="date" type="date" value="${tr.date}" max="${C.today()}"></label>
    ${unitBased ? `<div class="row gap"><label class="grow">Units<input name="units" type="number" step="any" min="0" inputmode="decimal" value="${q0}" required></label>
      <label class="grow">${pxName}${foreign ? ` (${esc(a.currency)})` : ''}<input name="price" type="number" step="any" min="0" inputmode="decimal" value="${Math.round(p0 * 1e4) / 1e4}" required></label></div>
      <label>Charges & taxes${foreign ? ` (${esc(a.currency)})` : ''} <span class="xs">(brokerage, STT, stamp duty…)</span><input name="charges" type="number" step="any" min="0" inputmode="decimal" value="${ch0}"></label>
      <div class="et-total"><span>${isBuy ? 'Total paid' : 'Total received'}</span><b id="et-t"></b></div>`
    : `<label>Amount${foreign ? ` (${esc(a.currency)})` : ''}<input name="amount" type="number" step="any" min="0" inputmode="decimal" value="${amt0}" required></label>`}
    ${foreign ? `<div class="fx-box"><div class="row between"><b class="small">Exchange rate</b><button type="button" class="link xs" data-fxday>Use rate on this date</button></div>
      <label class="amt-in" style="margin-top:.5rem"><span class="nowrap">1 ${esc(a.currency)} = ₹</span><input name="fx" inputmode="decimal" value="${Number(tr.fx_rate) || C.fxRate(a.currency)}"></label>
      ${Number(tr.fx_rate) ? '' : '<p class="xs amber" style="margin:.375rem 0 0">No rate saved for this trade yet — today\'s rate is shown.</p>'}<p class="xs muted" id="et-inr" style="margin:.375rem 0 0"></p></div>` : ''}
    <label>${isSell || tr.kind === 'repay' ? 'Money received in' : 'Paid from'}<select name="account_id"><option value="">No account (holding only)</option>${accs.map(x => `<option value="${x.id}" ${x.id === tr.account_id ? 'selected' : ''}>${esc(x.name)}${x.currency && x.currency !== 'INR' ? ` · ${esc(x.currency)}` : ''}</option>`).join('')}</select></label>
    <label>Note<input name="note" value="${esc(opening ? '' : tr.note)}" placeholder="Optional"></label>
    ${oldTx ? outSwitch(oldTx.exclude_reports, oldTx.category, oldTx.type) : ''}
    <p class="hint" id="et-eff"></p>
    <div class="row gap" style="margin-top:.5rem"><button type="button" class="btn ghost grow" data-close>Cancel</button><button class="btn grow">Save changes</button></div></form>`, { sub: a.name, onMount(el, close) {
    const f = el.querySelector('#et');
    // Units of a fund are rounded to 3 decimals, so units × NAV is a few paise off the amount you paid: untouched figures keep the real amount.
    const same = () => unitBased && Number(f.units.value) === q0 && Math.abs(Number(f.price.value) - p0) < 1e-4 && Number(f.charges.value) === ch0;
    const total = () => same() && amt0 ? amt0 : unitBased ? (Number(f.units.value) || 0) * (Number(f.price.value) || 0) + (isBuy ? 1 : -1) * (Number(f.charges.value) || 0) : Number(f.amount.value) || 0;
    const show = () => { const t = total(); if (unitBased) el.querySelector('#et-t').textContent = sym + fmt(t);
      if (foreign) el.querySelector('#et-inr').textContent = `= ₹${fmt(t * (Number(f.fx.value) || 0))}`;
      if (isSell && unitBased) { const free = SE.unitsFree(a) + q0, u = Number(f.units.value) || 0; el.querySelector('#et-eff').innerHTML = u > free + 1e-6 ? `<span class="neg">You only held ${fmtUnits(free)} units to sell.</span>` : ''; } };
    f.addEventListener('input', show); show();
    el.querySelector('[data-fxday]')?.addEventListener('click', async () => { try { f.fx.value = Math.round(await PX.fxOn(a.currency, f.date.value) * 100) / 100; show(); } catch { toast('Couldn\'t find the rate for that date', 'err'); } });
    f.onsubmit = e => { e.preventDefault();
      const date = f.date.value, acc = f.account_id.value, fx = foreign ? Number(f.fx.value) || C.fxRate(a.currency) : '', note = opening && !f.note.value ? tr.note : f.note.value;
      const amt = Math.round(total() * 100) / 100; if (!(amt > 0)) return toast('Enter the amount', 'err');
      const patch = { date, account_id: acc, note, amount: amt, ...(foreign ? { fx_rate: fx } : {}) };
      if (unitBased) { const u = Number(f.units.value) || 0, p = Number(f.price.value) || 0; if (!(u > 0) || !(p > 0)) return toast(`Enter the units and ${pxName.toLowerCase()}`, 'err');
        if (isSell && u > SE.unitsFree(a) + q0 + 1e-6) return toast('That is more units than you held', 'err');
        Object.assign(patch, { units: u, price: p, charges: Number(f.charges.value) || 0 }); }
      S.bulk(() => {
        // 1. the holding: apply the change in FIFO totals (or the amount change for amount-only holdings)
        if (isBuy || isSell) {
          if (unitBased || S.all('Trades').some(t => t.asset_id === a.id && Number(t.units) > 0)) {
            const before = fifo(a.id), after = fifo(a.id, { id: tr.id, ...patch });
            const U = Math.max(0, (Number(a.units) || 0) + after.units - before.units), I = Math.max(0, (Number(a.invested) || 0) + after.invested - before.invested);
            S.update('Assets', a.id, { units: U, invested: I, avg_price: U ? I / U : a.avg_price, realized_gain: (Number(a.realized_gain) || 0) + after.real - before.real,
              current_value: Number(a.last_price) ? U * a.last_price : (Number(a.units) ? (Number(a.current_value) || 0) * U / Number(a.units) : Number(a.current_value) || 0), status: U > 1e-6 ? 'active' : a.status });
            for (const [id, v] of Object.entries(after.sells)) { const t = S.get('Trades', id); if (t && (Math.abs((Number(t.cost) || 0) - v.cost) > 0.005 || id === tr.id)) S.update('Trades', id, { cost: Math.round(v.cost * 100) / 100, gain: Math.round(v.gain * 100) / 100 }); }
          } else { const d = amt - amt0; S.update('Assets', a.id, isBuy ? { invested: (Number(a.invested) || 0) + d, current_value: (Number(a.current_value) || 0) + d } : { current_value: Math.max(0, (Number(a.current_value) || 0) - d), realized_gain: (Number(a.realized_gain) || 0) + d }); }
        } else if (tr.kind === 'repay') { const d = amt - amt0; const left = Math.max(0, (Number(a.current_value) || 0) - d); S.update('Assets', a.id, { current_value: left, status: left > 0 ? 'active' : 'closed' }); }
        // 2. its cash entry: replaced so amount, date, account and currency all match the trade
        const old = tr.tx_id && S.get('Transactions', tr.tx_id); if (old) S.remove('Transactions', old.id);
        const label = old?.description || (isBuy ? `Bought ${a.name}` : isSell ? `Sold ${a.name}` : `Repayment: ${a.name}`);
        patch.tx_id = acc ? ((isBuy ? paidFrom : creditTo)(acc, amt, date, a, label, fx || undefined)?.id || '') : '';
        const leftOut = f.out && !f.out.disabled ? f.out.checked : old && outOn(old.exclude_reports);
        if (patch.tx_id && old) S.update('Transactions', patch.tx_id, { exclude_reports: !!leftOut });
        // keep the new bank entry tied to the SIP / recurring it came from, so an edited SIP instalment still counts for its SIP
        if (patch.tx_id && old && (old.recurring_id || old.tags)) S.update('Transactions', patch.tx_id, { recurring_id: old.recurring_id || '', source: old.source || '', tags: [...new Set(`${old.tags || ''} ${S.get('Transactions', patch.tx_id)?.tags || ''}`.split(/\s+/).filter(Boolean))].join(' ') });
        S.update('Trades', tr.id, patch);
      });
      close(); toast('Trade updated'); };
  } });
}

const outOn = v => [true, 'TRUE', 'true'].includes(v);
/** The "leave out of reports" switch of every entry. A category that is already left out shows it on and fixed. */
function outSwitch(value, category, type) {
  const byCat = C.catLeftOut(category, type);
  return `<label class="switch"><span>Leave out of reports${byCat ? `<span class="hint" style="display:block;margin:0">“${esc(category)}” is set not to count. Change that in the category.</span>` : ''}</span><input type="checkbox" class="toggle" name="out" ${byCat || outOn(value) ? 'checked' : ''} ${byCat ? 'disabled' : ''}></label>`;
}

function dividendForm(a, tr = null) {
  // Amount in the holding's own currency (USD for Apple); the rate turns it into rupees, and the account gets it in its own currency.
  const foreign = a.currency && a.currency !== 'INR', tx = tr?.tx_id && S.get('Transactions', tr.tx_id);
  sheet(tr ? 'Edit dividend' : 'Record dividend', `<form class="form" id="df">
    <label>Amount received${foreign ? ` (${esc(a.currency)})` : ''}<input name="amount" type="number" step="any" inputmode="decimal" required placeholder="0" value="${tr ? esc(tr.amount) : ''}"></label>
    <label>Date<input name="date" type="date" value="${tr?.date || C.today()}" max="${C.today()}"></label>
    ${foreign ? `<div class="fx-box"><div class="row between"><b class="small">Exchange rate</b><span class="xs muted" id="fx-src">${tr ? 'saved rate' : 'on this date'}</span></div>
      <label class="amt-in" style="margin-top:.5rem"><span class="nowrap">1 ${esc(a.currency)} = ₹</span><input name="fx" inputmode="decimal" value="${Number(tr?.fx_rate) || C.fxRate(a.currency)}" aria-label="Exchange rate"></label>
      <p class="xs muted" id="fx-inr" style="margin:.375rem 0 0"></p></div>` : ''}
    <label>Credited to<select name="acc">${options(C.activeAccounts().map(x => [x.id, `${x.name}${x.currency && x.currency !== 'INR' ? ` (${x.currency})` : ''}`]), tr?.account_id || '', { blank: 'No bank account' })}</select></label>
    <p class="xs muted" id="df-acc" style="margin:-.25rem 0 .5rem"></p>
    ${outSwitch(tx?.exclude_reports, tx?.category || 'Dividend', 'Income')}
    <div class="row gap" style="margin-top:.75rem"><button type="button" class="btn ghost grow" data-close>Cancel</button><button class="btn grow">${tr ? 'Save' : 'Record dividend'}</button></div></form>`, { sub: a.name, onMount(el, close) {
    const f = el.querySelector('#df'); let fxEdited = !!tr;
    const rate = () => foreign ? Number(f.fx.value) || C.fxRate(a.currency) : 1;
    const inAcc = () => { const acc = S.get('Accounts', f.acc.value), ac = acc?.currency || 'INR', amt = Number(f.amount.value) || 0; return { ac, v: Math.round(amt * rate() / C.fxRate(ac) * 100) / 100 }; };
    const info = () => { const amt = Number(f.amount.value) || 0;
      if (foreign) el.querySelector('#fx-inr').textContent = amt ? `${a.currency} ${amt.toLocaleString('en-IN', { maximumFractionDigits: 2 })} × ₹${rate()} = ${inr(amt * rate(), { full: true })}` : '';
      const { ac, v } = inAcc(); el.querySelector('#df-acc').textContent = f.acc.value && amt ? `Adds ${ac === 'INR' ? inr(v, { full: true }) : `${ac} ${v.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`} to ${S.get('Accounts', f.acc.value).name}, and ${inr(amt * rate(), { full: true })} to income.` : ''; };
    const fxLoad = async () => { if (!foreign || fxEdited) return; try { const v = await PX.fxOn(a.currency, f.date.value); if (!fxEdited) { f.fx.value = Math.round(v * 100) / 100; el.querySelector('#fx-src').textContent = `on ${niceDate(f.date.value)}`; info(); } } catch { } };
    f.fx?.addEventListener('input', () => { fxEdited = true; el.querySelector('#fx-src').textContent = 'your rate'; info(); });
    f.date.addEventListener('change', fxLoad); f.addEventListener('input', info); f.addEventListener('change', info); info(); fxLoad();
    f.onsubmit = e => { e.preventDefault(); const amt = Number(f.amount.value); if (!(amt > 0)) return toast('Enter the amount', 'err');
      const { v } = inAcc(), row = { date: f.date.value, type: 'Income', amount: v, account_id: f.acc.value, category: tx?.category || 'Dividend', description: tx?.description || `Dividend · ${a.name}`, tags: `asset:${a.id}`,
        ...(f.out && !f.out.disabled ? { exclude_reports: f.out.checked } : {}) };
      let txId = tr?.tx_id || '';
      if (tx && f.acc.value) S.update('Transactions', tx.id, row); else if (tx) { S.remove('Transactions', tx.id); txId = ''; } else if (f.acc.value) txId = S.add('Transactions', row).id;
      const t = { date: f.date.value, kind: 'dividend', amount: amt, account_id: f.acc.value, tx_id: txId, fx_rate: foreign ? rate() : '' };
      const rg = (Number(a.realized_gain) || 0) + amt - (tr ? Number(tr.amount) || 0 : 0);
      if (tr) S.update('Trades', tr.id, t); else S.add('Trades', { asset_id: a.id, note: '', ...t });
      S.update('Assets', a.id, { realized_gain: rg }); close(); toast(tr ? 'Dividend updated' : 'Dividend recorded'); };
  } });
}

const state = { cls: null, f: {}, q: '', view: (() => { try { if (!localStorage.getItem('mm_aview_v2')) { localStorage.setItem('mm_aview_v2', '1'); localStorage.setItem('mm_aview', 'grid'); } } catch {} return localStorage.getItem('mm_aview') || 'grid'; })()   /* grouped view (FinBoom) is the default once; the toggle still remembers your choice */, sort: localStorage.getItem('mm_asort') || 'value-d', search: false, open: new Set(), sel: new Set(), closed: new Set(), group: localStorage.getItem('mm_agroup') !== '0' };
const SORTS = [['custom', 'Custom order'], ['value-d', 'Value: high → low'], ['value-a', 'Value: low → high'], ['gain-d', 'Gain %: high → low'], ['gain-a', 'Gain %: low → high'], ['invested-d', 'Invested: high → low'], ['name-a', 'Name: A → Z'], ['region-a', 'Region: A → Z']];
function sorted(list) {
  const g = a => { const i = C.assetInvested(a); return i ? (C.assetValue(a) - i) / i : 0; };
  const by = { 'value-d': (x, y) => C.assetValue(y) - C.assetValue(x), 'value-a': (x, y) => C.assetValue(x) - C.assetValue(y), 'gain-d': (x, y) => g(y) - g(x), 'gain-a': (x, y) => g(x) - g(y),
    'invested-d': (x, y) => C.assetInvested(y) - C.assetInvested(x), 'name-a': (x, y) => x.name.localeCompare(y.name), 'region-a': (x, y) => (x.geography || '').localeCompare(y.geography || '') || x.name.localeCompare(y.name) }[state.sort];
  if (state.sort === 'custom') { const o = order(); return [...list].sort((x, y) => (o.ids.has(x.id) ? o.ids.get(x.id) : 1e6 - C.assetValue(x) / 1e12) - (o.ids.has(y.id) ? o.ids.get(y.id) : 1e6 - C.assetValue(y) / 1e12)); }
  return [...list].sort(by);
}
/** Your own order (Sort → Custom order): classes top to bottom and holdings inside each. Saved per profile. */
function order() { const o = S.settingJSON('asset_order', {}); return { cls: o.cls || [], ids: new Map((o.ids || []).map((id, i) => [id, i])) }; }
const clsRank = c => { const i = order().cls.indexOf(c); return i < 0 ? 99 + ASSET_CLASSES.indexOf(c) : i; };
/** Header actions for the Assets tab (rendered into the Wealth page header). */
export function assetsHeader(head, el) {
  head.innerHTML = state.search
    ? `<label class="hsearch">${icon('search', 'icon-svg i14 muted')}<input type="search" placeholder="Search..." value="${esc(state.q)}" aria-label="Search holdings"></label><button class="icon-btn" data-hsx aria-label="Close search">${icon('x')}</button>`
    : `<button class="hbtn" data-search aria-label="Search">${icon('search', 'icon-svg i16')}</button>
      <div class="vtoggle"><button data-view="grid" class="${state.view === 'grid' ? 'on' : ''}" aria-label="Grouped view">${lucide('layout-grid', 'icon-svg i16')}</button><button data-view="table" class="${state.view === 'table' ? 'on' : ''}" aria-label="List view">${lucide('table-2', 'icon-svg i16')}</button></div>
      <button class="hbtn" data-akebab aria-label="More">${icon('more', 'icon-svg i16')}</button><button class="hbtn primary" data-add aria-label="Add asset">${icon('plus', 'icon-svg i16')}</button>`;
  head.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.view) { state.view = b.dataset.view; localStorage.setItem('mm_aview', state.view); assetsHeader(head, el); return renderAssets(el); }
    if (b.hasAttribute('data-search')) { state.search = true; assetsHeader(head, el); return head.querySelector('input').focus(); }
    if (b.hasAttribute('data-hsx')) { state.search = false; state.q = ''; assetsHeader(head, el); return renderAssets(el); }
    if (b.hasAttribute('data-add')) return openAddPicker('asset');
    if (b.hasAttribute('data-akebab')) return menu(b, [
      { label: 'Group same ticker', icon: lucide('layers', 'icon-svg') || icon('sliders'), right: state.group ? icon('check') : '', onClick: () => { state.group = !state.group; localStorage.setItem('mm_agroup', state.group ? '1' : '0'); renderAssets(el); } }, '-',
      { label: 'Export CSV', icon: icon('download'), onClick: () => exportAssets(S.all('Assets').filter(a => a.status !== 'closed')) },
      { label: 'Import', icon: icon('up'), onClick: async () => { (await import('./importer.js')).presetTab('assets'); nav('#/more/import'); } },
      { label: 'Refresh live prices', icon: lucide('refresh-cw'), onClick: async () => { toast('Updating prices…'); const r = await PX.refreshAll({ force: true }); toast(`${r.updated} price${r.updated === 1 ? '' : 's'} updated${r.stocksSkipped ? ` · ${r.stocksSkipped} stock${r.stocksSkipped === 1 ? '' : 's'} need Google sign-in` : ''}`); } }]);
  };
  const inp = head.querySelector('input');
  if (inp) { inp.oninput = () => { state.q = inp.value; renderAssets(el); }; inp.onkeydown = e => { if (e.key === 'Escape') head.querySelector('[data-hsx]').click(); }; }
}

export function renderAssets(el, cls) {
  if (el.isConnected) renderAssets.live = el; const live = renderAssets.live || el;   // a detached copy (selection patch) still wires Back to the real page
  queueMicrotask(() => {           // phone Back: clear selection, then close search, before leaving the page
    setLayer('as-sel', state.sel.size > 0, () => { state.sel.clear(); renderAssets(live); });
    setLayer('as-search', state.search || !!state.q, () => { const h = document.querySelector('[data-hsx]'); h ? h.click() : (state.search = false, state.q = '', renderAssets(live)); });
  });
  if (cls) { state.cls = new Set([cls]); state.view = 'grid'; state.closed.delete(cls); replaceRoute('#/wealth'); }
  const list = S.all('Assets');
  const active = list.filter(a => a.status !== 'closed'), closed = list.filter(a => a.status === 'closed');
  const classes = [...new Set(active.map(a => a.category))];
  const q = state.q.toLowerCase();
  let shown = sorted(active.filter(a => (!state.cls || state.cls.has(a.category)) && passes(a) && (!q || `${a.name} ${a.asset_type} ${a.tags} ${a.ticker}`.toLowerCase().includes(q))));
  if (state.group) {   // merge holdings of the same instrument (e.g. the same fund in two folios)
    const m = new Map(); const out = [];
    for (const a of shown) { const k = a.ticker ? `${a.ticker}|${a.currency}` : null; if (k && m.has(k)) m.get(k).ids.push(a.id); else { const r = { ...a, ids: [a.id] }; if (k) m.set(k, r); out.push(r); } }
    shown = out;
  }
  const val = a => (a.ids || [a.id]).reduce((x, id) => x + C.assetValue(S.get('Assets', id)), 0), inv = a => (a.ids || [a.id]).reduce((x, id) => x + C.assetInvested(S.get('Assets', id)), 0);
  const total = shown.reduce((x, a) => x + val(a), 0), invT = shown.reduce((x, a) => x + inv(a), 0);
  for (const id of [...state.sel]) if (!active.some(a => a.id === id)) state.sel.delete(id);
  const pctTxt = (v, i) => i ? `${v - i >= 0 ? '+' : ''}${pct((v - i) / i, 1)}` : '0.0%';
  const chk = a => `<input type="checkbox" class="a-check" data-check="${(a.ids || [a.id]).join(',')}" ${(a.ids || [a.id]).every(id => state.sel.has(id)) ? 'checked' : ''} aria-label="Select ${esc(a.name)}">`;
  const groups = {}; shown.forEach(a => (groups[a.category] ||= []).push(a));
  const real = a => (a.ids || [a.id]).map(id => S.get('Assets', id)).filter(Boolean), rOf = xs => R.returnOf(xs.flatMap(real));
  const rTag = a => R.tag(a.ids?.length > 1 ? R.returnOf(real(a), { ignoreOn: true }) : R.ofAsset(a), 'sm' + (real(a).every(x => R.isOn(x)) ? '' : ' off'));
  el.innerHTML = `
  <section class="card a-sum"><div class="grid2"><div><span class="label">Invested</span><p>${inr(invT, { full: true })}</p></div><div><span class="label">Current value</span><p>${inr(total, { full: true })}</p></div></div>
    <div class="grid2 a-sum2"><div><span class="label">P&amp;L</span><p class="big-pl ${total - invT >= 0 ? 'pos' : 'neg'}">${inr(total - invT, { sign: true, full: true })} <span class="xs">${invT ? pctTxt(total, invT) : ''}</span></p></div>
      <div class="a-ret" data-retall><span class="label">Returns</span>${RU.kpi(rOf(shown))}</div></div></section>
  <div class="row between" style="margin:.75rem 0"><button class="fbtn ${nFilters() ? 'on' : ''}" data-filters>${icon('sliders', 'icon-svg i14')} Filters${nFilters() ? ` · ${nFilters()}` : ''}</button>${closed.length ? `<button class="fbtn" data-past style="margin-right:auto;margin-left:.5rem">${lucide('clock', 'icon-svg i14')} Past · ${closed.length}</button>` : ''}
    <span class="row" style="gap:.375rem">${state.sort === 'custom' ? `<button class="link xs" data-arrange>${icon('pencil', 'icon-svg i12')} Arrange</button>` : ''}<button class="hbtn plain" data-sort aria-label="Sort: ${esc((SORTS.find(x => x[0] === state.sort) || SORTS[1])[1])}">${lucide('arrow-up-down', 'icon-svg i16')}</button></span></div>
  ${!shown.length && list.length ? '<section class="card center"><p class="muted">No holdings match.</p></section>' : ''}
  ${state.view === 'table' && shown.length ? `<section class="a-table"><div class="a-thead"><input type="checkbox" data-checkall ${shown.every(a => (a.ids || [a.id]).every(id => state.sel.has(id))) ? 'checked' : ''} aria-label="Select all"><span class="grow">Name</span><span>Cur. val ${icon('down', 'icon-svg i12')}</span></div>
      ${shown.map(a => { const v = val(a), i = inv(a);
        return `<div class="a-trow" data-asset="${a.id}">${chk(a)}<span class="grow" style="min-width:0"><span class="a-name">${esc(a.name)}${a.ids?.length > 1 ? ` <span class="cnt">${a.ids.length}</span>` : ''}</span>${a.asset_type === 'Loan Given' ? '' : rTag(a)}</span><span class="a-val"><b>${inr(v, { full: true })}</b><span class="xs ${v - i >= 0 ? 'pos' : 'neg'}">${inr(v - i, { sign: true, full: true })} (${pctTxt(v, i)})</span></span></div>`; }).join('')}
      <div class="a-tfoot">${shown.length} asset${shown.length === 1 ? '' : 's'}</div></section>`
  : Object.entries(groups).sort((x, y) => state.sort === 'custom' ? clsRank(x[0]) - clsRank(y[0]) : y[1].reduce((s2, a) => s2 + val(a), 0) - x[1].reduce((s2, a) => s2 + val(a), 0)).map(([cat, items]) => {
      const v = items.reduce((s2, a) => s2 + val(a), 0), i = items.reduce((s2, a) => s2 + inv(a), 0), op = !state.closed.has(cat);   // groups start open, like FinBoom
      return `<section class="a-grp ${op ? 'open' : ''}"><button class="a-ghead" data-grp="${esc(cat)}">${icon('chev', 'icon-svg i16 chev')}<span class="tt-ic" style="color:${CLASS_COLORS[cat]};background:color-mix(in srgb, ${CLASS_COLORS[cat] || '#999'} 13%, var(--card))">${lucide(CLASS_ICON[cat] || 'circle-dashed')}</span>
        <span class="a-gl"><span class="a-gt"><span class="t">${esc(cat)}</span><span class="count">${items.length}</span></span>${R.tag(rOf(items), 'sm')}</span><span class="a-gright"><b>${inr(v)}</b><span class="g ${v - i >= 0 ? 'pos' : 'neg'}">${icon(v - i >= 0 ? 'trendup' : 'trenddown', 'icon-svg i12')} ${pctTxt(v, i)}</span></span></button>
        ${op ? `<div class="a-gbody">${items.map(a => { const av = val(a), ai = inv(a), loan = a.asset_type === 'Loan Given';
          return `<div class="a-grow" data-asset="${a.id}">${chk(a)}<div class="grow" style="min-width:0"><span class="a-name">${esc(a.name)}</span><span class="a-sub"><span class="xs muted truncate">${esc(a.asset_type)}${a.currency && a.currency !== 'INR' ? ' · ' + esc(a.currency) : ''}${loan && a.counterparty ? ' · ' + esc(a.counterparty) : ''}</span>${loan ? '' : rTag(a)}</span></div>
            <span class="a-val"><b>${inr(av)}</b><span class="xs ${loan ? 'muted' : av - ai >= 0 ? 'pos' : 'neg'}">${loan ? pct(ai ? 1 - av / ai : 0) + ' repaid' : pctTxt(av, ai)}</span></span><button class="icon-btn" data-amenu="${a.id}" aria-label="More">${icon('more')}</button></div>`; }).join('')}</div>` : ''}</section>`; }).join('')}
  ${!list.length ? `<section class="card center"><p class="big-icon">📈</p><b>Add your first asset</b><p class="muted">Investments, savings, property, gold, crypto. Anything you own counts toward your net worth.</p><button class="btn" data-add>Add asset</button></section>` : ''}
  ${state.sel.size ? `<div class="bulk-bar abulk ${(() => { const was = window.__bulk === 'as'; window.__bulk = 'as'; return was; })() ? 'still' : ''}"><span class="small" style="font-weight:500">${state.sel.size} selected</span><button class="hbtn" data-btag aria-label="Add tags">${lucide('tag', 'icon-svg i16')}</button><button class="hbtn" data-bcls aria-label="Change asset class">${lucide('layout-grid', 'icon-svg i16')}</button>
    <button class="hbtn" data-bmore aria-label="More actions">${icon('more', 'icon-svg i16')}</button><button class="hbtn danger" data-bdel aria-label="Delete selected">${lucide('trash-2', 'icon-svg i16')}</button><button class="icon-btn" data-bclear aria-label="Clear selection">${icon('x')}</button></div>` : ''}`;
  el.onclick = async e => {
    const ck = e.target.closest('[data-check]');
    if (ck) { ck.dataset.check.split(',').forEach(id => ck.checked ? state.sel.add(id) : state.sel.delete(id)); return patchRender(el, renderAssets); }
    if (e.target.closest('[data-checkall]')) { const ids = shown.flatMap(a => a.ids || [a.id]); const all = ids.every(id => state.sel.has(id)); ids.forEach(id => all ? state.sel.delete(id) : state.sel.add(id)); return patchRender(el, renderAssets); }
    const b = e.target.closest('button');
    if (b?.hasAttribute('data-add')) return openAddPicker('asset');
    if (e.target.closest('[data-retedit]')) return RU.settings(() => renderAssets(el));
    if (e.target.closest('[data-retall]')) return RU.detail('All holdings', shown.flatMap(real), { onDone: () => renderAssets(el) });
    if (b?.dataset.grp) { state.closed.has(b.dataset.grp) ? state.closed.delete(b.dataset.grp) : state.closed.add(b.dataset.grp); return renderAssets(el); }
    if (b?.hasAttribute('data-sort')) return menu(b, [...SORTS.map(([k, l]) => ({ label: l, icon: state.sort === k ? icon('check') : '<span style="width:1rem"></span>',
      onClick: () => { state.sort = k; localStorage.setItem('mm_asort', k); if (k === 'custom' && !S.setting('asset_order')) return orderSheet(active, el); renderAssets(el); } })), '-',
      { label: 'Arrange custom order…', icon: icon('sliders'), onClick: () => orderSheet(active, el) }]);
    if (b?.hasAttribute('data-arrange')) return orderSheet(active, el);
    if (b?.hasAttribute('data-past')) return CL.pastSheet(closed, openAssetDetail);
    if (b?.hasAttribute('data-filters')) return filterSheet(active, classes, el);
    if (b?.hasAttribute('data-bclear')) { state.sel.clear(); return renderAssets(el); }
    if (b?.hasAttribute('data-bdel')) { const n = state.sel.size; if (await confirmBox(`Delete ${n} asset${n === 1 ? '' : 's'}? Their trades go too. This can't be undone.`)) { S.bulk(() => state.sel.forEach(id => { S.all('Trades').filter(t => t.asset_id === id).forEach(t => S.remove('Trades', t.id)); S.remove('Assets', id); })); state.sel.clear(); toast(`${n} deleted`); } return; }
    if (b?.hasAttribute('data-btag')) return bulkTags(el);
    if (b?.hasAttribute('data-bcls')) return bulkClass(el);
    if (b?.hasAttribute('data-bmore')) return menu(b, [{ label: 'Set geography', icon: lucide('circle-dashed'), onClick: () => bulkGeo(el) }, { label: 'Assign account', icon: lucide('landmark'), onClick: () => bulkAccount(el) }]);
    const mm = e.target.closest('[data-amenu]'); if (mm) { const a = S.get('Assets', mm.dataset.amenu), loan = a.asset_type === 'Loan Given';
      const trade = [{ label: loan ? 'Lend more' : 'Buy', icon: icon('plus'), onClick: () => tradeForm(a, 'buy') }, { label: loan ? 'Record repayment' : 'Sell', icon: '<svg class="icon-svg" viewBox="0 0 24 24"><path d="M5 12h14"/></svg>', onClick: () => tradeForm(a, 'sell') },
        ...(loan ? [] : [{ label: 'Dividend', icon: lucide('coins'), onClick: () => dividendForm(a) }])];
      return menu(mm, [...(DP.isDeposit(a) ? DP.menuItems(a) : trade), '-',
        { label: 'Edit', icon: icon('pencil'), onClick: () => openAssetForm(a) },
        { label: 'Delete', icon: lucide('trash-2'), danger: true, onClick: async () => { if (await confirmBox(`Delete ${a.name}? Its trades go too; linked transactions stay.`)) { S.all('Trades').filter(t => t.asset_id === a.id).forEach(t => S.remove('Trades', t.id)); S.remove('Assets', a.id); } } }]); }
    const id = e.target.closest('[data-asset]')?.dataset.asset; if (id && !e.target.closest('input')) openAssetDetail(id);
  };
}
// ── Filters, built from what you own: only values your holdings actually have are offered, each with its count.
const MARKET = a => { const g = String(a.geography || '').trim(); if (g) return /^(usa?|united states)$/i.test(g) ? 'US' : g; return ({ INR: 'India', USD: 'US' })[a.currency || 'INR'] || (a.currency || 'Other'); };
const PERF = a => { const v = C.assetValue(a), i = C.assetInvested(a); return !i ? 'flat' : v > i ? 'gain' : v < i ? 'loss' : 'flat'; };
const tagsOf = a => String(a.tags || '').split(',').map(x => x.trim()).filter(Boolean);
const DIMS = [
  ['market', 'Market', a => [MARKET(a)], v => ({ India: '🇮🇳 India', US: '🇺🇸 US', UK: '🇬🇧 UK', Europe: '🇪🇺 Europe', Japan: '🇯🇵 Japan', Global: '🌐 Global' })[v] || v],
  ['type', 'Asset type', a => [a.asset_type || 'Other'], v => v],
  ['ccy', 'Currency', a => [a.currency || 'INR'], v => v],
  ['acc', 'Held in', a => [a.account_id || ''], v => v ? (S.get('Accounts', v)?.name || 'Account') : 'No account linked'],
  ['tag', 'Tags', a => tagsOf(a).length ? tagsOf(a) : ['__none'], v => v === '__none' ? 'No tag' : '#' + v],
  ['perf', 'Performance', a => [PERF(a)], v => ({ gain: 'In profit', loss: 'In loss', flat: 'No change' })[v]],
];
function passes(a) { for (const [k, , get] of DIMS) { const set = state.f[k]; if (set && !get(a).some(v => set.has(v))) return false; } return true; }
const nFilters = () => (state.cls ? 1 : 0) + DIMS.filter(([k]) => state.f[k]).length;
function filterSheet(active, classes, el) {
  const body = () => {
    const cnt = (list, get) => { const m = new Map(); list.forEach(a => get(a).forEach(v => m.set(v, (m.get(v) || 0) + 1))); return [...m.entries()].sort((x, y) => y[1] - x[1]); };
    const row = (dim, k, label, n, on) => `<label class="fl-row ${on ? 'on' : ''}"><input type="checkbox" data-dim="${dim}" value="${esc(k)}" ${on ? 'checked' : ''}><span class="grow">${esc(label)}</span>${n == null ? '' : `<span class="xs muted">${n}</span>`}</label>`;
    const sec = (dim, title, entries, fmt, set) => `<p class="micro fl-sec">${esc(title)}</p><div class="fl-list">${row(dim, '__all', 'All', null, !set)}${entries.map(([v, n]) => row(dim, v, fmt(v), n, !!set && set.has(v))).join('')}</div>`;
    const shownN = active.filter(a => (!state.cls || state.cls.has(a.category)) && passes(a)).length;
    return `${sec('cls', 'Category', cnt(active, a => [a.category]), v => v, state.cls)}
      ${DIMS.map(([k, title, get, fmt]) => { const e = cnt(active, get); return e.length > 1 || state.f[k] ? sec(k, title, e, fmt, state.f[k]) : ''; }).join('')}
      <div class="fl-foot"><button type="button" class="btn ghost" data-flclear ${nFilters() ? '' : 'disabled'}>Clear all</button><button type="button" class="btn grow" data-close>Show ${shownN} holding${shownN === 1 ? '' : 's'}</button></div>`;
  };
  sheet('Filters', `<div id="fl-body">${body()}</div>`, { onMount(m) {
    const redraw = () => { const y = m.querySelector('.sheet')?.scrollTop; m.querySelector('#fl-body').innerHTML = body(); if (y != null) m.querySelector('.sheet').scrollTop = y; renderAssets(renderAssets.live || el); };
    m.addEventListener('change', ev => { const t = ev.target; if (!t.dataset.dim) return; const dim = t.dataset.dim, v = t.value;
      const cur = dim === 'cls' ? state.cls : state.f[dim];
      let next;
      if (v === '__all') next = null; else { next = new Set(cur || []); t.checked ? next.add(v) : next.delete(v); if (!next.size) next = null; }
      if (dim === 'cls') state.cls = next && next.size === classes.length ? null : next; else state.f[dim] = next;
      redraw(); });
    m.addEventListener('click', ev => { if (ev.target.closest('[data-flclear]')) { state.cls = null; state.f = {}; redraw(); } });
  } });
}
function bulkTags(el) {
  const n = state.sel.size;
  sheet('Add tags', `<form id="bt"><input class="search" name="t" placeholder="Type a tag and press Enter..." style="width:100%"><p class="xs muted">Press Enter or comma to add · spaces become hyphens</p><div class="chip-wrap" id="bt-c" style="margin:.5rem 0"></div>
    <div class="dlg-actions"><button class="btn full" id="bt-go" disabled>Add Tags</button><button type="button" class="btn ghost full" data-close>Cancel</button></div></form>`, { center: true, sub: `Add tags to ${n} selected asset${n === 1 ? '' : 's'}. Existing tags are preserved.`, onMount(m, close) {
    const tags = new Set(), f = m.querySelector('#bt');
    const draw = () => { m.querySelector('#bt-c').innerHTML = [...tags].map(t => `<span class="chip on">${esc(t)} <button type="button" class="mini" data-rt="${esc(t)}">×</button></span>`).join(''); m.querySelector('#bt-go').disabled = !tags.size; };
    f.t.onkeydown = e => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); const v = f.t.value.trim().replace(/\s+/g, '-'); if (v) tags.add(v); f.t.value = ''; draw(); } };
    m.addEventListener('click', e => { const r = e.target.closest('[data-rt]')?.dataset.rt; if (r) { tags.delete(r); draw(); } });
    f.onsubmit = e => { e.preventDefault(); const v = f.t.value.trim().replace(/\s+/g, '-'); if (v) tags.add(v); if (!tags.size) return;
      S.bulk(() => state.sel.forEach(id => { const a = S.get('Assets', id); const cur = new Set(String(a.tags || '').split(',').map(x => x.trim()).filter(Boolean)); tags.forEach(t => cur.add(t)); S.update('Assets', id, { tags: [...cur].join(', ') }); }));
      close(); toast('Tags added'); };
  } });
}
function bulkClass(el) {
  const n = state.sel.size; let pick = null;
  const all = Object.entries(ASSET_TYPES).flatMap(([c, ts]) => ts.map(t => [c, t]));
  sheet('Change asset class', `<label class="bp-search">${icon('search', 'icon-svg i14 muted')}<input placeholder="Search types" aria-label="Search types"></label><div id="bc-l" class="bc-list"></div>
    <div class="dlg-actions"><button class="btn full" id="bc-go" disabled>Change Class</button><button class="btn ghost full" data-close>Cancel</button></div>`, { center: true, sub: `Move ${n} selected asset${n === 1 ? '' : 's'} to a new class.`, onMount(m, close) {
    const draw = q => { const hits = all.filter(([c, t]) => !q || `${c} ${t}`.toLowerCase().includes(q));
      m.querySelector('#bc-l').innerHTML = (q ? '' : `<p class="micro">Common</p><div class="type-tiles2">${COMMON.map(([c, t, ic]) => `<button class="type-tile ${pick?.[1] === t && pick?.[0] === c ? 'on' : ''}" data-ct="${esc(c)}|${esc(t)}"><span class="tt-ic">${lucide(ic)}</span><span>${esc(t)}</span></button>`).join('')}</div><p class="micro" style="margin-top:.75rem">All types</p>`)
        + `<div class="type-tiles2">${hits.map(([c, t]) => `<button class="type-tile ${pick?.[1] === t && pick?.[0] === c ? 'on' : ''}" data-ct="${esc(c)}|${esc(t)}"><span class="tt-ic" style="color:${CLASS_COLORS[c]}">${lucide(clsIcon(c) || 'circle-dashed')}</span><span>${esc(t)}<span class="xs muted" style="display:block">${esc(c)}</span></span></button>`).join('')}</div>`; };
    draw(''); const inp = m.querySelector('input'); inp.oninput = () => draw(inp.value.toLowerCase());
    m.addEventListener('click', e => { const ct = e.target.closest('[data-ct]')?.dataset.ct; if (ct) { pick = ct.split('|'); m.querySelector('#bc-go').disabled = false; draw(inp.value.toLowerCase()); } });
    m.querySelector('#bc-go').onclick = () => { S.bulk(() => state.sel.forEach(id => S.update('Assets', id, { category: pick[0], asset_type: pick[1] }))); close(); toast(`Moved to ${pick[1]}`); };
  } });
}
function bulkGeo(el) {
  sheet('Set geography', `<div class="fl-list">${GEOGRAPHIES.map(g => `<button class="fl-row" data-g="${esc(g)}"><span class="grow" style="text-align:left">${esc(g)}</span></button>`).join('')}</div>`, { center: true, sub: `For ${state.sel.size} selected asset${state.sel.size === 1 ? '' : 's'}`, onMount(m, close) {
    m.addEventListener('click', e => { const g = e.target.closest('[data-g]')?.dataset.g; if (g) { S.bulk(() => state.sel.forEach(id => S.update('Assets', id, { geography: g }))); close(); toast(`Geography set to ${g}`); } }); } });
}
function bulkAccount(el) {
  sheet('Assign account', `<div class="fl-list">${[['', 'No account'], ...C.activeAccounts().map(a => [a.id, a.name])].map(([k, l]) => `<button class="fl-row" data-ac="${k}"><span class="grow" style="text-align:left">${esc(l)}</span></button>`).join('')}</div>`, { center: true, sub: `Where ${state.sel.size === 1 ? 'this asset is' : 'these assets are'} held`, onMount(m, close) {
    m.addEventListener('click', e => { const b = e.target.closest('[data-ac]'); if (b) { S.bulk(() => state.sel.forEach(id => S.update('Assets', id, { account_id: b.dataset.ac }))); close(); toast('Account assigned'); } }); } });
}
function exportAssets(list) {
  const cols = ['name', 'category', 'asset_type', 'units', 'avg_price', 'invested', 'current_value', 'currency', 'bought_on', 'interest_rate', 'maturity_date', 'geography', 'tags'];
  const q = v => { const x = String(v ?? ''); return /[",\n]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x; };
  const blob = new Blob([[cols.join(','), ...list.map(a => cols.map(c => q(c === 'current_value' ? Math.round(C.assetValue(a)) : a[c])).join(','))].join('\n')], { type: 'text/csv' });
  const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `finora-assets-${C.today()}.csv` });
  document.body.appendChild(link); link.click(); link.remove(); toast(`Exported ${list.length} assets`);
}

// ── Step 1: pick what to add (asset type or loan type) ───────────────
const COMMON = [['Equity', 'Direct Stock', 'chart-candlestick'], ['Equity', 'Equity Mutual Fund', 'chart-pie'], ['Commodities', 'Physical Gold / Silver', 'gem'],
  ['Cash & Savings', 'Savings Account', 'piggy-bank'], ['Debt', 'Bank FD', 'landmark'], ['Real Estate', 'Property', 'house'], ['Debt', 'EPF / VPF', 'briefcase'], ['Debt', 'PPF', 'building']];
const CLASS_ICON = { 'Equity': 'trending-up', 'Debt': 'landmark', 'Real Estate': 'house', 'Commodities': 'coins', 'Cash & Savings': 'wallet', 'Crypto': 'bitcoin', 'Alternatives': 'shapes', 'Other': 'circle-dashed' };
const BASE_LOAN_ICON = { 'Home Loan': 'house', 'Vehicle Loan': 'car', 'Personal Loan': 'user', 'Education Loan': 'graduation-cap', 'Credit Card': 'credit-card', 'Gold Loan': 'gem',
  'Business Loan': 'building-2', 'Friends / Family': 'users', 'Other': 'circle-dashed' };
/** Icon name per loan type — your own types included. */
export const LOAN_ICON = new Proxy(BASE_LOAN_ICON, { get: (o, k) => o[k] || T.customLoanIcon(k) });
const typeIcon = (cls, type) => T.customAssetIcon(cls, type) || CLASS_ICON[cls] || T.classIcon(cls) || 'circle-dashed';
const clsIcon = c => CLASS_ICON[c] || T.classIcon(c) || 'shapes';
export async function openAddPicker(mode = 'asset') {
  const { LIABILITY_TYPES } = await import('../schema.js');
  const { openLoanForm } = await import('./loans.js');
  let q = '', open = '';
  const tile = (cls, type, ic) => `<button type="button" class="type-tile" data-cls="${esc(cls)}" data-type="${esc(type)}"><span class="tt-ic" style="color:${CLASS_COLORS[cls] || 'var(--muted)'};background:color-mix(in srgb, ${CLASS_COLORS[cls] || '#999'} 13%, var(--card))">${lucide(ic)}</span><span>${esc(type)}</span></button>`;
  const body = () => mode === 'liability'
    ? `<p class="flabel">Select loan type</p><div class="type-tiles2">${T.loanTypes().map(t => `<button type="button" class="type-tile" data-loan="${esc(t)}"><span class="tt-ic neg-ic">${lucide(LOAN_ICON[t] || 'circle-dashed')}</span><span>${esc(t)}</span></button>`).join('')}
        <button type="button" class="type-tile new" data-newtype="loan"><span class="tt-ic">${lucide('plus')}</span><span>New loan type</span></button></div>${T.customLoanTypes().length ? '<button type="button" class="link xs" data-mytypes="loan" style="margin-top:.75rem">Edit your loan types →</button>' : ''}`
    : q ? `<div class="type-tiles2">${ASSET_CLASSES.flatMap(c => T.assetTypesFor(c).filter(t => t.toLowerCase().includes(q)).map(t => tile(c, t, typeIcon(c, t)))).join('') || '<p class="hint">No type matches.</p>'}<button type="button" class="type-tile new" data-newtype="asset"><span class="tt-ic">${lucide('plus')}</span><span>Create “${esc(q)}”</span></button></div>`
    : `<p class="micro" style="margin:.25rem 0 .5rem">Common</p><div class="type-tiles2">${COMMON.map(([c, t, ic]) => tile(c, t, ic)).join('')}</div>
       <p class="micro" style="margin:1rem 0 .5rem">All categories</p><div class="type-tiles2">${ASSET_CLASSES.map(c => `<button type="button" class="type-tile ${open === c ? 'on' : ''}" data-open="${esc(c)}"><span class="tt-ic" style="color:${CLASS_COLORS[c]};background:color-mix(in srgb, ${CLASS_COLORS[c] || '#999'} 13%, var(--card))">${lucide(clsIcon(c))}</span><span>${esc(c)}<span class="xs muted" style="display:block">${(ASSET_TYPES[c] || []).length} type${(ASSET_TYPES[c] || []).length === 1 ? '' : 's'}</span></span></button>
         ${open === c ? `<div class="type-sub">${T.assetTypesFor(c).map(t => tile(c, t, typeIcon(c, t))).join('')}<button type="button" class="type-tile new" data-newtype="asset" data-ncls="${esc(c)}"><span class="tt-ic">${lucide('plus')}</span><span>New ${esc(c)} type</span></button></div>` : ''}`).join('')}<button type="button" class="type-tile new" data-newclass><span class="tt-ic">${lucide('plus')}</span><span>New category</span></button></div>${T.customClasses().length ? '<button type="button" class="link xs" data-myclasses style="margin-top:.75rem">Edit your categories →</button>' : ''}`;
  sheet('Add', `<div class="seg full">${[['asset', 'Asset'], ['liability', 'Liability']].map(([k, l]) => `<button type="button" data-mode="${k}" class="${mode === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <p class="page-sub" id="ap-step">Step 1 of 2: select ${mode === 'liability' ? 'loan' : 'asset'} type</p>
    <input type="search" class="search" id="ap-q" placeholder="Search types…" style="width:100%;margin:.25rem 0 .75rem" ${mode === 'liability' ? 'hidden' : ''}><div id="ap-body">${body()}</div>`, { onMount(el, close) {
    const redraw = () => { el.querySelector('#ap-body').innerHTML = body(); el.querySelector('#ap-q').hidden = mode === 'liability'; el.querySelector('#ap-step').textContent = `Step 1 of 2: select ${mode === 'liability' ? 'loan' : 'asset'} type`;
      el.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('on', b.dataset.mode === mode)); };
    el.querySelector('#ap-q').oninput = e => { q = e.target.value.toLowerCase(); redraw(); };
    el.onclick = e => {
      const m = e.target.closest('[data-mode]')?.dataset.mode; if (m) { mode = m; redraw(); return; }
      const o = e.target.closest('[data-open]')?.dataset.open; if (o) { open = open === o ? '' : o; redraw(); return; }
      const ty = e.target.closest('[data-type]'); if (ty) { close(); setTimeout(() => openAssetForm(null, { category: ty.dataset.cls, asset_type: ty.dataset.type }), 260); return; }
      const ln = e.target.closest('[data-loan]')?.dataset.loan; if (ln) { close(); setTimeout(() => openLoanForm(null, { type: ln }), 260); return; }
      const nt = e.target.closest('[data-newtype]'); if (nt) return typeSheet(nt.dataset.newtype, { name: q && nt.dataset.newtype === 'asset' ? el.querySelector('#ap-q').value.trim() : '', cls: nt.dataset.ncls || open || 'Other' }, null, it => {
        close(); setTimeout(() => it.kind === 'loan' ? openLoanForm(null, { type: it.name }) : openAssetForm(null, { category: it.cls, asset_type: it.name }), 260); });
      const mt = e.target.closest('[data-mytypes]'); if (mt) return myTypes(mt.dataset.mytypes, redraw);
      if (e.target.closest('[data-newclass]')) return classSheet(null, it => { open = it.name; redraw(); });
      if (e.target.closest('[data-myclasses]')) return sheet('Your asset categories', `<div class="cm-list">${T.customClasses().map(c => `<button class="cm-row" data-ec="${esc(c.name)}"><span class="tt-ic" style="color:${c.color};background:color-mix(in srgb, ${c.color} 13%, var(--card))">${lucide(c.icon || 'shapes')}</span><span class="grow" style="text-align:left">${esc(c.name)}</span><span class="xs muted">${S.all('Assets').filter(a => a.category === c.name).length} holdings</span></button>`).join('')}</div>`,
        { center: true, onMount(m, cl) { m.querySelector('.cm-list').onclick = ev => { const n = ev.target.closest('[data-ec]')?.dataset.ec; if (n) { cl(); classSheet(T.customClasses().find(c => c.name === n), () => redraw()); } }; } });
    };
  } });
}

/** Create or edit your own asset category (class) with a colour and icon — then add types inside it. */
function classSheet(existing, onDone) {
  let ic = existing?.icon || 'shapes';
  sheet(existing ? 'Edit category' : 'New asset category', `<form class="form" id="ncf">
    <div class="row gap" style="align-items:center"><button type="button" class="tt-ic big" id="nc-prev" aria-label="Change icon"></button><label class="grow" style="margin:0">Name *<input name="name" required maxlength="30" value="${esc(existing?.name || '')}" placeholder="e.g. Collectibles, Business, Vehicles"></label></div>
    <p class="flabel">Icon</p><button type="button" class="picker" id="nc-ic"><span id="nc-icn">${lucide(ic, 'icon-svg i16')} ${esc(ic.replace(/-/g, ' '))}</span>${icon('chev', 'icon-svg i16 muted')}</button>
    <p class="flabel">Colour</p>${colorField('color', existing?.color || '#7c3aed')}
    <p class="hint">It shows in allocation, targets and filters like the built-in ones. Add types inside it next (or just use “Other”).</p>
    <div class="row gap" style="margin-top:1rem"><button type="button" class="btn ghost grow" data-close>Cancel</button><button class="btn grow">${existing ? 'Save' : 'Create'}</button></div></form>`, { onMount(el, close) {
    const f = el.querySelector('#ncf');
    const prev = () => { const c = f.color.value, p = el.querySelector('#nc-prev'); p.style.color = c; p.style.background = `color-mix(in srgb, ${c} 13%, var(--card))`; p.innerHTML = lucide(ic); };
    prev(); bindColorFields(el, prev);
    const choose = () => pickIcon({ current: ic, color: f.color.value }, n => { ic = n; el.querySelector('#nc-icn').innerHTML = `${lucide(ic, 'icon-svg i16')} ${esc(ic.replace(/-/g, ' '))}`; prev(); });
    el.querySelector('#nc-ic').onclick = choose; el.querySelector('#nc-prev').onclick = choose;
    f.onsubmit = e => { e.preventDefault(); const name = f.name.value.trim(); if (!name) return;
      if (ASSET_CLASSES.some(c => c.toLowerCase() === name.toLowerCase()) && name !== existing?.name) return toast('That category already exists', 'err');
      T.saveClass({ name, color: f.color.value, icon: ic }, existing?.name); close(); toast(existing ? 'Saved' : `“${name}” created`); onDone?.({ name }); };
  } });
}

/** Create or edit your own asset / loan type, with an icon. Loans use the red liability style; assets use their class colour. */
function typeSheet(kind, preset = {}, existing = null, onDone) {
  let ic = existing?.icon || (kind === 'loan' ? 'hand-coins' : CLASS_ICON[preset.cls] || 'circle-dashed'), cls = existing?.cls || preset.cls || 'Other';
  const col = () => kind === 'loan' ? 'var(--neg)' : CLASS_COLORS[cls] || '#64748b';
  const prev = el => { const p = el.querySelector('#nt-prev'); p.style.color = col(); p.style.background = `color-mix(in srgb, ${col()} 13%, var(--card))`; p.innerHTML = lucide(ic); };
  sheet(existing ? 'Edit type' : kind === 'loan' ? 'New loan type' : 'New asset type', `<form class="form" id="ntf">
    <div class="row gap" style="align-items:center"><button type="button" class="tt-ic big" id="nt-prev" aria-label="Change icon"></button><label class="grow" style="margin:0">Name *<input name="name" required maxlength="40" value="${esc(existing?.name || preset.name || '')}" placeholder="${kind === 'loan' ? 'e.g. Two-wheeler loan, Office advance' : 'e.g. Chit fund, Art, P2P lending'}"></label></div>
    ${kind === 'asset' ? `<label>Asset class<select name="cls">${options(ASSET_CLASSES, cls)}</select><span class="hint" style="margin:0">Decides where it counts in allocation and which colour it uses.</span></label>` : '<p class="hint">Works like every other loan: EMI, schedule, prepayment calculator and payments.</p>'}
    <p class="flabel">Icon</p><button type="button" class="picker" id="nt-ic"><span id="nt-icn">${lucide(ic, 'icon-svg i16')} ${esc(ic.replace(/-/g, ' '))}</span>${icon('chev', 'icon-svg i16 muted')}</button>
    <div class="row gap" style="margin-top:1rem"><button type="button" class="btn ghost grow" data-close>Cancel</button><button class="btn grow">${existing ? 'Save' : 'Create & continue'}</button></div></form>`, { center: true, onMount(el, close) {
    const f = el.querySelector('#ntf'); prev(el);
    f.cls?.addEventListener('change', () => { cls = f.cls.value; prev(el); });
    const choose = () => pickIcon({ current: ic, color: kind === 'loan' ? '#dc2626' : CLASS_COLORS[cls] }, n => { ic = n; el.querySelector('#nt-icn').innerHTML = `${lucide(ic, 'icon-svg i16')} ${esc(ic.replace(/-/g, ' '))}`; prev(el); });
    el.querySelector('#nt-ic').onclick = choose; el.querySelector('#nt-prev').onclick = choose;
    f.onsubmit = e => { e.preventDefault(); const name = f.name.value.trim(); if (!name) return;
      const taken = kind === 'loan' ? T.loanTypes() : T.assetTypesFor(cls);
      if (taken.some(t => t.toLowerCase() === name.toLowerCase()) && name !== existing?.name) return toast('That type already exists', 'err');
      const item = kind === 'loan' ? { name, icon: ic } : { name, cls, icon: ic };
      T.saveCustomType(kind, item, existing?.name); close(); toast(existing ? 'Type saved' : `“${name}” created`); onDone?.({ ...item, kind }); };
  } });
}
function myTypes(kind, redraw) {
  const list = () => kind === 'loan' ? T.customLoanTypes() : T.customAssetTypes();
  const draw = el => { el.querySelector('.sheet-body').innerHTML = `<div class="cm-list">${list().map((t, i) => `<div class="cm-row" data-i="${i}"><span class="tt-ic" style="color:${kind === 'loan' ? 'var(--neg)' : CLASS_COLORS[t.cls]};background:color-mix(in srgb, ${kind === 'loan' ? 'var(--neg)' : CLASS_COLORS[t.cls]} 13%, var(--card))">${lucide(t.icon)}</span>
    <div class="grow"><b style="font-weight:500">${esc(t.name)}</b><span class="xs muted" style="display:block">${kind === 'loan' ? 'Loan' : esc(t.cls)} · used by ${T.typeInUse(kind, t)}</span></div><button class="icon-btn sm" data-del="${i}" aria-label="Delete">${lucide('trash-2', 'icon-svg i16')}</button></div>`).join('') || '<p class="muted small">No types of your own yet.</p>'}</div>`; };
  sheet(kind === 'loan' ? 'Your loan types' : 'Your asset types', '', { onMount(el) { draw(el);
    el.querySelector('.sheet-body').onclick = async e => { const d = e.target.closest('[data-del]'); const t = list()[d?.dataset.del ?? e.target.closest('[data-i]')?.dataset.i]; if (!t) return;
      if (d) { const n = T.typeInUse(kind, t); if (n) return toast(`${n} ${kind === 'loan' ? 'loan' : 'holding'}${n > 1 ? 's use' : ' uses'} it — change ${n > 1 ? 'their' : 'its'} type first`, 'err');
        if (await confirmBox(`Delete “${t.name}”?`)) { T.removeCustomType(kind, t); draw(el); redraw(); } return; }
      typeSheet(kind, {}, t, () => { draw(el); redraw(); }); };
  } });
}

// ── Live price link inside the asset form ───────────────────────────
function liveLink(el, f, typeSel, a) {
  const box = el.querySelector('#af-link'), q = el.querySelector('#af-q'), res = el.querySelector('#af-res'), linked = el.querySelector('#af-linked'), priceP = el.querySelector('#af-price');
  let kind = null, timer = null, manualInv = !!a.invested && !a.ticker, autoName = '';
  const MKT = { all: 'All', india: 'India', us: 'US', global: 'Global' };
  let market = 'all';
  const chips = document.createElement('div'); chips.className = 'mkt-chips'; chips.setAttribute('role', 'tablist');
  box.insertBefore(chips, box.querySelector('.link-box'));
  const drawChips = () => { chips.innerHTML = Object.entries(MKT).map(([k, l]) => `<button type="button" role="tab" data-mkt="${k}" class="${market === k ? 'on' : ''}" aria-selected="${market === k}">${l}</button>`).join('');
    chips.hidden = !!f.ticker.value || kind === 'crypto'; };
  chips.addEventListener('click', e => { const m = e.target.closest('[data-mkt]')?.dataset.mkt; if (!m) return; market = m; drawChips(); q.focus(); if (q.value.trim().length >= 2) q.dispatchEvent(new Event('input')); });
  const mfHtml = (grp, i) => { const v = grp.variants[0];
    return `<button type="button" class="res" data-code="AMFI:${v.code}" data-name="${esc(v.name)}" data-p="${v.nav || ''}" data-d="${v.date || ''}"><b>${esc(grp.base)}</b> <span class="xs muted">(${v.code})</span>
      <span class="xs muted" style="display:block">${esc(['Mutual fund', v.plan, v.option].filter(Boolean).join(' · '))}${v.recommended ? ' <span class="rec">Recommended</span>' : ''}${v.nav ? ` · NAV ₹${v.nav}${v.date ? ` (${niceDate(v.date)})` : ''}` : ''}</span></button>
      ${grp.variants.length > 1 ? `<button type="button" class="more-v" data-more="${i}-${v.code}">${icon('chev', 'icon-svg i12')} ${grp.variants.length - 1} more option${grp.variants.length > 2 ? 's' : ''}</button>
      <div class="variants" data-vars="${i}-${v.code}" hidden>${grp.variants.slice(1).map(x => `<button type="button" class="res sub" data-code="AMFI:${x.code}" data-name="${esc(x.name)}" data-p="${x.nav || ''}" data-d="${x.date || ''}"><span class="truncate" style="display:block">${esc(x.name)}</span><span class="xs muted">${esc([x.plan, x.option].filter(Boolean).join(' · '))}${x.nav ? ` · NAV ₹${x.nav}${x.date ? ` (${niceDate(x.date)})` : ''}` : ''}</span></button>`).join('')}</div>` : ''}`; };
  /** Picking a fund while the type says "Direct Stock" (or a stock while it says "Mutual Fund") switches the product type to match. */
  const matchType = code => {
    const isMF = code.startsWith('AMFI:'), opts = [...typeSel.options].map(o => o.value);
    const want = isMF ? (kind === 'mf' ? null : opts.find(o => /^equity mutual fund$/i.test(o)) || opts.find(o => /mutual fund|index fund/i.test(o)))
      : code.startsWith('CG:') || kind === 'stock' ? null : opts.find(o => o === 'ETF' && /etf|bees/i.test(code)) || opts.find(o => o === 'Direct Stock');
    if (want && typeSel.value !== want) { typeSel.value = want; typeSel.dispatchEvent(new Event('change')); }
  };
  const fmtP = (p, cur) => cur && cur !== 'INR' ? `${cur} ${Number(p).toLocaleString('en-IN', { maximumFractionDigits: 4 })}` : `₹${Number(p).toLocaleString('en-IN', { maximumFractionDigits: 4 })}`;
  const recalc = () => {
    const u = Number(f.units.value) || 0, avg = Number(f.avg_price.value) || 0, p = Number(f.last_price.value) || 0;
    if (u && avg && !manualInv) f.invested.value = Math.round(u * avg * 100) / 100;
    if (u && p) f.current_value.value = Math.round(u * p * 100) / 100;
  };
  f.invested.addEventListener('input', () => { manualInv = true; });
  f.units.addEventListener('input', recalc); f.avg_price.addEventListener('input', recalc);
  const showLinked = () => {
    const t = f.ticker.value;
    linked.innerHTML = t ? `<span class="linked"><b class="truncate">${esc(f.name.value || t)}</b><span class="xs muted">${esc(t.replace(/^(AMFI|CG):/, ''))}</span><span class="src">${PX.sourceLabel(t)}</span><button type="button" class="mini" data-unlink aria-label="Remove link">${icon('x', 'icon-svg i14')}</button></span>` : '';
    q.hidden = !!t; el.querySelector('#af-link-h').hidden = !!t; drawChips?.();
    priceP.innerHTML = t && Number(f.last_price.value) ? `<span class="pos">● Live price ${fmtP(f.last_price.value, f.currency.value)}</span><span class="muted"> · ${esc(f.price_at.value || C.today())}</span>` : t ? '<span class="muted">Price updates when you sync with Google.</span>' : '';
  };
  const sync = () => {
    kind = PX.linkKind(typeSel.value);
    box.hidden = !kind;
    q.placeholder = kind === 'mf' ? 'Search fund, e.g. UTI Nifty 50…' : kind === 'crypto' ? 'Search coin (e.g. bitcoin)…' : 'Search stock, ETF or fund (e.g. Reliance, QQQM, Samsung)…';
    if (kind === 'crypto') el.querySelector('#af-u-l').textContent = 'Quantity';
    if (kind === 'mf' && market === 'us' || kind === 'mf' && market === 'global') market = 'india';
    if (!kind && f.ticker.value) { f.ticker.value = ''; f.last_price.value = ''; }
    showLinked();
  };
  typeSel.addEventListener('change', sync); el.querySelector('#af-cat').addEventListener('change', () => setTimeout(sync));
  sync();
  const pick = async (code, name, cur, geo, price, date) => {
    f.ticker.value = code;
    if (!f.name.value || f.name.value === autoName) { f.name.value = name; autoName = name; }
    if (cur && f.currency.value !== cur) { f.currency.value = cur; f.currency.dispatchEvent(new Event('change')); }
    if (geo && f.geography) f.geography.value = geo;
    f.last_price.value = price || ''; f.price_at.value = date || '';
    res.hidden = true; q.value = ''; showLinked(); recalc();
    if (!price) {
      try {
        const src = PX.sourceOf(code);
        const qd = src === 'AMFI' ? await PX.quoteMF(code.slice(5)) : src === 'CG' ? (await PX.quoteCrypto([code.slice(3)]))[code.slice(3)] : (await PX.quoteStocks([code]))[code];
        if (qd?.price && f.ticker.value === code) { f.last_price.value = qd.price; f.price_at.value = qd.date || C.today(); if (qd.currency && /^[A-Z]{3}$/.test(qd.currency) && qd.currency !== 'GBX' && f.currency.value !== qd.currency) { f.currency.value = qd.currency; f.currency.dispatchEvent(new Event('change')); } showLinked(); recalc(); }
      } catch {}
    }
  };
  const draw = (html) => { res.innerHTML = html; res.hidden = !html; };
  q.addEventListener('input', () => {
    clearTimeout(timer);
    const term = q.value.trim();
    if (term.length < 2) return draw('');
    draw('<p class="hint" style="padding:.5rem .75rem">Searching…</p>');
    timer = setTimeout(async () => {
      try {
        if (kind === 'crypto') {
          const list = await PX.searchCrypto(term);
          draw(list.map(c => `<button type="button" class="res" data-code="${c.code}" data-name="${esc(c.name)}" data-cur="INR"><b>${esc(c.name)}</b><span class="xs muted" style="display:block">${esc(c.sym)}${c.rank ? ' · #' + c.rank : ''} · CoinGecko</span></button>`).join('') || '<p class="hint" style="padding:.5rem .75rem">No coin found.</p>');
        } else {
          // Stocks, ETFs and Indian mutual funds together, narrowed by the market chips (All · India · US · Global).
          const wantMF = (market === 'all' || market === 'india') && term.length >= 3;
          const [list, funds] = await Promise.all([PX.searchStocks(term, market), wantMF ? PX.searchMF(term).catch(() => []) : []]);
          if (q.value.trim() !== term) return;                                  // a newer search is on its way
          const stocks = list.map(s => s.direct ? `<button type="button" class="res direct" data-code="${esc(s.code)}" data-name="${esc(s.code)}" data-cur="${s.cur}" data-geo="${s.geo}" data-direct="1"><b>Use ${esc(s.code)}</b><span class="xs muted" style="display:block">Google Finance code · ${esc(s.ex)}${s.geo && s.geo !== 'Other' ? ' · ' + esc(s.geo) : ''} — we'll check it with Google</span></button>`
            : `<button type="button" class="res" data-code="${esc(s.code)}" data-name="${esc(s.name)}" data-cur="${s.cur}" data-geo="${s.geo}"><b>${esc(s.name)}</b><span class="xs muted" style="display:block">${esc(s.sym)} · ${esc(s.ex)}${s.geo && s.geo !== 'India' && s.geo !== 'USA' ? ' · ' + esc(s.geo) : ''}${s.etf ? ' · ETF' : ''}${s.cur && s.cur !== 'INR' && s.cur !== 'USD' ? ' · ' + esc(s.cur) : ''}</span></button>`).join('');
          const mfs = funds.slice(0, kind === 'mf' ? 6 : 4).map(mfHtml).join('');
          const head = t => `<p class="res-head">${t}</p>`;
          const parts = kind === 'mf' ? [mfs && head('Mutual funds · AMFI'), mfs, stocks && head('Stocks & ETFs'), stocks] : [stocks && head('Stocks & ETFs'), stocks, mfs && head('Mutual funds · AMFI'), mfs];
          draw(parts.filter(Boolean).join('')
            || `<p class="hint" style="padding:.5rem .75rem">Nothing found${market !== 'all' ? ` in ${MKT[market]} — try All` : ''}. You can also type the Google Finance code, e.g. NSE:GOLDBEES, NASDAQ:QQQM, KRX:005930 or 005930:KRX (from a Google Finance link).</p>`);
        }
      } catch (e) { draw(`<p class="hint neg" style="padding:.5rem .75rem">Search failed (${esc(e.message)}). Check your internet connection.</p>`); }
    }, 300);
  });
  res.addEventListener('click', e => {
    const m = e.target.closest('[data-more]'); if (m) { const v = res.querySelector(`[data-vars="${m.dataset.more}"]`); v.hidden = !v.hidden; m.classList.toggle('open', !v.hidden); return; }
    const b = e.target.closest('[data-code]'); if (!b) return;
    if (b.dataset.direct && S.getBackend()?.quotes) {             // a typed Google Finance code: ask Google for its name, currency and price
      b.querySelector('.xs').textContent = 'Checking with Google Finance…';
      PX.checkCode(b.dataset.code).then(r => {
        if (!r) { b.querySelector('.xs').textContent = 'Google Finance doesn\'t know this code — check the exchange and symbol'; return; }
        matchType(b.dataset.code); pick(b.dataset.code, r.name || b.dataset.code, r.currency === 'GBX' ? 'GBP' : (r.currency || b.dataset.cur), b.dataset.geo, r.currency === 'GBX' ? r.price / 100 : r.price, C.today());
      }).catch(() => pick(b.dataset.code, b.dataset.code, b.dataset.cur, b.dataset.geo));
      return;
    }
    matchType(b.dataset.code);
    pick(b.dataset.code, b.dataset.name, b.dataset.cur || (b.dataset.code.startsWith('AMFI:') ? 'INR' : ''), b.dataset.geo || (b.dataset.code.startsWith('AMFI:') ? 'India' : ''), b.dataset.p, b.dataset.d);
  });
  linked.addEventListener('click', e => { if (e.target.closest('[data-unlink]')) { f.ticker.value = ''; f.last_price.value = ''; f.price_at.value = ''; showLinked(); q.focus(); } });
}

/** Custom order: two tabs, Classes and Holdings. Press and hold a row (or grab ⠿ with a mouse), it lifts, and the others slide
 *  out of its way as you move; let go to drop it. A quick swipe still scrolls the list. Saved per profile; Sort switches to it. */
/** Custom order sheet, also reachable from Settings → Investing. */
export const openOrderSheet = () => orderSheet(C.activeAssets(), null);
function orderSheet(active, el) {
  const o = order(), cats = [...new Set(active.map(a => a.category))].sort((x, y) => clsRank(x) - clsRank(y));
  const byPos = (x, y) => (o.ids.has(x.id) ? o.ids.get(x.id) : 1e6 - C.assetValue(x) / 1e12) - (o.ids.has(y.id) ? o.ids.get(y.id) : 1e6 - C.assetValue(y) / 1e12);
  const grip = `<span class="dd-h" aria-hidden="true"><svg class="icon-svg i16" viewBox="0 0 24 24"><circle cx="9" cy="6" r="1.5"/><circle cx="15" cy="6" r="1.5"/><circle cx="9" cy="12" r="1.5"/><circle cx="15" cy="12" r="1.5"/><circle cx="9" cy="18" r="1.5"/><circle cx="15" cy="18" r="1.5"/></svg></span>`;
  const mv = n => `<button type="button" class="dd-mv" data-mv="-1" aria-label="Move ${esc(n)} up">${icon('up', 'icon-svg i14')}</button><button type="button" class="dd-mv" data-mv="1" aria-label="Move ${esc(n)} down">${icon('down', 'icon-svg i14')}</button>`;
  const tot = c => active.filter(a => a.category === c).reduce((x, a) => x + C.assetValue(a), 0);
  let tab = 'cls';
  sheet('Custom order', `<div class="dd">
    <div class="wseg dd-tabs"><button type="button" data-ddtab="cls" class="on">Classes</button><button type="button" data-ddtab="items">Holdings</button></div>
    <p class="hint dd-tip">Press and hold a row, then move it up or down. ${matchMedia('(pointer: fine)').matches ? 'With a mouse, drag ⠿ or use the arrows.' : ''}</p>
    <div class="dd-pane" data-pane="cls"><div class="dd-box dd-cls">${cats.map(c => `<div class="dd-item dd-crow" data-c="${esc(c)}"><span class="dd-dot" style="background:${CLASS_COLORS[c] || '#999'}"></span>
        <span class="grow" style="min-width:0"><b>${esc(c)}</b><span class="xs muted">${active.filter(a => a.category === c).length} holding${active.filter(a => a.category === c).length === 1 ? "" : "s"} · ${inr(tot(c))}</span></span>${mv(c)}${grip}</div>`).join('')}</div></div>
    <div class="dd-pane" data-pane="items" hidden>${cats.map(c => { const xs = active.filter(a => a.category === c).sort(byPos);
      return `<p class="pk-h"><span class="dd-dot" style="background:${CLASS_COLORS[c] || '#999'}"></span>${esc(c)}</p><div class="dd-box" data-c="${esc(c)}">${xs.map(a => `<div class="dd-item" data-id="${a.id}"><span class="grow" style="min-width:0"><b class="truncate">${esc(a.name)}</b><span class="xs muted">${esc(a.asset_type)} · ${inr(C.assetValue(a))}</span></span>${mv(a.name)}${grip}</div>`).join('')}</div>`; }).join('')}</div>
    <div class="pk-foot"><button type="button" class="btn ghost" data-ddreset>Reset</button><button type="button" class="btn grow" data-ddsave>Save order</button></div></div>`, { onMount(m, close) {
    const scroller = m.closest('.sheet')?.querySelector('.sheet-body') || m;
    m.addEventListener('click', e => {
      const t = e.target.closest('[data-ddtab]'); if (t) { tab = t.dataset.ddtab; m.querySelectorAll('[data-ddtab]').forEach(b => b.classList.toggle('on', b === t)); m.querySelectorAll('.dd-pane').forEach(p => p.hidden = p.dataset.pane !== tab); return; }
      const b = e.target.closest('[data-mv]'); if (!b) return;
      const it = b.closest('.dd-item'), dir = Number(b.dataset.mv), sib = dir < 0 ? it.previousElementSibling : it.nextElementSibling;
      if (sib) { const r0 = it.getBoundingClientRect().top; dir < 0 ? sib.before(it) : sib.after(it); slideFrom(it, r0); slideFrom(sib, sib.getBoundingClientRect().top + (dir < 0 ? -1 : 1) * it.offsetHeight); b.focus(); }
    });
    sortable(m, scroller);
    m.querySelector('[data-ddsave]').onclick = () => {
      const keep = (S.settingJSON('asset_order', {}).ids || []).filter(id => !active.some(a => a.id === id));   // closed holdings keep their place
      const clsOrder = [...m.querySelectorAll('.dd-crow')].map(x => x.dataset.c), ids = clsOrder.flatMap(c => [...m.querySelectorAll(`.dd-box[data-c="${CSS.escape(c)}"] .dd-item`)].map(x => x.dataset.id));
      S.setSetting('asset_order', JSON.stringify({ cls: clsOrder, ids: [...ids, ...keep] }));
      state.sort = 'custom'; localStorage.setItem('mm_asort', 'custom'); close(); toast('Custom order saved'); if (el) renderAssets(el); };
    m.querySelector('[data-ddreset]').onclick = () => { S.setSetting('asset_order', ''); state.sort = 'value-d'; localStorage.setItem('mm_asort', 'value-d'); close(); toast('Back to value order'); if (el) renderAssets(el); };
  } });
}
/** Animate a row from where it was (top px) to where it is now. */
function slideFrom(x, top0) { const d = top0 - x.getBoundingClientRect().top; if (!d) return; x.style.transition = 'none'; x.style.transform = `translateY(${d}px)`; x.offsetHeight; x.style.transition = 'transform .18s ease'; x.style.transform = ''; setTimeout(() => { x.style.transition = ''; }, 200); }
/** Drag to reorder inside each .dd-box. Touch: hold ~0.3 s to pick up (a quick swipe scrolls). Mouse: drag ⠿ straight away. */
function sortable(root, scroller) {
  let drag = null, timer = 0, start = null;
  const begin = (it, y) => {
    const box = it.parentElement, kids = [...box.children], i0 = kids.indexOf(it), rs = kids.map(k => k.getBoundingClientRect());
    const gap = kids.length > 1 ? (i0 < kids.length - 1 ? rs[i0 + 1].top - rs[i0].bottom : rs[i0].top - rs[i0 - 1].bottom) : 0;
    drag = { it, box, kids, i0, to: i0, rs, h: rs[i0].height + Math.max(0, gap), y0: y, s0: scroller.scrollTop, y, raf: 0 };
    it.classList.add('dd-lift'); root.classList.add('dd-dragging'); kids.forEach(k => k !== it && k.classList.add('dd-shift'));
    navigator.vibrate?.(12);
    const tick = () => { if (!drag) return; const r = scroller.getBoundingClientRect(), edge = 64;
      const v = drag.y < r.top + edge ? -Math.ceil((r.top + edge - drag.y) / 6) : drag.y > r.bottom - edge ? Math.ceil((drag.y - (r.bottom - edge)) / 6) : 0;
      if (v) { scroller.scrollTop += v; move(drag.y); } drag.raf = requestAnimationFrame(tick); };
    drag.raf = requestAnimationFrame(tick);
  };
  const move = y => {
    const d = drag; d.y = y; const dy = y - d.y0 + (scroller.scrollTop - d.s0);
    const lo = d.rs[0].top - d.rs[d.i0].top - 12, hi = d.rs.at(-1).bottom - d.rs[d.i0].bottom + 12;   // stay inside its own list
    const cy = Math.max(lo, Math.min(hi, dy));
    d.it.style.transform = `translateY(${cy}px) scale(1.02)`;
    const mid = d.rs[d.i0].top + d.rs[d.i0].height / 2 + cy, m = j => d.rs[j].top + d.rs[j].height / 2; let to = d.i0;
    for (let j = d.i0 + 1; j < d.rs.length; j++) if (mid > m(j)) to = j;
    if (to === d.i0) for (let j = 0; j < d.i0; j++) if (mid < m(j)) { to = j; break; }
    d.to = to;
    d.kids.forEach((k, j) => { if (k === d.it) return; k.style.transform = j > d.i0 && j <= to ? `translateY(${-d.h}px)` : j < d.i0 && j >= to ? `translateY(${d.h}px)` : ''; });
  };
  const end = () => {
    clearTimeout(timer); timer = 0; start = null; if (!drag) return;
    const d = drag; drag = null; cancelAnimationFrame(d.raf);
    const top0 = d.it.getBoundingClientRect().top;
    d.kids.forEach(k => { k.classList.remove('dd-shift'); k.style.transition = 'none'; k.style.transform = ''; });
    if (d.to !== d.i0) { const ref = d.kids[d.to]; d.to > d.i0 ? ref.after(d.it) : ref.before(d.it); }
    d.it.classList.remove('dd-lift'); root.classList.remove('dd-dragging'); slideFrom(d.it, top0);
    requestAnimationFrame(() => d.kids.forEach(k => { if (k !== d.it) k.style.transition = ''; }));
  };
  // Touch: long-press to pick up; moving first means you wanted to scroll.
  root.addEventListener('touchstart', e => {
    const it = e.target.closest('.dd-item'); if (!it || e.touches.length > 1 || e.target.closest('button')) return;
    const t = e.touches[0]; start = { x: t.clientX, y: t.clientY };
    const onHandle = !!e.target.closest('.dd-h');
    timer = setTimeout(() => { timer = 0; begin(it, start.y); }, onHandle ? 120 : 320);
  }, { passive: true });
  root.addEventListener('touchmove', e => {
    const t = e.touches[0];
    if (drag) { e.preventDefault(); move(t.clientY); return; }
    if (timer && start && Math.hypot(t.clientX - start.x, t.clientY - start.y) > 8) { clearTimeout(timer); timer = 0; }
  }, { passive: false });
  root.addEventListener('touchend', end); root.addEventListener('touchcancel', end);
  root.addEventListener('contextmenu', e => { if (e.target.closest('.dd-item')) e.preventDefault(); });
  // Mouse / pen: grab the handle.
  root.addEventListener('pointerdown', e => {
    if (e.pointerType === 'touch' || e.button !== 0) return; const h = e.target.closest('.dd-h'); if (!h) return;
    e.preventDefault(); begin(h.closest('.dd-item'), e.clientY);
    const mm = ev => move(ev.clientY), up = () => { window.removeEventListener('pointermove', mm); window.removeEventListener('pointerup', up); end(); };
    window.addEventListener('pointermove', mm); window.addEventListener('pointerup', up);
  });
}
