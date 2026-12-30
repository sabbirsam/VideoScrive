// Feature: cursor. Turns the pointer path saved with a screen recording into a highlight, click rings, a spotlight
// and a camera that follows. Everything is made of ordinary clips and keyframes, so it can be edited and undone.
import { valueAt } from '../core/model.js';
import { h } from './ui.js';

const STEP = 1 / 12, r4 = (v) => +v.toFixed(4), clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const ramp = (from, over) => clamp(from / over, 0, 1);

// The position at a source time, between the two samples around it.
function at(list, s) {
  let lo = 0, hi = list.length - 1;
  if (s <= list[0].t) return list[0]; if (s >= list[hi].t) return list[hi];
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (list[m].t <= s) lo = m; else hi = m; }
  const a = list[lo], b = list[hi], k = (s - a.t) / (b.t - a.t || 1);
  return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
}
const smooth = (list, keys, n) => list.map((q, i) => { const w = list.slice(Math.max(0, i - n), i + n + 1); return { ...q, ...Object.fromEntries(keys.map((k) => [k, w.reduce((z, e) => z + e[k], 0) / w.length])) }; });

// Keeps only the points a straight line cannot replace.
export function thin(points, tolerance = 0.002) {
  if (points.length < 3) return points;
  const out = [points[0]]; let from = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[from], b = points[i + 1];
    let off = false;
    for (let j = from + 1; j <= i && !off; j++) off = Math.abs(a.v + (b.v - a.v) * ((points[j].t - a.t) / (b.t - a.t)) - points[j].v) > tolerance;
    if (off) { out.push(points[i]); from = i; }
  }
  out.push(points.at(-1)); return out;
}
const keys = (frames, k, offset = 0) => thin(frames.map((f) => ({ t: r4(f.t), v: r4(f[k] + offset) }))).map((q) => ({ ...q, ease: 'linear' }));

