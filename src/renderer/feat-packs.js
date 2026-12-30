// Feature: effect packs (.vspack) and making your own effects, filters, titles and scene templates (by hand or with any AI).
import { loadContent } from './content.js';
import { EFFECTS, effectById, transitionById, LOOKS } from '../core/effects.js';
import { TEXT_TEMPLATES } from '../core/model.js';
import { renderSound, toWav, SOUND_PRESETS } from '../core/synth.js';

const KINDS = ['effects', 'filters', 'titles', 'scenes', 'stickers', 'lottie', 'transitions', 'luts', 'fonts', 'sound_effects', 'music', 'audio_ir'];
const LOOK_KEYS = ['exposure', 'contrast', 'saturation', 'vibrance', 'temperature', 'tint', 'hue', 'highlights', 'shadows', 'sharpen', 'vignette', 'brightness', 'whites', 'blacks'];
const TITLE_KEYS = ['font', 'size', 'color', 'bold', 'italic', 'align', 'stroke', 'strokeWidth', 'shadow', 'background', 'padding', 'radius', 'depth', 'depthColor', 'letterSpacing', 'lineHeight', 'highlight', 'animIn', 'animOut', 'animDuration'];
const reload = async (app) => { await loadContent(app, { fresh: true }); app.emit?.('lib'); };
const slug = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

