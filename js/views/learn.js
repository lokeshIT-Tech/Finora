// "Money basics" lessons for the Learn Finora course: plain-language explanations with a small chart you can play with.
// Each lesson: [slug, title, one-line summary, paragraphs[], widget kind | '', key points[]]
import { esc, inr, lineChart } from '../ui.js';

export const BASICS = [
  ['b-inflation', 'Inflation: why money loses value', 'The same ₹1 lakh buys less every year.',
    ['Inflation is prices going up over time. If milk costs ₹60 today and prices rise 6% a year, it costs about ₹107 in 10 years.',
      'So money kept idle in a wallet or a 3% savings account quietly loses buying power. To grow your wealth, your money has to earn more than inflation.',
      'In India, inflation has averaged about 5–6% a year over the long run. Education and medical costs often rise faster (8–12%).'],
    'inflation', ['Money that earns less than inflation shrinks in real terms.', 'Plan goals in future rupees: Goals in Finora add inflation for you.']],
  ['b-compounding', 'Compounding: returns on returns', 'Why starting early matters more than investing more.',
    ['Compounding means your returns also start earning returns. ₹10,000 at 12% becomes ₹11,200 after a year; the next year you earn 12% on ₹11,200, not on ₹10,000.',
      'Over long periods this snowballs: most of the final amount comes in the last years. That is why starting 5 years earlier can matter more than investing a bit more each month.',
      'The rule of 72 is a quick check: 72 ÷ yearly return ≈ years to double. At 12%, money doubles in about 6 years.'],
    'compound', ['Start early, stay invested, don\'t interrupt compounding.', 'Rule of 72: years to double ≈ 72 ÷ return %.']],
  ['b-sip', 'SIP vs lump sum', 'Investing a fixed amount every month.',
    ['A SIP (Systematic Investment Plan) invests a fixed amount in a mutual fund on a set date, every month (or week).',
      'You buy more units when prices are low and fewer when they are high, so you don\'t have to time the market. It also builds the habit.',
      'A lump sum invests everything at once. Over long periods both work; a SIP is easier to keep up and smooths out the ups and downs.',
      'A step-up SIP raises the amount every year (say 10%) as your income grows, which makes a big difference to the final corpus.'],
    'sip', ['Automate it: in Finora a SIP invests on its own date and shows each instalment.', 'Increase it yearly with step-up.']],
  ['b-emergency', 'Emergency fund first', 'Cash for the bad months, before you invest.',
    ['An emergency fund is money you can reach within a day or two: a savings account, sweep FD or liquid fund.',
      'Keep 6 months of expenses (3 at the very least). It covers a job loss, a medical bill or a big repair without breaking investments or taking loans.',
      'Don\'t keep it in shares or equity funds: they can be down exactly when you need the money.'],
    'emergency', ['Target 6 × monthly expenses.', 'Finora\'s Essentials page checks this for you.']],
  ['b-assets', 'Asset classes and risk', 'Equity, debt, gold, real estate, cash.',
    ['Equity (shares, equity funds) grows the most over 7+ years but swings a lot in the short run.',
      'Debt (FDs, bonds, debt funds, PPF) gives steadier, lower returns. Gold often holds up when markets fall. Real estate is large and hard to sell quickly. Cash is safe but loses to inflation.',
      'Asset allocation means deciding how much goes where, based on when you need the money and how much ups and downs you can take. A common starting point is "100 minus your age" in equity.',
      'Rebalancing once a year brings the mix back to your plan: sell a little of what grew too big, add to what fell behind.'],
    'risk', ['Long goals: more equity. Short goals: more debt.', 'Wealth → Allocation sets targets and shows what to add or reduce.']],
  ['b-insurance', 'Insurance: protect before you grow', 'Term life and health cover.',
    ['Term life insurance pays your family a lump sum if you die during the term. It is pure protection and cheap. A common rule: cover of 10–15 × yearly income, or 25 × yearly expenses minus what you already have.',
      'Health insurance pays hospital bills. Aim for at least ₹5–10 lakh per family, plus a cheap "super top-up" for big bills. Don\'t rely only on your employer\'s cover.',
      'Avoid mixing insurance with investment (endowment, money-back, most ULIPs): they usually give low cover and low returns.'],
    '', ['Buy term + health first; invest the rest.', 'Essentials asks for your cover and shows the gap.']],
  ['b-debt', 'Loans, EMIs and interest', 'How an EMI is split, and why prepaying early helps.',
    ['An EMI is a fixed monthly payment that covers interest plus a bit of the loan. Early on, most of it is interest; later, most of it repays the loan.',
      'Finora marks the month from which more of each EMI repays the loan than pays interest ("principal > interest").',
      'Prepaying early saves the most interest. Credit card debt (36–48% a year) should be cleared before anything else.'],
    'emi', ['Clear high-interest debt first.', 'Each loan page shows the split, the crossover month and prepayment savings.']],
  ['b-tax', 'Tax on investments (India)', 'Short-term vs long-term gains.',
    ['When you sell at a profit, the gain is taxed. Equity and equity funds held over 12 months are long-term (LTCG): 12.5% above ₹1.25 lakh of gains a year. Held 12 months or less, short-term (STCG): 20%.',
      'Debt funds bought after April 2023 are taxed at your income-tax slab, however long you hold them. FD interest is also taxed at your slab every year.',
      'Small charges also apply: stamp duty on buying (0.005% for funds), STT and exchange fees on shares. Finora adds these to each trade.'],
    '', ['Hold equity over a year when you can.', 'Each sell in Finora shows whether it was short- or long-term.']],
  ['b-budget', 'Budgeting: the 50/30/20 rule', 'A simple way to split every salary.',
    ['A budget is just a plan for your money before the month starts. The easiest one is 50/30/20: about 50% of take-home pay for needs (rent, groceries, EMIs, bills), 30% for wants (eating out, shopping, trips) and 20% for savings and investing.',
      'Pay yourself first: move the savings part out on salary day (an automatic SIP or transfer), then spend the rest freely. Saving "whatever is left" at month-end usually means saving nothing.',
      'The split is a starting point. If your rent is high, cut wants; as income grows, push savings to 30% or more.'],
    'budget', ['Save first, spend the rest.', 'Set category budgets in Money → Budget and Finora warns you before you overspend.']],
  ['b-cards', 'Credit cards and your credit score', 'Free credit if you pay in full; very expensive if you don\'t.',
    ['A credit card gives you up to about 50 days of free credit, but only if you pay the full bill by the due date. Pay just the "minimum due" and the rest is charged about 3–3.5% a month (over 40% a year), and you lose the interest-free period on new spends too.',
      'Your credit score (CIBIL and others, 300–900) is how lenders judge you. Paying every EMI and card bill on time, using under 30% of your card limit, and not applying for many loans at once keep it above 750, which gets you cheaper loans.',
      'Check your report free once a year from each bureau, and report any loan you don\'t recognise.'],
    'card', ['Always pay the full bill, never just the minimum.', 'Add your card in Accounts so its dues count in Essentials.']],
  ['b-mf', 'Mutual funds, NAV and costs', 'How a fund works and why "Direct" plans matter.',
    ['A mutual fund pools money from many people and a manager invests it in shares, bonds or both. You get units; the price of one unit is the NAV (Net Asset Value), published every evening.',
      'Equity funds hold shares (for 5+ years), debt funds hold bonds (for 1–3 years), hybrid funds hold both. An index fund simply copies an index like the Nifty 50, so it is cheap and doesn\'t depend on a manager\'s skill.',
      'Every fund charges a yearly fee called the expense ratio. "Regular" plans pay a commission to the distributor (about 0.5–1% more each year); "Direct" plans don\'t. Over 20 years that difference adds up to lakhs.'],
    'ter', ['Prefer Direct plans and low-cost index funds.', 'Finora fetches each fund\'s NAV for you every day.']],
  ['b-safe', 'Safe options: FD, PPF, EPF, NPS', 'Where the "debt" part of your money can go.',
    ['Fixed deposits (FDs) are simple and safe (bank deposits are insured up to ₹5 lakh per bank) but the interest is taxed every year at your slab.',
      'PPF is a 15-year government scheme with tax-free interest; you can put up to ₹1.5 lakh a year. EPF is deducted from salary for salaried people, and VPF lets you add more. NPS is a retirement account that mixes equity and debt, with an extra tax deduction, but most of it is locked till 60.',
      'Government bonds, RBI floating-rate bonds and debt mutual funds are other options. Match the lock-in to when you need the money.'],
    '', ['Use PPF / EPF / NPS for long-term safe money.', 'Keep FDs for goals within a few years.']],
  ['b-gold', 'Gold: how much and in what form', 'A small share that steadies your portfolio.',
    ['Gold often rises when stock markets or the rupee fall, so 5–10% of your investments in gold can steady the whole portfolio. It doesn\'t pay interest, so more than that slows your growth.',
      'Gold ETFs and gold mutual funds are the easiest way to hold it: no making charges, no purity worries, and you can sell any day. Jewellery loses 10–25% to making charges and GST, so it is a poor investment.',
      'Silver behaves similarly but swings much more.'],
    '', ['Keep gold at 5–10% of investments.', 'Track it in Finora as a Commodity holding.']],
  ['b-taxbasics', 'Income tax basics', 'Old vs new regime, and what deductions mean.',
    ['India has two income-tax regimes. The new regime has lower rates and almost no deductions; the old regime has higher rates but lets you subtract things like 80C investments (PPF, ELSS, EPF, up to ₹1.5 lakh), health insurance premiums (80D) and home-loan interest.',
      'Under the new regime most salaried people with incomes up to about ₹12–13 lakh pay no tax (as of FY 2025-26; check the latest Budget for this year\'s slabs). Above that, compare both: the old regime only wins if you have large deductions.',
      'Your employer deducts TDS each month. File your return (ITR) by 31 July every year even if no tax is due; it builds a record for loans and visas.'],
    '', ['Compare both regimes every year.', 'Keep proofs for 80C / 80D investments.']],
  ['b-retire', 'Retirement and financial independence', 'How big a corpus you need, and why to start early.',
    ['Financial independence means your investments can pay your expenses for life. A common rule is 25–30 × your yearly expenses at the time you stop working (so you can draw about 3–4% a year).',
      'Inflation makes this big: ₹50,000 a month today is about ₹1.6 lakh a month in 20 years at 6%. That is why retirement needs equity, and why starting in your 20s is so much easier than in your 40s.',
      'EPF, PPF and NPS help, but usually aren\'t enough on their own; add an equity SIP for retirement.'],
    'retire', ['Aim for 25–30 × yearly expenses.', 'Create a "Retirement" goal in Finora to get the monthly SIP you need.']],
  ['b-behave', 'Investor behaviour: the real secret', 'Time in the market beats timing the market.',
    ['Markets fall 10–20% every year or two and 30–50% a few times a decade. Investors who keep their SIPs running through falls usually end up far ahead of those who stop or sell in panic.',
      'Avoid chasing last year\'s best fund, tips from social media and "sure-shot" stocks. Check your portfolio once a month, not every hour, and rebalance once a year.',
      'Write down why you invest in each fund. If that reason is still true, a falling price is a chance to buy more, not a reason to sell.'],
    '', ['Never stop SIPs because markets fall.', 'Review monthly, rebalance yearly.']],
  ['b-scams', 'Avoiding scams and costly mistakes', 'If it sounds too good, it is.',
    ['"Guaranteed" returns of 2–5% a month, Telegram or WhatsApp trading tips, and apps asking you to deposit money to "unlock" profits are scams. SEBI-registered advisors never promise fixed returns.',
      'Never share OTPs, UPI PINs or screen-sharing access. A UPI "collect request" takes money from you; you never need a PIN to receive money.',
      'Buy insurance and investments separately, read the charges before signing, and check any company or advisor on the SEBI, RBI or IRDAI websites first.'],
    '', ['No OTP, PIN or screen share, ever.', 'Verify anyone selling investments on SEBI\'s site.']],
  ['b-networth', 'Net worth and goals', 'The one number that shows progress.',
    ['Net worth = everything you own (bank, investments, gold, property) minus everything you owe (loans, card dues).',
      'Watching it grow month by month is more useful than watching daily market moves. Snapshots in Finora record it on a schedule.',
      'Goals give each rupee a job: a house, a child\'s education, retirement. Each goal needs a target, a date and a monthly SIP to reach it.'],
    '', ['Take monthly snapshots.', 'Give every goal a date and a SIP.']],
];

