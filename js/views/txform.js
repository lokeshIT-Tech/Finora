// Add / edit an expense or income (grouped rows, category grid, calculator, repeat), a transfer, or several entries at once.
import * as LA from '../loanadd.js';
import * as S from '../store.js';
import { today, categoryOf, ruleFor, activeAccounts, accountBalance } from '../calc.js';
import * as C2 from '../calc.js';
import { sheet, esc, options, toast, confirmBox, menu, inr } from '../ui.js';
import { icon } from '../icons.js';
import { catBadge, lucide, accGlyph } from '../caticons.js';
import { ACC_EMOJI } from '../cats.js';
import * as SCH from '../schedule.js';

const defaultAcc = () => (S.all('Accounts').find(a => a.is_default && !a.archived) || S.all('Accounts').find(a => !a.archived))?.id || '';
const accLabel = id => { const a = S.get('Accounts', id); return a ? `<span class="acc-pill">${accGlyph(a, ACC_EMOJI[a.type])} ${esc(a.name)}</span>` : '<span class="muted">None</span>'; };
const fmtDate = d => new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

/** Category grid in its own sheet. Calls onPick(name). */
export function pickCategory(kind, current, onPick) {
  let q = '';
  const draw = el => {
    const list = S.categories(kind).filter(c => !c.hidden || c.name === current).filter(c => !q || c.name.toLowerCase().includes(q));
    el.querySelector('.cat-grid').innerHTML = list.map(c => `<button type="button" data-c="${esc(c.name)}" class="${c.name === current ? 'on' : ''}">${catBadge(c.name, kind === 'income' ? 'Income' : 'Expense', 'lg')}<span>${esc(c.name)}</span></button>`).join('')
      || '<p class="hint">No category matches. Tap + to add it.</p>';
  };
  sheet('Pick a category', `<div class="row gap" style="justify-content:flex-end;margin-bottom:.75rem"><input type="search" class="search cat-q" placeholder="Search…" hidden style="flex:1;width:auto">
      <button type="button" class="btn ghost sq-btn" data-s aria-label="Search">${icon('search')}</button><button type="button" class="btn ghost sq-btn" data-new aria-label="New category">${icon('plus')}</button>
      <button type="button" class="btn ghost sq-btn" data-manage aria-label="Manage categories">${icon('sliders')}</button></div>
      <form class="new-cat" hidden><p class="flabel" style="margin-top:0">New ${kind} category</p><div class="row gap"><input class="search" name="n" placeholder="e.g. Pets, Gifts, Fuel" maxlength="40" style="flex:1;width:auto" required>
        <button type="button" class="btn ghost small" data-nc-cancel>Cancel</button><button class="btn small">Add</button></div></form><div class="cat-grid"></div>`,
  { onMount(el, close) {
    draw(el);
    const qi = el.querySelector('.cat-q');
    el.querySelector('[data-s]').onclick = () => { qi.hidden = !qi.hidden; if (!qi.hidden) qi.focus(); else { q = ''; qi.value = ''; draw(el); } };
    qi.oninput = () => { q = qi.value.toLowerCase(); draw(el); };
    const nc = el.querySelector('.new-cat');
    el.querySelector('[data-new]').onclick = () => import('./catmanager.js').then(m => m.editCategory(null, kind, name => { if (name) { close(); onPick(name); } }));
    el.querySelector('[data-manage]').onclick = () => import('./catmanager.js').then(m => m.openCatManager(kind, () => { if (document.body.contains(el)) draw(el); }));
    el.querySelector('[data-nc-cancel]').onclick = () => { nc.hidden = true; };
    nc.onsubmit = e => {
      e.preventDefault();
      const name = nc.n.value.trim(); if (!name) return;
      const exists = S.categories(kind).find(c => c.name.toLowerCase() === name.toLowerCase());
      if (!exists) S.add('Categories', { id: S.newId('Categories'), kind, name, exempt: false, hidden: false, custom: true, sort_order: 100 + S.categories(kind).length });
      close(); toast(exists ? `Using ${exists.name}` : `Category “${name}” added`); onPick(exists?.name || name);
    };
    el.querySelector('.cat-grid').onclick = e => { const c = e.target.closest('[data-c]')?.dataset.c; if (c) { close(); onPick(c); } };
  } });
}

