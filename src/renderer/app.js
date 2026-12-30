import { markNotes, focusNote } from './feat-marks.js';
import { loadContent, SYSTEM_FONTS } from './content.js';
import { createProject, checkProject, projectDuration, endOf, find, valueAt, previousClip, nextClip, emptyColumns } from '../core/model.js';
import { History } from '../core/commands.js';
import { Player } from './player.js';
import { Timeline } from './timeline.js';
import { exportVideo, onlyRange } from './exporter.js';
import { callTool, MADE_FOR, hideBoxAt, mergeBoxKeys, BOX_KEYS } from './tools.js';
import { Agent, Voice, quickCommand } from './agent.js';
import { makeActions, menuItems, combo, MENUS, CLIP_MENU } from './actions.js';
import { shortcutsDialog } from './keys-dialog.js';
import { buildLibrary, addTemplate, addStock } from './library.js';
import { scopes } from './exchange.js';
import { paintProps, tabsFor, setSub } from './properties.js';
import { connectAI, connectBox, mcpDialog } from './mcp.js';
import { textBox } from './draw.js';
import { live, h, fill, askText, slider, icon, btn, select, nice, field, modal, confirmBox, menu, clock } from './ui.js';

const $ = (s, r = document) => r.querySelector(s), root = $('#app');
const app = {
  history: new History(createProject()), sel: new Set(), file: null, saved: null, tab: 'media', side: 'video', settings: {}, chat: [], on: {},
  get project() { return this.history.project; },
  emit(k, v) { this.on[k]?.(v); },
  // exec throws on failure. run shows the problem instead.
  exec(name, args) { const r = this.history.run(name, args); this.changed(); return r; },
  run(name, args) { return this.attempt(() => this.exec(name, args)); },
  attempt(fn) { try { const r = fn(); if (r?.catch) return r.catch((e) => this.toast(e.message, true)); return r; } catch (e) { this.toast(e.message, true); return null; } },
  group(fn) { if (this.history.group) return fn(); this.history.begin(); try { return fn(); } finally { this.history.end(); } },
  changed() { const ids = new Set(this.project.clips.map((c) => c.id)); for (const s of this.sel) if (!ids.has(s)) this.sel.delete(s); if (this.tsel && !this.project.clips.find((c) => c.id === this.tsel.id)?.[this.tsel.side === 'end' ? 'transitionOut' : 'transition']) this.tsel = null; this.player.invalidate(); if (!this.queued) { this.queued = true; queueMicrotask(() => { this.queued = false; this.emit('project'); }); } clearTimeout(this.auto); this.auto = setTimeout(() => host.call('project:autosave', { project: this.project, file: this.file }).catch((e) => this.toast('Autosave failed: ' + e.message, true)), 1500); },
  // Dragging or typing: the picture follows at once, and all of it is one undo step. key names the gesture.
  live(key, fn) { try { return this.history.live(key, fn); } finally { this.changed(); } },
  undo() { const r = this.history.undo(); if (r) this.changed(); return r; }, redo() { const r = this.history.redo(); if (r) this.changed(); return r; },
  select(ids, exact) { const was = [...this.sel].join(), c = this.project.clips, g = new Set(exact ? [] : c.filter((x) => x.group && ids.includes(x.id) && !this.unlinked).map((x) => x.group)); this.sel = new Set([...ids, ...c.filter((x) => g.has(x.group)).map((x) => x.id)]); this.tsel = null;
    // A newly picked title opens the place where its words and look are changed.
    if ([...this.sel].join() !== was && this.sel.size === 1 && this.side !== 'ai' && c.find((x) => this.sel.has(x.id))?.type === 'text') this.side = 'text';
    this.emit('project');
  },
  selectTransition(id, side = 'start') { this.sel = new Set(); this.tsel = { id, side }; if (this.side !== 'ai') this.side = 'transition'; this.emit('project'); },
  // Deletes what is selected: a transition, or clips. With the magnet on, the parts after the gap move up.
  remove() {
    if (this.tsel) { const { id, side } = this.tsel; return this.run('set_transition', { clipId: id, side, transition: 'none' }); }
    const r = this.run('delete_clips', { clipIds: [...this.sel], magnet: !!this.ripple }), end = projectDuration(this.project); if (this.player.time > end) this.player.seek(end); return r;
  },
  // Moves one end of a clip. Linked clips that share that end follow.
  trim(id, edge, time, ripple) {
    const p = this.project, c = p.clips.find((x) => x.id === id), at = (x) => (edge === 'start' ? x.start : endOf(x)), l = [c, ...p.clips.filter((x) => x !== c && !this.unlinked && c.group && x.group === c.group && Math.abs(at(x) - at(c)) < 0.02 && !p.tracks.find((k) => k.id === x.trackId).locked)];
    return this.attempt(() => this.group(() => l.map((x) => this.exec('trim_clip', { clipId: x.id, [edge]: time, ripple: !!ripple }))[0]));
  },
  // Titles and shapes: bring the picture to the clip, so it can be seen. clear also goes past its entrance.
  showClip(id, clear) {
    const c = this.project.clips.find((x) => x.id === id); if (!c || !['text', 'shape'].includes(c.type) || this.player.playing) return;
    const t = this.player.time, intro = c.text && c.text.animIn !== 'none' ? Math.min(c.text.animDuration, c.duration / 2) + 0.05 : c.fadeIn || 0, out = c.text && c.text.animOut !== 'none' ? Math.min(c.text.animDuration, c.duration / 2) : c.fadeOut || 0;
    if (t < c.start || t >= endOf(c) || (clear && (t < c.start + intro || t > endOf(c) - out))) this.player.seek(c.start + Math.min(intro, c.duration / 2));
  },
  // Puts a transition over a cut (half before it, half after it) or on the free end of a clip. It takes the place of the one that was there.
  addTransition(type, id, side = 'start') {
    const p = this.project, c = p.clips.find((x) => x.id === id), prev = side === 'start' && previousClip(p, c), old = side === 'end' ? c.transitionOut : c.transition, duration = old?.duration || Math.min(1, c.duration, prev ? prev.duration : 1);
    const r = this.exec('set_transition', { clipId: id, side, transition: type, duration, ...(prev && { lead: old ? Math.min(old.lead || 0, duration) : duration / 2 }) }); this.selectTransition(id, side);
    if (!this.player.playing) this.player.seek(side === 'end' ? endOf(c) - duration / 2 : prev ? c.start - (old ? old.lead || 0 : duration / 2) + duration / 2 : c.start + duration / 2); return r;
  },
  // Clips a cut at this time would split: the clicked clip (with the clips linked to it), else the selected ones, else all of them.
  cuttable(t, id) { const p = this.project, e = 0.5 / p.fps, locked = new Set(p.tracks.filter((k) => k.locked).map((k) => k.id)), l = p.clips.filter((c) => !locked.has(c.trackId) && t > c.start + e && t < c.start + c.duration - e); if (id === '*') return l; if (id) { const g = !this.unlinked && l.find((c) => c.id === id)?.group; return l.filter((c) => c.id === id || (g && c.group === g)); } const s = l.filter((c) => this.sel.has(c.id)); return s.length ? s : l; },
  cutAt(t, id) { const l = this.cuttable(t, id); if (!l.length) return this.toast('Nothing to cut here', true); const had = new Set(this.project.clips.map((c) => c.id)), r = this.run('split_clip', { time: t, clipIds: l.map((c) => c.id) });
    // The right side is selected, so Delete can follow the cut at once.
    if (r) this.select(this.project.clips.filter((c) => !had.has(c.id)).map((c) => c.id), true); return r; },
  // The timeline switches: magnet (ripple), snap and link. They are remembered on this PC.
  setMode(k) {
    const on = k === 'ripple' ? (this.ripple = !this.ripple) : k === 'snap' ? (this.timeline.snap = !this.timeline.snap) : !(this.unlinked = !this.unlinked); localStorage.setItem(k === 'ripple' ? 'magnet' : k, on ? '1' : '0'); this.timeline.showModes(); const gaps = k === 'ripple' && on && emptyColumns(this.project).length; if (gaps) this.run('close_gaps', {});
    this.toast({ ripple: on ? 'Auto magnet on: ' + (gaps ? 'the empty gaps are closed' : 'deleting a part joins the rest together') : 'Auto magnet off: deleting a part leaves the gap', snap: on ? 'Snapping on' : 'Snapping off', link: on ? 'Linked clips move and cut together' : 'Linked clips can be edited one by one' }[k]);
  },
  // action: { label, run } adds a button (for example Show in folder) and keeps the message up longer.
  toast(t, bad, action) { const e = h('div', { class: 'toast' + (bad ? ' bad' : '') + (action ? ' act' : ''), role: 'status' }, h('span', { class: 'tmsg' }, t), action ? h('button', { class: 'btn', onclick: () => { e.remove(); action.run(); } }, action.label) : null, h('button', { class: 'tx', title: 'Close', 'aria-label': 'Close', onclick: () => e.remove() }, icon('close'))); $('#toasts').append(e); setTimeout(() => e.remove(), bad ? 7000 : action ? 9000 : 3000); },
  // After a recording: say what was saved and where it went, offer the file in Explorer and show it in Media.
  recorded(media, clip, what) {
    const tr = clip && app.project.tracks.find((t) => t.id === clip.trackId), where = clip ? ` and put on ${tr?.name || 'the timeline'} at ${clock(clip.start, app.project.fps, false)}` : ' in Media';
    app.toast(`${what} saved${where}: ${media.name}`, false, { label: 'Show in folder', run: () => host.call('shell:show', media.path) });
    app.ui?.locate?.(media.id);
  },
  async busy(label, fn) {
    const job = { cancelled: false }, bar = h('progress', { max: 1, value: 0 }), note = h('span', { class: 'dim' }), box = h('div', { class: 'busy' }, h('div', { class: 'row' }, h('b', { class: 'grow' }, label), note, btn('close', 'Stop', () => { job.cancelled = true; note.textContent = 'Stopping'; })), bar); document.body.append(box);
    try { return await fn((x, s) => { bar.value = x; if (s > 2 && x > 0.01) note.textContent = `${clock((s / x) * (1 - x), 30, false)} left`; else if (!job.cancelled) note.textContent = Math.round(x * 100) + '%'; }, job); } finally { box.remove(); }
  },
  async importFiles(paths) {
    const done = [];
    for (const f of paths) { try { const media = await host.call('media:probe', f), { mediaId } = this.exec('add_media', { media }); done.push({ id: mediaId, name: media.name, kind: media.kind, duration: media.duration }); } catch (e) { if (paths.length === 1) throw e; this.toast(e.message, true); } }
    return done;
  },
  dropItem(kind, id, start, over, trackId) {
    const on = trackId && { trackId };
    if (kind === 'text') return this.exec('add_text', { content: 'Your text', start, template: id, ...on });
    if (kind === 'shape') return this.exec('add_shape', { shape: id, start, ...on }); if (kind === 'emoji') return this.exec('add_shape', { emoji: id, start, ...on });
    if (kind === 'stock') return addStock(this, id, start);
    if (kind === 'template') return addTemplate(this, id, start);
    if (kind === 'sticker') return this.runTool('add_sticker', { name: id, start });
    if (kind === 'sound') { const [k, x] = id.split(':'); return this.runTool('add_sound', { name: x, kind: k, start }); }
    // Dropped on an empty spot, an effect or filter becomes its own clip that changes everything below it.
    if (!over && ['effect', 'look'].includes(kind)) return this.group(() => { const c = this.exec('add_adjustment', { start, duration: 5 }); this.applyTo(kind, id, [c.id]); this.exec('set_clip', { clipIds: [c.id], label: nice(id) }); this.select([c.id]); return c; });
    if (!over) throw new Error('Drop this onto a clip'); return this.applyTo(kind, id, [over]);
  },
  // Adding media by hand (library, drag and drop). The first video can set the project's size and frame rate,
  // and with "Separate audio when adding videos" its sound goes on its own audio track, linked to the picture.
  async askMatch(m) {
    const p = this.project; if (!m || m.kind !== 'video' || !m.width || p.clips.some((c) => p.media.some((q) => q.id === c.mediaId && q.kind === 'video'))) return;
    const fps = Math.round(m.fps || p.fps), same = m.width === p.width && m.height === p.height && Math.abs(fps - p.fps) < 0.5; if (same) return;
    let how = localStorage.getItem('mediaMatch') || 'ask';
    if (how === 'ask') { const box = h('input', { type: 'checkbox' }); how = await new Promise((r) => { let mm; const pick = (v) => { if (box.checked) localStorage.setItem('mediaMatch', v); r(v); mm.close(); }; mm = modal('Match the project to this video?', [h('p', {}, "This video's size or frame rate is different from the project. Change the project to match it?"), h('label', { class: 'row' }, box, "Don't ask again"), h('div', { class: 'row end' }, h('button', { class: 'btn', onclick: () => pick('keep') }, `Keep ${p.width}x${p.height} ${p.fps}fps`), h('button', { class: 'btn hot', onclick: () => pick('match') }, `Match ${m.width}x${m.height} ${fps}fps`))], { onclose: () => r('keep') }); }); }
    if (how === 'match') this.exec('update_project', { width: m.width, height: m.height, fps: Math.min(120, Math.max(1, fps)) });
  },
  async addMedia(args) {
    const m = this.project.media.find((x) => x.id === args.mediaId); await this.askMatch(m);
    return this.group(() => this.addLinked(args));
  },
  addLinked(args) {
    const m = this.project.media.find((x) => x.id === args.mediaId), c = this.exec('add_clip', args);
    if (m?.kind === 'video' && m.hasAudio && localStorage.getItem('separateAudio') === '1') { const a = this.exec('detach_audio', { clipId: c.id }); this.exec('group_clips', { clipIds: [c.id, a.id] }); }
    return c;
  },
  applyTo(kind, id, clips) {
    if (!clips.length) throw new Error('Select a clip first');
    if (kind === 'effect') return this.exec('add_effect', { clipIds: clips, effect: id }); if (kind === 'look') return this.exec('apply_look', { clipIds: clips, look: id }); if (kind === 'move') return this.exec('animate_clip', { clipIds: clips, ...JSON.parse(id) });
    if (kind === 'transition') {
      // One clip: its end nearest to the playhead. Several: the start of each of them.
      const p = this.project, l = clips.map((x) => p.clips.find((c) => c.id === x)).filter((c) => c.type !== 'adjust' && p.tracks.find((k) => k.id === c.trackId).type === 'video'), t = this.player.time; if (!l.length) throw new Error('Select a video, picture or text clip first');
      if (l.length === 1) { const c = l[0], n = t > c.start + c.duration / 2 && t <= endOf(c) + 0.5; if (!n) return this.addTransition(id, c.id); const next = nextClip(p, c); return next && next.type !== 'adjust' ? this.addTransition(id, next.id) : this.addTransition(id, c.id, 'end'); }
      return this.group(() => l.map((c) => { const v = previousClip(p, c), duration = Math.min(1, c.duration, v ? v.duration : 1); return this.exec('set_transition', { clipId: c.id, transition: id, duration, ...(v && { lead: duration / 2 }) }); }));
    }
    if (kind === 'lut') return this.runTool('apply_lut', { clipIds: clips, lut: id });
  },
  clipMenu(x, y) { menu(x, y, menuItems(this, CLIP_MENU)); },
};
window.app = app;
const SLOW = { transcribe: 'Listening to speech', reverse_clip: 'Reversing', stabilize_clip: 'Stabilizing', smooth_slow_motion: 'Making smooth frames', clean_audio: 'Reducing noise', track_subject: 'Tracking', auto_color: 'Measuring color', find_scenes: 'Finding cuts', remove_silence: 'Finding silence', erase_area: 'Erasing', match_color: 'Measuring color', duck_music: 'Listening to speech', find_beats: 'Finding beats', level_volume: 'Measuring volume', freeze_frame: 'Freezing frame', remove_vocals: 'Removing vocals', enhance_video: 'Enhancing', text_to_speech: 'Creating the voice' };
async function runTool(name, args) { try { const r = SLOW[name] ? await app.busy(SLOW[name], () => callTool(app, name, args)) : await callTool(app, name, args); app.toast(r?.note || `${nice(name)}: done`); return r; } catch (e) { app.toast(e.message, true); } }

