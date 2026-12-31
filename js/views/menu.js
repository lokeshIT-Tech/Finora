// Menu bottom sheet, notifications, settings and help.
import * as S from '../store.js';
import * as C from '../calc.js';
import { icon } from '../icons.js';
import * as P from '../prefs.js';
import { esc, sheet, toast, confirmBox, inr, niceDate, privacy, togglePrivacy } from '../ui.js';
import { TABS } from '../schema.js';
import * as PUSH from '../push.js';
import * as D from './dash.js';
import * as CH from '../charges.js';
import * as PX from '../prices.js';
import * as SE from '../sipengine.js';
import { current as curProfile } from './profiles.js';
import { isDeposit } from './deposits.js';
/** What will happen to a maturing holding, following its "On maturity" choice. */
function maturityNote(a) {
  if (!isDeposit(a)) return 'Renew it or record the payout';
  const m = C.assetDetails(a).on_maturity || 'ask';
  return m === 'credit' ? 'The money goes into your bank account by itself' : m === 'ask' ? 'Open it and tap Receive or Renew' : 'It renews by itself';
}

/** Hand reminders to the phone: due ones now, dated ones for the background check. */
export function pushNow() {
  if (!PUSH.enabled()) return;
  const now = notifications().map(n => ({ k: n.k, t: n.t, d: n.d, h: n.h })), up = [];
  if (P.reminder('recurring')) for (const r of S.all('Recurring').filter(r => r.active)) { const nx = C.nextDue(r); if (nx) up.push({ k: `rec:${r.id}|${nx}`, t: `${r.description} is due`, d: `${r.type === 'Income' ? 'Expected' : 'Pay'} ${inr(r.amount)} · ${niceDate(nx)}`, h: '#/money/recurring', date: nx }); }
  if (P.reminder('maturity')) for (const a of C.activeAssets()) if (a.maturity_date && a.maturity_date >= C.today()) up.push({ k: `mat:${a.id}|${a.maturity_date}`, t: `${a.name} matures today`, d: maturityNote(a) || 'Renew it or record the payout', h: '#/wealth', date: a.maturity_date });
  if (P.reminder('sip')) { const lead = Math.min(7, Math.max(1, Number(S.setting('sip_remind_days')) || 1));
    for (const r of S.all('Recurring').filter(r => SE.isInvest(r) && r.active && r.active !== 'FALSE')) { const nx = SE.nextSip(r); if (!nx) continue; const d = new Date(nx + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - lead);
      up.push({ k: `sipr:${r.id}|${nx}`, t: `SIP ${lead === 1 ? 'tomorrow' : 'on ' + niceDate(nx)}: ${r.description.replace(/^SIP · /, '')}`, d: `${inr(r.amount)} will be invested. Keep the money in the account.`, h: '#/wealth?tab=allocation&view=sip', date: d.toISOString().slice(0, 10) }); } }
  if (P.reminder('emi')) for (const l of S.all('Liabilities').filter(l => l.status !== 'closed')) { const T = C.loanTerms(l); if (T?.next) up.push({ k: `emi:${l.id}|${T.next}`, t: `EMI due today: ${l.name}`, d: inr(l.emi || T.emi), h: `#/wealth/loan/${l.id}`, date: T.next }); }
  PUSH.deliver(now, up);
}

const ITEMS = [['shield', 'Essentials', '#/more/essentials'], ['target', 'Goals', '#/more/goals'], ['trend', 'Wealth insights', '#/wealth?tab=insights'],
  ['pie', 'Money insights', '#/money/insights'], ['sliders', 'Money settings', '#/money/settings'], ['calculator', 'Calculators', '#/more/calculators'],
  ['repeat', 'Recurring', '#/money/recurring'], ['up', 'Import', '#/more/import'], ['help', 'Help', '#/more/help'], ['settings', 'Settings', '#/more/settings']];

function menuHtml() {
  const u = S.getBackend()?.currentUser() || {};
  return `<div class="more-grid">${ITEMS.map(([i, l, h]) => `<a href="${h}" data-close>${icon(i)}<span>${esc(l)}</span></a>`).join('')}</div>
    <div class="more-row">
      ${P.isInstalled() ? '' : `<button class="accent" data-m="install">${icon('phone')} Install App</button>`}
      <button data-m="hide">${icon(privacy.hidden ? 'eye' : 'eyeoff')} ${privacy.hidden ? 'Show totals' : 'Hide totals'}</button>
      <button data-m="theme">${icon(P.theme() === 'dark' ? 'sun' : 'moon')} ${P.theme() === 'dark' ? 'Light mode' : 'Dark mode'}</button>
      <button data-m="sync">${icon('repeat')} Sync now</button>
    </div>
    <div class="more-user"><span class="avatar">${esc((u.name || u.email || '?')[0].toUpperCase())}</span>
      <div class="grow"><b class="small">${esc((u.name || '').toUpperCase())}</b><br><span class="muted small">${esc(u.email || '')}</span></div>
      <button class="icon-btn" data-m="out" aria-label="Sign out" title="Sign out">${icon('logout')}</button></div>`;
}

export function installHelp() {
  sheet('Install Finora', `<div class="help"><h3>Android (Chrome)</h3><p>Tap the ⋮ menu → <b>Install app</b> or <b>Add to Home screen</b>.</p>
    <h3>iPhone / iPad (Safari)</h3><p>Tap the Share button → <b>Add to Home Screen</b>.</p>
    <h3>Computer (Chrome / Edge)</h3><p>Click the install icon at the right end of the address bar.</p>
    <p class="hint">It then opens full-screen with its own icon and works offline.</p></div>`);
}

