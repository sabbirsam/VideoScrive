// Feature: 3D motion graphics (Three.js), for people and for AI.
// - AI > 3D motion graphics (Three.js): turn 3D on or off (off by default) and pick the defaults.
// - Tools/AI > New 3D scene: make a 3D clip by hand from a template, with fields, look, quality and a live preview.
// - Tools > Edit 3D scene: change a 3D clip later in the same window.
// The scenes themselves are motion scenes with `three` options (feat-scenes.js); AI apps use the same tools over MCP.
import { TEMPLATES, findTemplate, resolveScene, is3d, with3d } from './feat-scenes.js';
import * as UI from './ui.js'; // the windows use the full UI kit, not the smaller set the menu passes

const LOOKS = [['studio', 'Studio', 'Dark studio, soft key light, gentle glow'], ['product', 'Product', 'Bright white set, clean shadows'], ['neon', 'Neon', 'Night, pink and cyan lights, strong glow'], ['cinematic', 'Cinematic', 'Warm key, cool rim, haze'], ['sunset', 'Sunset', 'Low orange sun, purple fill']];
const QUALITY = [['draft', 'Draft (fastest)'], ['high', 'High'], ['ultra', 'Ultra (sharpest, slower)']];
const MATERIALS = ['gold', 'chrome', 'metal', 'glass', 'plastic', 'matte', 'glow'];
const label = (k) => k.replace(/([a-z])([A-Z0-9])/g, '$1 $2').replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
const isColor = (k, v) => /colou?r|accent|background|panel/i.test(k) && typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const templates3d = () => TEMPLATES.filter(is3d);

// ---- AI > 3D motion graphics (Three.js): the settings window.
async function settingsWindow(app) {
  const x = UI, { h, modal, field, select } = UI;
  let s = await host.call('three:get');
  const save = async (v) => { s = await host.call('three:set', v); changed(app); draw(); };
  const body = h('div');
  const draw = () => {
    const look = h('div', { class: 'row', style: 'flex-wrap:wrap;gap:6px' }, LOOKS.map(([v, l, about]) => h('button', { class: 'btn' + (s.look === v ? ' hot' : ''), title: about, 'aria-pressed': String(s.look === v), onclick: () => save({ look: v }) }, l)));
    const check = (k, text) => h('label', { class: 'row check' }, h('input', { type: 'checkbox', checked: !!s[k], onchange: (e) => save({ [k]: e.target.checked }) }), text);
    const expo = h('input', { type: 'range', min: 0.4, max: 2, step: 0.05, value: s.exposure, 'aria-label': 'Brightness', onchange: (e) => save({ exposure: +e.target.value }) });
    x.fill(body,
      h('label', { class: 'row check', style: 'font-weight:600;font-size:15px' }, h('input', { type: 'checkbox', checked: s.enabled, 'aria-label': 'Turn on 3D motion graphics', onchange: (e) => save({ enabled: e.target.checked }) }), 'Turn on 3D motion graphics'),
      h('p', { class: 'dim' }, s.enabled
        ? 'On. Make 3D titles, logos, product turntables, glass cards and particle intros by hand (New 3D scene), or ask an AI. Claude and other AI apps use it over MCP too.'
        : 'Off. 3D scenes use Three.js and the graphics card, so they are off until you need them. Normal motion scenes work either way.'),
      h('fieldset', { disabled: !s.enabled, style: 'border:0;padding:0;margin:0' + (s.enabled ? '' : ';opacity:.5') },
        field('Default look', look),
        field('Quality', select(QUALITY, s.quality, (v) => save({ quality: v }))),
        field('Effects', h('div', { class: 'row', style: 'flex-wrap:wrap;gap:14px' }, check('bloom', 'Glow'), check('shadows', 'Soft shadows'), check('dof', 'Depth of field'), check('fog', 'Haze'))),
        field('Brightness', expo),
        h('p', { class: 'dim' }, 'New 3D scenes start with these. Each scene can still pick its own look and quality. Draft renders fastest for trying ideas; switch to High or Ultra for the final video.')),
      h('div', { class: 'row end' },
        h('button', { class: 'btn', onclick: () => { m.close(); app.actions.three3dNew?.run(); }, disabled: !s.enabled }, 'New 3D scene…'),
        h('button', { class: 'btn hot', onclick: () => m.close() }, 'Done')));
  };
  const m = modal('3D motion graphics (Three.js)', body, { wide: false });
  draw();
  return m;
}