export function register(kit) {
  const { def, S, N, B, find } = kit;
  def('list_packs', 'List the effect packs installed in VideoScrive and the user\'s own content folder.', {}, [], async () => host.call('pack:list'), { reads: true });
  def('import_pack', 'Install an effect pack: a .vspack or .zip with pack.json and folders effects, filters, titles, scenes, stickers, lottie, transitions, luts, fonts, sound_effects, music. Only use paths the user gave you.', { path: S('full path of the .vspack or .zip file') }, ['path'], async (a) => { const r = await host.call('pack:import', { file: a.path }); await reload(app); return r; });
  def('export_pack', 'Save the user\'s own effects, filters, titles, scene templates, stickers, transitions, LUTs, fonts and sounds as one .vspack file to share or back up.', {
    path: S('full path of the .vspack file to write'), name: S('pack name'), author: S('author'), license: S('licence, for example CC-BY-4.0 or MIT'), description: S('one line about the pack'),
    kinds: { type: 'array', items: S('folder', { enum: KINDS }), description: 'only these kinds; all if left out' }, includePacks: B('also include packs the user installed (only when they made them or the licence allows it)'),
  }, ['path'], async (a) => host.call('pack:export', { file: a.path, name: a.name, author: a.author, license: a.license, description: a.description, kinds: a.kinds, includePacks: a.includePacks }));
  def('create_effect', 'Make a new video effect and add it to the Effects library. glsl must define vec4 fx(vec2 uv) (uv 0..1, top-left 0,0). Helpers: T(uv) reads the picture, res is the frame size in pixels, S is 1 pixel at 1080p, time is seconds, L(rgb) is brightness, H(vec2) is a hash, N(vec2) is smooth noise, R(angle) is a 2D rotation matrix, asp is width/height. Each param becomes a uniform u_<key>. Example glsl: vec4 fx(vec2 uv){vec4 c=T(uv);c.rgb=mix(c.rgb,vec3(L(c.rgb)),u_amount);return c;}', {
    name: S('effect name'), category: S('library group, normally My effects'), glsl: S('GLSL ES 3 code defining vec4 fx(vec2 uv)'), author: S('who made it'),
    params: { type: 'array', items: { type: 'object', properties: { key: S('uniform name, letters and _'), label: S('label shown'), min: N('lowest'), max: N('highest'), def: N('default') }, required: ['key', 'min', 'max', 'def'], additionalProperties: false } },
  }, ['name', 'glsl'], async (a) => {
    const r = await host.call('pack:save_item', { kind: 'effect', name: a.name, json: { category: a.category || 'My effects', glsl: a.glsl, params: a.params || [], author: a.author || '' } }); await reload(app);
    const id = 'my_' + slug(a.name); if (!effectById.has(id)) throw new Error(`The shader did not compile, so "${a.name}" was hidden. Check the GLSL (WebGL 2 / GLSL ES 3.00) and try again. File: ${r.saved}`);
    return { effect: id, file: r.saved, note: `Added to Effects, ${a.category || 'My effects'}. Use add_effect with effect "${id}".` };
  });
  def('create_filter', 'Make a colour filter (look) and add it to the Filters library, from values or from a clip\'s current colour settings.', {
    name: S('filter name'), category: S('library group, normally My filters'), clipId: S('copy the colour settings of this clip'),
    props: { type: 'object', properties: Object.fromEntries(LOOK_KEYS.map((k) => [k, N(k, k === 'hue' ? -180 : -1, k === 'hue' ? 180 : 1)])), additionalProperties: false },
  }, ['name'], async (a) => {
    let props = a.props || {}; if (a.clipId) { const c = find(app.project.clips, a.clipId, 'Clip'); props = Object.fromEntries(LOOK_KEYS.filter((k) => c.props?.[k]).map((k) => [k, c.props[k]])); }
    if (!Object.keys(props).length) throw new Error('Give props, or a clipId whose colour settings are not all zero');
    const r = await host.call('pack:save_item', { kind: 'filter', name: a.name, json: { category: a.category || 'My filters', props } }); await reload(app); return { filter: 'my_' + slug(a.name), file: r.saved, props };
  });
  def('create_title_style', 'Make a title style and add it to the Titles library, from values or from a text clip.', {
    name: S('style name'), clipId: S('copy the style of this text clip'), style: { type: 'object', description: 'font, size, color, bold, italic, align, stroke, strokeWidth, shadow, background, padding, radius, depth, depthColor, letterSpacing, lineHeight, highlight, animIn, animOut, animDuration' },
  }, ['name'], async (a) => {
    let style = a.style || {}; if (a.clipId) { const c = find(app.project.clips, a.clipId, 'Clip'); if (c.type !== 'text') throw new Error('That clip is not text'); style = Object.fromEntries(TITLE_KEYS.filter((k) => c.text?.[k] != null).map((k) => [k, c.text[k]])); }
    const r = await host.call('pack:save_item', { kind: 'title', name: a.name, json: { style } }); await reload(app); return { title: 'my_' + slug(a.name), file: r.saved };
  });
  def('create_transition', 'Make a new transition and add it to the Transitions library. glsl uses the open gl-transitions format: define vec4 transition(vec2 uv) and use getFromColor(uv), getToColor(uv), progress (0..1) and ratio (width/height). Uniforms with a default are allowed, for example uniform float softness; // = 0.1. A compile error is reported so you can fix it.', {
    name: S('transition name'), glsl: S('GLSL with vec4 transition(vec2 uv)'), tags: S('a few words for the library group, for example zoom, glitch, shape, light'),
  }, ['name', 'glsl'], async (a) => {
    const glsl = (a.tags ? `// Tags: ${a.tags}\n` : '') + a.glsl, r = await host.call('pack:save_file', { kind: 'transition', name: a.name, text: glsl }); await reload(app);
    if (!transitionById.has(r.id)) { await host.call('pack:delete_item', { file: r.saved }).catch(() => {}); throw new Error(`The transition did not compile, so it was not kept. Check the GLSL (vec4 transition(vec2 uv), getFromColor, getToColor, progress).`); }
    return { transition: r.id, file: r.saved, note: `Added to Transitions. Use set_transition with transition "${r.id}".` };
  });
  def('create_sticker', 'Make a sticker and add it to the Stickers library: a picture drawn from SVG code (transparent background is kept), or an animated Lottie JSON. The SVG is kept so the same sticker can be changed later.', {
    name: S('sticker name'), svg: S('SVG code with a viewBox; no scripts, no external links'), lottie: S('Lottie JSON text, for an animated sticker'), size: N('picture size in pixels, normally 1024', 128, 4096),
  }, ['name'], async (a) => {
    if (a.lottie) { const r = await host.call('pack:save_file', { kind: 'lottie', name: a.name, text: a.lottie }); await reload(app); return { sticker: r.id, file: r.saved, note: `Added to Stickers, Animated. Use add_sticker with name "${a.name}".` }; }
    const svg = String(a.svg || ''); if (!/<svg[\s>]/i.test(svg)) throw new Error('Give svg (SVG code) or lottie (Lottie JSON)');
    if (/<script|\son\w+\s*=|<foreignObject|(?:href|src)\s*=\s*["'](?!#|data:image\/)/i.test(svg)) throw new Error('The SVG may not contain scripts, event handlers, foreignObject or outside links');
    const size = a.size || 1024, img = new Image(), url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    try { await new Promise((ok, no) => { img.onload = ok; img.onerror = () => no(new Error('The SVG could not be drawn; check that it is valid')); img.src = url; }); } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
    const k = size / Math.max(img.naturalWidth || size, img.naturalHeight || size), c = new OffscreenCanvas(Math.max(1, Math.round((img.naturalWidth || size) * k)), Math.max(1, Math.round((img.naturalHeight || size) * k))); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const png = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer()), r = await host.call('pack:save_file', { kind: 'sticker', name: a.name, bytes: png, source: svg }); await reload(app);
    return { sticker: r.id, file: r.saved, size: `${c.width}x${c.height}`, note: 'Added to Stickers, Pictures. To place it: import_media with this file, then add_clip.' };
  });
  def('list_sound_presets', 'The ready sound recipes (mouse click, typing, notification, success, error, whoosh, pop ...) to use or change with create_sound.', {}, [], async () => ({ presets: Object.keys(SOUND_PRESETS), example: { name: 'Pop', recipe: SOUND_PRESETS.Pop } }), { reads: true });
  def('create_sound', 'Make a sound effect and add it to the Audio library (My sounds). Give preset (see list_sound_presets) to start from, and/or recipe: { duration, volume, layers: [{ wave: sine|square|saw|triangle|noise, freq, freqEnd, gain, start, attack, decay, sustain, hold, release, filter: { type: lowpass|highpass|bandpass, freq, freqEnd, q }, repeat: { count, every, jitter, pitchJitter } }] }. Times in seconds, up to 30 s. The recipe is kept so the same sound can be changed later.', {
    name: S('sound name'), preset: S('start from this preset'), recipe: { type: 'object', description: 'the sound recipe' }, start: N('also put it on the timeline at this time (seconds)', 0),
  }, ['name'], async (a) => {
    const base = a.preset ? SOUND_PRESETS[Object.keys(SOUND_PRESETS).find((k) => k.toLowerCase() === String(a.preset).toLowerCase())] : null; if (a.preset && !base) throw new Error('No preset ' + a.preset + '. Presets: ' + Object.keys(SOUND_PRESETS).join(', '));
    const recipe = { ...(base || {}), ...(a.recipe || {}) }; if (!recipe.layers?.length) throw new Error('Give a preset or a recipe with layers');
    const samples = renderSound(recipe), r = await host.call('pack:save_file', { kind: 'sound', name: a.name, bytes: toWav(samples), source: recipe }); await reload(app);
    const out = { sound: r.id, file: r.saved, seconds: Math.round((samples.length / 48000) * 100) / 100, note: `Added to Audio, My sounds. Use add_sound with name "${r.id}".` };
    if (a.start != null) { const { callTool } = await import('./tools.js'); out.clip = await callTool(app, 'add_sound', { name: r.id, kind: 'sounds', start: a.start }); }
    return out;
  });
  def('get_item_source', 'Show how any library item is made (built-in or your own), so you can make one exactly like it or change it: effect (GLSL and settings), transition (GLSL), title style, filter values, scene template (HTML/CSS/JS), sound (recipe) or sticker (SVG).', {
    kind: S('what it is', { enum: ['effect', 'transition', 'title', 'filter', 'template', 'sound', 'sticker'] }), name: S('id or name as the library shows it'),
  }, ['kind', 'name'], async (a) => {
    const key = String(a.name || '').toLowerCase().replace(/[^a-z0-9]+/g, ''), match = (id, nm) => [id, nm].some((x) => String(x || '').toLowerCase().replace(/[^a-z0-9]+/g, '') === key);
    if (a.kind === 'effect') { const e = EFFECTS.find((x) => match(x.id, x.name)); if (!e) throw new Error('No effect ' + a.name); return { id: e.id, name: e.name, category: e.cat, params: e.params, glsl: e.glsl, howTo: 'create_effect with a new name and changed glsl/params' }; }
    if (a.kind === 'transition') { const t = [...transitionById.values()].find((x) => match(x.id, x.name)); if (!t) throw new Error('No transition ' + a.name); return { id: t.id, name: t.name, format: t.gl ? 'gl-transitions' : 'built-in', glsl: t.body || t.glsl || null, howTo: 'create_transition with a new name and changed glsl' }; }
    if (a.kind === 'title') { const k = Object.keys(TEXT_TEMPLATES).find((x) => match(x, x)); if (!k) throw new Error('No title style ' + a.name); return { id: k, style: TEXT_TEMPLATES[k], howTo: 'create_title_style with a new name and changed style' }; }
    if (a.kind === 'filter') { const k = Object.keys(LOOKS).find((x) => match(x, x)); if (!k) throw new Error('No filter ' + a.name); return { id: k, props: LOOKS[k], howTo: 'create_filter with a new name and changed props' }; }
    if (a.kind === 'template') { const { TEMPLATES } = await import('./feat-scenes.js'); const t = TEMPLATES.find((x) => match(x.name, x.label)); if (!t) throw new Error('No scene template ' + a.name); return { id: t.name, about: t.about, vars: t.vars, duration: t.duration, transparent: t.transparent, html: t.html, css: t.css, js: t.js, howTo: 'add_motion_scene with changed html/css/js, then save_scene_template' }; }
    if (a.kind === 'sound') { const p = Object.keys(SOUND_PRESETS).find((x) => match(x, x)); if (p) return { name: p, recipe: SOUND_PRESETS[p], howTo: 'create_sound with a new name and a changed recipe' }; const src = await host.call('pack:source', { kind: 'sound', file: String(a.name).replace(/^sfx_/, '').toLowerCase().replace(/[^a-z0-9]+/g, '_') }); if (src) return { name: a.name, recipe: JSON.parse(src), howTo: 'create_sound with a changed recipe' }; throw new Error('Only sounds made in VideoScrive (and the presets) have a recipe; library audio files have none'); }
    const svg = await host.call('pack:source', { kind: 'sticker', file: String(a.name).replace(/^img_/, '').toLowerCase().replace(/[^a-z0-9]+/g, '_') }); if (svg) return { name: a.name, svg, howTo: 'create_sticker with a changed svg' }; throw new Error('Only stickers made in VideoScrive keep their SVG');
  }, { reads: true });
  def('save_scene_template', 'Save a motion scene clip as a reusable template in the user\'s content folder (it then works with add_motion_scene { template }).', { clipId: S('motion scene clip id'), name: S('template name'), about: S('one line about it') }, ['clipId', 'name'], async (a) => {
    const c = find(app.project.clips, a.clipId, 'Clip'), m = app.project.media.find((x) => x.id === c.mediaId), sc = m?.scene; if (!sc) throw new Error('That clip is not a motion scene');
    const r = await host.call('pack:save_item', { kind: 'scene', name: a.name, json: { about: a.about || '', html: sc.html, css: sc.css, js: sc.js, vars: sc.vars || {}, duration: sc.duration || c.duration, transparent: !!sc.transparent } }); await reload(app);
    return { template: 'my_' + slug(a.name), file: r.saved };
  });
}

export function actions(app, ui, A, x) {
  const { h, modal, field } = x;
  const importPack = async () => { const r = await host.call('pack:import', {}); if (!r) return; await reload(app); app.toast(`Installed "${r.name}": ${Object.entries(r.counts).map(([k, n]) => `${n} ${k.replace(/_/g, ' ')}`).join(', ')}${r.skippedCount ? `. ${r.skippedCount} files were skipped.` : ''}`); };
  const exportPack = () => {
    const o = { name: 'My VideoScrive pack', author: '', license: 'CC-BY-4.0', kinds: new Set(KINDS), includePacks: false };
    const inp = (k, ph) => h('input', { class: 'grow', value: o[k], placeholder: ph, oninput: (e) => { o[k] = e.target.value; } });
    const m = modal('Export effect pack', [
      h('p', { class: 'dim' }, 'Saves your own effects, filters, titles, scene templates, stickers, transitions, LUTs, fonts and sounds from your content folder as one .vspack file.'),
      field('Name', inp('name')), field('Author', inp('author', 'Your name')), field('Licence', inp('license', 'CC-BY-4.0, MIT, CC0 ...')),
      h('div', { class: 'row wrap' }, KINDS.map((k) => h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: true, onchange: (e) => { if (e.target.checked) o.kinds.add(k); else o.kinds.delete(k); } }), k.replace(/_/g, ' ')))),
      h('label', { class: 'row' }, h('input', { type: 'checkbox', onchange: (e) => { o.includePacks = e.target.checked; } }), 'Also include packs I installed (only if their licence allows it)'),
      h('div', { class: 'row end' }, h('button', { class: 'btn hot', onclick: () => app.attempt(async () => { const r = await host.call('pack:export', { name: o.name, author: o.author, license: o.license, kinds: [...o.kinds], includePacks: o.includePacks }); if (!r) return; m.close(); app.toast(`Saved ${r.files} files to ${r.file}`); }) }, 'Export')),
    ]);
  };
  const managePacks = async () => {
    const r = await host.call('pack:list'), body = h('div', {});
    const draw = (l) => body.replaceChildren(...(l.length ? l.map((p) => h('div', { class: 'row fxbox' }, h('div', { class: 'grow' }, h('b', {}, p.name), h('div', { class: 'dim' }, [p.author, p.license, p.description].filter(Boolean).join(' · '))), h('button', { class: 'btn', onclick: () => app.attempt(async () => { await host.call('pack:remove', { id: p.id }); await reload(app); draw((await host.call('pack:list')).packs); }) }, 'Remove'))) : [h('p', { class: 'dim' }, 'No packs installed yet.')]));
    draw(r.packs);
    modal('Effect packs', [body, h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => app.attempt(importPack) }, 'Import pack'), h('button', { class: 'btn', onclick: exportPack }, 'Export pack'), h('button', { class: 'btn', onclick: () => host.call('content:open') }, 'Open my content folder'))]);
  };
  const saveLook = () => app.attempt(async () => {
    const id = [...app.sel][0]; if (!id) throw new Error('Select a clip first'); const name = await x.askText('Name for the new filter', 'My filter'); if (!name) return;
    const r = await app.runTool('create_filter', { name, clipId: id }); app.toast(`Saved "${name}" in Filters, My filters (${r.file})`);
  });
  return {
    importPack: A('Import effect pack…', '', () => app.attempt(importPack)), exportPack: A('Export effect pack…', '', exportPack), managePacks: A('Effect packs…', '', () => app.attempt(managePacks)),
    saveLook: A('Save clip colour as a filter…', '', saveLook),
  };
}
export const menus = { File: ['importPack', 'exportPack', 'managePacks'], Tools: ['saveLook'] };

