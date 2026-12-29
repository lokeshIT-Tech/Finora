// Help center: a "Learn Finora" course for beginners (read in order), then guides by topic, each with steps and
// common questions. Every guide opens on its own page (…/more/help?a=<slug>) with Previous / Next.
import { esc } from '../ui.js';
import { icon } from '../icons.js';
import { lucide } from '../caticons.js';
import { BASICS, widget, bindWidget } from './learn.js';

// [slug, title, one-line summary, intro, steps [[title, text]], questions [[q, a]]]
const G = {
  start: { name: 'Getting started', icon: 'sparkles', desc: 'What Finora is, where your data lives, your first accounts.' },
  money: { name: 'Money', icon: 'wallet', desc: 'Expenses, income, transfers, recurring payments and budgets.' },
  wealth: { name: 'Wealth', icon: 'trending-up', desc: 'Holdings, buying and selling, SIPs, loans and net worth.' },
  plan: { name: 'Planning', icon: 'target', desc: 'Goals, allocation, portfolios and calculators.' },
  account: { name: 'Your data & settings', icon: 'shield', desc: 'Privacy, sync, profiles, notifications and exports.' },
};
const A = [
  ['welcome', 'start', 'What Finora does', 'A private money app that keeps everything in your own Google Sheet.',
    'Finora tracks what you spend and earn, everything you own (bank balances, funds, shares, gold, FDs, PPF…) and everything you owe (loans, cards). Put together, that is your net worth, and Finora shows how it changes month by month.',
    [['Sign in with Google', 'Your data is saved in a Google Sheet called "Finora – Data" in your own Drive. Nobody else can see it, and Finora can see only that one sheet.'],
      ['Or try the demo first', 'The demo has sample data you can tap around in. Nothing you do there is saved to your Google account.'],
      ['Find your way around', 'Overview is your dashboard. Wealth holds assets, loans, insights and allocation. Accounts holds bank, cash, card and broker accounts. Money holds transactions, budgets and recurring payments. More has everything else.'],
      ['Move between tabs', 'Tap the bottom bar, or on a phone swipe left and right across a page to move between its tabs and sections.']],
    [['Is my data safe?', 'It stays in your Google Drive. Finora runs in your browser and talks to Google directly; there is no Finora server storing your money data.'],
      ['Does it work offline?', 'Yes. Changes are kept on your phone and sent to your sheet when you are back online. The dot at the top shows the sync status.'],
      ['Can I install it like an app?', 'Yes. In Chrome on Android open the menu and tap "Add to Home screen" or "Install app". On iPhone use Share → Add to Home Screen.']]],
  ['accounts', 'start', 'Set up your accounts', 'Banks, cash, cards, wallets and brokers, each with its balance.',
    'An account is anywhere money sits or flows through. Its balance moves with every expense, income and transfer you add to it.',
    [['Open Accounts → Add account', 'Pick the type: Bank, Cash, Credit card, Wallet, Broker and so on.'],
      ['Enter the opening balance', 'Type today\'s balance and the date it was true. Entries on or after that date move the balance from there.'],
      ['Credit cards', 'Enter what you owe as the balance. Card spends then add to it and a bill payment (a Transfer from your bank) brings it down.'],
      ['Broker accounts', 'Create one per broker (Zerodha, Groww…) and keep uninvested cash there as its balance. Holdings can be linked to it.']],
    [['My balance looks wrong', 'Open the account and use Adjust balance to set the real figure. Finora adds one adjustment entry for the difference.'],
      ['Why are my numbers hidden?', 'That\'s privacy mode. Tap the eye at the top to show or hide amounts. It only changes what\'s on screen.']]],
  ['entries', 'money', 'Add expenses, income and transfers', 'The everyday entries that move your balances.',
    'Every rupee in or out is an entry. Categories group them so budgets and insights make sense.',
    [['Tap +', 'Choose Expense, Income or Transfer. Enter the amount, pick the account and a category.'],
      ['Transfers between your own accounts', 'Paying the card bill or moving money to savings is a Transfer, so it doesn\'t count as spending or income.'],
      ['Make it repeat', 'Tap the repeat button next to the date to turn the entry into a recurring payment with its own schedule.'],
      ['Investments', 'An Investment expense for a mutual fund holding (tagged with the holding) becomes a buy order and lands in the holding at that day\'s NAV.']],
    [['Can I import my bank statement?', 'Yes: More → Import. Pick the file, check the preview and import.'],
      ['How do categories get picked automatically?', 'Rules in Money → Settings: the first rule whose text appears in the description sets the category.']]],
  ['recurring', 'money', 'Recurring payments and schedules', 'Rent, salary, bills, EMIs and SIPs that repeat.',
    'Set something up once and Finora reminds you when it\'s due. Bills wait for you to confirm them; SIPs into funds or shares invest on their own.',
    [['Money → Recurring → Add', 'Enter the amount, description, category and account.'],
      ['Pick the schedule', 'Daily (every day or business days), Weekly or Fortnightly on a weekday, Monthly on a date or the last day, Quarterly on a month of the quarter, Half-yearly, or Yearly on a month and date.'],
      ['Confirm what\'s due', 'When bills are due, Review & generate appears on Transactions. Untick anything you didn\'t pay and change amounts for this time only.'],
      ['Investments', 'Linked to a fund or listed share, each date places an order automatically. PPF, EPF, NPS and similar raise the holding\'s value when you confirm them.']],
    [['How do I pause one?', 'Open it in Recurring and switch it off, or set an end date. Entries already added stay.'],
      ['My SIP shows here but I can\'t edit its amount', 'SIPs created from your SIP plan follow the plan: change the amount, schedule or account there.']]],
  ['budgets', 'money', 'Budgets', 'A monthly plan per category, with alerts.',
    'A budget sets how much you mean to spend in each category every month. Finora shows how much is left and warns you near the limit.',
    [['Money → Budget → Create monthly plan', 'Type an amount per category, or use Auto-suggest (your last three months).'],
      ['Copy from last month', 'Repeats the plan so you don\'t retype it.'],
      ['Watch the alerts', 'At 90% and over budget you get a notification (switch it off in Settings → Preferences).']],
    [['Do transfers count?', 'No. Only expenses count against a budget.']]],
  ['holdings', 'wealth', 'Track your investments', 'Funds, shares, ETFs, gold, FDs, PPF, property and more.',
    'Each holding has units and a price (or just a value) and adds to your net worth. Funds and listed shares keep their price up to date on their own.',
    [['Wealth → Assets → Add', 'Search the fund or share by name or ticker. Linking it gives it live prices: NAV from AMFI for Indian mutual funds, Google Finance for shares and ETFs on any exchange, CoinGecko for crypto.'],
      ['Enter what you hold', 'Units and buy price for listed investments, or the amount for FDs, PPF or property. FDs and RDs with a rate grow on their own.'],
      ['Or import from your broker', 'More → Import → Assets. Zerodha, Groww, CAS statements and others.'],
      ['Prices', 'Prices refresh when you open the app. Refresh one holding from its page, or all of them in Settings → Investing. On weekends and holidays nothing changes, because markets are closed.']],
    [['Why does my fund show yesterday\'s NAV?', 'AMFI publishes each day\'s NAV in the evening, so during the day the latest NAV is the previous working day\'s. Finora copies AMFI\'s files a few times each night; "mfapi (backup)" beside a price means the backup service supplied it.'],
      ['Sold everything?', 'The holding moves to Past holdings with what you made on it.']]],
  ['trades', 'wealth', 'Buy, sell and "Processing" orders', 'How a buy or sell gets its NAV or price, and charges.',
    'A buy or sell fills at the price of its date, just like at your broker or fund house. If that price isn\'t published yet, the order shows as Processing and fills by itself later.',
    [['Open the holding → Buy or Sell', 'Pick the date. For a fund, enter the amount you invested (buy) or the units you redeemed (sell). For shares, enter units.'],
      ['The NAV or price fills in', 'Finora looks up that day\'s NAV (funds) or closing price (shares). If the day had none, because of a weekend or holiday, it uses the next one published. You can type it yourself any time.'],
      ['Processing', 'Today\'s NAV comes out in the evening, so a buy placed today waits as Processing. The money leaves your account on the order date; units are added once the NAV is out, usually by the next morning.'],
      ['Charges', 'Stamp duty (0.005% on fund purchases and SIPs), STT, exchange and SEBI fees, GST and DP charges are worked out and shown. Tap them to change. Rates are in Settings → Investing.']],
    [['A Processing order isn\'t filling', 'Open the holding and tap Enter NAV (or Enter price) to fill it with the figure from your statement or contract note. Or cancel it.'],
      ['Why are my units slightly fewer than amount ÷ NAV?', 'Stamp duty is taken out first: ₹751 buys units with ₹750.96.'],
      ['Do sells pay stamp duty?', 'No. Equity fund redemptions pay 0.001% STT; shares pay STT, exchange charges and a DP charge.']]],
  ['sips', 'wealth', 'SIPs', 'Plan your monthly investing and let SIPs run themselves.',
    'The SIP plan splits a monthly budget across your funds. Each SIP linked to a holding invests on its own schedule and shows its instalments.',
    [['Wealth → Allocation → SIP plan', 'Set your monthly budget, then Add SIP for each fund with its share of the budget.'],
      ['Pick the holding, schedule and bank account', 'Daily, weekly, fortnightly, monthly or quarterly, on the day you choose. The SIP also appears in Recurring payments.'],
      ['On each SIP date', 'The money leaves your account and the instalment shows as Processing until AMFI publishes that day\'s NAV (the next one after a weekend or holiday). Then units are added after stamp duty.'],
      ['Reminders', 'Choose how many days before each SIP you want a reminder (1–7) in the SIP plan.']],
    [['I paid this month\'s SIP myself', 'Use Record payment in the SIP plan. That period\'s automatic SIP is then skipped, so you are never charged twice.'],
      ['Why does a month show Processing?', 'An instalment is waiting for its NAV. It turns Done when units are added.']]],
  ['loans', 'wealth', 'Loans you took', 'Home, car, personal, gold loans, cards, money from family.',
    'Each loan shows what you still owe, how each EMI splits into principal and interest, the month principal overtakes interest, and when you\'ll be debt free.',
    [['Wealth → Liabilities → Add', 'Pick the type. Each type asks only for what applies: money from family needs just the amount; a gold loan can be interest-only; a card asks for the minimum due and due date.'],
      ['Add the terms', 'Loan amount, rate, start date and end date (or tenure). With these you get the EMI split, the schedule and the prepayment calculator.'],
      ['Track EMIs', 'Record payment splits each EMI into principal and interest. Schedule recurring adds it every month.'],
      ['Paid it off', 'Mark as paid off: it stops counting in your net worth and keeps its history.']],
    [['Where is principal > interest?', 'On the loan page\'s EMI breakdown: a marker shows the EMI number and month from which more of each EMI repays the loan.'],
      ['Someone owes me money', 'That is an asset: add a holding of type Loan Given and record repayments as they come.']]],
  ['networth', 'wealth', 'Net worth, insights and snapshots', 'What you own minus what you owe, over time.',
    'Overview shows your net worth today. Snapshots save it each month so you can see the trend.',
    [['Take a snapshot', 'Wealth → Insights → Snapshots → Take snapshot. Or switch on automatic monthly snapshots.'],
      ['Read the insights', 'Allocation by class, gains, and how your net worth moved.']], []],
  ['goals', 'plan', 'Goals', 'Save for a house, a trip or retirement, with a plan.',
    'A goal has a target amount and date. Link investments to it and Finora shows how much you need to invest each month to get there.',
    [['More → Goals → Add goal', 'Name, target amount and date. Pick holdings that count towards it.'],
      ['Planner', 'The Planner tab works out the monthly SIP each goal needs at an expected return.']], []],
  ['allocation', 'plan', 'Allocation and portfolios', 'How your money is spread, and targets to rebalance.',
    'Asset allocation shows equity, debt, gold and so on. Portfolio allocation groups holdings your way (India / US / Gold…) with targets.',
    [['Wealth → Allocation', 'See the split, set targets, and get add/reduce suggestions to get back on target.'],
      ['Geography', 'India versus international, by region and currency.']], []],
  ['calculators', 'plan', 'Calculators', 'SIP, lumpsum, EMI, retirement, SWP, FD and more.',
    'More → Calculators. Each one shows a chart and a table. What you type is kept while you switch between them.', [], []],
  ['notifications', 'account', 'Notifications', 'Bills, SIPs, EMIs, budgets and more.',
    'The bell shows what needs attention. On an installed Android app, reminders can also arrive as phone notifications.',
    [['Choose what to hear about', 'Settings → Preferences → Reminders: recurring payments, SIPs and orders processing, EMIs and card dues, budgets, maturities, goals, snapshots and stale prices.'],
      ['SIP reminder timing', 'In the SIP plan, choose 1 to 7 days before each SIP.']], []],
  ['data', 'account', 'Your data, profiles and exports', 'Where data lives, sharing, backups.',
    'Everything is in your Google Sheet. You can open it, share a profile with family, and download it any time.',
    [['Profiles', 'Settings → Profiles: keep separate books (yours, a parent\'s) and share one with someone by email.'],
      ['Export', 'Settings → Data: Excel workbook (every table), CSV (one table at a time) or a JSON backup.'],
      ['Charges and prices', 'Settings → Investing: refresh all prices and change the charge rates used for trades.']],
    [['Can I edit the sheet directly?', 'Yes, carefully. Don\'t rename the first row of any tab; Finora uses those headings.']]],
];
// The course: money basics first (for anyone new to personal finance), then how to use each part of Finora.
const APP_LESSONS = ['welcome', 'accounts', 'entries', 'recurring', 'budgets', 'holdings', 'trades', 'sips', 'loans', 'networth', 'goals', 'allocation', 'calculators', 'notifications', 'data'];
const bySlug = Object.fromEntries(A.map(x => [x[0], x]));
const basic = Object.fromEntries(BASICS.map(x => [x[0], x]));
const COURSE = [['Money basics', BASICS.map(x => x[0])], ['Using Finora', APP_LESSONS]];
const ORDER = COURSE.flatMap(([, l]) => l);
const titleOf = s => (basic[s] || bySlug[s])[1 + (basic[s] ? 0 : 1)];
const sumOf = s => basic[s] ? basic[s][2] : bySlug[s][3];
const readSet = () => { try { return new Set(JSON.parse(localStorage.getItem('mm_help_read') || '[]')); } catch { return new Set(); } };
const markRead = s => { try { const r = readSet(); r.add(s); localStorage.setItem('mm_help_read', JSON.stringify([...r])); } catch { } };

