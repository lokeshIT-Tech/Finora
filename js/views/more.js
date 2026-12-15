import { nav } from '../nav.js';
// More: settings, categories, rules, data export, sign out.
import * as S from '../store.js';
import { esc, sheet, options, formData, toast, confirmBox } from '../ui.js';
import { catBadge, lucide } from '../caticons.js';
import * as C from '../calc.js';
import { icon } from '../icons.js';
import * as goals from './goals.js';
import { replaceRoute } from '../nav.js';
import * as essentials from './essentials.js';
import * as calculators from './calculators.js';
import * as M from './menu.js';

function categoriesSheet() {
  const draw = el => {
    const body = el.querySelector('.sheet-body');
    const kind = body.dataset.kind || 'expense';
    body.innerHTML = `<div class="seg small">${['expense', 'income'].map(k => `<button data-k="${k}" class="${k === kind ? 'on' : ''}">${k === 'expense' ? 'Expense' : 'Income'}</button>`).join('')}</div>
      <p class="hint">Hide categories you don't use. "Exempt" categories don't count in spending/income totals (e.g. Investment, Credit Card Payment).</p>
      <ul class="list">${S.categories(kind).map(c => `<li><div class="grow ${c.hidden ? 'muted' : ''}">${esc(c.name)}${c.custom ? ' <span class="tag">custom</span>' : ''}</div>
        <label class="check small"><input type="checkbox" data-ex="${c.id}" ${c.exempt ? 'checked' : ''}> Exempt</label>
        <button class="link small" data-hide="${c.id}">${c.hidden ? 'Show' : 'Hide'}</button>
        ${c.custom ? `<button class="link small neg" data-del="${c.id}">Delete</button>` : ''}</li>`).join('')}</ul>
      <form class="row gap" id="newcat"><input name="name" placeholder="New ${kind} category" required class="grow"><button class="btn small">Add</button></form>`;
    body.dataset.kind = kind;
    body.querySelector('#newcat').onsubmit = e => {
      e.preventDefault();
      const name = e.target.name.value.trim();
      if (S.categories().some(c => c.name.toLowerCase() === name.toLowerCase())) return toast('That category already exists', 'err');
      S.add('Categories', { kind, name, exempt: false, hidden: false, custom: true, sort_order: 100 + S.categories(kind).length });
      draw(el);
    };
  };
  sheet('Categories', '', { onMount(el) {
    draw(el);
    el.addEventListener('click', e => {
      const t = e.target, body = el.querySelector('.sheet-body');
      if (t.dataset.k) { body.dataset.kind = t.dataset.k; draw(el); }
      if (t.dataset.hide) { const c = S.get('Categories', t.dataset.hide); S.update('Categories', c.id, { hidden: !c.hidden }); draw(el); }
      if (t.dataset.del) { S.remove('Categories', t.dataset.del); draw(el); }
    });
    el.addEventListener('change', e => { if (e.target.dataset.ex) S.update('Categories', e.target.dataset.ex, { exempt: e.target.checked }); });
  } });
}

/** Budget rules: which categories count in your spending / income totals (budgets, insights, savings rate). */
function budgetRules(onDone) {
  const draw = el => {
    const row = c => `<label class="cm-row" style="cursor:pointer">${catBadge(c.name, c.kind === 'income' ? 'Income' : 'Expense', 'sm')}<span class="grow">${esc(c.name)}</span><span class="xs muted">${c.exempt ? 'Not counted' : 'Counted'}</span><input type="checkbox" class="toggle" data-ex="${c.id}" ${c.exempt ? '' : 'checked'}></label>`;
    el.querySelector('.sheet-body').innerHTML = `<p class="hint" style="margin-top:0">Turn a category off when it's money moving between your own pockets — investments, credit-card bills, transfers — so it doesn't inflate your spending or income.</p>
      <p class="label" style="margin:.75rem 0 .375rem">Expense categories</p><div class="cm-list">${S.categories('expense').map(row).join('')}</div>
      <p class="label" style="margin:1rem 0 .375rem">Income categories</p><div class="cm-list">${S.categories('income').map(row).join('')}</div>`;
  };
  sheet('Budget rules', '', { onMount(el) { draw(el);
    el.addEventListener('change', e => { const id = e.target.dataset.ex; if (!id) return; S.update('Categories', id, { exempt: !e.target.checked }); e.target.previousElementSibling.textContent = e.target.checked ? 'Counted' : 'Not counted'; });
  } });
  addEventListener('mm:sheetclosed', function f() { removeEventListener('mm:sheetclosed', f); onDone?.(); });
}