// ---- Saving
const dirty = () => app.project !== app.saved && app.project.clips.length + app.project.media.length > 0;
async function saveAt(path) { clearTimeout(app.auto); const file = await host.call('project:saveAt', { project: app.project, file: app.file, path }); keepThumb(file); app.file = file; app.saved = app.project; app.toast('Saved'); title(); return file; }
// The project card picture: a frame from the opening scene, kept as a file by the main process.
const keepThumb = async (file) => { try { const d = projectDuration(app.project); if (!d || !file) return; const b = await renderStill(app.project, Math.min(4, d / 3), 480), r = new FileReader(); r.onload = () => host.call('project:thumb_save', { file, url: r.result }).catch(() => {}); r.readAsDataURL(b); } catch {} };
async function save(as) { clearTimeout(app.auto); const file = await host.call('project:save', { project: app.project, file: app.file, as }); if (!file) return false; keepThumb(file); app.file = file; app.saved = app.project; app.toast('Saved'); title(); return true; }
async function okToLeave() { if (!dirty()) return true; const a = await confirmBox('Save your changes?', `"${app.project.name}" has changes that are not saved.`, [['no', "Don't save", 'bad'], ['yes', 'Save', 'hot']]); if (a === 'yes') return save(); if (a === 'no') { clearTimeout(app.auto); await host.call('project:discard'); return true; } return false; }
function load(project, file, missing = []) { app.screen = (app.screen || 0) + 1; app.history = new History(checkProject(project)); app.file = file || null; app.saved = file ? app.history.project : null; app.sel = new Set(); app.tsel = null; app.editing = null; live.busy = null; app.player?.reset(); app.agent.reset(); app.chat = []; editor(); app.timeline.fit(); if (missing.length) app.toast(`${missing.length} media file(s) could not be found. They may have been moved.`, true); }
async function open(file) { if (!(await okToLeave())) return; const r = await app.attempt(() => host.call('project:open', file)); if (r) app.attempt(() => load(r.project, r.file, r.missing)); }
const title = () => { document.title = `${app.project.name}${dirty() ? ' *' : ''} - VideoScrive`; };

// ---- Home
async function home() {
  if (app.tab === 'record') { app.tab = 'media'; app.emit('lib'); } // lets go of the camera and microphone
  // If a project opens while this screen is still loading (for example an AI app over MCP right after start-up), the project wins.
  const ticket = (app.screen = (app.screen || 0) + 1);
  app.player?.pause(); app.on = {}; const recent = await host.call('project:recent'), rec = await host.call('project:recovery'); if (ticket !== app.screen) return;
  // Shape and frame rate for new projects, remembered on this PC.
  const SHAPES = [['16:9', 'Wide 16:9 (1920 x 1080)', 1920, 1080], ['9:16', 'Vertical 9:16 (1080 x 1920)', 1080, 1920], ['1:1', 'Square 1:1 (1080 x 1080)', 1080, 1080], ['4:5', 'Portrait 4:5 (1080 x 1350)', 1080, 1350], ['21:9', 'Cinema 21:9 (2560 x 1080)', 2560, 1080], ['720', 'HD 720p (1280 x 720)', 1280, 720], ['4k', '4K UHD (3840 x 2160)', 3840, 2160], ['4kv', 'Vertical 4K (2160 x 3840)', 2160, 3840], ['8k', '8K UHD (7680 x 4320)', 7680, 4320]];
  const pick = () => SHAPES.find((x) => x[0] === (localStorage.getItem('newShape') || '16:9')) || SHAPES[0], fps = () => +(localStorage.getItem('newFps') || 30);
  const start = () => { const [, , w, hh] = pick(); load(createProject({ width: w, height: hh, fps: fps() })); };
  // Quick tools: start a project, bring in a video where needed, then open the tool.
  const withVideo = async (then) => { const f = await host.call('dialog:media'); if (!f.length) return; start(); const ms = await app.importFiles(f); let first; for (const m of ms) { const c = await app.addMedia({ mediaId: m.id }); first ||= c; } if (first) app.select([first.id]); then?.(); };
  const act = (k) => () => app.actions[k]?.on() !== false && app.actions[k]?.run();
  const QUICK = [['chart', 'Animated chart', () => { start(); act('chart')(); }], ['sparkle', 'Make a Short', () => withVideo(act('makeShort'))], ['text', 'Edit by text', () => withVideo(act('textEdit'))], ['crop', 'Auto reframe', () => withVideo(act('reframe'))], ['wand', 'AI enhance video', () => withVideo(act('enhance'))], ['video', 'Multicam', () => withVideo(act('multicam'))], ['ai', 'AI editor', () => { start(); ui.panel('ai'); }]];
  const side = (ic, label, fn, on) => h('button', { class: 'hnav' + (on ? ' on' : ''), onclick: fn }, icon(ic), label);
  const grid = h('div', { class: 'hgrid' }), search = h('input', { type: 'search', placeholder: 'Search projects', 'aria-label': 'Search projects', oninput: () => paint() });
  const thumbs = {}; host.call('project:thumbs', recent.map((r) => r.file)).then((m) => { Object.assign(thumbs, m || {}); for (const el of grid.querySelectorAll('.hthumb[data-file]')) { const u = thumbs[el.dataset.file]; if (u) { el.style.backgroundImage = `url("${u}")`; el.replaceChildren(); } } }).catch(() => {});
  const paint = () => { const q = search.value.trim().toLowerCase(), list = recent.filter((r) => !q || r.name.toLowerCase().includes(q)); fill(grid, list.length ? list.map((r) => { const pic = thumbs[r.file]; return h('button', { class: 'hproj', onclick: () => open(r.file), title: r.file }, h('div', { class: 'hthumb', 'data-file': r.file, style: pic ? `background-image:url("${pic}")` : '' }, pic ? null : icon('video')), h('b', {}, r.name), h('span', { class: 'dim' }, `${new Date(r.time).toLocaleDateString()}  ·  ${r.width}x${r.height}`)); }) : h('p', { class: 'dim' }, q ? 'No project matches.' : 'Projects you save show here.')); };
  root.replaceChildren(h('main', { class: 'home2' },
    h('aside', { class: 'hside' }, h('div', { class: 'hlogo' }, h('img', { class: 'logo', src: 'logo.svg', alt: '' }), h('b', {}, 'VideoScrive')), side('plus', 'Create project', start, true), side('folder', 'Open project', () => open()), rec ? side('undo', `Recover "${rec.project.name}"`, () => { load(rec.project, rec.file, rec.missing); app.saved = null; }) : null, h('span', { class: 'grow' }), side('download', app.update ? `Update to ${app.update.latest}` : 'Check for updates', () => app.checkUpdates?.(), !!app.update), side('gear', 'AI settings', aiSettings), side('ai', 'Connect AI apps (MCP)', () => app.actions.mcp?.run()), h('button', { class: 'about-home', onclick: () => app.actions.about?.run() }, 'Made with ♥ by sabbirsam')),
    h('section', { class: 'hmain' },
      h('div', { class: 'row htop' }, h('select', { 'aria-label': 'Shape of new projects', onchange: (e) => localStorage.setItem('newShape', e.target.value) }, SHAPES.map(([k, l]) => h('option', { value: k, selected: k === pick()[0] }, l))), h('select', { 'aria-label': 'Frame rate of new projects', onchange: (e) => localStorage.setItem('newFps', e.target.value) }, ['24', '25', '30', '48', '50', '60', '100', '120'].map((f) => h('option', { value: f, selected: +f === fps() }, f + ' fps'))), h('span', { class: 'grow' }), h('button', { class: 'btn', onclick: () => open() }, icon('folder'), 'Open project')),
      h('div', { class: 'hbig' }, h('button', { class: 'hcreate', onclick: start }, icon('plus'), 'Create project'), h('button', { class: 'hcreate rec', onclick: () => app.attempt(() => { app.tab = 'record'; start(); return ui.record('screen'); }) }, icon('record'), 'Record screen')),
      h('div', { class: 'hquick' }, QUICK.map(([ic, l, fn]) => h('button', { onclick: () => app.attempt(fn) }, icon(ic), h('span', {}, l)))),
      h('div', { class: 'row hhead' }, h('h3', {}, 'Local projects'), h('span', { class: 'grow' }), search), grid)));
  paint();
}

