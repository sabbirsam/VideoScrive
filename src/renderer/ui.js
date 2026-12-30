// Small helpers for building the interface safely (text is never parsed as HTML).
export function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'selected') e[k] = v; else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat(Infinity).filter((x) => x != null && x !== false)); return e;
}
// Like replaceChildren, but skips empty values and accepts nested lists.
export const fill = (e, ...kids) => e.replaceChildren(...kids.flat(Infinity).filter((x) => x != null && x !== false && x !== ''));
const P = {
  media: 'M3 5h18v14H3zM10 9l5 3-5 3z', audio: 'M9 18V6l11-2v12M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z', text: 'M4 6V4h16v2M12 4v16M8 20h8', effects: 'M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z', transitions: 'M3 5h8v14H3zM13 5h8v14h-8zM8 12h8M13 9l3 3-3 3', looks: 'M12 3a9 9 0 1 0 0 18c2 0 2-2 1-3s0-3 2-3h3a3 3 0 0 0 3-3c0-5-4-9-9-9zM7 12h.01M9 8h.01M14 7h.01', shapes: 'M4 13h7v7H4zM17 4l4 7h-8zM17 13a3.500 3.500 0 1 0 .01 0', record: 'M12 4a8 8 0 1 0 .01 0M12 9a3 3 0 1 0 .01 0',
  stock: 'M4 10l1-5h14l1 5M5 10v9h14v-9M4 10h16M10 19v-5h4v5', sticker: 'M12 3a9 9 0 1 0 9 9h-5a4 4 0 0 1-4-4zM12 3l9 9', templates: 'M3 4h18v7H3zM3 14h8v6H3zM14 14h7v6h-7z', crop: 'M7 3v14h14M3 7h14v14', speed: 'M4 17a9 9 0 1 1 16 0M12 14l4-5', camera: 'M3 7h5l2-3h4l2 3h5v12H3zM12 10a3 3 0 1 0 .01 0', full: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5', fit: 'M4 5v14M20 5v14M7 12h10M10 9l-3 3 3 3M14 9l3 3-3 3', spark: 'M12 3l2 7 7 2-7 2-2 7-2-7-7-2 7-2z',
  markarea: 'M4 8V4h4M20 8V4h-4M4 16v4h4M20 16v4h-4M9 12h6M12 9v6', cube: 'M12 2.5l8.5 4.75v9.5L12 21.5l-8.5-4.75v-9.5zM3.5 7.25L12 12l8.5-4.75M12 12v9.5', wand: 'M4 20L15 9M17 7l1-1M14 3v3M21 10h-3M19 4l-1 1M13 11l-2-2M20 15l1 1', wandoff: 'M4 20L15 9M17 7l1-1M14 3v3M21 10h-3M13 11l-2-2M4 4l16 16', pointer: 'M6 3l12 9-6 1 4 7-3 1-3-7-4 4z', blade: 'M3 7h18v10H3zM6 12h3M15 12h3M12 10.500a1.500 1.500 0 1 0 .01 0',
  trimstart: 'M12 3v18M12 7h8v10h-8M8 9l-4 3 4 3', trimend: 'M12 3v18M12 7H4v10h8M16 9l4 3-4 3', reverse: 'M11 6l-8 6 8 6zM21 6l-8 6 8 6z', freeze: 'M12 3v18M4 7.500l16 9M20 7.500l-16 9M9.500 4.500L12 7l2.500-2.500M9.500 19.500L12 17l2.500 2.500', rotate: 'M19 12a7 7 0 1 1-2-5l3 3M20 4v6h-6', person: 'M12 4a4 4 0 1 0 .01 0M4 21c0-5 3-7 8-7s8 2 8 7', target: 'M12 6a6 6 0 1 0 .01 0M12 2v5M12 17v5M2 12h5M17 12h5', steady: 'M7 7h10v10H7zM4 4l-1 1v3M20 4l1 1v3M4 20l-1-1v-3M20 20l1-1v-3', noise: 'M3 12h2l2-5 3 10 2-7 1 2M16 9l5 6M21 9l-5 6', silence: 'M3 10v4M6 7v10M18 7v10M21 10v4M9 12h1M12 12h1M15 12h.01', captions: 'M3 5h18v14H3zM10.500 10a2.500 2.500 0 1 0 0 4M17.500 10a2.500 2.500 0 1 0 0 4', gain: 'M4 9v6h3l5 4V5L7 9zM18 8v8M15 12h6', group: 'M3 3h11v11H3zM10 10h11v11H10z', compound: 'M3 6h18v12H3zM7 10h4v4H7zM13 10h4v4h-4z', replace: 'M4 8h13l-3-3M20 16H7l3 3', layer: 'M12 4l9 5-9 5-9-5zM3 14l9 5 9-5', range: 'M5 4v16M19 4v16M9 12h6M11 9l-3 3 3 3M13 9l3 3-3 3', pen: 'M4 20l4-1L20 7l-3-3L5 16zM14 7l3 3', clock: 'M12 3a9 9 0 1 0 .01 0M12 7v5l3 3', key: 'M12 4l7 8-7 8-7-8z', speak: 'M4 5h16v10H10l-4 4v-4H4zM8 9h8M8 12h5', more: 'M5 12h.01M12 12h.01M19 12h.01', render: 'M3 6h18v9H3zM3 19h18M10 8.500l4 2-4 2z', mixer: 'M6 4v16M12 4v16M18 4v16M4 9h4M10 15h4M16 7h4', ripple: 'M4 12h9M10 8l4 4-4 4M18 5v14', link: 'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1', scope: 'M3 12h3l3-7 5 14 3-7h4', inpoint: 'M14 4c-4 0-2 8-6 8 4 0 2 8 6 8', outpoint: 'M10 4c4 0 2 8 6 8-4 0-2 8-6 8', loop: 'M5 5v14M19 5v14M9 8l7 4-7 4z', compare: 'M4 5h16v14H4zM12 3v18M12 9h5M12 13h5', drop: 'M12 4c4 5 6 7 6 10a6 6 0 0 1-12 0c0-3 2-5 6-10z', globe: 'M12 3a9 9 0 1 0 .01 0M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18', plug: 'M9 3v5M15 3v5M6 8h12v4a6 6 0 0 1-12 0zM12 18v3',
  copy: 'M9 9h11v11H9zM5 15V4h11',
  ai: 'M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z', sparkle: 'M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z', chart: 'M4 20h16M7 17v-5M12 17V7M17 17v-8', video: 'M3 7h12v10H3zM15 10l6-3v10l-6-3',
  monitor: 'M3 4h18v12H3zM8 20h8M12 16v4', download: 'M12 3v12M7 10l5 5 5-5M4 19h16', grid: 'M3 5h8v6H3zM13 5h8v6h-8zM3 13h8v6H3zM13 13h8v6h-8z',
  play: 'M7 4l13 8-13 8z', pause: 'M7 4v16M17 4v16', back: 'M6 5v14M19 5l-9 7 9 7z', prev: 'M15 5l-8 7 8 7', next: 'M9 5l8 7-8 7', undo: 'M4 9h11a5 5 0 0 1 0 10H9M8 5L4 9l4 4', redo: 'M20 9H9a5 5 0 0 0 0 10h6M16 5l4 4-4 4', cut: 'M9 6a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 4L8.100 15.900M14.500 14.500L20 20M8.100 8.100L12 12', trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13', snapline: 'M12 3v18M3 8h5v8H3M21 8h-5v8h5', magnet: 'M5 4v8a7 7 0 0 0 14 0V4h-4v8a3 3 0 0 1-6 0V4zM5 8h4M15 8h4', lock: 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3', unlock: 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 7-2', eye: 'M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12zM12 9a3 3 0 1 0 .01 0', eyeoff: 'M4 4l16 16M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12z', sound: 'M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 0 1 0 6', mute: 'M4 9v6h4l5 4V5L8 9zM16 9l5 6M21 9l-5 6', plus: 'M12 5v14M5 12h14', mic: 'M9 4h6v9H9zM5 11a7 7 0 0 0 14 0M12 18v3', mark: 'M4 4h5M4 4v5M20 4h-5M20 4v5M4 20h5M4 20v-5M20 20h-5M20 20v-5', send: 'M4 12l16-8-6 16-3-7z', gear: 'M12 9a3 3 0 1 0 .01 0M12 2v4M12 18v4M2 12h4M18 12h4M5 5l3 3M16 16l3 3M19 5l-3 3M8 16l-3 3', flag: 'M5 21V4h13l-3 4 3 4H5', close: 'M6 6l12 12M18 6L6 18', folder: 'M3 6h6l2 3h10v10H3z', save: 'M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6', home: 'M4 11l8-7 8 7v9H4z', stop: 'M6 6h12v12H6z', export: 'M12 15V4M8 8l4-4 4 4M4 15v5h16v-5', detach: 'M4 5h16v6H4zM4 17h3l2-3 3 6 3-6 2 3h3',
};
export function icon(name) { const NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ic'); p.setAttribute('d', P[name] || P.plus); s.append(p); return s; }
export function clock(t, fps = 30, frames = true) { const f = Math.round(t * fps), s = Math.floor(f / fps + 1e-6), z = (n) => String(Math.floor(n)).padStart(2, '0'); return `${s >= 3600 ? z(s / 3600) + ':' : ''}${z((s / 60) % 60)}:${z(s % 60)}${frames ? '.' + z(f - s * fps) : ''}`; }
export const btn = (ic, title, onclick, cls = '') => h('button', { class: 'ib ' + cls, title, 'aria-label': title, onclick }, icon(ic));
export const select = (options, value, onchange) => h('select', { onchange: (e) => onchange(e.target.value) }, options.map((o) => { const [v, l] = Array.isArray(o) ? o : [o, nice(o)]; return h('option', { value: v, selected: v === value }, l); }));
export const nice = (s) => s.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
export const field = (label, ...kids) => h('label', { class: 'field' }, h('span', {}, label), ...kids);
// Live editing: while a slider, colour or text box is being changed, the project follows at once. One whole change is one undo step.
// `ok` is on only while the clip settings are built, for settings that are quick to apply. app.js fills in `run`.
export const live = { ok: false, busy: null, run: (key, fn) => fn() };
export function liveInput(el, read, apply) {
  if (!live.ok) { el.addEventListener('change', () => apply(read())); return el; }
  let key = null, frame = 0;
  const go = () => { frame = 0; live.run((key ||= {}), () => apply(read())); };
  el.addEventListener('input', () => { live.busy = el; frame ||= requestAnimationFrame(go); });
  el.addEventListener('change', () => { cancelAnimationFrame(frame); live.busy = null; go(); key = null; });
  // Let go without a final change: the settings may redraw again.
  const free = () => { if (live.busy === el) { if (frame) { cancelAnimationFrame(frame); go(); } live.busy = null; key = null; } }; el.addEventListener('blur', free); if (el.type === 'range') el.addEventListener('pointerup', () => setTimeout(free));
  return el;
}
// Slider with a number box.
export function slider(label, value, min, max, step, ondone, extra) {
  const num = h('input', { type: 'number', value, min, max, step }), range = h('input', { type: 'range', min, max, step, value });
  const done = (v) => { v = Math.min(max, Math.max(min, Number(v))); if (Number.isFinite(v)) ondone(v); };
  range.addEventListener('input', () => { num.value = range.value; }); liveInput(range, () => range.value, done); num.addEventListener('change', () => done(num.value));
  range.addEventListener('dblclick', () => extra?.reset?.()); return h('div', { class: 'slide' }, h('span', {}, label), range, num, extra?.node);
}
export function modal(title, body, { wide, onclose } = {}) {
  const close = () => { d.remove(); onclose?.(); }, d = h('div', { class: 'shade', onpointerdown: (e) => { if (e.target === d) close(); } }, h('section', { class: 'modal' + (wide ? ' wide' : ''), role: 'dialog', 'aria-label': title }, h('header', {}, h('h2', {}, title), btn('close', 'Close', close)), h('div', { class: 'mbody' }, body)));
  d.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } }); document.body.append(d); d.querySelector('input,select,textarea,button')?.focus(); return { close, el: d };
}
// Asks for one line of text. Gives null when closed.
export function askText(title, label, value = '') { return new Promise((r) => { const i = h('input', { value, 'aria-label': label, class: 'grow', onkeydown: (e) => { if (e.key === 'Enter') done(); } }), done = () => { r(i.value.trim()); m.close(); }, m = modal(title, [field(label, i), h('div', { class: 'row end' }, h('button', { class: 'btn hot', onclick: done }, 'OK'))], { onclose: () => r(null) }); i.focus(); i.select(); }); }
export function confirmBox(title, text, choices) { return new Promise((r) => { let m; const pick = (v) => { r(v); m.close(); }; m = modal(title, [h('p', {}, text), h('div', { class: 'row end' }, choices.map(([v, l, c]) => h('button', { class: 'btn ' + (c || ''), onclick: () => pick(v) }, l)))], { onclose: () => r(null) }); }); }
// Items are [label, action or list for a submenu, enabled, shortcut]. null draws a line.
export function menu(x, y, items, parent, opts = {}) {
  if (!parent) document.querySelectorAll('.menu').forEach((m) => m.close()); let child;
  const shut = () => { child?.close(); m.remove(); removeEventListener('pointerdown', away, true); removeEventListener('keydown', esc, true); }, all = () => (parent ? parent() : shut());
  const away = (e) => { if (!e.target.closest?.('.menu')) all(); }, esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); all(); } };
  const m = h('div', { class: 'menu', role: 'menu' }, items.map((i) => {
    if (!i) return h('hr'); const deep = Array.isArray(i[1]);
    const open = (e) => { child?.close(); child = null; if (deep && i[2] !== false) { const b = e.currentTarget.getBoundingClientRect(); child = menu(b.right - 4, b.top - 5, i[1], all); } };
    return h('button', { role: 'menuitem', disabled: i[2] === false, onpointerenter: open, onclick: (e) => { if (deep) return open(e); all(); i[1](); } }, i[4] ? h('span', { class: 'row' }, h('i', { class: 'swatch', style: `background:${i[4]}` }), i[0]) : i[0], h('kbd', {}, deep ? '›' : i[3] || ''));
  }));
  m.close = shut; document.body.append(m);
  // A menu taller than the window opens in columns sized to the window, so every item shows without scrolling.
  // A top menu stays below its button, so it never covers the menu bar; the space under it decides the columns.
  const below = !parent && opts.below, room = below ? Math.max(200, innerHeight - y - 8) : innerHeight - 16;
  if (m.scrollHeight > room) {
    const wide = innerWidth - 16, need = () => Math.ceil(m.scrollHeight / room) * m.offsetWidth + (Math.ceil(m.scrollHeight / room) - 1) * 6;
    if (need() > wide) m.classList.add('tight'); // smaller gaps so all columns fit across the window
    const one = m.offsetWidth, cols = Math.min(4, Math.ceil(m.scrollHeight / room));
    Object.assign(m.style, { columnCount: String(cols), columnGap: '6px', columnFill: 'auto', height: Math.min(room, Math.ceil(m.scrollHeight / cols + 40)) + 'px', maxHeight: room + 'px', width: Math.min(wide, cols * one + (cols - 1) * 6) + 'px' });
    m.classList.add('cols');
  }
  m.style.left = Math.max(4, Math.min(x, innerWidth - m.offsetWidth - 8)) + 'px'; m.style.top = (below ? y : Math.max(4, Math.min(y, innerHeight - m.offsetHeight - 8))) + 'px';
  if (!parent) { addEventListener('pointerdown', away, true); addEventListener('keydown', esc, true); } return m;
}
