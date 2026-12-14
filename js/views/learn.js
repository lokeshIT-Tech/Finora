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
    emi: () => `${slider('amt', 'Loan amount (₹ lakh)', 5, 100, 5, 30)}${slider('rate', 'Interest a year', 6, 14, 0.25, 8.5, '%')}${slider('yrs', 'Years', 5, 30, 1, 20)}`,
  };
  return W[kind] ? `<section class="card lw" data-w="${kind}"><p class="eyebrow" style="margin:0 0 .5rem">Try it</p>${W[kind]()}<div class="lw-out"></div></section>` : '';
}
export function bindWidget(root) {
  const box = root.querySelector('.lw'); if (!box) return;
  const kind = box.dataset.w, v = n => Number(box.querySelector(`[name=${n}]`)?.value);
  const yrsArr = n => Array.from({ length: n + 1 }, (_, i) => i);
  const draw = () => {
    box.querySelectorAll('input[type=range]').forEach(i => { const b = box.querySelector(`[data-v=${i.name}]`); if (b) b.textContent = (['amt', 'exp'].includes(i.name) && kind !== 'emi' ? inr(Number(i.value), { full: true }) : i.value) + (['rate', 'ret', 'step', 'eq'].includes(i.name) ? '%' : ''); });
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
    if (kind === 'emi') { const P = v('amt') * 1e5, r = v('rate') / 1200, n = v('yrs') * 12, emi = P * r / (1 - Math.pow(1 + r, -n));
      let bal = P, cross = 0; const pts = []; for (let k = 1; k <= n; k++) { const i = bal * r; if (!cross && emi - i > i) cross = k; bal -= emi - i; if (k % 12 === 0) pts.push({ label: `Y${k / 12}`, value: Math.max(0, bal) }); }
      html = `${lineChart([{ label: 'Y0', value: P }, ...pts], { h: 150, dots: false })}<p class="small">EMI <b>${inr(emi, { full: true })}</b>. Total interest <b class="neg">${inr(emi * n - P)}</b>. Principal overtakes interest from EMI <b>#${cross}</b> (year ${Math.ceil(cross / 12)}). The chart is the balance left.</p>`; }
    box.querySelector('.lw-out').innerHTML = html;
  };
  box.addEventListener('input', draw); draw();
}
export const esc2 = esc;