function rulesSheet() {
  const draw = el => {
    const cats = S.categories().filter(c => !c.hidden).map(c => c.name);
    el.querySelector('.sheet-body').innerHTML = `<p class="hint">When you leave Category empty, the first rule whose text appears in the description picks the category.</p>
      <ul class="list">${S.all('Rules').map(r => `<li><div class="grow">“${esc(r.contains)}” → <b>${esc(r.category)}</b></div><button class="link small neg" data-del="${r.id}">Delete</button></li>`).join('') || '<li class="muted">No rules yet</li>'}</ul>
      <form class="form" id="newrule"><div class="grid2"><label>Description contains<input name="contains" required placeholder="e.g. swiggy"></label>
      <label>Category<select name="category">${options(cats, '')}</select></label></div><button class="btn">Add rule</button></form>
      ${S.all('Rules').length ? '<button class="btn ghost full" data-apply style="margin-top:.5rem">Apply rules to entries without a category</button>' : ''}`;
    el.querySelector('#newrule').onsubmit = e => { e.preventDefault(); const d = formData(e.target); d.contains = d.contains.trim().toLowerCase(); if (!d.contains) return;
      if (S.all('Rules').some(r => r.contains.toLowerCase() === d.contains)) return toast('A rule for that text already exists', 'err'); S.add('Rules', d); draw(el); };
  };
  sheet('Categorisation rules', '', { onMount(el) {
    draw(el);
    el.addEventListener('click', e => { if (e.target.dataset.del) { S.remove('Rules', e.target.dataset.del); draw(el); }
      if (e.target.closest('[data-apply]')) { const rules = S.all('Rules'); let n = 0;
        S.bulk(() => S.all('Transactions').filter(t => !t.category && t.type !== 'Transfer').forEach(t => { const r = rules.find(r => (t.description || '').toLowerCase().includes(String(r.contains).toLowerCase())); if (r) { S.update('Transactions', t.id, { category: r.category }); n++; } }));
        toast(n ? `${n} entr${n === 1 ? 'y' : 'ies'} categorised` : 'No uncategorised entries matched'); } });
  } });
}

export function render(root, ctx) {
  const subs = { import: async (r) => (await import('./importer.js')).render(r), activity: renderActivity, goals: goals.render, essentials: essentials.render, calculators: calculators.render, planner: (r, ctx) => { replaceRoute('#/more/goals?view=planner'); return goals.render(r, { ...ctx, query: new URLSearchParams('view=planner') }); }, settings: M.renderSettings, help: async (r, c) => (await import('./help.js')).render(r, c) };
  if (subs[ctx.sub]) return subs[ctx.sub](root, ctx);
  M.renderMorePage(root, ctx.app);
}