// ---- Recording
async function record(kind) {
  // Every Record choice opens the one Record panel with its mode chosen (voice, camera, screen, screen with camera).
  if (app.actions.screenRecorder) { const { recording, recOptions } = await import('./feat-recorder.js'); if (!recording()) { const o = recOptions(); return app.actions.screenRecorder.run(kind === 'voice' ? { kind: 'voice' } : kind === 'camera' ? { kind: 'camera' } : kind === 'studio' ? { kind: 'screen', cameraId: o.cameraId || 'first' } : { kind: ['screen', 'window', 'area', 'all'].includes(o.kind) ? o.kind : 'screen' }); } }
  try {
    const mic = () => navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false } }); let streams, screenId;
    const cam = () => navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 3840 }, height: { ideal: 2160 }, frameRate: { ideal: 60 } }, audio: true }); if (kind === 'voice') streams = [await mic()]; else if (kind === 'camera') streams = [await cam()];
    else {
      const list = await host.call('screen:sources'), id = await new Promise((r) => { let m; m = modal('Choose what to record', h('div', { class: 'list' }, list.map((s) => h('button', { class: 'card', onclick: () => { r(s.id); m.close(); } }, h('div', { class: 'pic', style: `background-image:url("${s.thumb}")` }), h('span', {}, s.name)))), { onclose: () => r(null) }); }); if (!id) return; screenId = id;
      streams = [await navigator.mediaDevices.getUserMedia({ video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: id, maxFrameRate: 120, maxWidth: 7680, maxHeight: 4320 } } })]; if (kind === 'studio') streams.push(await cam()); else try { streams.push(await mic()); } catch { app.toast('No microphone, recording the screen only'); }
    }
    const at = app.player.time, recs = streams.map((s) => { const film = s.getVideoTracks().length, mimeType = (film ? ['video/webm;codecs=vp8,opus', 'video/webm'] : ['audio/webm;codecs=opus']).find((t) => MediaRecorder.isTypeSupported(t)), vt = s.getVideoTracks()[0]?.getSettings() || {}, r = new MediaRecorder(s, { mimeType, videoBitsPerSecond: Math.round(Math.min(200e6, Math.max(16e6, ((vt.width || 1920) * (vt.height || 1080) * (vt.frameRate || 30)) / 6))) }), parts = []; let err; r.ondataavailable = (e) => e.data.size && parts.push(e.data); r.onerror = (e) => { err = e.error; }; const done = new Promise((k, no) => { r.onstop = () => { s.getTracks().forEach((t) => t.stop()); parts.length ? k(new Blob(parts)) : no(new Error(`Nothing was recorded${err ? `: ${err.message || err.name}` : '. Record for a little longer.'}`)); }; }); done.catch(() => {}); r.start(1000); return { r, done }; });
    // The pointer path of a screen recording is kept beside it, for the cursor effects.
    const pointer = screenId && host.call('cursor:start', screenId).catch(() => null);
    const t0 = performance.now(), label = h('b', { class: 'grow' }, 'Recording 00:00'), tick = setInterval(() => { label.textContent = 'Recording ' + clock((performance.now() - t0) / 1000, 30, false); }, 500);
    await new Promise((r) => { const box = h('div', { class: 'busy' }, h('div', { class: 'row' }, label, h('button', { class: 'btn bad', onclick: () => { box.remove(); r(); } }, icon('stop'), 'Stop'))); document.body.append(box); streams.flatMap((s) => s.getTracks()).forEach((t) => t.addEventListener('ended', () => { box.remove(); r(); })); });
    clearInterval(tick); recs.forEach((x) => x.r.state !== 'inactive' && x.r.stop());
    const trail = pointer ? (await pointer, await host.call('cursor:stop').catch(() => null)) : null;
    for (const [n, x] of recs.entries()) { const f = await host.call('media:record', { bytes: new Uint8Array(await (await x.done).arrayBuffer()), ext: 'webm' }), media = await host.call('media:fix', f); if (n === 0 && trail) await host.call('cursor:save', { file: media.path, data: trail }).catch(() => {}); let placed; app.group(() => { const { mediaId } = app.exec('add_media', { media }); const c = (placed = { ...app.exec('add_clip', { mediaId, start: at }), mediaId }); if (kind === 'studio' && n === 1) app.exec('set_clip', { clipIds: [c.id], props: { scale: 0.28, x: 0.33, y: 0.32, radius: 0.15, shadow: 0.5 } }); }); const pm = app.project.media.find((x) => x.id === placed.mediaId), pc = app.project.clips.find((x) => x.id === placed.id); if (pm) app.recorded(pm, pc, kind === 'voice' ? 'Voiceover' : kind === 'camera' ? 'Camera recording' : 'Recording'); }
  } catch (e) { host.call('cursor:stop').catch(() => {}); app.toast(e.name === 'NotFoundError' ? 'No camera or microphone was found' : e.message, true); }
}