// data: { samples: [{t, x, y}], clicks: [{t, x, y}] } with times in the recording and positions 0..1 of its picture.
export function applyCursor(app, clipId, data, o) {
  const p = app.project, c = p.clips.find((x) => x.id === clipId); if (!c) throw new Error('No clip ' + clipId);
  const m = p.media.find((x) => x.id === c.mediaId); if (m?.kind !== 'video' || !m.width) throw new Error('Choose the clip of a screen recording');
  if (!(o.highlight || o.spotlight || o.magnify > 1 || o.zoomOnClicks)) throw new Error('Choose at least one: highlight, spotlight, magnify or zoomOnClicks');
  const zoomTo = o.magnify > 1 ? Math.min(4, o.magnify) : o.zoomOnClicks ? 1.8 : 1, inside = (t) => t >= 0 && t <= c.duration;
  const local = (s) => (s - c.in) / c.speed, clicks = (data.clicks || []).map((q) => ({ ...q, lt: local(q.t) })).filter((q) => inside(q.lt));
  const list = data.samples || []; if (list.length < 2 || local(list.at(-1).t) <= 0 || local(list[0].t) >= c.duration) throw new Error('The cursor path does not cover this clip');
  for (const k of ['rotation', 'tiltX', 'tiltY', 'anchorX', 'anchorY']) if (c.keyframes[k] || valueAt(c, k, 0)) throw new Error('Set rotation, tilt and anchor point to 0 first');
  const notes = [];
  let zoom = zoomTo > 1;
  if (zoom && o.zoomOnClicks && !clicks.length) { zoom = false; notes.push(data.clicksRecorded === false ? 'Mouse clicks could not be read while this was recorded, so there is no zoom on clicks' : 'No clicks happened in this part, so there is no zoom on clicks'); if (!o.highlight && !o.spotlight) throw new Error(notes[0]); }
  if (zoom && ['x', 'y', 'scale'].some((k) => c.keyframes[k])) throw new Error('This clip already moves or zooms. Remove that animation first.');

  const times = []; for (let t = 0; t < c.duration - 1e-6; t += STEP) times.push(t); times.push(c.duration);
  let frames = times.map((t) => { const q = at(list, c.in + t * c.speed); return { t, sx: c.flipH ? 1 - q.x : q.x, sy: c.flipV ? 1 - q.y : q.y }; });
  const kw = (m.width / p.width) * Math.min(p.width / m.width, p.height / m.height), kh = (m.height / p.height) * Math.min(p.width / m.width, p.height / m.height);
  // Where the clip is at each moment. With zoom the camera follows a calmer copy of the path.
  const calm = smooth(frames, ['sx', 'sy'], 8);
  frames = smooth(frames, ['sx', 'sy'], 1).map((f, i) => {
    let scale = valueAt(c, 'scale', f.t), x = valueAt(c, 'x', f.t), y = valueAt(c, 'y', f.t);
    const wide = kw * valueAt(c, 'scaleX', f.t), tall = kh * valueAt(c, 'scaleY', f.t);
    if (zoom) {
      const k = o.zoomOnClicks ? Math.max(0, ...clicks.map((q) => Math.min(ramp(f.t - (q.lt - 0.5), 0.4), ramp(q.lt + 1.8 - f.t, 0.4)))) : 1;
      scale *= 1 + (zoomTo - 1) * k;
      // Keep the frame covered: the camera never goes past the edge of the picture.
      const aim = (s, size) => { const room = Math.max(0, (size * scale - 1) / 2); return clamp(-(s - 0.5) * size * scale, -room, room); };
      x = x * (1 - k) + aim(calm[i].sx, wide) * k; y = y * (1 - k) + aim(calm[i].sy, tall) * k;
    }
    return { ...f, scale, x, y, fx: 0.5 + x + (f.sx - 0.5) * wide * scale, fy: 0.5 + y + (f.sy - 0.5) * tall * scale, seen: f.sx >= 0 && f.sx <= 1 && f.sy >= 0 && f.sy <= 1 };
  });

  const color = o.color || '#ffd400', size = clamp(o.size || 0.1, 0.02, 0.5), made = [];
  return app.group(() => {
    if (zoom) for (const k of ['scale', 'x', 'y']) app.exec('set_keyframes', { clipId: c.id, prop: k, keyframes: keys(frames, k) });
    if (o.spotlight) {
      const tall = 0.35, wide = Math.min(1, (tall * p.height) / p.width);
      const adj = app.exec('add_adjustment', { start: c.start, duration: c.duration }); made.push(adj.id);
      // The effect cannot start left of or above the frame, so near those edges the spot gets narrower to stay centred.
      const spot = frames.map((f) => { const cx = clamp(f.fx, 0, 1), cy = clamp(f.fy, 0, 1), w = clamp(2 * cx, wide / 2, wide), hh = clamp(2 * cy, tall / 2, tall); return { t: f.t, x: Math.max(0, cx - w / 2), y: Math.max(0, cy - hh / 2), w, h: hh }; });
      const { effectIds: [effectId] } = app.exec('add_effect', { clipIds: [adj.id], effect: 'spotlight', params: { x: spot[0].x, y: spot[0].y, w: wide, h: tall, dim: 0.65 } });
      app.exec('update_effect', { clipId: adj.id, effectId, keys: Object.fromEntries(['x', 'y', 'w', 'h'].map((k) => [k, keys(spot, k).map(({ t, v }) => ({ t, v }))])) });
      app.exec('set_clip', { clipIds: [adj.id], label: 'Cursor spotlight' });
    }
    if (o.highlight) {
      const dot = { color, start: c.start, duration: c.duration, w: clamp((size * p.height) / p.width, 0.01, 1), h: size };
      const s = app.exec('add_shape', { ...dot, shape: 'ellipse', trackId: app.exec('add_track', { type: 'video' }).trackId }); made.push(s.id);
      app.exec('set_clip', { clipIds: [s.id], props: { opacity: 0.45 }, label: 'Cursor highlight' });
      app.exec('set_keyframes', { clipId: s.id, prop: 'x', keyframes: keys(frames, 'fx', -0.5) });
      app.exec('set_keyframes', { clipId: s.id, prop: 'y', keyframes: keys(frames, 'fy', -0.5) });
      // Hidden while the pointer is on another screen or outside the recorded window.
      if (frames.some((f) => !f.seen)) app.exec('set_keyframes', { clipId: s.id, prop: 'opacity', keyframes: frames.filter((f, i) => !i || f.seen !== frames[i - 1].seen).map((f) => ({ t: r4(f.t), v: f.seen ? 0.45 : 0, ease: 'hold' })) });
      if (clicks.length) {
        const trackId = app.exec('add_track', { type: 'video' }).trackId; let free = 0, count = 0;
        const frameAt = (t) => frames.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a));
        for (const q of clicks) {
          if (q.lt < free || count >= 200 || c.duration - q.lt < 0.15) continue;
          const long = Math.min(0.45, c.duration - q.lt), a = frameAt(q.lt), b = frameAt(q.lt + long), qx = c.flipH ? 1 - q.x : q.x, qy = c.flipV ? 1 - q.y : q.y;
          // The ring marks the clicked spot and moves with the camera.
          const spot = (f) => [f.x + (qx - 0.5) * kw * valueAt(c, 'scaleX', f.t) * f.scale, f.y + (qy - 0.5) * kh * valueAt(c, 'scaleY', f.t) * f.scale];
          const ring = app.exec('add_shape', { ...dot, shape: 'ring', start: c.start + q.lt, duration: long, trackId }); made.push(ring.id);
          const two = (prop, from, to) => app.exec('set_keyframes', { clipId: ring.id, prop, keyframes: [{ t: 0, v: from, ease: 'ease_out' }, { t: r4(long), v: to }] });
          two('scale', 0.6, 2); two('opacity', 1, 0); two('x', spot(a)[0], spot(b)[0]); two('y', spot(a)[1], spot(b)[1]);
          app.exec('set_clip', { clipIds: [ring.id], label: 'Click' }); free = q.lt + long; count++;
        }
      }
    }
    // Moving the recording moves what was made for it.
    if (made.length && !c.group) app.exec('group_clips', { clipIds: [c.id, ...made] });
    return { clipId: c.id, added: made, zoomed: zoom, clicks: clicks.length, ...(notes.length && { note: notes.join('. ') }) };
  });
}