// ---- New / Edit 3D scene: made by hand, no code needed.
async function sceneWindow(app, { media } = {}) {
  const x = UI, { h, modal, field, select } = UI;
  const saved = await host.call('three:get');
  const old = media?.scene;
  const fonts = await host.call('scenes:fonts').catch(() => []);
  const st = {
    template: old?.template && is3d(TEMPLATES.find((t) => t.name === old.template)) ? old.template : 'title_3d',
    vars: { ...(old?.vars || {}) }, look: old?.three?.look, quality: old?.three?.quality || saved.quality, duration: old?.duration,
  };
  const pickT = (name) => { const t = findTemplate(name); st.template = t.name; st.vars = { ...t.vars, ...(old?.template === t.name ? old.vars : {}) }; st.look = (old?.template === t.name && old.three?.look) || t.three?.look || saved.look; st.duration = (old?.template === t.name && old.duration) || t.duration; };
  pickT(st.template);
  const body = h('div', { class: 'three-win' }), pic = h('img', { alt: '3D preview', style: 'position:absolute;inset:0;width:100%;height:100%;object-fit:contain;display:none' });
  const hint = h('div', { class: 'dim', style: 'position:absolute;inset:0;display:grid;place-items:center;text-align:center;padding:20px' }, '');
  const box = h('div', { style: 'position:relative;width:100%;aspect-ratio:16/9;border-radius:10px;background:#111;overflow:hidden' }, hint, pic);
  pic.addEventListener('load', () => { pic.style.display = 'block'; hint.textContent = ''; hint.style.background = ''; });
  pic.addEventListener('error', () => { pic.style.display = 'none'; });
  // While 3D is off the preview shows a small designed card instead of an empty box.
  const showOff = () => {
    pic.style.display = 'none'; pic.removeAttribute('src'); note.textContent = '';
    const cube = x.icon('cube'); Object.assign(cube.style, { width: '64px', height: '64px', color: '#f5a524', filter: 'drop-shadow(0 0 14px rgba(245,165,36,.55))' });
    x.fill(hint, h('div', { class: 'three-off', style: 'display:grid;justify-items:center;gap:10px;max-width:82%' }, cube,
      h('b', { style: 'font-size:19px;color:#fff' }, '3D preview is off'),
      h('span', { style: 'color:#c9ccd4;font-size:13.5px;line-height:1.45' }, findTemplate(st.template).about),
      h('button', { class: 'btn hot', style: 'margin-top:4px', onclick: () => setOn(true) }, 'Turn on 3D')));
    hint.style.background = 'radial-gradient(60% 70% at 50% 40%, rgba(245,165,36,.16), transparent 70%), linear-gradient(160deg, #1b1d26, #111216)';
  };
  const showHint = (text) => { hint.style.background = '';  pic.style.display = 'none'; pic.removeAttribute('src'); hint.textContent = text; note.textContent = ''; };
  const note = h('p', { class: 'dim', role: 'status', style: 'min-height:1.2em;margin:6px 0' });
  const at = h('input', { type: 'range', min: 0, max: st.duration, step: 0.05, value: Math.min(2.4, st.duration * 0.6), 'aria-label': 'Preview time' });
  const scene = () => resolveScene({ template: st.template, vars: st.vars, duration: +st.duration || findTemplate(st.template).duration, three: { look: st.look, quality: st.quality } });
  let busy = 0, again = false;
  const preview = async () => {
    if (!saved.enabled) { showOff(); return; }
    if (!pic.getAttribute('src')) { hint.style.background = ''; hint.textContent = 'Drawing the preview…'; }
    if (busy) { again = true; return; } busy = 1; note.textContent = 'Drawing preview…';
    try {
      const s = await with3d(scene()), t = Math.min(+at.value, s.duration - 0.05);
      const r = await host.call('scenes:render', { ...s, three: { ...s.three, quality: 'draft' }, width: 640, height: 360, fps: 10, still: t });
      pic.src = r.png; note.textContent = `Preview at ${t.toFixed(1)} s (draft quality). The video uses ${QUALITY.find((q) => q[0] === st.quality)?.[1] || st.quality}.`;
    } catch (e) { const msg = String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''); note.textContent = msg; if (!pic.getAttribute('src')) showHint('No preview: ' + msg); }
    finally { busy = 0; if (again) { again = false; preview(); } }
  };
  let timer; const soon = () => { clearTimeout(timer); timer = setTimeout(preview, 350); };
  at.addEventListener('change', preview);

  // One input per template value, chosen from its name and type.
  const input = (k, v) => {
    const set = (val) => { st.vars[k] = val; soon(); };
    if (Array.isArray(v) && v.some((o) => o && typeof o === 'object')) { const ta = h('textarea', { rows: 6, spellcheck: 'false', 'aria-label': label(k), style: 'font-family:Consolas,monospace;font-size:12px' }, JSON.stringify(v, null, 1)); ta.addEventListener('input', () => { try { set(JSON.parse(ta.value)); ta.style.outline = ''; } catch { ta.style.outline = '1px solid #e0705f'; } }); return ta; }
    if (Array.isArray(v)) return h('textarea', { rows: Math.max(3, v.length), 'aria-label': label(k), oninput: (e) => set(e.target.value.split('\n').map((l) => l.trim()).filter(Boolean)) }, v.join('\n'));
    if (isColor(k, v)) return h('input', { type: 'color', value: v, 'aria-label': label(k), oninput: (e) => set(e.target.value) });
    if (typeof v === 'number') return h('input', { type: 'number', value: v, 'aria-label': label(k), onchange: (e) => set(+e.target.value) });
    if (k === 'material' || k === 'rim') return select(MATERIALS, v || 'gold', set);
    if (k === 'device') return select([['phone', 'Phone'], ['tablet', 'Tablet'], ['monitor', 'Monitor (wide screenshots)']], v || 'phone', set);
    if (k === 'side') return select([['left', 'Left'], ['right', 'Right']], v || 'left', set);
    if (k === 'font') return h('div', {}, h('input', { list: 'three-fonts', value: v, 'aria-label': 'Font', onchange: (e) => set(e.target.value) }), h('datalist', { id: 'three-fonts' }, fonts.map((f) => h('option', { value: f }))));
    if (k === 'image') {
      const path = h('input', { value: v || '', placeholder: 'No picture: a letter or colour is used', 'aria-label': 'Picture', class: 'grow', onchange: (e) => set(e.target.value.trim()) });
      return h('div', { class: 'row' }, path, h('button', { class: 'btn', onclick: async () => { const f = await host.call('scenes:pick', { kind: 'image' }); if (f) { path.value = f; set(f); } } }, 'Choose…'), h('button', { class: 'btn', title: 'No picture', onclick: () => { path.value = ''; set(''); } }, 'Clear'));
    }
    return h('input', { value: v == null ? '' : v, 'aria-label': label(k), oninput: (e) => set(e.target.value) });
  };
  const fields = h('div');
  const cards = h('div', { style: 'display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:10px' });
  const draw = () => {
    x.fill(cards, templates3d().map((t) => h('button', { class: 'btn' + (t.name === st.template ? ' hot' : ''), 'aria-pressed': String(t.name === st.template), title: t.about, style: 'white-space:normal;height:auto;padding:8px 6px;line-height:1.25', onclick: () => { pickT(t.name); at.max = st.duration; at.value = Math.min(2.4, st.duration * 0.6); draw(); preview(); } }, label(t.name.replace(/_3d$/, '')).replace('Product spin', 'Product turntable'))));
    const t = findTemplate(st.template);
    x.fill(fields,
      h('p', { class: 'dim', style: 'margin:0 0 6px' }, t.about),
      Object.entries(st.vars).map(([k, v]) => field(label(k), input(k, v))),
      field('Look', select(LOOKS.map(([v, l]) => [v, l]), st.look, (v) => { st.look = v; soon(); })),
      field('Quality', select(QUALITY, st.quality, (v) => { st.quality = v; })),
      field('Seconds', h('input', { type: 'number', min: 1, max: 60, step: 0.5, value: st.duration, style: 'width:90px', onchange: (e) => { st.duration = Math.max(1, Math.min(60, +e.target.value || t.duration)); at.max = st.duration; soon(); } })));
  };
  const add = async () => {
    const args = { template: st.template, vars: st.vars, duration: +st.duration, three: { look: st.look, quality: st.quality } };
    m.close();
    if (media) await app.runTool('update_motion_scene', { mediaId: media.id, ...args });
    else await app.runTool('add_motion_scene', { ...args, name: label(st.template.replace(/_3d$/, '')) + ' (3D)', start: app.player.time });
  };
  // 3D state, always visible: turn it on or off here, or open the 3D settings.
  const addBtn = h('button', { class: 'btn hot', disabled: !saved.enabled, title: 'Needs 3D turned on', onclick: () => app.attempt ? app.attempt(add) : add() }, media ? 'Render again' : 'Add to timeline');
  const setOn = async (on) => { const r = await host.call('three:set', { enabled: on }); saved.enabled = r.enabled; changed(app); drawState(); addBtn.disabled = !saved.enabled; preview(); };
  const state = h('div', { class: 'fxbox row', style: 'justify-content:space-between;gap:10px;align-items:center' });
  const drawState = () => x.fill(state,
    h('span', { style: 'font-weight:600' }, saved.enabled ? '3D motion graphics are on.' : '3D motion graphics are off. Turn them on to preview and add 3D scenes.'),
    h('span', { class: 'row', style: 'gap:8px' },
      h('button', { class: 'btn' + (saved.enabled ? '' : ' hot'), onclick: () => setOn(!saved.enabled) }, saved.enabled ? 'Turn off' : 'Turn on 3D'),
      h('button', { class: 'btn', onclick: () => { m.close(); app.actions.three3d.run(); } }, '3D settings…')));
  drawState();
  x.fill(body, state, cards,
    h('div', { style: 'display:grid;grid-template-columns:1fr 1fr;gap:16px;align-items:start' },
      h('div', {}, fields),
      h('div', {}, box, h('div', { class: 'row', style: 'gap:8px;margin-top:6px' }, h('span', { class: 'dim' }, 'Time'), at, h('button', { class: 'btn', onclick: preview }, 'Preview')), note)),
    h('div', { class: 'row end', style: 'margin-top:8px' },
      media ? h('button', { class: 'btn', title: 'See and change the scene code (HTML, CSS, script)', onclick: () => { m.close(); app.actions.sceneEdit?.run(); } }, 'Edit code…') : null,
      addBtn));
  const m = modal(media ? 'Edit 3D scene' : 'New 3D scene', body, { wide: true });
  m.el.querySelector('.modal').style.width = 'min(1080px,96vw)';
  draw(); preview();
  return { ...m, preview, state: st, body };
}