/** Small calculator under the amount; returns the result to set(). */
function calculator(anchor, start, set) {
  document.querySelector('.calc-pop')?.remove();
  const pop = document.createElement('div'); pop.className = 'calc-pop';
  let expr = start ? String(start) : '';
  const keys = ['C', '⌫', '%', '÷', '7', '8', '9', '×', '4', '5', '6', '−', '1', '2', '3', '+', '0', '00', '.', '='];
  pop.innerHTML = `<div class="calc-screen"><span class="calc-expr"></span><b class="calc-res"></b></div><div class="calc-keys">${keys.map(k => `<button type="button" data-k="${k}" class="${k === '=' ? 'eq' : /[÷×−+%]/.test(k) ? 'op' : k === 'C' || k === '⌫' ? 'fn' : ''}">${k}</button>`).join('')}</div>`;
  document.body.appendChild(pop);
  const place = () => {
    const r = anchor.getBoundingClientRect(), h = pop.offsetHeight, w = Math.min(320, innerWidth - 24);
    pop.style.width = w + 'px';
    pop.style.left = Math.max(12, Math.min(innerWidth - w - 12, r.right - w)) + 'px';
    const above = r.top - h - 8, below = r.bottom + 8;
    pop.style.top = (above >= 12 ? above : Math.min(below, innerHeight - h - 12)) + 'px';   // open above the amount when there's room
  };
  place(); addEventListener('resize', place);
  const evaluate = () => {
    const js = expr.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/(\d+(?:\.\d+)?)%/g, '($1/100)');
    if (!/^[\d+\-*/.() ]*$/.test(js) || !js) return null;
    try { const v = Function(`"use strict";return (${js})`)(); return Number.isFinite(v) ? Math.round(v * 100) / 100 : null; } catch { return null; }
  };
  const draw = () => { pop.querySelector('.calc-expr').textContent = expr || '0'; const v = evaluate(); pop.querySelector('.calc-res').textContent = v != null && /[÷×−+%]/.test(expr) ? '= ' + v : ''; };
  draw();
  const close = () => { pop.remove(); document.removeEventListener('pointerdown', out, true); removeEventListener('resize', place); document.removeEventListener('keydown', key); };
  const out = e => { if (!pop.contains(e.target) && !e.target.closest('[data-calc]')) close(); };
  const key = e => { const k = { '*': '×', '/': '÷', '-': '−', Enter: '=', Backspace: '⌫', Escape: 'esc' }[e.key] || e.key;
    if (k === 'esc') { e.stopPropagation(); return close(); }
    const b = pop.querySelector(`[data-k="${CSS.escape(k)}"]`); if (b) { e.preventDefault(); b.click(); } };
  document.addEventListener('keydown', key);
  setTimeout(() => document.addEventListener('pointerdown', out, true));
  pop.onclick = e => {
    const k = e.target.closest('[data-k]')?.dataset.k; if (!k) return;
    if (k === 'C') expr = ''; else if (k === '⌫') expr = expr.slice(0, -1);
    else if (k === '=') { const v = evaluate(); if (v != null) { set(v); close(); return; } }
    else expr += k;
    draw();
  };
}