// ── Interactive widgets ───────────────────────────────────────────────
const fv = (pmt, r, n) => r ? pmt * ((Math.pow(1 + r, n) - 1) / r) * (1 + r) : pmt * n;
const slider = (name, label, min, max, step, val, unit = '') => `<label class="lw-s"><span class="row between"><span>${label}</span><b data-v="${name}">${val}${unit}</b></span><input type="range" name="${name}" min="${min}" max="${max}" step="${step}" value="${val}"></label>`;
export function widget(kind) {
  const W = {
    inflation: () => `${slider('rate', 'Inflation a year', 2, 12, 0.5, 6, '%')}${slider('yrs', 'Years', 1, 40, 1, 20)}`,
    compound: () => `${slider('amt', 'Monthly investment', 1000, 50000, 1000, 10000)}${slider('ret', 'Return a year', 4, 16, 0.5, 12, '%')}${slider('yrs', 'Years', 1, 40, 1, 25)}`,
    sip: () => `${slider('amt', 'Monthly SIP', 1000, 50000, 1000, 5000)}${slider('step', 'Step-up every year', 0, 20, 1, 10, '%')}${slider('yrs', 'Years', 1, 30, 1, 20)}`,
    emergency: () => `${slider('exp', 'Monthly expenses', 10000, 200000, 5000, 40000)}${slider('mo', 'Months of cover', 3, 12, 1, 6)}`,
    risk: () => `${slider('eq', 'Equity share', 0, 100, 5, 60, '%')}${slider('yrs', 'Years', 1, 30, 1, 15)}`,
    budget: () => `${slider('amt', 'Monthly take-home pay', 10000, 300000, 5000, 60000)}`,
    card: () => `${slider('amt', 'Card bill', 5000, 200000, 5000, 50000)}${slider('pay', 'You pay each month', 5, 100, 5, 5, '%')}`,
    ter: () => `${slider('amt', 'Monthly SIP', 1000, 50000, 1000, 10000)}${slider('yrs', 'Years', 5, 30, 1, 20)}`,
    retire: () => `${slider('exp', 'Monthly expenses today', 20000, 300000, 5000, 50000)}${slider('yrs', 'Years until you stop working', 5, 40, 1, 25)}`,
    emi: () => `${slider('amt', 'Loan amount (₹ lakh)', 5, 100, 5, 30)}${slider('rate', 'Interest a year', 6, 14, 0.25, 8.5, '%')}${slider('yrs', 'Years', 5, 30, 1, 20)}`,
  };
  return W[kind] ? `<section class="card lw" data-w="${kind}"><p class="eyebrow" style="margin:0 0 .5rem">Try it</p>${W[kind]()}<div class="lw-out"></div></section>` : '';
}
export function bindWidget(root) {
  const box = root.querySelector('.lw'); if (!box) return;
  const kind = box.dataset.w, v = n => Number(box.querySelector(`[name=${n}]`)?.value);
  const yrsArr = n => Array.from({ length: n + 1 }, (_, i) => i);
  const draw = () => {
    box.querySelectorAll('input[type=range]').forEach(i => { const b = box.querySelector(`[data-v=${i.name}]`); if (b) b.textContent = (['amt', 'exp'].includes(i.name) && kind !== 'emi' ? inr(Number(i.value), { full: true }) : i.value) + (['rate', 'ret', 'step', 'eq', 'pay'].includes(i.name) ? '%' : ''); });
    let html = '';
    if (kind === 'inflation') { const r = v('rate') / 100, n = v('yrs'), pts = yrsArr(n).map(y => ({ label: `Y${y}`, value: 100000 / Math.pow(1 + r, y) }));
      html = `${lineChart(pts, { h: 150, dots: false })}<p class="small">₹1,00,000 today will buy only what <b>${inr(pts.at(-1).value, { full: true })}</b> buys now, after ${n} years at ${v('rate')}% inflation. Something that costs ₹1 lakh today will cost <b>${inr(100000 * Math.pow(1 + r, n), { full: true })}</b>.</p>`; }
    if (kind === 'compound') { const m = v('amt'), r = v('ret') / 1200, n = v('yrs'), pts = yrsArr(n).map(y => ({ label: `Y${y}`, value: fv(m, r, y * 12) })), put = m * 12 * n, end = pts.at(-1).value;
      const late = fv(m, r, Math.max(0, n - 5) * 12);
      html = `${lineChart(pts, { h: 150, dots: false })}<p class="small">You put in <b>${inr(put)}</b>; it grows to <b class="pos">${inr(end)}</b>. <b>${Math.round((1 - put / end) * 100)}%</b> of that is growth. Starting 5 years later would give only ${inr(late)}.</p>`; }
    if (kind === 'sip') { const m = v('amt'), g = v('step') / 100, n = v('yrs'), r = 0.12 / 12; let val = 0, flat = 0, put = 0, pts = [{ label: 'Y0', value: 0 }];
      for (let y = 0; y < n; y++) { const amt = m * Math.pow(1 + g, y); for (let k = 0; k < 12; k++) { val = (val + amt) * (1 + r); flat = (flat + m) * (1 + r); put += amt; } pts.push({ label: `Y${y + 1}`, value: val }); }
      html = `${lineChart(pts, { h: 150, dots: false })}<p class="small">At 12% a year: a flat SIP of ${inr(m, { full: true })} grows to <b>${inr(flat)}</b>. With a ${v('step')}% step-up every year it grows to <b class="pos">${inr(val)}</b> (you invest ${inr(put)}).</p>`; }
    if (kind === 'emergency') html = `<p class="mid" style="margin:.5rem 0">${inr(v('exp') * v('mo'), { full: true })}</p><p class="small">Keep this in a savings account, sweep-in FD or liquid fund: money you can get within a day or two.</p>`;
    if (kind === 'risk') { const e = v('eq') / 100, n = v('yrs'), ret = e * 0.12 + (1 - e) * 0.07, worst = e * -0.35 + (1 - e) * 0.02;
      const pts = yrsArr(n).map(y => ({ label: `Y${y}`, value: 100000 * Math.pow(1 + ret, y) }));
      html = `${lineChart(pts, { h: 150, dots: false })}<p class="small">Expected about <b>${(ret * 100).toFixed(1)}%</b> a year: ₹1 lakh → <b>${inr(pts.at(-1).value)}</b> in ${n} years. But in a bad year it could fall about <b class="neg">${Math.abs(worst * 100).toFixed(0)}%</b>. More equity: more growth, bigger swings.</p>`; }
    if (kind === 'budget') { const m = v('amt'), parts = [['Needs', 0.5, '#3b6fe0'], ['Wants', 0.3, '#d4a20b'], ['Savings & investing', 0.2, 'var(--pos)']];
      html = `<div class="lw-split">${parts.map(([n, f, c]) => `<span style="flex:${f};background:${c}"></span>`).join('')}</div>${parts.map(([n, f, c]) => `<p class="small" style="margin:.375rem 0"><i class="lw-dot" style="background:${c}"></i>${n} (${f * 100}%): <b>${inr(m * f, { full: true })}</b></p>`).join('')}<p class="small muted">Investing ${inr(m * 0.2, { full: true })} a month at 12% for 20 years grows to about <b>${inr(m * 0.2 * ((Math.pow(1.01, 240) - 1) / 0.01) * 1.01)}</b>.</p>`; }
    if (kind === 'card') { let bal = v('amt'), paid = 0, k = 0, pts = [{ label: 'M0', value: bal }]; const pc = v('pay') / 100;
      while (bal > 1 && k < 600) { bal *= 1.035; const p = Math.max(Math.min(bal, bal * pc), Math.min(bal, 200)); bal -= p; paid += p; k++; if (k % 3 === 0 || bal <= 1) pts.push({ label: `M${k}`, value: bal }); }
      html = `${lineChart(pts.slice(0, 80), { h: 150, dots: false })}<p class="small">Paying ${v('pay')}% of the bill each month at 3.5% interest a month, it takes <b>${k >= 600 ? '50+ years' : `${Math.floor(k / 12)} years ${k % 12} months`}</b> to clear ${inr(v('amt'), { full: true })}, and you pay <b class="neg">${inr(paid - v('amt'))}</b> in interest. Paying the full bill costs nothing.</p>`; }
    if (kind === 'ter') { const m = v('amt'), n = v('yrs') * 12, fvAt = r => { const q = r / 1200; return m * ((Math.pow(1 + q, n) - 1) / q) * (1 + q); };
      const direct = fvAt(12 - 0.2), regular = fvAt(12 - 1.2), pts = Array.from({ length: v('yrs') + 1 }, (_, y) => ({ label: `Y${y}`, value: (() => { const q = (12 - 0.2) / 1200, k = y * 12; return k ? m * ((Math.pow(1 + q, k) - 1) / q) * (1 + q) : 0; })() }));
      html = `${lineChart(pts, { h: 150, dots: false })}<p class="small">Same fund, 12% a year before costs. Direct plan (0.2% fee): <b class="pos">${inr(direct)}</b>. Regular plan (1.2% fee): <b>${inr(regular)}</b>. The 1% difference costs you <b class="neg">${inr(direct - regular)}</b>.</p>`; }
    if (kind === 'retire') { const e = v('exp'), n = v('yrs'), then = e * Math.pow(1.06, n), corpus = then * 12 * 25, q = 0.12 / 12, sip = corpus * q / ((Math.pow(1 + q, n * 12) - 1) * (1 + q));
      const pts = Array.from({ length: n + 1 }, (_, y) => ({ label: `Y${y}`, value: e * Math.pow(1.06, y) }));
      html = `${lineChart(pts, { h: 150, dots: false })}<p class="small">At 6% inflation, ${inr(e, { full: true })} a month today becomes <b>${inr(then, { full: true })}</b> a month in ${n} years. You'd need about <b>${inr(corpus)}</b> (25 × yearly expenses). A SIP of about <b class="pos">${inr(sip, { full: true })}</b> a month at 12% gets you there.</p>`; }
    if (kind === 'emi') { const P = v('amt') * 1e5, r = v('rate') / 1200, n = v('yrs') * 12, emi = P * r / (1 - Math.pow(1 + r, -n));
      let bal = P, cross = 0; const pts = []; for (let k = 1; k <= n; k++) { const i = bal * r; if (!cross && emi - i > i) cross = k; bal -= emi - i; if (k % 12 === 0) pts.push({ label: `Y${k / 12}`, value: Math.max(0, bal) }); }
      html = `${lineChart([{ label: 'Y0', value: P }, ...pts], { h: 150, dots: false })}<p class="small">EMI <b>${inr(emi, { full: true })}</b>. Total interest <b class="neg">${inr(emi * n - P)}</b>. Principal overtakes interest from EMI <b>#${cross}</b> (year ${Math.ceil(cross / 12)}). The chart is the balance left.</p>`; }
    box.querySelector('.lw-out').innerHTML = html;
  };
  box.addEventListener('input', draw); draw();
}
export const esc2 = esc;