// Opens a window and shows any error as a message instead of failing silently.
const open = (app, fn) => Promise.resolve().then(fn).catch((e) => app.toast('Could not open the 3D window: ' + (e?.message || e), true));
const selected3d = (app) => { const id = [...app.sel][0], c = id && app.project.clips.find((k) => k.id === id); return c && app.project.media.find((m) => m.id === c.mediaId && m.scene?.three); };

// The 3D button in the top bar glows while 3D is on. It is painted when it appears and whenever the setting changes.
let lastOn = null;
const paint = () => document.querySelectorAll('[data-act="three3d"]').forEach((b) => { if (b.dataset.on3d === String(lastOn)) return; b.dataset.on3d = String(lastOn); b.classList.toggle('on3d', !!lastOn); b.title = lastOn ? '3D motion graphics are on (Three.js). Click for settings or a new 3D scene.' : '3D motion graphics (Three.js) are off. Click to turn them on.'; b.setAttribute('aria-label', b.title); });
export const threeChanged = () => host.call('three:get').then((s) => { lastOn = !!s.enabled; paint(); }).catch(() => {});
function markButton() {
  if (markButton.done) return; markButton.done = true;
  window.addEventListener('vs-three', threeChanged);
  let queued = false;
  new MutationObserver(() => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; if (lastOn !== null) paint(); }); }).observe(document.body, { childList: true, subtree: true });
  threeChanged();
}
const changed = (app) => { app.emit?.('three'); window.dispatchEvent(new Event('vs-three')); };