export function openTxForm(existing = null, defaults = {}) {
  // The cash side of a buy, sell, dividend or repayment is edited through its trade, so the holding stays in step.
  const trd = existing?.id && S.all('Trades').find(x => x.tx_id === existing.id);
  if (trd) return import('./assets.js').then(m => m.editTrade(trd));
  // Temporary money on a liability has its own small form.
  if (existing?.id && LA.isTemp(existing) && S.get('Liabilities', LA.tempLiabId(existing))) return import('./loans.js').then(m => m.openTempForm(S.get('Liabilities', LA.tempLiabId(existing)), existing.type === 'Income' ? 'take' : 'return', existing, { fromTx: !defaults.fromLoan }));
  // A loan amount added to a liability is edited from its liability, so the amount owed stays in step.
  if (existing?.id && C2.isLiabAdd(existing) && S.get('Liabilities', C2.liabId(existing))) return import('./loans.js').then(m => m.openLoanAmountForm(S.get('Liabilities', C2.liabId(existing)), existing, { fromTx: !defaults.fromLoan }));
  const type0 = existing?.type || defaults.type || 'Expense';
  if (type0 === 'Transfer') return openTransferForm(existing, defaults);
  const t = existing ? { ...existing } : { type: type0, date: today(), amount: defaults.amount || '', account_id: defaults.account_id ?? defaultAcc(), category: defaults.category || '',
    description: defaults.description || '', tags: defaults.tags || '', notes: '', source: 'One-off', exclude_reports: false };
  const rec = { on: false, frequency: 'Monthly', day: '', end: '' };
  const title = () => `${existing ? 'Edit' : 'Add'} ${t.type}`;
  sheet(title(), `<form id="txf" class="form entry" autocomplete="off" novalidate>
    <div class="seg full" role="tablist">${['Expense', 'Income'].map(x => `<button type="button" data-kind="${x}" class="${t.type === x ? 'on' : ''}">${icon(x === 'Expense' ? 'down' : 'up', 'icon-svg i14')} ${x}</button>`).join('')}</div>
    <p class="group-label">Details</p>
    <div class="rows">
      <div class="frow" id="amt-row"><span>Amount</span><div class="fval"><input name="amount" inputmode="decimal" placeholder="₹0" value="${esc(t.amount)}" aria-label="Amount">
        <button type="button" class="mini" data-calc aria-label="Calculator">${lucide('calculator')}</button><span class="cur" id="tx-cur">${esc(S.get('Accounts', t.account_id)?.currency || 'INR')}</span></div></div>
      <div class="frow"><span>Account</span><div class="fval"><button type="button" class="link-val" data-acc>${accLabel(t.account_id)}</button>${t.account_id ? `<button type="button" class="mini" data-noacc aria-label="No account">${icon('x', 'icon-svg i14')}</button>` : ''}</div></div>
      <div class="frow"><span>Date</span><div class="fval"><label class="date-val"><span>${fmtDate(t.date)}</span>${lucide('calendar')}<input type="date" name="date" value="${esc(t.date)}" aria-label="Date"></label>
        ${existing ? '' : `<button type="button" class="mini box" data-rec aria-label="Repeat">${lucide('refresh-cw')}</button>`}</div></div>
      <div class="rec-pop" hidden>${SCH.fields({ start_date: t.date })}
        <label>Ends on (optional)<input type="date" name="rend"></label><div class="row gap" style="justify-content:flex-end"><button type="button" class="btn ghost small" data-reccancel>Cancel</button><button type="button" class="btn small" data-recset>Set recurring</button></div></div>
      <div class="frow" data-cat><span>Category</span><div class="fval"><span class="cat-val"></span>${icon('chevr', 'icon-svg i16 muted')}</div></div>
    </div>
    <p class="hint" id="rule-hint" style="margin:.375rem .25rem 0"></p>
    <p class="group-label">Notes</p>
    <div class="rows">
      <div class="frow"><span>Description</span><div class="fval"><input name="description" value="${esc(t.description)}" placeholder="${t.type === 'Income' ? 'Salary' : 'What was this for?'}"></div></div>
      <div class="frow"><span>Tags</span><div class="fval"><input name="tags" value="${esc(t.tags)}" placeholder="comma, separated"></div></div>
      <div class="frow"><span>Note</span><div class="fval"><input name="notes" value="${esc(t.notes)}" placeholder="Extra details"></div></div>
      <label class="frow"><span>Leave out of reports<small class="xs muted" id="out-hint" style="display:block"></small></span><div class="fval"><input type="checkbox" class="toggle" name="exclude_reports" ${t.exclude_reports ? 'checked' : ''}></div></label>
    </div>
    <div class="entry-actions">${existing ? `<button type="button" class="btn danger ghost" data-del>${lucide('trash-2')} Delete</button>` : `<button type="button" class="btn ghost grow" data-save="next">${icon('plus', 'icon-svg i14')} Save &amp; next</button>`}
      <button type="button" class="btn grow" data-save="one">${lucide('save')} Save</button></div>
    ${existing ? '' : `<p class="center" style="margin-top:.75rem"><button type="button" class="link small" data-bulk>Add several at once →</button></p>`}
  </form>`, { onMount(el, close) {
    const f = el.querySelector('#txf');
    // Your categorisation rules fill the category as you type the description (until you pick one yourself).
    let autoCat = false, manual = !!existing?.category, own = [true, 'TRUE', 'true'].includes(t.exclude_reports);
    const drawCat = () => {
      if (!manual) { const r = ruleFor(f.description.value, t.type); if (r) { t.category = r; autoCat = true; } else if (autoCat) { t.category = ''; autoCat = false; } }
      const c = t.category;
      el.querySelector('.cat-val').innerHTML = c ? `${catBadge(c, t.type, 'sm')} ${esc(c)}` : '<span class="muted">Choose</span>';
      el.querySelector('#rule-hint').textContent = autoCat && c ? `${c} picked by your rule. Tap Category to change it.` : '';
      // A category that already doesn't count shows the switch on; your own choice comes back with another category.
      const sw = f.exclude_reports, byCat = C2.catLeftOut(c, t.type);
      sw.disabled = byCat; sw.checked = byCat || own;
      el.querySelector('#out-hint').textContent = byCat ? `“${c}” is set not to count` : '';
    };
    f.exclude_reports.addEventListener('change', () => { own = f.exclude_reports.checked; });
    drawCat();
    const amt = f.amount;
    amt.addEventListener('input', () => { amt.value = amt.value.replace(/[^\d.]/g, ''); });
    if (!existing) setTimeout(() => amt.focus(), 280);
    f.description.addEventListener('input', drawCat);
    f.date.addEventListener('change', () => { el.querySelector('.date-val span').textContent = fmtDate(f.date.value || today()); });
    el.onclick = e => {
      const k = e.target.closest('[data-kind]')?.dataset.kind;
      if (k && k !== t.type) { t.type = k; t.category = ''; manual = false; autoCat = false; el.querySelectorAll('[data-kind]').forEach(b => b.classList.toggle('on', b.dataset.kind === k));
        el.querySelector('.sheet-head h2').textContent = title(); f.description.placeholder = k === 'Income' ? 'Salary' : 'What was this for?'; drawCat(); }
      if (e.target.closest('[data-calc]')) calculator(el.querySelector('#amt-row'), amt.value, v => { amt.value = v; });
      const accBtn = e.target.closest('[data-acc]');
      if (accBtn) menu(accBtn, activeAccounts().map(a => ({ label: `${a.name} · ${inr(accountBalance(a))}`, icon: `<span>${accGlyph(a, ACC_EMOJI[a.type])}</span>`,
        onClick: () => { t.account_id = a.id; accBtn.innerHTML = accLabel(a.id); el.querySelector('#tx-cur').textContent = a.currency || 'INR'; } })).concat(activeAccounts().length ? [] : [{ label: 'No accounts yet — add one in Accounts', disabled: true }]));
      if (e.target.closest('[data-noacc]')) { t.account_id = ''; el.querySelector('[data-acc]').innerHTML = accLabel(''); el.querySelector('#tx-cur').textContent = 'INR'; e.target.closest('[data-noacc]').remove(); }
      if (e.target.closest('[data-rec]')) { const pop = el.querySelector('.rec-pop'); pop.hidden = !pop.hidden; if (!pop.dataset.b) { pop.dataset.b = 1; SCH.bind(pop, () => f.date.value); } }
      if (e.target.closest('[data-reccancel]')) { rec.on = false; el.querySelector('.rec-pop').hidden = true; el.querySelector('[data-rec]').classList.remove('on'); }
      if (e.target.closest('[data-recset]')) { rec.on = true; rec.rule = SCH.read(el.querySelector('.rec-pop')); rec.end = f.rend.value; el.querySelector('.rec-pop').hidden = true;
        el.querySelector('[data-rec]').classList.add('on'); toast(C2.scheduleText({ ...rec.rule, start_date: f.date.value || today() })); }
      if (e.target.closest('[data-cat]')) pickCategory(t.type === 'Income' ? 'income' : 'expense', t.category, c => { t.category = c; manual = true; autoCat = false; drawCat(); });
      if (e.target.closest('[data-bulk]')) { close(); setTimeout(() => openBulkForm(t.type, t.account_id), 280); }
      const sv = e.target.closest('[data-save]')?.dataset.save; if (sv) save(sv === 'next');
      if (e.target.closest('[data-del]')) (async () => { if (await confirmBox('This entry will be deleted from your sheet.')) { S.remove('Transactions', existing.id); close(); toast('Deleted'); } })();
    };
    const save = next => {
      const amount = Number(amt.value);
      if (!(amount > 0)) { toast('Enter an amount', 'err'); amt.focus(); return; }
      const d = { type: t.type, amount, date: f.date.value || today(), account_id: t.account_id, to_account_id: '', category: t.category, description: f.description.value.trim(),
        tags: f.tags.value.trim(), notes: f.notes.value.trim(), exclude_reports: own, source: existing?.source || 'One-off' };
      if (rec.on) {
        // this entry is the first one; the schedule carries on from its date
        const r = S.add('Recurring', { type: d.type, description: d.description || d.category || categoryOf(d), category: d.category || categoryOf(d), amount, account_id: d.account_id,
          ...rec.rule, start_date: d.date, end_date: rec.end, active: true, last_generated: d.date, tags: d.tags, notes: '' });
        d.source = 'Recurring'; d.recurring_id = r.id;
      }
      if (existing) S.update('Transactions', existing.id, d); else S.add('Transactions', d);
      window.dispatchEvent(new Event('mm:txsaved'));
      toast(existing ? 'Entry updated' : `${d.type} added`);
      close();
      if (next) setTimeout(() => openTxForm(null, { type: d.type, account_id: d.account_id }), 280);
    };
    f.onsubmit = e => { e.preventDefault(); save(false); };
  } });
}