// ---- AI panel
// Controls over the full-screen preview: play, skip, step, a progress bar, the time and a close button. They hide when the mouse rests.
function fullControls(stage) {
  if (stage.querySelector('.fsbar')) return; const P = app.player, dur = () => projectDuration(app.project) || 0, fps = () => app.project.fps;
  const playB = h('button', { title: 'Play or pause (Space)', 'aria-label': 'Play or pause', onclick: () => (P.playing ? P.pause() : P.play()) }, icon('play'));
  const seek = (t) => P.seek(Math.max(0, Math.min(dur(), t))), bar = h('input', { type: 'range', min: 0, max: 1, step: 'any', value: 0, 'aria-label': 'Position', oninput: (e) => seek(+e.target.value * dur()) }), time = h('span', { class: 'fstime' });
  const B = (ic, title, fn) => h('button', { title, 'aria-label': title, onclick: fn }, icon(ic));
  const ui = h('div', { class: 'fsbar' }, h('div', { class: 'row' }, B('back', 'Back 5 seconds (Shift+Left)', () => seek(P.time - 5)), B('prev', 'One frame back (Left)', () => seek(P.time - 1 / fps())), playB, B('next', 'One frame forward (Right)', () => seek(P.time + 1 / fps())), B('redo', 'Forward 5 seconds (Shift+Right)', () => seek(P.time + 5)), time, bar));
  ui.querySelector('.row').append(h('button', { class: 'markb', title: 'Mark an area for the AI (Shift+M)', 'aria-label': 'Mark an area for the AI', onclick: () => setMarking(!app.marking) }, icon('markarea')));
  const close = h('button', { class: 'fsclose', title: 'Leave full screen (Esc)', 'aria-label': 'Leave full screen', onclick: () => document.exitFullscreen() }, icon('close'));
  stage.append(ui, close); let idle, raf;
  const wake = () => { stage.classList.remove('fsidle'); clearTimeout(idle); idle = setTimeout(() => stage.classList.add('fsidle'), 2500); };
  const tick = () => { if (document.fullscreenElement !== stage) return; const d = dur(); if (document.activeElement !== bar) bar.value = d ? P.time / d : 0; time.textContent = `${clock(P.time, fps(), false)} / ${clock(d, fps(), false)}`; if (playB.dataset.on !== String(!!P.playing)) { playB.dataset.on = String(!!P.playing); playB.replaceChildren(icon(P.playing ? 'pause' : 'play')); } raf = requestAnimationFrame(tick); }; // the icon changes only when needed: replacing it under the mouse swallowed clicks
  const keys = (e) => { if (document.fullscreenElement !== stage) return; if (e.key === ' ') { e.preventDefault(); e.stopPropagation(); P.playing ? P.pause() : P.play(); } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); const k = e.key === 'ArrowLeft' ? -1 : 1; seek(P.time + k * (e.shiftKey ? 5 : 1 / fps())); } wake(); };
  stage.addEventListener('pointermove', wake); addEventListener('keydown', keys, true);
  const done = () => { if (document.fullscreenElement === stage) { wake(); tick(); return; } cancelAnimationFrame(raf); clearTimeout(idle); ui.remove(); close.remove(); stage.classList.remove('fsidle'); stage.removeEventListener('pointermove', wake); removeEventListener('keydown', keys, true); document.removeEventListener('fullscreenchange', done); };
  document.addEventListener('fullscreenchange', done);
}
// The AI tab: Chat (the editor's own AI), Prompt (its instructions), MCP (other AI apps) and Skill (for AI agents).
function aiPane(pane) {
  const view = app.aiView || 'chat', tabs = h('div', { class: 'row tools aitabs' }, [['chat', 'Chat'], ['prompt', 'Prompt'], ['mcp', 'MCP'], ['skill', 'Skill']].map(([k, l]) => h('button', { class: 'btn' + (k === view ? ' on' : ''), onclick: () => { app.aiView = k; aiPane(pane); } }, l)));
  if (view === 'prompt') return aiPrompt(pane, tabs); if (view === 'mcp') return aiMcp(pane, tabs); if (view === 'skill') return aiSkill(pane, tabs);
  aiChat(pane, tabs);
}
const copyBtn = (label, get) => h('button', { class: 'btn', onclick: async () => { await navigator.clipboard.writeText(typeof get === 'function' ? await get() : get); app.toast('Copied'); } }, icon('copy'), label);
async function aiPrompt(pane, tabs) {
  const { SYSTEM } = await import('./agent.js'), extra = h('textarea', { rows: 6, value: localStorage.getItem('aiExtra') || '', placeholder: 'For example: Always use the font Inter. Keep captions short. My brand colour is #ffb020.', oninput: (e) => localStorage.setItem('aiExtra', e.target.value) });
  fill(pane, tabs, h('div', { class: 'aibody' }, h('h3', {}, 'Your standing instructions'), h('p', { class: 'dim' }, 'Added to every request the editor\'s AI gets. Saved on this PC.'), extra,
    h('h3', {}, 'The AI\'s built-in instructions'), h('p', { class: 'dim' }, 'What VideoScrive tells its AI before your request. Read only.'), h('pre', { class: 'prompt' }, SYSTEM), h('div', { class: 'row' }, copyBtn('Copy', SYSTEM))));
}
async function aiMcp(pane, tabs) {
  let st = await host.call('mcp:status'); const env = { ELECTRON_RUN_AS_NODE: '1' }, cmd = { command: st.command, args: st.args, env };
  const APPS = [['Claude Desktop', 'Settings, Developer, Edit config: add this inside claude_desktop_config.json, then restart Claude Desktop.', JSON.stringify({ mcpServers: { videoscrive: cmd } }, null, 2)], ['Claude Code', 'Run this once in a terminal.', `claude mcp add videoscrive --scope user --env ELECTRON_RUN_AS_NODE=1 -- "${st.command}" "${st.args.join('" "')}"`], ['Cursor', 'Settings, MCP, Add new MCP server (or .cursor/mcp.json):', JSON.stringify({ mcpServers: { videoscrive: cmd } }, null, 2)], ['VS Code', 'Command palette, "MCP: Add Server", or .vscode/mcp.json:', JSON.stringify({ servers: { videoscrive: { type: 'stdio', ...cmd } } }, null, 2)], ['Codex CLI', 'Add to ~/.codex/config.toml:', `[mcp_servers.videoscrive]\ncommand = ${JSON.stringify(st.command)}\nargs = ${JSON.stringify(st.args)}\nenv = { ELECTRON_RUN_AS_NODE = "1" }`], ['Gemini CLI', 'Add to ~/.gemini/settings.json:', JSON.stringify({ mcpServers: { videoscrive: cmd } }, null, 2)], ['Any other app', 'Any app that can start an MCP server over standard input and output: run this command with these arguments and the environment variable.', `command: ${st.command}\nargs: ${st.args.join(' ')}\nenv: ELECTRON_RUN_AS_NODE=1`]];
  const sw = (label, on, fn, note) => h('label', { class: 'row switch' }, h('input', { type: 'checkbox', checked: on, onchange: async (e) => { try { st = await fn(e.target.checked); app.toast(label + (e.target.checked ? ' on' : ' off')); aiMcp(pane, tabs); } catch (x) { app.toast(x.message, true); } } }), h('b', {}, label), h('span', { class: 'dim' }, note));
  fill(pane, tabs, h('div', { class: 'aibody' },
    h('p', { class: 'dim' }, 'Let AI apps on this PC (Claude Desktop, Claude Code, Cursor, VS Code, Codex, Gemini CLI and others) use every VideoScrive tool through the Model Context Protocol. Only apps on this PC can connect, with a password kept in your settings.'),
    sw('Allow AI apps (MCP)', st.on, (v) => host.call('mcp:set', v), st.on ? `listening on ${st.url}` : 'off'),
    sw('Lean mode (fewer tokens)', st.lean, (v) => host.call('mcp:lean', v), 'lists the core tools plus find_tools and call_tool, so every message to the AI is smaller. All tools still work.'),
    connectBox(app, (s) => { st = s; }), h('h3', {}, 'Or connect one by hand'), ...APPS.map(([n, how, code]) => h('details', {}, h('summary', {}, n), h('p', { class: 'dim' }, how), h('pre', { class: 'prompt' }, code), copyBtn('Copy', code))),
    h('h3', {}, 'Then'), h('ol', {}, h('li', {}, 'Restart or reload the AI app so it sees the VideoScrive tools.'), h('li', {}, 'Install the VideoScrive skill (Skill tab) so the AI knows how to make whole videos.'), h('li', {}, 'Ask, for example: "Make a 45 second promo for my app with a voiceover and animated titles."')),
    h('h3', {}, 'Saving tokens'), h('ul', { class: 'dim' }, h('li', {}, 'Lean mode keeps the tool list short.'), h('li', {}, 'run_batch does many edits in one call; contact_sheet checks many frames in one small picture.'), h('li', {}, 'get_project with brief or from/to reads only what is needed; view_frame takes a smaller size.'), h('li', {}, 'Motion scene templates take a name and a few values instead of whole code.'))));
}
async function aiSkill(pane, tabs) {
  const { INSTALL_PROMPT } = await import('./feat-skill.js'); let st = await host.call('skill:status');
  const where = (k, l) => h('div', { class: 'row' }, h('span', { class: 'grow' }, `${l}: `, h('code', {}, st[k].path)), h('b', { class: st[k].installed ? 'ok' : 'dim' }, st[k].installed ? 'installed' : 'not installed'));
  fill(pane, tabs, h('div', { class: 'aibody' },
    h('h3', {}, 'VideoScrive skill'), h('p', {}, 'Teaches an AI agent to make whole videos from scratch in VideoScrive: plan and script, voiceover (Google Gemini Puck by default, ElevenLabs, Chatterbox or any voice tool), animated motion-graphics scenes (HTML + GSAP), screen recordings with the presenter in a corner, captions, music and sound, then a 60 fps export and an editable .wvs project you can open and change here.'),
    Object.keys(st).map((k) => where(k, k === 'claude' ? 'Claude Code' : k === 'agents' ? 'Other agents' : `Claude Code (${k.slice(7)})`)),
    h('div', { class: 'row' }, h('button', { class: 'btn hot', onclick: () => app.attempt(async () => { await host.call('skill:install', {}); app.toast('Skill installed'); aiSkill(pane, tabs); }) }, icon('plus'), st.claude.installed ? 'Install again (update)' : 'Install on this PC'), h('button', { class: 'btn', onclick: () => app.attempt(() => host.call('skill:open', 'claude')) }, icon('folder'), 'Open folder')),
    h('h3', {}, 'Install in any AI app'), h('p', { class: 'dim' }, 'Connect the app over MCP first (MCP tab), then paste this to the AI. It fetches the skill with get_videoscrive_skill and saves it.'), h('pre', { class: 'prompt' }, INSTALL_PROMPT), copyBtn('Copy install prompt', INSTALL_PROMPT),
    h('h3', {}, 'Then ask for a video'), h('pre', { class: 'prompt' }, 'Use the VideoScrive skill to make a 60 second promo for <product> with a Gemini voiceover (Puck), animated titles, my screen recording at <path>, captions and music. Export it at 1080p 60 fps.'), copyBtn('Copy example', 'Use the VideoScrive skill to make a 60 second promo for <product> with a Gemini voiceover (Puck), animated titles, my screen recording at <path>, captions and music. Export it at 1080p 60 fps.')));
}
function aiChat(pane, tabs) {
  const log = h('div', { class: 'chat' }), input = h('textarea', { placeholder: 'Tell me what to edit, for example "cut the silences and add captions"', 'aria-label': 'Message to the AI' }), send = btn('send', 'Send (Enter)', () => go()), mic = btn('mic', 'Hold a conversation: click, speak, click again (F9)', () => talk(), 'mic'), look = h('input', { type: 'checkbox', title: 'Send the current frame too' });
  const paint = () => { fill(log, ...(app.chat.length ? app.chat.map((m) => h('div', { class: m.k }, m.t)) : [h('p', { class: 'dim' }, 'Type or speak. The AI can use every tool in the editor, and one Undo reverses its whole edit.'), h('p', { class: 'dim' }, 'To point at something, press the frame button under the player (Shift+M), draw a box on the picture, then ask.')])); log.scrollTop = 1e9; };
  const chips = h('div', { class: 'chips' }), marks = () => fill(chips, ...app.project.marks.map((m) => h('button', { class: 'chip', title: 'Click to go there, right-click to remove', onclick: () => app.player.seek(m.time), oncontextmenu: (e) => { e.preventDefault(); app.run('remove_mark', { markId: m.id }); } }, `${m.id} ${m.rect ? 'area' : 'time'} ${clock(m.time, app.project.fps, false)}`)), app.project.marks.length ? h('button', { class: 'chip', onclick: () => app.run('remove_mark', {}) }, 'Clear marks') : '');
  const add = (k, t) => { app.chat.push({ k, t }); paint(); };
  async function go(text = input.value.trim()) {
    if (app.agent.running) return app.agent.stop(); if (!text) return; input.value = ''; add('msg me', text);
    const quick = quickCommand(text, app); if (quick) { try { await quick(); add('step', 'Done'); } catch (e) { add('msg err', e.message); } return; }
    try { await app.agent.send(text, { withFrame: look.checked }); } catch (e) { add('msg err', e.message); }
  }
  // Speech models often split or misspell the product name; put it back before the AI reads it.
  const fixNames = (t) => String(t || '').replace(/\bvideo[\s-]?scri(?:be|ve|v|pe)s?\b/gi, 'VideoScrive');
  async function talk() { try { if (app.voice.rec) { mic.classList.remove('rec'); add('step', 'Listening back'); const t = fixNames(await app.voice.stop()); if (t) await go(t); else add('step', 'I did not hear any words'); } else { await app.voice.start(); mic.classList.add('rec'); } } catch (e) { mic.classList.remove('rec'); add('msg err', e.message); } }
  app.talk = talk; app.ask = go; app.on.marks = marks;
  app.on.agent = (e) => { if (e.type === 'text' && e.text) add('msg it', e.text); if (e.type === 'tool') add('step', nice(e.name)); if (e.type === 'fail') add('step bad', `${nice(e.name)}: ${e.error}`); if (e.type === 'start' || e.type === 'end') { const on = e.type === 'start'; send.replaceChildren(icon(on ? 'stop' : 'send')); send.title = on ? 'Stop' : 'Send (Enter)'; } };
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (!app.agent.running) go(); } });
  const a = app.settings.providers?.find((p) => p.id === app.settings.active);
  fill(pane, tabs, log, chips, h('div', { class: 'ask' }, input, h('div', { class: 'row' }, mic, h('label', { class: 'row dim' }, look, 'Send frame'), h('span', { class: 'grow' }), h('button', { class: 'dim', onclick: aiSettings, title: 'AI settings' }, a?.model && (a.keyless || a.keys.length) ? a.model : 'Set up AI'), send))); paint(); marks();
}
async function aiSettings() {
  app.settings = await host.call('settings:get'); let cur = app.settings.active; const body = h('div'), m = modal('AI settings', body, { wide: true, onclose: () => { host.call('key:signin:stop'); app.emit('settings'); app.emit('lib'); } });
  const call = (ch, v) => app.attempt(async () => { app.settings = await host.call(ch, v); draw(); });
  let waiting = false;
  // Waits while the user confirms in the browser. Closing this window or Cancel ends the wait.
  async function signIn(name) {
    const id = cur, old = app.on.job, text = (t) => { const e = body.querySelector('.signwait'); if (e) e.textContent = t; };
    waiting = true; await draw(); app.on.job = (j) => { if (j.kind === 'signin') text(j.x < 1 ? `Getting the sign-in helper, one time only: ${Math.round(j.x * 100)}%` : 'Confirm in your browser, then come back here.'); };
    try { app.settings = await host.call('key:signin', { id, name }); app.toast('Signed in'); } catch (e) { if (!/Sign-in stopped/.test(e.message)) app.toast(e.message, true); } finally { app.on.job = old; waiting = false; }
    if (body.isConnected) draw();
  }
  async function draw() {
    const s = app.settings, p = s.providers.find((x) => x.id === cur), wh = await host.call('whisper:status'), name = h('input', { placeholder: 'Name (optional)', 'aria-label': 'Key name', maxlength: 40, style: 'width:150px' }), key = h('input', { type: 'password', placeholder: 'Paste one or more keys', 'aria-label': 'API key', autocomplete: 'off', class: 'grow' });
    const add = () => key.value.trim() && call('key:add', { id: cur, text: key.value, name: name.value }), known = p.models.includes(p.model) || !p.model;
    const typed = h('input', { class: 'grow', value: p.model || '', placeholder: 'Exact model name', 'aria-label': 'Model name', onchange: (e) => call('provider:set', { id: cur, model: e.target.value }) });
    typed.hidden = known && p.models.length > 0; key.addEventListener('keydown', (e) => { if (e.key === 'Enter') add(); });
    const st = (k) => { const x = k.status; return h('span', { class: 'st ' + (k.off ? '' : x.state === 'ready' ? 'ready' : 'bad') }, k.off ? 'Off' : x.state === 'ready' ? `Ready, used ${x.uses}x` : `${nice(x.state)}${x.until ? `, back at ${new Date(x.until).toLocaleTimeString()}` : ''}`); };
    fill(body, field('Provider', select(s.providers.map((x) => [x.id, x.name + (x.keys.length ? ` (${x.keys.length} key${x.keys.length > 1 ? 's' : ''})` : '')]), cur, (v) => { cur = v; draw(); })), h('div', { class: 'row' }, cur === s.active ? h('span', { class: 'st ready' }, 'In use now') : h('button', { class: 'btn hot', onclick: () => call('settings:set', { active: cur }) }, 'Use this provider')),
      p.kind === 'anthropic' ? null : field('Address', h('input', { value: p.baseURL || '', placeholder: 'https://.../v1', onchange: (e) => call('provider:set', { id: cur, baseURL: e.target.value }) })),
      field('Model', h('div', { class: 'row' }, p.models.length ? select([...(p.model ? [] : [['', 'Choose a model']]), ...p.models.map((x) => [x, x]), ...(known ? [] : [[p.model, p.model]]), ['*', 'Type another name…']], p.model || '', (v) => { if (v !== '*') return call('provider:set', { id: cur, model: v }); typed.hidden = false; typed.focus(); typed.select(); }) : null, typed, h('button', { class: 'btn', title: 'Asks the provider for its newest models and adds them to this list', onclick: () => app.attempt(async () => { const r = await host.call('ai:models', cur); app.settings = await host.call('settings:get'); draw(); app.toast(r.added ? `${r.added} new models added` : 'The list already has every model'); }) }, 'Load models'))),
      cur === 'ollama' ? h('p', { class: 'dim small' }, 'Download a model in Ollama first. Load models shows the ones on this PC.') : null,
      h('h3', {}, 'Keys and accounts'), p.keyless ? h('p', { class: 'dim' }, 'This one runs on your PC and needs no key.') : [p.keys.map((k) => h('div', { class: 'keyrow' }, h('span', { class: 'row' }, h('input', { class: 'kname', value: k.label, maxlength: 40, title: 'Click to rename', 'aria-label': 'Name of this key', onchange: (e) => call('key:rename', { id: cur, keyId: k.id, name: e.target.value }) }), k.tail && k.tail !== k.label ? h('span', { class: 'dim' }, k.tail) : null), st(k), h('button', { onclick: () => call('key:toggle', { id: cur, keyId: k.id }) }, k.off ? 'Turn on' : 'Turn off'), btn('trash', k.profile ? 'Sign out' : 'Remove key', () => call('key:remove', { id: cur, keyId: k.id })))),
        h('div', { class: 'row' }, name, key, h('button', { class: 'btn', onclick: add }, 'Add key')),
        waiting ? h('div', { class: 'row note' }, h('span', { class: 'grow signwait' }, 'Opening your browser…'), h('button', { class: 'btn', onclick: () => host.call('key:signin:stop') }, 'Cancel')) : h('div', { class: 'row' }, p.signIn ? h('button', { class: 'btn hot signin', onclick: () => signIn(name.value) }, 'Sign in with browser') : null, p.keyPage ? h('button', { class: 'btn', onclick: () => host.call('key:page', cur) }, 'Get a key') : null),
        cur === 'anthropic' ? h('p', { class: 'dim small' }, 'Sign in uses your Claude Console account, which is pay as you go. Anthropic does not let other apps use a Claude Pro or Max plan.') : null,
        cur === 'gemini' ? h('p', { class: 'dim small' }, 'Google counts limits per project, not per key. Keys only add up when each comes from a different Google project.') : null],
      h('h3', {}, 'When there are several keys'), select([['round_robin', 'Round robin: keys take turns'], ['in_order', 'One by one: use the first key until it hits its limit']], s.mode, (v) => call('settings:set', { mode: v })), h('p', { class: 'dim small' }, 'Either way, when a key hits its limit the next one takes over by itself and your work continues.'), h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: s.crossProvider, onchange: (e) => call('settings:set', { crossProvider: e.target.checked }) }), 'If every key here is used up, continue with my other providers'),
      h('h3', {}, 'Speech (voice commands and captions, works offline)'), Object.entries(wh.models).map(([k, v]) => h('div', { class: 'row' }, h('span', { style: 'width:220px' }, { base: 'Fast', small: 'Better', turbo: 'Best' }[k] + `, ${v.mb} MB`), wh.ready.includes(k) ? h('span', { class: 'st ready' }, 'Installed') : h('button', { class: 'btn', onclick: () => app.attempt(() => app.busy('Downloading speech model', async (pr) => { app.on.job = (j) => pr(j.x); await host.call('whisper:download', k); app.toast('Speech model ready'); draw(); })) }, 'Download'))), field('Language', h('input', { value: s.speechLanguage, title: 'auto, en, bn, hi, es ...', onchange: (e) => call('settings:set', { speechLanguage: e.target.value.trim().toLowerCase() || 'auto' }) })),
      h('h3', {}, 'Stock media keys (free from each site)'), [['pexels', 'Pexels', 'pexels.com/api'], ['pixabay', 'Pixabay', 'pixabay.com/api/docs']].map(([k, l, u]) => { const i = h('input', { type: 'password', class: 'grow', autocomplete: 'off', placeholder: s.stock?.[k] ? 'A key is saved' : `Get one at ${u}` }); return field(l, h('div', { class: 'row' }, i, h('button', { class: 'btn', onclick: () => i.value.trim() && call('stock:key', { source: k, text: i.value }) }, 'Save'), s.stock?.[k] ? btn('trash', 'Remove key', () => call('stock:key', { source: k, text: '' })) : null)); }),
      h('p', { class: 'dim' }, 'Keys are encrypted by Windows and stay on this PC. A Claude sign-in is kept in the VideoScrive folder on this PC. When you send a request, your timeline details go to the provider you chose, plus frames if you mark an area or the AI needs to look.'));
  }
  await draw(); return m;
}