/** All recent activity: transactions, trades, new holdings and loans, snapshots. */
async function renderActivity(root) {
  const { activity } = await import('./overview.js');
  const list = activity(300);
  const groups = {}; for (const x of list) (groups[x.date.slice(0, 7)] ||= []).push(x);
  root.innerHTML = `<a class="back-link" href="#/">← Overview</a><h1 style="margin:.25rem 0 0">Activity</h1><p class="page-sub">Everything you added or changed, newest first</p>
    ${Object.entries(groups).map(([m, l]) => `<p class="label" style="margin:1rem 0 .375rem">${new Date(m + '-01T00:00:00').toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</p>
      <section class="card p0"><ul class="list recent" style="padding:0 1rem">${l.map(x => `<li ${x.attr}><span class="act-ic ${x.tone}">${x.ic}</span>
        <div class="grow" style="min-width:0"><div class="truncate">${esc(x.title)}</div><span class="xs muted">${esc(x.kind)} · ${new Date(x.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</span></div>
        <b class="${x.tone === 'pos' ? 'pos' : ''}" style="white-space:nowrap">${x.amt}</b></li>`).join('')}</ul></section>`).join('') || '<section class="card center"><p class="muted">Nothing yet.</p></section>'}`;
  root.onclick = async e => {
    const tx = e.target.closest('[data-tx]')?.dataset.tx; if (tx) { const { openTxForm } = await import('./txform.js'); return openTxForm(S.get('Transactions', tx)); }
    const as = e.target.closest('[data-asset]')?.dataset.asset; if (as) { nav(`#/wealth/asset/${as}`); return; }
    if (e.target.closest('[data-loan]')) nav(`#/wealth/loan/${e.target.closest('[data-loan]').dataset.loan}`);
    if (e.target.closest('[data-snapshot]')) nav('#/wealth?tab=insights&view=snapshots');
    const hr = e.target.closest('[data-href]')?.dataset.href; if (hr) nav(hr);
  };
}

/** Money → Settings (FinBoom layout): Recurring, then three cards that open in place — Custom categories,
 *  Categorisation rules and Budget rules — each with its own Expense / Income switch. */
const ms = { open: new Set(), kind: { cats: 'expense', rules: 'expense', budget: 'expense' } };
export function renderMoneySettings(root) {
  if (!root.querySelector('.ms-card')) ms.open.clear();   // coming from another page: every card starts closed
  const K = k => ms.kind[k], T = k => K(k) === 'income' ? 'Income' : 'Expense';
  const seg = k => `<div class="ms-seg" role="tablist">${['expense', 'income'].map(x => `<button type="button" data-kind="${k}:${x}" class="${K(k) === x ? 'on' : ''}" role="tab" aria-selected="${K(k) === x}">${x === 'expense' ? 'Expense' : 'Income'}</button>`).join('')}</div>`;
  const card = (k, title, sub, body) => `<section class="card ms-card ${ms.open.has(k) ? 'open' : ''}"><button type="button" class="ms-head" data-open="${k}" aria-expanded="${ms.open.has(k)}"><span class="grow"><b>${title}</b><span>${sub}</span></span>${icon('chev', 'icon-svg i16 ms-chev')}</button>${ms.open.has(k) ? `<div class="ms-body">${body()}</div>` : ''}</section>`;
  const used = {}; S.all('Transactions').forEach(t => { if (t.category) used[t.category] = (used[t.category] || 0) + 1; });
  const cats = () => { const list = S.categories(K('cats'));
    return `${seg('cats')}<div class="ms-list">${list.map(c => `<div class="ms-row ${c.hidden ? 'off' : ''}">${catBadge(c.name, T('cats'), 'sm')}<span class="grow"><span class="truncate" style="display:block">${esc(c.name)}</span><span class="xs muted">${c.custom ? 'Your category' : 'Built-in'} · ${used[c.name] || 0} entr${used[c.name] === 1 ? 'y' : 'ies'}</span></span><span class="xs muted">${c.hidden ? 'Hidden' : 'Shown'}</span><input type="checkbox" class="toggle" data-hide="${c.id}" ${c.hidden ? '' : 'checked'} aria-label="Show ${esc(c.name)}"></div>`).join('')}</div>
      <button type="button" class="btn ghost full" data-catman style="margin-top:.75rem">${icon('plus', 'icon-svg i14')} Add, rename or restyle ${K('cats')} categories</button>`; };
  const rules = () => { const list = S.all('Rules').filter(r => (r.type || 'Expense') === T('rules')), names = S.categories(K('rules')).filter(c => !c.hidden).map(c => c.name);
    return `${seg('rules')}<form class="ms-form" id="ms-rule"><input name="contains" autocomplete="off" placeholder="e.g. ${K('rules') === 'income' ? 'salary, payroll, acme corp' : 'netflix, spotify, hbo'}" aria-label="Description contains">
      <select name="category" aria-label="Category"><option value="">Category</option>${options(names, '')}</select>
      <p class="xs muted" style="margin:0">Separate with commas to send several descriptions to the same category. Matching ignores capitals.</p>
      <button class="btn full" data-addrule disabled>${icon('plus', 'icon-svg i14')} Add rule</button></form>
      ${list.length ? `<div class="ms-list">${list.map(r => `<div class="ms-row"><span class="grow ms-words">${String(r.contains).split(',').map(w => w.trim()).filter(Boolean).map(w => `<span class="ms-w">${esc(w)}</span>`).join('')}</span><span class="ms-arrow">→</span><span class="ms-cat">${catBadge(r.category, T('rules'), 'sm')}<span class="truncate">${esc(r.category)}</span></span><button type="button" class="icon-btn sm" data-delrule="${r.id}" aria-label="Delete rule">${lucide('trash-2', 'icon-svg i14')}</button></div>`).join('')}</div>
        <button type="button" class="btn ghost full" data-apply style="margin-top:.75rem">Apply to uncategorised entries</button>`
      : `<div class="ms-empty">No ${K('rules')} rules yet. Add one above and new entries and your next import will use it.</div>`}
      <p class="xs muted" style="margin:.75rem 0 0">When you type a description in a new entry, a matching rule fills the category for you.</p>`; };
  // Budget rules, as in FinBoom: three cards inside — exempt expense categories, exempt income categories, custom categories.
  const DEF_EX = new Set(['Investment', 'Credit Card Payment', 'Self Transfer']);
  const sub = (k, title, summary, body) => `<div class="ms-sub ${ms.open.has(k) ? 'open' : ''}"><button type="button" class="ms-subhead" data-open="${k}" aria-expanded="${ms.open.has(k)}"><span class="grow"><b>${title}</b>${ms.open.has(k) ? '' : `<span>${summary}</span>`}</span>${icon('chev', 'icon-svg i16 ms-chev')}</button>${ms.open.has(k) ? `<div class="ms-subbody">${body}</div>` : ''}</div>`;
  const exList = kind => { const list = S.categories(kind), ex = list.filter(c => c.exempt);
    const sorted = [...ex.sort((a, b) => a.name.localeCompare(b.name)), ...list.filter(c => !c.exempt).sort((a, b) => a.name.localeCompare(b.name))];
    return [ex.length ? `${ex.length} exempt: ${ex.map(c => c.name).join(', ')}` : 'None exempt',
      `<p class="small muted" style="margin:0 0 .75rem">Exempt categories won't count toward your ${kind} totals, averages, or charts in insights.</p>
      <div class="ms-checks">${sorted.map(c => `<label class="ms-check"><input type="checkbox" data-ex="${c.id}" ${c.exempt ? 'checked' : ''}><span>${esc(c.name)}</span>${DEF_EX.has(c.name) ? '<span class="xs muted">default</span>' : ''}</label>`).join('')}</div>`]; };
  const budget = () => { const [es, eb] = exList('expense'), [is, ib] = exList('income'), custom = S.categories().filter(c => c.custom);
    return `${sub('exE', 'Exempt Expense Categories', esc(es), eb)}${sub('exI', 'Exempt Income Categories', esc(is), ib)}
      ${sub('cust', 'Custom Categories', custom.length ? esc(custom.map(c => c.name).join(', ')) : 'None yet. Add your own income or expense categories.',
        `<p class="small muted" style="margin:0 0 .75rem">Add your own income or expense categories.</p>
        <form class="ms-addcat" id="ms-cat"><select name="kind" aria-label="Type"><option value="expense">Expense</option><option value="income">Income</option></select><input name="name" placeholder="Category name" autocomplete="off" aria-label="Category name"><button class="btn ghost" data-addcat disabled>${icon('plus', 'icon-svg i14')} Add</button></form>
        ${custom.length ? `<div class="ms-list">${custom.map(c => `<div class="ms-row">${catBadge(c.name, c.kind === 'income' ? 'Income' : 'Expense', 'sm')}<span class="grow truncate">${esc(c.name)}</span><span class="xs muted">${c.kind === 'income' ? 'Income' : 'Expense'}</span><button type="button" class="icon-btn sm" data-delcat="${c.id}" aria-label="Delete ${esc(c.name)}">${lucide('trash-2', 'icon-svg i14')}</button></div>`).join('')}</div>` : '<p class="small muted" style="margin:.75rem 0 0">No custom categories yet.</p>'}`)}`; };
  const nRules = S.all('Rules').length, nEx = S.categories().filter(c => c.exempt).length, nCustom = S.categories().filter(c => c.custom).length;
  root.innerHTML = `<h1>Money settings</h1><p class="muted">Recurring, categories &amp; rules</p>
  <nav class="subnav"><a href="#/money">Transactions</a><a href="#/money/budget">Budget</a><a href="#/money/insights">Insights</a><a class="on" href="#/money/settings">Settings</a></nav>
  <a class="card ms-card ms-link" href="#/money/recurring"><span class="grow"><b>Recurring payments</b><span>Rent, salary, bills and SIPs that repeat · ${S.all('Recurring').filter(r => r.active).length} of ${S.all('Recurring').length} active</span></span>${icon('chevr', 'icon-svg i16 muted')}</a>
  ${card('cats', 'Custom categories', `Hide built-ins or add your own for income and expense${nCustom ? ` · ${nCustom} of your own` : ''}`, cats)}
  ${card('rules', 'Categorisation rules', `Send matching descriptions to a category on every entry and import${nRules ? ` · ${nRules} rule${nRules === 1 ? '' : 's'}` : ''}`, rules)}
  ${card('budget', 'Budget rules', `Categories excluded from spending totals${nEx ? ` · ${nEx} excluded` : ''}`, budget)}`;
  const fc = root.querySelector('#ms-cat');
  if (fc) { const ok = () => { fc.querySelector('[data-addcat]').disabled = !fc.name.value.trim(); }; fc.addEventListener('input', ok);
    fc.onsubmit = e => { e.preventDefault(); const name = fc.name.value.trim(), kind = fc.kind.value; if (!name) return;
      if (S.categories(kind).some(c => c.name.toLowerCase() === name.toLowerCase())) return toast(`“${name}” already exists`, 'err');
      S.add('Categories', { name, kind, custom: true, hidden: false, exempt: false, sort_order: S.categories(kind).length + 1 }); toast(`“${name}” added`); }; }
  const f = root.querySelector('#ms-rule');
  if (f) { const ok = () => { f.querySelector('[data-addrule]').disabled = !(f.contains.value.trim() && f.category.value); }; f.addEventListener('input', ok); f.addEventListener('change', ok);
    f.onsubmit = e => { e.preventDefault(); const words = f.contains.value.split(',').map(w => w.trim().toLowerCase()).filter(Boolean); if (!words.length || !f.category.value) return;
      const have = new Set(S.all('Rules').filter(r => (r.type || 'Expense') === T('rules')).flatMap(r => String(r.contains).split(',').map(w => w.trim().toLowerCase())));
      const dup = words.filter(w => have.has(w)); if (dup.length) return toast(`Already in a rule: ${dup.join(', ')}`, 'err');
      S.add('Rules', { contains: words.join(', '), category: f.category.value, type: T('rules') }); toast('Rule added'); }; }
  root.onclick = e => {
    const o = e.target.closest('[data-open]')?.dataset.open; if (o) { ms.open.has(o) ? ms.open.delete(o) : ms.open.add(o); return renderMoneySettings(root); }
    const kd = e.target.closest('[data-kind]')?.dataset.kind; if (kd) { const [k, v] = kd.split(':'); ms.kind[k] = v; return renderMoneySettings(root); }
    if (e.target.closest('[data-catman]')) return import('./catmanager.js').then(m => m.openCatManager(K('cats'), () => renderMoneySettings(root)));
    const dc = e.target.closest('[data-delcat]')?.dataset.delcat; if (dc) { const c = S.get('Categories', dc), n = S.all('Transactions').filter(t => t.category === c?.name).length;
      confirmBox(n ? `Delete “${c.name}”? ${n} entr${n === 1 ? 'y keeps' : 'ies keep'} the name but it won't be in the picker.` : `Delete “${c.name}”?`, 'Delete').then(y => { if (y) { S.remove('Categories', dc); toast('Deleted'); } }); return; }
    const dr = e.target.closest('[data-delrule]')?.dataset.delrule; if (dr) { S.remove('Rules', dr); toast('Rule deleted'); return; }
    if (e.target.closest('[data-apply]')) { let n = 0;
      S.bulk(() => S.all('Transactions').filter(t => !t.category && t.type === T('rules')).forEach(t => { const c = C.ruleFor(t.description, t.type); if (c) { S.update('Transactions', t.id, { category: c }); n++; } }));
      toast(n ? `${n} entr${n === 1 ? 'y' : 'ies'} categorised` : 'No uncategorised entries matched'); }
  };
  root.onchange = e => { const h = e.target.dataset.hide, x = e.target.dataset.ex;
    if (h) S.update('Categories', h, { hidden: !e.target.checked });
    if (x) S.update('Categories', x, { exempt: e.target.closest('.ms-check') ? e.target.checked : !e.target.checked }); };
}