export function openTransferForm(existing = null, defaults = {}) {
  const accs = activeAccounts();
  if (accs.length < 2 && !existing) {
    return sheet('Record transfer', `<p>Transfers move money between two accounts you own. You currently have ${accs.length ? 'one account' : 'no accounts'}.</p>
      <a class="btn full" href="#/accounts?new=1">Add another account</a>`);
  }
  const t = existing || { date: today(), amount: '', account_id: defaults.account_id || defaultAcc(), to_account_id: '', description: '', tags: '' };
  const opts = sel => options(S.all('Accounts').filter(a => !a.archived || a.id === sel).map(a => [a.id, `${(a.icon || '').startsWith('i:') ? '' : (a.icon || ACC_EMOJI[a.type] || '🏦')} ${a.name}`]), sel, { blank: 'Destination account' });
  sheet(existing ? 'Edit transfer' : 'Record transfer', `<p class="page-sub" style="margin-top:-.25rem">Move money between your accounts</p>
    <form class="form" id="trf"><label>From<select name="account_id">${opts(t.account_id)}</select></label>
    <div class="center muted" style="margin:-.25rem 0;font-size:1.1rem">↓</div>
    <label>To<select name="to_account_id">${opts(t.to_account_id)}</select></label>
    <label>Date<input type="date" name="date" value="${esc(t.date)}"></label>
    <label>Amount sent<div class="row gap"><input name="amount" inputmode="decimal" value="${esc(t.amount)}" placeholder="0" style="flex:1"><span class="cur" id="cur-from">INR</span></div></label>
    <div class="fx-box" id="trf-fx" hidden><p class="small" style="margin:0 0 .625rem"><b>Different currencies</b> <span class="muted">· set the rate you actually got</span></p>
      <div class="chip-row" role="radiogroup" aria-label="Exchange rate"><label class="chip-opt"><input type="radio" name="fxmode" value="date" ${t.to_amount ? '' : 'checked'}><span>Rate on this date</span></label><label class="chip-opt"><input type="radio" name="fxmode" value="manual" ${t.to_amount ? 'checked' : ''}><span>My own rate</span></label></div>
      <label class="amt-in" style="margin:.625rem 0 0"><span class="nowrap" id="fx-l">1 USD = ₹</span><input name="fxrate" inputmode="decimal" autocomplete="off" aria-label="Exchange rate"></label>
      <p class="xs muted" id="fx-src" style="margin:.25rem 0 .625rem"></p>
      <label style="margin:0">Amount received<div class="row gap"><input name="to_amount" inputmode="decimal" value="${esc(t.to_amount || '')}" placeholder="0" style="flex:1"><span class="cur" id="cur-to">USD</span></div></label>
      <p class="xs muted" id="trf-rate" style="margin:.375rem 0 0"></p></div>
    <label>Description <span class="xs">(optional)</span><input name="description" value="${esc(t.description)}" placeholder="e.g. Monthly savings transfer"></label>
    <label>Tags <span class="xs">(optional)</span><input name="tags" value="${esc(t.tags)}" placeholder="comma, separated"></label>
    <div class="row gap">${existing ? '<button type="button" class="btn danger ghost" id="del">Delete</button>' : '<button type="button" class="btn ghost grow" data-close>Cancel</button>'}<button class="btn grow">Save transfer</button></div></form>`,
  { onMount(el, close) {
    const f = el.querySelector('#trf');
    // Two currencies: the rate is always "1 <foreign> = <rupees>" (or 1 <to> = <from> when neither is INR). "Rate on this date" fills
    // the market rate for the transfer date; "My own rate" lets you type the rate your bank or broker gave (after their margin and fees).
    // Typing the amount received works too: it sets your own rate from it.
    const curOf = id => S.get('Accounts', id)?.currency || 'INR';
    const pair = () => { const a = curOf(f.account_id.value), b = curOf(f.to_account_id.value); const base = a === 'INR' ? b : b === 'INR' ? a : b; return { a, b, base, quote: base === a ? b : a, diff: !!f.to_account_id.value && a !== b }; };
    const mode = () => f.fxmode.value || 'date';
    const market = async (base, quote, date) => { const PX = await import('../prices.js'); const v = await PX.fxOn(base, date) / (quote === 'INR' ? 1 : await PX.fxOn(quote, date)); return v; };
    const recv = () => { const { a, base } = pair(), r = Number(f.fxrate.value) || 0, amt = Number(f.amount.value) || 0; if (!r || !amt) return ''; return Math.round((a === base ? amt * r : amt / r) * 100) / 100; };
    let mkt = 0, seq = 0;
    const show = () => { const { a, b, base, quote, diff } = pair(); el.querySelector('#cur-from').textContent = a; el.querySelector('#cur-to').textContent = b; el.querySelector('#trf-fx').hidden = !diff; if (!diff) return;
      el.querySelector('#fx-l').textContent = `1 ${base} = ${quote === 'INR' ? '₹' : quote + ' '}`;
      const r = Number(f.fxrate.value) || 0, gap = mkt && r ? (r - mkt) / mkt : 0, amt = Number(f.amount.value) || 0;
      el.querySelector('#trf-rate').textContent = !amt || !r ? '' : mkt && mode() === 'manual' && Math.abs(gap) >= 0.0005
        ? `Market rate that day: ${mkt.toFixed(4)}. Your rate is ${Math.abs(gap * 100).toFixed(2)}% ${(a === quote) === (gap > 0) ? 'worse' : 'better'}${(a === quote) === (gap > 0) ? ', which is your bank or broker\'s margin and fees' : ''}.` : `${a} ${amt} → ${b} ${f.to_amount.value || 0}`; };
    const load = async () => { const { base, quote, diff } = pair(); if (!diff) return show(); const my = ++seq, src = el.querySelector('#fx-src');
      src.textContent = 'Getting the rate for ' + (f.date.value >= today() ? 'today' : f.date.value.split('-').reverse().join('/')) + '…';
      try { const v = await market(base, quote, f.date.value || today()); if (my !== seq) return; mkt = v; src.textContent = `Market rate on ${f.date.value >= today() ? 'today' : f.date.value.split('-').reverse().join('/')}: ${v.toFixed(4)}`; }
      catch { if (my !== seq) return; mkt = C2.fxRate(base) / C2.fxRate(quote); src.textContent = `Couldn't get that day's rate; today's is ${mkt.toFixed(4)}. Pick "My own rate" to type it.`; }
      if (mode() === 'date') { f.fxrate.value = Math.round(mkt * 10000) / 10000; f.to_amount.value = recv(); } show(); };
    if (t.to_amount && Number(t.amount)) { const { a, base } = pair(); f.fxrate.value = Math.round((a === base ? Number(t.to_amount) / Number(t.amount) : Number(t.amount) / Number(t.to_amount)) * 10000) / 10000; }
    f.fxrate.addEventListener('input', () => { if (mode() !== 'manual') f.querySelector('[name=fxmode][value=manual]').checked = true; f.to_amount.value = recv(); show(); });
    f.to_amount.addEventListener('input', () => { const { a, base } = pair(), amt = Number(f.amount.value) || 0, got = Number(f.to_amount.value) || 0;
      if (amt && got) { f.querySelector('[name=fxmode][value=manual]').checked = true; f.fxrate.value = Math.round((a === base ? got / amt : amt / got) * 10000) / 10000; } show(); });
    f.amount.addEventListener('input', () => { if (Number(f.fxrate.value)) f.to_amount.value = recv(); show(); });
    f.addEventListener('change', e => { const n = e.target.name; if (n === 'account_id' || n === 'to_account_id' || n === 'date' || (n === 'fxmode' && mode() === 'date')) load(); else show(); });
    load();
    f.onsubmit = e => {
      e.preventDefault();
      const d = { type: 'Transfer', account_id: f.account_id.value, to_account_id: f.to_account_id.value, amount: Number(f.amount.value), date: f.date.value || today(),
        description: f.description.value.trim(), tags: f.tags.value.trim(), category: '', source: 'One-off',
        to_amount: curOf(f.account_id.value) !== curOf(f.to_account_id.value) ? Number(f.to_amount.value) || '' : '' };
      if (d.to_amount === '' && curOf(d.account_id) !== curOf(d.to_account_id)) return toast('Enter the amount received', 'err');
      if (!(d.amount > 0)) return toast('Enter an amount', 'err');
      if (!d.account_id || !d.to_account_id || d.account_id === d.to_account_id) return toast('Pick two different accounts', 'err');
      if (existing) S.update('Transactions', existing.id, d); else S.add('Transactions', d);
      close(); toast('Transfer saved');
    };
    el.querySelector('#del')?.addEventListener('click', async () => { if (await confirmBox('Delete this transfer?')) { S.remove('Transactions', existing.id); close(); } });
  } });
}