// ---- Export
async function exportDialog(only) {
  let p = app.project; const range = !only && p.range, whole = p; let part = !!range; if (range) p = onlyRange(whole, range); if (only) { const clips = p.clips.filter((c) => only.includes(c.id)), t0 = Math.min(...clips.map((c) => c.start)); p = { ...p, clips: clips.map((c) => ({ ...c, start: c.start - t0, disabled: false })) }; }
  if (!projectDuration(p)) return app.toast('Add something to the timeline first', true); const info = await host.call('app:info'), jobs = [{ format: 'mp4_h264', height: p.height, quality: 'good', fps: p.fps }], body = h('div'), F = [['mp4_h264', 'MP4 (H.264), plays everywhere'], ['mp4_h265', 'MP4 (H.265), smaller'], ['mp4_av1', 'MP4 (AV1), smallest'], ['webm', 'WebM (VP9)'], ['mov_prores', 'MOV (ProRes), for more editing'], ['gif', 'GIF'], ['mp3', 'MP3, sound only'], ['wav', 'WAV, sound only']], EXT = { webm: 'webm', mov_prores: 'mov', gif: 'gif', mp3: 'mp3', wav: 'wav' }; let hw = info.nvenc;
  const m = modal('Export', body, { wide: true }), heights = [...new Set([4320, 2160, 1440, 1080, 720, 480, p.height, ...(p.height > p.width ? [3840, 1920, 1280] : [])])].sort((a, b) => b - a), RATES = ['24', '25', '30', '48', '50', '60', '100', '120'];
  // Ready settings for where the video goes. shape is width:height; a different project shape offers auto reframe first.
  const ratio = (k) => { const [a, b] = k.split(':').map(Number); return a / b; }, apply = (j, k) => { const [shape, format, height, quality] = MADE_FOR[k]; Object.assign(j, { format, height, quality, made: k, fps: Math.min(j.fps, 60) }); if (Math.abs(ratio(shape) - p.width / p.height) > 0.01) j.reframe = shape; else delete j.reframe; if (!heights.includes(height)) heights.push(height); };
  const draw = () => fill(body, ...jobs.map((j, i) => h('div', { class: 'fxbox' }, h('div', { class: 'row' }, select([['', 'Made for…'], ...Object.keys(MADE_FOR).map((k) => [k, k])], j.made || '', (v) => { if (v) apply(j, v); else delete j.made; draw(); })), j.reframe ? h('div', { class: 'row note' }, `${j.made} is ${j.reframe}, this project is ${p.width} x ${p.height}. `, h('button', { class: 'btn', onclick: () => { m.close(); app.runTool('auto_reframe', { aspect: j.reframe }).then(() => exportDialog(only)); } }, `Auto reframe to ${j.reframe} first`)) : null, h('div', { class: 'row' }, select(F, j.format, (v) => { j.format = v; draw(); }), /mp3|wav/.test(j.format) ? null : [select(heights.map((x) => [String(x), `${Math.round((x * p.width) / p.height / 2) * 2} x ${x}`]), String(j.height), (v) => { j.height = +v; }), select([...new Set([...RATES, String(p.fps)])].map((x) => [x, x + ' fps']), String(j.fps), (v) => { j.fps = +v; }), select([['draft', 'Small file'], ['good', 'Good'], ['best', 'Best quality']], j.quality, (v) => { j.quality = v; })], h('span', { class: 'grow' }), jobs.length > 1 ? btn('trash', 'Remove', () => { jobs.splice(i, 1); draw(); }) : null))), h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => { jobs.push({ ...jobs[jobs.length - 1] }); draw(); } }, icon('plus'), 'Add another version')), info.nvenc ? h('label', { class: 'row', style: 'margin:12px 0' }, h('input', { type: 'checkbox', checked: hw, onchange: (e) => { hw = e.target.checked; } }), 'Use the NVIDIA graphics card (faster)') : null, range ? h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: part, onchange: (e) => { part = e.target.checked; p = part ? onlyRange(whole, range) : whole; draw(); } }), 'Only the part between the in and out points') : null, h('p', { class: 'dim' }, `Length ${clock(projectDuration(p), p.fps, false)}`), h('div', { class: 'row end' }, h('button', { class: 'btn hot', onclick: go }, icon('export'), jobs.length > 1 ? `Export ${jobs.length} versions` : 'Export')));
  async function go() {
    const single = jobs.length === 1, list = []; for (const j of jobs) { const out = single ? await host.call('dialog:export', { name: p.name, ext: EXT[j.format] || 'mp4' }) : null; if (single && !out) return; list.push({ ...j, out, hardware: hw }); }
    m.close(); app.player.pause(); let last;
    for (const [i, j] of list.entries()) { try { j.out ||= await host.call('export:autoname', { name: p.name + (/mp3|wav/.test(j.format) ? '' : ` ${j.height}p`), format: j.format }); const f = await app.busy(single ? 'Exporting' : `Exporting ${i + 1} of ${list.length}`, (pr, job) => exportVideo(p, j, pr, job)); if (!f) { app.toast('Export stopped'); return; } last = f; } catch (e) { app.toast(e.message, true); } }
    if (last && (await confirmBox('Export finished', last, [['x', 'Close'], ['show', 'Show in folder', 'hot']])) === 'show') host.call('shell:show', last);
  }
  draw();
}

