// Feature: first-time tips. The first time a panel or settings tab is opened, a small bubble explains it, with
// "Got it". Help, Show tips again brings them back. Tips never block the editor and are off in self tests.
import { h } from './ui.js';

const SEEN = 'vs.hints', OFF = 'vs.hints.off', SELF = new URLSearchParams(location.search).has('selftest');
export const HINTS = {
  editor: ['Welcome to VideoScrive', 'Drag media from the library onto the timeline. Press Space to play, S to split, and F1 for every keyboard shortcut. The AI tab on the right edits for you when you ask.'],
  'tab:media': ['Media', 'Import videos, pictures and sound, or press Record for a voiceover, the camera or the screen. Right-click a file for more, and drag it to the timeline to use it.'],
  'tab:stock': ['Stock media', 'Search free videos, photos and music and add them with one click. Check each file\'s licence before you publish.'],
  'tab:audio': ['Audio', 'Music and sound effects to drop on the timeline, text to speech, and quick tools for the selected clip (remove noise, find beats, level the sound).'],
  'tab:text': ['Titles', 'Title styles with animations. Double-click to add one at the playhead, then type in the Titles settings. Your own saved styles are under Mine.'],
  'tab:transitions': ['Transitions', 'Drag a transition between two clips, or double-click it with a clip selected. The pictures are drawn on your own footage.'],
  'tab:effects': ['Effects', 'Drag an effect onto a clip, or onto an empty track to affect everything below. Star your favourites to find them under Mine.'],
  'tab:looks': ['Filters', 'One-click colour looks and LUTs. Save your own grade with Tools, Save clip colour as a filter.'],
  'tab:shapes': ['Stickers', 'Animated stickers, pictures, emoji and shapes. Drag one onto the picture or the timeline.'],
  'tab:templates': ['Templates', 'Ready-made openers, lower thirds and endings. Double-click to add, then change the words.'],
  'tab:record': ['Record', 'Record the screen, a window, an area, the camera or your voice. Choose a card, then press Start recording.'],
  'side:ai': ['AI', 'Type or speak what you want ("cut the silences and add captions"). Mark part of the picture with Shift+M first to point at something. One Undo reverses the whole AI edit.'],
  'side:video': ['Video settings', 'Position, size, crop, masks, tracking and effects of the selected clip. The diamond buttons add keyframes.'],
  'side:audio': ['Audio settings', 'Volume, equalizer, noise and echo removal, voice filters and reverb for the selected clip.'],
  'side:speed': ['Speed', 'Constant speed, speed ramps, reverse and freeze frames.'],
  'side:animation': ['Animation', 'Keyframes for any setting, and ready-made in, out and loop moves.'],
  'side:color': ['Color', 'Exposure, white balance, curves, wheels, HSL and scopes. Compare with the original from the player.'],
  'side:text': ['Title settings', 'The words, font, colours, outline, background and animation of the selected title.'],
};
const seen = () => { try { return new Set(JSON.parse(localStorage.getItem(SEEN) || '[]')); } catch { return new Set(); } };
const mark = (k) => { const s = seen(); s.add(k); localStorage.setItem(SEEN, JSON.stringify([...s])); };
let open = null;

export function showHint(key, anchor, force = false) {
  const t = HINTS[key]; if (!t || (!force && (SELF || localStorage.getItem(OFF) === '1' || seen().has(key)))) return null;
  open?.remove(); const r = anchor?.getBoundingClientRect?.() || { left: innerWidth / 2 - 160, bottom: 120, top: 120, right: innerWidth / 2 };
  const close = () => { mark(key); b.remove(); if (open === b) open = null; };
  const b = h('div', { class: 'hint', role: 'dialog', 'aria-label': t[0] },
    h('div', { class: 'row' }, h('b', { class: 'grow' }, t[0]), h('button', { class: 'hx', 'aria-label': 'Close', onclick: close }, '×')),
    h('p', {}, t[1]),
    h('div', { class: 'row' }, h('button', { class: 'link', onclick: () => { localStorage.setItem(OFF, '1'); close(); } }, 'Hide all tips'), h('span', { class: 'grow' }), h('button', { class: 'btn hot', onclick: close }, 'Got it')));
  document.body.append(b); open = b;
  const w = b.offsetWidth, hh = b.offsetHeight, below = r.bottom + 10 + hh < innerHeight;
  b.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left)) + 'px'; b.style.top = (below ? r.bottom + 10 : Math.max(8, r.top - hh - 10)) + 'px'; b.classList.add(below ? 'down' : 'up');
  return b;
}

