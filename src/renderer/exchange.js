// Menu actions for captions, EDL and XML files, LUTs and numbered pictures.
import { toSRT, fromSRT, toEDL, fromEDL, toXML, fromXML } from '../core/interchange.js';
import { projectDuration } from '../core/model.js';
import { h, modal, fill } from './ui.js';

const saveText = async (app, ext, text) => { if (!text.trim()) throw new Error('There is nothing to save yet'); const f = await host.call('text:save', { name: app.project.name, ext, text }); if (f) app.toast('Saved ' + f); };
export const exportFile = (app, kind) => saveText(app, kind, { srt: toSRT, edl: toEDL, xml: toXML }[kind](app.project));
export function addCaptionText(app, text) { const captions = fromSRT(text); app.exec('add_captions', { captions }); return captions.length; }
export async function importCaptions(app) { const f = await host.call('text:open', { name: 'Captions', extensions: ['srt', 'vtt'] }); if (f) app.toast(`${addCaptionText(app, f.text)} captions added`); }
// Rebuilds a cut list. Media is looked up by path, then by name among files already imported.
export async function placeTimeline(app, { items }) {
  const missing = new Set(), found = new Map(), key = (i) => i.path || i.name;
  for (const i of items) { const k = key(i); if (found.has(k)) continue; let m = app.project.media.find((x) => x.path === i.path || x.name === i.name); if (!m && i.path) m = await host.call('media:probe', i.path).catch(() => null); found.set(k, m || null); if (!m) missing.add(i.name); }
  let placed = 0; const t0 = projectDuration(app.project);
  app.group(() => {
    const layers = new Map(), track = (type, n) => { const k = type + n; if (!layers.has(k)) { const l = app.project.tracks.filter((t) => t.type === type && !t.locked); layers.set(k, l[n]?.id || app.exec('add_track', { type }).trackId); } return layers.get(k); };
    for (const i of [...items].sort((a, b) => a.start - b.start)) {
      const m = found.get(key(i)); if (!m) continue; const type = m.kind === 'audio' ? 'audio' : 'video';
      if (i.audio && type === 'video') continue; // the sound of a video clip comes with its picture
      const { mediaId } = app.exec('add_media', { media: m }), c = app.exec('add_clip', { mediaId, trackId: track(type, i.layer || 0), start: t0 + i.start, in: Math.max(0, i.in), duration: i.duration * i.speed });
      if (i.speed !== 1) app.exec('set_speed', { clipId: c.id, speed: i.speed }); if (i.disabled) app.exec('set_clip', { clipIds: [c.id], disabled: true }); placed++;
    }
  });
  return { placed, missing: [...missing] };
}
export async function importTimeline(app) {
  const f = await host.call('text:open', { name: 'Timeline', extensions: ['edl', 'xml'] }); if (!f) return;
  const data = /\.edl$/i.test(f.name) ? fromEDL(f.text, app.project.fps) : fromXML(new DOMParser().parseFromString(f.text, 'text/xml')), r = await placeTimeline(app, data);
  app.toast(`${r.placed} clips placed.${r.missing.length ? ` Not found: ${r.missing.slice(0, 5).join(', ')}. Import those files first, then try again.` : ''}`, r.missing.length > 0);
}
export async function importLut(app) { const ids = [...app.sel], f = await host.call('text:open', { name: 'LUT', extensions: ['cube'], asFile: true }); if (f) app.exec('set_lut', { clipIds: ids, path: f.file, name: f.name }); }
export async function importSequence(app) { const [file] = await host.call('dialog:media'); if (!file) return; const media = await app.busy('Reading the pictures', () => host.call('media:sequence', { file, fps: app.project.fps })), { mediaId } = app.exec('add_media', { media }); app.exec('add_clip', { mediaId }); }
export function showCredits(app) { const l = app.project.media.filter((m) => m.credit).map((m) => m.credit); modal('Credits for stock media', l.length ? [h('p', { class: 'dim' }, 'Add these lines to your video description. Some licenses require it.'), h('textarea', { rows: 10, readonly: true, value: l.join('\n') })] : h('p', {}, 'This project uses no stock media that needs a credit.')); }

// ---- Source preview: watch a file, mark the part you want, then add it.
export function openSource(app, m, from) {
  const url = 'wvs://app/__media?path=' + encodeURIComponent(m.proxy || m.path); if (m.kind === 'image') return modal(m.name, h('img', { src: url, class: 'srcview' }), { wide: true });
  const v = h(m.kind === 'audio' ? 'audio' : 'video', { src: url, controls: true, class: 'srcview' }), label = h('span', { class: 'grow dim' }); let a = 0, b = m.duration; const paint = () => fill(label, `In ${a.toFixed(2)}s, out ${b.toFixed(2)}s, length ${(b - a).toFixed(2)}s`), d = modal(m.name, [v, h('div', { class: 'row', style: 'margin-top:12px' }, h('button', { class: 'btn', onclick: () => { a = Math.min(v.currentTime, m.duration - 0.1); if (b <= a) b = m.duration; paint(); } }, '{ Mark in'), h('button', { class: 'btn', onclick: () => { b = Math.max(v.currentTime, a + 0.1); paint(); } }, 'Mark out }'), label, h('button', { class: 'btn', onclick: () => add({ start: app.player.time, insert: true }) }, 'Insert at playhead'), h('button', { class: 'btn hot', onclick: () => add({}) }, 'Add to end'))], { wide: true, onclose: () => { v.pause(); v.removeAttribute('src'); v.load(); } });
  const add = (o) => { if (app.run('add_clip', { mediaId: m.id, in: a, duration: b - a, ...o })) d.close(); }; if (from) v.addEventListener('loadedmetadata', () => { v.currentTime = from; }, { once: true }); paint(); return d;
}