export function actions(app, ui, A, x) {
  markButton();
  return {
    three3d: A('3D motion graphics (Three.js)…', '', () => open(app, () => settingsWindow(app))),
    three3dNew: A('New 3D scene…', '', () => open(app, () => sceneWindow(app))),
    three3dEdit: A('Edit 3D scene…', '', () => { const m = selected3d(app); if (m) open(app, () => sceneWindow(app, { media: m })); }, () => !!selected3d(app)),
  };
}
export const menus = { AI: ['three3d', 'three3dNew'], Tools: ['three3dNew', 'three3dEdit', 'three3d'] };

// The 1-minute 3D intro of VideoScrive, built with the same tools an AI uses. Runs only when asked by name:
// electron . --selftest "--only=make 3D intro video"  (writes the MP4 and the .wvs next to each other).
const DEMO_DIR = 'J:\\Software\\VideoScribe-details\\target\\videoscrive-demo';
async function makeIntro({ app, ok, fresh, callTool }) {
  const A = DEMO_DIR + '\\assets\\', R = DEMO_DIR + '\\recordings\\';
  await callTool(app, 'set_3d_settings', { enabled: true, quality: 'high', bloom: true, shadows: true, fog: true });
  fresh({ width: 1920, height: 1080, fps: 60 }); app.project.name = 'VideoScrive 3D intro';
  const ED = { image: A + 'videoscrive-editor.png', aspect: 1489 / 784, accent: '#f5a524' };
  // [ '3d', template, seconds, vars, look ]  or  [ 'rec', file, from (source s), seconds on the timeline, speed, caption, line ]
  const HOME = { image: A + 'videoscrive-home.png', aspect: 1463 / 774, accent: '#ff5fa2' };
  const shots = [
    ['3d', 'logo_particles_3d', 10, { image: A + 'videoscrive-logo.png', name: 'VideoScrive', title3d: 'VIDEOSCRIVE', tagline: 'Edit by hand. Or let AI edit with you.', color: '#ff8a3d', color2: '#7c5cff', count: 26000 }, 'neon'],
    ['3d', 'characters_3d', 8, { image: A + 'videoscrive-editor.png', lines: [{ who: 1, text: 'I need a promo by Friday!' }, { who: 0, text: 'On it! Opening VideoScrive.' }, { who: 1, text: 'Wow, it is already done!' }] }, 'studio'],
    ['3d', 'screen_tour_3d', 9, { ...HOME, title: 'Start in seconds', stops: [
      { x: 0.17, y: 0.09, w: 0.82, h: 0.2, label: 'Create or record', text: 'Start a project, or record your screen at up to 120 fps.' },
      { x: 0.17, y: 0.3, w: 0.82, h: 0.12, label: 'Quick tools', text: 'Animated charts, Shorts, edit by text, auto reframe, AI enhance, multicam.' },
      { x: 0, y: 0.75, w: 0.17, h: 0.2, label: 'Connect AI apps', text: 'One click links Claude, Cursor, VS Code and more over MCP.' },
    ] }, 'studio'],
    ['3d', 'screen_tour_3d', 10, { ...ED, title: 'A tour of the editor', stops: [
      { x: 0, y: 0.05, w: 0.41, h: 0.38, label: 'Media and recorder', text: 'Import anything; recordings land right on the timeline.' },
      { x: 0.41, y: 0.06, w: 0.35, h: 0.53, label: 'Live preview', text: 'Every change shows at once, drawn on your graphics card.' },
      { x: 0.76, y: 0.05, w: 0.24, h: 0.54, label: 'Settings for every clip', text: 'Transform, masks, tracking, AI matting, speed, colour and keyframes.' },
      { x: 0, y: 0.59, w: 1, h: 0.38, label: 'One timeline', text: 'Unlimited tracks. Cut, trim, ripple and animate by hand, or let the AI do it.' },
    ] }, 'studio'],
    ['rec', 'seg-A-timeline-1798093428736.mp4', 0, 6, 2, 'Edit by hand', 'Cut, trim, transitions and titles'],
    ['3d', 'screen_tour_3d', 8, { image: A + 'videoscrive-ai-menu.png', aspect: 1840 / 952, accent: '#22d3ff', title: 'AI inside the editor', stops: [
      { x: 0.2, y: 0.04, w: 0.28, h: 0.21, label: 'Talk to the AI', text: 'Type or speak. Mark an area or a time range and the AI edits exactly there.' },
      { x: 0.2, y: 0.36, w: 0.28, h: 0.3, label: 'Claude over MCP', text: 'Connect Claude, Cursor or VS Code. AI models can also run on this PC.' },
      { x: 0.2, y: 0.69, w: 0.28, h: 0.2, label: 'One-click AI tools', text: 'Make a Short, add music, motion scenes and voiceovers in any voice.' },
    ] }, 'cinematic'],
    ['rec', 'seg-C-mark-ai-1798093504856.mp4', 2, 6, 2.5, 'Mark it, ask the AI', 'Draw on the picture: "blur this email", done'],
    ['rec', 'seg-D-voice-1798093616709.mp4', 2, 6, 2.5, 'Edit with your voice', 'Say it; watch the AI edit'],
    ['3d', 'cards_3d', 6, { title: 'AI apps drive VideoScrive', items: ['Install the skill', 'Connect over MCP', 'Ask for a video', 'Get the MP4 and the project'], accent: '#7c5cff', accent2: '#22d3ff' }, 'neon'],
    ['3d', 'cards_3d', 7, { title: 'Core features', items: ['Stabilize shaky video', 'Clean sound and EQ', 'Templates and motion scenes', 'Lean MCP: far fewer tokens'], accent: '#ff8a3d', accent2: '#22d3ff' }, 'sunset'],
    ['rec', 'seg-H-export-1798096271799.mp4', 0, 5, 2, 'Export up to 8K', '120 fps, and an editable project'],
    ['3d', 'characters_3d', 7, { image: A + 'videoscrive-home.png', lines: [{ who: 1, text: 'Can it do 3D too?' }, { who: 0, text: 'Watch this!' }] }, 'sunset'],
    ['3d', 'dragon_3d', 9, { title: 'VIDEOSCRIVE', subtitle: 'Claude + Three.js: premium 3D motion graphics, by hand or by AI' }, 'cinematic'],
    ['3d', 'particles_3d', 6, { title: 'Your story, in 3D', subtitle: 'Titles, logos, products, particles', color: '#7c5cff', color2: '#22d3ff', count: 16000 }, 'neon'],
    ['3d', 'badges_3d', 7, { title: 'Built with', items: ['Electron', 'WebGL 2', 'Three.js', 'GSAP', 'FFmpeg', 'Whisper', 'transformers.js', 'ONNX + WebGPU', 'MediaPipe', 'Web Audio', 'MCP', 'Claude'] }, 'neon'],
    ['3d', 'logo_3d', 5, { image: A + 'videoscrive-logo.png', name: 'VideoScrive', color: '#ffffff', accent: '#f5a524', rim: 'gold' }, 'cinematic'],
    ['3d', 'title_3d', 5, { title: 'VideoScrive', subtitle: 'Free and open source  ·  github.com/sabbirsam/VideoScrive', material: 'gold', color: '#f0b24a', accent: '#7c5cff' }, 'cinematic'],
  ];
  const main = app.project.tracks.find((t) => t.type === 'video').id;
  let at = 0; const cuts = [];
  for (const sh of shots) {
    if (sh[0] === '3d') {
      const [, template, duration, vars, look] = sh;
      await callTool(app, 'add_motion_scene', { template, vars, duration, start: at, three: { look, quality: 'high' }, trackId: main });
      at += duration;
    } else {
      const [, file, from, seconds, speed, title, line] = sh;
      const [m] = (await callTool(app, 'import_media', { paths: [R + file] })).imported;
      const c = app.exec('add_clip', { mediaId: m.id, trackId: main, start: at, in: from, duration: seconds * speed });
      await callTool(app, 'set_speed', { clipId: c.id, speed });
      await callTool(app, 'set_clip', { clipIds: [c.id], muted: true });
      const cap = await callTool(app, 'add_motion_scene', { template: 'lower_third', vars: { name: title, role: line, accent: '#f5a524' }, duration: seconds, start: at });
      await callTool(app, 'set_clip', { clipIds: [cap.clipId], props: { y: -0.66, x: 0.02 } }); // top left, over the menu bar area, never over the timeline
      at += seconds;
    }
    cuts.push(at);
  }
  ok(Math.abs(at - 120) < 0.05, 'intro is ' + at + ' s, not 120 s');
  try { await callTool(app, 'add_background_music', { mood: 'epic' }); } catch (e) { try { await callTool(app, 'add_background_music', { mood: 'tech' }); } catch {} }
  for (const t of cuts.slice(0, -1)) { try { await callTool(app, 'add_sound', { name: 'whoosh', kind: 'sounds', start: Math.max(0, t - 0.35) }); } catch { break; } }
  const saved = await host.call('project:save', { project: app.project, file: DEMO_DIR + '\\VideoScrive 3D intro.wvs' });
  const out = await callTool(app, 'export_video', { format: 'mp4_h264', quality: 'best', height: 1080, fps: 60, folder: DEMO_DIR, name: 'VideoScrive 3D intro 2 min 1080p60' });
  return JSON.stringify({ seconds: at, saved: saved?.file || saved, out: out?.file || out?.path || out });
}

