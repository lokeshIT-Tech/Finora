// Touch gestures for phones and tablets (finger only: mouse and pen are ignored).
//  • Swipe left / right: next / previous tab of the page (Assets → Liabilities → …); past the last tab,
//    the next section in the bottom bar (Overview → Wealth → Accounts → Money).
//  • Pull down at the top of a page: sync and refresh prices.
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

function go(dir) {
  // 1) the page's own tabs
  const bar = [...document.querySelectorAll('#main .subnav')].find(visible);
  if (bar) {
    const tabs = [...bar.querySelectorAll('a[href]')], i = tabs.findIndex(a => a.classList.contains('on')), t = tabs[i + dir];
    if (i >= 0 && t) { nav(t.getAttribute('href'), { replace: true }); return dir; }
  }
  // 2) the bottom-bar sections
  const s = sectionOf(), t = SECTIONS[s + dir];
  if (s >= 0 && t) { nav(t); return dir; }
  return 0;
}
function slideIn(dir) {
  const m = document.getElementById('main'); if (!m || !dir) return;
  m.classList.remove('swipe-l', 'swipe-r'); void m.offsetWidth; m.classList.add(dir > 0 ? 'swipe-l' : 'swipe-r');
  setTimeout(() => m.classList.remove('swipe-l', 'swipe-r'), 320);
}

export function initSwipe({ onRefresh } = {}) {
  // Touch events (not pointer events): the browser cancels pointer events as soon as it starts scrolling.
  let st = null;
  const pill = document.createElement('div'); pill.className = 'ptr'; pill.innerHTML = '<span>↓</span>'; document.body.appendChild(pill);
  const reset = () => { pill.style.transform = ''; pill.classList.remove('on', 'ready'); };
  const pt = e => e.changedTouches[0];
  addEventListener('touchstart', e => {
    st = null;
    if (e.touches.length !== 1 || document.querySelector('.sheet-wrap, .sheet.open, .pop-menu')) return;
    const t = e.target; if (!t.closest?.('#main') || t.closest(SKIP) || scrollsSideways(t)) return;
    st = { x: pt(e).clientX, y: pt(e).clientY, at: Date.now(), top: scrollY <= 0, mode: '' };
  }, { passive: true });
  addEventListener('touchmove', e => {
    if (!st) return; if (e.touches.length !== 1) { st = null; reset(); return; }
    const dx = pt(e).clientX - st.x, dy = pt(e).clientY - st.y;
    if (!st.mode && Math.hypot(dx, dy) > 12) st.mode = Math.abs(dx) > Math.abs(dy) * 1.4 ? 'h' : dy > 0 && st.top && scrollY <= 0 ? 'pull' : 'v';
    if (st.mode === 'pull' && onRefresh) { const d = Math.min(110, dy * 0.5); pill.classList.add('on'); pill.classList.toggle('ready', d >= 70); pill.style.transform = `translate(-50%, ${d}px) rotate(${d * 3}deg)`; }
  }, { passive: true });
  addEventListener('touchend', e => {
    if (!st) return;
    const dx = pt(e).clientX - st.x, dy = pt(e).clientY - st.y, fast = Date.now() - st.at < 700, mode = st.mode; st = null;
    if (mode === 'h' && fast && Math.abs(dx) > 70 && Math.abs(dy) < Math.abs(dx) * 0.6) slideIn(go(dx < 0 ? 1 : -1));
    if (mode === 'pull' && onRefresh && dy * 0.5 >= 70) { pill.classList.add('spin'); Promise.resolve(onRefresh()).finally(() => { pill.classList.remove('spin'); reset(); }); }
    else reset();
  }, { passive: true });
  addEventListener('touchcancel', () => { st = null; reset(); }, { passive: true });
}
