// Timeline panel: tracks, clips, trimming, snapping, ruler and markers.
import { endOf, projectDuration, previousClip, nextClip, leadOf } from '../core/model.js';
import { transitionById } from '../core/effects.js';
import { h, icon, btn, menu, clock } from './ui.js';

const HEAD = 128, H_VIDEO = 62, H_AUDIO = 46;
const saved = () => { try { return JSON.parse(localStorage.getItem('timeline') || '{}'); } catch { return {}; } };
const waves = new Map(), thumbs = new Map();
const cached = (map, key, make, redraw) => { if (!map.has(key)) { map.set(key, null); make().then((v) => { map.set(key, v); redraw(); }, () => {}); } return map.get(key); };

// Volume line on clips: its height from 0 (silent) through 0.7 (0 dB) to 1 (+12 dB).
const lineOf = (v) => (v <= 1 ? 0.7 * Math.sqrt(Math.max(0, v)) : 0.7 + (0.3 * 20 * Math.log10(v)) / 12), volOf = (f) => (f <= 0 ? 0 : f <= 0.7 ? (f / 0.7) ** 2 : Math.min(4, 10 ** (((f - 0.7) / 0.3) * 12 / 20)));
const dbText = (v) => (v < 0.001 ? 'Silent' : `${v > 1.0005 ? '+' : ''}${(20 * Math.log10(v)).toFixed(1)} dB`);

