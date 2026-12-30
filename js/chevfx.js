// Chevrons (▸ ▾) turn smoothly when a row or section opens or closes, like FinBoom.
// Most screens redraw the whole row on a tap, which makes a brand-new arrow that would just jump. So before the redraw we note the arrow's angle,
// and once the new arrow exists we start it from the old angle and let the CSS transition turn it to the new one.
const PATHS = ['M9 18l6-6-6-6', 'm9 18 6-6-6-6', 'M6 9l6 6 6-6', 'm6 9 6 6 6-6'];
const isChev = s => s.matches?.('svg') && PATHS.some(p => s.innerHTML.includes(p));
const angle = el => { const m = getComputedStyle(el).transform; if (!m || m === 'none') return 0; const [a, b] = m.slice(m.indexOf('(') + 1, -1).split(',').map(Number); return Math.round(Math.atan2(b, a) * 180 / Math.PI); };

document.addEventListener('click', e => {
  const btn = e.target.closest?.('button, summary, [role="button"], [data-tva]'); if (!btn) return;
  const old = [...btn.querySelectorAll('svg')].find(isChev); if (!old) return;
  const attrs = [...btn.attributes].filter(a => a.name.startsWith('data-')); if (!attrs.length) return;
  const sel = btn.tagName.toLowerCase() + attrs.map(a => `[${a.name}="${a.value.replace(/["\\]/g, '\\$&')}"]`).join('');
  const from = angle(old);
  const ob = new MutationObserver(() => {
    const n = [...(document.querySelector(sel)?.querySelectorAll('svg') || [])].find(isChev);
    if (!n || n === old) return;
    ob.disconnect();
    const to = angle(n); if (to === from) return;
    n.style.transition = 'none'; n.style.transform = `rotate(${from}deg)`; n.getBoundingClientRect();
    n.style.transition = ''; n.style.transform = '';
  });
  ob.observe(document.body, { childList: true, subtree: true });
  setTimeout(() => ob.disconnect(), 500);
}, true);
