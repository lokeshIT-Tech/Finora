// AMFI NAVs, copied from AMFI's official downloads by a scheduled GitHub job (scripts/build_nav.py) into the
// nav-data branch. AMFI's own site can't be read by a browser app, so the app reads this copy.
const BASE = 'https://raw.githubusercontent.com/lokeshIT-Tech/Finora/nav-data/';
const SHARDS = 50, TTL = 5 * 60e3;
/** A copy older than this means the job has stopped, so the backup service is asked too. */
const STALE = 3 * 864e5;

const memo = {};
function get(path) {
  const m = memo[path]; if (m && Date.now() - m.at < TTL) return m.p;
  const p = fetch(BASE + path, { cache: 'no-store' }).then(r => { if (!r.ok) throw new Error(`${r.status} from the AMFI copy`); return r.json(); });
  memo[path] = { at: Date.now(), p }; p.catch(() => delete memo[path]); return p;
}
export const meta = () => get('meta.json');
export const isStale = async () => Date.now() - Date.parse((await meta()).updated) > STALE;
/** { i: ISIN, n: latest NAV, d: its date, h: [[date, nav]] for the last 15 days }, or null for an unknown code. */
export const fund = async code => (await get(`n/${Number(code) % SHARDS}.json`))[code] || null;

export const baseName = n => String(n).replace(/\s*-\s*(direct|regular)\b.*$/i, '').replace(/\s*-\s*(growth|idcw|dividend|bonus|payout|reinvest|daily|weekly|monthly|quarterly|annual)\b.*$/i, '').trim();
/** Every scheme, for search: [{ code, name, base, isin, isin2, nav, date, old }]. */
let parsed = null;
export async function schemes() {
  const [j, m] = await Promise.all([get('search.json'), meta()]);
  if (parsed?.src !== j) {
    const cut = new Date(Date.parse(m.latest) - 30 * 864e5).toISOString().slice(0, 10);
    parsed = { src: j, list: j.funds.map(([code, name, plan, option, isin, isin2, nav, date]) => ({
      code, base: baseName(name), name: [name, plan, option].filter(Boolean).join(' - '), isin, isin2, nav, date, old: date < cut })) };
  }
  return parsed.list;
}
const words = s => String(s).toLowerCase().split(/[^a-z0-9&]+/).filter(Boolean);
/** Open schemes containing every typed word ("nifty 50" doesn't match "Nifty 500"); shorter fund names first. */
export async function match(q) {
  const want = words(q); if (!want.length) return [];
  const hits = (await schemes()).filter(s => {
    if (s.old) return false;
    const have = words(`${s.name} ${/cumulative/i.test(s.name) ? 'growth' : ''}`);
    const joined = have.join('');
    return want.every(w => /^\d+$/.test(w) ? have.includes(w) : have.some(h => h.includes(w)) || (w.length > 4 && joined.includes(w)));
  });
  const starts = s => s.base.toLowerCase().startsWith(want[0]) ? 0 : 1;
  const together = s => { const t = ` ${words(s.base).join(' ')} `; return want.slice(1).filter((w, i) => t.includes(` ${want[i]} ${w}`)).length; };   // "nifty 50" before "nifty next 50"
  const etf = s => /\b(etf|exchange traded)\b/i.test(s.base) ? 1 : 0;
  return hits.sort((a, b) => starts(a) - starts(b) || etf(a) - etf(b) || together(b) - together(a) || a.base.length - b.base.length || a.base.localeCompare(b.base));
}