async function cursorEffects({ clipId, ...o }, app) {
  const c = app.project.clips.find((x) => x.id === clipId), m = c && app.project.media.find((x) => x.id === c.mediaId);
  if (!m) throw new Error('Choose the clip of a screen recording');
  const data = await host.call('cursor:load', m.path);
  if (!data) throw new Error('No cursor path was saved for that clip. Only screen recordings made in VideoScrive have one.');
  return applyCursor(app, clipId, data, o);
}

export function register({ def, S, N, B, clipId }) {
  def('cursor_effects', 'Add effects that follow the mouse pointer on a screen recording made in VideoScrive: a highlight circle with rings on clicks, a spotlight, and a camera zoom that follows the pointer.', { clipId, highlight: B('coloured circle under the pointer, with a ring on each click'), spotlight: B('darken everything away from the pointer'), magnify: N('camera zoom that follows the pointer, 1 = none', 1, 4), zoomOnClicks: B('zoom in only around clicks (magnify sets how far, normally 1.8)'), color: S('highlight colour #rrggbb, normally #ffd400'), size: N('highlight height as part of the frame, normally 0.1', 0.02, 0.5) }, ['clipId'], cursorEffects);
}

export function actions(app, ui, A, x) {
  const open = () => {
    const c = x.first(), o = { highlight: true, spotlight: false, zoomOnClicks: false, magnify: 1, color: '#ffd400', size: 0.1 };
    const check = (key, label) => h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: o[key], onchange: (e) => { o[key] = e.target.checked; } }), label);
    const m = x.modal('Cursor effects', [
      h('p', { class: 'dim' }, 'Follows the mouse pointer of a screen recording made here.'),
      check('highlight', 'Highlight the pointer, with a ring on each click'), check('spotlight', 'Spotlight around the pointer'), check('zoomOnClicks', 'Zoom only around clicks'),
      x.slider('Zoom', 1, 1, 4, 0.1, (v) => { o.magnify = v; }), x.slider('Size %', 10, 3, 40, 1, (v) => { o.size = v / 100; }),
      x.field('Colour', h('input', { type: 'color', value: o.color, oninput: (e) => { o.color = e.target.value; } })),
      h('div', { class: 'row end' }, h('button', { class: 'btn hot', onclick: () => { m.close(); app.runTool('cursor_effects', { clipId: c.id, ...o }); } }, 'Add')),
    ]);
  };
  return { cursorFx: A('Cursor effects', '', open, () => x.media()?.kind === 'video') };
}
export const menus = { Tools: ['cursorFx'] };