// ---- Video scopes drawn from the picture in the player.
export function scopes(app) {
  const W = 256, H = 100, make = (t) => { const c = h('canvas', { width: W, height: H }); return { el: h('div', {}, h('span', {}, t), c), g: c.getContext('2d') }; }, wave = make('Waveform'), hist = make('Histogram'), vec = make('Vectorscope'), small = new OffscreenCanvas(W, 72), sg = small.getContext('2d', { willReadFrequently: true });
  const draw = () => {
    sg.drawImage(app.canvas, 0, 0, W, 72); const d = sg.getImageData(0, 0, W, 72).data, n = [0, 1, 2].map(() => new Uint32Array(256)), w = new ImageData(W, H), v = new ImageData(W, H);
    for (let i = 0; i < d.length; i += 4) { const r = d[i], g = d[i + 1], b = d[i + 2], y = 0.2126 * r + 0.7152 * g + 0.0722 * b, x = (i / 4) % W; n[0][r]++; n[1][g]++; n[2][b]++; let k = (Math.round((1 - y / 255) * (H - 1)) * W + x) * 4; w.data[k] += 30; w.data[k + 1] += 90; w.data[k + 2] += 60; w.data[k + 3] = 255; const u = (b - y) / 1.8556 / 255, q = (r - y) / 1.5748 / 255; k = (Math.round((0.5 - q) * (H - 1)) * W + Math.round(W / 2 + u * (H - 1))) * 4; v.data[k] = Math.min(255, r + 60); v.data[k + 1] = Math.min(255, g + 60); v.data[k + 2] = Math.min(255, b + 60); v.data[k + 3] = 255; }
    wave.g.putImageData(w, 0, 0); vec.g.putImageData(v, 0, 0); vec.g.strokeStyle = '#ffffff33'; vec.g.beginPath(); vec.g.arc(W / 2, H / 2, H / 2 - 2, 0, 7); vec.g.stroke();
    hist.g.clearRect(0, 0, W, H); hist.g.globalCompositeOperation = 'lighter'; ['#e24', '#2c4', '#36f'].forEach((c, j) => { const top = [...n[j]].sort((a, b) => b - a)[3] || 1; hist.g.fillStyle = c; for (let i = 0; i < 256; i++) { const y = Math.min(H, (n[j][i] / top) * H); hist.g.fillRect(i, H - y, 1, y); } }); hist.g.globalCompositeOperation = 'source-over';
  };
  const box = h('div', { class: 'scopes' }, wave.el, hist.el, vec.el), t = setInterval(() => { if (!box.isConnected) return clearInterval(t); draw(); }, 150); setTimeout(draw); return box;
}

// ---- Curve editor: drag points to change when and how much, double-click to add or remove.
export function curveEditor(app, c, prop, { valueAt, PROPS }) {
  const W = 310, H = 130, P = 10, NS = 'http://www.w3.org/2000/svg', el = (t, a) => { const e = document.createElementNS(NS, t); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); return e; }, keys = c.keyframes[prop].map((k) => ({ ...k })), vs = keys.map((k) => k.v), lo0 = Math.min(...vs), hi0 = Math.max(...vs), room = (hi0 - lo0 || Math.abs(hi0) || 1) * 0.35, lo = Math.max(PROPS[prop][1], lo0 - room), hi = Math.min(PROPS[prop][2], hi0 + room), X = (t) => P + (t / c.duration) * (W - 2 * P), Y = (v) => H - P - ((v - lo) / (hi - lo || 1)) * (H - 2 * P), svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'curve' });
  const at = (e) => { const b = svg.getBoundingClientRect(), x = ((e.clientX - b.left) / b.width) * W, y = ((e.clientY - b.top) / b.height) * H; return { t: Math.min(c.duration, Math.max(0, ((x - P) / (W - 2 * P)) * c.duration)), v: Math.min(hi, Math.max(lo, lo + ((H - P - y) / (H - 2 * P)) * (hi - lo))) }; }, save = () => app.run('set_keyframes', { clipId: c.id, prop, keyframes: [...keys].sort((a, b) => a.t - b.t) });
  const draw = () => { const f = { ...c, keyframes: { [prop]: [...keys].sort((a, b) => a.t - b.t) } }; let d = ''; for (let i = 0; i <= 120; i++) { const t = (i / 120) * c.duration; d += `${i ? 'L' : 'M'}${X(t).toFixed(1)} ${Y(valueAt(f, prop, t)).toFixed(1)}`; } svg.replaceChildren(el('path', { d, class: 'line' })); keys.forEach((k, i) => { const p = el('circle', { cx: X(k.t), cy: Y(k.v), r: 5 }); p.addEventListener('pointerdown', (e) => { e.stopPropagation(); let moved = false; const move = (ev) => { moved = true; Object.assign(k, at(ev)); draw(); }, up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); if (moved) save(); }; addEventListener('pointermove', move); addEventListener('pointerup', up); }); p.addEventListener('dblclick', (e) => { e.stopPropagation(); keys.splice(i, 1); save(); }); svg.append(p); }); };
  svg.addEventListener('dblclick', (e) => { keys.push({ ...at(e), ease: keys[0]?.ease || 'ease' }); save(); }); draw(); return svg;
}
