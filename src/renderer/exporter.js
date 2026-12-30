// Frame-by-frame export and still pictures, using exact frames decoded by FFmpeg.
import { endOf, leadOf, tailOf, projectDuration, expand, PROPS } from '../core/model.js';
import { History } from '../core/commands.js';
import { Engine, loadLuts } from './engine.js';
import { picture } from './player.js';

const even = (x) => Math.max(2, Math.round(x / 2) * 2);

class FrameSource {
  constructor(p, fps, W, H) { this.p = expand(p); this.fps = fps; this.W = W; this.H = H; this.open = new Map(); }
  tail(c) { return tailOf(this.p, c); }
  // Clips that need a decoded frame at time t.
  needed(t) { const vis = new Set(this.p.tracks.filter((k) => k.type === 'video' && !k.hidden).map((k) => k.id)); return this.p.clips.filter((c) => c.type === 'media' && !c.disabled && vis.has(c.trackId) && t >= c.start - leadOf(this.p, c) - 1e-6 && t < endOf(c) + this.tail(c) - 1e-6); }
  async load(t) {
    const need = this.needed(t), ids = new Set(need.map((c) => c.id));
    for (const [id, d] of this.open) if (!ids.has(id)) { this.open.delete(id); if (d.id) host.call('dec:close', d.id); }
    await Promise.all(need.map(async (c) => {
      const m = this.p.media.find((x) => x.id === c.mediaId); if (!m) throw new Error('A clip has lost its media file');
      let d = this.open.get(c.id);
      if (!d) {
        if (m.kind === 'image') d = { frame: await picture(m.path).promise };
        else {
          const top = Math.max(c.props.scale ?? PROPS.scale[0], ...(c.keyframes.scale || []).map((k) => k.v), 0.05), k = Math.min(1, (Math.min(this.W / m.width, this.H / m.height) * top)), width = even(m.width * k), height = even(m.height * k), lt = t - c.start;
          d = { id: await host.call('dec:open', { file: m.path, start: Math.max(0, c.in + lt * c.speed), speed: c.speed, fps: this.fps, width, height, compact: true, duration: c.duration - lt + this.tail(c) }), width, height, n: 0 };
        }
        this.open.set(c.id, d);
      }
      // A transition that begins before the file's first picture holds that picture until its time comes.
      if (d.id && d.frame && c.in + (t - c.start) * c.speed < -1e-6) return;
      // The next frame is fetched while this one is being drawn.
      if (d.id) { const got = await (d.next || host.call('dec:read', d.id)); d.next = host.call('dec:read', d.id); d.next.catch(() => {}); if (got) d.frame = { [got.length === d.width * d.height * 1.5 ? 'nv12' : 'data']: got, width: d.width, height: d.height, key: ++d.n }; }
    }));
  }
  get = (c) => this.open.get(c.id)?.frame || null;
  close() { for (const d of this.open.values()) if (d.id) host.call('dec:close', d.id); this.open.clear(); }
}

let still;
export async function renderStill(p, t, maxSide = 960, flat = false) {
  const k = Math.min(1, maxSide / Math.max(p.width, p.height)), W = even(p.width * k), H = even(p.height * k), end = projectDuration(p);
  still ||= new Engine(new OffscreenCanvas(W, H), W, H); still.resize(W, H);
  t = Math.min(Math.max(0, t), Math.max(0, end - 1 / p.fps));
  await loadLuts(expand(p)); const src = new FrameSource(p, p.fps, W, H);
  try { await src.load(t); still.textures.forEach((x) => { x.key = null; }); still.flat = flat; still.render(p, t, src.get); return await still.canvas.convertToBlob({ type: 'image/jpeg', quality: 0.85 }); } finally { src.close(); }
}
export async function blobBase64(b) { const u = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); }

// A copy of the project with only the part between two times.
export function onlyRange(p, { start, end }) { const h = new History({ ...structuredClone(p), tracks: p.tracks.map((t) => ({ ...t, locked: false })) }), d = projectDuration(p), ranges = [...(start > 0 ? [{ start: 0, end: start }] : []), ...(end < d ? [{ start: end, end: d + 1 }] : [])]; if (ranges.length) h.run('delete_ranges', { ranges }); return h.project; }

// options: {format, quality, height, fps, out, hardware}. Returns the saved path, or null if stopped.
export async function exportVideo(project, o, onProgress = () => {}, job = {}) {
  const p = structuredClone(project), duration = projectDuration(p);
  if (!duration) throw new Error('The timeline is empty');
  if (o.format === 'mp3' || o.format === 'wav') { onProgress(0.2); return host.call('export:audio', { project: p, duration, out: o.out, format: o.format }); }
  await loadLuts(expand(p)); const fps = o.fps || p.fps, k = (o.height || p.height) / p.height, W = even(p.width * k), H = even(p.height * k), total = Math.max(1, Math.round(duration * fps));
  const engine = new Engine(new OffscreenCanvas(W, H), W, H), src = new FrameSource(p, fps, W, H), enc = await host.call('enc:open', { project: p, width: W, height: H, fps, duration, format: o.format, quality: o.quality, out: o.out, hardware: o.hardware, compact: W % 4 === 0 && !['gif', 'mov_prores'].includes(o.format) });
  const compact = enc.compact, buf = new Uint8Array(W * H * (compact ? 1.5 : 4)), waiting = [], ship = async () => { await waiting.shift()(buf); pending.push(host.call('enc:write', { id: enc.id, bytes: buf })); if (pending.length > 3) await pending.shift(); }, began = performance.now(); let pending = [], done = false;
  try {
    for (let i = 0; i < total; i++) {
      if (job.cancelled) break;
      const t = i / fps; await src.load(t); waiting.push(compact ? engine.nv12(p, t, src.get) : async () => engine.pixels(p, t, src.get, buf)); if (!compact || waiting.length > 2) await ship();
      if (i % 5 === 0) onProgress(i / total, (performance.now() - began) / 1000);
      if (i % 60 === 0) engine.sweep(new Set(src.needed(t).map((c) => c.id)));
    }
    while (waiting.length && !job.cancelled) await ship(); await Promise.all(pending); done = !job.cancelled;
    const out = await host.call('enc:close', { id: enc.id, cancel: !done }); onProgress(1); return out;
  } catch (e) { await Promise.allSettled(pending); if (!done) await host.call('enc:close', { id: enc.id, cancel: true }).catch(() => {}); throw e; } finally { src.close(); engine.destroy(); }
}