export async function selftests({ test, ok, callTool }) {
  const run = (n, a) => callTool(app, n, a);
  await test('own packs: 80s Retro, Beauty, Cinematic and Trending all draw', async () => {
    const { renderStill } = await import('./exporter.js'), { createProject, newClip, TEXT_TEMPLATES } = await import('../core/model.js'), { TRANSITIONS, LOOKS } = await import('../core/effects.js');
    const CATS = ['80s Retro', 'Beauty', 'Cinematic', 'Trending'], pics = {}, out = [];
    const canvas = async (b) => { const i = await createImageBitmap(b), c = new OffscreenCanvas(320, 180), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(i, 0, 0, 320, 180); return { c, d: g.getImageData(0, 0, 320, 180).data }; };
    const src = await host.call('test:picture'), media = { ...(await host.call('media:probe', src)), id: 'm1' }, base = () => { const p = createProject({ width: 1280, height: 720, fps: 30 }); p.media = [media]; p.clips.push(newClip(p, { trackId: 't1', mediaId: media.id, start: 0, duration: 6, in: 0 })); const k = Math.max(1280 / media.width, 720 / media.height) / Math.min(1280 / media.width, 720 / media.height); Object.assign(p.clips[0].props, { scale: k, y: 0.55 }); return p; };
    const still = async (p, t = 2.13) => canvas(await renderStill(p, t, 1280)), plain = await still(base());
    const judge = (name, r, min = 0.4) => { let diff = 0, sum = 0; for (let i = 0; i < r.d.length; i += 4) { diff += Math.abs(r.d[i] - plain.d[i]) + Math.abs(r.d[i + 1] - plain.d[i + 1]) + Math.abs(r.d[i + 2] - plain.d[i + 2]); sum += r.d[i] + r.d[i + 1] + r.d[i + 2]; } const n = r.d.length / 4 * 3; diff /= n; sum /= n; if (diff < min) out.push(name + ' changes nothing'); if (sum < 6 || sum > 250) out.push(name + ' is empty (' + sum.toFixed(0) + ')'); return diff; };
    for (const cat of CATS) {
      const cells = [['Original', plain.c]];
      for (const e of EFFECTS.filter((x) => x.pack && x.cat === cat)) { const p = base(); p.clips[0].effects.push({ id: 'e1', type: e.id, enabled: true, params: Object.fromEntries(e.params.map((q) => [q.key, q.def])) }); const r = await still(p); judge(e.name, r); cells.push([e.name, r.c]); }
      for (const f of (app.content.filters || []).filter((x) => x.category === cat)) { const p = base(); Object.assign(p.clips[0].props, LOOKS[f.id]); const r = await still(p); judge(f.name, r); cells.push([f.name, r.c]); }
      pics[cat] = cells;
    }
    const more = (pics.Extra = []), { History } = await import('../core/commands.js');
    for (const t of TRANSITIONS.filter((x) => CATS.includes(x.cat))) { const p = base(), H = new History(p); H.run('split_clip', { clipId: p.clips[0].id, time: 3 }); const [a, b] = [...H.project.clips].sort((x, y) => x.start - y.start); H.run('set_clip', { clipIds: [b.id], props: { hue: 150, saturation: 0.3 } }); H.run('set_transition', { clipId: b.id, transition: t.id, duration: 1 }); const r = await still(H.project, 3.45); judge(t.name, r); more.push([t.name, r.c]); }
    for (const t of app.content.titles.filter((x) => CATS.includes(x.category))) { const H = new History(base()); H.run('add_text', { content: t.name, start: 0, duration: 5, template: t.id }); const r = await still(H.project, 2.8); judge(t.name, r, 0.1); more.push([t.name, r.c]); }
    const n = Object.values(pics).flat().length; ok(EFFECTS.filter((x) => x.pack && CATS.includes(x.cat)).length === 41, 'effects missing: ' + EFFECTS.filter((x) => x.pack).length);
    ok(CATS.every((c) => TRANSITIONS.some((t) => t.cat === c)) && TRANSITIONS.filter((t) => CATS.includes(t.cat)).length === 9, 'transitions missing'); ok(app.content.titles.filter((t) => CATS.includes(t.category) && TEXT_TEMPLATES[t.id]).length === 15, 'titles missing');
    for (const [cat, cells] of Object.entries(pics)) { const c = document.createElement('canvas'), W = 6; c.width = 1920; c.height = 1060; c.className = 'packsheet'; c.style.cssText = 'position:fixed;inset:0;z-index:99999;width:100vw;height:100vh;background:#111'; const g = c.getContext('2d'); g.fillStyle = '#111'; g.fillRect(0, 0, 1920, 1060); g.font = '17px Segoe UI'; cells.forEach(([name, k], i) => { const x = (i % W) * 320, y = Math.floor(i / W) * 212; g.drawImage(k, x + 2, y + 2, 316, 178); g.fillStyle = '#fff'; g.fillText(name, x + 8, y + 200); }); document.body.append(c); await new Promise((r) => setTimeout(r, 250)); await host.call('test:shot', 'pack-' + cat.replace(/\W/g, '') + '.png'); c.remove(); }
    ok(!out.length, out.join('; ')); return n + ' pictures';
  });
  await test('effect packs: make, export, import and use an effect', async () => {
    const tmp = await host.call('test:write', { name: 'probe.txt', text: 'x' }), dir = tmp.replace(/[\\/][^\\/]+$/, ''), file = dir + '\\test-pack.vspack', name = 'Selftest Invert ' + Date.now() % 100000;
    const r = await run('create_effect', { name, glsl: 'vec4 fx(vec2 uv){vec4 c=T(uv);c.rgb=mix(c.rgb,1.-c.rgb,u_amount);return c;}', params: [{ key: 'amount', label: 'Amount', min: 0, max: 1, def: 1 }] });
    ok(effectById.has(r.effect) && EFFECTS.some((e) => e.id === r.effect), 'effect not in the library ' + JSON.stringify(r));
    const badMsg = await run('create_effect', { name: 'Selftest Broken', glsl: 'vec4 fx(vec2 uv){return nope;}' }).then((v) => 'accepted ' + JSON.stringify(v), (e) => e.message); ok(/did not compile/.test(badMsg), 'broken shader accepted: ' + badMsg); const bad = { file: /File: (.+)$/.exec(badMsg)?.[1] };
    const f = await run('create_filter', { name: 'Selftest Warm', props: { temperature: 0.4, contrast: 0.1 } }); ok((await import('../core/effects.js')).LOOKS[f.filter], 'filter not added');
    const ex = await run('export_pack', { path: file, name: 'Selftest pack', kinds: ['effects', 'filters'] }); ok(ex.files >= 3, 'export ' + JSON.stringify(ex));
    const im = await run('import_pack', { path: file }); ok(im.counts.effects >= 1 && im.counts.filters >= 1, 'import ' + JSON.stringify(im));
    const list = await run('list_packs', {}); ok(list.packs.some((p) => p.name === 'Selftest pack'), 'pack not listed');
    await host.call('pack:remove', { id: 'selftest-pack' }); for (const it of [r.file, f.file, bad.file]) if (it) await host.call('pack:delete_item', { file: it }); await reload(app);
    const tr = await run('create_transition', { name: 'Selftest Iris', glsl: 'vec4 transition(vec2 uv){ float d = distance(uv, vec2(.5)); return mix(getFromColor(uv), getToColor(uv), step(d, progress * .8)); }', tags: 'shape' });
    ok(transitionById.has(tr.transition), 'transition not added ' + JSON.stringify(tr));
    const st = await run('create_sticker', { name: 'Selftest Star', svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><polygon points="50,5 61,38 95,38 67,58 78,92 50,72 22,92 33,58 5,38 39,38" fill="#ffb020"/></svg>', size: 256 });
    ok(st.size === '256x256' && (app.content.images || []).some((x) => x.id === st.sticker), 'sticker ' + JSON.stringify(st));
    const unsafe = await run('create_sticker', { name: 'x', svg: '<svg><script>alert(1)</script></svg>' }).then(() => 'accepted', (e) => e.message); ok(/scripts/.test(unsafe), 'unsafe svg ' + unsafe);
    const so = await run('create_sound', { name: 'Selftest Blip', preset: 'Pop', recipe: { volume: 0.5 } }); ok((app.content.sounds || []).some((x) => x.id === so.sound) && so.seconds > 0.05, 'sound ' + JSON.stringify(so));
    const src = await run('get_item_source', { kind: 'sound', name: so.sound }); ok(src.recipe?.volume === 0.5, 'sound recipe ' + JSON.stringify(src).slice(0, 200));
    const fx = await run('get_item_source', { kind: 'effect', name: 'Soft Blur' }); ok(/vec4 fx/.test(fx.glsl), 'effect source');
    for (const f of [tr.file, st.file, so.file]) if (f) await host.call('test:rm_content', { file: f }).catch(() => {});
    return `${ex.files} files`;
  });
}
