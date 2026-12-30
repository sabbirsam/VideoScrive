// Live preview: keeps media elements in step with the playhead and mixes their sound.
import { valueAt, endOf, leadOf, tailOf, projectDuration, expand } from '../core/model.js';
import { soundChain, streamOf, plainSound, EQ_BANDS, EQ_Q } from '../core/audio.js';
import { Engine, loadLuts, luts } from './engine.js';

export const mediaUrl = (file) => 'wvs://app/__media?path=' + encodeURIComponent(file);
const pictures = new Map();
export function picture(file) {
  let e = pictures.get(file);
  if (!e) {
    pictures.set(file, (e = { ready: null }));
    e.promise = new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('Could not open picture ' + file)); i.src = mediaUrl(file); })
      .then((i) => { const w = i.naturalWidth || 1000, h = i.naturalHeight || 1000, k = Math.min(1, 8192 / Math.max(w, h)), c = new OffscreenCanvas(Math.round(w * k), Math.round(h * k)); c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); return (e.ready = { image: c, width: c.width, height: c.height, key: file }); });
  }
  return e;
}

export class Player {
  constructor(canvas, app) {
    this.app = app; this.engine = new Engine(canvas, 960, 540); this.time = 0; this.playing = false; this.items = new Map(); this.quality = 0.5; this.dirty = true; this.level = 0; this.failed = new Set(); this.buses = new Map(); this.sounds = new Map(); this.until = null;
    const loop = () => { try { this.tick(); } catch (e) { if (this.lastError !== e.message) { this.lastError = e.message; app.toast(e.message, true); } } requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }
  get project() { return this.app.history.project; }
  audio() {
    if (!this.ac) { this.ac = new AudioContext({ latencyHint: 'interactive' }); this.master = this.ac.createGain(); this.meter = this.ac.createAnalyser(); this.meter.fftSize = 1024; this.master.connect(this.meter).connect(this.ac.destination); this.buf = new Float32Array(1024); }
    return this.ac;
  }
  play() { const d = projectDuration(this.project); if (!d) return; if (this.time >= d - 0.02) this.time = 0; this.audio().resume(); this.playing = true; this.from = performance.now() - this.time * 1000; this.app.emit('play'); }
  playRange() { const r = this.project.range; if (!r) return this.play(); this.seek(r.start); this.play(); this.until = r.end; }
  pause() { this.playing = false; this.until = null; this.dirty = true; this.app.emit('play'); }
  toggle() { this.playing ? this.pause() : this.play(); }
  seek(t) { this.time = Math.max(0, Math.round(t * this.project.fps) / this.project.fps); this.from = performance.now() - this.time * 1000; this.dirty = true; this.app.emit('time'); }
  invalidate() { this.dirty = true; }
  // Left and right balance with the same rule as the export. Mono sound is spread to both sides first.
  balancer() { const ac = this.audio(), input = ac.createGain(), s = ac.createChannelSplitter(2), l = ac.createGain(), r = ac.createGain(), output = ac.createChannelMerger(2); input.channelCount = 2; input.channelCountMode = 'explicit'; input.connect(s); s.connect(l, 0); s.connect(r, 1); l.connect(output, 0, 0); r.connect(output, 0, 1); return { input, output, set: (p) => { l.gain.value = Math.min(1, 1 - p); r.gain.value = Math.min(1, 1 + p); } }; }
  // One mixer channel for each track.
  bus(id) { let b = this.buses.get(id); if (!b) { const ac = this.audio(), bal = this.balancer(), gain = ac.createGain(), meter = ac.createAnalyser(); meter.fftSize = 1024; gain.connect(bal.input); bal.output.connect(meter); meter.connect(this.master); this.buses.set(id, (b = { gain, bal, meter, buf: new Float32Array(1024) })); } return b; }
  busLevel(id) { if (!this.playing) return 0; let m = 0; for (const [k, b] of this.buses) if (k === id || k.startsWith(id + '/')) { b.meter.getFloatTimeDomainData(b.buf); for (const v of b.buf) m = Math.max(m, Math.abs(v)); } return m; }
  // Voice filters, pitch and noise reduction cannot run live, so a copy of the sound is made in the background and swapped in.
  soundFor(c, m) {
    const chain = soundChain(c), rv = c.sound?.reverb?.path ? c.sound.reverb : null, stream = streamOf(c, m); if (!chain.length && !rv && !stream) return null; const key = m.path + '|' + stream + '|' + chain.join() + (rv ? `|${rv.path}|${rv.mix}` : ''); let e = this.sounds.get(key);
    if (!e) { this.sounds.set(key, (e = { path: null })); if (m.duration > 120) this.app.toast('Preparing the changed sound. Until then you hear the original.'); e.promise = host.call('media:sound', { file: m.path, sound: c.sound, denoise: c.denoise, voiceEnhance: c.voiceEnhance, audioStream: stream }).then((f) => { e.path = f; this.dirty = true; }, (x) => { e.failed = true; this.app.toast(`Could not prepare the sound: ${x.message}`, true); }); }
    return e.path;
  }
  item(c, m) {
    let i = this.items.get(c.id); const file = m.proxy || m.path;
    if (i && i.file !== file) { this.drop(c.id); i = null; }
    if (!i) {
      const el = document.createElement(m.kind === 'audio' || c.audioOnly ? 'audio' : 'video');
      el.preload = 'auto'; el.crossOrigin = 'anonymous'; el.preservesPitch = true; el.src = mediaUrl(file); i = { el, file };
      el.addEventListener('seeked', () => { this.dirty = true; }); el.addEventListener('loadeddata', () => { this.dirty = true; });
      el.addEventListener('error', () => this.needProxy(m)); el.addEventListener('loadedmetadata', () => { if (m.kind === 'video' && el.tagName === 'VIDEO' && !el.videoWidth) this.needProxy(m); });
      if (m.hasAudio || m.kind === 'audio') {
        const ac = this.audio(), band = (type, f) => { const b = ac.createBiquadFilter(); b.type = type; b.frequency.value = f; return b; };
        i.low = band('lowshelf', 200); i.mid = band('peaking', 1000); i.high = band('highshelf', 4000); i.gain = ac.createGain(); i.bands = EQ_BANDS.map((f) => { const b = band('peaking', f); b.Q.value = EQ_Q; return b; });
        i.bal = this.balancer(); i.src = ac.createMediaElementSource(el); i.src.connect(i.low).connect(i.mid).connect(i.high); i.bands.reduce((a, b) => a.connect(b), i.high).connect(i.gain).connect(i.bal.input);
      } else el.muted = true;
      this.items.set(c.id, i);
    }
    return i;
  }
  // Files this app cannot play directly get a preview copy. Export still uses the original.
  async needProxy(m) {
    if (m.proxy || this.failed.has(m.path)) return;
    this.failed.add(m.path); this.app.toast(`Making a preview copy of ${m.name}`);
    try { const p = await host.call('media:process', { kind: 'proxy', file: m.path, duration: undefined }); this.app.history.project.media.filter((x) => x.path === m.path).forEach((x) => { x.proxy = p.path; }); this.dirty = true; this.app.emit('project'); } catch (e) { this.app.toast(`${m.name}: ${e.message}`, true); }
  }
  drop(id) { const i = this.items.get(id); if (!i) return; i.el.pause(); i.el.removeAttribute('src'); i.el.load(); this.swapSound(i, null); i.gain?.disconnect(); i.bal?.output.disconnect(); this.items.delete(id); }
  swapSound(i, file) {
    if ((i.fxPath || null) === file || !i.src) return; if (i.fx) { i.fx.pause(); i.fxNode.disconnect(); i.fx.removeAttribute('src'); i.fx.load(); i.fx = null; }
    i.src.disconnect(); if (file) { i.fx = new Audio(); i.fx.crossOrigin = 'anonymous'; i.fx.preload = 'auto'; i.fx.preservesPitch = true; i.fx.src = mediaUrl(file); i.fxNode = this.ac.createMediaElementSource(i.fx); i.fxNode.connect(i.low); } else i.src.connect(i.low); i.fxPath = file;
  }
  wanted(p, t) {
    const out = new Map(), tracks = new Map(p.tracks.map((k) => [k.id, k]));
    for (const c of p.clips) {
      if (c.type !== 'media' || c.disabled) continue;
      const m = p.media.find((x) => x.id === c.mediaId); if (!m || m.kind === 'image') continue;
      const k = tracks.get(c.trackId); if (k.type === 'video' && k.hidden && k.muted) continue;
      const tail = tailOf(p, c), lead = leadOf(p, c), on = t >= c.start - 1e-6 && t < endOf(c) - 1e-6;
      if (t < c.start - 1.2 - lead || t >= endOf(c) + tail) continue;
      out.set(c.id, { c, m, on, lead, sound: on && !c.muted && !k.muted });
    }
    return out;
  }
  sync(p, t) {
    const want = this.wanted(p, t), byId = new Map(p.tracks.map((k) => [k.id, k])); for (const [id, b] of this.buses) { const k = byId.get(id); if (k) { b.gain.gain.value = k.volume ?? 1; b.bal.set(k.pan || 0); } }
    for (const id of [...this.items.keys()]) if (!want.has(id)) this.drop(id);
    for (const { c: own, m, on, lead, sound } of want.values()) {
      const c = plainSound(own, byId.get(own.trackId));
      const i = this.item(p.tracks.find((k) => k.id === c.trackId).type === 'audio' ? { ...c, audioOnly: true } : c, m), el = i.el, lt = t - c.start, at = Math.min(Math.max(0, m.duration - 0.05), Math.max(0, c.in + Math.max(-lead, lt) * c.speed));
      if (i.gain) {
        const fade = Math.min(1, c.fadeIn ? lt / c.fadeIn : 1, c.fadeOut ? (c.duration - lt) / c.fadeOut : 1);
        const file = this.soundFor(c, m); this.swapSound(i, file); i.bal.set(valueAt(c, 'pan', lt)); if (i.track !== c.trackId) { i.bal.output.disconnect(); const k = byId.get(c.trackId), b = this.bus(c.trackId); b.gain.gain.value = k.volume ?? 1; b.bal.set(k.pan || 0); i.bal.output.connect(b.gain); i.track = c.trackId; }
        i.gain.gain.value = sound && (file || !streamOf(c, m)) ? valueAt(c, 'volume', lt) * Math.max(0, fade) : 0; i.low.gain.value = c.eq.low; i.mid.gain.value = c.eq.mid; i.high.gain.value = c.eq.high; i.bands.forEach((b, k) => { b.gain.value = c.eq.bands?.[k] || 0; });
      }
      for (const e of i.fx ? [el, i.fx] : [el]) if (this.playing && t >= c.start - lead && c.in + lt * c.speed >= 0 && at < m.duration - 0.06) {
        // Small drift is caught up by playing a little faster or slower; only a large gap is fixed by seeking, which can show a gap.
        const drift = at - e.currentTime, base = Math.min(16, Math.max(0.0625, c.speed));
        if (e.paused ? Math.abs(drift) > 0.04 : Math.abs(drift) > 0.6 * Math.max(1, c.speed)) { e.currentTime = at; e.playbackRate = base; }
        else e.playbackRate = Math.abs(drift) > 0.05 ? Math.min(16, Math.max(0.0625, base * (1 + Math.max(-0.25, Math.min(0.25, drift))))) : base;
        if (e.paused) e.play().catch(() => {});
      } else { if (!e.paused) e.pause(); if (Math.abs(e.currentTime - at) > 0.4 / p.fps && !e.seeking) e.currentTime = at; }
    }
  }
  source = (c, m) => {
    if (m.kind === 'image') { const e = picture(m.path); if (!e.ready) { e.promise.then(() => { this.dirty = true; }, () => {}); return null; } return e.ready; }
    const i = this.items.get(c.id), el = i?.el;
    if (!el || el.readyState < 2 || el.seeking || !el.videoWidth) return null;
    return { image: el, width: el.videoWidth, height: el.videoHeight, key: null };
  };
  tick() {
    // A rendered preview stands in for the project until the next edit.
    const r = this.app.rendered, p = r?.of === this.project ? r.project : this.project;
    if (this.playing) { this.time = (performance.now() - this.from) / 1000; const d = projectDuration(p); if (this.until != null && this.time >= this.until) { this.time = this.until; this.pause(); } else if (this.time >= d) { this.time = d; this.pause(); } this.app.emit('time'); }
    if (this.playing && this.meter) { this.meter.getFloatTimeDomainData(this.buf); let m = 0; for (const v of this.buf) m = Math.max(m, Math.abs(v)); this.level = Math.max(m, this.level * 0.9); } else this.level *= 0.85;
    this.app.emit('level');
    if (!this.playing && !this.dirty) return;
    this.dirty = false; const x = expand(p); this.sync(x, this.time);
    if (x.clips.some((c) => c.lut && !luts.has(c.lut.path))) loadLuts(x).then(() => { this.dirty = true; }, (e) => this.app.toast(e.message, true));
    this.engine.resize(p.width * this.quality, p.height * this.quality);
    this.engine.flat = !!this.app.compare; this.engine.render(p, Math.min(this.time, Math.max(0, projectDuration(p) - 0.5 / p.fps)), this.source); this.engine.sweep(new Set(x.clips.map((c) => c.id)));
  }
  reset() { for (const id of [...this.items.keys()]) this.drop(id); for (const b of this.buses.values()) b.meter.disconnect(); this.buses.clear(); this.app.rendered = null; this.app.compare = false; this.time = 0; this.playing = false; this.dirty = true; }
}