export function render(root, ctx) {
  const q = ctx?.query, a = q?.get('a'), l = q?.get('l'), sec = q?.get('s');
  if (l && (basic[l] || bySlug[l])) return lesson(root, l);
  if (a && bySlug[a]) return article(root, bySlug[a]);
  if (sec === 'learn') return course(root);
  if (sec === 'guides') return guides(root);
  hub(root);
}

/** Help home: the two sections side by side (stacked on phones) + search across everything. */
function hub(root) {
  const read = readSet(), done = ORDER.filter(s => read.has(s)).length;
  root.innerHTML = `<h1>How can we help?</h1><p class="muted">Learn the basics, or find how to do something in Finora.</p>
    <label class="help-search">${lucide('search', 'icon-svg i16')}<input type="search" placeholder="Search lessons and guides" aria-label="Search lessons and guides"></label>
    <div id="help-res" hidden></div>
    <div id="help-home" class="help-hub">
      <a class="card help-big" href="#/more/help?s=learn"><span class="help-ic lg">${lucide('graduation-cap', 'icon-svg i20')}</span><div class="grow"><b>Learn Finora</b>
        <p class="small muted" style="margin:.25rem 0 .5rem">${ORDER.length} short lessons: money basics (inflation, compounding, SIPs, insurance, tax…) and how to use every part of the app.</p>
        <div class="bar learn-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${ORDER.length}" aria-valuenow="${done}" aria-label="Lessons done"><span style="width:${done / ORDER.length * 100}%"></span></div><span class="xs muted">${done ? `${done} of ${ORDER.length} done` : 'Start from lesson 1'}</span></div></a>
      <a class="card help-big" href="#/more/help?s=guides"><span class="help-ic lg">${lucide('life-buoy', 'icon-svg i20')}</span><div class="grow"><b>Help center</b>
        <p class="small muted" style="margin:.25rem 0 0">Step-by-step guides: where to find things and how to do them, with common questions.</p></div></a>
    </div>`;
  bindSearch(root);
}

