// Feature: animated charts, music fitted to a length, and background music picked by mood and lowered under speech.

const PALETTE = ['#4f8cff', '#ffb020', '#3fc47a', '#ff6b5e', '#a66bff', '#35c4d4', '#e8cf3a', '#d64fb0'];
// Pure: bar positions in frame offsets (x, y from the centre; w, h as parts of the frame) for values in an area.
export function barLayout(values, { left = -0.38, right = 0.38, bottom = 0.32, top = -0.26 } = {}) {
  const max = Math.max(...values.map((v) => Math.abs(v)), 1e-9), n = values.length, slot = (right - left) / n, w = Math.min(0.2, slot * 0.66);
  return values.map((v, i) => { const h = Math.max(0.01, (Math.abs(v) / max) * (bottom - top)); return { x: +(left + slot * (i + 0.5)).toFixed(4), y: +(bottom - h / 2).toFixed(4), w: +w.toFixed(4), h: +h.toFixed(4), top: +(bottom - h).toFixed(4) }; });
}
const MOODS = { calm: ['calm', 'ambient', 'soft', 'morning', 'piano', 'relax'], upbeat: ['upbeat', 'happy', 'day', 'pop', 'bright', 'corporate'], chill: ['lofi', 'chill', 'study'], tech: ['tech', 'pulse', 'electro'], epic: ['cinematic', 'epic', 'rise', 'trailer'] };

export function register(kit) {
  const { def, S, N, B, find, endOf, projectDuration, r3 } = kit;
  let call; import('./tools.js').then((m) => { call = m.callTool; });
  def('add_chart', 'Add an animated bar chart: bars grow in one after another, with labels and values. Good for statistics and comparisons.', { values: { type: 'array', items: N('a value'), description: 'numbers, one per bar (2 to 8)' }, labels: { type: 'array', items: S('label'), description: 'a label under each bar' }, title: S('title above the chart'), start: N('timeline seconds; the playhead if left out', 0), duration: N('seconds on screen', 1, 60), colors: { type: 'array', items: S('#rrggbb'), description: 'bar colours' }, suffix: S('text after each value, for example % or k') }, ['values'], (a, app) => {
    if (a.values.length < 2 || a.values.length > 8) throw new Error('Give between 2 and 8 values');
    const start = a.start ?? app.player.time, dur = a.duration ?? 6, made = [];
    return app.group(() => {
      made.push(app.exec('add_shape', { shape: 'rect', color: '#141a24', start, duration: dur, w: 0.86, h: 0.78 }).id);
      if (a.title) made.push(app.exec('add_text', { content: a.title, start, duration: dur, y: -0.33, size: 64, animIn: 'fade' }).id);
      barLayout(a.values).forEach((b, i) => {
        const at = start + 0.2 + i * 0.25, c = app.exec('add_shape', { shape: 'rect', color: a.colors?.[i] || PALETTE[i % PALETTE.length], start: at, duration: Math.max(0.5, dur - (at - start)), x: b.x, y: b.y, w: b.w, h: b.h });
        // Grow upwards from the bottom of the bar.
        app.exec('set_clip', { clipIds: [c.id], props: { anchorY: 0.5 } }); app.exec('set_keyframes', { clipId: c.id, prop: 'scaleY', keyframes: [{ t: 0, v: 0.02, ease: 'ease_out' }, { t: 0.7, v: 1, ease: 'linear' }] });
        made.push(c.id, app.exec('add_text', { content: `${a.values[i]}${a.suffix || ''}`, start: at + 0.5, duration: Math.max(0.5, dur - (at - start) - 0.5), x: b.x, y: b.top - 0.05, size: 40, animIn: 'pop' }).id);
        if (a.labels?.[i]) made.push(app.exec('add_text', { content: a.labels[i], start: at, duration: Math.max(0.5, dur - (at - start)), x: b.x, y: 0.37, size: 34, bold: false, animIn: 'fade' }).id);
      });
      return { clipIds: made.filter(Boolean) };
    });
  });
  def('fit_music', 'Make a music clip exactly as long as needed: it loops with smooth crossfades when too short, or is cut with a fade-out when too long. The old clip is replaced.', { clipId: S('music clip id'), seconds: N('length; to the end of the project if left out', 0.5) }, ['clipId'], async (a, app) => {
    const p = app.project, c = find(p.clips, a.clipId, 'Clip'), m = p.media.find((x) => x.id === c.mediaId); if (!m || (m.kind !== 'audio' && !m.hasAudio)) throw new Error('That clip has no sound');
    const len = a.seconds ?? Math.max(1, projectDuration(p) - c.start), f = await app.busy('Fitting the music', () => host.call('music:fit', { file: m.path, seconds: len }));
    return app.group(() => { const { mediaId } = app.exec('add_media', { media: f }), track = c.trackId, start = c.start; app.exec('delete_clips', { clipIds: [c.id] }); const n = app.exec('add_clip', { mediaId, start, trackId: track }); return { clipId: n.id, seconds: r3(f.duration) }; });
  });
  def('add_background_music', 'Pick background music from the library by mood (calm, upbeat, chill, tech, epic) or name, fit it to the video and lower it whenever someone speaks.', { mood: S('mood', { enum: Object.keys(MOODS) }), name: S('a music name from list_content instead of a mood'), volume: N('music volume, normally 0.35', 0, 1), duck: B('lower it under speech (normally yes)') }, [], async (a, app) => {
    const lib = app.content?.music || []; if (!lib.length) throw new Error('No music in the library. Add music files to the content\\music folder.');
    const words = a.name ? [a.name.toLowerCase()] : MOODS[a.mood || 'upbeat'], pick = lib.find((x) => words.some((w) => x.name.toLowerCase().includes(w))) || lib[0];
    const p = app.project, total = projectDuration(p); if (total < 1) throw new Error('Add the video first');
    const f = await app.busy('Fitting the music', () => host.call('music:fit', { file: pick.file, seconds: total }));
    const { mediaId } = app.exec('add_media', { media: f }), music = app.exec('add_clip', { mediaId, start: 0 }); app.exec('set_clip', { clipIds: [music.id], props: { volume: a.volume ?? 0.35 }, label: 'Music: ' + pick.name });
    const voice = app.project.clips.find((x) => x.id !== music.id && !x.muted && app.project.media.some((m) => m.id === x.mediaId && (m.kind === 'audio' || m.hasAudio)));
    let ducked = false; if (a.duck !== false && voice) { await call(app, 'duck_music', { musicClipId: music.id, voiceClipId: voice.id, level: 0.35 }).then(() => { ducked = true; }, () => {}); }
    return { clipId: music.id, music: pick.name, seconds: r3(f.duration), ducked };
  });
}

