// One behaviour for everything in Finora that opens and closes: the arrow (▸ ▾) turns and the content unrolls or rolls up, all at the same speed.
// Most screens redraw on a tap, which would make a brand-new arrow and make content jump. So before the redraw we note the arrow's angle and the
// section's height (and keep a copy of it), and once the new one exists we move from the old state to the new one.
const DUR = 260, EASE = 'cubic-bezier(.4, 0, .2, 1)';
const PATHS = ['M9 18l6-6-6-6', 'm9 18 6-6-6-6', 'M6 9l6 6 6-6', 'm6 9 6 6 6-6'];
const isChev = s => PATHS.some(p => s.innerHTML.includes(p));
const chevIn = el => el && [...el.querySelectorAll('svg')].find(isChev);
const angle = el => { const m = getComputedStyle(el).transform; if (!m || m === 'none') return 0; const [a, b] = m.slice(m.indexOf('(') + 1, -1).split(',').map(Number); return Math.round(Math.atan2(b, a) * 180 / Math.PI); };

const TOGGLES = 'summary, [data-grp], [data-tog], [data-open], [data-profile], [data-sched], [data-year], [data-tva], [data-sipo], [data-sn], [data-cls], [data-toggle], [data-cbtoggle], [data-addtoggle], [data-life], [data-more]';
const REGIONS = 'details, .liab-row, .sec, .a-grp, .tva-row, .sched-year, .sip-row, .ms-sub, .ms-card, .cb, #bp-add, .loans-wrap, .snap-grp, .snap-row, section';

let running = [];
const settle = () => running.splice(0).forEach(done => done());

/** Animation that cleans up after itself, and can be finished at once by the next tap. */
function play(el, frames, after) {
  const a = el.animate(frames, { duration: DUR, easing: EASE });
  let over = false; const done = () => { if (over) return; over = true; a.cancel(); after?.(); };
  a.onfinish = done; running.push(done);
}
function turn(svg, from) {
  if (!svg) return;
  svg.style.transition = 'none'; const to = angle(svg);
  if (to === from) { svg.style.transition = ''; return; }
  play(svg, [{ transform: `rotate(${from}deg)` }, { transform: `rotate(${to}deg)` }], () => { svg.style.transition = ''; });
}
const solidBg = el => { for (; el; el = el.parentElement) { const c = getComputedStyle(el).backgroundColor; if (c && c !== 'transparent' && !/, 0\)$/.test(c)) return c; } return ''; };

/** Closing: the old content is already gone, so its copy is laid over the section and clipped away from the bottom. */
function rollUp(region, copy, oldH, newH, from) {
  copy.classList.add('fold-ghost'); copy.setAttribute('aria-hidden', 'true'); copy.inert = true;
  for (const el of [copy, ...copy.querySelectorAll('[id], [name]')]) { el.removeAttribute('name'); if (el !== copy) el.removeAttribute('id'); }   // a copy must not take over form fields
  region.after(copy);
  const to = region.getBoundingClientRect(); copy.style.width = `${to.width}px`;
  const at = copy.getBoundingClientRect(); copy.style.transform = `translate(${to.left - at.left}px, ${to.top - at.top}px)`;
  if (solidBg(copy) === '' || getComputedStyle(copy).backgroundColor === 'rgba(0, 0, 0, 0)') copy.style.backgroundColor = solidBg(region);
  const end = chevIn(region), arrow = chevIn(copy);
  if (arrow && end) { end.style.transition = 'none'; const a = angle(end); end.style.transition = ''; arrow.style.transition = 'none'; arrow.style.transform = `rotate(${a}deg)`; turn(arrow, from); }
  play(copy, [{ clipPath: 'inset(0 0 0 0)' }, { clipPath: `inset(0 0 ${oldH - newH}px 0)` }], () => copy.remove());
}

document.addEventListener('click', e => {
  settle();
  const t = e.target.closest?.(TOGGLES); if (!t || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (t !== e.target && e.target.closest('[data-edit], [data-del], input, select, a')) return;
  const old = chevIn(t);
  if (!old && t.tagName !== 'SUMMARY' && !t.matches('[data-addtoggle], [data-more]')) return;   // not something that opens and closes
  const region = t.matches('[data-more]') ? t.parentElement : t.closest(REGIONS) || t.parentElement;
  const sel = t.tagName === 'SUMMARY' ? '' : t.tagName.toLowerCase() + [...t.attributes].filter(a => a.name.startsWith('data-')).map(a => `[${a.name}="${a.value.replace(/["\\]/g, '\\$&')}"]`).join('');
  const from = old ? angle(old) : 0, oldH = region.getBoundingClientRect().height, copy = region.cloneNode(true);
  document.body.classList.add('folding');   // a redraw must not replay entrance animations on the rest of the screen
  clearTimeout(document.body._fold); document.body._fold = setTimeout(() => document.body.classList.remove('folding'), DUR + 120);

  requestAnimationFrame(() => {
    let now = region, head = t;
    if (!region.isConnected) { head = sel && document.querySelector(sel); now = head && (head.closest(REGIONS) || head.parentElement); }
    if (!now?.isConnected) return;
    if (t.matches('[data-cbtoggle], [data-addtoggle]')) return turn(chevIn(head), from);   // these two unroll with their own CSS, same speed
    const newH = now.getBoundingClientRect().height;
    if (newH < oldH - 2) return rollUp(now, copy, oldH, newH, from);
    turn(chevIn(head), from);
    if (newH > oldH + 2) { const was = now.style.overflow; now.style.overflow = 'clip'; play(now, [{ height: `${oldH}px` }, { height: `${newH}px` }], () => { now.style.overflow = was; }); }
  });
}, true);