function course(root) {
  const read = readSet(), done = ORDER.filter(s => read.has(s)).length, next = ORDER.find(s => !read.has(s)) || ORDER[0];
  let n = 0;
  root.innerHTML = `<p class="small"><a href="#/more/help">${lucide('arrow-left', 'icon-svg i14')} Help</a></p>
    <div class="row between start"><div><h1 style="margin:.25rem 0">Learn Finora</h1><p class="muted" style="margin:0">Read in order, or jump to any lesson. Each one takes 2–3 minutes.</p></div><span class="learn-n">${done}/${ORDER.length}</span></div>
    <div class="bar learn-bar" style="margin:.875rem 0" role="progressbar" aria-valuemin="0" aria-valuemax="${ORDER.length}" aria-valuenow="${done}" aria-label="Lessons done"><span style="width:${done / ORDER.length * 100}%"></span></div>
    <a class="btn full" href="#/more/help?l=${next}" style="margin-bottom:1rem">${done ? 'Continue' : 'Start'}: ${esc(titleOf(next))}</a>
    ${COURSE.map(([name, list]) => `<p class="eyebrow pad">${esc(name)}</p><section class="card"><ol class="learn-list">${list.map(s => { n++; return `<li><a href="#/more/help?l=${s}" class="${read.has(s) ? 'done' : ''}"><span class="learn-i">${read.has(s) ? icon('check', 'icon-svg i12') : n}</span><span class="grow"><b>${esc(titleOf(s))}</b><span class="xs muted">${esc(sumOf(s))}</span></span>${icon('chevr', 'icon-svg i14 muted')}</a></li>`; }).join('')}</ol></section>`).join('')}
    ${done ? `<button class="btn ghost full" data-reset style="margin:.5rem 0 2rem">${lucide('rotate-ccw', 'icon-svg i14')} Reset my progress</button>` : ''}`;
  root.querySelector('[data-reset]')?.addEventListener('click', () => { try { localStorage.removeItem('mm_help_read'); } catch { } course(root); });
}

