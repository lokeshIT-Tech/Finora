import { lucide } from '../caticons.js';
// Essentials: financial health check — profile, overall score out of 10, and five cards
// (Emergency fund, Savings rate, Term insurance, Health insurance, Debt ratio).
import * as S from '../store.js';
import * as C from '../calc.js';
import { inr, pct, esc, sheet, toast } from '../ui.js';
import { icon } from '../icons.js';

const ui = { open: new Set(), profile: false, edit: new Set() };
const MIN_CHECKS = 3;   // the score needs at least this many real answers: one answered check out of five says nothing about your health
const LIQUID_TYPES = new Set(['Savings Account', 'Cash', 'Bank FD', 'Corporate FD', 'Recurring Deposit', 'Liquid Fund', 'Debt Mutual Fund', 'Arbitrage Fund']);
const ST = { 2: ['Perfect', 'ok'], 1: ['Good', 'warn'], 0: ['Risky', 'bad'], [-1]: ['Not answered', 'muted'], [-2]: ['Needs your expenses', 'muted'] };
const num = k => { const v = S.setting(k); return v === '' || v == null || !Number.isFinite(Number(v)) ? null : Number(v); };

// Years to financial independence by savings rate (5% real return, 4% withdrawal), interpolated.
const FI = [[0.1, 51], [0.2, 37], [0.3, 28], [0.4, 22], [0.5, 17], [0.6, 12.5], [0.65, 10.5], [0.7, 8.5], [0.8, 5.5], [0.9, 2.5]];
function yearsToFI(r) {
  if (r <= 0) return Infinity; if (r < FI[0][0]) return 51 + (FI[0][0] - r) * 200;
  for (let i = 1; i < FI.length; i++) if (r <= FI[i][0]) { const [a, ya] = FI[i - 1], [b, yb] = FI[i]; return ya + (yb - ya) * (r - a) / (b - a); }
  return 2.5;
}

const isOn = v => v === true || v === 'TRUE' || v === 'true';
/** Everything that could back an emergency fund: your accounts (not credit cards) and holdings. `auto` marks the ones
 *  counted when you haven't chosen: savings/cash accounts, cash & savings, FDs/RDs and liquid or debt funds. */
function efPool() {
  return [...C.activeAccounts().filter(a => a.type !== 'Credit card').map(a => ({ id: a.id, kind: a.type, name: a.name, group: 'Accounts', v: Math.max(0, C.accountBalance(a) * C.fxRate(a.currency)), flag: isOn(a.emergency_fund), auto: a.type !== 'Broker', tab: 'Accounts' })),
    ...C.activeAssets().filter(a => a.asset_type !== 'Loan Given').map(a => { const liquid = a.category === 'Cash & Savings' || LIQUID_TYPES.has(a.asset_type);
      return { id: a.id, kind: a.asset_type, name: a.name, group: liquid ? 'Liquid investments' : 'Other investments', v: C.assetValue(a), flag: isOn(a.emergency_fund), auto: liquid, tab: 'Assets' }; })];
}
/** What counts now: what you picked (the "emergency fund" switch on accounts and holdings), else the auto-detected ones. */
function efChosen(pool) {
  const legacy = String(S.setting('ef_ids') || '').split(',').filter(Boolean);
  if (legacy.length) return { items: pool.filter(c => legacy.includes(c.id)), how: 'chosen by you' };
  const picked = pool.filter(c => c.flag);
  return picked.length ? { items: picked, how: 'chosen by you' } : { items: pool.filter(c => c.auto), how: 'auto-detected' };
}

