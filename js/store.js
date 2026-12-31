// In-memory copy of the sheet + offline-safe write queue.
// Screens read from here instantly; writes show at once and sync to the sheet in the background.
import { TABS, NUMERIC, BOOL, DEFAULT_SETTINGS } from './schema.js';

let backend = null;
let db = Object.fromEntries(Object.keys(TABS).map(t => [t, []]));
const listeners = new Set();
export const status = { state: 'idle', pending: 0, error: null, lastSync: null };

// Each profile keeps its own offline copy and write queue on this device.
const cid = () => backend.cacheId?.() || backend.name;
const cacheKey = () => `mm_cache_${cid()}`;
export const profileKey = () => cid();
const queueKey = () => `mm_queue_${cid()}`;
const readQueue = () => JSON.parse(localStorage.getItem(queueKey()) || '[]');
const writeQueue = q => { localStorage.setItem(queueKey(), JSON.stringify(q)); status.pending = q.length; };

export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function emit() { listeners.forEach(fn => fn()); }

function normalize(tab, row) {
  const out = {};
  for (const c of TABS[tab]) {
    let v = row[c];
    if (v === undefined || v === null) v = '';
    if (NUMERIC.has(c)) v = v === '' ? '' : Number(v);
    else if (BOOL.has(c)) v = v === true || String(v).toUpperCase() === 'TRUE';
    else v = String(v);
    out[c] = v;
  }
  return out;
}

let gen = 0;   // goes up each time the profile on screen changes: a sync started before that must not land after it
export function useBackend(b) {
  gen++; backend = b;
  // Move a copy saved before profiles existed (one cache per app) to this profile's slot.
  if (cid() !== backend.name && !localStorage.getItem(cacheKey()) && localStorage.getItem(`mm_cache_${backend.name}`) && !cid().endsWith('_none')) {
    localStorage.setItem(cacheKey(), localStorage.getItem(`mm_cache_${backend.name}`)); localStorage.removeItem(`mm_cache_${backend.name}`);
    const q = localStorage.getItem(`mm_queue_${backend.name}`); if (q) { localStorage.setItem(queueKey(), q); localStorage.removeItem(`mm_queue_${backend.name}`); }
  }
  const cached = JSON.parse(localStorage.getItem(cacheKey()) || 'null');
  db = cached ? Object.fromEntries(Object.keys(TABS).map(t => [t, Array.isArray(cached[t]) ? cached[t] : []]))   // older caches may lack newer tabs (e.g. Trades)
    : Object.fromEntries(Object.keys(TABS).map(t => [t, []]));
  status.pending = readQueue().length;
}
export const getBackend = () => backend;

/** Switch to another profile: its saved copy shows at once, then it syncs. Unsaved changes of the current profile are sent first. */
export async function switchProfile(id) {
  try { await flush(); while (flushing) await flushing; } catch {}
  // The backend points at the other sheet as soon as it is asked, so the data in memory must change in the same moment.
  // Otherwise anything saved while the sheet is still opening copies one profile's rows into the other's sheet.
  const opened = backend.switchProfile(id);
  useBackend(backend); emit();
  await opened;
  return refresh();
}
/** A snapshot of the current profile's categories, rules and settings — to start a new profile with them. */
export const setupCopy = () => ({ Categories: structuredClone(db.Categories), Rules: structuredClone(db.Rules), Settings: structuredClone(db.Settings) });

function saveCache() { localStorage.setItem(cacheKey(), JSON.stringify(db)); }

/** Pull everything from the sheet (pending local writes are re-applied on top). */
export async function refresh() {
  status.state = 'syncing'; emit();
  const mine = gen;
  try {
    await flush();
    if (mine !== gen) return;
    const data = await backend.loadAll();
    if (mine !== gen) return;   // the profile changed while this sheet was loading: throw the reply away
    db = Object.fromEntries(Object.keys(TABS).map(t => [t, (data[t] || []).map(r => normalize(t, r))]));
    for (const op of readQueue()) applyLocal(op);
    saveCache();
    status.state = 'synced'; status.error = null; status.lastSync = new Date();
  } catch (e) {
    if (mine !== gen) return;
    status.state = e.auth ? 'auth' : navigator.onLine ? 'error' : 'offline'; status.error = e.message;
  }
  emit();
}