const waitFor = async (fn, msg, ms = 8000) => { const t0 = Date.now(); while (!fn()) { if (Date.now() - t0 > ms) throw new Error(msg); await new Promise((r) => setTimeout(r, 50)); } return fn(); };

export async function selftests({ app, test, ok, fresh, callTool }) {
  if (new URLSearchParams(location.search).get('only') === 'make 3D intro video') {
    const before = await host.call('three:get');
    try { await test('make 3D intro video', () => makeIntro({ app, ok, fresh, callTool })); } finally { await host.call('three:set', before); }
    return;
  }
  await test('every top menu fits a laptop window, no hidden items (1280x720)', async () => {
    const before = await host.call('test:winsize', {});
    try {
      await host.call('test:winsize', { width: 1280, height: 720 }); await new Promise((r) => setTimeout(r, 400));
      const bad = [], cols = [];
      for (const b of document.querySelectorAll('.menubar button')) {
        b.click(); await new Promise((r) => setTimeout(r, 150));
        const m = document.querySelector('.menu'); if (!m) { bad.push(b.textContent + ': did not open'); continue; }
        if (m.scrollHeight > m.clientHeight + 2) bad.push(b.textContent + ': scrolls (' + m.scrollHeight + ' > ' + m.clientHeight + ')');
        const br = b.getBoundingClientRect(), mr = m.getBoundingClientRect();
        if (mr.top < br.bottom - 1) bad.push(b.textContent + ': covers the menu bar (menu top ' + Math.round(mr.top) + ' < button bottom ' + Math.round(br.bottom) + ')');
        const atBtn = document.elementFromPoint(br.left + br.width / 2, br.top + br.height / 2); if (atBtn !== b && !b.contains(atBtn)) bad.push(b.textContent + ': its own name is hidden');
        for (const it of m.querySelectorAll('button')) {
          const r = it.getBoundingClientRect(), mr2 = m.getBoundingClientRect();
          if (r.bottom > innerHeight + 1 || r.right > innerWidth + 1 || r.top < 0 || r.height < 8 || r.right > mr2.right + 1) { bad.push(b.textContent + ': "' + it.textContent.trim().slice(0, 40) + '" is off screen or cut'); break; }
          if (it.scrollWidth > it.clientWidth + 1) { bad.push(b.textContent + ': "' + it.textContent.trim().slice(0, 40) + '" is cut off'); break; }
        }
        if (m.classList.contains('cols')) cols.push(b.textContent.trim());
        await host.call('test:shot', 'menu-' + b.textContent.trim() + '-720.png');
        m.close();
      }
      ok(!bad.length, bad.join(' || '));
      return document.querySelectorAll('.menubar button').length + ' menus fit; in columns: ' + (cols.join(', ') || 'none');
    } finally { await host.call('test:winsize', before); await new Promise((r) => setTimeout(r, 400)); window.dispatchEvent(new Event('resize')); }
  });
  await test('3D window when off and on: no broken preview, turn off again, settings reachable', async () => {
    const before = await host.call('three:get');
    try {
      await host.call('three:set', { enabled: false, quality: 'draft' });
      fresh({ width: 640, height: 360, fps: 10 });
      app.actions.three3dNew.run(); const win = await waitFor(() => document.querySelector('.modal[aria-label="New 3D scene"]'), 'New 3D scene did not open');
      await new Promise((r) => setTimeout(r, 300));
      const img = win.querySelector('img[alt="3D preview"]'), text = () => win.textContent;
      ok(getComputedStyle(img).display === 'none' && !img.getAttribute('src'), 'a broken preview picture shows while 3D is off');
      await host.call('test:shot', '3d-window-off.png');
      ok(win.querySelector('.three-off') && /3D preview is off/.test(text()), 'no designed card where the preview goes');
      ok(win.querySelectorAll('.three-off button').length === 1, 'the card has no Turn on 3D button');
      const addB = [...win.querySelectorAll('button')].find((b) => b.textContent === 'Add to timeline'); ok(addB.disabled, 'Add to timeline should wait for 3D');
      const btn = (t) => [...win.querySelectorAll('button')].find((b) => b.textContent === t);
      btn('Turn on 3D').click();
      await waitFor(() => img.getAttribute('src') && getComputedStyle(img).display !== 'none' && img.naturalWidth > 0, 'turning 3D on in the window did not draw a preview', 20000);
      ok((await host.call('three:get')).enabled && !addB.disabled && btn('Turn off'), 'window did not switch to on');
      await host.call('test:shot', '3d-window-on.png');
      btn('Turn off').click(); await waitFor(() => btn('Turn on 3D'), 'Turn off did nothing');
      await new Promise((r) => setTimeout(r, 300)); await host.call('test:shot', '3d-window-off-again.png');
      ok(!(await host.call('three:get')).enabled && getComputedStyle(img).display === 'none' && addB.disabled && !/Preview at/.test(win.textContent), '3D did not turn off cleanly in the window');
      btn('3D settings…').click();
      await waitFor(() => document.querySelector('.modal[aria-label="3D motion graphics (Three.js)"]'), '3D settings… did not open the settings');
      document.querySelector('.modal[aria-label="3D motion graphics (Three.js)"]').closest('.shade').remove();
      // The cube button in the top bar opens the settings too.
      document.querySelector('[data-act="three3d"]').click();
      await waitFor(() => document.querySelector('.modal[aria-label="3D motion graphics (Three.js)"]'), 'the top bar 3D button did not open the settings');
      document.querySelector('.modal[aria-label="3D motion graphics (Three.js)"]').closest('.shade').remove();
      return 'ok';
    } finally { await host.call('three:set', before); document.querySelectorAll('.shade').forEach((d) => d.remove()); }
  });
  await test('3D over MCP (lean mode): find, turn on, list 3D templates, add a 3D clip', async () => {
    const before = await host.call('three:get');
    await host.call('mcp:set', true); await host.call('mcp:lean', true);
    try {
      await host.call('three:set', { enabled: false });
      fresh({ width: 480, height: 270, fps: 10 });
      const n = app.project.clips.length;
      const [, , found, on, list, added, after] = await host.call('test:mcp', { calls: [
        ['find_tools', { names: ['set_3d_settings', 'get_3d_settings'] }],
        ['call_tool', { name: 'set_3d_settings', arguments: { enabled: true, quality: 'draft' } }],
        ['call_tool', { name: 'motion_scene_templates', arguments: { engine: '3d' } }],
        ['call_tool', { name: 'add_motion_scene', arguments: { template: 'logo_3d', vars: { name: 'MCP' }, duration: 1, three: { look: 'neon' }, start: 0 } }],
        ['call_tool', { name: 'get_3d_settings', arguments: {} }],
      ] });
      const txt = (r) => r?.content?.map((c) => c.text).join(' ') || '';
      ok(/set_3d_settings|get_3d_settings/.test(JSON.stringify(found)), 'find_tools did not find the 3D tools: ' + JSON.stringify([found, on]).slice(0, 600));
      ok(!on.isError && /"enabled":\s*true/.test(txt(on)), 'set_3d_settings over MCP: ' + txt(on).slice(0, 200));
      ok(/logo_3d/.test(txt(list)) && !/title_card/.test(txt(list)), '3D template list: ' + txt(list).slice(0, 200));
      ok(!added.isError, 'add_motion_scene 3D over MCP failed: ' + txt(added).slice(0, 300));
      for (let i = 0; i < 40 && app.project.clips.length === n; i++) await new Promise((r) => setTimeout(r, 100));
      const c = app.project.clips[app.project.clips.length - 1], m = app.project.media.find((q) => q.id === c?.mediaId);
      ok(m?.scene?.three?.look === 'neon', 'MCP 3D clip not on the timeline');
      ok(/"enabled":\s*true/.test(txt(after)), 'get_3d_settings over MCP');
      return 'ok';
    } finally { await host.call('three:set', before); await host.call('mcp:lean', true); await host.call('mcp:set', false); }
  });
  await test('3D windows: settings switch, manual new scene with preview, add and edit', async () => {
    const before = await host.call('three:get');
    try {
      await host.call('three:set', { enabled: false, quality: 'draft' });
      fresh({ width: 640, height: 360, fps: 10 });
      // Settings window: the switch turns 3D on and saves.
      app.actions.three3d.run(); await waitFor(() => document.querySelector('.modal[aria-label="3D motion graphics (Three.js)"]'), 'the 3D settings window did not open from the menu');
      const sw = { el: document.querySelector('.shade:last-of-type'), close: () => document.querySelector('.modal[aria-label="3D motion graphics (Three.js)"]')?.closest('.shade').remove() }, box = sw.el.querySelector('input[type=checkbox]');
      ok(!box.checked, '3D should start off'); box.checked = true; box.dispatchEvent(new Event('change'));
      await new Promise((r) => setTimeout(r, 300)); ok((await host.call('three:get')).enabled, 'switch did not turn 3D on');
      await host.call('test:shot', '3d-settings-window.png'); sw.close();
      await new Promise((r) => setTimeout(r, 200));
      const cube = document.querySelector('[data-act="three3d"]'); ok(cube, 'no 3D button in the top bar'); ok(cube.classList.contains('on3d'), '3D button does not show 3D is on');
      // Manual window: change the title, wait for the preview, add the clip.
      app.actions.three3dNew.run(); await waitFor(() => document.querySelector('.modal[aria-label="New 3D scene"]'), 'New 3D scene did not open from the Tools menu');
      const w = { el: document.querySelector('.modal[aria-label="New 3D scene"]').closest('.shade') }, title = [...w.el.querySelectorAll('input')].find((i) => i.getAttribute('aria-label') === 'Title');
      ok(title, 'no Title field'); title.value = 'HAND MADE'; title.dispatchEvent(new Event('input'));
      ok(w.el.querySelectorAll('button[aria-pressed]').length === templates3d().length, 'template cards missing');
      const img = w.el.querySelector('img[alt="3D preview"]');
      for (let i = 0; i < 120 && !img.src; i++) await new Promise((r) => setTimeout(r, 250));
      ok(img.src.startsWith('data:image/png'), 'no preview drawn: ' + w.el.querySelector('[role=status]').textContent);
      await new Promise((r) => setTimeout(r, 600)); await host.call('test:shot', '3d-new-scene-window.png');
      const addBtn = [...w.el.querySelectorAll('button')].find((b) => b.textContent === 'Add to timeline');
      const n = app.project.clips.length; addBtn.click();
      for (let i = 0; i < 240 && app.project.clips.length === n; i++) await new Promise((r) => setTimeout(r, 250));
      const c = app.project.clips[app.project.clips.length - 1], m = app.project.media.find((q) => q.id === c?.mediaId);
      ok(m?.scene?.three && m.scene.vars.title === 'HAND MADE' && m.scene.template === 'title_3d', 'manual 3D clip not added: ' + JSON.stringify(m?.scene?.vars));
      // Edit: select it, open the edit window, it shows the clip's values.
      app.sel.clear(); app.sel.add(c.id);
      ok(app.actions.three3dEdit.on(), 'Edit 3D scene is off for a 3D clip'); app.actions.three3dEdit.run(); await waitFor(() => document.querySelector('.modal[aria-label="Edit 3D scene"]'), 'Edit 3D scene did not open');
      const e = { el: document.querySelector('.modal[aria-label="Edit 3D scene"]').closest('.shade'), close: () => document.querySelector('.modal[aria-label="Edit 3D scene"]')?.closest('.shade').remove() }, t2 = [...e.el.querySelectorAll('input')].find((i) => i.getAttribute('aria-label') === 'Title');
      ok(t2.value === 'HAND MADE', 'edit window lost the title'); e.close();
      return 'ok';
    } finally { await host.call('three:set', before); }
  });
}