function model() {
  const e = C.essentials(), w = C.wealth();
  // Savings rate uses only the accounts you count for it; runway and insurance use all your spending.
  const age = num('profile_age'), income = num('profile_monthly_income') ?? e.autoIncome, expense = num('profile_monthly_expense') ?? e.autoExpenseAll;
  const savings = num('profile_monthly_savings') ?? Math.max(0, income - (num('profile_monthly_expense') ?? e.autoExpense));
  const cands = efPool(), { items: efItems, how: efHow } = efChosen(cands), chosen = efItems.map(c => c.id);
  const ef = efItems.reduce((s, c) => s + c.v, 0), runway = expense ? ef / expense : 0;
  // A check is scored only when there is something to judge: real numbers, or an answer you gave (no loans, no policy).
  const efS = !expense ? -1 : runway >= 6 ? 2 : runway >= 3 ? 1 : 0;
  const sr = income ? savings / income : 0, srS = !income ? -1 : sr >= 0.3 ? 2 : sr >= 0.2 ? 1 : 0;
  const noTerm = S.setting('term_none') === 'yes', noHealth = S.setting('health_none') === 'yes';
  const term = num('term_cover') ?? (noTerm ? 0 : null), idealTerm = Math.max(0, 25 * expense * 12 - w.netWorth);
  const termS = term == null ? -1 : noTerm ? 0 : !expense ? (income ? (term >= 120 * income ? 2 : term >= 60 * income ? 1 : 0) : term > 0 ? 1 : 0) :   /* no expenses yet: 10× yearly income is the usual yardstick */ idealTerm <= 0 && term > 0 ? 2 : term >= idealTerm && term > 0 ? 2 : term >= idealTerm / 2 && term > 0 ? 1 : 0;
  const deps = num('health_dependents') ?? 0, health = num('health_cover') ?? (noHealth ? 0 : null);
  const hMin = 500000 * (deps >= 2 ? 1.5 : 1), hGood = 1000000 * (deps >= 2 ? 1.5 : 1);
  const healthS = health == null ? -1 : health >= hGood ? 2 : health >= hMin ? 1 : 0;
  // No loans entered isn't the same as "no loans": until you confirm it, the debt check waits.
  const noLiab = S.setting('liab_none') === 'yes', hasLiab = w.liabilities > 0;
  const dr = w.assets ? w.liabilities / w.assets : (w.liabilities ? 1 : 0), drS = !hasLiab && !noLiab ? -1 : !hasLiab ? 2 : dr <= 0.1 ? 2 : dr <= 0.3 ? 1 : 0;
  const checks = [efS, srS, termS, healthS, drS], answered = checks.filter(x => x >= 0);
  const score = answered.length >= MIN_CHECKS ? Math.round(answered.reduce((a, b) => a + b, 0) * 10 / (answered.length * 2) * 10) / 10 : null;
  return { age, income, expense, savings, ef, efItems, efHow, cands, chosen, runway, efS, sr, srS, term, idealTerm, termS, deps, health, hMin, hGood, healthS, dr, drS, score, answered: answered.length, noTerm, noHealth, noLiab, hasLiab, w,
    auto: { income: e.autoIncome, expense: e.autoExpense } };
}

const scale = (frac, marks, color) => `<div class="ess-scale"><div class="bar" style="height:8px"><span style="width:${Math.max(0, Math.min(1, frac)) * 100}%;background:${color}"></span></div>
  <div class="row between xs muted" style="margin-top:.25rem">${marks.map(m => `<span>${m}</span>`).join('')}</div></div>`;
const colorOf = s => s === 2 ? 'var(--pos)' : s === 1 ? '#d4a20b' : s === 0 ? 'var(--neg)' : 'var(--line)';