// ---- Preview overlay: move, resize, rotate, and mark areas
// Where a clip is drawn, as parts of the frame: its middle, size and angle.
function placed(c, t) {
  const p = app.project, m = p.media.find((x) => x.id === c.mediaId), lt = t - c.start, v = (k) => valueAt(c, k, lt), s = v('scale'); let w = s, hh = s;
  if (m?.width) { const f = Math.min(p.width / m.width, p.height / m.height); w = (m.width * f * s) / p.width; hh = (m.height * f * s) / p.height; } else if (c.shape) { w = c.shape.w * s; hh = c.shape.h * s; } else if (c.text) { const b = textBox(p, c); w = b.w * s; hh = b.h * s; }
  return { x: v('x'), y: v('y'), s, w: w * v('scaleX'), h: hh * v('scaleY'), a: v('rotation') };
}
// The top clip at a point of the picture.
function clipAt(over, e) {
  const b = over.getBoundingClientRect(), t = app.player.time, x = ((e.clientX - b.left) / b.width - 0.5) * b.width, y = ((e.clientY - b.top) / b.height - 0.5) * b.height, p = app.project;
  return [...p.tracks].reverse().filter((k) => k.type === 'video' && !k.hidden && !k.locked).flatMap((k) => p.clips.filter((c) => c.trackId === k.id && c.type !== 'adjust' && c.start <= t && endOf(c) > t)).find((c) => { const q = placed(c, t), a = (-q.a * Math.PI) / 180, dx = x - q.x * b.width, dy = y - q.y * b.height; return Math.abs(dx * Math.cos(a) - dy * Math.sin(a)) <= (q.w * b.width) / 2 && Math.abs(dx * Math.sin(a) + dy * Math.cos(a)) <= (q.h * b.height) / 2; });
}
// Press on a clip in the picture: drag moves, resizes or turns it while you watch; a click picks it; a double-click on a title edits its words.
let lastTap = {};
function grab(over, e, c, mode) {
  const t = app.player.time, b = over.getBoundingClientRect(), q = placed(c, t), lt = t - c.start, p = app.project, key = {}, cx = b.left + (0.5 + q.x) * b.width, cy = b.top + (0.5 + q.y) * b.height, d0 = Math.hypot(e.clientX - cx, e.clientY - cy) || 1; let out = null, frame = 0;
  const twice = mode === 'move' && lastTap.id === c.id && e.timeStamp - lastTap.at < 450; lastTap = { id: c.id, at: e.timeStamp }; if (twice && c.type === 'text') { lastTap = {}; e.preventDefault(); return ui.editText(c.id); }
  const put = () => { frame = 0; app.attempt(() => app.live(key, () => { for (const [k, val] of Object.entries(out)) { const f = c.keyframes[k]; if (f?.length) app.exec('set_keyframes', { clipId: c.id, prop: k, keyframes: [...f.filter((x) => Math.abs(x.t - lt) > 0.5 / p.fps), { t: lt, v: val }] }); else app.exec('set_clip', { clipIds: [c.id], props: { [k]: val } }); } })); };
  const move = (ev) => {
    if (!out && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 3) return;
    if (mode === 'move') { let x = q.x + (ev.clientX - e.clientX) / b.width, y = q.y + (ev.clientY - e.clientY) / b.height; if (Math.abs(x) < 0.012) x = 0; if (Math.abs(y) < 0.012) y = 0; out = { x, y }; }
    else if (mode === 'size') out = { scale: Math.min(20, Math.max(0.02, (q.s * Math.hypot(ev.clientX - cx, ev.clientY - cy)) / d0)) };
    else { let a = (Math.atan2(ev.clientX - cx, cy - ev.clientY) * 180) / Math.PI; if (Math.abs(a % 45) < 3) a = Math.round(a / 45) * 45; out = { rotation: a }; }
    live.busy = over; lastTap = {}; frame ||= requestAnimationFrame(put);
  };
  const up = (ev) => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); if (out) { cancelAnimationFrame(frame); live.busy = null; put(); } else if (mode === 'move') { const hit = clipAt(over, ev); if (hit && !app.sel.has(hit.id)) app.select([hit.id]); } };
  addEventListener('pointermove', move); addEventListener('pointerup', up);
}
function overlay(over) {
  const p = app.project, t = app.player.time, r = () => over.getBoundingClientRect(), kids = p.marks.filter((m) => m.rect && Math.abs(m.time - t) < 0.5).map((m) => h('div', { class: 'mk', style: `left:${m.rect.x * 100}%;top:${m.rect.y * 100}%;width:${m.rect.w * 100}%;height:${m.rect.h * 100}%` }, m.id));
  const seen = p.clips.filter((x) => app.sel.has(x.id) && p.tracks.find((k) => k.id === x.trackId).type === 'video'), c = seen.length === 1 && !app.player.playing && !app.marking && seen[0], ed = app.editing;
  if (ed) placeEditor(over);
  if (c && t >= c.start && t < endOf(c) && c.type !== 'adjust') {
    const q = placed(c, t), corner = (k) => h('b', { class: k, title: 'Drag to resize' });
    const box = h('div', { class: 'box', title: c.type === 'text' ? 'Drag to move. Double-click to change the words.' : null, style: `left:${(0.5 + q.x - q.w / 2) * 100}%;top:${(0.5 + q.y - q.h / 2) * 100}%;width:${q.w * 100}%;height:${q.h * 100}%;transform:rotate(${q.a}deg)` }, h('b', { class: 'rot', title: 'Drag to turn' }), ['nw', 'ne', 'sw', 'se'].map(corner));
    if (c.type === 'text' && !ed) kids.push(h('button', { class: 'btn edtext', style: `left:${(0.5 + q.x) * 100}%;top:${Math.min(90, (0.5 + q.y + q.h / 2) * 100)}%`, title: 'Change the words on the picture (Shift+T)', onpointerdown: (e) => e.stopPropagation(), onclick: () => ui.editText(c.id) }, icon('text'), 'Edit text'));
    box.addEventListener('pointerdown', (e) => {
      if (e.button || app.picking) return; e.stopPropagation(); const mode = e.target.className === 'rot' ? 'rot' : e.target.tagName === 'B' ? 'size' : 'move', top = mode === 'move' && clipAt(over, e);
      // A title lying over the selected clip is picked first.
      if (top && top.id !== c.id && ['text', 'shape'].includes(top.type)) { app.select([top.id]); return grab(over, e, top, 'move'); } grab(over, e, c, mode);
    }); kids.push(box);
  }
  // A selected hide area shows its box: drag or resize it on any frame and that exact frame gets a keyframe.
  const hc = c && c.type === 'adjust' && t >= c.start && t < endOf(c) && c.effects.find((q) => q.type === 'censor');
  if (hc) {
    const lt = t - c.start, b0 = hideBoxAt(hc, lt), keyed = BOX_KEYS.some((k) => hc.keys?.[k]?.length), here = keyed && BOX_KEYS.some((k) => hc.keys?.[k]?.some((f) => Math.abs(f.t - lt) < 0.5 / p.fps));
    const hb = h('div', { class: 'box hidebox' + (here ? ' key' : ''), title: keyed ? 'Drag to place the hide area on this frame (adds a keyframe here)' : 'Drag to move the hide area. Hold Alt to add a keyframe on this frame, so it can move over time.', style: `left:${b0.x * 100}%;top:${b0.y * 100}%;width:${b0.w * 100}%;height:${b0.h * 100}%` }, h('b', { title: 'Resize' }));
    hb.addEventListener('pointerdown', (e) => {
      e.stopPropagation(); const b = r(), size = e.target.tagName === 'B'; let out = null;
      const move = (ev) => { const dx = (ev.clientX - e.clientX) / b.width, dy = (ev.clientY - e.clientY) / b.height; out = size ? { ...b0, w: Math.max(0.01, b0.w + dx), h: Math.max(0.01, b0.h + dy) } : { ...b0, x: b0.x + dx, y: b0.y + dy }; Object.assign(hb.style, { left: out.x * 100 + '%', top: out.y * 100 + '%', width: out.w * 100 + '%', height: out.h * 100 + '%' }); };
      const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); if (!out) return; app.attempt(() => { if (keyed || e.altKey) app.exec('update_effect', { clipId: c.id, effectId: hc.id, keys: mergeBoxKeys(hc, [{ t: lt, ...out }], { near: 0.5 / p.fps }) }); else app.exec('update_effect', { clipId: c.id, effectId: hc.id, params: out }); }); };
      addEventListener('pointermove', move); addEventListener('pointerup', up);
    }); kids.push(hb);
  }
  over.classList.toggle('marking', !!app.marking || !!app.picking); if (app.safe) kids.push(h('div', { class: 'safe' }), h('div', { class: 'safe in' })); // The box for typing stays in place, so it keeps the cursor.
  const notes = markNotes(app, over); // a mark's note box stays in place, so typing keeps the cursor
  for (const k of [...over.children]) if (k !== ed?.el && !notes.has(k)) k.remove(); over.prepend(...kids.filter(Boolean)); notes.forEach((b) => { if (b.parentElement !== over) over.append(b); });
}
// Typing on the picture: a see-through text box lies exactly over the title, the picture itself shows every letter at once.
function placeEditor(over) {
  const { el, id } = app.editing, p = app.project, c = p.clips.find((x) => x.id === id); if (!c || app.player.playing || app.player.time < c.start || app.player.time >= endOf(c)) return ui.stopEdit();
  const s = c.text, q = placed(c, app.player.time), W = over.clientWidth, k = over.clientHeight / 1080;
  Object.assign(el.style, { left: (0.5 + q.x) * 100 + '%', top: (0.5 + q.y) * 100 + '%', maxWidth: W * 0.9 + 4 + 'px', transform: `translate(-50%,-50%) rotate(${q.a}deg) scale(${q.s * valueAt(c, 'scaleX', app.player.time - c.start)},${q.s * valueAt(c, 'scaleY', app.player.time - c.start)})`, font: `${s.italic ? 'italic ' : ''}${s.bold ? 'bold ' : ''}${s.size * k}px "${s.font.replace(/["\\]/g, '')}","Segoe UI Emoji",sans-serif`, lineHeight: String(s.lineHeight), letterSpacing: s.letterSpacing * k + 'px', textAlign: s.align || 'center' });
  if (el.parentElement !== over) over.append(el);
}
function setMarking(on, then) { app.marking = on; app.markThen = then; app.picking = null; document.querySelectorAll('.markb').forEach((b) => b.classList.toggle('on', on)); app.player.pause(); overlay($('.over')); if (on) app.toast('Draw a box on the picture around what you mean'); }