export class Timeline {
  constructor(root, app) {
    this.app = app; this.pps = 60; this.snap = localStorage.getItem('snap') !== '0'; this.view = { pics: true, waves: true, ...saved() };
    this.ruler = h('canvas', { class: 'tl-ruler' }); this.body = h('div', { class: 'tl-body' }); this.head = h('div', { class: 'tl-line' }); this.guide = h('div', { class: 'tl-guide' }); this.ghost = h('div', { class: 'tl-ghost', hidden: true });
    this.inner = h('div', { class: 'tl-inner' }, this.body, this.guide, this.ghost, this.head); this.scroll = h('div', { class: 'tl-scroll' }, this.inner);
    // Corner switches: add a track, linked clips, auto ripple, snapping.
    const mode = (k, ic) => { const b = btn(ic, '', () => app.setMode(k)); b.dataset.mode = k; return b; };
    // Scissors on the playhead: cuts what is under it.
    this.cutter = h('button', { class: 'tl-cut', title: 'Cut every track here (Ctrl+Shift+B)', 'aria-label': 'Cut every track here', onpointerdown: (e) => e.stopPropagation(), onclick: () => app.actions.splitAll.run() }, icon('cut'));
    const foot = h('div', { class: 'tl-foot' });
    root.append(h('div', { class: 'tl-rulerbox' }, this.ruler, h('div', { class: 'tl-add' }, btn('plus', 'Add a track', (e) => { const b = e.currentTarget.getBoundingClientRect(); menu(b.left, b.bottom + 4, ['addVideo', 'addAudio', 'adjustment'].map((k) => [app.actions[k].label, app.actions[k].run])); }), mode('link', 'link'), mode('ripple', 'magnet'), mode('snap', 'snapline'))), this.scroll, this.cutter, foot);
      // Timeline zoom, always in view: also Ctrl or Alt + mouse wheel, Ctrl+= and Ctrl+-, Shift+Z to fit.
    foot.append(h('div', { class: 'tl-zoom' }, h('button', { title: 'Zoom out (Ctrl+-, Ctrl or Alt + wheel)', 'aria-label': 'Zoom timeline out', onclick: () => this.zoom(1 / 1.4) }, '−'), h('button', { title: 'Zoom in (Ctrl+=, Ctrl or Alt + wheel)', 'aria-label': 'Zoom timeline in', onclick: () => this.zoom(1.4) }, '+'), h('button', { title: 'Fit the whole video (Shift+Z)', 'aria-label': 'Fit timeline', onclick: () => this.fit() }, '⤢')));
    this.scroll.addEventListener('scroll', () => { this.drawRuler(); this.lazy(); this.paintBar(); this.placeCutter(); });
    // With the split tool on, a line shows where a click will cut.
    this.body.addEventListener('pointermove', (e) => { if (app.tool !== 'blade') return; const over = e.target.closest('.clip'); if (over) this.guideAt(this.snapTime(this.timeAt(e.clientX), null, 5)); else this.guide.style.display = 'none'; });
    this.body.addEventListener('pointerleave', () => { if (app.tool === 'blade') this.guide.style.display = 'none'; });
    this.scroll.addEventListener('wheel', (e) => { if (e.ctrlKey || e.altKey) { e.preventDefault(); this.zoom(e.deltaY < 0 ? 1.2 : 1 / 1.2, e.clientX); } else if (e.shiftKey) { e.preventDefault(); this.scroll.scrollLeft += e.deltaY; } }, { passive: false });
    // The ruler, like Filmora's: drag left or right to stretch or squeeze time (↔ cursor); a click moves the playhead;
    // dragging at the playhead itself scrubs.
    const nearHead = (x) => Math.abs(x - (this.ruler.getBoundingClientRect().left + HEAD + this.app.player.time * this.pps - this.scroll.scrollLeft)) < 8;
    this.ruler.addEventListener('pointermove', (e) => { this.ruler.style.cursor = nearHead(e.clientX) ? 'grab' : e.clientX - this.ruler.getBoundingClientRect().left < HEAD ? 'default' : 'ew-resize'; });
    this.ruler.addEventListener('pointerdown', (e) => {
      if (e.button) return; if (nearHead(e.clientX)) return this.scrub(e); e.preventDefault(); const x0 = e.clientX; let last = x0, zooming = false;
      const move = (ev) => { if (!zooming && Math.abs(ev.clientX - x0) > 4) zooming = true; if (!zooming) return; const dx = ev.clientX - last; last = ev.clientX; if (dx) this.zoom(Math.exp(dx / 120), x0); };
      const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); if (!zooming) this.seekTo(x0); this.guide.style.display = 'none'; };
      addEventListener('pointermove', move); addEventListener('pointerup', up);
    });
    // Zoom bar under the tracks: drag the middle to move along, drag either end to zoom (like Filmora's bottom bar).
    this.zbar = h('div', { class: 'tl-zbar' }, (this.zthumb = h('div', { class: 'thumb' }, h('i', { class: 'l', title: 'Drag to zoom' }), h('i', { class: 'r', title: 'Drag to zoom' })))); foot.append(this.zbar);
    this.zthumb.addEventListener('pointerdown', (e) => {
      e.preventDefault(); const side = e.target.classList.contains('l') ? 'l' : e.target.classList.contains('r') ? 'r' : 'm', bar = this.zbar.getBoundingClientRect(), s = this.scroll, x0 = e.clientX, left0 = s.scrollLeft, total0 = s.scrollWidth, view = s.clientWidth - HEAD, thumb0 = this.zthumb.getBoundingClientRect();
      const tLeft = left0 / this.pps, tRight = (left0 + view) / this.pps;
      const move = (ev) => {
        const dx = ev.clientX - x0;
        if (side === 'm') { s.scrollLeft = left0 + (dx * total0) / bar.width; return; }
        // New thumb width -> new visible seconds; keep the other end's time fixed.
        const w = Math.max(18, thumb0.width + (side === 'r' ? dx : -dx)), secs = ((tRight - tLeft) * w) / thumb0.width;
        this.pps = Math.min(Math.max(600, this.p.fps * 24), Math.max(0.5, view / Math.max(0.01, secs))); this.render(); this.app.emit('zoom', this.pps);
        s.scrollLeft = side === 'r' ? tLeft * this.pps : Math.max(0, tRight * this.pps - view);
      };
      const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); }; addEventListener('pointermove', move); addEventListener('pointerup', up);
    });
    this.body.addEventListener('pointerdown', (e) => { if (e.button || e.target.closest('.clip,.tl-head')) return; if (app.tool === 'range') return this.range(e); this.marquee(e); });
    // Middle mouse button: grab the timeline and move it.
    this.scroll.addEventListener('pointerdown', (e) => { if (e.button !== 1) return; e.preventDefault(); const x = e.clientX, y = e.clientY, l = this.scroll.scrollLeft, t = this.scroll.scrollTop, move = (ev) => { this.scroll.scrollLeft = l - ev.clientX + x; this.scroll.scrollTop = t - ev.clientY + y; }, up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); }; addEventListener('pointermove', move); addEventListener('pointerup', up); });
    this.body.addEventListener('dragover', (e) => { e.preventDefault(); this.edge(e.clientX, e.clientY); this.showGhost(this.landing(e)); });
    this.scroll.addEventListener('dragleave', (e) => { if (!this.scroll.contains(e.relatedTarget)) this.hideGhost(); }); this.body.addEventListener('drop', (e) => this.drop(e));
    // Dropping above the first track, on the ruler, makes a new track on top.
    const roof = this.ruler.parentElement; roof.addEventListener('dragover', (e) => { e.preventDefault(); const g = this.landing({ target: e.target, clientX: e.clientX, top: true }); this.showGhost(g.dur ? g : {}); }); roof.addEventListener('dragleave', () => this.hideGhost()); roof.addEventListener('drop', (e) => this.drop(e, true));
    new ResizeObserver(() => { this.drawRuler(); this.lazy(); }).observe(this.scroll);
  }
  keep(v) { Object.assign(this.view, v); localStorage.setItem('timeline', JSON.stringify(this.view)); this.render(); }
  high(t) { return Math.round((t.type === 'video' ? H_VIDEO : H_AUDIO) * (t.height || 1)); }
  // Drag across the timeline to set the in and out points.
  range(e) { const a = this.snapTime(this.timeAt(e.clientX), null, 6); let b = a; const move = (ev) => { b = this.snapTime(this.timeAt(ev.clientX), null, 6); this.draft = { start: Math.min(a, b), end: Math.max(a, b) }; this.drawRuler(); }, up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); this.guide.style.display = 'none'; const d = this.draft; this.draft = null; if (d && d.end - d.start > 0.05) this.app.run('set_range', d); else this.app.run('set_range', {}); }; addEventListener('pointermove', move); addEventListener('pointerup', up); }
  get p() { return this.app.project; }
  timeAt(x) { return Math.max(0, (x - this.scroll.getBoundingClientRect().left - HEAD + this.scroll.scrollLeft) / this.pps); }
  zoom(k, x) { const box = this.scroll.getBoundingClientRect(), at = x ?? box.left + HEAD + (box.width - HEAD) / 2, t = this.timeAt(at); this.pps = Math.min(Math.max(600, this.p.fps * 24), Math.max(0.5, this.pps * k)); this.app.emit('zoom', this.pps); this.render(); this.scroll.scrollLeft = t * this.pps - (at - box.left - HEAD); this.drawRuler(); }
  fit() { const d = projectDuration(this.p) || 60; this.pps = Math.min(200, Math.max(2, (this.scroll.clientWidth - HEAD - 60) / d)); this.render(); this.scroll.scrollLeft = 0; const v = this.p.tracks.filter((t) => t.type === 'video').reduce((s, t) => s + this.high(t) + 1, 0); this.scroll.scrollTop = Math.max(0, v + H_AUDIO + 8 - this.scroll.clientHeight); }
  paintBar() { if (!this.zthumb) return; const s = this.scroll, W = this.zbar.clientWidth, tw = s.scrollWidth || 1; this.zthumb.style.left = (s.scrollLeft / tw) * W + 'px'; this.zthumb.style.width = Math.max(18, (s.clientWidth / tw) * W) + 'px'; }
  // The playhead stays inside the video.
  seekTo(x) { this.app.player.seek(Math.min(this.snapTime(this.timeAt(x), null, 6), projectDuration(this.p))); }
  scrub(e) { this.seekTo(e.clientX); this.follow((ev) => this.seekTo(ev.clientX), () => { this.guide.style.display = 'none'; }); }
  // Near the left or right edge the timeline moves along, so things can be carried to a place that is not in view.
  edge(x, y) {
    const s = this.scroll, b = s.getBoundingClientRect(), z = 40, dx = x > b.right - z ? x - b.right + z : x < b.left + HEAD + z / 2 && x > b.left ? x - b.left - HEAD - z / 2 : 0, dy = y > b.bottom - 16 ? 6 : y < b.top + 10 ? -6 : 0, l = s.scrollLeft, t = s.scrollTop;
    if (dx > 0 && l + s.clientWidth >= s.scrollWidth - 2) this.inner.style.width = parseFloat(this.inner.style.width) + 200 + 'px';
    s.scrollLeft += Math.max(-24, Math.min(24, dx * 0.4)); s.scrollTop += dy; return s.scrollLeft !== l || s.scrollTop !== t;
  }
  // Follows the mouse until the button is let go.
  follow(move, up) {
    let last = null, frame = 0; const tick = () => { if (this.edge(last.clientX, last.clientY)) move(last); frame = requestAnimationFrame(tick); };
    const mv = (ev) => { last = ev; move(ev); frame ||= requestAnimationFrame(tick); }, done = (ev) => { cancelAnimationFrame(frame); removeEventListener('pointermove', mv); removeEventListener('pointerup', done); up(ev); }; addEventListener('pointermove', mv); addEventListener('pointerup', done);
  }
  // Dragging over empty space selects every clip the box touches. A click there clears the selection and moves the playhead.
  marquee(e) {
    const { app } = this, at = (ev) => { const b = this.inner.getBoundingClientRect(); return [ev.clientX - b.left, ev.clientY - b.top]; }, [x0, y0] = at(e), keep = e.ctrlKey || e.shiftKey ? [...app.sel] : [], box = h('div', { class: 'tl-marq' }); let ids = null;
    if (!keep.length && (app.sel.size || app.tsel)) app.select([]);
    this.follow((ev) => {
      const [x, y] = at(ev); if (!ids && Math.hypot(x - x0, y - y0) < 5) return; if (!ids) this.inner.append(box);
      const l = Math.max(HEAD, Math.min(x, x0)), r = Math.max(HEAD, x, x0), t = Math.min(y, y0), b = Math.max(y, y0); Object.assign(box.style, { left: l + 'px', top: t + 'px', width: r - l + 'px', height: b - t + 'px' });
      const from = (l - HEAD) / this.pps, to = (r - HEAD) / this.pps, rows = new Set([...this.body.children].filter((k) => k.offsetTop < b && k.offsetTop + k.offsetHeight > t && !k.classList.contains('locked')).map((k) => k.dataset.track));
      ids = [...new Set([...keep, ...this.p.clips.filter((c) => rows.has(c.trackId) && c.start < to && endOf(c) > from).map((c) => c.id)])]; for (const el of this.body.querySelectorAll('.clip')) el.classList.toggle('sel', ids.includes(el.dataset.clip));
    }, () => { box.remove(); if (ids) app.select(ids); else this.seekTo(e.clientX); this.guide.style.display = 'none'; });
  }
  // ---- Where something dragged from the library would land. The ghost and the drop both use this.
  free(track, start, dur) { return !track.locked && this.p.clips.every((c) => c.trackId !== track.id || start + dur <= c.start + 1e-3 || start >= endOf(c) - 1e-3); }
  landing(e, d = this.app.dragging) {
    const p = this.p, el = e.target.closest?.('.track'), row = p.tracks.find((t) => t.id === el?.dataset.track), over = e.target.closest?.('.clip')?.dataset.clip, t = this.timeAt(e.clientX);
    if (!d) return { line: this.snapTime(t, new Set()) };
    if (d.kind === 'transition') return this.joint(row, t);
    const m = d.kind === 'media' ? p.media.find((x) => x.id === d.id) : null; if (['look', 'effect', 'move', 'lut'].includes(d.kind) && (over || ['move', 'lut'].includes(d.kind))) return { over };
    const type = m?.kind === 'audio' || d.kind === 'sound' ? 'audio' : 'video', dur = d.dur || (m ? (m.kind === 'image' ? 5 : m.duration) : ['text', 'shape', 'emoji', 'sticker'].includes(d.kind) ? 4 : 5), known = !!(d.dur || m || ['text', 'shape', 'emoji', 'effect', 'look'].includes(d.kind));
    let start = this.snapTime(t, new Set()); if (start === t) { const end = this.snapTime(t + dur, new Set()); if (end !== t + dur) start = Math.max(0, end - dur); } start = Math.round(start * p.fps) / p.fps;
    const good = row && row.type === type && !row.locked ? row : null, res = { start, dur, known, type, name: d.name || m?.name || '' }; if (e.top) return res;
    if (good && this.free(good, start, dur)) return { ...res, track: good };
    if (good && known) {
      // Close to the edge of a clip it goes in between; with Ctrl it opens the clip up right here.
      const edges = p.clips.filter((c) => c.trackId === good.id).flatMap((c) => [c.start, endOf(c)]), near = d.kind === 'media' && edges.filter((q) => Math.abs(q - t) * this.pps < 16).sort((a, b) => Math.abs(a - t) - Math.abs(b - t))[0];
      if (near || near === 0) return { ...res, start: near, track: good, insert: true }; if (e.ctrlKey) return { ...res, start: Math.round(t * p.fps) / p.fps, track: good, insert: true, split: true };
    }
    // The spot is taken: the next free track above for pictures, any free track for sound.
    const list = p.tracks.filter((k) => k.type === type), low = Math.max(good ? list.indexOf(good) + 1 : 0, type === 'video' ? 1 + Math.max(-1, ...p.clips.filter((c) => c.start < start + dur && endOf(c) > start).map((c) => list.findIndex((k) => k.id === c.trackId))) : 0);
    return { ...res, track: list.slice(low).find((k) => this.free(k, start, dur)) || (type === 'audio' && list.find((k) => this.free(k, start, dur))) || null, moved: !!good };
  }
  // The cut, or the free end of a clip, a transition goes to: the edge nearest to the mouse.
  joint(row, t) {
    if (!row || row.type !== 'video' || row.locked) return {}; const l = this.p.clips.filter((c) => c.trackId === row.id && c.type !== 'adjust'), on = l.find((c) => t >= c.start && t <= endOf(c)), near = (c) => [[c, 'start', c.start], [c, 'end', endOf(c)]];
    let best = (on ? near(on) : l.flatMap(near).filter(([, , q]) => Math.abs(q - t) * this.pps < 60)).sort((a, b) => Math.abs(a[2] - t) - Math.abs(b[2] - t))[0]; if (!best) return {};
    if (best[1] === 'end') { const n = nextClip(this.p, best[0]); if (n && n.type !== 'adjust') best = [n, 'start', n.start]; } const [c, side, at] = best, prev = side === 'start' && previousClip(this.p, c), d = Math.min(1, c.duration);
    return { joint: { id: c.id, side }, start: prev ? at - d / 2 : side === 'end' ? at - d : at, dur: d, known: true, track: row, name: 'Transition' };
  }
  hideGhost() { this.ghost.hidden = true; this.guide.style.display = 'none'; this.body.querySelectorAll('.target').forEach((k) => k.classList.remove('target')); }
  showGhost(g) {
    this.body.querySelectorAll('.target').forEach((k) => k.classList.toggle('target', k.dataset.clip === g.over)); if (g.over) this.body.querySelector(`[data-clip="${g.over}"]`)?.classList.add('target');
    if (g.line != null) { this.ghost.hidden = true; return this.guideAt(g.line); } if (g.start == null) { this.ghost.hidden = true; return; }
    const rows = [...this.body.children], el = g.track ? rows.find((k) => k.dataset.track === g.track.id) : g.type === 'audio' ? rows.at(-1) : rows[0], high = el.offsetHeight, place = g.track ? (g.track.name.replace(/^([VA])(\d+)$/, (_, k, n) => (k === 'V' ? 'Video ' : 'Audio ') + n)) : 'a new track';
    this.ghost.hidden = false; this.ghost.className = 'tl-ghost' + (g.joint ? ' joint' : '') + (g.insert ? ' ins' : ''); Object.assign(this.ghost.style, { left: HEAD + g.start * this.pps + 'px', width: Math.max(8, g.dur * this.pps) + 'px', top: el.offsetTop + 'px', height: (g.track ? high : 24) + 'px' });
    this.ghost.replaceChildren(h('span', {}, g.joint ? 'Transition' : [h('b', {}, g.known ? clock(g.dur, this.p.fps, false) : ''), ' ', g.insert ? 'Goes in between' : g.moved ? `Goes on ${place}. Hold Ctrl to put it in here.` : g.name]));
  }
  guideAt(t) { this.guide.style.display = 'block'; this.guide.style.left = HEAD + t * this.pps + 'px'; }
  placeCutter() { const x = HEAD + this.app.player.time * this.pps - this.scroll.scrollLeft, on = x >= HEAD && x < this.scroll.clientWidth && this.app.cuttable(this.app.player.time, '*').length > 0; this.cutter.hidden = !on; if (on) { this.cutter.style.left = x + 'px'; this.cutter.style.top = this.scroll.offsetTop + 4 + 'px'; } }
  showModes() { const { app } = this; for (const [k, on, label] of [['link', !app.unlinked, 'Linked clips are selected and cut together'], ['ripple', !!app.ripple, 'Auto magnet: deleting or trimming a part closes the gap'], ['snap', this.snap, 'Snapping: clips and the playhead stick to edges while you drag']]) { const b = document.querySelector(`.tl-add [data-mode="${k}"]`), key = app.actions[k].keys; if (!b) continue; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); b.title = `${label} (${on ? 'on' : 'off'}${key ? ', ' + key : ''})`; b.setAttribute('aria-label', b.title); } }
  snapTime(t, skip, px = 8) {
    this.guide.style.display = 'none'; if (!this.snap) return t;
    const pts = [0, ...this.p.markers.map((m) => m.time), ...this.p.clips.filter((c) => !skip?.has(c.id)).flatMap((c) => [c.start, endOf(c)])]; if (skip) pts.push(this.app.player.time);
    let best = null; for (const q of pts) if (Math.abs(q - t) * this.pps < px && (best == null || Math.abs(q - t) < Math.abs(best - t))) best = q;
    if (best == null) return t; this.guide.style.display = 'block'; this.guide.style.left = HEAD + best * this.pps + 'px'; return best;
  }
  render() {
    const { app, p } = this, w = Math.max(this.scroll.clientWidth - HEAD, (projectDuration(p) + 20) * this.pps), rows = [...p.tracks.filter((t) => t.type === 'video').reverse(), ...p.tracks.filter((t) => t.type === 'audio')];
    this.inner.style.width = w + HEAD + 'px'; requestAnimationFrame(() => this.paintBar());
    const flag = (t, k, on, off, title) => h('button', { class: 'mini' + (t[k] ? ' on' : ''), title, 'aria-label': `${title}, ${t.name}`, 'aria-pressed': String(!!t[k]), onclick: () => app.run('update_track', { trackId: t.id, [k]: !t[k] }) }, icon(t[k] ? on : off));
    this.body.replaceChildren(...rows.map((t) => h('div', { class: `track ${t.type}${t.locked ? ' locked' : ''}${t.hidden ? ' off' : ''}`, 'data-track': t.id, style: `height:${this.high(t)}px` },
      h('div', { class: 'tl-head', oncontextmenu: (e) => { e.preventDefault(); app.ui.trackMenu(e.clientX, e.clientY, t); }, ondblclick: (e) => { if (e.target.classList.contains('tname')) app.ui.renameTrack(t); } }, h('span', { class: 'tname', title: t.id }, t.name.replace(/^([VA])(\d+)$/, (_, k, n) => (k === 'V' ? 'Video ' : 'Audio ') + n)), h('div', { class: 'flags' }, flag(t, 'locked', 'lock', 'unlock', 'Lock track'), flag(t, 'muted', 'mute', 'sound', 'Mute track'), t.type === 'video' ? flag(t, 'hidden', 'eyeoff', 'eye', 'Hide track') : null, flag(t, 'effectsOff', 'wandoff', 'wand', t.type === 'video' ? 'Switch off effects on this track' : 'Switch off sound effects on this track'))),
      ...p.clips.filter((c) => c.trackId === t.id).map((c) => this.clip(c, t)), ...(t.type === 'video' ? p.clips.filter((c) => c.trackId === t.id).flatMap((c) => [c.transition && this.transition(c, 'start', t), c.transitionOut && this.transition(c, 'end', t)].filter(Boolean)) : []))));
    this.drawRuler(); this.lazy(); this.position(); this.showModes();
  }
  // A transition is its own item over the cut: click it to select, drag its ends or its middle, Delete removes it.
  transition(c, side, t) {
    const { app } = this, tr = side === 'end' ? c.transitionOut : c.transition, prev = side === 'start' && previousClip(this.p, c), lead = side === 'end' ? tr.duration : leadOf(this.p, c), cut = side === 'end' ? endOf(c) : c.start, on = app.tsel?.id === c.id && app.tsel.side === side, name = transitionById.get(tr.type)?.name || tr.type;
    const el = h('div', { class: 'trans' + (on ? ' sel' : ''), title: `${name}, ${tr.duration.toFixed(2)} s. Drag the ends to change its length.`, 'data-trans': `${c.id}:${side}` }, icon('transitions'), h('span', {}, name), prev || side === 'end' ? h('b', { class: 'grip l' }) : null, side === 'start' ? h('b', { class: 'grip r' }) : null), put = (l, r) => { el.style.left = HEAD + (cut - l) * this.pps + 'px'; el.style.width = Math.max(10, (l + r) * this.pps) + 'px'; }; put(lead, tr.duration - lead);
    el.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); app.selectTransition(c.id, side); menu(e.clientX, e.clientY, [['Delete transition', () => app.remove(), true, 'Del'], ['Use it on every cut of this track', () => app.attempt(() => app.group(() => { for (const x of this.p.clips.filter((k) => k.trackId === t.id && k.type !== 'adjust' && previousClip(this.p, k))) app.exec('set_transition', { clipId: x.id, transition: tr.type, duration: tr.duration, lead: Math.min(lead, tr.duration) }); }))]]); });
    el.addEventListener('pointerdown', (e) => {
      if (e.button) return; e.stopPropagation(); const grip = e.target.classList.contains('grip') ? (e.target.classList.contains('l') ? 'l' : 'r') : 'm', x0 = e.clientX, s0 = this.scroll.scrollLeft; let l = lead, r = tr.duration - lead, moved = false; const L = l, R = r;
      this.follow((ev) => {
        const d = (ev.clientX - x0 + this.scroll.scrollLeft - s0) / this.pps; if (!moved && Math.abs(ev.clientX - x0) < 3) return; if (t.locked) return; moved = true; const cap = side === 'end' ? c.duration : prev ? prev.duration : 0;
        if (grip === 'l') l = Math.min(cap, Math.max(side === 'end' ? 0.1 : Math.max(0, 0.1 - r), L - d)); else if (grip === 'r') r = Math.min(c.duration, Math.max(Math.max(0, 0.1 - l), R + d)); else if (prev) { const k = Math.max(-R, Math.min(L, d)); l = Math.min(cap, L - k); r = Math.min(c.duration, L + R - l); } put(l, r); el.title = (l + r).toFixed(2) + ' s';
      }, () => { app.selectTransition(c.id, side); if (moved) app.run('set_transition', { clipId: c.id, side, transition: tr.type, duration: Math.max(0.05, l + r), ...(prev && { lead: Math.min(l, l + r) }) }); });
    });
    return el;
  }
  // Round handles in the top corners: pull them inwards to fade the clip in or out.
  fades(c, t) {
    return [['l', 'fadeIn'], ['r', 'fadeOut']].flatMap(([side, k]) => {
      const dot = h('b', { class: 'fade ' + side, title: side === 'l' ? 'Pull to fade in' : 'Pull to fade out' }), ramp = h('i', { class: 'ramp ' + side }), put = (v) => { dot.style[side === 'l' ? 'left' : 'right'] = Math.max(0, v * this.pps - 5) + 'px'; ramp.style.width = v * this.pps + 'px'; }; put(c[k] || 0);
      dot.addEventListener('pointerdown', (e) => {
        if (e.button || t.locked || this.app.tool !== 'select') return; e.stopPropagation(); const x0 = e.clientX, most = c.duration - (side === 'l' ? c.fadeOut : c.fadeIn), tip = h('div', { class: 'voltip' }); let v = c[k] || 0;
        const say = (ev) => { tip.replaceChildren(h('b', {}, v.toFixed(1) + ' s'), side === 'l' ? 'Fade in' : 'Fade out'); tip.style.left = ev.clientX + 14 + 'px'; tip.style.top = ev.clientY + 10 + 'px'; }; document.body.append(tip); say(e);
        this.follow((ev) => { v = Math.max(0, Math.min(most, 30, (c[k] || 0) + ((side === 'l' ? 1 : -1) * (ev.clientX - x0)) / this.pps)); if (v * this.pps < 4) v = 0; put(v); say(ev); }, () => { tip.remove(); if (v !== (c[k] || 0)) this.app.run('set_clip', { clipIds: [c.id], [k]: +v.toFixed(3) }); });
      });
      return [ramp, dot];
    });
  }
  clip(c, t) {
    const m = this.p.media.find((x) => x.id === c.mediaId), name = c.label ? c.label : c.type === 'text' ? c.text.content : c.type === 'shape' ? c.shape.emoji || c.shape.shape : c.type === 'adjust' ? 'Adjustment' : c.type === 'compound' ? `Compound (${c.inner.clips.length} clips)` : m?.name || 'Missing file', wide = c.duration * this.pps;
    const el = h('div', { class: `clip ${t.type === 'audio' ? 'audio' : c.type}${this.app.sel.has(c.id) ? ' sel' : ''}${c.disabled ? ' disabled' : ''}${c.mark ? ' marked' : ''}`, 'data-clip': c.id, style: `left:${HEAD + c.start * this.pps}px;width:${Math.max(3, wide)}px${c.mark ? `;--mark:${c.mark}` : ''}`, title: `${name}  (${c.id})` },
      h('canvas', { class: 'cv' }),
      h('span', { class: 'cname' }, c.speed !== 1 ? `${c.speed}x ` : '', name), c.effects.length || c.grade || c.layers?.length ? h('span', { class: 'fx' }, 'fx') : null, h('b', { class: 'grip l' }), h('b', { class: 'grip r' }), wide > 40 && c.type !== 'adjust' ? this.fades(c, t) : null);
    if (Object.keys(c.keyframes).length) for (const k of new Set(Object.values(c.keyframes).flat().map((f) => Math.round(f.t * 10) / 10))) { if (this.pps * c.duration > 40) el.append(h('u', { class: 'key', style: `left:${k * this.pps}px` })); if (el.childElementCount > 60) break; }
    if (wide > 24 && !c.muted && (c.type === 'compound' || (m && (m.kind === 'audio' || m.hasAudio)))) el.append(this.volumeLine(c, t));
    el.addEventListener('pointerdown', (e) => this.grab(e, c, t, el)); el.addEventListener('contextmenu', (e) => { e.preventDefault(); if (!this.app.sel.has(c.id)) this.app.select([c.id]); this.app.clipMenu(e.clientX, e.clientY, c); });
    return el;
  }
  // The line across the sound waves: drag it up or down to change the volume, double-click for 0 dB.
  volumeLine(c, t) {
    const H = this.high(t) - 8, top = t.type === 'audio' ? Math.min(15, H * 0.4) : H * 0.62, area = H - top, keys = c.keyframes.volume?.length ? c.keyframes.volume : null, now = keys ? Math.max(...keys.map((k) => k.v)) : c.props.volume ?? 1;
    const line = h('s', { class: 'vol', title: 'Drag up or down to change the volume. Double-click for 0 dB.' }), put = (v) => { line.style.top = top + (1 - lineOf(v)) * (area - 4) + 2 + 'px'; }; put(now);
    // Animated volume keeps its shape: every point is raised or lowered by the same amount.
    const save = (v) => { if (Math.abs(v - now) < 1e-4) return this.render(); keys && now > 0.001 ? this.app.run('set_keyframes', { clipId: c.id, prop: 'volume', keyframes: keys.map((k) => ({ ...k, v: Math.min(4, (k.v * v) / now) })) }) : this.app.run('set_clip', { clipIds: [c.id], props: { volume: v } }); };
    line.addEventListener('dblclick', (e) => { e.stopPropagation(); save(1); });
    line.addEventListener('pointerdown', (e) => {
      if (e.button || t.locked || this.app.tool !== 'select' || e.ctrlKey || e.shiftKey) return; e.stopPropagation(); e.preventDefault();
      const y0 = e.clientY, tip = h('div', { class: 'voltip' }); let v = now, moved = false;
      const say = (ev) => { tip.replaceChildren(h('b', {}, dbText(v)), 'Volume'); tip.style.left = Math.min(ev.clientX + 14, innerWidth - 90) + 'px'; tip.style.top = Math.min(ev.clientY + 10, innerHeight - 50) + 'px'; }; document.body.append(tip); say(e); line.classList.add('on');
      const move = (ev) => { if (!moved && Math.abs(ev.clientY - y0) < 2) return; moved = true; v = +volOf(Math.min(1, Math.max(0, lineOf(now) + (y0 - ev.clientY) / Math.max(44, area)))).toFixed(4); if (Math.abs(v - 1) < 0.03) v = 1; put(v); say(ev); };
      const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); tip.remove(); line.classList.remove('on'); if (moved) save(v); else if (!this.app.sel.has(c.id)) this.app.select([c.id]); }; addEventListener('pointermove', move); addEventListener('pointerup', up);
    });
    return line;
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
    if (app.tool === 'blade') { if (t.locked) return app.toast('That track is locked', true); const at = this.snapTime(this.timeAt(e.clientX), null, 5); this.guide.style.display = 'none'; return app.cutAt(at, c.id); }
    if (e.ctrlKey || e.shiftKey) { if (app.sel.has(c.id)) app.select([...app.sel].filter((x) => x !== c.id), true); else app.select([...app.sel, c.id]); return; }
    if (!app.sel.has(c.id)) app.select([c.id]); if (t.locked) return;
    el = this.body.querySelector(`[data-clip="${c.id}"]`); const side = e.target.classList.contains('grip') ? (e.target.classList.contains('l') ? 'l' : 'r') : null, x0 = e.clientX, s0 = this.scroll.scrollLeft, skip = new Set(app.sel); let moved = false, val = null, tr = t.id;
    // Everything selected moves together on screen. The grabbed clip may change track when it is the only one of its kind.
    const mates = side ? [] : this.p.clips.filter((x) => app.sel.has(x.id) && x.id !== c.id).map((x) => [x, this.body.querySelector(`[data-clip="${x.id}"]`)]), free = mates.every(([x]) => this.p.tracks.find((k) => k.id === x.trackId).type !== t.type);
    const move = (ev) => {
      const d = (ev.clientX - x0 + this.scroll.scrollLeft - s0) / this.pps; if (!moved && Math.abs(ev.clientX - x0) < 4 && Math.abs(ev.clientY - e.clientY) < 6) return; moved = true; el.classList.add('drag');
      if (side === 'l') { val = Math.min(this.snapTime(c.start + d, skip), endOf(c) - 0.04); el.style.left = HEAD + val * this.pps + 'px'; el.style.width = (endOf(c) - val) * this.pps + 'px'; }
      else if (side === 'r') { val = Math.max(this.snapTime(endOf(c) + d, skip), c.start + 0.04); el.style.width = (val - c.start) * this.pps + 'px'; }
      else {
        let s = Math.max(0, c.start + d); const a = this.snapTime(s, skip); if (a !== s) s = a; else { const b = this.snapTime(s + c.duration, skip); if (b !== s + c.duration) s = b - c.duration; } val = Math.max(0, s);
        // Carried above the first track: it gets a new track on top.
        const up = free && t.type === 'video' && this.scroll.scrollTop === 0 && ev.clientY < this.scroll.getBoundingClientRect().top; if (up) { tr = null; this.showGhost({ start: val, dur: c.duration, known: true, type: 'video', name: 'On a new track' }); } else { this.ghost.hidden = true; tr ||= el.parentElement.dataset.track; }
        const row = document.elementsFromPoint(ev.clientX, ev.clientY).find((n) => n.classList?.contains('track')), to = row && this.p.tracks.find((k) => k.id === row.dataset.track); if (to && to.type === t.type && !to.locked && free) { tr = to.id; if (el.parentElement !== row) row.append(el); } el.style.left = HEAD + val * this.pps + 'px'; for (const [x, k] of mates) if (k) k.style.left = HEAD + Math.max(0, x.start + val - c.start) * this.pps + 'px';
      }
    };
    const up = (ev) => {
      this.hideGhost(); if (!moved) { const was = [...app.sel]; if (was.length > 1) { app.select([c.id]); if (app.sel.size === was.length) return app.showClip(c.id); } return app.showClip(c.id); }
      if (side) app.trim(c.id, side === 'l' ? 'start' : 'end', Math.max(0, val), ev.altKey !== !!app.ripple);
      else if (app.sel.size > 1) { const d = val - c.start, order = this.p.clips.filter((x) => app.sel.has(x.id)).sort((a, b) => (d > 0 ? b.start - a.start : a.start - b.start)); app.attempt(() => app.group(() => { tr ||= app.exec('add_track', { type: 'video' }).trackId; order.forEach((x) => app.exec('move_clip', { clipId: x.id, start: Math.max(0, x.start + d), ...(x.id === c.id && { trackId: tr }) })); })); }
      else app.attempt(() => app.group(() => app.exec('move_clip', { clipId: c.id, start: val, trackId: tr || app.exec('add_track', { type: 'video' }).trackId })));
      this.render();
    };
    this.follow(move, up);
  }
  async drop(e, top) {
    e.preventDefault(); const { app } = this, id = e.dataTransfer.getData('text/vs'), [k, v] = id ? [id.slice(0, id.indexOf(':')), id.slice(id.indexOf(':') + 1)] : [], d = id ? { kind: k, id: k === 'media' ? v.split(',')[0] : v } : null, point = { target: e.target, clientX: e.clientX, ctrlKey: e.ctrlKey, top }, g = d ? this.landing(point, d) : null, over = e.target.closest('.clip')?.dataset.clip; app.dragging = null; this.hideGhost();
    // A new track is made only when the place really needs one.
    const home = (x) => { if (x.track) return x.track.id; if (x.type === 'video') setTimeout(() => { this.scroll.scrollTop = 0; }, 30); return app.exec('add_track', { type: x.type }).trackId; };
    app.attempt(async () => {
      let ids = []; if (e.dataTransfer.files.length) ids = (await app.importFiles([...e.dataTransfer.files].map((f) => host.pathOf(f)))).map((m) => m.id);
      if (k === 'transition') return g.joint ? app.addTransition(v, g.joint.id, g.joint.side) : app.toast('Drop a transition on a cut between two clips, or on the start or end of a clip', true);
      if (['text', 'shape', 'emoji'].includes(k)) { const c = app.group(() => { if (g.insert) app.exec('open_gap', { time: g.start, duration: g.dur }); return app.dropItem(k, v, g.start, over, home(g)); }); app.select([c.id]); return app.showClip(c.id); }
      if (k === 'media') ids = v.split(',').filter(Boolean); // several selected files land one after another else if (k === 'shared') ids = [(await app.importFiles([v]))[0].id]; else if (id) return app.dropItem(k, v, g.start ?? this.timeAt(e.clientX), over);
      if (ids.length) await app.askMatch(this.p.media.find((x) => x.id === ids[0]));
      const made = app.group(() => {
        let at = null; const made = [];
        for (const mid of ids) {
          const x = this.landing(point, { kind: 'media', id: mid }), dur = x.dur; let start = at ?? x.start, trackId;
          if (x.insert) { if (x.split && at == null) { const l = app.cuttable(start, over); if (l.length) app.exec('split_clip', { time: start, clipIds: l.map((c) => c.id) }); } app.exec('open_gap', { time: start, duration: Math.ceil(dur * this.p.fps - 1e-6) / this.p.fps }); trackId = x.track.id; }
          else trackId = at == null || (x.track && this.free(x.track, start, dur)) ? home(x) : undefined;
          const r = app.addLinked({ mediaId: mid, start, ...(trackId && { trackId }) }); made.push(r.id); at = r.start + r.duration;
        }
        return made;
      }); if (made.length) app.select(made);
    });
  }
  position() { const x = HEAD + this.app.player.time * this.pps; this.head.style.transform = `translateX(${x}px)`; if (this.app.player.playing) { const v = x - this.scroll.scrollLeft; if (v > this.scroll.clientWidth - 40 || v < HEAD) this.scroll.scrollLeft = x - HEAD - 40; } this.head.style.visibility = x - this.scroll.scrollLeft < HEAD - 1 ? 'hidden' : 'visible'; this.placeCutter(); this.drawHead(); }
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