const ESS_IC = {"👤": ["user-round", "#475569"], "🛟": ["life-buoy", "#0d9488"], "💰": ["piggy-bank", "#16a34a"], "🛡️": ["shield-check", "#2563eb"], "🏥": ["heart-pulse", "#e11d48"], "⚖️": ["scale", "#ea580c"]};
const essIc = e => { const [n, c] = ESS_IC[e] || ['circle', '#64748b']; return `<span class="ess-emo" style="color:${c};background:color-mix(in srgb, ${c} 12%, var(--card))">${lucide(n, 'icon-svg i18')}</span>`; };
const fmtIN = v => v === '' || v == null ? '' : Number(v).toLocaleString('en-IN');
const words = v => { v = Number(v) || 0; return v >= 1e7 ? `₹${+(v / 1e7).toFixed(2)} Cr` : v >= 1e5 ? `₹${+(v / 1e5).toFixed(2)} L` : v ? `₹${v.toLocaleString('en-IN')}` : ''; };
/** Cover amount box (₹, Indian commas, amount in words) + quick picks + optional policy details. */
function coverForm(key, value, picks) {
  const d = k => esc(S.setting(`${key}_${k}`) || '');
  return `<form class="ess-in" data-set="${key}_cover"><div class="row gap" style="align-items:stretch"><label class="amt-in grow"><span>₹</span><input data-amt inputmode="numeric" autocomplete="off" placeholder="Cover amount" value="${fmtIN(value ?? '')}" aria-label="Cover amount"><em class="amt-w xs muted">${words(value)}</em></label><button class="btn">Save</button></div>
    <div class="chip-wrap" style="margin-top:.5rem">${picks.map(v => `<button type="button" class="chip" data-pick="${v}">${words(v)}</button>`).join('')}</div>
    <details class="pol" ${S.setting(`${key}_insurer`) ? 'open' : ''}><summary class="small">Policy details <span class="xs muted">(optional)</span></summary>
      <div class="pol-grid"><label>Insurer<input name="insurer" value="${d('insurer')}" placeholder="${key === 'term' ? 'e.g. HDFC Life' : 'e.g. Star Health'}"></label>
        <label>Premium / year<label class="amt-in sm"><span>₹</span><input name="premium" data-amt2 inputmode="numeric" value="${fmtIN(S.setting(`${key}_premium`) || '')}" placeholder="0"></label></label>
        <label>Renews on<input name="renewal" type="date" value="${d('renewal')}"></label>${key === 'term' ? `<label>Covered till age<input name="till" inputmode="numeric" value="${d('till')}" placeholder="e.g. 65"></label>` : `<label>Type<select name="kind"><option value="">Not set</option>${['Individual', 'Family floater', 'Employer group', 'Super top-up'].map(o => `<option ${S.setting(`${key}_kind`) === o ? 'selected' : ''}>${o}</option>`).join('')}</select></label>`}</div></details></form>`;
}
function card(key, emoji, title, s, value, sub, body, details) {
  const op = ui.open.has(key), [lab, cls] = ST[s];
  return `<section class="card ess-card"><button class="ess-head" data-open="${key}">${essIc(emoji)}<div class="grow" style="text-align:left"><b>${title}</b><span class="xs muted" style="display:block">${sub}</span></div>
      <span class="status ${cls}">${lab}</span>${icon('chev', 'icon-svg i14 ' + (op ? '' : 'rotm'))}</button>
    <p class="mid" style="margin:.625rem 0 .25rem">${value}</p>${body}${op ? `<div class="ess-more">${details}</div>` : ''}</section>`;
}

/** Big number on an insurance card: the saved cover, "None" if you said so, or a dash. */
function coverValue(key, none) { const v = num(`${key}_cover`); return v != null ? inr(v) : none ? 'None' : '–'; }
/** Insurance card body. Nothing counts until you answer: saved cover shows as a summary with Edit / Remove;
 *  no answer yet asks the question; the form opens only when you add or edit. Example amounts are chips, never values. */
