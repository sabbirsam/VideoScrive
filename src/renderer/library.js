// Library panel: tabs along the top, categories on the left, cards on the right.
import { SHAPES, TEXT_TEMPLATES, createProject, newClip } from '../core/model.js';
import { renderStill } from './exporter.js';
import { EFFECTS, TRANSITIONS, LOOKS } from '../core/effects.js';
import { h, fill, icon, btn, nice, clock, menu, select, askText, confirmBox } from './ui.js';
import { mediaUrl } from './player.js';
import { preview, setPreviewFrames, previewSource } from './previews.js';
import { openSource } from './exchange.js';
import { TEMPLATES, SPLITS, applySplit } from './templates.js';

// Effect, filter and transition pictures show the real result on the user's own clip (the selected one, else the first picture or video), like a live preview.
const PREVIEW_TABS = ['effects', 'looks', 'transitions'];
export function previewClip(app) {
  const p = app.project, vis = (c) => ['video', 'image'].includes(p.media.find((m) => m.id === c.mediaId)?.kind);
  return p.clips.find((c) => app.sel?.has?.(c.id) && vis(c)) || p.clips.filter(vis).sort((a, b) => a.start - b.start)[0] || null;
}
let syncing = null;
export async function syncPreviews(app) {
  if (localStorage.getItem('previewOn') === 'sample') return setPreviewFrames('sample', null);
  const c = previewClip(app); if (!c) return setPreviewFrames('sample', null);
  const key = `${c.mediaId}:${c.in || 0}`; if (key === previewSource()) return false; if (syncing?.key === key) return syncing.run;
  const run = (async () => { try {
    const m = app.project.media.find((x) => x.id === c.mediaId), tp = createProject({ width: Math.round((m.width || app.project.width) / 2) * 2, height: Math.round((m.height || app.project.height) / 2) * 2, fps: 30 }), len = m.kind === 'image' ? 4 : Math.max(0.5, Math.min(c.duration, 8));
    tp.media = [m]; tp.clips.push(newClip(tp, { trackId: 't1', mediaId: m.id, start: 0, duration: len, in: c.in || 0 }));
    const blobs = [await renderStill(tp, len * 0.3, 416), await renderStill(tp, len * 0.8, 416)];
    return await setPreviewFrames(key, blobs);
  } catch (e) { console.warn('Preview frames failed: ' + e.message); return false; } finally { syncing = null; } })();
  syncing = { key, run }; return run;
}
export const TABS = { media: 'Media', stock: 'Stock Media', audio: 'Audio', text: 'Titles', transitions: 'Transitions', effects: 'Effects', looks: 'Filters', shapes: 'Stickers', templates: 'Templates', record: 'Record' };
const EMOJI = { Faces: '😀 😂 🤣 😍 😎 🤔 😱 😭 😡 🥳 😴 🤯', Hands: '👍 👎 👏 🙏 💪 👉 👈 👆 👇 ✌️ 👌 🤝', Symbols: '🔥 ⭐ ✨ 💯 ✅ ❌ ❗ ❓ ⚡ 📌 🔔 ❤️ 💔', Things: '🎉 🎵 🎬 📷 💡 💰 🚀 🏆 🛒 🌈 ☀️ 🌙 ❄️ 👀' };
const T_CAT = { 'Fade & Dissolve': ['dissolve', 'fade_black', 'fade_white', 'flash', 'luma_melt'], Wipes: ['wipe_left', 'wipe_right', 'wipe_up', 'wipe_down', 'wipe_diagonal', 'clock', 'blinds', 'stripes'], Slides: ['push_left', 'push_right', 'push_up', 'push_down', 'slide_over', 'reveal', 'doors', 'flip'], Zoom: ['zoom_in', 'zoom_out', 'spin'], Shapes: ['circle_open', 'circle_close', 'diamond', 'checker', 'random_blocks'], 'Speed Blur': ['whip', 'blur_mix'], 'Glitch & Burn': ['pixel_mix', 'glitch_cut', 'ripple_mix', 'burn', 'ink'] };
const TITLE_CAT = { Titles: ['plain_title', 'bold_impact', 'elegant', 'chapter', 'quote', 'youtube_bold', 'youtube_alert', 'minimal_clean', 'minimal_caps', 'sports_impact', 'sports_score', 'comic_boom', 'comic_shout'], Captions: ['subtitle', 'karaoke_caption', 'lower_third', 'caption_box', 'caption_yellow', 'caption_karaoke_bold'], Fun: ['neon', 'sticker', 'wave_fun', 'typewriter'], Credits: ['end_credits'], Cinematic: ['cinematic_epic', 'cinematic_serif', 'cinematic_gold', 'trailer_slam', 'elegant_serif', 'fashion_mag'], Social: ['social_pill', 'social_hook', 'social_pop_word', 'social_hashtag', 'social_story'], 'Lower Thirds': ['news_banner', 'news_ticker', 'lower_modern', 'lower_accent'], Retro: ['neon_cyan', 'neon_script', 'retro_sunset', 'retro_diner', 'pixel_8bit', 'pixel_game_over'], Handwritten: ['hand_note', 'hand_marker', 'hand_signature', 'hand_wedding', 'hand_summer'], Bangla: ['bangla_caption', 'bangla_title', 'bangla_karaoke', 'bangla_news'] };
const lookCat = (l) => ((l.saturation ?? 0) <= -0.5 ? 'Mono' : (l.temperature ?? 0) >= 0.1 ? 'Warm' : (l.temperature ?? 0) <= -0.1 ? 'Cool' : 'Basic');
const inGroup = (map, id) => Object.keys(map).find((k) => map[k].includes(id)) || 'More';
const BINS = { Video: (m) => m.kind === 'video', Audio: (m) => m.kind === 'audio', Images: (m) => m.kind === 'image', Recordings: (m) => /^rec-/.test(m.name), Unused: (m, p) => !p.clips.some((c) => c.mediaId === m.id) };

