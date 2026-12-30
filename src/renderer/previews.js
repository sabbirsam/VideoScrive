// Library pictures: each one is the real effect, look, transition or template drawn on our own sample scenes.
import { createProject, newClip } from '../core/model.js';
import { History } from '../core/commands.js';
import { Engine, loadLuts } from './engine.js';

const W = 208, H = 117, done = new Map(), queue = []; let engine, scenes, busy;
function draw() {
  const make = (sky, sun, hills) => { const c = new OffscreenCanvas(W, H), g = c.getContext('2d'), s = g.createLinearGradient(0, 0, 0, H); sky.forEach((k, i) => s.addColorStop(i / (sky.length - 1), k)); g.fillStyle = s; g.fillRect(0, 0, W, H); g.fillStyle = sun[3]; g.beginPath(); g.arc(sun[0], sun[1], sun[2], 0, 7); g.fill(); hills.forEach(([color, base, amp, f]) => { g.fillStyle = color; g.beginPath(); g.moveTo(0, H); for (let x = 0; x <= W; x += 4) g.lineTo(x, base + Math.sin(x * f + base) * amp + Math.sin(x * f * 2.7) * amp * 0.4); g.lineTo(W, H); g.fill(); }); return c; };
  const a = make(['#3f7fc4', '#a9d3ee', '#ffd9a8'], [150, 42, 13, '#fff3cf'], [['#6d87a8', 72, 9, 0.035], ['#3f7a5c', 88, 6, 0.05], ['#d98a4a', 104, 3, 0.03]]), g = a.getContext('2d');
  g.fillStyle = '#c93a3a'; g.fillRect(52, 74, 34, 24); g.fillStyle = '#7b2430'; g.beginPath(); g.moveTo(47, 75); g.lineTo(69, 57); g.lineTo(91, 75); g.fill(); g.fillStyle = '#ffe9a0'; g.fillRect(59, 81, 8, 8); g.fillRect(72, 81, 8, 8);
  const b = make(['#1b1440', '#7a3b82', '#ff8a5c'], [60, 70, 18, '#ffd27a'], [['#4a2a63', 84, 5, 0.06], ['#241743', 100, 3, 0.04]]), q = b.getContext('2d');
  for (let i = 0; i < 9; i++) { const x = 90 + i * 13, h = 26 + ((i * 37) % 38); q.fillStyle = '#150e2c'; q.fillRect(x, H - 14 - h, 11, h); q.fillStyle = '#ffd98a'; for (let y = H - 10 - h; y < H - 18; y += 7) q.fillRect(x + 2 + ((y * i) % 2) * 4, y, 2, 3); }
  return { a, b };
}
function project(kind, id, spec) {
  if (kind === 'template') { const hist = new History(createProject({ width: 960, height: 540 })); spec.run((n, a) => hist.run(n, a), 0); return [{ ...hist.project, background: '#39424c' }, spec.at]; }
  const p = createProject({ width: W, height: H }); p.media = ['a', 'b'].map((k) => ({ id: k, kind: 'image', width: W, height: H }));
  const c = newClip(p, { trackId: 't1', mediaId: 'a', start: 0, duration: 2 }); p.clips.push(c);
  if (kind === 'move') { const g = new History({ ...p, nextId: 50 }); g.run(spec.command, { clipIds: [c.id], ...spec.args }); return [g.project, spec.at]; }
  if (kind === 'effect') c.effects.push({ id: 'e', type: id, enabled: true, params: {} }); if (kind === 'look') c.props = { ...spec }; if (kind === 'lut') c.lut = { path: spec.file, name: spec.name, amount: 1 };
  if (kind === 'transition') { p.clips.push(newClip(p, { trackId: 't1', mediaId: 'b', start: 2, duration: 2, transition: { type: id, duration: 1 } })); return [p, /flash|fade_/.test(id) ? 2.22 : 2.45]; }
  return [p, 1.3];
}
// Previews can be drawn on the user's own footage: two frames of a clip become scenes a and b.
let srcKey = 'sample';
const cover = (bm) => { const c = new OffscreenCanvas(W, H), g = c.getContext('2d'), k = Math.max(W / bm.width, H / bm.height), w = bm.width * k, h = bm.height * k; g.drawImage(bm, (W - w) / 2, (H - h) / 2, w, h); return c; };
export const previewSource = () => srcKey;
export async function setPreviewFrames(key, blobs) {
  if (key === srcKey) return false;
  const next = blobs ? await Promise.all(blobs.map((b) => createImageBitmap(b))) : null;
  srcKey = key; done.clear(); scenes = next ? { a: cover(next[0]), b: cover(next[1] || next[0]) } : null; return true;
}
// Pictures are drawn a few at a time within a small time budget per frame, so the editor never stutters while
// the library fills in (there can be hundreds when the previews switch to your own footage).
let budget = 0;
function next() {
  if (!budget) budget = performance.now() + 6;
  const j = queue.shift(); if (!j) { busy = false; budget = 0; return; }
  if (j.canvas.isConnected) { try { if (!done.has(j.key)) { scenes ||= draw(); engine ||= new Engine(new OffscreenCanvas(W, H), W, H); const [p, t] = project(j.kind, j.id, j.spec); engine.sweep(new Set()); engine.render(p, t, (c, m) => ({ image: scenes[m.id], width: W, height: H, key: srcKey + m.id })); const c = new OffscreenCanvas(W, H); c.getContext('2d').drawImage(engine.canvas, 0, 0); done.set(j.key, c); } j.canvas.getContext('2d').drawImage(done.get(j.key), 0, 0); } catch (e) { console.warn(`Preview of ${j.id} failed: ${e.message}`); } }
  if (performance.now() < budget) next(); else { budget = 0; requestAnimationFrame(next); }
}
export function preview(kind, id, spec) { const canvas = document.createElement('canvas'), key = kind + id; canvas.width = W; canvas.height = H; if (done.has(key)) canvas.getContext('2d').drawImage(done.get(key), 0, 0); else { const go = () => { queue.push({ kind, id, spec, key, canvas }); if (!busy) { busy = true; requestAnimationFrame(next); } }; if (kind === 'lut') loadLuts({ clips: [{ lut: { path: spec.file } }] }).then(go, () => {}); else go(); } return canvas; }