function coverBlock(key, what, none, picks) {
  const v = num(`${key}_cover`), st = k => S.setting(`${key}_${k}`) || '';
  if (ui.edit.has(key)) return `${coverForm(key, v, picks)}<button type="button" class="link small" data-cancel-edit="${key}" style="margin-top:.5rem">Cancel</button>`;
  if (v != null) {
    const bits = [st('insurer'), Number(st('premium')) ? `${inr(Number(st('premium')), { full: true })}/yr premium` : '', st('renewal') ? `renews ${st('renewal').split('-').reverse().join('/')}` : '', st('kind'), st('till') ? `till age ${st('till')}` : ''].filter(Boolean);
    return `<div class="ess-saved"><div class="grow"><span class="xs muted">Saved cover</span><b>${inr(v, { full: true })}</b>${bits.length ? `<span class="xs muted">${esc(bits.join(' · '))}</span>` : ''}</div>
      <div class="row gap"><button type="button" class="btn small ghost" data-edit="${key}">${icon('pencil', 'icon-svg i12')} Edit</button><button type="button" class="link small neg" data-clear="${key}">Remove</button></div></div>`;
  }
  if (none) return `<div class="ess-ask"><span class="small muted">You said you don't have ${what}.</span><button class="link small" data-undo="${key}_none">Change</button></div>`;
  return `<div class="ess-ask"><span class="small">Do you have ${what}?</span><div class="row gap"><button type="button" class="btn small" data-edit="${key}">Yes, add my cover</button><button type="button" class="btn small ghost" data-none="${key}_none">I don't have one</button></div></div>`;
}
export function render(root) {
  const m = model();
  const label = m.score == null ? 'Not enough data yet' : m.score >= 9 ? 'Excellent' : m.score >= 7 ? 'Good' : m.score >= 4 ? 'Getting There' : 'Needs Attention';
  const fi = yearsToFI(m.sr);
  const invalid = m.income && m.income < m.expense + m.savings - 1;
  root.innerHTML = `<div style="margin-top:.75rem"><h1 style="margin:0">Essentials</h1><p class="page-sub">Your financial health at a glance</p></div>
  <section class="card"><button class="ess-head" data-profile>${essIc('👤')}<div class="grow" style="text-align:left"><b>Financial profile</b><span class="xs muted" style="display:block">${m.age ? m.age + ' yrs · ' : ''}${inr(m.income)}/mo income · ${inr(m.expense)}/mo expense</span></div>${icon('chev', 'icon-svg i14 ' + (ui.profile ? '' : 'rotm'))}</button>
    ${ui.profile ? `<form class="form" id="pf" style="margin-top:.75rem">
      <div class="grid2"><label>Age<input name="profile_age" type="number" value="${esc(S.setting('profile_age'))}" placeholder="e.g. 28"></label>
        <label>Monthly income<input name="profile_monthly_income" type="number" step="any" value="${esc(S.setting('profile_monthly_income'))}" placeholder="auto: ${Math.round(m.auto.income)}"></label></div>
      <div class="grid2"><label>Monthly expense<input name="profile_monthly_expense" type="number" step="any" value="${esc(S.setting('profile_monthly_expense'))}" placeholder="auto: ${Math.round(m.auto.expense)}"></label>
        <label>Monthly savings<input name="profile_monthly_savings" type="number" step="any" value="${esc(S.setting('profile_monthly_savings'))}" placeholder="auto: income − expense"></label></div>
      <p class="neg xs" id="pf-err" ${invalid ? '' : 'hidden'}>Income should be ≥ expense + savings</p>
      <p class="hint">Blank fields use your average from the last 3 months of transactions.</p><button class="btn full">Save profile</button></form>` : ''}</section>
  <section class="card ess-score"><span class="label">Overall score</span><div class="row between" style="align-items:flex-end"><p class="big" style="margin:.25rem 0 0">${m.score == null ? '–' : m.score}<span class="muted" style="font-size:1.125rem">/10</span></p><b class="${m.score == null ? 'muted' : m.score >= 7 ? 'pos' : m.score >= 4 ? 'amber' : 'neg'}">${label}</b></div>
    <p class="xs muted" style="margin:.25rem 0 0">${m.answered === 5 ? 'All 5 checks answered.' : m.answered < MIN_CHECKS ? `${m.answered} of 5 checks answered. Answer at least ${MIN_CHECKS} below to see your score.` : `${m.answered} of 5 checks answered. The score uses only those; answer the rest for a full score.`}</p>
    <div class="ess-dots">${[['Emergency', m.efS], ['Savings', m.srS], ['Term', m.termS], ['Health', m.healthS], ['Debt', m.drS]].map(([n, s]) => `<span data-tip="${n}: ${ST[s][0]}"><i style="background:${colorOf(s)}"></i>${n}</span>`).join('')}</div></section>
  ${!m.expense ? `<section class="card"><b>Monthly expense data needed</b><p class="muted small" style="margin:.25rem 0 0">Add a few expenses or fill in your financial profile to calculate these checks.</p></section>` : ''}

  ${card('ef', '🛟', 'Emergency fund', m.efS, m.efS < 0 ? '–' : `${m.runway.toFixed(1)} months`, m.efS < 0 ? 'Needs your monthly expense (add expenses or fill the profile)' : `${inr(m.ef)} counted`,
    scale(m.runway / 12, ['0', '3m', '6m', '12m+'], colorOf(m.efS)) + `<div class="ess-count"><span class="xs muted">${m.efItems.length} item${m.efItems.length === 1 ? '' : 's'} counted · ${m.efHow} · ${inr(m.ef)}</span><button type="button" class="btn small ghost" data-ef-change>${icon('pencil', 'icon-svg i12')} Edit what counts</button></div>`,
    `<p class="small">Based on <b>${inr(m.expense)}</b> monthly expenses:</p>
    ${[3, 6, 12].map(k => `<div class="kv small"><span>${k} months</span><span>${inr(m.expense * k)} ${m.ef >= m.expense * k ? '<span class="pos">✓</span>' : `<span class="xs neg">gap ${inr(m.expense * k - m.ef)}</span>`}</span></div>`).join('')}
    <div class="row between" style="margin-top:.75rem"><span class="label">Counted · ${m.efHow}</span><button class="link xs" data-ef-change>Edit</button></div>
    ${m.efItems.map(c => `<div class="kv small"><span class="truncate">${esc(c.name)} <span class="xs muted">${esc(c.kind)}</span></span><span>${inr(c.v)}</span></div>`).join('') || '<p class="xs muted">No liquid assets found. Add a savings account, FD or liquid fund.</p>'}
    <p class="hint">Keep 6 months of expenses in cash & savings, FDs/RDs or liquid/debt funds you can reach within days. Don't count equity: it can fall just when you need it.</p>`)}

  ${card('sr', '💰', 'Savings rate', m.srS, m.srS < 0 ? '–' : pct(m.sr), m.srS < 0 ? 'Needs your monthly income (add income or fill the profile)' : `${inr(m.savings)} of ${inr(m.income)} a month`,
    scale(m.sr / 0.8, ['0', '20%', '50%', '80%+'], colorOf(m.srS)) + (() => { const all = C.activeAccounts(), on = all.filter(a => !isOn(a.exclude_savings));
      return `<div class="ess-count"><span class="xs muted">${on.length === all.length ? 'All accounts counted' : `${on.length} of ${all.length} accounts counted`}</span><button type="button" class="btn small ghost" data-sr-change>${icon('pencil', 'icon-svg i12')} Edit what counts</button></div>`; })() + `<p class="xs muted" style="margin:.5rem 0 0">Time to financial independence at this rate: <b>${Number.isFinite(fi) ? (fi < 3 ? 'under 3' : fi.toFixed(fi < 10 ? 1 : 0)) + ' years' : 'never'}</b></p>`,
    `<p class="label" style="margin-top:.25rem">Monthly budget breakdown</p>
    <div class="split" style="margin:.5rem 0">${m.income ? `<span style="flex:${m.expense};background:var(--neg)" data-tip="Expenses ${inr(m.expense)}"></span><span style="flex:${m.savings};background:var(--pos)" data-tip="Savings ${inr(m.savings)}"></span><span style="flex:${Math.max(0, m.income - m.expense - m.savings)};background:var(--line)" data-tip="Unassigned"></span>` : ''}</div>
    <div class="kv small"><span>Income</span><b>${inr(m.income)}</b></div><div class="kv small"><span>Expenses</span><span class="neg">${inr(m.expense)} · ${pct(m.income ? m.expense / m.income : 0)}</span></div><div class="kv small"><span>Savings</span><span class="pos">${inr(m.savings)} · ${pct(m.sr)}</span></div>
    <table class="tbl" style="margin-top:.75rem"><thead><tr><th>Savings rate</th><th>Years to FI</th></tr></thead><tbody>${FI.map(([r, y]) => `<tr class="${Math.abs(r - m.sr) < 0.05 ? 'hl' : ''}"><td>${Math.round(r * 100)}%</td><td>${r === 0.9 ? '&lt;3' : y}</td></tr>`).join('')}</tbody></table>
    <p class="hint">Assumes a 5% real return and a 4% withdrawal rate. Aim for 20%+; every extra 10% cuts years off.</p>`)}

  ${card('term', '🛡️', 'Term insurance', m.termS, coverValue('term', m.noTerm), m.expense ? `Ideal cover ${inr(m.idealTerm)}` : 'Add your monthly expense to see the ideal cover',
    coverBlock('term', 'term life insurance', m.noTerm, [5e6, 1e7, 2e7, 5e7]),
    `<p class="small">Ideal cover = 25 × yearly expenses − net worth<br><span class="muted">= 25 × ${inr(m.expense * 12)} − ${inr(m.w.netWorth)} = <b>${inr(m.idealTerm)}</b></span></p>
    ${m.term != null && m.idealTerm > m.term ? `<p class="small neg">Shortfall: ${inr(m.idealTerm - m.term)}</p>` : ''}
    <p class="hint">Pure term plans are the cheapest way to replace your income for dependents. Skip endowment and ULIP policies for this.</p>`)}

  ${card('health', '🏥', 'Health insurance', m.healthS, coverValue('health', m.noHealth), `Recommended ${inr(m.hMin)} minimum · ${inr(m.hGood)} good`,
    coverBlock('health', 'health insurance', m.noHealth, [5e5, 1e6, 2.5e6, 5e6]),
    `<label class="small">Dependents covered<select data-deps>${[0, 1, 2, 3, 4, 5].map(n => `<option ${n === m.deps ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <p class="hint">Medical costs rise ~14% a year. A base policy plus a cheap super top-up is the easiest way to reach ${inr(m.hGood)}+. Don't rely only on employer cover.</p>`)}

  ${card('debt', '⚖️', 'Debt ratio', m.drS, m.drS < 0 ? 'Any loans?' : !m.hasLiab ? 'No debt' : pct(m.dr), m.hasLiab ? `${inr(m.w.liabilities)} owed on ${inr(m.w.assets)} of assets` : m.noLiab ? 'You confirmed you have no loans or card dues' : 'No loans entered yet',
    (!m.hasLiab && !m.noLiab ? `<div class="ess-ask"><span class="small">No loans are entered. Do you have any loans or credit card dues?</span><div class="row gap"><a class="btn small" href="#/wealth?new=liability">Add a loan</a><button class="btn small ghost" data-none="liab_none">I have none</button></div></div>`
      : !m.hasLiab && m.noLiab ? `<div class="ess-ask"><span class="small muted">You confirmed you have no loans.</span><button class="link small" data-undo="liab_none">Change</button></div>` : '') + (m.drS >= 0 ? scale(m.dr / 0.5, ['0', '10%', '30%', '50%+'], colorOf(m.drS)) : ''),
    `<div class="kv small"><span>Net worth</span><b>${inr(m.w.netWorth)}</b></div>
    <div class="kv small"><span>Under 10%</span><span class="pos">Perfect</span></div><div class="kv small"><span>10–30%</span><span class="amber">Good</span></div><div class="kv small"><span>Over 30%</span><span class="neg">Risky</span></div>
    <p class="hint">Clear high-interest debt (credit cards, personal loans) first. Home loans are fine within this range.</p>`)}`;

  root.onclick = e => {
    const op = e.target.closest('[data-open]')?.dataset.open; if (op) { ui.open.has(op) ? ui.open.delete(op) : ui.open.add(op); return render(root); }
    if (e.target.closest('[data-profile]')) { ui.profile = !ui.profile; return render(root); }
    if (e.target.closest('[data-ef-change]')) return efSheet(m);
    if (e.target.closest('[data-sr-change]')) return srSheet();
    const none = e.target.closest('[data-none]')?.dataset.none; if (none) { S.setSetting(none, 'yes'); toast('Saved'); return; }
    const undo = e.target.closest('[data-undo]')?.dataset.undo; if (undo) { S.setSetting(undo, ''); return; }
    const ed = e.target.closest('[data-edit]')?.dataset.edit; if (ed) { ui.edit.add(ed); ui.open.delete(ed); render(root); root.querySelector(`[data-set="${ed}_cover"] [data-amt]`)?.focus(); return; }
    const ce = e.target.closest('[data-cancel-edit]')?.dataset.cancelEdit; if (ce) { ui.edit.delete(ce); return render(root); }
    const cl = e.target.closest('[data-clear]')?.dataset.clear; if (cl) { import('../ui.js').then(async U => { if (!(await U.confirmBox(`Remove your saved ${cl === 'term' ? 'term' : 'health'} insurance? The check goes back to "Not answered".`, 'Remove'))) return;
      S.bulk(() => ['cover', 'insurer', 'premium', 'renewal', 'till', 'kind'].forEach(k => { if (S.setting(`${cl}_${k}`)) S.setSetting(`${cl}_${k}`, ''); })); toast('Removed'); }); return; }
  };
  root.onchange = e => { if (e.target.matches('[data-deps]')) S.setSetting('health_dependents', e.target.value); };
  root.querySelectorAll('.ess-in').forEach(f => {
    const a = f.querySelector('[data-amt]'), w = f.querySelector('.amt-w'), key = f.dataset.set.replace('_cover', '');
    const fmt = inp => { const raw = inp.value.replace(/\D/g, ''), fromEnd = inp.value.length - inp.selectionStart; inp.value = raw ? Number(raw).toLocaleString('en-IN') : ''; const p = Math.max(0, inp.value.length - fromEnd); try { inp.setSelectionRange(p, p); } catch {} return raw; };
    a.oninput = () => { w.textContent = words(fmt(a)); };
    f.querySelector('[data-amt2]').oninput = e => fmt(e.target);
    f.onclick = e => { const p = e.target.closest('[data-pick]'); if (p) { a.value = Number(p.dataset.pick).toLocaleString('en-IN'); w.textContent = words(p.dataset.pick); a.focus(); } };
    f.onsubmit = ev => { ev.preventDefault(); const raw = a.value.replace(/\D/g, ''); if (!raw) return toast('Enter your cover amount', 'err'); ui.edit.delete(key);
      S.bulk(() => { S.setSetting(f.dataset.set, raw); if (raw && S.setting(`${key}_none`) === 'yes') S.setSetting(`${key}_none`, '');
        for (const k of ['insurer', 'premium', 'renewal', 'till', 'kind']) { const el = f.elements[k]; if (!el) continue; const v = k === 'premium' ? el.value.replace(/\D/g, '') : el.value.trim(); if (v !== (S.setting(`${key}_${k}`) || '')) S.setSetting(`${key}_${k}`, v); } });
      document.activeElement?.blur(); toast('Saved'); };
  });
  const pf = root.querySelector('#pf');
  if (pf) {
    pf.oninput = () => { const v = k => Number(pf[k].value || pf[k].placeholder.replace(/\D/g, '')) || 0;
      const inc = v('profile_monthly_income'), ex = v('profile_monthly_expense'), sv = pf.profile_monthly_savings.value === '' ? Math.max(0, inc - ex) : Number(pf.profile_monthly_savings.value);
      root.querySelector('#pf-err').hidden = !(inc && inc < ex + sv - 1); };
    pf.onsubmit = ev => { ev.preventDefault(); if (!root.querySelector('#pf-err').hidden) return toast('Income should be ≥ expense + savings', 'err');
      for (const k of ['profile_age', 'profile_monthly_income', 'profile_monthly_expense', 'profile_monthly_savings']) if (String(pf[k].value) !== String(S.setting(k) ?? '')) S.setSetting(k, pf[k].value);
      ui.profile = false; toast('Profile saved'); };
  }
}

// ── "Edit what counts": a total on top, then your bank & cash accounts, broker accounts and investments as separate
//    groups, one row each (icon · name and type · value · switch). Pick as many as you like.
const ACC_IC = { 'Bank account': 'landmark', Cash: 'banknote', Wallet: 'wallet', Broker: 'trending-up', 'Credit card': 'credit-card', Other: 'layers' };
const pkRow = (id, icon, name, sub, value, on) => `<label class="pk-row"><span class="pk-ic">${lucide(icon, 'icon-svg i16')}</span><span class="pk-t"><b>${esc(name)}</b><span>${esc(sub)}</span></span>${value == null ? '' : `<span class="pk-v">${value}</span>`}<input type="checkbox" class="toggle" value="${id}" ${on ? 'checked' : ''} aria-label="${esc(name)}"></label>`;
const pkGroup = (title, rows) => rows.length ? `<p class="pk-h">${esc(title)}</p><div class="pk-card">${rows.join('')}</div>` : '';
function efSheet(m) {
  const sel = new Set(m.chosen), by = g => m.cands.filter(c => c.group === g);
  const accs = by('Accounts'), bank = accs.filter(c => c.kind !== 'Broker'), brokers = accs.filter(c => c.kind === 'Broker');
  const row = (c, ic) => pkRow(c.id, ic, c.name, `${c.kind}${c.auto ? ' · suggested' : ''}`, inr(c.v), sel.has(c.id));
  sheet('Emergency fund', `<div class="pk">
    <div class="pk-sum"><span class="xs muted">Counted as emergency fund</span><b id="pk-tot"></b><span class="xs muted" id="pk-mo"></span></div>
    <p class="hint" style="margin:.75rem 0 0">Switch on everything you could reach within a few days. Suggested ones are what Finora counts when you haven't chosen.</p>
    ${pkGroup('Bank & cash accounts', bank.map(c => row(c, ACC_IC[c.kind] || 'landmark')))}${pkGroup('Broker accounts', brokers.map(c => row(c, 'trending-up')))}
    ${pkGroup('Liquid investments', by('Liquid investments').map(c => row(c, 'piggy-bank')))}${pkGroup('Other investments', by('Other investments').map(c => row(c, 'coins')))}
    ${m.cands.length ? '' : '<p class="muted small">Add a savings account, FD or liquid fund first.</p>'}
    <div class="pk-foot"><button type="button" class="btn ghost" data-auto>Use suggested</button><button type="button" class="btn grow" data-save>Save</button></div></div>`, { onMount(el, close) {
    const ids = () => new Set([...el.querySelectorAll('.pk-row input:checked')].map(i => i.value));
    const tot = () => { const on = ids(), v = m.cands.filter(c => on.has(c.id)).reduce((s2, c) => s2 + c.v, 0);
      el.querySelector('#pk-tot').textContent = inr(v, { full: true }); el.querySelector('#pk-mo').textContent = `${on.size} selected${m.expense ? ` · ${(v / m.expense).toFixed(1)} months of expenses` : ''}`; };
    el.addEventListener('change', tot); tot();
    const save = on => S.bulk(() => { if (S.setting('ef_ids')) S.setSetting('ef_ids', '');
      for (const c of m.cands) { const x = on.has(c.id); if (x !== c.flag) S.update(c.tab, c.id, { emergency_fund: x }); } });
    el.querySelector('[data-auto]').onclick = () => { save(new Set()); close(); toast('Using suggested'); };
    el.querySelector('[data-save]').onclick = () => { save(ids()); close(); toast('Emergency fund updated'); };
  } });
}
/** Savings rate: which accounts' income and expenses count (the "Count in savings rate" switch on each account). */
function srSheet() {
  const all = C.activeAccounts(), isCounted = a => !isOn(a.exclude_savings);
  const grp = (title, list) => pkGroup(title, list.map(a => pkRow(a.id, ACC_IC[a.type] || 'landmark', a.name, a.type, null, isCounted(a))));
  sheet('Savings rate', `<div class="pk">
    <div class="pk-sum"><span class="xs muted">Accounts counted</span><b id="pk-tot"></b></div>
    <p class="hint" style="margin:.75rem 0 0">Income and expenses in the switched-on accounts make up your savings rate. Switch off, say, a business account or a family member's card. Entries without an account always count.</p>
    ${grp('Bank & cash accounts', all.filter(a => !['Credit card', 'Broker'].includes(a.type)))}${grp('Credit cards', all.filter(a => a.type === 'Credit card'))}${grp('Broker accounts', all.filter(a => a.type === 'Broker'))}
    ${all.length ? '' : '<p class="muted small">No accounts yet.</p>'}
    <div class="pk-foot"><button type="button" class="btn ghost grow" data-close>Cancel</button><button type="button" class="btn grow" data-save>Save</button></div></div>`, { onMount(el, close) {
    const tot = () => { el.querySelector('#pk-tot').textContent = `${el.querySelectorAll('.pk-row input:checked').length} of ${all.length}`; };
    el.addEventListener('change', tot); tot();
    el.querySelector('[data-save]').onclick = () => { const on = new Set([...el.querySelectorAll('.pk-row input:checked')].map(i => i.value));
      S.bulk(() => all.forEach(a => { const ex = !on.has(a.id); if (ex !== isOn(a.exclude_savings)) S.update('Accounts', a.id, { exclude_savings: ex }); })); close(); toast('Savings rate updated'); };
  } });
}