export function openMore(app) {
  sheet('Menu', menuHtml(), { onMount(el, close) {
    el.querySelector('.sheet-head h2').textContent = '';
    el.addEventListener('click', async e => {
      const m = e.target.closest('[data-m]')?.dataset.m; if (!m) return;
      if (m === 'hide') { togglePrivacy(); close(); app.rerender(); }
      if (m === 'theme') { P.toggleTheme(); close(); app.rerender(); }
      if (m === 'sync') { close(); await S.refresh(); toast(S.status.state === 'synced' ? 'Up to date' : S.status.error || S.status.state); }
      if (m === 'install') { close(); if (!(await P.installApp())) installHelp(); }
      if (m === 'out') { close(); if (await confirmBox(S.getBackend().name === 'demo' ? 'Demo data in this browser will be cleared.' : 'You will be signed out on this device. Your sheet stays in Google Drive.', S.getBackend().name === 'demo' ? 'Leave demo' : 'Sign out')) app.signOut(); }
    });
  } });
}

export function renderMorePage(root, app) {
  root.innerHTML = `<h1>More</h1><section class="card">${menuHtml()}</section>`;
  root.onclick = async e => {
    const m = e.target.closest('[data-m]')?.dataset.m; if (!m) return;
    if (m === 'hide') togglePrivacy();
    if (m === 'theme') P.toggleTheme();
    if (m === 'sync') await S.refresh();
    if (m === 'install' && !(await P.installApp())) installHelp();
    if (m === 'out' && await confirmBox('Sign out on this device?', 'Sign out')) return app.signOut();
    app.rerender();
  };
}

