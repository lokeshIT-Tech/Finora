// Swipe between tabs on phones and tablets (finger only: mouse and pen are ignored).
//  • Swipe left / right: next / previous tab of the page (Assets → Liabilities → …); past the last tab,
//    the next section in the bottom bar (Overview → Wealth → Accounts → Money).
// Swipes that start on something that scrolls sideways, a chart, a slider, a form field or an open sheet are left alone.
import { nav } from './nav.js';

const SECTIONS = ['#/', '#/wealth', '#/accounts', '#/money'];
const SKIP = 'input,textarea,select,[contenteditable],.sheet,.sheet-wrap,.pop-menu,svg.chart,.chart,.rchart,.rc-svg,.chart-tip,canvas,[data-noswipe]';

function scrollsSideways(el) {
  for (let n = el; n && n !== document.body; n = n.parentElement) {
    if (n.scrollWidth > n.clientWidth + 4) { const o = getComputedStyle(n).overflowX; if (o === 'auto' || o === 'scroll') return true; }
  }
  return false;
}
const visible = el => el && el.offsetParent !== null;
const sectionOf = () => { const on = document.querySelector('.bottom-nav a.on')?.dataset.p; return on == null ? -1 : SECTIONS.indexOf(on ? `#/${on}` : '#/'); };

/** Where a swipe in `dir` (+1 = next, −1 = previous) leads: the page's next tab, else the next bottom-bar section. */
function target(dir) {
  const bar = [...document.querySelectorAll('#main .subnav')].find(visible);
  if (bar) { const tabs = [...bar.querySelectorAll('a[href]')], i = tabs.findIndex(a => a.classList.contains('on')), t = tabs[i + dir];
    if (i >= 0 && t) return { h: t.getAttribute('href'), replace: true }; }
  const s = sectionOf(), t = SECTIONS[s + dir];
  return s >= 0 && t ? { h: t } : null;
}

export function initSwipe() {
  // Touch events (not pointer events): the browser cancels pointer events once it starts scrolling.
  let st = null;
  const main = () => document.getElementById('main');
  const pt = e => e.changedTouches[0];
  const settle = (el, x, after) => { el.classList.remove('sw-drag'); el.classList.add('sw-settle'); el.style.transform = x ? `translateX(${x}px)` : '';
    setTimeout(() => { el.classList.remove('sw-settle'); after?.(); }, 200); };
  addEventListener('touchstart', e => {
    st = null;
    if (e.touches.length !== 1 || document.querySelector('.sheet-wrap, .pop-menu, .notif-panel, .fab-list')) return;
    const t = e.target; if (!t.closest?.('#main') || t.closest(SKIP) || scrollsSideways(t)) return;
    st = { x: pt(e).clientX, y: pt(e).clientY, at: Date.now(), mode: '' };
  }, { passive: true });
  addEventListener('touchmove', e => {
    if (!st) return; if (e.touches.length !== 1) { st = null; const m = main(); m && settle(m, 0); return; }
    const dx = pt(e).clientX - st.x, dy = pt(e).clientY - st.y;
    if (!st.mode && Math.hypot(dx, dy) > 10) { st.mode = Math.abs(dx) > Math.abs(dy) * 1.3 ? 'h' : 'v'; if (st.mode === 'h') { st.next = target(1); st.prev = target(-1); } }
    if (st.mode !== 'h') return;
    const m = main(); if (!m) return; m.classList.add('sw-drag');
    const can = dx < 0 ? st.next : st.prev;                 // nothing that way → it only gives a little
    st.t = can ? dx * 0.9 : dx * 0.18; m.style.transform = `translateX(${st.t}px)`;
  }, { passive: true });
  addEventListener('touchend', e => {
    if (!st) return;
    const dx0 = pt(e).clientX - st.x, quick = Date.now() - st.at < 300, mode = st.mode, go = dx0 < 0 ? st.next : st.prev, dx = st.t || 0; st = null;
    const m = main(); if (!m || mode !== 'h') return;
    if (!(go && (Math.abs(dx0) > innerWidth * 0.25 || (quick && Math.abs(dx0) > 45)))) return settle(m, 0);
    // Seamless: a snapshot of the current page keeps sliding out while the new page slides in right behind it,
    // the two edges touching, like one strip of pages. No fade, no gap.
    const w = innerWidth, dir = dx0 < 0 ? -1 : 1, r0 = m.getBoundingClientRect(), r = { top: r0.top, left: r0.left - dx, width: r0.width };
    const ghost = m.cloneNode(true); ghost.removeAttribute('id'); ghost.setAttribute('aria-hidden', 'true'); ghost.classList.remove('sw-drag', 'sw-settle');
    Object.assign(ghost.style, { position: 'fixed', top: r.top + 'px', left: r.left + 'px', width: r.width + 'px', margin: '0', transform: `translateX(${dx}px)`, pointerEvents: 'none', zIndex: '4', transition: 'none' });
    ghost.classList.add('sw-ghost'); document.body.appendChild(ghost);
    m.classList.remove('sw-drag', 'sw-settle'); m.style.transition = 'none';
    const before = m.innerHTML.length;
    nav(go.h, go.replace ? { replace: true } : undefined);
    const n = main(); n.style.transition = 'none'; n.style.transform = `translateX(${dx - dir * w}px)`;   // parked right beside the outgoing page
    const start = () => {
      const ms = Math.max(160, Math.min(280, (w - Math.abs(dx)) / w * 320)), ease = 'cubic-bezier(.22,.7,.3,1)';
      // both pages move by exactly the same distance with the same curve, so their edges stay touching
      const a1 = ghost.animate([{ transform: `translateX(${dx}px)` }, { transform: `translateX(${dir * w}px)` }], { duration: ms, easing: ease, fill: 'forwards' });
      n.animate([{ transform: `translateX(${dx - dir * w}px)` }, { transform: 'translateX(0px)' }], { duration: ms, easing: ease, fill: 'none' });
      n.style.transform = '';
      a1.onfinish = () => { ghost.remove(); n.style.transition = ''; };
    };
    // wait until the new page has drawn (some pages load their code on demand), then slide both together
    let done = false; const go2 = () => { if (done) return; done = true; obs.disconnect(); requestAnimationFrame(start); };
    const obs = new MutationObserver(() => { if (n.innerHTML.length && n.innerHTML.length !== before) requestAnimationFrame(go2); });
    obs.observe(n, { childList: true, subtree: true });
    if (n.innerHTML.length !== before) requestAnimationFrame(go2);
    setTimeout(go2, 150);
  }, { passive: true });
  addEventListener('touchcancel', () => { if (st) { st = null; const m = main(); m && settle(m, 0); } }, { passive: true });
}