// Files you want at hand in every project. Only their paths are kept, on this PC.
const readShared = () => { try { return JSON.parse(localStorage.getItem('globalMedia') || '[]'); } catch { return []; } }, writeShared = (l) => localStorage.setItem('globalMedia', JSON.stringify(l)), GLOBAL = 'Global media';
const SORTS = { added: ['Newest last', () => 0], name: ['Name', (a, b) => a.name.localeCompare(b.name)], length: ['Length', (a, b) => (b.duration || 0) - (a.duration || 0)], kind: ['Type', (a, b) => a.kind.localeCompare(b.kind)] };
const thumbs = new Map(), thumb = (m) => { if (!thumbs.has(m.path)) thumbs.set(m.path, host.call('media:thumb', { file: m.path, t: m.duration / 4, h: 120 }).catch(() => null)); return thumbs.get(m.path); };
const cats = {}; let query = '', hits = [], hunting = false, voiceList;
const STOCK = [['Openverse music and sounds', 'openverse', 'audio'], ['Openverse photos', 'openverse', 'image'], ['Pexels videos', 'pexels', 'video'], ['Pexels photos', 'pexels', 'image'], ['Pixabay videos', 'pixabay', 'video'], ['Pixabay photos', 'pixabay', 'image']], stockFrom = { at: 0 };