// ── Notifications (in-app reminders) ────────────────────────────────
export function notifications() {
  const out = [];
  if (P.reminder('recurring')) { const due = C.pendingRecurring().filter(x => !SE.isAuto(x.r)); if (due.length) out.push({ i: 'repeat', t: `${due.length} recurring entr${due.length > 1 ? 'ies' : 'y'} due`, d: due.slice(0, 3).map(x => x.r.description).join(', '), h: '#/money/recurring' }); }
  if (P.reminder('budget')) {
    const m = C.ym(), spent = Object.fromEntries(C.spendByCategory(C.txInRange(...C.monthRange(m))));
    for (const b of S.all('Budgets').filter(b => b.month === m && Number(b.amount) > 0)) {
      const sp = spent[b.category] || 0;
      if (sp >= b.amount * 0.9) out.push({ i: 'pie', t: sp > b.amount ? `${b.category} is over budget` : `${b.category} is at ${Math.round(sp / b.amount * 100)}% of budget`, d: `${inr(sp)} of ${inr(b.amount)}`, h: '#/money/budget', bad: sp > b.amount });
    }
  }
  if (P.reminder('maturity')) {
    const soon = C.addMonths(C.ym(), 1) + '-31';
    for (const a of C.activeAssets()) {
      if (a.maturity_date && a.maturity_date <= soon) out.push({ i: 'calculator', t: `${a.name} ${a.maturity_date < C.today() ? 'has matured' : 'matures ' + niceDate(a.maturity_date)}`, d: maturityNote(a), h: isDeposit(a) ? `#/wealth/asset/${a.id}` : '#/wealth' });
      if (a.asset_type === 'Loan Given' && a.expected_back && a.expected_back < C.today() && C.assetValue(a) > 0) out.push({ i: 'bank', t: `${a.counterparty || a.name} still owes ${inr(C.assetValue(a))}`, d: `Expected back ${niceDate(a.expected_back)}`, h: '#/wealth' });
    }
  }
  if (P.reminder('snapshot')) { const last = C.snapshots().at(-1); if (!last || (new Date(C.today()) - new Date(last.date)) / 864e5 > 30) out.push({ i: 'trend', t: 'Time for a net worth snapshot', d: last ? `Last one was ${niceDate(last.date)}` : 'Take your first one', h: '#/wealth?tab=insights&view=snapshots' }); }
  if (P.reminder('goals')) { const off = S.all('Goals').filter(g => C.goalStatus(g).status === 'Off track'); if (off.length) out.push({ i: 'target', t: `${off.length} goal${off.length > 1 ? 's are' : ' is'} off track`, d: off.map(g => g.name).join(', '), h: '#/more/goals' }); }
  const t0 = C.today(), inDays = n => { const x = new Date(t0 + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  if (P.reminder('orders')) {
    const wait = SE.pending(); if (wait.length) out.push({ i: 'repeat', t: `${wait.length} order${wait.length > 1 ? 's' : ''} processing`, d: wait.slice(0, 3).map(o => `${S.get('Assets', o.asset_id)?.name || ''} (${niceDate(o.date)})`).join(', ') + '. They fill on their own once the NAV / price for that day is published.', h: '#/wealth' });
  }
  if (P.reminder('sip')) {
    const lead = Math.min(7, Math.max(1, Number(S.setting('sip_remind_days')) || 1)), when = d => d === inDays(1) ? 'tomorrow' : d === t0 ? 'today' : `on ${niceDate(d)}`;
    const soon = S.all('Recurring').filter(r => SE.isInvest(r) && r.active && r.active !== 'FALSE').map(r => ({ r, nx: SE.nextSip(r) })).filter(x => x.nx && x.nx >= t0 && x.nx <= inDays(lead));
    for (const x of soon) out.push({ i: 'repeat', t: `SIP ${when(x.nx)}: ${x.r.description.replace(/^SIP · /, '')}`, d: `${inr(x.r.amount)}${x.r.account_id ? ` from ${S.get('Accounts', x.r.account_id)?.name || ''}` : ''}. Keep the money in the account.`, h: '#/wealth?tab=allocation&view=sip' });
  }
  for (const l of S.all('Liabilities').filter(l => l.status !== 'closed')) {
    const T = C.loanTerms(l), k = l.type === 'Credit Card' ? 'card' : l.type === 'Friends / Family' ? 'ff' : 'emi';
    if (P.reminder('emi') && T?.next && T.next <= inDays(3)) out.push({ i: 'bank', t: `EMI ${T.next === t0 ? 'due today' : 'due ' + niceDate(T.next)}: ${l.name}`, d: `${inr(l.emi || T.emi)}${l.account_id ? ' from ' + (S.get('Accounts', l.account_id)?.name || '') : ''}`, h: `#/wealth/loan/${l.id}` });
    if (k === 'card' && P.reminder('card') && l.due_date && l.due_date >= t0 && l.due_date <= inDays(5)) out.push({ i: 'bank', t: `Card payment due ${niceDate(l.due_date)}: ${l.name}`, d: `Balance ${inr(l.outstanding)}${Number(l.min_due) ? ` · minimum ${inr(l.min_due)}` : ''}`, h: `#/wealth/loan/${l.id}`, bad: true });
    if (k === 'ff' && P.reminder('ff') && l.due_date && l.due_date <= inDays(7) && Number(l.outstanding) > 0) out.push({ i: 'bank', t: `${l.due_date < t0 ? 'Overdue' : 'Repay by ' + niceDate(l.due_date)}: ${l.lender || l.name}`, d: `${inr(l.outstanding)} still to repay`, h: `#/wealth/loan/${l.id}`, bad: l.due_date < t0 });
  }
  if (P.reminder('bigspend')) { const lim = Number(S.setting('bigspend_amt')) || 10000;
    for (const t of S.all('Transactions').filter(t => t.type === 'Expense' && t.date >= inDays(-3) && Number(t.amount) >= lim && C.categoryOf(t) !== 'Investment').slice(-3)) out.push({ i: 'alert', t: `Large expense: ${inr(t.amount)}`, d: `${t.description || C.categoryOf(t)} · ${niceDate(t.date)}`, h: '#/money' }); }
  if (P.reminder('lowbal')) { const lim = Number(S.setting('lowbal_amt')) || 2000;
    for (const a of C.activeAccounts().filter(a => a.type === 'Bank account')) { const b = C.accountBalance(a); if (b < lim) out.push({ i: 'bank', t: `${a.name} is low: ${inr(b)}`, d: `Below your ${inr(lim)} alert. Upcoming SIPs and bills are paid from here.`, h: '#/accounts', bad: true }); } }
  if (P.reminder('goaldone')) { const hit = S.all('Goals').filter(g => g.status !== 'done' && C.goalStatus(g).status === 'Done' && C.goalStatus(g).target > 0); if (hit.length) out.push({ i: 'target', t: `Goal reached: ${hit.map(g => g.name).join(', ')}`, d: 'Mark it done or set a new target.', h: '#/more/goals' }); }
  if (P.reminder('prices')) { const at = PX.lastRefresh(); if (C.activeAssets().some(a => a.ticker) && (!at || Date.now() - at > 2 * 864e5)) out.push({ i: 'trend', t: 'Prices are out of date', d: at ? `Last refreshed ${niceDate(new Date(at).toISOString().slice(0, 10))}. Pull down or open Settings → Investing.` : 'Not refreshed yet', h: '#/more/settings?tab=investing' }); }
  const d = dismissed();   // a reminder you close stays closed until its text changes (new amount, new date…)
  return out.map(n => ({ ...n, k: 'rem:' + n.t + '|' + C.ym() })).filter(n => !d.has(n.k));
}
const dismissed = () => P.dismissedSet();
/** Suggestions shown until done or dismissed (like getting-started tips). */
export function suggestions() {
  const d = dismissed(), out = [], w = C.wealth();
  if (!S.all('Transactions').length) out.push({ k: 'track', e: '💡', stripe: 'var(--blue)', t: 'Add your income & expenses', d: 'to unlock personalised health scores and essentials tracking.', a: 'Set up', h: '#/money', act: 'expense' });
  if (!S.all('Goals').length) out.push({ k: 'goal', e: '🎯', stripe: 'var(--blue)', t: 'Set a financial goal', d: 'Goals help you stay focused. Set your first target.', a: 'Add goal', h: '#/more/goals' });
  if (w.assets > 0 && w.liabilities / w.assets > 0.5) out.push({ k: 'debt', e: '⚠️', stripe: '#b45309', t: 'High debt ratio', d: `Liabilities are ${Math.round(w.liabilities / w.assets * 100)}% of assets — prioritise repayment.`, a: 'View liabilities', h: '#/wealth?tab=liabilities' });
  if (!S.all('Snapshots').length && (w.assets || w.liabilities)) out.push({ k: 'snap', e: '📷', stripe: 'var(--blue)', t: 'Take your first snapshot', d: "Record today's net worth to start tracking your progress over time.", a: 'Take snapshot', snap: true });
  return out.filter(x => !d.has(x.k));
}
export function openNotifications(anchor, app) {
  if (document.querySelector('.notif-panel')) return document.querySelector('.notif-panel').remove();
  const draw = () => {
    const sug = suggestions(), list = notifications(), n = list.length + sug.length;
    // Sort reminders into what needs you now, what's coming up, and the rest.
    const soon = x => /^(SIP |EMI |Card payment|Repay by|.* matures )/.test(x.t), groups = [['Needs attention', 'r', list.filter(x => x.bad)], ['Coming up', 'a', list.filter(x => !x.bad && soon(x))], ['Reminders', 'g', list.filter(x => !x.bad && !soon(x))]];
    const item = (x, tone, ic, href, act, snap) => `<div class="nf ${tone}">${snap ? `<button class="nf-main" data-snap>` : `<a class="nf-main" href="${href}">`}<span class="nf-ic">${ic}</span>
        <span class="nf-t"><b>${esc(x.t)}</b>${x.d ? `<span>${esc(x.d)}</span>` : ''}<em>${esc(act)} ${icon('chevr', 'icon-svg i12')}</em></span>${snap ? '</button>' : '</a>'}
      <button class="nf-x" data-dis="${esc(x.k)}" aria-label="Dismiss ${esc(x.t)}">${icon('x', 'icon-svg i14')}</button></div>`;
    p.innerHTML = `<div class="nf-head"><div><b>Notifications</b><span>${n ? `${list.length ? `${list.length} reminder${list.length > 1 ? 's' : ''}` : ''}${list.length && sug.length ? ' · ' : ''}${sug.length ? `${sug.length} suggestion${sug.length > 1 ? 's' : ''}` : ''}` : 'Nothing new'}</span></div>
        <div class="row" style="gap:.25rem">${n ? `<button class="nf-clear" data-clear>Clear all</button>` : ''}<a class="nf-set" href="#/more/settings?tab=preferences" aria-label="Choose reminders">${icon('settings', 'icon-svg i16')}</a></div></div>
      <div class="nf-body">
      ${groups.filter(g => g[2].length).map(([t, tone, xs]) => `<p class="nf-sec">${t}<span>${xs.length}</span></p>${xs.map(x => item(x, tone, icon(x.i, 'icon-svg i16'), x.h, 'Open')).join('')}`).join('')}
      ${sug.length ? `<p class="nf-sec">Suggestions<span>${sug.length}</span></p>${sug.map(x => item(x, 'b', `<span class="nf-emo">${x.e}</span>`, x.h, x.a, x.snap)).join('')}` : ''}
      ${!n ? `<div class="nf-empty"><span>${icon('check', 'icon-svg i24')}</span><b>You're all caught up</b><p>Reminders for SIPs, EMIs, budgets and more show up here.</p></div>` : ''}</div>`;
  };
  const p = document.createElement('div'); p.className = 'notif-panel'; document.body.appendChild(p); draw();
  const close = () => { p.remove(); document.removeEventListener('pointerdown', out, true); };
  const out = e => { if (!p.contains(e.target) && !anchor?.contains(e.target)) close(); };
  setTimeout(() => document.addEventListener('pointerdown', out, true));
  p.onclick = async e => {
    const k = e.target.closest('[data-dis]')?.dataset.dis;
    if (k) { const row = e.target.closest('.nf'); row?.classList.add('out'); setTimeout(() => { P.dismiss(k); draw(); app?.rerender(); }, row ? 180 : 0); return; }
    if (e.target.closest('[data-clear]')) { [...notifications(), ...suggestions()].forEach(x => P.dismiss(x.k)); draw(); app?.rerender(); return; }
    if (e.target.closest('[data-snap]')) { close(); (await import('./overview.js')).takeSnapshot(); return; }
    if (e.target.closest('a')) close();
  };
}

// ── Settings ────────────────────────────────────────────────────────
function toCsv(rows, cols) {
  const q = v => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return [cols.join(','), ...rows.map(r => cols.map(c => q(r[c])).join(','))].join('\n');
}
function download(name, blob) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); }

