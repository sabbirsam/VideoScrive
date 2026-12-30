// Keyboard shortcuts window: a keyboard that shows how many shortcuts use each key, commands by category with search,
// and click-to-change. Changes are kept in localStorage ('shortcuts'), exactly as before.
import { h, fill, modal } from './ui.js';
import { combo, MENUS } from './actions.js';

const ROWS = [
  ['Esc', null, 'F1', 'F2', 'F3', 'F4', null, 'F5', 'F6', 'F7', 'F8', null, 'F9', 'F10', 'F11', 'F12'],
  ['`', '1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-', '=', 'Backspace:2'],
  ['Tab:1.5', 'Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P', '[', ']', '\\:1.5'],
  ['CapsLk:1.8', 'A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', ';', "'", 'Enter:2.2'],
  ['Shift:2.3', 'Z', 'X', 'C', 'V', 'B', 'N', 'M', ',', '.', '/', 'Shift:2.7'],
  ['Ctrl:1.4', 'Win:1.2', 'Alt:1.3', 'Space:6', 'Alt:1.3', 'Ctrl:1.4', null, 'Left', 'Up', 'Down', 'Right'],
];
const NAMES = { Backspace: 'Del', Esc: 'Escape' };
// The last key of a shortcut like "Ctrl+Shift+S" or "Space".
const baseKey = (k) => String(k || '').split('+').pop().trim().toUpperCase();
const keyOf = (label) => (NAMES[label] || label).toUpperCase();

export function shortcutsDialog(app) {
  const saved = () => JSON.parse(localStorage.getItem('shortcuts') || '{}');
  const put = (k, v) => { const s = saved(); if (v === app.actions[k].normal) delete s[k]; else s[k] = v; localStorage.setItem('shortcuts', JSON.stringify(s)); app.actions[k].keys = v; };
  const cats = Object.fromEntries(Object.entries(MENUS).map(([c, l]) => [c, l.filter((k) => typeof k === 'string' && app.actions[k])]));
  const listed = new Set(Object.values(cats).flat()); cats.Other = Object.keys(app.actions).filter((k) => !listed.has(k));
  let cat = 'All', q = '', picked = null;
  const kb = h('div', { class: 'kbd' }), side = h('div', { class: 'kcats' }), box = h('div', { class: 'keys' }), info = h('div', { class: 'kinfo' }), search = h('input', { type: 'search', placeholder: 'Search commands or keys', 'aria-label': 'Search commands', oninput: (e) => { q = e.target.value.toLowerCase(); drawList(); } });
  const uses = () => { const n = {}; for (const a of Object.values(app.actions)) if (a.keys) { const b = baseKey(a.keys); n[b] = (n[b] || 0) + 1; } return n; };
  const drawKeys = () => { const n = uses(); fill(kb, ROWS.map((row) => h('div', { class: 'krow' }, row.map((x) => { if (!x) return h('span', { class: 'kgap' }); const [label, w] = x.split(':'), id = keyOf(label), c = n[id]; return h('button', { class: 'kkey' + (picked === id ? ' on' : '') + (c ? ' used' : ''), style: w ? `flex:${w}` : '', title: c ? `${c} shortcut${c > 1 ? 's' : ''}` : '', onclick: () => { picked = picked === id ? null : id; drawKeys(); drawInfo(); } }, label === 'Backspace' ? '⌫' : label, c ? h('sup', {}, String(c)) : null); })))); };
  const drawInfo = () => {
    if (!picked) return fill(info, h('p', { class: 'dim' }, 'Click a key to see what it does with Ctrl, Shift and Alt. Click a shortcut in the list to change it.'));
    const hits = Object.entries(app.actions).filter(([, a]) => a.keys && baseKey(a.keys) === picked);
    fill(info, h('h4', {}, `Key ${picked}`), hits.length ? hits.map(([, a]) => h('div', { class: 'row' }, h('span', { class: 'kchip' }, a.keys), h('span', {}, a.label))) : h('p', { class: 'dim' }, 'Not used yet: give any command this key.'));
  };
  const drawCats = () => fill(side, ['All', ...Object.keys(cats)].map((c) => h('button', { class: c === cat ? 'on' : '', onclick: () => { cat = c; drawCats(); drawList(); } }, c, h('em', {}, String(c === 'All' ? Object.keys(app.actions).length : cats[c].length)))));
  const drawList = () => {
    const ids = (cat === 'All' ? Object.keys(app.actions) : cats[cat]).filter((k) => { const a = app.actions[k]; return !q || a.label.toLowerCase().includes(q) || (a.keys || '').toLowerCase().includes(q); });
    fill(box, ids.length ? ids.map((k) => { const a = app.actions[k]; return h('div', {}, h('span', {}, a.label), h('button', { class: 'kbtn', 'aria-label': `Shortcut for ${a.label}`, onclick: (e) => {
      const b = e.currentTarget; b.textContent = 'Press keys';
      b.addEventListener('keydown', (ev) => { ev.preventDefault(); ev.stopPropagation(); if (['Control', 'Shift', 'Alt', 'Meta'].includes(ev.key)) return; if (ev.key === 'Escape') return drawList(); const v = ev.key === 'Backspace' ? '' : combo(ev), clash = v && Object.entries(app.actions).find(([o, x]) => o !== k && x.keys === v); if (clash) put(clash[0], ''); put(k, v); if (clash) app.toast(`${v} was taken from "${clash[1].label}"`); drawList(); drawKeys(); drawInfo(); });
      b.addEventListener('blur', drawList, { once: true }); } }, a.keys || 'None')); }) : h('p', { class: 'dim' }, 'No command matches.'));
  };
  drawKeys(); drawCats(); drawList(); drawInfo();
  return modal('Keyboard shortcuts', [
    kb, h('p', { class: 'dim small' }, 'The number on a key is how many shortcuts use it. Click a key to see them.'),
    h('div', { class: 'row' }, search, h('span', { class: 'grow' }), h('button', { class: 'btn', onclick: () => { localStorage.removeItem('shortcuts'); for (const a of Object.values(app.actions)) a.keys = a.normal; drawList(); drawKeys(); drawInfo(); } }, 'Reset all')),
    h('div', { class: 'kmain' }, side, box, info),
  ], { wide: true });
}