export function actions(app, ui, A, x) {
  const { h, modal } = x;
  const music = () => { const m = modal('Background music', [h('p', { class: 'dim' }, 'Picks music from the library, fits it to the video and lowers it when someone speaks.'), h('div', { class: 'row tools' }, Object.keys(MOODS).map((k) => h('button', { class: 'btn', onclick: () => { m.close(); app.runTool('add_background_music', { mood: k }); } }, k[0].toUpperCase() + k.slice(1))))]); };
  const chart = () => { const vals = h('input', { class: 'grow', value: '12, 30, 22, 45' }), labels = h('input', { class: 'grow', value: 'Q1, Q2, Q3, Q4' }), title = h('input', { class: 'grow', value: 'Sales' }); const m = modal('Animated chart', [h('label', { class: 'field' }, h('span', {}, 'Title'), title), h('label', { class: 'field' }, h('span', {}, 'Values'), vals), h('label', { class: 'field' }, h('span', {}, 'Labels'), labels), h('div', { class: 'row' }, h('button', { class: 'btn hot', onclick: () => { const v = vals.value.split(/[,\s]+/).map(Number).filter((n) => Number.isFinite(n)); m.close(); app.runTool('add_chart', { values: v, labels: labels.value.split(',').map((s) => s.trim()), title: title.value }); } }, 'Add chart'))]); };
  return { bgMusic: A('Add background music', '', music, () => app.project.clips.length > 0), chart: A('Add animated chart', '', chart) };
}
export const menus = { Tools: ['chart', 'bgMusic'], AI: ['bgMusic'] };

