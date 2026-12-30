// Content packs on the page side: imported transitions, fonts, LUTs, reverb rooms, sounds, music and stickers.
import { addTransitions, dropTransition, transitionShader, transitionUniforms, addEffects, dropEffect, effectShader, LOOKS, EFFECTS } from '../core/effects.js';
import { TEXT_TEMPLATES } from '../core/model.js';
import { refreshNames } from '../core/commands.js';
import { Engine } from './engine.js';

export const SYSTEM_FONTS = ['Segoe UI', 'Segoe UI Light', 'Arial', 'Arial Black', 'Bahnschrift', 'Calibri', 'Cambria', 'Comic Sans MS', 'Consolas', 'Courier New', 'Georgia', 'Impact', 'Nirmala UI', 'Tahoma', 'Times New Roman', 'Trebuchet MS', 'Verdana'];
const url = (f) => 'wvs://app/__media?path=' + encodeURIComponent(f);
export const contentUrl = url;
const EMPTY = { transitions: [], fonts: [], luts: [], rooms: [], sounds: [], music: [], stickers: [], effects: [], filters: [], titles: [], images: [], scenes: [], folders: [] };

// Each imported shader is compiled once on this PC. Ones that fail are hidden and remembered, so they are not tried again.
const OK = 'vs.transitions.ok', BAD = 'vs.transitions.bad';
const read = (k) => { try { return JSON.parse(localStorage.getItem(k) || '{}'); } catch { return {}; } };
async function check(list, onDone) {
  const ok = read(OK), bad = read(BAD), sig = (t) => String(t.body.length), todo = [];
  for (const t of list) { if (bad[t.id] === sig(t)) dropTransition(t.id); else if (ok[t.id] !== sig(t)) todo.push(t); }
  if (!todo.length) return onDone?.(0);
  let e; try { e = new Engine(new OffscreenCanvas(16, 9), 16, 9); } catch { return onDone?.(0); }
  const a = e.take(), b = e.take(), out = e.take(); e.clear(a, [1, 0, 0, 1]); e.clear(b, [0, 0, 1, 1]); let dropped = 0;
  for (let i = 0; i < todo.length; i++) {
    const t = todo[i];
    try { e.pass('chk:' + t.id, transitionShader(t), transitionUniforms(a, b, 0.5, [16, 9], 0.5), out); if (e.gl.getError()) throw new Error('GL error'); ok[t.id] = sig(t); }
    catch { bad[t.id] = sig(t); dropTransition(t.id); dropped++; }
    if (i % 25 === 24) await new Promise((r) => setTimeout(r, 0)); // keep the page responsive
  }
  localStorage.setItem(OK, JSON.stringify(ok)); localStorage.setItem(BAD, JSON.stringify(bad)); e.gl.getExtension('WEBGL_lose_context')?.loseContext(); onDone?.(dropped);
}

// Pack effects are compiled once; any that fail are hidden with a note in the console.
function checkEffects(list) {
  if (!list.length) return 0; let e; try { e = new Engine(new OffscreenCanvas(16, 9), 16, 9); } catch { return 0; }
  const a = e.take(), out = e.take(); e.clear(a, [1, 0, 0, 1]); let dropped = 0;
  for (const d of list) { try { const u = { tex: a, res: [16, 9], time: 0 }; for (const k of d.params) u['u_' + k.key] = k.def; e.pass('chk:' + d.id, effectShader(d), u, out); if (e.gl.getError()) throw new Error('GL error'); } catch { console.warn(`Effect "${d.name}" did not compile and was hidden`); dropEffect(d.id); dropped++; } }
  e.gl.getExtension('WEBGL_lose_context')?.loseContext(); return dropped;
}
const MINE = new Set();
// Filters, titles and scene templates from packs join the built-in lists under their own keys.
function addMine(c) {
  for (const k of MINE) { delete LOOKS[k]; delete TEXT_TEMPLATES[k]; } MINE.clear();
  for (const f of c.filters) { LOOKS[f.id] = { ...f.props }; MINE.add(f.id); }
  for (const t of c.titles) { TEXT_TEMPLATES[t.id] = { ...t.style }; MINE.add(t.id); }
}
export async function loadContent(app, { fresh = false } = {}) {
  let c; try { c = { ...EMPTY, ...(await host.call('content:list', { fresh })) }; } catch (e) { console.warn('Content packs: ' + e.message); c = { ...EMPTY }; }
  app.content = c;
  const added = addTransitions(c.transitions);
  import('./feat-scenes.js').then((m) => { for (const x of c.scenes) if (!m.TEMPLATES.some((t) => t.name === x.id)) m.TEMPLATES.push({ name: x.id, label: x.name, about: x.about || x.name, duration: x.duration, transparent: x.transparent, vars: x.vars, html: x.html, css: x.css, js: x.js, mine: true }); }).catch(() => {});
  for (const e of EFFECTS.filter((x) => x.pack)) dropEffect(e.id); app.effectsDropped = checkEffects(addEffects(c.effects)); addMine(c); refreshNames();
  // Fonts load in the background; text using them redraws when they arrive.
  const fams = [...new Set(c.fonts.map((f) => f.family))];
  app.fontsReady = Promise.all(c.fonts.map((f) => { const face = new FontFace(f.family, `url("${url(f.file)}")`, { style: f.style, weight: f.weight }); document.fonts.add(face); return face.load().catch(() => null); })).then(() => { app.emit?.('fonts'); app.player?.invalidate(); });
  const list = document.getElementById('fonts'); if (list) { list.replaceChildren(); [...SYSTEM_FONTS, ...fams].forEach((f) => { const o = document.createElement('option'); o.value = f; list.append(o); }); }
  app.fontFamilies = [...SYSTEM_FONTS, ...fams];
  app.contentReady = check(added, (n) => { if (n) console.warn(`${n} imported transitions did not compile and were hidden`); app.emit?.('lib'); });
  return c;
}

// Lookups used by tools, the library and the AI.
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
export function findItem(app, kind, key) {
  const l = app.content?.[kind] || [], k = norm(key);
  const x = l.find((i) => i.id === key) || l.find((i) => norm(i.name) === k) || l.find((i) => norm(i.name).includes(k));
  if (!x) throw new Error(`No ${kind.replace(/s$/, '')} called "${key}". Use list_content to see the names.`);
  return x;
}
