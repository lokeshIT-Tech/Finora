// Swipe between tabs on phones and tablets (finger only: mouse, pen and keyboard are ignored).
//  • Left / right: the page's own tabs first (Goals: Progress ⇄ Planner, Allocation: Allocation ⇄ Geography ⇄ SIP),
//    then the page's tab bar (Assets → Liabilities → …), then the bottom-bar sections (Overview → Wealth → Accounts → Money).
//  • The next page is drawn as soon as a sideways drag starts and moves with the finger, edge to edge with the current
//    one, like a strip of pages. Let go past a quarter of the screen (or flick) to go there; otherwise both slide back.
//  • Swipes work anywhere on the page (also the empty space under a short page), but not on charts, sliders, form
//    fields, sideways-scrolling rows or open sheets.
//  • Swiping doesn't add steps to Back (like tabs in native apps).
import { nav, cur } from './nav.js';

const SECTIONS = ['#/', '#/wealth', '#/accounts', '#/money'];
const SKIP = 'input,textarea,select,[contenteditable],.sheet,.sheet-wrap,.pop-menu,svg.chart,.chart,.rchart,.rc-svg,.chart-tip,canvas,[data-noswipe],.top,.bottom-nav,.side,.fab-list,.fab-main,.bulk-bar,.notif-panel';

function scrollsSideways(el) {
  for (let n = el; n && n !== document.body; n = n.parentElement) {
    if (n.scrollWidth > n.clientWidth + 4) { const o = getComputedStyle(n).overflowX; if (o === 'auto' || o === 'scroll') return true; }
  }
  return false;
}
const visible = el => el && el.offsetParent !== null;
const sectionOf = () => { const on = document.querySelector('.bottom-nav a.on')?.dataset.p; return on == null ? -1 : SECTIONS.indexOf(on ? `#/${on}` : '#/'); };

/** Where a swipe in `dir` (+1 next, −1 previous) leads: { click: button } for an in-page tab, { h } for a route. */
function target(dir) {
  for (const bar of [...document.querySelectorAll('#main [data-swipe]')].filter(visible)) {      // innermost tabs first
    const tabs = [...bar.querySelectorAll('button, a[href]')], i = tabs.findIndex(b => b.classList.contains('on'));
    if (i >= 0 && tabs[i + dir]) return { click: tabs[i + dir] };
  }
  const bar = [...document.querySelectorAll('#main .subnav')].find(visible);
  if (bar) { const tabs = [...bar.querySelectorAll('a[href]')], i = tabs.findIndex(a => a.classList.contains('on'));
    if (i >= 0 && tabs[i + dir]) return { h: tabs[i + dir].getAttribute('href') }; }
  const s = sectionOf(), t = SECTIONS[s + dir];
  return s >= 0 && t ? { h: t } : null;
}
const go = t => { if (t.click) t.click.click(); else nav(t.h, { replace: true }); };