export async function selftests({ test, ok, near, base, id, app, callTool, files, pix, fresh, mk }) {
  await test('animated chart, music fitted to length, background music', async () => {
    const L = barLayout([10, 20, 40]); ok(L[2].h > L[0].h * 3.9 && Math.abs(L[0].y + L[0].h / 2 - (L[2].y + L[2].h / 2)) < 1e-3, 'bars do not share a bottom ' + JSON.stringify(L));
    base(); app.exec('add_clip', { mediaId: id(files.bars), start: 0 }); const ch = await callTool(app, 'add_chart', { values: [10, 40], labels: ['A', 'B'], title: 'T', start: 0, duration: 4 });
    ok(ch.clipIds.length >= 6, 'chart clips ' + ch.clipIds.length); const g = await pix(app.project, 3), b = barLayout([10, 40])[1]; const c = g(0.5 + b.x, 0.5 + b.y + b.h * 0.3); ok(c[0] > 200 && c[1] > 130 && c[2] < 90, 'second bar not drawn ' + c);
    const short = app.content.music[0]; ok(short, 'no music in the library');
    const f = await host.call('music:fit', { file: short.file, seconds: 100 }); near(f.duration, 100, 0.2, 'looped length'); const f2 = await host.call('music:fit', { file: short.file, seconds: 7 }); near(f2.duration, 7, 0.1, 'trimmed length');
    base(); app.exec('add_clip', { mediaId: id(files.bars), start: 0 }); const r = await callTool(app, 'add_background_music', { mood: 'calm' }); ok(r.music && Math.abs(r.seconds - 6) < 0.2, 'background music ' + JSON.stringify(r));
    return `${r.music}, ducked: ${r.ducked}`;
  });
  await test('8K and 120 fps export, and site presets', async () => {
    const folder = (await host.call('media:temp', 'mp4')).replace(/[\\/][^\\/]+$/, '');
    fresh({ width: 7680, height: 4320, fps: 30 }); await app.importFiles([files.bars]); app.exec('add_clip', { mediaId: app.project.media[0].id, start: 0 });
    const k8 = await callTool(app, 'export_video', { format: 'mp4_h264', height: 4320, start: 0, end: 0.2, folder, name: 'wvs-8k' }), m8 = await host.call('media:probe', typeof k8.saved === 'string' ? k8.saved : k8.saved.out || k8.saved);
    ok(m8.width === 7680 && m8.height === 4320, '8K size ' + m8.width + 'x' + m8.height);
    fresh({ width: 1920, height: 1080, fps: 120 }); await app.importFiles([files.bars]); app.exec('add_clip', { mediaId: app.project.media[0].id, start: 0 });
    const f120 = await callTool(app, 'export_video', { format: 'mp4_h264', height: 720, fps: 120, start: 0, end: 0.5, folder, name: 'wvs-120' }), m120 = await host.call('media:probe', typeof f120.saved === 'string' ? f120.saved : f120.saved.out || f120.saved);
    ok(Math.abs(m120.fps - 120) < 1, '120 fps came out as ' + m120.fps);
    fresh({ width: 1080, height: 1920, fps: 30 }); await app.importFiles([files.bars]); app.exec('add_clip', { mediaId: app.project.media[0].id, start: 0 });
    const sh = await callTool(app, 'export_video', { madeFor: 'YouTube Shorts', start: 0, end: 0.3, folder, name: 'wvs-shorts' }), ms = await host.call('media:probe', typeof sh.saved === 'string' ? sh.saved : sh.saved.out || sh.saved);
    ok(ms.width === 1080 && ms.height === 1920, 'Shorts size ' + ms.width + 'x' + ms.height);
    return `8K ${m8.width}x${m8.height}, ${m120.fps} fps, Shorts ${ms.width}x${ms.height}`;
  });
  await test('stabilization removes most of the shake', async () => {
    // A picture that jumps around by up to 18 px every frame, like a hand-held camera.
    const f = await mk('shaky.mp4', '-f', 'lavfi', '-i', 'testsrc2=s=720x420:r=30:d=3', '-vf', "crop=640:360:'40+18*sin(n*1.9)':'30+14*cos(n*2.3)'", '-c:v', 'libx264', '-pix_fmt', 'yuv420p');
    fresh({ width: 640, height: 360 }); const [m] = await app.importFiles([f]); let c = app.exec('add_clip', { mediaId: m.id, start: 0 });
    const { trackBoxForTest } = await import('./tools.js'), spread = async (clipId) => { const { path } = await trackBoxForTest(app, { clipId, rect: { x: 0.42, y: 0.4, w: 0.16, h: 0.2 }, start: 0.2, end: 2.6 }); const xs = path.map((q) => q.x * 640), mean = xs.reduce((a, b) => a + b, 0) / xs.length; return Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / xs.length); };
    const before = await spread(c.id); await callTool(app, 'stabilize_clip', { clipId: c.id, tripod: true, edges: 'fill' }); c = app.project.clips[0]; const after = await spread(c.id);
    ok(before > 6 && after < before * 0.5, `shake before ${before.toFixed(1)} px, after ${after.toFixed(1)} px`); return `shake ${before.toFixed(1)} px → ${after.toFixed(1)} px`;
  });
}