function guides(root) {
  root.innerHTML = `<p class="small"><a href="#/more/help">${lucide('arrow-left', 'icon-svg i14')} Help</a></p><h1 style="margin:.25rem 0">Help center</h1><p class="muted">Step-by-step guides for everything in Finora.</p>
    <label class="help-search">${lucide('search', 'icon-svg i16')}<input type="search" placeholder="Search the guides" aria-label="Search the guides"></label>
    <div id="help-res" hidden></div>
    <div id="help-home">${Object.entries(G).map(([k, g]) => `<section class="card help-group"><div class="row" style="gap:.75rem;margin-bottom:.5rem"><span class="help-ic">${lucide(g.icon, 'icon-svg i16')}</span><div><b>${esc(g.name)}</b><p class="xs muted" style="margin:0">${esc(g.desc)}</p></div></div>
      ${A.filter(x => x[1] === k).map(x => `<a class="help-link" href="#/more/help?a=${x[0]}"><span>${esc(x[2])}</span>${icon('chevr', 'icon-svg i14 muted')}</a>`).join('')}</section>`).join('')}</div>`;
  bindSearch(root);
}

function bindSearch(root) {
  const q = root.querySelector('input[type=search]'), res = root.querySelector('#help-res'), home = root.querySelector('#help-home');
  q.addEventListener('input', () => { const t = q.value.trim().toLowerCase(); home.hidden = !!t; res.hidden = !t; if (!t) return;
    const hitsB = BASICS.filter(x => JSON.stringify(x).toLowerCase().includes(t)), hitsA = A.filter(x => JSON.stringify(x).toLowerCase().includes(t));
    res.innerHTML = `<section class="card">${[...hitsB.map(x => [`?l=${x[0]}`, x[1], 'Lesson · ' + x[2]]), ...hitsA.map(x => [`?a=${x[0]}`, x[2], `${G[x[1]].name} · ${x[3]}`])]
      .map(([h, tt, sub]) => `<a class="help-link" href="#/more/help${h}"><span><b style="font-weight:500">${esc(tt)}</b><span class="xs muted" style="display:block">${esc(sub)}</span></span>${icon('chevr', 'icon-svg i14 muted')}</a>`).join('') || '<p class="muted small">Nothing matches that. Try another word.</p>'}</section>`; });
}