// ---- Editor
const ui = {
  aiSettings, exportDialog, save, open, record, setMarking, talk() { ui.panel('ai'); app.talk(); }, panel(tab, sub) { if (sub) setSub(tab, sub); app.side = tab; app.emit('side'); }, fullscreen() { if (document.fullscreenElement) return document.exitFullscreen(); const st = $('.stage'); fullControls(st); st.requestFullscreen(); },
  importMedia: () => app.attempt(async () => { const f = await host.call('dialog:media'); if (f.length) { await app.importFiles(f); app.tab = 'media'; app.emit('lib'); } }),
  goHome: async () => { if (await okToLeave()) { app.saved = app.project; home(); } }, newProject: () => ui.goHome(),
  replaceClip: () => app.attempt(async () => { const id = [...app.sel][0], f = await host.call('dialog:media'); if (!f.length) return; const [m] = await app.importFiles(f.slice(0, 1)); app.exec('replace_media', { clipId: id, mediaId: m.id, in: 0 }); }),
  mcp: () => mcpDialog(app),
  pickColor(fn) { app.player.pause(); app.marking = false; app.picking = fn; overlay($('.over')); app.toast('Click the picture to pick a color'); },
  editText(id) {
    const c = app.project.clips.find((x) => x.id === id); if (c?.type !== 'text') return; if (app.project.tracks.find((k) => k.id === c.trackId).locked) return app.toast('That track is locked', true);
    ui.stopEdit(); app.player.pause(); if (app.marking) setMarking(false); if (app.sel.size !== 1 || !app.sel.has(id)) app.select([id], true); app.showClip(id, true);
    const key = {}, el = h('textarea', { class: 'ontext', spellcheck: 'false', rows: 1, 'aria-label': 'Words on the picture', value: c.text.content, oninput: () => app.attempt(() => app.live(key, () => app.exec('set_text', { clipIds: [id], content: el.value }))), onpointerdown: (e) => e.stopPropagation(), onblur: () => ui.stopEdit(), onkeydown: (e) => { e.stopPropagation(); if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); ui.stopEdit(); } } });
    app.editing = { id, el }; overlay($('.over')); el.focus(); el.select();
  },
  stopEdit() { const e = app.editing; if (!e) return; app.editing = null; e.el.remove(); app.emit('project'); },
  setTool(k) { app.tool = k; $('.tl').dataset.tool = k; for (const b of document.querySelectorAll('[data-tool-button]')) b.classList.toggle('on', b.dataset.toolButton === k); },
  locate(id) { app.tab = 'media'; app.emit('lib', id); },
  async renameTrack(t) { const name = await askText('Rename track', 'Name', t.name); if (name) app.run('update_track', { trackId: t.id, name }); },
  trackMenu(x, y, t) { const up = (a) => () => app.run('update_track', { trackId: t.id, ...a }); menu(x, y, [['Rename track', () => ui.renameTrack(t)], ['Track height', [['Small', up({ height: 0.65 })], ['Normal', up({ height: 1 })], ['Large', up({ height: 1.7 })]]], ['Volume and balance', () => ui.mixer()], ['Close all gaps', () => app.run('close_gaps', { trackId: t.id })], null, ['Add video track', app.actions.addVideo.run], ['Add audio track', app.actions.addAudio.run], ['Delete track', () => app.run('remove_track', { trackId: t.id })]]); },
  mixer() {
    const body = h('div', { class: 'mixer' }), m = modal('Audio mixer', body, { wide: true, onclose: () => clearInterval(timer) }), bars = [], master = h('i');
    const strip = (t) => { const bar = h('i'); bars.push([bar, t.id]); const v = t.volume ?? 1, d = v <= 0.001 ? -60 : 20 * Math.log10(v), put = (a) => { app.run('update_track', { trackId: t.id, ...a }); draw(); }; return h('div', { class: 'strip' }, h('b', { class: 'cut' }, t.name.replace(/^([VA])(\d+)$/, (_, k, n) => (k === 'V' ? 'Video ' : 'Audio ') + n)), h('div', { class: 'fader' }, h('input', { type: 'range', min: -60, max: 12, step: 0.5, value: d, 'aria-label': `${t.name} volume`, onchange: (e) => put({ volume: +e.target.value <= -60 ? 0 : Math.min(4, 10 ** (+e.target.value / 20)) }), ondblclick: () => put({ volume: 1 }) }), h('span', { class: 'vu' }, bar)), h('span', { class: 'dim' }, `${d.toFixed(1)} dB`), h('input', { type: 'range', min: -100, max: 100, value: (t.pan || 0) * 100, title: 'Balance, double-click for the middle', 'aria-label': `${t.name} balance`, onchange: (e) => put({ pan: +e.target.value / 100 }), ondblclick: () => put({ pan: 0 }) }), h('button', { class: 'btn' + (t.muted ? ' on' : ''), onclick: () => put({ muted: !t.muted }) }, 'Mute')); };
    const draw = () => { bars.length = 0; fill(body, app.project.tracks.map(strip), h('div', { class: 'strip' }, h('b', {}, 'All'), h('div', { class: 'fader' }, h('span', { class: 'vu' }, master)), h('button', { class: 'btn', onclick: () => app.player.toggle() }, 'Play or pause'))); };
    const timer = setInterval(() => { for (const [b, id] of bars) b.style.transform = `scaleY(${Math.min(1, app.player.busLevel(id))})`; master.style.transform = `scaleY(${Math.min(1, app.player.level)})`; }, 60); draw(); return m;
  },
  toggleScopes() { const old = $('.scopes'); if (old) old.remove(); else $('.view').insertBefore(scopes(app), $('.scrub')); },
  translate() { const to = h('input', { value: 'Bangla', 'aria-label': 'Language' }), m = modal('Translate captions', [h('p', { class: 'dim' }, 'Your AI provider rewrites every caption in this language. One Undo brings the old ones back.'), field('Language', to), h('div', { class: 'row end' }, h('button', { class: 'btn hot', onclick: () => { const l = to.value.trim(); if (!l) return; m.close(); ui.panel('ai'); app.ask(`Translate the words of every caption and text clip on the timeline into ${l}. Change only the content of each clip and keep its timing and style.`); } }, 'Translate'))]); },
  shortcuts() { return shortcutsDialog(app); },
};
// Drag the edge between two areas to resize them. The size is remembered.
function splitter(cls, prop, axis, sign, min, max) {
  const saved = localStorage.getItem(prop); if (saved) document.documentElement.style.setProperty(prop, saved);
  return h('div', { class: 'split ' + cls, title: 'Drag to change the size. Double-click for the normal size.', ondblclick: () => { document.documentElement.style.removeProperty(prop); localStorage.removeItem(prop); }, onpointerdown: (e) => { e.preventDefault(); const box = e.target.parentElement.getBoundingClientRect(), from = axis === 'x' ? box.width : box.height, at = axis === 'x' ? e.clientX : e.clientY, move = (ev) => { const v = Math.min(max(), Math.max(min, from + sign * ((axis === 'x' ? ev.clientX : ev.clientY) - at))) + 'px'; document.documentElement.style.setProperty(prop, v); localStorage.setItem(prop, v); }, up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); }; addEventListener('pointermove', move); addEventListener('pointerup', up); } });
}
function editor() {
  app.on = {}; app.tool = 'select'; const act = app.actions, tb = (ic, k, cls) => { const b = btn(ic, act[k].label + (act[k].keys ? ` (${act[k].keys})` : ''), () => (act[k].on() ? act[k].run() : app.toast(act[k].hint || 'Select a clip first', true)), cls); b.dataset.act = k; return b; }, drop = (e, items) => { const b = e.currentTarget.getBoundingClientRect(); menu(b.left, b.bottom + 4, items, undefined, { below: true }); };
  const canvas = app.canvas, over = h('div', { class: 'over' }), frame = h('div', { class: 'frame' }, canvas, over), stage = h('div', { class: 'stage' }, frame), time = h('span', { class: 'time' }), play = h('button', { class: 'bigplay', title: 'Play or pause (Space)', 'aria-label': 'Play or pause', onclick: act.play.run }, icon('play')), meter = h('i'), pane = h('div', { class: 'pane' }), tl = h('div', { class: 'tl' }), tabs = h('div', { class: 'tabs', role: 'tablist' });
  const name = h('input', { class: 'pname', value: app.project.name, 'aria-label': 'Project name', onchange: (e) => app.run('update_project', { name: e.target.value || 'Untitled' }) }), scrub = h('input', { type: 'range', class: 'scrub', min: 0, max: 1, step: 'any', value: 0, 'aria-label': 'Position', oninput: (e) => { app.player.pause(); app.player.seek(+e.target.value); } }), zoom = h('input', { type: 'range', class: 'zoom', min: Math.log(0.5), max: Math.log(1440), step: 'any', 'aria-label': 'Timeline zoom', oninput: (e) => app.timeline.zoom(Math.exp(+e.target.value) / app.timeline.pps) });
  const lib = buildLibrary(app, ui), ratios = [['16:9', 1920, 1080], ['9:16', 1080, 1920], ['1:1', 1080, 1080], ['4:5', 1080, 1350], ['21:9', 2560, 1080]];
  root.replaceChildren(h('div', { class: 'ed' },
    h('div', { class: 'top' }, h('span', { class: 'brand' }, h('img', { src: 'logo.svg', alt: '' }), 'VideoScrive'), h('nav', { class: 'menubar' }, Object.keys(MENUS).map((k) => h('button', { onclick: (e) => drop(e, menuItems(app, MENUS[k])), onpointerenter: (e) => { if ($('.menu.bar')) { drop(e, menuItems(app, MENUS[k])); $('.menu').classList.add('bar'); } }, onpointerup: () => setTimeout(() => $('.menu')?.classList.add('bar')) }, k))), h('span', { class: 'grow' }), name, h('span', { class: 'grow' }), tb('home', 'home'), tb('save', 'save'), tb('cube', 'three3d', 'three-btn'), tb('gear', 'aiSettings'), h('button', { class: 'btn hot', onclick: () => exportDialog() }, icon('export'), 'Export')),
    h('div', { class: 'left' }, lib.rail, lib.panel, splitter('v', '--libw', 'x', 1, 300, () => innerWidth - 260 - ($('.side')?.offsetWidth || 350))),
    h('section', { class: 'view' }, h('div', { class: 'vtop' }, h('div', { class: 'subs' }, h('button', { class: 'on' }, 'Timeline'), h('button', { title: 'Watch the original file of the selected clip', onclick: () => (act.matchFrame.on() ? act.matchFrame.run() : app.toast('Select a clip that comes from a file', true)) }, 'Source')), h('span', { class: 'grow' }), tb('compare', 'compare'), tb('scope', 'scopes'), select([['0.25', 'Quarter'], ['0.5', 'Half'], ['1', 'Full']], String(app.player.quality), (v) => { app.player.quality = +v; app.player.invalidate(); }), h('button', { class: 'ib', title: 'Player settings', 'aria-label': 'Player settings', onclick: (e) => drop(e, [[app.safe ? 'Hide safe areas' : 'Show safe areas', () => { app.safe = !app.safe; overlay(over); }], ...menuItems(app, ['full', 'snapshot', 'renderPreview'])]) }, icon('gear'))), stage, scrub,
      h('div', { class: 'play' }, tb('prev', 'prev'), play, tb('next', 'next'), tb('stop', 'stop'), tb('loop', 'playRange'), tb('markarea', 'markArea', 'markb'), h('span', { class: 'grow' }), time, h('span', { class: 'grow' }), h('button', { class: 'ib', title: 'Frame shape', onclick: (e) => drop(e, ratios.map(([l, w, hh]) => [l, () => app.run('update_project', { width: w, height: hh })])) }, 'Ratio'), tb('inpoint', 'setIn'), tb('outpoint', 'setOut'), tb('mark', 'markArea', 'markb'), tb('camera', 'snapshot'), btn('sound', 'Sound on or off', (e) => { app.player.audio(); const on = app.player.master.gain.value === 0; app.player.master.gain.value = on ? 1 : 0; e.currentTarget.replaceChildren(icon(on ? 'sound' : 'mute')); }), tb('full', 'full'))),
    h('section', { class: 'side' }, splitter('v l', '--sidew', 'x', -1, 260, () => innerWidth - 260 - ($('.left')?.offsetWidth || 380)), tabs, pane), tl));
  tl.append(splitter('hz', '--tlh', 'y', -1, 130, () => innerHeight - 244), bar());
  // ---- The row above the timeline. Every button can be hidden from its last menu.
  function bar() {
    const squeezed = [], hidden = new Set(JSON.parse(localStorage.getItem('toolbar') || '[]')), row = h('div', { class: 'tbar' }), toolKey = (ic, k) => { const b = btn(ic, `${act[k].label}${act[k].keys ? ` (${act[k].keys})` : ''}`, act[k].run, app.tool === (k === 'rangeTool' ? 'range' : k) ? 'on' : ''); b.dataset.toolButton = k === 'rangeTool' ? 'range' : k; return b; };
    const many = (ic, title, items) => h('button', { class: 'ib', title, 'aria-label': title, onclick: (e) => { const l = items(); l ? drop(e, l) : app.toast('Select a clip first', true); } }, icon(ic)), tl0 = () => app.timeline;
    const left = [['Select tool', toolKey('pointer', 'select')], ['Quick split tool', toolKey('blade', 'blade')], ['Range tool', toolKey('range', 'rangeTool')], null, ['Undo', tb('undo', 'undo')], ['Redo', tb('redo', 'redo')], null, ['Delete', tb('trash', 'delete')], ['Split', tb('cut', 'split')], ['Trim start', tb('trimstart', 'trimStart')], ['Trim end', tb('trimend', 'trimEnd')], null, ['Crop', tb('crop', 'cropZoom')], ['Text', tb('text', 'text')], ['Shapes', many('pen', 'Draw a shape', () => ['rect', 'round_rect', 'ellipse', 'triangle', 'star', 'arrow', 'line', 'bubble', 'ring'].map((k) => [nice(k), () => { const r = app.run('add_shape', { shape: k, start: app.player.time }); if (r) app.select([r.id]); }]))], ['Speed', many('speed', 'Speed', () => app.sel.size && menuItems(app, ['SPEED'])[0][1])], ['Duration', tb('clock', 'duration')], ['Keyframe', tb('key', 'keyframe')], ['Auto color', tb('looks', 'autoColor')], ['Detach audio', tb('detach', 'detach')], ['Text to speech', tb('speak', 'tts')],
      ['Freeze frame', tb('freeze', 'freeze')], ['Remove background', tb('person', 'cutout')], ['Motion tracking', tb('target', 'follow')], ['Stabilize', tb('steady', 'stabilize')], ['Reverse', tb('reverse', 'reverse')], ['Rotate', tb('rotate', 'rotate')], ['Speech to text', tb('captions', 'speech')], ['Remove silence', tb('silence', 'silence')], ['Reduce noise', tb('noise', 'denoise')], ['Audio gain', tb('gain', 'gain')], ['Group', tb('group', 'group')], ['Compound clip', tb('compound', 'compound')], ['Replace', tb('replace', 'replace')], ['Adjustment layer', tb('layer', 'adjustment')],
      ['More', many('more', 'More tools', () => { const more = [...squeezed, null, ...['enhance', 'faces', 'vocals', 'beats', 'level', 'translate', 'smooth', 'palette']]; return menuItems(app, squeezed.length ? more : more.slice(1)); })]];
    const right = [['AI', h('button', { class: 'ib aib', title: 'AI editor (F8)', onclick: act.ai.run }, icon('spark'), 'AI')], ['Voice command', tb('mic', 'voice')], null, ['Render preview', tb('render', 'renderPreview')], ['Marker', tb('flag', 'marker')], ['Voiceover', tb('record', 'voiceover')], ['Audio mixer', tb('mixer', 'mixer')], null, ['Fit timeline', tb('fit', 'fit')], ['Zoom', [h('button', { class: 'ib', title: 'Zoom out', 'aria-label': 'Zoom out', onclick: act.zoomOut.run }, '−'), zoom, h('button', { class: 'ib', title: 'Zoom in', 'aria-label': 'Zoom in', onclick: act.zoomIn.run }, '+')]], ['Sound level', h('span', { class: 'meter', title: 'Sound level' }, meter)]];
    const names = [...left, ...right].filter(Boolean).map((x) => x[0]), show = (l) => l.filter((x) => !x || !hidden.has(x[0])).filter((x, i, a) => x || (i && a[i - 1])).map((x) => (x ? x[1] : h('i', { class: 'sep' }))), redo = () => { localStorage.setItem('toolbar', JSON.stringify([...hidden])); row.replaceWith(bar()); app.emit('project'); };
    const settings = many('gear', 'Timeline settings', () => { const t = tl0(), size = (v) => () => app.attempt(() => app.group(() => app.project.tracks.forEach((k) => app.exec('update_track', { trackId: k.id, height: v })))); return [[(t.view.pics ? 'Hide' : 'Show') + ' pictures on clips', () => t.keep({ pics: !t.view.pics })], [(t.view.waves ? 'Hide' : 'Show') + ' sound waves', () => t.keep({ waves: !t.view.waves })], ['Track height', [['Small', size(0.65)], ['Normal', size(1)], ['Large', size(1.7)]]], null, ['Choose buttons', () => { const m = modal('Buttons above the timeline', [h('div', { class: 'keys' }, names.map((n) => h('label', { class: 'row check' }, h('input', { type: 'checkbox', checked: !hidden.has(n), onchange: (e) => (e.target.checked ? hidden.delete(n) : hidden.add(n)) }), n))), h('div', { class: 'row end' }, h('button', { class: 'btn', onclick: () => { hidden.clear(); m.close(); redo(); } }, 'Show all'), h('button', { class: 'btn hot', onclick: () => { m.close(); redo(); } }, 'Done'))]); }]]; });
    row.append(...show(left).flat(), h('span', { class: 'grow' }), ...show(right).flat(), settings);
    // Buttons that do not fit this window width move into the More menu, the last ones first.
    const fold = left.filter((x) => x && !hidden.has(x[0]) && x[1].dataset.act).map((x) => x[1]), fitBar = () => { squeezed.length = 0; fold.forEach((b) => { b.hidden = false; }); for (let i = fold.length - 1; i >= 0 && row.scrollWidth > row.clientWidth; i--) { fold[i].hidden = true; squeezed.unshift(fold[i].dataset.act); } };
    new ResizeObserver(fitBar).observe(row); return row;
  }
  app.timeline = new Timeline(tl, app);
  const fit = () => { const p = app.project, b = stage.getBoundingClientRect(), k = Math.min((b.width - 16) / p.width, (b.height - 16) / p.height); frame.style.width = Math.max(10, p.width * k) + 'px'; frame.style.height = Math.max(10, p.height * k) + 'px'; }; new ResizeObserver(fit).observe(stage);
  over.addEventListener('pointerdown', (e) => {
    if (app.picking) { const b = over.getBoundingClientRect(), x = Math.min(0.999, Math.max(0, (e.clientX - b.left) / b.width)), y = Math.min(0.999, Math.max(0, (e.clientY - b.top) / b.height)), g = new OffscreenCanvas(1, 1).getContext('2d'), fn = app.picking; g.drawImage(app.canvas, Math.floor(x * app.canvas.width), Math.floor(y * app.canvas.height), 1, 1, 0, 0, 1, 1); app.picking = null; over.classList.remove('marking'); fn(...[...g.getImageData(0, 0, 1, 1).data].slice(0, 3), x, y); return; }
    if (!app.marking) { const hit = clipAt(over, e); app.select(hit ? [hit.id] : []); if (hit && !e.button) grab(over, e, hit, 'move'); return; }
    const b = over.getBoundingClientRect(), n = (ev) => [Math.min(1, Math.max(0, (ev.clientX - b.left) / b.width)), Math.min(1, Math.max(0, (ev.clientY - b.top) / b.height))], [x0, y0] = n(e), d = h('div', { class: 'mk' }); over.append(d); let rect = { x: x0, y: y0, w: 0, h: 0 };
    const move = (ev) => { const [x, y] = n(ev); rect = { x: Math.min(x, x0), y: Math.min(y, y0), w: Math.abs(x - x0), h: Math.abs(y - y0) }; Object.assign(d.style, { left: rect.x * 100 + '%', top: rect.y * 100 + '%', width: rect.w * 100 + '%', height: rect.h * 100 + '%' }); }, up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); if (rect.w < 0.02 || rect.h < 0.02) rect = { x: Math.max(0, x0 - 0.05), y: Math.max(0, y0 - 0.05), w: 0.1, h: 0.1 }; rect.w = Math.min(rect.w, 1 - rect.x); rect.h = Math.min(rect.h, 1 - rect.y); app.marking = false; document.querySelectorAll('.markb').forEach((b) => b.classList.remove('on')); const made = app.run('add_mark', { time: app.player.time, rect }); document.querySelectorAll('.toast').forEach((x) => { if (/Draw a box on the picture/.test(x.textContent)) x.remove(); }); if (app.markThen) ui.panel(...app.markThen); else if (made?.markId) { if (!document.fullscreenElement) ui.panel('ai'); overlay(over); focusNote(made.markId); } }; addEventListener('pointermove', move); addEventListener('pointerup', up);
  });
  let queued, sig = '', held = ''; const side = () => {
    // While a value is being dragged or typed, the panel stays as it is, so the control keeps the mouse and the cursor.
    const now = [app.side, [...app.sel].join(), app.tsel?.id].join('|'); if (live.busy && now === held) return; held = now;
    const list = tabsFor(app); if (!list.some(([k]) => k === app.side)) app.side = list[1][0];
    fill(tabs, list.map(([k, l]) => h('button', { role: 'tab', 'data-s': k, class: k === app.side ? 'on' : '', onclick: () => ui.panel(k) }, k === 'ai' ? icon('spark') : null, l))); pane.className = 'pane' + (app.side === 'ai' ? ' ai' : '');
    if (app.side === 'ai') { if (!pane.querySelector('.aitabs')) aiPane(pane); } else paintProps(app, pane, app.side);
  };
  const later = () => { if (app.side === 'ai' || queued || live.busy) return; queued = setTimeout(() => { queued = null; if (app.side !== 'ai' && !live.busy && !pane.contains(document.activeElement?.closest('textarea,input[type=number],input[list]'))) side(); }, 120); };
  Object.assign(app.on, { zoom: (v) => { zoom.value = Math.log(v); }, side, lib: lib.paint, settings: () => { if (app.side === 'ai') { const text = $('.ask textarea')?.value; aiPane(pane); $('.ask textarea').value = text || ''; } }, play: () => { play.replaceChildren(icon(app.player.playing ? 'pause' : 'play')); overlay(over); later(); }, level: () => { meter.style.transform = `scaleX(${Math.min(1, app.player.level)})`; },
    time: () => { const d = projectDuration(app.project); time.textContent = `${clock(app.player.time, app.project.fps)} / ${clock(d, app.project.fps)}`; scrub.max = d || 1; scrub.value = app.player.time; app.timeline.position(); if (!app.player.playing) { overlay(over); later(); } },
    project: () => { if (live.busy !== over) app.timeline.render(); zoom.value = Math.log(app.timeline.pps); fit(); overlay(over); app.emit('time'); app.emit('marks'); side(); const now = app.project.media.map((m) => m.id + m.name + (m.folder || '') + app.project.clips.some((c) => c.mediaId === m.id)).join(); if (['media', 'audio'].includes(app.tab) && sig !== now) { sig = now; lib.paint(); } for (const b of document.querySelectorAll('[data-act]')) b.classList.toggle('dimmed', !act[b.dataset.act].on()); if (document.activeElement !== name) name.value = app.project.name; title(); } });
  side(); lib.paint(); app.emit('project');
}
addEventListener('keydown', (e) => {
  if (!$('.ed') || $('.shade') || $('.menu')) return; const typing = e.target.closest?.('input:not([type=range]):not([type=checkbox]),textarea,select'), keys = combo(e);
  const a = Object.values(app.actions).find((x) => x.keys === keys) || (keys === 'Ctrl+Shift+Z' ? app.actions.redo : null);
  if (!a || (typing && !['Ctrl+S', 'Ctrl+Shift+S', 'Ctrl+O', 'Ctrl+N', 'Ctrl+E', 'Ctrl+I', 'F1', 'F8', 'F9'].includes(keys))) return;
  if (keys === 'Space' && e.target.closest?.('button,summary,[role=button]')) e.target.blur();
  e.preventDefault(); if (a.on()) a.run();
});
addEventListener('dragover', (e) => e.preventDefault()); addEventListener('drop', (e) => { e.preventDefault(); if (!e.defaultPrevented || !$('.ed')) return; if (e.dataTransfer.files.length && !e.target.closest('.tl')) app.attempt(() => app.importFiles([...e.dataTransfer.files].map((f) => host.pathOf(f)))); });