export function renderSettings(root, { query, app }) {
  const tab = query.get('tab') || 'account';
  const b = S.getBackend(), u = b.currentUser() || {}, url = b.sheetUrl();
  const tabs = [['account', 'Account'], ['dashboard', 'Dashboard'], ['investing', 'Investing'], ['profiles', 'Profiles'], ['preferences', 'Preferences'], ['data', 'Data']];
  let body = '';
  if (tab === 'account') body = `
    <section class="card"><div class="row gap"><span class="avatar">${esc((u.name || u.email || '?')[0].toUpperCase())}</span><div><b>${esc(u.name || '')}</b><br><span class="muted small">${esc(u.email || '')}</span></div></div>
      <p class="hint">${b.name === 'demo' ? 'Demo mode — data stays only in this browser.' : 'Signed in with Google. Your data lives in a Google Sheet in your own Drive.'}</p>
      ${url ? `<a class="btn ghost full" href="${url}" target="_blank" rel="noopener">${icon('sheet')} Open my Google Sheet ↗</a>` : ''}</section>
    <section class="card"><h2>Sync</h2><p class="small">Status: <b>${esc(S.status.state)}</b>${S.status.pending ? ` · ${S.status.pending} change(s) waiting` : ''}${S.status.lastSync ? ` · last synced ${S.status.lastSync.toLocaleTimeString()}` : ''}</p>
      ${S.status.error ? `<p class="neg small">${esc(S.status.error)}</p>` : ''}<button class="btn ghost full" data-a="sync">Sync now</button></section>
    <section class="card"><h2>Install app <span class="scope app">This device</span></h2><p class="hint">Add Finora to your home screen for instant access. Opens like a native app with no browser tabs.</p>
      <button class="btn ghost full" data-a="install">${icon('phone')} ${P.isInstalled() ? 'Already installed' : 'Install app'}</button></section>
    <section class="card"><button class="btn danger ghost full" data-a="out">${b.name === 'demo' ? 'Leave demo' : 'Sign out'}</button></section>`;
  if (tab === 'preferences') body = `
    <section class="card"><h2>Appearance <span class="scope app">All profiles</span></h2>
      <div class="seg">${[['light', 'Light'], ['dark', 'Dark']].map(([k, l]) => `<button data-set-theme="${k}" class="${P.theme() === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      <p class="eyebrow pad">Text size</p><p class="hint">Make text throughout the app larger or smaller. Saved on this device.</p>
      <div class="size-pick">${P.SIZES.map(([z, l]) => `<button data-size="${z}" class="${P.textSize() === z ? 'on' : ''}" style="font-size:${14 * z}px">Aa<br><span class="small">${l}</span></button>`).join('')}</div>
      <div class="switch"><span>Hide totals (privacy mode)<span class="hint" style="display:block">Shows •••• instead of amounts</span></span><input type="checkbox" class="toggle" data-hide ${privacy.hidden ? 'checked' : ''}></div></section>
    <section class="card"><h2>Reminders <span class="scope">${esc(curProfile().name)} only</span></h2><p class="hint">Shown under the bell at the top. Each profile has its own reminders.</p>
      ${[['Bills & money', [['recurring', 'Recurring payments due'], ['budget', 'Budget at 90% or over'], ['bigspend', 'Large expense added', 'bigspend_amt', 'Over ₹'], ['lowbal', 'Bank balance running low', 'lowbal_amt', 'Below ₹']]],
         ['Investing', [['sip', 'SIP coming up (days before: set in the SIP plan)'], ['orders', 'Orders processing and filled'], ['maturity', 'Deposit maturity & money owed to you'], ['prices', 'Prices not refreshed for 2 days']]],
         ['Loans', [['emi', 'EMIs due in 3 days'], ['card', 'Credit card payment due'], ['ff', 'Repay-by date for money borrowed']]],
         ['Goals & net worth', [['goals', 'Goal off track'], ['goaldone', 'Goal reached'], ['snapshot', 'Monthly net worth snapshot']]]]
        .map(([g, items]) => `<p class="eyebrow" style="margin:.875rem 0 .125rem">${g}</p>` + items.map(([k, l, nk, np]) => `<label class="switch"><span>${l}${nk ? `<span class="rem-amt">${np}<input type="number" inputmode="numeric" data-remamt="${nk}" value="${Number(S.setting(nk)) || (nk === 'bigspend_amt' ? 10000 : 2000)}" aria-label="${l} amount"></span>` : ''}</span><input type="checkbox" class="toggle" data-rem="${k}" ${P.reminder(k) ? 'checked' : ''}></label>`).join('')).join('')}
      <div style="border-top:1px solid var(--line);margin-top:.5rem;padding-top:.5rem"><label class="switch"><span><b style="font-weight:500">${icon('bell', 'icon-svg i14')} Phone notifications</b><span class="hint" style="display:block;margin:0">Show these reminders in your phone's notification bar, like other apps. ${PUSH.supported() ? (Notification.permission === 'denied' ? '<b class="neg">Blocked</b> — allow notifications for this site in Chrome settings.' : 'With the app installed on Android, Chrome checks about twice a day even when Finora is closed.') : 'This browser can\'t show notifications.'}</span></span>
        <input type="checkbox" class="toggle" data-push ${PUSH.enabled() ? 'checked' : ''} ${PUSH.supported() ? '' : 'disabled'}></label>
        ${PUSH.enabled() ? '<button class="link small" data-pushtest>Send a test notification</button>' : ''}</div></section>
    <section class="card"><h2>Money, categories &amp; import <span class="scope">${esc(curProfile().name)} only</span></h2>
      <div class="set-links">
        <a class="set-link" href="#/money/settings">${icon('sliders', 'icon-svg i16')}<span class="grow"><b>Categories &amp; auto-categorise rules</b><span class="xs muted">${S.categories('expense').length} expense · ${S.categories('income').length} income categories · ${S.all('Rules').length} rules</span></span>${icon('chevr', 'icon-svg i14')}</a>
        <a class="set-link" href="#/money/recurring">${icon('repeat', 'icon-svg i16')}<span class="grow"><b>Recurring payments &amp; SIPs</b><span class="xs muted">${S.all('Recurring').filter(r => String(r.active) !== 'false').length} active</span></span>${icon('chevr', 'icon-svg i14')}</a>
        <a class="set-link" href="#/money/budget">${icon('pie', 'icon-svg i16')}<span class="grow"><b>Monthly budget</b><span class="xs muted">Plan per category, copy or use your averages</span></span>${icon('chevr', 'icon-svg i14')}</a>
        <a class="set-link" href="#/more/import">${icon('download', 'icon-svg i16')}<span class="grow"><b>Import</b><span class="xs muted">Holdings, trades and bank statements · templates</span></span>${icon('chevr', 'icon-svg i14')}</a>
        <a class="set-link" href="#/more/settings?tab=investing">${icon('trend', 'icon-svg i16')}<span class="grow"><b>Returns, charges &amp; prices</b><span class="xs muted">XIRR / CAGR, target colours, custom order, charges</span></span>${icon('chevr', 'icon-svg i14')}</a>
      </div></section>
    <section class="card"><h2>Currency <span class="scope">${esc(curProfile().name)} only</span></h2><p class="small">Totals are shown in <b>₹ INR</b>. Holdings in other currencies are converted with your rates.</p><a class="small" href="#/wealth?tab=allocation&view=geography">Set exchange rates →</a></section>`;
  if (tab === 'investing') { const c = CH.cfg(), at = PX.lastRefresh(), sips = S.all('Recurring').filter(r => String(r.tags || '').includes('sip:') || (r.category === 'Investment' && r.asset_id));
    const F = [['mf_stamp', 'Mutual fund stamp duty on purchases & SIPs', '%'], ['mf_stt_sell', 'STT on equity fund redemptions', '%'], ['exit_load', 'Default exit load on redemptions', '%'],
      ['stt_delivery', 'STT on shares, buy and sell (delivery)', '%'], ['etf_stt_sell', 'STT on ETF sells', '%'], ['stamp_delivery', 'Stamp duty on share / ETF buys', '%'],
      ['exch', 'Exchange transaction charge', '%'], ['sebi_per_cr', 'SEBI fee per crore', '₹'], ['gst', 'GST on brokerage + exchange + SEBI', '%'], ['brokerage', 'Brokerage per order', '₹'], ['dp_sell', 'DP charge per sell (per scrip)', '₹']];
    body = `
    <section class="card"><h2>Prices <span class="scope">${esc(curProfile().name)} only</span></h2><p class="small">Mutual fund NAVs come from AMFI, shares and ETFs from Google Finance, crypto from CoinGecko. Prices refresh when you open the app (every 3 hours, sooner when a newer NAV should be out).</p>
      <p class="hint">Last refreshed: <b>${at ? new Date(at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : 'never'}</b> · latest NAV expected: ${niceDate(PX.expectedNavDate())}</p>
      <button class="btn ghost full" data-a="px">${icon('repeat')} Refresh all prices now</button>
      <a class="small" href="#/wealth?tab=allocation&view=geography">Exchange rates →</a></section>
    <section class="card"><h2>Returns &amp; portfolio view <span class="scope">${esc(curProfile().name)} only</span></h2><p class="hint">How returns (XIRR / CAGR) are worked out and shown, the colours for target vs actual, and the order of your holdings.</p>
      <div class="set-links">
        <button type="button" class="set-link" data-a="ret">${icon('trend', 'icon-svg i16')}<span class="grow"><b>Returns: XIRR &amp; CAGR</b><span class="xs muted">${(() => { const r = S.settingJSON('ret_cfg', {}) || {}; return `${r.mode === 'xirr' ? 'Always XIRR' : 'CAGR for one buy, XIRR otherwise'} · under a year: ${({ annual: 'annualised', plain: 'plain %' })[r.short] || 'automatic'}`; })()}</span></span>${icon('chevr', 'icon-svg i14')}</button>
        <button type="button" class="set-link" data-a="bands">${icon('target', 'icon-svg i16')}<span class="grow"><b>Target vs actual colours</b><span class="xs muted">${(() => { const { g, a } = C.gapBands(); return `Green up to ±${+(g * 100).toFixed(1)}% · amber up to ±${+(a * 100).toFixed(1)}% · red beyond`; })()}</span></span>${icon('chevr', 'icon-svg i14')}</button>
        <button type="button" class="set-link" data-a="order">${icon('sliders', 'icon-svg i16')}<span class="grow"><b>Custom order of holdings</b><span class="xs muted">${S.setting('asset_order') ? 'Your own order is saved' : 'Not set: sorted by value'}</span></span>${icon('chevr', 'icon-svg i14')}</button>
        <a class="set-link" href="#/wealth?tab=allocation">${icon('pie', 'icon-svg i16')}<span class="grow"><b>Target allocation</b><span class="xs muted">Your target % for each class and portfolio</span></span>${icon('chevr', 'icon-svg i14')}</a>
      </div></section>
    <section class="card"><h2>SIPs &amp; orders <span class="scope">${esc(curProfile().name)} only</span></h2><p class="hint">SIPs linked to a holding invest on their own on each date. Every buy, sell or SIP fills at the NAV / closing price of its date; until that is published it shows as Processing (${SE.pending().length} now).</p>
      <p class="small">${sips.length} recurring investment${sips.length === 1 ? '' : 's'}${sips.length ? ': ' + sips.slice(0, 4).map(r => esc(r.description)).join(', ') + (sips.length > 4 ? '…' : '') : ''}</p>
      <div class="row gap wrap"><a class="btn ghost small" href="#/wealth?tab=allocation&view=sip">SIP plan</a><a class="btn ghost small" href="#/money/recurring">Recurring payments</a><a class="btn ghost small" href="#/wealth?tab=allocation">Portfolios &amp; targets</a></div></section>
    <section class="card"><h2>Charges &amp; taxes <span class="scope">${esc(curProfile().name)} only</span></h2><p class="hint">Added to every buy and sell you record, and shown so you can change them per trade. Defaults are India's statutory rates with a zero-brokerage broker (Zerodha-style).</p>
      <label class="switch"><span>Work out charges on trades</span><input type="checkbox" class="toggle" data-ch-on ${c.apply === false ? '' : 'checked'}></label>
      <form id="chf" class="form ch-grid">${F.map(([k, l, u]) => `<label>${l}<span class="amt-in"><input name="${k}" inputmode="decimal" value="${c[k]}"><span class="xs muted">${u}</span></span></label>`).join('')}
        <div class="row gap" style="justify-content:flex-end"><button type="button" class="btn ghost" data-a="chreset">Reset to defaults</button><button class="btn">Save</button></div></form>
      <p class="xs muted">Example: a ₹751 SIP pays ₹${CH.charges({ asset_type: 'Equity Mutual Fund', currency: 'INR' }, 'buy', 751).total.toFixed(2)} stamp duty; selling ₹1,00,000 of shares costs ₹${CH.charges({ asset_type: 'Direct Stock', currency: 'INR' }, 'sell', 100000).total.toFixed(2)}.</p></section>`; }
  if (tab === 'data') body = `
    ${(() => { const bad = S.failedOps(), n = S.status.pending || 0; return bad.length || n ? `<section class="card"><h2>Syncing</h2>
      ${n ? `<p class="small">${n} change${n === 1 ? '' : 's'} saved on this device, waiting to go to your Google Sheet. ${navigator.onLine ? 'Sending now…' : 'They go up as soon as you are online.'}</p>` : ''}
      ${bad.length ? `<p class="small amber">${bad.length} change${bad.length === 1 ? ' was' : 's were'} refused by the sheet (for example a row deleted in the sheet by hand). They are kept on this device.</p><button class="btn ghost small" data-a="retryfail">Try again</button>` : ''}</section>` : ''; })()}
    <section class="card"><h2>Export data <span class="scope">${esc(curProfile().name)} only</span></h2><p class="hint">Download everything (accounts, holdings, trades, loans, goals, transactions…) whenever you like. Your data is yours.</p>
      <div class="exp-list">${b.name === 'google' ? `<button class="btn ghost full" data-a="xlsx">${icon('download')}<span>Excel workbook (.xlsx)<small>Every table, one file</small></span></button>` : ''}
      <button class="btn ghost full" data-a="csv">${icon('download')}<span>CSV<small>One table at a time</small></span></button>
      <button class="btn ghost full" data-a="json">${icon('download')}<span>JSON backup<small>Everything, for re-importing</small></span></button></div></section>
    <section class="card"><h2>Reset data <span class="scope">${esc(curProfile().name)} only</span></h2><p class="hint">Permanently deletes all your accounts, assets, liabilities, snapshots, goals, transactions, recurring items and budgets. Categories and settings are kept. Export first.</p>
      <button class="btn danger ghost full" data-a="reset">Reset data</button></section>`;
  root.innerHTML = `<h1>Settings</h1><p class="muted">Account, preferences &amp; privacy</p>
    <nav class="subnav">${tabs.map(([k, l]) => `<a href="#/more/settings?tab=${k}" class="${k === tab ? 'on' : ''}">${l}</a>`).join('')}</nav>${tab === 'profiles' ? '<div id="pf-tab"></div>' : tab === 'dashboard' ? `<div id="dash-tab">${(D.settingsHtml.profile = curProfile().name, D.settingsHtml())}</div>` : body}`;
  if (tab === 'dashboard') { const box = root.querySelector('#dash-tab'), draw = () => { const y = scrollY; box.innerHTML = D.settingsHtml(); if (scrollY !== y) scrollTo(0, y); }; draw(); D.settingsBind(box, draw); return; }
  if (tab === 'profiles') { import('./profiles.js').then(m => m.renderSettingsTab(root.querySelector('#pf-tab'), app)); return; }
  root.onclick = async e => {
    if (e.target.closest('[data-pushtest]')) { PUSH.test(); return; }
    const t = e.target.closest('[data-set-theme]')?.dataset.setTheme; if (t) { P.setTheme(t); return app.rerender(); }
    const z = e.target.closest('[data-size]')?.dataset.size; if (z) { P.setTextSize(z); return app.rerender(); }
    const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
    if (a === 'sync') { await S.refresh(); app.rerender(); }
    if (a === 'retryfail') { S.retryFailed(); toast('Trying again'); app.rerender(); }
    if (a === 'px') { const bt = e.target.closest('button'); bt.disabled = true; bt.innerHTML = `${icon('repeat')} Refreshing…`;
      try { const r = await PX.refreshAll({ force: true }), n = C.activeAssets().filter(x => x.ticker).length;
        toast(r.updated ? `${r.updated} price${r.updated === 1 ? '' : 's'} updated${r.failed ? ` · ${r.failed} couldn't be fetched` : ''}` : r.failed ? `${r.failed} price${r.failed === 1 ? '' : 's'} couldn't be fetched` : `All ${n} prices checked: no change since the last close${[0, 6].includes(new Date().getDay()) ? ' (markets are closed today)' : ''}`); }
      catch (err) { toast(err.message, 'err'); } app.rerender(); }
    if (a === 'chreset' && await confirmBox('Put all charge rates back to the defaults?', 'Reset')) { S.setSetting('charges', '{}'); toast('Defaults restored'); app.rerender(); }
    if (a === 'install' && !P.isInstalled() && !(await P.installApp())) installHelp();
    if (a === 'out' && await confirmBox('Sign out on this device?', b.name === 'demo' ? 'Leave demo' : 'Sign out')) app.signOut();
    if (a === 'xlsx') { const bt = e.target.closest('button'); bt.disabled = true; try { download(`Finora-${C.today()}.xlsx`, await b.exportXlsx()); toast('Excel file downloaded'); } catch (err) { toast(err.message, 'err'); } bt.disabled = false; }
    if (a === 'json') { download(`Finora-${C.today()}.json`, new Blob([JSON.stringify(Object.fromEntries(Object.keys(TABS).map(k => [k, S.all(k)])), null, 2)], { type: 'application/json' })); toast('Backup downloaded'); }
    if (a === 'ret') return (await import('./returnsui.js')).settings(() => renderSettings(root, { query, app }));
    if (a === 'bands') return (await import('./wealth.js')).bandsSheet(() => renderSettings(root, { query, app }));
    if (a === 'order') return (await import('./assets.js')).openOrderSheet();
    if (a === 'csv') { const tabs = Object.keys(TABS).filter(k => S.all(k).length);   // phones allow one download per tap, so pick a table
      sheet('Export CSV', `<div class="exp-pick">${tabs.map(k => `<button class="row between" data-csv="${k}"><span>${esc(k === 'SipPlan' ? 'SIP plan' : k === 'GoalPlans' ? 'Goal plans' : k)}</span><span class="xs muted">${S.all(k).length} rows ${icon('download', 'icon-svg i14')}</span></button>`).join('')}</div>`,
        { onMount(mm) { mm.addEventListener('click', ev => { const k = ev.target.closest('[data-csv]')?.dataset.csv; if (k) { download(`Finora-${k}-${C.today()}.csv`, new Blob(['\ufeff' + toCsv(S.all(k), TABS[k])], { type: 'text/csv' })); toast(`${k} downloaded`); } }); } }); }
    if (a === 'reset' && await confirmBox('This deletes all your entries, accounts, holdings, loans, goals, snapshots, recurring items and budgets. It cannot be undone.', 'Reset everything')) {
      for (const k of ['Transactions', 'Trades', 'Accounts', 'Assets', 'Liabilities', 'Goals', 'Recurring', 'Budgets', 'Snapshots', 'SipPlan', 'GoalPlans'].filter(k => TABS[k])) for (const r of [...S.all(k)]) S.remove(k, r.id);
      toast('All data deleted');
    }
  };
  const chf = root.querySelector('#chf');
  if (chf) chf.onsubmit = ev => { ev.preventDefault(); const cur = S.settingJSON('charges', {}); for (const el of chf.querySelectorAll('input[name]')) { const v = Number(el.value); if (isFinite(v) && v >= 0) cur[el.name] = v; }
    S.setSetting('charges', JSON.stringify(cur)); toast('Charges saved'); };
  root.onchange = e => {
    if (e.target.dataset.remamt) { S.setSetting(e.target.dataset.remamt, Number(e.target.value) || 0); toast('Saved'); return; }
    if (e.target.hasAttribute('data-ch-on')) { const cur = S.settingJSON('charges', {}); cur.apply = e.target.checked; S.setSetting('charges', JSON.stringify(cur)); }
    if (e.target.dataset.rem) { P.setReminder(e.target.dataset.rem, e.target.checked); app.rerender(); }
    if (e.target.hasAttribute('data-push')) { (async () => { if (e.target.checked) { const r = await PUSH.enable(); if (r === 'granted') { toast('Phone notifications on'); PUSH.test(); pushNow(); } else { toast(r === 'denied' ? 'Notifications are blocked for this site — allow them in Chrome settings' : 'Notifications were not allowed', 'err'); } } else { await PUSH.disable(); toast('Phone notifications off'); } app.rerender(); })(); }
    if (e.target.hasAttribute('data-hide')) { togglePrivacy(); app.rerender(); }
  };
}