/** A lesson in the course: a money-basics lesson (with a chart to play with) or an app guide, with Previous / Next. */
function lesson(root, slug) {
  markRead(slug);
  const i = ORDER.indexOf(slug), prev = ORDER[i - 1], next = ORDER[i + 1], mod = COURSE.find(([, l]) => l.includes(slug))[0];
  const nav = `<div class="help-nav2">${prev ? `<a class="hn prev" href="#/more/help?l=${prev}"><span class="xs muted">${lucide('arrow-left', 'icon-svg i12')} Previous</span><b>${esc(titleOf(prev))}</b></a>` : '<span></span>'}${next ? `<a class="hn next" href="#/more/help?l=${next}"><span class="xs">Next ${icon('chevr', 'icon-svg i12')}</span><b>${esc(titleOf(next))}</b></a>` : `<a class="hn next" href="#/more/help?s=learn"><span class="xs">Done</span><b>Course complete 🎉</b></a>`}</div>`;
  const head = `<p class="small"><a href="#/more/help?s=learn">${lucide('arrow-left', 'icon-svg i14')} Learn Finora</a> · <span class="muted">${esc(mod)} · Lesson ${i + 1} of ${ORDER.length}</span></p>`;
  if (basic[slug]) {
    const [, title, , paras, w, keys] = basic[slug];
    root.innerHTML = `<div class="lesson">${head}<h1 style="margin-top:.5rem">${esc(title)}</h1>${paras.map(p => `<p class="lesson-p">${esc(p)}</p>`).join('')}${widget(w)}
      ${keys.length ? `<section class="card lesson-keys"><p class="eyebrow" style="margin:0 0 .375rem">Remember</p><ul>${keys.map(k => `<li>${esc(k)}</li>`).join('')}</ul></section>` : ''}${nav}</div>`;
    return bindWidget(root);
  }
  const [, , title, , intro, steps, qa] = bySlug[slug];
  root.innerHTML = `<div class="lesson">${head}<h1 style="margin-top:.5rem">${esc(title)}</h1><p class="muted">${esc(intro)}</p>
    ${steps.length ? `<section class="card"><ol class="help-steps">${steps.map(([t, d]) => `<li><b>${esc(t)}</b><p>${esc(d)}</p></li>`).join('')}</ol></section>` : ''}
    ${qa.length ? `<p class="eyebrow pad">Questions</p><section class="card help">${qa.map(([q, a]) => `<details><summary><b>${esc(q)}</b></summary><p>${esc(a)}</p></details>`).join('')}</section>` : ''}${nav}</div>`;
}

