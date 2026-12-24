// Colour controls shared by the Color tab (whole clip) and the Color Mask tab (one layer).
import { HUES, ZONES, WHEELS, curveFn, hueFn } from '../core/grade.js';
import { PROPS } from '../core/model.js';
import { h, slider, select, nice } from './ui.js';

const NS = 'http://www.w3.org/2000/svg', el = (t, a) => { const e = document.createElementNS(NS, t); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); return e; };
export const HUE_COLORS = { red: '#e5484d', orange: '#f28c38', yellow: '#e8cf3a', green: '#46b34f', cyan: '#35b8c4', blue: '#3f6fe0', purple: '#8a55d7', magenta: '#d64fb0' };
// Follows a drag until the button is released.
const drag = (move, up) => { const off = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', off); up(); }; addEventListener('pointermove', move); addEventListener('pointerup', off); };

// Points on a graph. Click an empty spot to add one, drag to move, double-click to remove.
export function pointEditor({ points, lo, hi, make, save, color = 'var(--amber)', least = 0, label, rainbow }) {
  const W = 310, H = rainbow ? 130 : 200, P = 8, keys = points.map((q) => [...q]), X = (x) => P + x * (W - 2 * P), Y = (y) => H - P - ((y - lo) / (hi - lo)) * (H - 2 * P), svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'curve' + (rainbow ? ' rainbow' : ''), role: 'img', 'aria-label': label });
  const at = (e) => { const b = svg.getBoundingClientRect(), c = (v, a, z) => Math.min(z, Math.max(a, v)); return [c((((e.clientX - b.left) / b.width) * W - P) / (W - 2 * P), 0, 1), c(lo + ((H - P - ((e.clientY - b.top) / b.height) * H) / (H - 2 * P)) * (hi - lo), lo, hi)]; };
  const done = () => save([...keys].sort((a, b) => a[0] - b[0]).map((q) => q.map((v) => +v.toFixed(4)))), grab = (k) => drag((ev) => { [k[0], k[1]] = at(ev); draw(); }, done);
  const draw = () => {
    const f = make(keys); let d = ''; for (let i = 0; i <= 100; i++) d += `${i ? 'L' : 'M'}${X(i / 100).toFixed(1)} ${Y(Math.min(hi, Math.max(lo, f(i / 100)))).toFixed(1)}`;
    svg.replaceChildren(...[0.25, 0.5, 0.75].flatMap((q) => [el('path', { d: `M${X(q)} ${P}V${H - P}`, class: 'grid' }), el('path', { d: `M${P} ${Y(lo + (hi - lo) * q)}H${W - P}`, class: 'grid' })]), el('path', { d, class: 'line', style: `stroke:${color}` }), ...keys.map((k) => { const c = el('circle', { cx: X(k[0]), cy: Y(k[1]), r: 5 }); c.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); if (e.detail < 2) grab(k); }); c.addEventListener('dblclick', (e) => { e.stopPropagation(); if (keys.length > least) { keys.splice(keys.indexOf(k), 1); draw(); done(); } }); return c; }));
  };
  svg.addEventListener('pointerdown', (e) => { if (e.button) return; e.preventDefault(); const k = at(e); keys.push(k); draw(); grab(k); }); draw(); return svg;
}
// Colour disc: red at the top, then yellow, green, cyan, blue and magenta clockwise.
function wheel(name, v, save) {
  const S = 92, R = S / 2, x0 = ((v.g || 0) - (v.b || 0)) / Math.sqrt(3), y0 = (2 * (v.r || 0) - (v.g || 0) - (v.b || 0)) / 3, dot = h('i'), put = (x, y) => { dot.style.left = R + x * R + 'px'; dot.style.top = R - y * R + 'px'; }; let x = x0, y = y0; put(x, y);
  const disc = h('div', { class: 'wheel', 'aria-label': `${nice(name)} color`, title: 'Drag to tint. Double-click to reset.', onpointerdown: (e) => { if (e.button || e.detail > 1) return; e.preventDefault(); const b = disc.getBoundingClientRect(), move = (ev) => { x = ((ev.clientX - b.left) / b.width) * 2 - 1; y = 1 - ((ev.clientY - b.top) / b.height) * 2; const d = Math.hypot(x, y); if (d > 1) { x /= d; y /= d; } put(x, y); }; move(e); drag(move, () => { const f = (n) => +n.toFixed(4); save({ r: f(y), g: f(-y / 2 + (x * Math.sqrt(3)) / 2), b: f(-y / 2 - (x * Math.sqrt(3)) / 2) }); }); }, ondblclick: () => save({ r: 0, g: 0, b: 0, l: 0 }) }, dot);
  return h('div', { class: 'wheelbox' }, h('span', {}, nice(name)), disc, h('input', { type: 'range', min: -100, max: 100, value: (v.l || 0) * 100, title: 'Brightness', 'aria-label': `${nice(name)} brightness`, onchange: (e) => save({ l: +e.target.value / 100 }) }));
}
let hue = 'red', channel = 'y', kind = 'sat';
const pct = (label, v, save) => slider(label, Math.round((v || 0) * 100), -100, 100, 1, (x) => save(x / 100), { reset: () => save(0) });
// target: { grade, set(changes), section(name, key, reset, ...content), redraw() }
export const GRADE_SUBS = [['basic', 'Basic'], ['hsl', 'HSL'], ['curves', 'Curves'], ['wheels', 'Color wheels'], ['hdr', 'HDR']];
export function gradePart(sub, { grade: g = {}, set, section, redraw }) {
  const clear = (k) => () => set({ reset: [k] });
  if (sub === 'hsl') { const q = g.hsl?.[hue] || {}, put = (k) => (v) => set({ hsl: { [hue]: { [k]: v } } }); return section('HSL', 'hsl', clear('hsl'), h('div', { class: 'dots' }, Object.keys(HUES).map((k) => h('button', { class: k === hue ? 'on' : '', style: `background:${HUE_COLORS[k]}`, title: nice(k), 'aria-label': nice(k), onclick: () => { hue = k; redraw(); } }))), pct('Hue', q.h, put('h')), pct('Saturation', q.s, put('s')), pct('Lightness', q.l, put('l')), h('p', { class: 'dim' }, `Changes only the ${hue} parts of the picture.`)); }
  if (sub === 'curves') {
    const C = { y: ['All', '#e6eaed'], r: ['Red', '#e5484d'], g: ['Green', '#46b34f'], b: ['Blue', '#4f83ff'] }, K = { sat: 'Saturation by color', hue: 'Color by color', lum: 'Brightness by color' };
    return [section('Curves', 'curves', clear('curves'), h('div', { class: 'subs' }, Object.entries(C).map(([k, [l, c]]) => h('button', { class: k === channel ? 'on' : '', style: `color:${c}`, onclick: () => { channel = k; redraw(); } }, l))), pointEditor({ points: g.curves?.[channel]?.length ? g.curves[channel] : [[0, 0], [1, 1]], lo: 0, hi: 1, make: curveFn, color: C[channel][1], least: 2, label: `${C[channel][0]} curve`, save: (v) => set({ curves: { [channel]: v } }) }), h('p', { class: 'dim' }, 'Click to add a point, drag to move it, double-click to remove it.')),
      section('Hue curves', 'hueCurves', clear('hueCurves'), select(Object.entries(K), kind, (v) => { kind = v; redraw(); }), pointEditor({ points: g.hueCurves?.[kind] || [], lo: -1, hi: 1, make: hueFn, color: '#fff', label: K[kind], rainbow: true, save: (v) => set({ hueCurves: { [kind]: v } }) }))];
  }
  if (sub === 'wheels') return section('Color wheels', 'wheels', clear('wheels'), h('div', { class: 'wheels' }, WHEELS.map((k) => wheel(k, g.wheels?.[k] || {}, (v) => set({ wheels: { [k]: v } })))));
  if (sub === 'hdr') return section('Brightness zones', 'hdr', clear('hdr'), Object.keys(ZONES).map((k) => pct(nice(k), g.hdr?.[k], (v) => set({ hdr: { [k]: v } }))), h('p', { class: 'dim' }, 'Brightens or darkens one brightness range at a time. The video itself stays standard range, not an HDR file.'));
}
// Your own colour presets, kept on this PC.
const read = () => { try { return JSON.parse(localStorage.getItem('colorPresets') || '{}'); } catch { return {}; } };
export const presets = { all: read, save(name, v) { localStorage.setItem('colorPresets', JSON.stringify({ ...read(), [name]: v })); }, remove(name) { const a = read(); delete a[name]; localStorage.setItem('colorPresets', JSON.stringify(a)); } };
export const pctRow = (k, v, save) => { const [d, lo, hi] = PROPS[k], m = k === 'hue' ? 1 : 100; return slider(nice(k), +((v ?? d) * m).toFixed(1), lo * m, hi * m, 1, (x) => save({ [k]: x / m }), { reset: () => save({ [k]: d }) }); };
