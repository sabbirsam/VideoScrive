// Timeline panel: tracks, clips, trimming, snapping, ruler and markers.
import { endOf, projectDuration } from '../core/model.js';
import { h, icon, btn, menu, clock } from './ui.js';

const HEAD = 128, H_VIDEO = 62, H_AUDIO = 46;
const saved = () => { try { return JSON.parse(localStorage.getItem('timeline') || '{}'); } catch { return {}; } };
const waves = new Map(), thumbs = new Map();
const cached = (map, key, make, redraw) => { if (!map.has(key)) { map.set(key, null); make().then((v) => { map.set(key, v); redraw(); }, () => {}); } return map.get(key); };

export class Timeline {
  constructor(root, app) {
    this.app = app; this.pps = 60; this.snap = true; this.view = { pics: true, waves: true, ...saved() };
    this.ruler = h('canvas', { class: 'tl-ruler' }); this.body = h('div', { class: 'tl-body' }); this.head = h('div', { class: 'tl-line' }); this.guide = h('div', { class: 'tl-guide' });
    this.inner = h('div', { class: 'tl-inner' }, this.body, this.guide, this.head); this.scroll = h('div', { class: 'tl-scroll' }, this.inner);
    root.append(h('div', { class: 'tl-rulerbox' }, this.ruler, h('div', { class: 'tl-add' }, btn('plus', 'Add a track', (e) => { const b = e.currentTarget.getBoundingClientRect(); menu(b.left, b.bottom + 4, ['addVideo', 'addAudio', 'adjustment'].map((k) => [app.actions[k].label, app.actions[k].run])); }))), this.scroll);
    this.scroll.addEventListener('scroll', () => { this.drawRuler(); this.lazy(); });
    this.scroll.addEventListener('wheel', (e) => { if (e.ctrlKey) { e.preventDefault(); this.zoom(e.deltaY < 0 ? 1.2 : 1 / 1.2, e.clientX); } else if (e.shiftKey) { e.preventDefault(); this.scroll.scrollLeft += e.deltaY; } }, { passive: false });
    this.ruler.addEventListener('pointerdown', (e) => this.scrub(e));
    this.body.addEventListener('pointerdown', (e) => { if (e.button || e.target.closest('.clip,.tl-head')) return; if (app.tool === 'range') return this.range(e); app.select([]); this.scrub(e); });
    this.body.addEventListener('dragover', (e) => { e.preventDefault(); }); this.body.addEventListener('drop', (e) => this.drop(e));
    new ResizeObserver(() => { this.drawRuler(); this.lazy(); }).observe(this.scroll);
  }
  keep(v) { Object.assign(this.view, v); localStorage.setItem('timeline', JSON.stringify(this.view)); this.render(); }
  high(t) { return Math.round((t.type === 'video' ? H_VIDEO : H_AUDIO) * (t.height || 1)); }
  // Drag across the timeline to set the in and out points.
  range(e) { const a = this.snapTime(this.timeAt(e.clientX), null, 6); let b = a; const move = (ev) => { b = this.snapTime(this.timeAt(ev.clientX), null, 6); this.draft = { start: Math.min(a, b), end: Math.max(a, b) }; this.drawRuler(); }, up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); this.guide.style.display = 'none'; const d = this.draft; this.draft = null; if (d && d.end - d.start > 0.05) this.app.run('set_range', d); else this.app.run('set_range', {}); }; addEventListener('pointermove', move); addEventListener('pointerup', up); }
  get p() { return this.app.project; }
  timeAt(x) { return Math.max(0, (x - this.scroll.getBoundingClientRect().left - HEAD + this.scroll.scrollLeft) / this.pps); }
  zoom(k, x) { const box = this.scroll.getBoundingClientRect(), at = x ?? box.left + HEAD + (box.width - HEAD) / 2, t = this.timeAt(at); this.pps = Math.min(600, Math.max(2, this.pps * k)); this.render(); this.scroll.scrollLeft = t * this.pps - (at - box.left - HEAD); this.drawRuler(); }
  fit() { const d = projectDuration(this.p) || 60; this.pps = Math.min(200, Math.max(2, (this.scroll.clientWidth - HEAD - 60) / d)); this.render(); this.scroll.scrollLeft = 0; const v = this.p.tracks.filter((t) => t.type === 'video').reduce((s, t) => s + this.high(t) + 1, 0); this.scroll.scrollTop = Math.max(0, v + H_AUDIO + 8 - this.scroll.clientHeight); }
  scrub(e) {
    const move = (ev) => this.app.player.seek(this.snapTime(this.timeAt(ev.clientX), null, 6)); move(e);
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); this.guide.style.display = 'none'; }; addEventListener('pointermove', move); addEventListener('pointerup', up);
  }
  snapTime(t, skip, px = 8) {
    this.guide.style.display = 'none'; if (!this.snap) return t;
    const pts = [0, ...this.p.markers.map((m) => m.time), ...this.p.clips.filter((c) => !skip?.has(c.id)).flatMap((c) => [c.start, endOf(c)])]; if (skip) pts.push(this.app.player.time);
    let best = null; for (const q of pts) if (Math.abs(q - t) * this.pps < px && (best == null || Math.abs(q - t) < Math.abs(best - t))) best = q;
    if (best == null) return t; this.guide.style.display = 'block'; this.guide.style.left = HEAD + best * this.pps + 'px'; return best;
  }
  render() {
    const { app, p } = this, w = Math.max(this.scroll.clientWidth - HEAD, (projectDuration(p) + 20) * this.pps), rows = [...p.tracks.filter((t) => t.type === 'video').reverse(), ...p.tracks.filter((t) => t.type === 'audio')];
    this.inner.style.width = w + HEAD + 'px';
    const flag = (t, k, on, off, title) => h('button', { class: 'mini' + (t[k] ? ' on' : ''), title, 'aria-label': `${title}, ${t.name}`, 'aria-pressed': String(!!t[k]), onclick: () => app.run('update_track', { trackId: t.id, [k]: !t[k] }) }, icon(t[k] ? on : off));
    this.body.replaceChildren(...rows.map((t) => h('div', { class: `track ${t.type}${t.locked ? ' locked' : ''}${t.hidden ? ' off' : ''}`, 'data-track': t.id, style: `height:${this.high(t)}px` },
      h('div', { class: 'tl-head', oncontextmenu: (e) => { e.preventDefault(); app.ui.trackMenu(e.clientX, e.clientY, t); }, ondblclick: (e) => { if (e.target.classList.contains('tname')) app.ui.renameTrack(t); } }, h('span', { class: 'tname', title: t.id }, t.name.replace(/^([VA])(\d+)$/, (_, k, n) => (k === 'V' ? 'Video ' : 'Audio ') + n)), h('div', { class: 'flags' }, flag(t, 'locked', 'lock', 'unlock', 'Lock track'), flag(t, 'muted', 'mute', 'sound', 'Mute track'), t.type === 'video' ? [flag(t, 'effectsOff', 'wandoff', 'wand', 'Switch off effects on this track'), flag(t, 'hidden', 'eyeoff', 'eye', 'Hide track')] : null)),
      ...p.clips.filter((c) => c.trackId === t.id).map((c) => this.clip(c, t)))));
    this.drawRuler(); this.lazy(); this.position();
  }
  clip(c, t) {
    const m = this.p.media.find((x) => x.id === c.mediaId), name = c.label ? c.label : c.type === 'text' ? c.text.content : c.type === 'shape' ? c.shape.emoji || c.shape.shape : c.type === 'adjust' ? 'Adjustment' : c.type === 'compound' ? `Compound (${c.inner.clips.length} clips)` : m?.name || 'Missing file', wide = c.duration * this.pps;
    const el = h('div', { class: `clip ${t.type === 'audio' ? 'audio' : c.type}${this.app.sel.has(c.id) ? ' sel' : ''}${c.disabled ? ' disabled' : ''}${c.mark ? ' marked' : ''}`, 'data-clip': c.id, style: `left:${HEAD + c.start * this.pps}px;width:${Math.max(3, wide)}px${c.mark ? `;--mark:${c.mark}` : ''}`, title: `${name}  (${c.id})` },
      h('canvas', { class: 'cv' }), c.transition ? h('i', { class: 'trans', style: `width:${Math.max(6, c.transition.duration * this.pps)}px`, title: c.transition.type }) : null,
      h('span', { class: 'cname' }, c.speed !== 1 ? `${c.speed}x ` : '', name), c.effects.length || c.grade || c.layers?.length ? h('span', { class: 'fx' }, 'fx') : null, h('b', { class: 'grip l' }), h('b', { class: 'grip r' }));
    if (Object.keys(c.keyframes).length) for (const k of new Set(Object.values(c.keyframes).flat().map((f) => Math.round(f.t * 10) / 10))) { if (this.pps * c.duration > 40) el.append(h('u', { class: 'key', style: `left:${k * this.pps}px` })); if (el.childElementCount > 60) break; }
    el.addEventListener('pointerdown', (e) => this.grab(e, c, t, el)); el.addEventListener('contextmenu', (e) => { e.preventDefault(); if (!this.app.sel.has(c.id)) this.app.select([c.id]); this.app.clipMenu(e.clientX, e.clientY, c); });
    return el;
  }
  // Paints pictures and waveforms only for clips that are on screen.
  lazy() {
    cancelAnimationFrame(this.lz); this.lz = requestAnimationFrame(() => {
      const a = this.scroll.scrollLeft - 200, b = a + this.scroll.clientWidth + 400, by = new Map(this.p.clips.map((c) => [c.id, c])), redraw = () => this.lazy();
      for (const el of this.body.querySelectorAll('.clip')) {
        const c = by.get(el.dataset.clip), m = c && this.p.media.find((x) => x.id === c.mediaId); if (!m) continue;
        const x0 = Math.max(0, a - c.start * this.pps), x1 = Math.min(c.duration * this.pps, b - c.start * this.pps); if (x1 <= x0) continue;
        const cv = el.querySelector('canvas'), W = Math.min(4000, Math.ceil(x1 - x0)), H = el.clientHeight || 40, g = cv.getContext('2d'); cv.width = W; cv.height = H; cv.style.left = x0 + 'px';
        const isA = el.classList.contains('audio');
        if (!isA && this.view.pics) { const n = m.kind === 'image' ? 1 : 6; for (let x = Math.floor(x0 / 84) * 84; x < x0 + W; x += 84) { const s = c.in + (x / this.pps) * c.speed, slot = m.kind === 'image' ? 0 : Math.min(n * 4 - 1, Math.floor((s / m.duration) * n * 4)), t = m.kind === 'image' ? 0 : ((slot + 0.5) / (n * 4)) * m.duration, im = cached(thumbs, m.path + slot, async () => { const i = new Image(); i.src = await host.call('media:thumb', { file: m.path, t, h: 60 }); await i.decode(); return i; }, redraw); if (im) g.drawImage(im, x - x0, 0, 84, H); } }
        if (this.view.waves && (m.kind === 'audio' || m.hasAudio)) {
          const w = cached(waves, m.path, () => host.call('media:wave', m.path), redraw); if (!w) continue;
          const top = isA ? 0 : H * 0.62, hh = H - top; if (!isA) { g.fillStyle = '#0c1513cc'; g.fillRect(0, top, W, hh); } g.fillStyle = isA ? '#9fe6c9' : '#7fd9b9'; const vol = Math.min(1.5, c.props.volume ?? 1);
          for (let x = 0; x < W; x += 2) { const i = Math.floor((c.in + ((x + x0) / this.pps) * c.speed) * 50), j = Math.max(i + 1, Math.floor((c.in + ((x + 2 + x0) / this.pps) * c.speed) * 50)); let v = 0; for (let q = i; q < j; q++) v = Math.max(v, w[q] || 0); const y = Math.min(1, v * vol) * hh * 0.9; g.fillRect(x, isA ? (H - y) / 2 : H - y, 1.4, Math.max(1, y)); }
        }
      }
    });
  }
  grab(e, c, t, el) {
    if (e.button) return; const { app } = this; if (app.tool === 'range') return; e.stopPropagation();
    if (app.tool === 'blade') { if (t.locked) return app.toast('That track is locked', true); const at = this.snapTime(this.timeAt(e.clientX), null, 5); this.guide.style.display = 'none'; return app.run('split_clip', { time: at, clipId: c.id }); }
    if (e.ctrlKey || e.shiftKey) { if (app.sel.has(c.id)) app.select([...app.sel].filter((x) => x !== c.id), true); else app.select([...app.sel, c.id]); return; }
    if (!app.sel.has(c.id)) app.select([c.id]); if (t.locked) return;
    el = this.body.querySelector(`[data-clip="${c.id}"]`); const side = e.target.classList.contains('grip') ? (e.target.classList.contains('l') ? 'l' : 'r') : null, x0 = e.clientX, skip = new Set(app.sel); let moved = false, val = null, tr = t.id;
    const move = (ev) => {
      const d = (ev.clientX - x0) / this.pps; if (!moved && Math.abs(ev.clientX - x0) < 4 && Math.abs(ev.clientY - e.clientY) < 6) return; moved = true; el.classList.add('drag');
      if (side === 'l') { val = Math.min(this.snapTime(c.start + d, skip), endOf(c) - 0.04); el.style.left = HEAD + val * this.pps + 'px'; el.style.width = (endOf(c) - val) * this.pps + 'px'; }
      else if (side === 'r') { val = Math.max(this.snapTime(endOf(c) + d, skip), c.start + 0.04); el.style.width = (val - c.start) * this.pps + 'px'; }
      else {
        let s = Math.max(0, c.start + d); const a = this.snapTime(s, skip); if (a !== s) s = a; else { const b = this.snapTime(s + c.duration, skip); if (b !== s + c.duration) s = b - c.duration; } val = Math.max(0, s);
        const row = document.elementsFromPoint(ev.clientX, ev.clientY).find((n) => n.classList?.contains('track')), to = row && this.p.tracks.find((k) => k.id === row.dataset.track); if (to && to.type === t.type && !to.locked && app.sel.size === 1) { tr = to.id; if (el.parentElement !== row) row.append(el); } el.style.left = HEAD + val * this.pps + 'px';
      }
    };
    const up = (ev) => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); this.guide.style.display = 'none'; if (!moved) return;
      if (side) app.run('trim_clip', { clipId: c.id, [side === 'l' ? 'start' : 'end']: Math.max(0, val), ripple: ev.altKey !== !!app.ripple });
      else if (app.sel.size > 1) { const d = val - c.start, order = this.p.clips.filter((x) => app.sel.has(x.id)).sort((a, b) => (d > 0 ? b.start - a.start : a.start - b.start)); app.attempt(() => app.group(() => order.forEach((x) => app.exec('move_clip', { clipId: x.id, start: Math.max(0, x.start + d) })))); }
      else app.run('move_clip', { clipId: c.id, start: val, trackId: tr });
      this.render();
    };
    addEventListener('pointermove', move); addEventListener('pointerup', up);
  }
  async drop(e) {
    e.preventDefault(); const { app } = this, start = this.snapTime(this.timeAt(e.clientX), new Set()), row = e.target.closest('.track'), id = e.dataTransfer.getData('text/vs'); this.guide.style.display = 'none';
    app.attempt(async () => {
      let ids = []; if (e.dataTransfer.files.length) ids = (await app.importFiles([...e.dataTransfer.files].map((f) => host.pathOf(f)))).map((m) => m.id);
      const over = e.target.closest('.clip')?.dataset.clip; if (id) { const [k, v] = [id.slice(0, id.indexOf(':')), id.slice(id.indexOf(':') + 1)]; if (k === 'media') ids = [v]; else return app.dropItem(k, v, start, over); }
      app.group(() => { let at = start; for (const mid of ids) { const m = this.p.media.find((x) => x.id === mid), t = this.p.tracks.find((x) => x.id === row?.dataset.track), ok = t && !t.locked && t.type === (m.kind === 'audio' ? 'audio' : 'video'), r = app.exec('add_clip', { mediaId: mid, start: at, ...(ok && { trackId: t.id }) }); at = r.start + r.duration; } });
    });
  }
  position() { const x = HEAD + this.app.player.time * this.pps; this.head.style.transform = `translateX(${x}px)`; if (this.app.player.playing) { const v = x - this.scroll.scrollLeft; if (v > this.scroll.clientWidth - 40 || v < HEAD) this.scroll.scrollLeft = x - HEAD - 40; } this.head.style.visibility = x - this.scroll.scrollLeft < HEAD - 1 ? 'hidden' : 'visible'; this.drawHead(); }
  drawHead() { this.drawRuler(); }
  drawRuler() {
    const W = this.scroll.clientWidth, H = 28, dpr = devicePixelRatio, c = this.ruler; if (c.width !== Math.round(W * dpr)) { c.width = W * dpr; c.height = H * dpr; c.style.width = W + 'px'; }
    const g = c.getContext('2d'), sx = this.scroll.scrollLeft, step = [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600].find((s) => s * this.pps > 70) || 1200; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = '#1a1e22'; g.fillRect(0, 0, W, H); g.save(); g.beginPath(); g.rect(HEAD, 0, W, H); g.clip(); g.font = '10px Segoe UI'; g.fillStyle = '#8d979f'; g.strokeStyle = '#3b444c'; g.beginPath();
    for (let t = Math.floor(sx / this.pps / step) * step; t * this.pps < sx + W; t += step) { const x = HEAD + t * this.pps - sx; g.moveTo(x, 14); g.lineTo(x, H); g.fillText(clock(t, this.p.fps, step < 1), x + 4, 12); for (let i = 1; i < 5; i++) { const q = x + (i * step * this.pps) / 5; g.moveTo(q, 22); g.lineTo(q, H); } } g.stroke();
    const io = this.draft || this.p.range; if (io) { const a = HEAD + io.start * this.pps - sx, w = (io.end - io.start) * this.pps; g.fillStyle = '#5fd3a633'; g.fillRect(a, 0, w, H); g.fillStyle = '#5fd3a6'; g.fillRect(a, 0, 2, H); g.fillRect(a + w - 2, 0, 2, H); }
    for (const m of this.p.marks) if (m.end) { g.fillStyle = '#ff2fd044'; g.fillRect(HEAD + m.time * this.pps - sx, 0, (m.end - m.time) * this.pps, H); } else { g.fillStyle = '#ff2fd0'; g.fillRect(HEAD + m.time * this.pps - sx - 2, 16, 4, 12); }
    for (const m of this.p.markers) { const x = HEAD + m.time * this.pps - sx; g.fillStyle = m.color; g.beginPath(); g.moveTo(x - 5, 14); g.lineTo(x + 5, 14); g.lineTo(x, 22); g.fill(); if (m.label && m.label !== 'beat') g.fillText(m.label, x + 7, 22); }
    const x = HEAD + this.app.player.time * this.pps - sx; g.fillStyle = '#ffb020'; g.beginPath(); g.roundRect(x - 6, 14, 12, 14, 4); g.fill(); g.restore();
  }
}