export function buildLibrary(app, ui) {
  const rail = h('nav', { class: 'rail' }, Object.entries(TABS).map(([k, l]) => h('button', { 'data-tab': k, onclick: () => { app.tab = k; query = ''; search.value = ''; app.emit('lib'); } }, icon({ shapes: 'sticker', templates: 'templates' }[k] || k), l)));
  const search = h('input', { type: 'search', 'aria-label': 'Search', oninput: (e) => { query = e.target.value; if (app.tab !== 'stock') paint(); }, onkeydown: (e) => { if (e.key === 'Enter' && app.tab === 'stock') hunt(); } }), tree = h('div', { class: 'tree' }), list = h('div', { class: 'list' }), bar = h('div', { class: 'libbar' });
  async function hunt() { const [, source, kind] = STOCK[stockFrom.at], q = query.trim(); if (!q || hunting) return; hunting = true; hits = []; paint(); try { hits = await host.call('stock:search', { source, kind, q }); if (!hits.length) app.toast('Nothing was found. Try other words.'); } catch (e) { app.toast(e.message, true); } hunting = false; paint(); }
  function stockPaint() {
    fill(tree, STOCK.map(([l, s], i) => h('button', { class: i === stockFrom.at ? 'on' : '', onclick: () => { stockFrom.at = i; hits = []; paint(); hunt(); } }, l, s !== 'openverse' && !app.settings.stock?.[s] ? h('em', { title: 'Needs your own free key' }, 'key') : null)));
    const src = STOCK[stockFrom.at][1], need = src !== 'openverse' && !app.settings.stock?.[src]; search.placeholder = 'Search, then press Enter'; fill(bar, search, h('button', { class: 'btn', onclick: hunt }, 'Search'));
    fill(list, hunting ? h('div', { class: 'note' }, 'Searching') : need ? h('div', { class: 'note' }, h('p', {}, 'This site needs your own free key.'), h('button', { class: 'btn', onclick: ui.aiSettings }, 'Add a key')) : hits.length ? hits.map((r) => { const c = card('stock', r.id, r.title, r.thumb ? null : icon('audio'), () => addStock(app, r.id, app.player.time)), pic = c.querySelector('.pic'); if (r.thumb) pic.style.backgroundImage = `url("${r.thumb}")`; if (r.duration) pic.append(h('b', { class: 'len' }, clock(r.duration, 30, false))); c.title = r.credit; return c; }) : h('div', { class: 'note' }, 'Search free media. Openverse works without a key. Credits are kept for you under File, Stock media credits.'));
    rail.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.tab === app.tab));
  }
  const speech = { text: '', voice: '', rate: 0 };
  function tts() {
    const pick = h('select', { 'aria-label': 'Voice', onchange: (e) => { speech.voice = e.target.value; } }, h('option', { value: '' }, 'Default voice')); (voiceList ||= host.call('speech:voices').catch(() => [])).then((l) => pick.append(...l.map((v) => h('option', { value: v.name, selected: v.name === speech.voice }, `${v.name.replace(/^Microsoft | Desktop$/g, '')} (${v.language})`))));
    return h('div', { class: 'tts' }, h('textarea', { rows: 3, value: speech.text, placeholder: 'Type what the voice should say', 'aria-label': 'Text to speak', oninput: (e) => { speech.text = e.target.value; } }), h('div', { class: 'row' }, pick, h('select', { 'aria-label': 'Speed', onchange: (e) => { speech.rate = +e.target.value; } }, [[-4, 'Slow'], [0, 'Normal speed'], [3, 'Fast']].map(([v, l]) => h('option', { value: v, selected: v === speech.rate }, l))), h('button', { class: 'btn hot', onclick: () => app.runTool('text_to_speech', { text: speech.text, rate: speech.rate, ...(speech.voice && { voice: speech.voice }) }) }, 'Speak')));
  }
  const card = (kind, id, name, pic, add, open) => { const go = () => app.attempt(add || (() => app.applyTo(kind, id, [...app.sel]))); return h('div', { class: 'card', tabindex: '0', role: 'button', draggable: 'true', title: `${name}. Drag to the timeline, or double-click to add.`, ondragstart: (e) => { e.dataTransfer.setData('text/vs', `${kind}:${id}`); app.dragging = { kind, id, name }; const tip = h('div', { class: 'dragtip' }, name); document.body.append(tip); e.dataTransfer.setDragImage(tip, -12, -8); setTimeout(() => tip.remove()); }, ondragend: () => { app.dragging = null; app.timeline?.hideGhost(); }, ondblclick: () => (open ? open() : go()), onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); go(); } } }, h('div', { class: 'pic' }, pic, h('button', { class: 'add', title: 'Add', 'aria-label': 'Add ' + name, tabindex: '-1', onclick: (e) => { e.stopPropagation(); go(); }, ondblclick: (e) => e.stopPropagation() }, icon('plus'))), h('span', {}, name)); };
  // A file from Global media joins the project the first time it is used.
  const bring = async (m) => app.project.media.find((x) => x.path === m.path)?.id || (await app.importFiles([m.path]))[0].id;
  const sharedCard = (m) => { const add = async () => app.addMedia({ mediaId: await bring(m) }), c = card('shared', m.path, m.name, m.kind === 'audio' ? icon('audio') : null, add), pic = c.querySelector('.pic'); if (m.kind !== 'audio') thumb(m).then((u) => { if (u) pic.style.backgroundImage = `url("${u}")`; }); c.oncontextmenu = (e) => { e.preventDefault(); menu(e.clientX, e.clientY, [['Add to timeline', () => app.attempt(add)], ['Remove from Global media', () => { writeShared(readShared().filter((x) => x.path !== m.path)); paint(); }]]); }; return c; };
  const cardMenu = (m) => (e) => {
    e.preventDefault();
    if (!sel.has(m.id)) { sel.clear(); sel.add(m.id); anchor = m.id; markSel(); } // right-click selects the card, like other editors
    if (sel.size > 1) return multiMenu(e);
    const folders = [...new Set(app.project.media.map((x) => x.folder).filter(Boolean))], move = (folder) => app.run('update_media', { mediaIds: [m.id], folder });
    menu(e.clientX, e.clientY, [['Add to the end', () => app.attempt(() => app.addMedia({ mediaId: m.id }))], ['Insert at the playhead', () => app.attempt(() => app.addMedia({ mediaId: m.id, start: app.player.time, insert: true }))], ['Watch and choose a part', () => openSource(app, m)], null, ['Rename', async () => { const name = await askText('Rename file in this project', 'Name', m.name); if (name) app.run('update_media', { mediaIds: [m.id], name }); }], ['Move to folder', [...folders.map((f) => [f, () => move(f)]), ['New folder', async () => { const f = await askText('New folder', 'Name'); if (f) move(f); }], ...(m.folder ? [['Out of its folder', () => move('')]] : [])]], ['Add to Global media', () => { writeShared([...readShared().filter((x) => x.path !== m.path), { path: m.path, name: m.name, kind: m.kind, duration: m.duration, width: m.width }]); paint(); app.toast('Now in Global media for every project'); }], ['Show the file in its folder', () => host.call('shell:show', m.path)], null, ['Remove from project', () => app.run('remove_media', { mediaIds: [m.id] })]]);
  };
  // Sound effects and music from the content packs: click the picture to listen, double-click or + to add at the playhead.
  let hearing;
  const soundCard = (k, x) => { const c = card('sound', `${k}:${x.id}`, x.name, icon(k === 'music' ? 'audio' : 'mic'), () => app.runTool('add_sound', { name: x.id, kind: k, start: app.player.time })); c.title = `${x.name}. Click to listen, double-click to add.`; c.querySelector('.pic').onclick = () => { if (hearing?.id === x.id) { hearing.a.pause(); hearing = null; return; } hearing?.a.pause(); hearing = { id: x.id, a: new Audio(mediaUrl(x.file)) }; hearing.a.play().catch(() => {}); }; return c; };
  const importTile = () => h('button', { class: 'card tile', onclick: ui.importMedia }, h('div', { class: 'pic' }, icon('plus')), h('span', {}, 'Import media'));
  const mediaCard = (m) => { const c = card('media', m.id, m.name, m.kind === 'audio' ? icon('audio') : null, () => app.addMedia({ mediaId: m.id }), () => openSource(app, m)), pic = c.querySelector('.pic'); if (m.kind === 'image') pic.style.backgroundImage = `url("${mediaUrl(m.path)}")`; else if (m.kind === 'video') thumb(m).then((u) => { if (u) pic.style.backgroundImage = `url("${u}")`; }); if (m.duration && m.kind !== 'image') pic.append(h('b', { class: 'len' }, clock(m.duration, 30, false))); if (app.project.clips.some((k) => k.mediaId === m.id)) pic.append(h('b', { class: 'used', title: 'Used in the timeline' }, '✓')); c.dataset.media = m.id; c.oncontextmenu = cardMenu(m); c.addEventListener('dragstart', (e) => { if (sel.has(m.id) && sel.size > 1) { const ids = ordered(); e.dataTransfer.setData('text/vs', 'media:' + ids.join(',')); if (app.dragging) app.dragging.name = ids.length + ' files'; } else { sel.clear(); sel.add(m.id); anchor = m.id; markSel(); } }); return c; };
  // Every entry is [category, name to search, card builder].
  const mineOf = (kind, k) => (String(k).startsWith('my_') ? (app.content?.[kind] || []).find((x) => x.id === k) : null);
  // Favourites and recently used items, per library tab, kept on this PC.
  const mineSet = (k) => new Set(mineList(k)), mineList = (k) => { try { return JSON.parse(localStorage.getItem(`vs.${k}.${app.tab}`) || '[]'); } catch { return []; } };
  const mineSave = (k, l) => localStorage.setItem(`vs.${k}.${app.tab}`, JSON.stringify(l.slice(0, k === 'recent' ? 40 : 500)));
  const decorate = (el, key, favs) => {
    const on = favs.has(key), star = h('button', { class: 'star' + (on ? ' on' : ''), title: on ? 'Remove from favourites' : 'Add to favourites', 'aria-label': 'Favourite ' + key, tabindex: '-1', onclick: (ev) => { ev.stopPropagation(); const l = mineList('fav'), i = l.indexOf(key); if (i >= 0) l.splice(i, 1); else l.unshift(key); mineSave('fav', l); star.classList.toggle('on', i < 0); paint(); }, ondblclick: (ev) => ev.stopPropagation() }, '★');
    el.querySelector('.pic')?.append(star);
    const used = () => { const l = mineList('recent').filter((x) => x !== key); l.unshift(key); mineSave('recent', l); };
    el.addEventListener('dblclick', used); el.addEventListener('dragstart', used); el.querySelector('.add')?.addEventListener('click', used);
  };
  const entries = () => {
    const p = app.project;
    switch (app.tab) {
      case 'media': return [...p.media].sort(SORTS[sort][1]).map((m) => [[...Object.keys(BINS).filter((b) => BINS[b](m, p)), ...(m.folder ? ['/' + m.folder] : [])], m.name, () => mediaCard(m)]);
      case 'audio': return [...p.media.filter((m) => m.kind === 'audio').map((m) => ['Project audio', m.name, () => mediaCard(m)]), ...[['sounds', 'Sound effects'], ['music', 'Music']].flatMap(([k, label]) => (app.content?.[k] || []).map((x) => [label, x.name + ' ' + x.folder, () => soundCard(k, x)]))];
      case 'text': return Object.entries(TEXT_TEMPLATES).map(([k, t]) => [mineOf('titles', k) ? mineOf('titles', k).category || 'My titles' : inGroup(TITLE_CAT, k), mineOf('titles', k)?.name || nice(k), () => card('text', k, mineOf('titles', k)?.name || nice(k), h('b', { style: `font-family:"${t.font || 'Segoe UI'}";color:${t.color || '#fff'};${t.background ? `background:${t.background};` : ''}${t.strokeWidth ? `-webkit-text-stroke:1px ${t.stroke || '#000'};` : ''}padding:2px 10px;border-radius:4px;font-size:22px;${t.italic ? 'font-style:italic;' : ''}font-weight:${t.bold === false ? 400 : 700}` }, 'Your text'), () => app.exec('add_text', { content: 'Your text', start: app.player.time, template: k }))]);
      case 'transitions': return TRANSITIONS.map((t) => [t.pack ? t.cat : inGroup(T_CAT, t.id), t.name, () => card('transition', t.id, t.name, preview('transition', t.id))]);
      case 'effects': return EFFECTS.map((e) => [e.cat, e.name, () => card('effect', e.id, e.name, preview('effect', e.id))]);
      case 'looks': return [...Object.entries(LOOKS).filter(([k]) => k !== 'none').map(([k, l]) => { const f = mineOf('filters', k), n = f?.name || nice(k); return [f ? f.category : lookCat(l), n, () => card('look', k, n, preview('look', k, l))]; }), ...(app.content?.luts || []).map((l) => ['LUTs', l.name, () => card('lut', l.id, l.name, preview('lut', l.id, l))])];
      case 'shapes': return [...(app.stickerEntries?.(card) || []), ...(app.content?.images || []).map((x) => ['Pictures', x.name, () => { const c = card('image', x.id, x.name, h('img', { alt: '', src: mediaUrl(x.file), style: 'position:absolute;inset:0;width:100%;height:100%;object-fit:contain' }), () => app.attempt(async () => { const r = await app.runTool('import_media', { paths: [x.file] }); await app.runTool('add_clip', { mediaId: r.imported[0].id, start: app.player.time, duration: 5 }); })); c.title = x.name + '. Double-click to add it at the playhead.'; return c; }]), ...Object.entries(EMOJI).flatMap(([cat, s]) => s.split(' ').map((k) => [cat, cat, () => card('emoji', k, k, h('i', { class: 'emo' }, k), () => app.exec('add_shape', { emoji: k, start: app.player.time }))])), ...SHAPES.map((k) => ['Shapes', nice(k), () => card('shape', k, nice(k), preview('template', 'shape_' + k, { at: 0.5, run: (ex) => ex('add_shape', { shape: k, start: 0, w: 0.32, h: 0.5 }) }), () => app.exec('add_shape', { shape: k, start: app.player.time }))])];
      default: return [...TEMPLATES.map((t) => [t.cat, t.name, () => card('template', t.id, t.name, preview('template', t.id, t), () => addTemplate(app, t.id, app.player.time))]), ...Object.entries(SPLITS).map(([k, cells]) => ['Split screen', nice(k), () => { const c = card('split', k, nice(k), h('div', { class: 'cells' }, cells.map(([x, y, w, hh], i) => h('i', { style: `left:${(x - w / 2) * 100}%;top:${(y - hh / 2) * 100}%;width:${w * 100}%;height:${hh * 100}%` }, String(i + 1)))), () => applySplit(app, k)); c.draggable = false; c.title = `Select ${cells.length} clips on the timeline, then double-click.`; return c; }])];
    }
  };
  let sort = SORTS[localStorage.getItem('librarySort')] ? localStorage.getItem('librarySort') : 'added'; const wide = (v) => { list.style.setProperty('--card', v + 'px'); }; wide(localStorage.getItem('cardSize') || 118);
  const EXTRA = {
    media: () => [h('button', { class: 'btn', onclick: ui.importMedia }, icon('plus'), 'Import'), h('button', { class: 'btn', onclick: (e) => { const b = e.currentTarget.getBoundingClientRect(); menu(b.left, b.bottom + 4, [['Voiceover', () => ui.record('voice')], ['Camera', () => ui.record('camera')], ['Screen and microphone', () => ui.record('screen')], ['Screen, camera and microphone together', () => ui.record('studio')], ['Screen recorder (all options)…', () => app.actions.screenRecorder?.run()], null, ['Open recordings folder', () => host.call('shell:recordings')]]); } }, icon('record'), 'Record')],
    audio: () => [h('button', { class: 'btn', onclick: ui.importMedia }, icon('plus'), 'Import'), h('button', { class: 'btn', onclick: () => ui.record('voice') }, icon('mic'), 'Record'), packBtn()],
    transitions: () => [packBtn(), previewPick()], looks: () => [packBtn(), previewPick()], effects: () => [packBtn(), previewPick()], text: () => [packBtn()], shapes: () => [packBtn()],
  };
  const previewPick = () => h('div', { title: 'What the pictures show' }, select([['mine', 'On my video'], ['sample', 'On sample']], localStorage.getItem('previewOn') || 'mine', (v) => { localStorage.setItem('previewOn', v); syncPreviews(app).then((ch) => ch && paint()); }));
  // Opens the user's own content folder; new files show after Refresh.
  const packBtn = () => h('button', { class: 'btn', title: 'Effect packs: import, export, and your own effects, filters, titles, stickers, transitions, LUTs, fonts and sounds', onclick: (e) => { const b = e.currentTarget.getBoundingClientRect(); menu(b.left, b.bottom + 4, [['Import effect pack…', () => app.actions.importPack?.run()], ['Export effect pack…', () => app.actions.exportPack?.run()], ['Manage packs…', () => app.actions.managePacks?.run()], null, ['Open my content folder', () => host.call('content:open')], ['Refresh content', () => app.attempt(async () => { const { loadContent } = await import('./content.js'); await loadContent(app, { fresh: true }); paint(); app.toast('Content refreshed'); })]]); } }, icon('plus'), 'Packs');
  // The Record tab: the recorder settings, open in place. The camera and microphone are let go when the tab is left.
  // ---- Selecting project media like other editors: click, Ctrl+click, Shift+click, drag a box over the cards,
  // Ctrl+A, Esc, Delete. Right-click and dragging to the timeline act on every selected file.
  const sel = app.libSel || (app.libSel = new Set()); let anchor = null;
  const cards = () => [...list.querySelectorAll('.card[data-media]')];
  const markSel = () => { for (const c of cards()) { const on = sel.has(c.dataset.media); c.classList.toggle('sel', on); c.setAttribute('aria-selected', String(on)); } };
  const ordered = () => cards().map((c) => c.dataset.media).filter((id) => sel.has(id));
  const pickCard = (id, e) => {
    if (e.shiftKey && anchor) { const ids = cards().map((c) => c.dataset.media), a = ids.indexOf(anchor), b = ids.indexOf(id); if (!(e.ctrlKey || e.metaKey)) sel.clear(); if (a >= 0 && b >= 0) for (let i = Math.min(a, b); i <= Math.max(a, b); i++) sel.add(ids[i]); }
    else if (e.ctrlKey || e.metaKey) { if (sel.has(id)) sel.delete(id); else sel.add(id); anchor = id; }
    else { sel.clear(); sel.add(id); anchor = id; }
    markSel();
  };
  const removeSelected = async () => {
    const ids = ordered(); if (!ids.length) return;
    const used = new Set(app.project.clips.map((c) => c.mediaId)), free = ids.filter((id) => !used.has(id)), busy = ids.length - free.length;
    if (!free.length) return app.toast(busy === 1 ? 'That file is used on the timeline, so it stays.' : 'Those files are used on the timeline, so they stay.', true);
    const ok = await confirmBox('Remove from project', `Remove ${free.length} file${free.length > 1 ? 's' : ''} from this project?${busy ? ` ${busy} used on the timeline will stay.` : ''} Nothing on your disk is deleted.`, [['no', 'Cancel'], ['yes', 'Remove', 'hot']]);
    if (ok !== 'yes') return; app.run('remove_media', { mediaIds: free }); free.forEach((id) => sel.delete(id));
  };
  const multiMenu = (e) => {
    const ids = ordered(), n = ids.length, folders = [...new Set(app.project.media.map((x) => x.folder).filter(Boolean))], move = (folder) => app.run('update_media', { mediaIds: ids, folder });
    const addAll = (at) => app.attempt(async () => { let t = at; for (const id of ids) { const r = await app.addMedia({ mediaId: id, ...(t != null && { start: t, insert: true }) }); if (t != null) t += (app.project.clips.find((c) => c.id === (r?.id || r?.clipId))?.duration || 0); } });
    menu(e.clientX, e.clientY, [[`Add ${n} files to the end`, () => addAll(null)], [`Insert ${n} files at the playhead`, () => addAll(app.player.time)], null,
      ['Move to folder', [...folders.map((f) => [f, () => move(f)]), ['New folder', async () => { const f = await askText('New folder', 'Name'); if (f) move(f); }], ['Out of their folder', () => move('')]]],
      ['Add to Global media', () => { const pick = app.project.media.filter((m) => ids.includes(m.id)); writeShared([...readShared().filter((x) => !pick.some((m) => m.path === x.path)), ...pick.map((m) => ({ path: m.path, name: m.name, kind: m.kind, duration: m.duration, width: m.width }))]); paint(); app.toast(`${n} files are now in Global media`); }],
      null, [`Remove ${n} files from project`, removeSelected]]);
  };
  list.tabIndex = -1;
  list.addEventListener('click', (e) => { if (app.tab !== 'media') return; const c = e.target.closest('.card[data-media]'); if (c && !e.target.closest('.add, .star')) pickCard(c.dataset.media, e); });
  // A box drawn from an empty spot selects every card it touches (Ctrl or Shift adds to the selection).
  list.addEventListener('pointerdown', (e) => {
    if (app.tab !== 'media' || e.button !== 0 || e.target.closest('.card, button, input, select, a')) return;
    list.focus({ preventScroll: true }); e.preventDefault();
    const x0 = e.clientX, y0 = e.clientY, sy0 = list.scrollTop, base = e.ctrlKey || e.metaKey || e.shiftKey ? new Set(sel) : new Set(); let box = null, moved = false, last = e;
    const draw = (ev) => {
      last = ev; if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 4) return; moved = true;
      if (!box) { box = h('div', { class: 'lib-box' }); document.body.append(box); }
      const lr = list.getBoundingClientRect(), dy = list.scrollTop - sy0, top0 = y0 - dy;
      const l = Math.max(lr.left, Math.min(x0, ev.clientX)), r = Math.min(lr.right, Math.max(x0, ev.clientX)), t = Math.max(lr.top, Math.min(top0, ev.clientY)), b = Math.min(lr.bottom, Math.max(top0, ev.clientY));
      Object.assign(box.style, { left: l + 'px', top: t + 'px', width: Math.max(0, r - l) + 'px', height: Math.max(0, b - t) + 'px' });
      const T = Math.min(top0, ev.clientY), B = Math.max(top0, ev.clientY), L = Math.min(x0, ev.clientX), Rr = Math.max(x0, ev.clientX);
      sel.clear(); base.forEach((i) => sel.add(i)); for (const c of cards()) { const q = c.getBoundingClientRect(); if (q.left < Rr && q.right > L && q.top < B && q.bottom > T) sel.add(c.dataset.media); } markSel();
    };
    const tick = setInterval(() => { if (!moved) return; const lr = list.getBoundingClientRect(); if (last.clientY > lr.bottom - 24) { list.scrollTop += 14; draw(last); } else if (last.clientY < lr.top + 24) { list.scrollTop -= 14; draw(last); } }, 30);
    const up = () => { clearInterval(tick); removeEventListener('pointermove', draw); removeEventListener('pointerup', up); box?.remove(); if (!moved && !base.size) { sel.clear(); markSel(); } };
    addEventListener('pointermove', draw); addEventListener('pointerup', up);
  });
  list.addEventListener('keydown', (e) => {
    if (app.tab !== 'media' || e.target.closest('input, textarea, select')) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') { e.preventDefault(); e.stopPropagation(); cards().forEach((c) => sel.add(c.dataset.media)); markSel(); }
    else if (e.key === 'Escape' && sel.size) { e.stopPropagation(); sel.clear(); markSel(); }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && sel.size) { e.preventDefault(); e.stopPropagation(); removeSelected(); }
  });
  app.selectMedia = (ids) => { sel.clear(); ids.forEach((i) => sel.add(i)); markSel(); }; // for tests and tools
  let recPanel = null; const lib = h('section', { class: 'lib' }, tree, h('div', { class: 'shelf' }, bar, list));
  const marks = () => rail.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.tab === app.tab));
  function recordPaint() {
    marks(); if (recPanel) return; const mine = (recPanel = { stop() {} }); lib.classList.add('norail'); fill(tree);
    fill(bar, h('b', { class: 'grow' }, 'Record'), h('button', { class: 'btn', onclick: () => host.call('shell:recordings') }, icon('folder'), 'Open recordings folder')); fill(list, h('div', { class: 'note' }, 'Finding screens…'));
    app.attempt(async () => { const { recorderPanel } = await import('./feat-recorder.js'), p = await recorderPanel(app, {}, { tab: true }); if (recPanel !== mine) return p.stop(); mine.stop = p.stop; fill(list, p.body); await p.start(); if (recPanel !== mine) p.stop(); });
  }
  const TOOLS = ['speech', 'denoise', 'silence', 'detach', 'level', 'beats'];
  function paint(seek) {
    if (seek) { cats.media = null; query = ''; search.value = ''; }
    if (app.tab === 'record') return recordPaint();
    if (recPanel) { recPanel.stop(); recPanel = null; lib.classList.remove('norail'); }
    if (app.tab === 'stock') return stockPaint();
    if (PREVIEW_TABS.includes(app.tab)) syncPreviews(app).then((ch) => { if (ch && PREVIEW_TABS.includes(app.tab)) paint(); });
    const all = entries(), folders = app.tab === 'media' ? [...new Set(app.project.media.map((m) => m.folder).filter(Boolean))].sort().map((f) => '/' + f) : [], names = app.tab === 'media' ? [...folders, ...Object.keys(BINS), GLOBAL] : [...new Set(all.flatMap((e) => e[0]))], q = query.trim().toLowerCase(); let cat = cats[app.tab];
    // Mine: favourites (the star on each card), recently used, and your own items (made in VideoScrive or from packs).
    const mineOn = app.tab !== 'media' && app.tab !== 'stock', favs = mineSet('fav'), recent = mineList('recent'), MINE = mineOn ? ['★ Favorites', 'Recently used', 'Custom'] : [];
    const isMine = (e, c) => (c === '★ Favorites' ? favs.has(e[1]) : c === 'Recently used' ? recent.includes(e[1]) : [].concat(e[0]).some((x) => /^(My |Pictures$|LUTs$|Animated$)/.test(x)));
    if (cat && !names.includes(cat) && !MINE.includes(cat)) cat = null;
    const pick = (label, v, sub) => h('button', { class: (cat || null) === v ? 'on' : '', onclick: () => { cats[app.tab] = v; paint(); list.scrollTop = 0; } }, label, sub != null ? h('em', {}, String(sub)) : null), has = (e, c) => (MINE.includes(c) ? isMine(e, c) : Array.isArray(e[0]) ? e[0].includes(c) : e[0] === c);
    fill(tree, pick(app.tab === 'media' ? 'Project media' : 'All ' + TABS[app.tab].toLowerCase(), null, all.length), MINE.length ? [h('h4', {}, 'Mine'), MINE.map((m) => pick(m, m, all.filter((e) => isMine(e, m)).length)), h('h4', {}, TABS[app.tab])] : null, folders.length ? [h('h4', {}, 'Folders'), folders.map((c) => pick(c.slice(1), c, all.filter((e) => has(e, c)).length))] : null, app.tab === 'media' ? h('h4', {}, 'Smart bins') : null, names.filter((c) => !folders.includes(c) && c !== GLOBAL).map((c) => pick(c, c, all.filter((e) => has(e, c)).length)), app.tab === 'media' ? [h('h4', {}, 'Every project'), pick(GLOBAL, GLOBAL, readShared().length)] : null);
    search.placeholder = 'Search ' + TABS[app.tab].toLowerCase(); fill(bar, EXTRA[app.tab]?.(), search, app.tab === 'media' ? h('div', { title: 'Sort' }, select(Object.entries(SORTS).map(([k, [l]]) => [k, l]), sort, (v) => { sort = v; localStorage.setItem('librarySort', v); paint(); })) : null, h('input', { type: 'range', class: 'csize', min: 80, max: 240, value: parseInt(list.style.getPropertyValue('--card'), 10), title: 'Picture size', 'aria-label': 'Picture size', oninput: (e) => { wide(e.target.value); localStorage.setItem('cardSize', e.target.value); } }));
    if (cat === GLOBAL) { const l = readShared().filter((m) => !q || m.name.toLowerCase().includes(q)); fill(list, h('h3', {}, GLOBAL), l.length ? l.map(sharedCard) : h('div', { class: 'note' }, 'Right-click a file in your project and choose Add to Global media to keep it here for every project.')); return; }
    const shown = all.filter((e) => (!cat || has(e, cat)) && (!q || (e[1] + ' ' + e[0]).toLowerCase().includes(q))), out = [], top = list.scrollTop;
    if (cat === 'Recently used') shown.sort((x, y) => recent.indexOf(x[1]) - recent.indexOf(y[1]));
    const make = (e) => { const el = e[2](); if (mineOn && el?.classList?.contains('card')) decorate(el, e[1], favs); return el; };
    if (MINE.includes(cat) && !shown.length) out.push(h('div', { class: 'note' }, cat === '★ Favorites' ? 'Click the star on any item to keep it here.' : cat === 'Recently used' ? 'Items you add show here.' : 'Your own effects, filters, titles, pictures and pack items show here. Make them with AI or import a pack (Packs button).'));
    if (cat || q || ['media', 'audio'].includes(app.tab)) { if (cat) out.push(h('h3', {}, cat.replace(/^\//, ''))); out.push(shown.map(make)); } else for (const c of names) out.push(h('h3', {}, c), shown.filter((e) => has(e, c)).map(make));
    if (app.tab === 'audio') out.push(h('h3', {}, 'Text to speech'), tts(), h('h3', {}, 'Tools for the selected clip'), h('div', { class: 'toolrow' }, TOOLS.map((k) => h('button', { class: 'btn', onclick: () => (app.actions[k].on() ? app.actions[k].run() : app.toast('Select a clip that has sound first', true)) }, app.actions[k].label))));
    if (!shown.length) out.unshift(h('div', { class: 'note' }, q ? 'Nothing matches your search.' : app.tab === 'media' ? 'Import files, or drop them here or on the timeline.' : 'Nothing here yet.'));
    if (app.tab === 'media' && !q) out.push(importTile());
    fill(list, out); list.scrollTop = top; if (app.tab === 'media') { const ids = new Set(app.project.media.map((m) => m.id)); [...sel].forEach((i) => { if (!ids.has(i)) sel.delete(i); }); markSel(); } if (seek) { const c = list.querySelector(`[data-media="${seek}"]`); c?.scrollIntoView({ block: 'center' }); c?.focus(); } rail.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.tab === app.tab));
  }
  return { rail, panel: lib, paint };
}
export async function addStock(app, id, start) { const media = await app.busy('Downloading', (p) => { app.on.job = (j) => p(j.x); return host.call('stock:get', id); }); return app.group(() => { const { mediaId } = app.exec('add_media', { media }); return app.exec('add_clip', { mediaId, start }); }); }
export function addTemplate(app, id, t) { const spec = TEMPLATES.find((x) => x.id === id); return app.group(() => { const before = new Set(app.project.clips.map((c) => c.id)); spec.run((n, a) => app.exec(n, a), t); app.select(app.project.clips.filter((c) => !before.has(c.id)).map((c) => c.id)); return { added: id }; }); }