/** A Help-center guide (FinBoom style): steps, then questions, then the other guides in its topic. */
function article(root, [slug, group, title, sum, intro, steps, qa]) {
  const same = A.filter(x => x[1] === group && x[0] !== slug);
  root.innerHTML = `<p class="small"><a href="#/more/help?s=guides">${lucide('arrow-left', 'icon-svg i14')} Help center</a> · <span class="muted">${esc(G[group].name)}</span></p>
    <h1 style="margin-top:.5rem">${esc(title)}</h1><p class="muted">${esc(intro)}</p>
    ${steps.length ? `<section class="card"><ol class="help-steps">${steps.map(([t, d]) => `<li><b>${esc(t)}</b><p>${esc(d)}</p></li>`).join('')}</ol></section>` : ''}
    ${qa.length ? `<p class="eyebrow pad">Questions</p><section class="card help">${qa.map(([q, a]) => `<details><summary><b>${esc(q)}</b></summary><p>${esc(a)}</p></details>`).join('')}</section>` : ''}
    ${same.length ? `<p class="eyebrow pad">More in ${esc(G[group].name)}</p><section class="card">${same.map(x => `<a class="help-link" href="#/more/help?a=${x[0]}"><span>${esc(x[2])}</span>${icon('chevr', 'icon-svg i14 muted')}</a>`).join('')}</section>` : ''}`;
}