/** Several entries at once, sharing one account. */
export function openBulkForm(type = 'Expense', accountId = defaultAcc()) {
  const kind = type === 'Income' ? 'income' : 'expense';
  const rows = [{ date: today(), amount: '', category: '', description: '', notes: '', tags: '' }];
  const draw = el => {
    el.querySelector('.bulk-rows').innerHTML = rows.map((r, i) => `<div class="bulk-entry" data-i="${i}"><div class="row between"><span class="xs muted">Entry ${i + 1}</span>
      <span><button type="button" class="mini" data-dup="${i}" aria-label="Duplicate">${lucide('copy')}</button><button type="button" class="mini" data-rm="${i}" ${rows.length < 2 ? 'disabled' : ''} aria-label="Remove">${lucide('trash-2')}</button></span></div>
      <div class="grid2"><input type="date" data-f="date" value="${r.date}"><input data-f="amount" inputmode="decimal" placeholder="₹ 0" value="${esc(r.amount)}"></div>
      <select data-f="category">${options(S.categories(kind).filter(c => !c.hidden).map(c => c.name), r.category, { blank: 'Pick a category' })}</select>
      <input data-f="description" placeholder="Description (optional)" value="${esc(r.description)}">
      <div class="grid2"><input data-f="notes" placeholder="Note" value="${esc(r.notes)}"><input data-f="tags" placeholder="Tags" value="${esc(r.tags)}"></div></div>`).join('');
  };
  sheet(`Add ${type === 'Income' ? 'incomes' : 'expenses'}`, `<form class="form bulk" id="bk"><label>Account<select name="acc">${options(activeAccounts().map(a => [a.id, a.name]), accountId, { blank: 'None' })}</select></label>
    <div class="bulk-rows"></div><div class="row between" style="margin-top:.75rem"><button type="button" class="btn ghost small" data-add>${icon('plus', 'icon-svg i14')} Add row</button>
    <span class="row gap"><button type="button" class="btn ghost small" data-close>Cancel</button><button class="btn small">${lucide('save')} Save all</button></span></div></form>`,
  { onMount(el, close) {
    draw(el);
    const f = el.querySelector('#bk');
    f.addEventListener('input', e => { const i = e.target.closest('[data-i]')?.dataset.i, k = e.target.dataset.f; if (i != null && k) rows[i][k] = e.target.value; });
    f.addEventListener('change', e => { const i = e.target.closest('[data-i]')?.dataset.i, k = e.target.dataset.f; if (i != null && k) rows[i][k] = e.target.value; });
    el.onclick = e => {
      if (e.target.closest('[data-add]')) { rows.push({ ...rows.at(-1), amount: '', description: '', notes: '' }); draw(el); }
      const dup = e.target.closest('[data-dup]')?.dataset.dup; if (dup != null) { rows.splice(Number(dup) + 1, 0, { ...rows[dup] }); draw(el); }
      const rm = e.target.closest('[data-rm]')?.dataset.rm; if (rm != null && rows.length > 1) { rows.splice(Number(rm), 1); draw(el); }
    };
    f.onsubmit = e => {
      e.preventDefault();
      const good = rows.filter(r => Number(r.amount) > 0);
      if (!good.length) return toast('Enter at least one amount', 'err');
      good.forEach(r => S.add('Transactions', { type, date: r.date || today(), amount: Number(r.amount), category: r.category, description: r.description, notes: r.notes, tags: r.tags,
        account_id: f.acc.value, to_account_id: '', source: 'One-off', exclude_reports: false }));
      close(); toast(`${good.length} ${type === 'Income' ? 'incomes' : 'expenses'} added`);
    };
  } });
}