host.on('app:open', (f) => open(f)); host.call('app:pending').then((f) => { if (f) open(f); }).catch(() => {}); host.on('job', (j) => app.emit('job', j)); host.on('ai:notice', (n) => app.toast(n.t)); host.on('app:closing', async () => { if (!$('.ed') || (await okToLeave())) host.call('app:close').catch(() => window.close()); });
app.canvas = document.createElement('canvas'); app.agent = new Agent(app); app.voice = new Voice(app); app.player = new Player(app.canvas, app); app.load = load; app.runTool = runTool; app.find = find; app.home = home; app.ui = ui; app.actions = makeActions(app, ui);
live.run = (k, f) => app.live(k, f); app.ripple = localStorage.getItem('magnet') !== '0' && !new URLSearchParams(location.search).has('selftest'); app.unlinked = localStorage.getItem('link') === '0';
app.settings = await host.call('settings:get'); app.runTools = connectAI(app, { dirty, load, save: saveAt, asleep: () => !$('.ed') }).catch((e) => app.toast(e.message, true)); document.body.append(h('datalist', { id: 'fonts' }, SYSTEM_FONTS.map((f) => h('option', { value: f })))); await loadContent(app);
if (new URLSearchParams(location.search).has('selftest')) { await app.contentReady; await app.fontsReady; (await import('./selftest.js')).run(app); } else await home();
