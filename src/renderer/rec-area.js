// Area picker shown over one screen. Answers the box in 0..1 of the screen.
const box = document.getElementById('box'), size = document.getElementById('size'), bar = document.getElementById('bar');
const RATIOS = { free: 0, '16:9': 16 / 9, '9:16': 9 / 16, '1:1': 1, '4:3': 4 / 3 };
let ratio = new URLSearchParams(location.search).get('aspect') || 'free'; if (!(ratio in RATIOS)) ratio = 'free';
const ratioEl = document.getElementById('ratio'); const showRatio = () => { ratioEl.textContent = ratio + ' (press R to change)'; }; showRatio();
let a = null, r = null;
const draw = () => { if (!r) return; Object.assign(box.style, { display: 'block', left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' }); size.textContent = `${Math.round(r.w * devicePixelRatio)} x ${Math.round(r.h * devicePixelRatio)}`; };
const fit = (x0, y0, x1, y1) => { let w = Math.abs(x1 - x0), h = Math.abs(y1 - y0); const k = RATIOS[ratio]; if (k) { if (w / Math.max(h, 1) > k) w = h * k; else h = w / k; } return { x: x1 < x0 ? x0 - w : x0, y: y1 < y0 ? y0 - h : y0, w, h }; };
addEventListener('pointerdown', (e) => { if (e.target.closest('.bar')) return; a = [e.clientX, e.clientY]; bar.style.display = 'none'; r = { x: a[0], y: a[1], w: 0, h: 0 }; draw(); });
addEventListener('pointermove', (e) => { if (!a) return; r = fit(a[0], a[1], e.clientX, e.clientY); draw(); });
addEventListener('pointerup', () => { a = null; if (r && r.w > 20 && r.h > 20) bar.style.display = 'flex'; });
const done = (ok) => host.call('rec:area_done', ok && r ? { x: r.x / innerWidth, y: r.y / innerHeight, w: r.w / innerWidth, h: r.h / innerHeight } : null);
document.getElementById('ok').onclick = () => done(true); document.getElementById('no').onclick = () => done(false);
addEventListener('keydown', (e) => { if (e.key === 'Escape') done(false); else if (e.key === 'Enter' && r && r.w > 20) done(true); else if (e.key.toLowerCase() === 'r') { const k = Object.keys(RATIOS); ratio = k[(k.indexOf(ratio) + 1) % k.length]; showRatio(); } });