export async function selftests({ app, test, ok, near, base, id, pix, wait, callTool, files }) {
  // A made-up pointer: straight across from left to right, one click half way.
  const path = { samples: Array.from({ length: 121 }, (_, i) => ({ t: i / 30, x: 0.2 + 0.15 * (i / 30), y: 0.3 })), clicks: [{ t: 2, x: 0.5, y: 0.3 }], clicksRecorded: true };
  const lay = () => { base(); return app.exec('add_clip', { mediaId: id(files.box), start: 0 }); };
  const green = (c) => c[1] > 95 && c[0] < 80, clip = (label) => app.project.clips.find((k) => k.label === label);

  await test('cursor highlight and click ring follow a made-up path', async () => {
    const c = lay(), r = applyCursor(app, c.id, path, { highlight: true, color: '#00ff00' });
    const dot = clip('Cursor highlight'); ok(dot?.keyframes.x?.length >= 2, 'no keyframes'); ok(clip('Click'), 'no click ring'); near(clip('Click').start, 2, 0.05, 'ring time');
    let g = await pix(app.project, 1); ok(green(g(0.35, 0.3)), 'highlight is not at the pointer: ' + g(0.35, 0.3)); ok(!green(g(0.65, 0.3)), 'highlight where the pointer is not');
    g = await pix(app.project, 3); ok(green(g(0.65, 0.3)) && !green(g(0.35, 0.3)), 'highlight did not move: ' + g(0.65, 0.3));
    app.undo(); ok(app.project.clips.length === 1, 'one undo did not remove everything'); return `${dot.keyframes.x.length} keyframes, ${r.added.length} clips`;
  });

  await test('cursor spotlight darkens away from the pointer', async () => {
    const c = lay(); applyCursor(app, c.id, path, { spotlight: true });
    const adj = clip('Cursor spotlight'); ok(adj?.effects[0].keys?.x?.length >= 2, 'spot does not move');
    const g = await pix(app.project, 1); ok(g(0.35, 0.3)[0] > 38, 'pointer is dark: ' + g(0.35, 0.3)); ok(g(0.85, 0.15)[0] < 28, 'rest is not darkened: ' + g(0.85, 0.15));
  });

  await test('cursor zoom follows the pointer, also only around clicks', async () => {
    let c = lay(); applyCursor(app, c.id, path, { magnify: 2, highlight: true, color: '#00ff00' });
    const v = () => app.project.clips.find((k) => k.id === c.id);
    ok(v().keyframes.scale && v().keyframes.x, 'no camera keyframes'); near(v().keyframes.scale[0].v, 2, 0.01, 'zoom');
    // At 1 s the pointer is at 0.35, 0.3 of the recording; zoomed twice the camera brings it to the middle.
    const g = await pix(app.project, 1); ok(green(g(0.5, 0.5)), 'zoomed highlight is not on the pointer: ' + g(0.5, 0.5));
    c = lay(); applyCursor(app, c.id, path, { zoomOnClicks: true, magnify: 2 });
    const { valueAt: val } = await import('../core/model.js'); near(val(v(), 'scale', 0.5), 1, 0.02, 'zoom before the click'); near(val(v(), 'scale', 2.5), 2, 0.02, 'zoom after the click');
    let refused = false; try { applyCursor(app, c.id, path, { magnify: 2 }); } catch { refused = true; } ok(refused, 'zoomed an already zoomed clip');
  });

  await test('cursor path is recorded, saved beside the recording and used by the tool', async () => {
    const source = (await host.call('screen:sources')).find((s) => s.id.startsWith('screen:')); ok(source, 'no screen to record');
    const started = await host.call('cursor:start', source.id); ok(started.ok, started.why); await wait(3000);
    const data = await host.call('cursor:stop'); ok(data?.samples.length > 30, 'too few positions: ' + data?.samples.length); ok(data.samples.every((q) => Number.isFinite(q.x) && Number.isFinite(q.y)), 'bad position');
    ok((await host.call('cursor:stop')) === null, 'still running');
    // A window is followed by its own box, which only the helper can read. This test's own window is used.
    const win = (await host.call('screen:sources')).find((s) => s.id.startsWith('window:') && s.name === document.title);
    let window = 'window not listed, not tried';
    if (win) { await host.call('cursor:start', win.id); await wait(5000); const d = await host.call('cursor:stop'); ok(d?.source === 'window' && d.samples.length > 10, `window positions: ${d?.samples.length} for "${win.name}"`); window = `${d.samples.length} positions on a window, the first after ${d.samples[0].t}s`; }
    // A recording in the editor's own folder, with a made-up path saved beside it, goes through the real tool.
    const file = await host.call('media:record', { bytes: new Uint8Array(await (await fetch('wvs://app/__media?path=' + encodeURIComponent(files.box))).arrayBuffer()), ext: 'webm' });
    await host.call('cursor:save', { file, data: path }); const [m] = await app.importFiles([file]); app.load((await import('../core/model.js')).createProject({ width: 640, height: 360 }));
    const [again] = await app.importFiles([file]), c = app.exec('add_clip', { mediaId: again.id, start: 0 });
    const r = await callTool(app, 'cursor_effects', { clipId: c.id, highlight: true }); ok(r.added.length >= 2 && m.kind === 'video', 'tool added nothing');
    let refused = false; try { await host.call('cursor:save', { file: files.box, data: path }); } catch { refused = true; } ok(refused, 'saved beside a file that is not a recording');
    return `${data.samples.length} positions, ${window}, mouse buttons ${data.clicksRecorded ? 'readable' : 'NOT readable'}`;
  });

  await test('cursor path is kept by a real screen recording, and the menu opens', async () => {
    base(); const before = app.project.clips.length;
    const until = async (q) => { for (let i = 0; i < 250 && !document.querySelector(q); i++) await wait(100); return document.querySelector(q); };
    const recVia = async (kind, until) => { const was = localStorage.getItem('vs.recorder'); localStorage.setItem('vs.recorder', JSON.stringify({ ...JSON.parse(was || '{}'), autoZoom: 'off', system: false, countdown: 0, insert: 'playhead' })); const { recording, stopAndPlace } = await import('./feat-recorder.js'); if (recording()) await stopAndPlace(app).catch(() => {}); try { app.ui.record(kind); const card = await until('.recdlg .rec-src'); ok(card, 'no list of screens'); card.click(); (await until('.recdlg .btn.hot')).click(); for (let i = 0; i < 250 && !recording(); i++) await wait(100); ok(recording(), 'recording did not start'); await wait(2500); await app.actions.screenRecorder.run(); for (let i = 0; i < 100 && recording(); i++) await wait(100); await wait(400); } finally { if (was) localStorage.setItem('vs.recorder', was); else localStorage.removeItem('vs.recorder'); document.querySelectorAll('.recdlg').forEach((d) => d.closest('.shade')?.remove()); } }; await recVia('screen', until);
    const made = app.project.clips[before]; ok(made, 'nothing was recorded'); const m = app.project.media.find((x) => x.id === made.mediaId), data = await host.call('cursor:load', m.path);
    ok(data?.samples.length > 20, 'no path beside the recording'); near(data.samples.at(-1).t, m.duration, 1, 'path length against video length');
    app.select([made.id]); ok(app.actions.cursorFx.on(), 'menu action is off'); app.actions.cursorFx.run(); const box = await until('.modal'); ok(box?.textContent.includes('Zoom only around clicks'), 'no dialog'); await wait(300); await host.call('test:shot', 'cursor-dialog.png');
    [...box.querySelectorAll('button')].find((b) => b.textContent === 'Add').click(); for (let i = 0; i < 40 && !app.project.clips.some((c) => c.label === 'Cursor highlight'); i++) await wait(100); ok(app.project.clips.some((c) => c.label === 'Cursor highlight'), 'the dialog added nothing');
    return `${data.samples.length} positions over ${m.duration.toFixed(1)}s`;
  });
}