export function actions(app, ui, A) {
  if (!SELF) {
    document.addEventListener('click', (e) => { const el = e.target.closest?.('[data-tab],[data-s]'); if (!el) return; const key = el.dataset.tab ? 'tab:' + el.dataset.tab : 'side:' + el.dataset.s; setTimeout(() => showHint(key, el), 250); }, true);
    // The welcome tip, the first time the editor is shown.
    // The welcome tip, the first time the editor is shown (near the timeline); any tip closes when the editor goes away.
    const watch = new MutationObserver(() => { const ed = document.querySelector('.ed'); if (!ed && open) { open.remove(); open = null; } if (ed && !watch.welcomed) { watch.welcomed = true; setTimeout(() => showHint('editor', document.querySelector('.tl-zoom') || document.querySelector('.ed')), 900); } }); watch.observe(document.body, { childList: true, subtree: true });
  }
  return { tipsAgain: A('Show tips again', '', () => { localStorage.removeItem(SEEN); localStorage.removeItem(OFF); app.toast('Tips will show again as you open each panel'); showHint('editor', document.querySelector('.rail'), true); }) };
}
export const menus = { Help: ['tipsAgain'] };

export async function selftests({ test, ok, base, id, files, wait }) {
  await test('library Mine: favourites and recently used', async () => {
    base(); app.tab = 'effects'; localStorage.removeItem('vs.fav.effects'); localStorage.removeItem('vs.recent.effects'); app.emit('lib'); await wait(300);
    const card = document.querySelector('.lib .card'), star = card?.querySelector('.star'); ok(star, 'no star on cards'); star.click(); await wait(100);
    const fav = [...document.querySelectorAll('.lib button')].find((b) => b.textContent.startsWith('★ Favorites')); ok(fav && fav.textContent.endsWith('1'), 'favourites count ' + fav?.textContent);
    card.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); await wait(200); app.emit('lib'); await wait(200);
    const rec = [...document.querySelectorAll('.lib button')].find((b) => b.textContent.startsWith('Recently used')); ok(rec && rec.textContent.endsWith('1'), 'recent count ' + rec?.textContent);
    localStorage.removeItem('vs.fav.effects'); localStorage.removeItem('vs.recent.effects'); app.undo?.(); app.tab = 'media'; app.emit('lib');
  });
  await test('project cards get a picture of the first clip', async () => {
    base(); app.exec('add_clip', { mediaId: id(files.bars), start: 0 }); const f = await host.call('test:write', { name: 'thumbs.wvs', text: JSON.stringify(app.project) });
    const m = await host.call('project:thumbs', [f]); ok(/^data:image\/jpeg;base64,/.test(m[f] || ''), 'no picture ' + JSON.stringify(Object.keys(m)));
  });
  await test('keyboard shortcuts window shows the keyboard and categories', async () => {
    const m = app.ui.shortcuts(); await wait(100); const box = [...document.querySelectorAll('.shade')].pop();
    ok(box.querySelectorAll('.kkey').length > 60 && box.querySelector('.kkey.used'), 'no keyboard'); ok([...box.querySelectorAll('.kcats button')].some((b) => b.textContent.startsWith('Edit')), 'no categories');
    box.querySelector('.kkey.used').click(); ok(box.querySelector('.kinfo .kchip'), 'key details missing'); box.querySelector('header button')?.click(); box.remove();
  });

  await test('first-time tips show once and close with Got it', async () => {
    const was = localStorage.getItem(SEEN); localStorage.removeItem(SEEN);
    try {
      const b = showHint('tab:effects', document.querySelector('.rail') || document.body, true); ok(b && b.textContent.includes('Effects') && b.textContent.includes('Got it'), 'no tip');
      [...b.querySelectorAll('button')].find((x) => x.textContent === 'Got it').click(); ok(!document.body.contains(b), 'tip did not close'); ok(seen().has('tab:effects'), 'not remembered');
    } finally { if (was) localStorage.setItem(SEEN, was); else localStorage.removeItem(SEEN); }
  });
}