// ── Help ────────────────────────────────────────────────────────────
const HELP = [
  ['Getting started', [['Set up your accounts', 'Open Accounts → Add account. Pick the type, type today\'s balance as the opening balance and the date it was true. Entries on or after that date move the balance. For a credit card, enter what you owe as a negative number.'],
    ['Why are my numbers hidden?', 'That\'s privacy mode. Tap the eye at the top (or Menu → Show totals) to show amounts. It only changes what\'s on screen.']]],
  ['Money', [['Add expenses, income and transfers', 'Tap + on Transactions or Quick add on Overview. Moving money between your own accounts (like paying a credit-card bill) is a Transfer, so it doesn\'t count as spending.'],
    ['Auto-categorise with rules', 'Leave Category empty and the first rule whose text appears in the description picks the category. Manage rules in Money settings.'],
    ['Recurring bills, salary and SIPs', 'Set it up once in Recurring. When it\'s due you\'ll see "Review & generate": untick what you didn\'t pay, change amounts for this time, and create them in one tap. An Investment entry can also add to a holding like PPF or EPF.'],
    ['Budgets', 'Money → Budget → Create monthly plan. Auto-suggest uses your last 3 months; Copy from last month repeats your plan.']]],
  ['Wealth', [['Track your investments', 'Wealth → Assets → Add asset. Enter units and buy price, or just the amount for FDs, PPF or property. FDs and RDs with a rate grow on their own. Use Buy more / Sell on a holding to keep units and profit right.'],
    ['Loans you took', 'Wealth → Liabilities → Add liability. With the outstanding, rate and EMI the app shows your debt-free date, interest left and the full schedule. Record payment splits each EMI into principal and interest.'],
    ['Loans you gave', 'Add an asset of type Loan Given. Record repayments as they arrive; it shows how much has been repaid.'],
    ['Snapshots', 'Take a snapshot each month to chart your net worth over time.']]],
  ['Your data', [['Where is my data?', 'In a Google Sheet called "Finora – Data" in your own Google Drive. The app can only see that one sheet. Don\'t rename the first row of any tab.'],
    ['Offline', 'Changes are saved on your phone first and sent to the sheet when you\'re online. The dot at the top shows the sync status.']]],
];
export function renderHelp(root) {
  root.innerHTML = `<h1>How can we help?</h1><p class="muted">Short guides for everything in Finora.</p>${HELP.map(([g, items]) =>
    `<p class="eyebrow pad">${esc(g)}</p><section class="card help">${items.map(([q, a]) => `<details><summary><b>${esc(q)}</b></summary><p>${esc(a)}</p></details>`).join('')}</section>`).join('')}`;
}