// ── Reading ─────────────────────────────────────────────────────────
export const all = tab => db[tab] || [];
export const get = (tab, id) => (db[tab] || []).find(r => r.id === id);
export const categories = kind => db.Categories.filter(c => (!kind || c.kind === kind)).sort((a, b) => a.sort_order - b.sort_order);
export function setting(key) {
  const row = db.Settings.find(s => s.key === key);
  return row ? row.value : (DEFAULT_SETTINGS[key] ?? '');
}
export function settingJSON(key, fallback) { try { return JSON.parse(setting(key)) ?? fallback; } catch { return fallback; } }

// ── Writing ─────────────────────────────────────────────────────────
const prefix = { Transactions: 'tx', Accounts: 'ac', Assets: 'as', Liabilities: 'li', Goals: 'go', Recurring: 're', Budgets: 'bu',
  Snapshots: 'sn', SipPlan: 'sp', Trades: 'tr', Categories: 'cat', Rules: 'ru', Orders: 'or', GoalPlans: 'gp' };
export const newId = tab => `${prefix[tab] || 'id'}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

function applyLocal(op) {
  const k = TABS[op.tab][0];
  const list = db[op.tab];
  const i = list.findIndex(r => String(r[k]) === String(op.key));
  if (op.op === 'remove') { if (i >= 0) list.splice(i, 1); }
  else if (i >= 0) list[i] = normalize(op.tab, op.obj);
  else list.push(normalize(op.tab, op.obj));
}

let bulkOps = null;
function enqueue(op) {
  applyLocal(op);
  if (bulkOps) { bulkOps.push(op); return; }
  saveCache();
  writeQueue([...readQueue(), op]);
  emit();
  flush();
}
/** Run many add/update/remove calls as one change: one save, one re-render, and inserts sent to the sheet in batches. */
export function bulk(fn) {
  bulkOps = [];
  try { fn(); } finally { const ops = bulkOps; bulkOps = null; if (ops.length) { saveCache(); writeQueue([...readQueue(), ...ops]); emit(); flush(); } }
}

export function add(tab, obj) {
  const now = new Date().toISOString();
  const row = { ...obj, id: obj.id || newId(tab), created_at: now, updated_at: now };
  enqueue({ op: 'insert', tab, key: row.id, obj: row });
  return row;
}
/** EMI payments are Expense entries tagged loan:<liability id> (plus prin:<principal part>). While the liability is auto-tracked, the payment's principal is off its outstanding amount,
 *  so deleting or editing the entry in Transactions has to put it back. */
const r2m = v => Math.round(v * 100) / 100;
/** Temporary money on a liability (tagged temp): borrowed for a short while and given back. It moves only the amount owed, never the total borrowed,
 *  whether or not auto-tracking is on. Returns { l, sign } : +1 for money taken, -1 for money returned. */
export const hasTempTag = t => /(^|,)\s*temp\s*(,|$)/.test(t?.tags || '');
function tempOf(t) {
  if (!hasTempTag(t)) return null;
  const m = /(^|,)\s*(liab|loan):([^,\s]+)/.exec(t.tags || ''), l = m && db.Liabilities.find(x => x.id === m[3]);
  if (!l || (m[2] === 'liab' ? t.type !== 'Income' : t.type !== 'Expense')) return null;
  return { l, sign: m[2] === 'liab' ? 1 : -1 };
}
/** Temporary money taken minus returned on a liability, from its entries. */
export const tempNet = id => db.Transactions.reduce((s, t) => { const x = tempOf(t); return x && x.l.id === id ? s + x.sign * (Number(t.amount) || 0) : s; }, 0);
/** Moves what is owed by delta because of a temporary entry. */
export function moveTemp(liab, delta) {
  const l = get('Liabilities', liab.id) || liab;
  const left = Math.max(0, r2m((Number(l.outstanding) || 0) + delta));
  update('Liabilities', l.id, { outstanding: left, status: left > 0 ? 'active' : 'closed' });
}
function loanPayOf(t) {
  if (!t || t.type !== 'Expense') return null;
  const m = /(^|,)\s*loan:([^,\s]+)/.exec(t.tags || ''), l = m && db.Liabilities.find(x => x.id === m[2]);
  return l && String(l.auto_track) !== 'false' ? l : null;
}
function paidPrincipal(t, l, outNow) {   // what this payment took off the outstanding amount
  const a = Number(t.amount) || 0, pm = /(^|,)\s*prin:([\d.]+)/.exec(t.tags || ''); if (pm) return Math.min(a, Number(pm[2]));
  const r = (Number(l.interest_rate) || 0) / 1200; return Math.max(0, Math.min(a, (a - outNow * r) / (1 + r)));   // older entries: work it back from the balance
}
/** Copy of a transaction (Duplicate / Clone): a copy of a loan entry changes what is owed, the same as the original did.
 *  Returns null for a temporary return bigger than what is still waiting to be returned. */
export function addCopy(obj) {
  const tm = tempOf(obj), a = Number(obj.amount) || 0;
  if (tm) { if (tm.sign < 0 && a > tempNet(tm.l.id) + 0.001) return null; const row = add('Transactions', obj); moveTemp(tm.l, tm.sign * a); return row; }
  const m = obj.type === 'Income' && /(^|,)\s*liab:([^,\s]+)/.exec(obj.tags || ''), l = m && db.Liabilities.find(x => x.id === m[2]);
  if (l) { const patch = { outstanding: r2m((Number(l.outstanding) || 0) + a), status: 'active' };
    if (l.principal !== '' && l.principal != null) patch.principal = r2m((Number(l.principal) || 0) + a);
    update('Liabilities', l.id, patch); return add('Transactions', obj); }
  const pl = loanPayOf(obj);
  if (pl) { const out0 = Number(pl.outstanding) || 0, r = (Number(pl.interest_rate) || 0) / 1200, waiting = Math.max(0, tempNet(pl.id));
    const p = r2m(Math.max(0, a - Math.min(a, Math.max(0, out0 - waiting) * r))), left = Math.max(0, r2m(out0 - p));
    update('Liabilities', pl.id, { outstanding: left, status: left > 0 ? 'active' : 'closed' });
    return add('Transactions', { ...obj, tags: `${String(obj.tags || '').replace(/(^|,)\s*prin:[\d.]+/, '')},prin:${p}` }); }
  return add('Transactions', obj);
}
export function update(tab, id, patch) {
  const cur = get(tab, id); if (!cur) return;
  if (tab === 'Transactions' && patch && 'amount' in patch && Number(patch.amount) !== Number(cur.amount)) {
    const tm = tempOf(cur); if (tm) moveTemp(tm.l, tm.sign * ((Number(patch.amount) || 0) - (Number(cur.amount) || 0)));
    const l = tm ? null : loanPayOf(cur);
    if (l) { const out0 = Number(l.outstanding) || 0, back = out0 + paidPrincipal(cur, l, out0), a = Number(patch.amount) || 0, r = (Number(l.interest_rate) || 0) / 1200, p = r2m(a - Math.min(a, Math.max(0, back - Math.max(0, tempNet(l.id))) * r)), left = Math.max(0, r2m(back - p));
      update('Liabilities', l.id, { outstanding: left, status: left > 0 ? 'active' : 'closed' });
      patch = { ...patch, tags: String(patch.tags ?? cur.tags ?? '').replace(/(^|,)\s*prin:[\d.]+/, '') + `,prin:${p}` }; }
  }
  const row = { ...cur, ...patch, updated_at: new Date().toISOString() };
  enqueue({ op: 'update', tab, key: id, obj: row });
  return row;
}
export function remove(tab, id) {
  if (tab === 'Transactions') {   // deleting a loan amount entry takes it back off that liability's outstanding amount
    const t = db.Transactions.find(x => x.id === id), tm = tempOf(t);
    if (tm) { moveTemp(tm.l, -tm.sign * (Number(t.amount) || 0)); enqueue({ op: 'remove', tab, key: id }); return; }
    const m = t && t.type === 'Income' && /(^|,)\s*liab:([^,\s]+)/.exec(t.tags || '');
    const l = m && db.Liabilities.find(x => x.id === m[2]);
    if (l) { const a = Number(t.amount) || 0, r2 = v => Math.max(0, Math.round(v * 100) / 100), patch = { outstanding: r2((Number(l.outstanding) || 0) - a) };
      if (l.principal !== '' && l.principal != null) patch.principal = r2((Number(l.principal) || 0) - a);
      update('Liabilities', l.id, patch); }
    const pl = loanPayOf(t);   // deleting an EMI payment gives its principal back to what you owe
    if (pl) { const out0 = Number(pl.outstanding) || 0; update('Liabilities', pl.id, { outstanding: r2m(out0 + paidPrincipal(t, pl, out0)), status: 'active' }); }
  }
  enqueue({ op: 'remove', tab, key: id });
}

export function setSetting(key, value) {
  const exists = db.Settings.some(s => s.key === key);
  const obj = { key, value: String(value), description: db.Settings.find(s => s.key === key)?.description || '' };
  enqueue({ op: exists ? 'update' : 'insert', tab: 'Settings', key, obj });
}

let flushing = null;
export function flush() {
  if (flushing) return flushing;
  flushing = (async () => {
    let q = readQueue();
    while (q.length) {
      if (!navigator.onLine) { status.state = 'offline'; break; }
      const op = q[0];
      status.state = 'saving'; emit();
      try {
        let n = 1;
        if (op.op === 'insert' && backend.insertMany) {   // consecutive inserts into the same tab go in one request
          while (n < q.length && n < 500 && q[n].op === 'insert' && q[n].tab === op.tab) n++;
          if (n > 1) await backend.insertMany(op.tab, q.slice(0, n).map(x => x.obj)); else await backend.insert(op.tab, op.obj);
        }
        else if (op.op === 'insert') await backend.insert(op.tab, op.obj);
        else if (op.op === 'update') await backend.update(op.tab, op.key, op.obj);
        else await backend.remove(op.tab, op.key);
        q = readQueue().slice(n); writeQueue(q);
        status.state = q.length ? 'saving' : 'synced'; status.error = null; status.lastSync = new Date();
      } catch (e) {
        status.state = e.auth ? 'auth' : navigator.onLine ? 'error' : 'offline'; status.error = e.message;
        // A change the sheet keeps refusing (not a network or sign-in problem) must not block everything behind it:
        // after 5 tries it is set aside (kept on this device, listed in Settings → Data) and the rest carries on.
        if (!e.auth && navigator.onLine && e.status >= 400 && e.status < 500 && e.status !== 429) {
          op.tries = (op.tries || 0) + 1; q = readQueue(); if (q[0]) { q[0].tries = op.tries; writeQueue(q); }
          if (op.tries >= 5) { const bad = JSON.parse(localStorage.getItem(`mm_failed_${cid()}`) || '[]'); bad.push({ ...op, error: e.message, at: new Date().toISOString() });
            localStorage.setItem(`mm_failed_${cid()}`, JSON.stringify(bad.slice(-50))); q = readQueue().slice(1); writeQueue(q); continue; }
        }
        break;
      }
    }
    emit();
  })().finally(() => { flushing = null; });
  return flushing;
}

window.addEventListener('online', () => flush());
// Back from the background, or a connection that came back without an 'online' event: keep trying every minute.
setInterval(() => { if (navigator.onLine && backend && readQueue().length && !flushing) flush(); }, 60000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && navigator.onLine && backend && readQueue().length) flush(); });
/** Changes the sheet refused 5 times (kept on this device). */
export const failedOps = () => { try { return JSON.parse(localStorage.getItem(`mm_failed_${cid()}`) || '[]'); } catch { return []; } };
export function retryFailed() { const bad = failedOps(); if (!bad.length) return; localStorage.removeItem(`mm_failed_${cid()}`); writeQueue([...readQueue(), ...bad.map(({ error, at, tries, ...op }) => op)]); flush(); }

export function clearLocal() {
  if (!backend) return;
  localStorage.removeItem(cacheKey()); localStorage.removeItem(queueKey());
  db = Object.fromEntries(Object.keys(TABS).map(t => [t, []]));
}