export function initSwipe() {
  let st = null;
  const main = () => document.getElementById('main');
  const pt = e => e.changedTouches[0];
  const W = () => innerWidth;
  const set = (el, x, ms = 0) => { if (!el) return; el.style.transition = ms ? `transform ${ms}ms cubic-bezier(.22,.7,.3,1)` : 'none'; el.style.transform = x ? `translateX(${x}px)` : ''; };

  /** Start the strip: freeze the current page as a picture and draw the next page beside it. */
  function begin(dir) {
    const t = target(dir); if (!t) return false;
    const m = main(), r = m.getBoundingClientRect();
    const ghost = m.cloneNode(true); ghost.removeAttribute('id'); ghost.setAttribute('aria-hidden', 'true'); ghost.classList.add('sw-ghost');
    Object.assign(ghost.style, { position: 'fixed', top: r.top + 'px', left: r.left + 'px', width: r.width + 'px', margin: '0', pointerEvents: 'none', zIndex: '4', transition: 'none', transform: 'none' });
    document.body.appendChild(ghost);
    st.from = cur(); st.y = scrollY; st.ghost = ghost; st.dir = dir;
    st.undo = t.click ? [...t.click.parentElement.children].find(b => b.classList.contains('on')) : null;
    go(t);
    set(main(), dir * W());          // next page waits just off-screen, edge to edge
    return true;
  }
  function move(dx) {
    const w = W(), x = st.dir > 0 ? Math.max(-w, Math.min(0, dx)) : Math.min(w, Math.max(0, dx));   // can't drag past either page
    set(st.ghost, x); set(main(), x + st.dir * w);
  }
  function finish(commit) {
    const w = W(), ghost = st.ghost, dir = st.dir, from = st.from, y = st.y, undo = st.undo, m = main();
    const at = new DOMMatrixReadOnly(getComputedStyle(ghost).transform).m41, left = commit ? Math.abs(-dir * w - at) : Math.abs(at);
    const ms = Math.round(Math.max(140, Math.min(280, left / w * 360)));
    if (commit) { set(ghost, -dir * w, ms); set(m, 0, ms); setTimeout(() => { ghost.remove(); set(main(), 0); }, ms + 30); }
    else { set(ghost, 0, ms); set(m, dir * w, ms);
      setTimeout(() => { if (undo && undo.isConnected) undo.click(); else nav(from, { replace: true }); set(main(), 0); scrollTo(0, y); requestAnimationFrame(() => ghost.remove()); }, ms + 30); }
  }

  // The page under the finger is replaced mid-swipe; the browser keeps sending that touch to the (now removed) element,
  // so we listen on that element too. Each event is handled once.
  const once = fn => e => { if (e.__sw) return; e.__sw = true; fn(e); };
  addEventListener('touchstart', e => {
    st = null;
    if (e.touches.length !== 1 || document.querySelector('.sheet-wrap, .pop-menu, .notif-panel, .fab-list, .sw-ghost')) return;
    const t = e.target;
    if (!(t.closest?.('#main') || t === document.body || t === document.documentElement || t.closest?.('#app')) || t.closest?.(SKIP) || scrollsSideways(t)) return;
    st = { x: pt(e).clientX, y0: pt(e).clientY, at: Date.now(), mode: '' };
    t.addEventListener('touchmove', onMove, { passive: true }); t.addEventListener('touchend', onEnd, { passive: true }); t.addEventListener('touchcancel', onCancel, { passive: true });
    const off = () => { t.removeEventListener('touchmove', onMove); t.removeEventListener('touchend', onEnd); t.removeEventListener('touchcancel', onCancel); };
    st.off = off;
  }, { passive: true });
  const onMove = once(e => {
    if (!st) return;
    if (e.touches.length !== 1) { st.off?.(); if (st.ghost) finish(false); st = null; return; }
    const dx = pt(e).clientX - st.x, dy = pt(e).clientY - st.y0;
    if (!st.mode && Math.hypot(dx, dy) > 10) {
      st.mode = Math.abs(dx) > Math.abs(dy) * 1.3 ? 'h' : 'v';
      if (st.mode === 'h' && !begin(dx < 0 ? 1 : -1)) st.mode = 'edge';   // nothing that way: the page just gives a little
    }
    if (st.mode === 'h') move(dx);
    else if (st.mode === 'edge') set(main(), dx * 0.15);
  });
  const onEnd = once(e => {
    if (!st) return; st.off?.();
    const dx = pt(e).clientX - st.x, quick = Date.now() - st.at < 300, mode = st.mode;
    if (mode === 'h') finish((st.dir > 0 ? dx < 0 : dx > 0) && (Math.abs(dx) > W() * 0.25 || (quick && Math.abs(dx) > 45)));
    else if (mode === 'edge') set(main(), 0, 200);
    st = null;
  });
  const onCancel = once(() => { st?.off?.(); if (st?.ghost) finish(false); else if (st?.mode === 'edge') set(main(), 0, 200); st = null; });
  addEventListener('touchmove', onMove, { passive: true });
  addEventListener('touchend', onEnd, { passive: true });
  addEventListener('touchcancel', onCancel, { passive: true });
}
