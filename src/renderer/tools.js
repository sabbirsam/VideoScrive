// Tools that need files, analysis or the player. Together with COMMANDS they are everything the AI can do.
import { COMMANDS, validate } from '../core/commands.js';
import { EFFECTS, TRANSITIONS, LOOKS } from '../core/effects.js';
import { find, endOf, projectDuration, PROPS, valueAt } from '../core/model.js';
import { removeBackground, hideFaces } from './ml.js';
import { renderStill, blobBase64, exportVideo, onlyRange } from './exporter.js';
import { picture } from './player.js';

const S = (description, extra) => ({ type: 'string', description, ...extra }), N = (description, minimum, maximum) => ({ type: 'number', description, ...(minimum != null && { minimum }), ...(maximum != null && { maximum }) }), B = (description) => ({ type: 'boolean', description });
export const HOST = {};
const def = (name, description, properties, required, run, extra = {}) => { HOST[name] = { name, description, schema: { type: 'object', properties, required, additionalProperties: false }, run, ...extra }; };
const clipId = S('clip id'), r3 = (x) => +x.toFixed(3);

function mediaClip(app, id) {
  const p = app.project, c = find(p.clips, id, 'Clip'), m = p.media.find((x) => x.id === c.mediaId);
  if (!m || m.kind === 'image') throw new Error('That clip has no video or sound file behind it');
  return { c, m, range: { start: c.in, duration: c.duration * c.speed } };
}
const needSound = (x) => { if (x.m.kind !== 'audio' && !x.m.hasAudio) throw new Error('That clip has no sound'); return x; };
const toTimeline = (c, s) => c.start + (s - c.in) / c.speed;

export function describe(p, player, sel) {
  const names = new Map(p.media.map((m) => [m.id, m.name]));
  return {
    name: p.name, size: `${p.width}x${p.height}`, fps: p.fps, duration: r3(projectDuration(p)), playhead: r3(player.time), selectedClips: [...sel],
    media: p.media.map((m) => ({ id: m.id, kind: m.kind, name: m.name, duration: r3(m.duration || 0), size: m.width ? `${m.width}x${m.height}` : undefined, sound: m.hasAudio || undefined })),
    ...(p.range && { inOut: p.range }), tracks: p.tracks.map((t) => ({ id: t.id, name: t.name, type: t.type, ...((t.volume ?? 1) !== 1 && { volume: t.volume }), ...(t.pan && { pan: t.pan }), ...(t.effectsOff && { effectsOff: true }), ...(t.locked && { locked: true }), ...(t.muted && { muted: true }), ...(t.hidden && { hidden: true }) })),
    clips: [...p.clips].sort((a, b) => a.start - b.start).map((c) => ({
      id: c.id, track: c.trackId, type: c.type, start: r3(c.start), end: r3(endOf(c)), ...(c.mediaId && { media: names.get(c.mediaId), mediaId: c.mediaId, in: r3(c.in) }), ...(c.speed !== 1 && { speed: c.speed }), ...(c.text && { text: c.text.content }), ...(c.shape && { shape: c.shape.emoji || c.shape.shape }),
      ...(Object.keys(c.props).length && { props: c.props }), ...(Object.keys(c.keyframes).length && { animated: Object.keys(c.keyframes) }), ...(c.effects.length && { effects: c.effects.map((e) => ({ id: e.id, type: e.type, params: e.params })) }), ...(c.transition && { transition: c.transition }), ...(c.muted && { muted: true }), ...(c.fadeIn && { fadeIn: c.fadeIn }), ...(c.fadeOut && { fadeOut: c.fadeOut }),
      ...Object.fromEntries(['label', 'mark', 'grade', 'layers', 'sound', 'matte', 'off', 'motionBlur', 'group', 'disabled'].filter((k) => c[k]).map((k) => [k, c[k]])),
    })),
    markers: p.markers.map(({ id, time, label }) => ({ id, time: r3(time), label })), marks: p.marks,
  };
}

def('get_project', 'Read the current timeline: media, tracks, clips, settings, markers and marks.', {}, [], (a, app) => describe(app.project, app.player, app.sel), { reads: true });
def('list_effects', 'List every effect with its settings and ranges, plus transitions and colour looks.', { category: S('only this effect category') }, [], (a) => ({ effects: EFFECTS.filter((e) => !a.category || e.cat.toLowerCase() === a.category.toLowerCase()).map((e) => ({ id: e.id, name: e.name, category: e.cat, settings: Object.fromEntries(e.params.map((q) => [q.key, `${q.min}..${q.max}, normally ${q.def}`])) })), transitions: TRANSITIONS.map((t) => t.id), looks: Object.keys(LOOKS) }), { reads: true });
def('view_frame', 'Look at the finished picture at a time. Use it to check your work or find where things are. Positions in the picture are 0..1 from the top-left.', { time: N('timeline seconds; the playhead if left out', 0) }, [], async (a, app) => { const t = a.time ?? app.player.time; return { image: { mime: 'image/jpeg', data: await blobBase64(await renderStill(app.project, t)) }, text: `Frame at ${r3(t)}s` }; }, { reads: true });
def('import_media', 'Import files from this PC by full path. Only use paths the user gave you.', { paths: { type: 'array', items: S('full path') } }, ['paths'], async (a, app) => ({ imported: await app.importFiles(a.paths) }));
def('seek', 'Move the playhead.', { time: N('timeline seconds', 0) }, ['time'], (a, app) => { app.player.seek(a.time); return { time: app.player.time }; });
def('play', 'Start playback.', {}, [], (a, app) => { app.player.play(); return { ok: true }; });
def('pause', 'Stop playback.', {}, [], (a, app) => { app.player.pause(); return { ok: true }; });
def('undo', 'Undo the last step made before this request.', {}, [], (a, app) => ({ undone: app.undo() }));
def('redo', 'Redo.', {}, [], (a, app) => ({ redone: app.redo() }));

// ---- Sound and speech
def('find_silence', 'Find silent parts of a clip. Times come back in timeline seconds.', { clipId, threshold: N('level in dB counted as silent', -80, -5), minimum: N('shortest silence in seconds', 0.1, 30) }, ['clipId'], async (a, app) => {
  const { c, m, range } = needSound(mediaClip(app, a.clipId));
  return { silences: (await host.call('media:silences', { file: m.path, ...range, threshold: a.threshold ?? -35, minimum: (a.minimum ?? 0.5) * c.speed })).map((s) => ({ start: r3(c.start + s.start / c.speed), end: r3(Math.min(endOf(c), c.start + s.end / c.speed)) })) };
}, { reads: true });
def('remove_silence', 'Cut the silent parts out of a clip and close the gaps on every track.', { clipId, threshold: N('level in dB counted as silent', -80, -5), minimum: N('shortest silence in seconds', 0.1, 30), padding: N('seconds of silence to keep around speech', 0, 2) }, ['clipId'], async (a, app) => {
  const pad = a.padding ?? 0.12, { silences } = await HOST.find_silence.run({ clipId: a.clipId, threshold: a.threshold, minimum: a.minimum }, app), c = find(app.project.clips, a.clipId, 'Clip');
  const ranges = silences.map((s) => ({ start: s.start <= c.start + 0.02 ? s.start : s.start + pad, end: s.end >= endOf(c) - 0.02 ? s.end : s.end - pad })).filter((s) => s.end - s.start > 0.05);
  if (!ranges.length) return { cuts: 0, note: 'No silence that long was found' };
  return { cuts: ranges.length, ...app.exec('delete_ranges', { ranges }) };
});
def('transcribe', 'Turn speech in a clip into text with timeline times. Can add captions at the same time. Runs on this PC.', { clipId, language: S('two-letter code such as en or bn, or auto'), addCaptions: B('put captions on the timeline'), template: S('caption style preset') }, ['clipId'], async (a, app) => {
  const { c, m, range } = needSound(mediaClip(app, a.clipId)), seg = await host.call('media:transcribe', { file: m.path, ...range, language: a.language || app.settings.speechLanguage || 'auto' });
  const lines = seg.map((s) => ({ start: r3(Math.max(c.start, toTimeline(c, s.start))), end: r3(Math.min(endOf(c), toTimeline(c, s.end))), text: s.text })).filter((s) => s.end > s.start);
  if (!lines.length) return { lines: [], note: 'No speech was recognised' };
  // Long lines are split so captions stay readable.
  const caps = lines.flatMap((l) => { const w = l.text.split(/\s+/), n = Math.ceil(w.length / 9), d = (l.end - l.start) / n, k = Math.ceil(w.length / n); return Array.from({ length: n }, (_, i) => ({ start: l.start + i * d, end: l.start + (i + 1) * d, text: w.slice(i * k, (i + 1) * k).join(' ') })).filter((x) => x.text); });
  return { lines, ...(a.addCaptions && { captions: app.exec('add_captions', { captions: caps, ...(a.template && { template: a.template }) }) }) };
});
def('find_beats', 'Find the tempo and beats of a music clip. Can drop a marker on each beat.', { clipId, addMarkers: B('add beat markers'), every: N('use every nth beat', 1, 16) }, ['clipId'], async (a, app) => {
  const { c, m, range } = needSound(mediaClip(app, a.clipId)), r = await host.call('media:beats', { file: m.path, ...range }), beats = r.beats.filter((_, i) => i % Math.round(a.every || 1) === 0).map((b) => r3(toTimeline(c, b))).filter((b) => b >= c.start && b < endOf(c));
  if (a.addMarkers) app.group(() => beats.forEach((time) => app.exec('add_marker', { time, label: 'beat' })));
  return { bpm: Math.round(r.bpm * c.speed), beats };
});
def('level_volume', 'Set a clip to a steady loudness. -16 suits online video.', { clipId, target: N('LUFS', -40, -5) }, ['clipId'], async (a, app) => {
  const { m, range } = needSound(mediaClip(app, a.clipId)), l = await host.call('media:loudness', { file: m.path, ...range });
  if (l == null || l < -65) throw new Error('The clip is almost silent, so its loudness cannot be measured');
  const volume = r3(Math.min(4, 10 ** (((a.target ?? -16) - l) / 20))); app.exec('set_clip', { clipIds: [a.clipId], props: { volume } }); return { wasLufs: l, volume };
});
def('duck_music', 'Lower a music clip whenever someone speaks in a voice clip.', { musicClipId: S('music clip id'), voiceClipId: S('voice clip id'), level: N('music volume under speech', 0, 1) }, ['musicClipId', 'voiceClipId'], async (a, app) => {
  const mu = find(app.project.clips, a.musicClipId, 'Clip'), v = find(app.project.clips, a.voiceClipId, 'Clip'), { silences } = await HOST.find_silence.run({ clipId: v.id, minimum: 0.6 }, app), high = mu.props.volume ?? 1, low = high * (a.level ?? 0.25), speech = []; let t = v.start;
  for (const s of silences) { if (s.start > t + 0.05) speech.push([t, s.start]); t = Math.max(t, s.end); }
  if (t < endOf(v) - 0.05) speech.push([t, endOf(v)]);
  const k = [{ t: 0, v: high, ease: 'linear' }], d = mu.duration;
  for (const [x, y] of speech) { const s = x - mu.start, e = y - mu.start; if (e <= 0 || s >= d) continue; k.push({ t: Math.max(0, s - 0.25), v: high, ease: 'linear' }, { t: Math.max(0.01, s), v: low, ease: 'linear' }, { t: Math.min(d, e), v: low, ease: 'linear' }, { t: Math.min(d, e + 0.35), v: high, ease: 'linear' }); }
  k.sort((x, y) => x.t - y.t); app.exec('set_keyframes', { clipId: mu.id, prop: 'volume', keyframes: k }); return { duckedParts: speech.length };
});

// ---- Picture
def('find_scenes', 'Find hard cuts inside a clip. Can split the clip at each one.', { clipId, sensitivity: N('0.1 finds more, 0.6 finds fewer', 0.05, 0.95), split: B('split at every cut') }, ['clipId'], async (a, app) => {
  const { c, m, range } = mediaClip(app, a.clipId); if (m.kind !== 'video') throw new Error('That is not a video clip');
  const cuts = (await host.call('media:scenes', { file: m.path, ...range, threshold: a.sensitivity ?? 0.3 })).map((s) => r3(c.start + s / c.speed)).filter((t) => t > c.start + 0.05 && t < endOf(c) - 0.05);
  if (a.split && cuts.length) app.group(() => [...cuts].reverse().forEach((time) => app.exec('split_clip', { time, clipId: c.id })));
  return { cuts };
});
const jobTool = (name, kind, description, props = {}, opts = () => ({})) => def(name, description, { clipId, ...props }, ['clipId'], async (a, app) => {
  const { c, m, range } = mediaClip(app, a.clipId), made = await host.call('media:process', { kind, file: m.path, ...range, ...opts(a, c) });
  return app.group(() => { const { mediaId } = app.exec('add_media', { media: made }); return app.exec('replace_media', { clipId: c.id, mediaId, in: 0 }); });
});
jobTool('reverse_clip', 'reverse', 'Play a clip backwards, up to 2 minutes.');
jobTool('stabilize_clip', 'stabilize', 'Smooth out shaky camera movement.', { strength: N('1 to 30', 1, 30) }, (a) => ({ strength: a.strength ?? 12 }));
jobTool('smooth_slow_motion', 'smooth', 'Create in-between frames so slowed clips look smooth. Slow.', { factor: N('frame rate multiplier', 2, 4) }, (a) => ({ factor: a.factor ?? 2 }));
jobTool('clean_audio', 'denoise', 'Make a noise-reduced copy of a sound clip. For a video clip, detach the audio first or use set_clip with denoise.', { strength: N('dB of noise to remove', 3, 40) }, (a, c) => { if (HOST._app.project.tracks.find((t) => t.id === c.trackId).type !== 'audio') throw new Error('Detach the audio first, or use set_clip with denoise true'); return { strength: a.strength ?? 18 }; });
jobTool('enhance_video', 'enhance', 'Clean up noise, sharpen, and double the size of small videos.');
jobTool('remove_vocals', 'vocals', 'Take the singing or speech out of a stereo music clip. Detach the audio of video clips first.', {}, (a, c) => { if (HOST._app.project.tracks.find((t) => t.id === c.trackId).type !== 'audio') throw new Error('Detach the audio first, then remove the vocals from the new audio clip'); return {}; });
const swap = (app, c, m, made, what) => app.group(() => { const { mediaId } = app.exec('add_media', { media: { ...made, name: `${m.name} (${what})` } }); return app.exec('replace_media', { clipId: c.id, mediaId, in: 0 }); });
const pictureClip = (app, id) => { const p = app.project, c = find(p.clips, id, 'Clip'), m = p.media.find((x) => x.id === c.mediaId); if (!m?.width) throw new Error('That clip has no picture'); return { c, m, range: { start: c.in, duration: c.duration * c.speed } }; };
def('remove_background', 'Cut people out of a video or picture clip and make everything behind them see-through. Put the new background on a lower track.', { clipId }, ['clipId'], async (a, app) => { const x = pictureClip(app, a.clipId), file = await app.busy('Removing the background', (onProgress, job) => removeBackground({ ...x, onProgress, job })); return swap(app, x.c, x.m, await host.call('media:probe', file), 'no background'); });
def('hide_faces', 'Find faces in a clip and cover them with mosaic blocks for privacy.', { clipId }, ['clipId'], async (a, app) => { const x = pictureClip(app, a.clipId), r = await app.busy('Hiding faces', (onProgress, job) => hideFaces({ ...x, onProgress, job })); return { ...swap(app, x.c, x.m, await host.call('media:probe', r.file), 'faces hidden'), framesWithFaces: r.frames }; });
def('text_to_speech', 'Read text aloud with a Windows voice and put the sound on the timeline.', { text: S('what to say'), voice: S('voice name from list_voices; the default if left out'), rate: N('speed, -10 slow to 10 fast', -10, 10), start: N('timeline seconds; the playhead if left out', 0) }, ['text'], async (a, app) => { const made = await host.call('speech:speak', { text: a.text, voice: a.voice, rate: a.rate }); return app.group(() => { const { mediaId } = app.exec('add_media', { media: { ...made, name: 'Voice: ' + a.text.trim().replace(/\s+/g, ' ').slice(0, 30) } }); return app.exec('add_clip', { mediaId, start: a.start ?? app.player.time }); }); });
def('list_voices', 'List the Windows voices for text_to_speech.', {}, [], async () => ({ voices: await host.call('speech:voices') }), { reads: true });
def('search_stock', 'Search free stock media. Openverse has pictures, music and sound effects without a key. Pexels and Pixabay have videos and pictures if the user added a key.', { query: S('what to look for, in English'), kind: S('kind', { enum: ['image', 'video', 'audio'] }), source: S('site', { enum: ['openverse', 'pexels', 'pixabay'] }) }, ['query', 'kind'], async (a, app) => { const source = a.source || (a.kind === 'video' ? (app.settings.stock?.pexels ? 'pexels' : 'pixabay') : 'openverse'); return { results: (await host.call('stock:search', { source, kind: a.kind, q: a.query })).map(({ thumb, ...r }) => r) }; }, { reads: true });
def('add_stock', 'Download a result of search_stock into the project media. Place it with add_clip.', { id: S('id from search_stock') }, ['id'], async (a, app) => { const media = await host.call('stock:get', a.id); return { ...app.exec('add_media', { media }), duration: media.duration, credit: media.credit }; });
def('freeze_frame', 'Hold one frame still, pushing later clips on the track to the right.', { clipId, time: N('timeline seconds inside the clip', 0), duration: N('seconds to hold', 0.1, 60) }, ['clipId', 'time'], async (a, app) => {
  const { c, m } = mediaClip(app, a.clipId); if (a.time < c.start || a.time >= endOf(c)) throw new Error('time is outside the clip');
  const made = await host.call('media:process', { kind: 'freeze', file: m.path, start: c.in + (a.time - c.start) * c.speed });
  return app.group(() => { const { mediaId } = app.exec('add_media', { media: made }), n = app.exec('add_clip', { mediaId, trackId: c.trackId, start: a.time, duration: a.duration ?? 2, insert: true }); app.exec('set_clip', { clipIds: [n.id], props: c.props, flipH: c.flipH, flipV: c.flipV }); return n; });
});
// Brightness and colour counts from four moments of a clip.
async function measure(app, id) {
  const { c, m, range } = pictureClip(app, id), W = 96, H = 54, all = new Float64Array(256), rgb = [0, 1, 2].map(() => new Float64Array(256)); let r = 0, g = 0, b = 0, n = 0;
  const count = (d) => { for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; for (let k = 0; k < 3; k++) rgb[k][d[i + k]]++; all[Math.round(0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2])]++; } };
  if (m.kind === 'image') { const { image } = await picture(m.path).promise, x = new OffscreenCanvas(W, H).getContext('2d'); x.drawImage(image, 0, 0, W, H); count(x.getImageData(0, 0, W, H).data); }
  else for (const f of [0.1, 0.35, 0.6, 0.85]) { const id = await host.call('dec:open', { file: m.path, start: range.start + range.duration * f, speed: 1, fps: 5, width: W, height: H, duration: 0.5 }); try { const d = await host.call('dec:read', id); if (d) count(d); } finally { host.call('dec:close', id); } }
  if (!n) throw new Error('No frames could be read');
  return { c, r, g, b, pct: (q, h = all) => { let s = 0; for (let i = 0; i < 256; i++) { s += h[i]; if (s >= n * q) return i / 255; } return 1; }, rgb };
}
def('auto_color', 'Balance exposure, contrast and white balance of a clip by measuring its frames.', { clipId, strength: N('0 to 1', 0, 1) }, ['clipId'], async (a, app) => {
  const { c, r, g, b, pct } = await measure(app, a.clipId), k = a.strength ?? 0.8, lo = pct(0.02), hi = pct(0.98), mid = pct(0.5), cl = (x, z) => r3(Math.min(z, Math.max(-z, x * k))), sum = r + g + b || 1;
  const props = { exposure: cl(Math.log2(0.46 / Math.max(0.05, mid)) / 4, 0.4), contrast: cl((0.88 - (hi - lo)) * 0.7, 0.35), temperature: cl(((b - r) / sum) * 4, 0.4), tint: cl(((g - (r + b) / 2) / sum) * 4, 0.3), vibrance: r3(0.12 * k) };
  app.exec('set_clip', { clipIds: [c.id], props }); return { set: props };
});
def('match_color', 'Give a clip the colours and brightness of another clip by measuring both. It replaces the red, green and blue curves of the clip.', { clipId, referenceClipId: S('clip whose colours to copy'), strength: N('0 to 1', 0, 1) }, ['clipId', 'referenceClipId'], async (a, app) => {
  const from = await measure(app, a.clipId), to = await measure(app, a.referenceClipId), k = a.strength ?? 1, curves = {};
  ['r', 'g', 'b'].forEach((ch, i) => { const pts = []; for (const q of [0.03, 0.2, 0.4, 0.6, 0.8, 0.97]) { const x = from.pct(q, from.rgb[i]), y = to.pct(q, to.rgb[i]); if (!pts.length || x - pts.at(-1)[0] > 0.03) pts.push([r3(x), r3(x + (y - x) * k)]); } if (pts[0][0] > 0.03) pts.unshift([0, r3(Math.max(0, pts[0][1] - pts[0][0] * 0.8) * k)]); if (pts.at(-1)[0] < 0.97) pts.push([1, r3(1 - (1 - Math.min(1, pts.at(-1)[1] + (1 - pts.at(-1)[0]) * 0.8)) * k)]); curves[ch] = pts; });
  app.exec('set_grade', { clipIds: [a.clipId], curves }); return { curves };
});
def('white_balance', 'Remove a colour cast. Give a point in the picture that should be plain white or grey.', { clipId, x: N('across the frame, 0 = left', 0, 1), y: N('down the frame, 0 = top', 0, 1), time: N('timeline seconds; the playhead if left out', 0) }, ['clipId', 'x', 'y'], async (a, app) => {
  const c = find(app.project.clips, a.clipId, 'Clip'), t = Math.min(endOf(c) - 0.02, Math.max(c.start, a.time ?? app.player.time)), im = await createImageBitmap(await renderStill(app.project, t, 640, true)), g = new OffscreenCanvas(im.width, im.height).getContext('2d'); g.drawImage(im, 0, 0);
  const d = g.getImageData(Math.min(im.width - 5, Math.max(0, a.x * im.width - 2)), Math.min(im.height - 5, Math.max(0, a.y * im.height - 2)), 5, 5).data, m = [0, 1, 2].map((k) => { let s = 0; for (let i = k; i < d.length; i += 4) s += d[i]; return s / 25; }), top = Math.max(...m), cl = (v) => r3(Math.min(1, Math.max(-1, v)));
  if (top < 12) throw new Error('That point is too dark to measure. Pick something brighter.'); const temperature = cl((4 * (m[2] - m[0])) / (m[2] + m[0] || 1)), mid = (m[0] * (1 + temperature / 4) + m[2] * (1 - temperature / 4)) / 2, tint = cl(5 * (1 - mid / Math.max(1, m[1]))); app.exec('set_clip', { clipIds: [c.id], props: { temperature, tint } }); return { temperature, tint };
});
const box = { type: 'object', properties: { x: N('left', 0, 1), y: N('top', 0, 1), w: N('width', 0.005, 1), h: N('height', 0.005, 1) }, required: ['x', 'y', 'w', 'h'], additionalProperties: false };
def('erase_area', 'Remove a logo, date or spot that stays in one place by filling it from the picture around it. Works best on small areas. It cannot rebuild what was behind a large or moving thing.', { clipId, rect: { ...box, description: 'area of the frame' } }, ['clipId', 'rect'], async (a, app) => {
  const { c, m, range } = pictureClip(app, a.clipId), p = app.project, v = (k) => valueAt(c, k, Math.max(0, Math.min(c.duration, app.player.time - c.start))); if (v('rotation') || v('tiltX') || v('tiltY')) throw new Error('Set rotation and tilt to 0 first');
  const fit = Math.min(p.width / m.width, p.height / m.height) * v('scale'), kw = (m.width * fit * v('scaleX')) / p.width, kh = (m.height * fit * v('scaleY')) / p.height; let x = (a.rect.x - 0.5 - v('x')) / kw + 0.5, y = (a.rect.y - 0.5 - v('y')) / kh + 0.5; const w = a.rect.w / kw, hh = a.rect.h / kh; if (c.flipH) x = 1 - x - w; if (c.flipV) y = 1 - y - hh;
  if (x > 1 || y > 1 || x + w < 0 || y + hh < 0) throw new Error('The box is outside the clip picture'); const X = Math.max(0, x), Y = Math.max(0, y), made = await host.call('media:process', { kind: 'erase', file: m.path, ...(m.kind === 'video' && range), box: { x: X, y: Y, w: Math.min(1, x + w) - X, h: Math.min(1, y + hh) - Y } });
  return swap(app, c, m, made, 'area erased');
});
def('track_subject', 'Follow something in the picture. Give a box around it at the clip\'s first tracked moment. With followClipId that clip (text, sticker, blur box) moves with it. Without, the camera keeps the subject centred at the given zoom.', { clipId, rect: { type: 'object', properties: { x: N('left', 0, 1), y: N('top', 0, 1), w: N('width', 0.01, 1), h: N('height', 0.01, 1) }, required: ['x', 'y', 'w', 'h'], additionalProperties: false }, start: N('timeline seconds to begin', 0), end: N('timeline seconds to stop', 0), followClipId: S('clip that should follow the subject'), zoom: N('camera zoom when no followClipId', 1, 6) }, ['clipId', 'rect'], async (a, app) => {
  const { c, m } = mediaClip(app, a.clipId), p = app.project; if (m.kind !== 'video') throw new Error('That is not a video clip');
  if (c.keyframes.x || c.keyframes.y || c.keyframes.scale || valueAt(c, 'rotation', 0)) throw new Error('Remove the position, size or rotation animation from the clip before tracking');
  const t0 = Math.max(c.start, a.start ?? c.start), t1 = Math.min(endOf(c), a.end ?? endOf(c), t0 + 180), W = 320, H = Math.max(2, Math.round((320 * m.height) / m.width / 2) * 2), fps = Math.min(p.fps, 15), sc = c.props.scale ?? 1, ox = c.props.x ?? 0, oy = c.props.y ?? 0, fit = Math.min(p.width / m.width, p.height / m.height) * sc, kw = (m.width * fit) / p.width, kh = (m.height * fit) / p.height;
  const toSrc = (x, y) => [(x - 0.5 - ox) / kw + 0.5, (y - 0.5 - oy) / kh + 0.5], [cx, cy] = toSrc(a.rect.x + a.rect.w / 2, a.rect.y + a.rect.h / 2); let hw = Math.max(4, Math.min(40, ((a.rect.w / kw) * W) / 2)), hh = Math.max(4, Math.min(40, ((a.rect.h / kh) * H) / 2)); hw = Math.round(hw); hh = Math.round(hh);
  let x = Math.round(cx * W), y = Math.round(cy * H), tpl = null, lost = 0, vx = 0, vy = 0; const path = [], total = Math.floor((t1 - t0) * fps);
  if (x < 0 || y < 0 || x >= W || y >= H) throw new Error('The box is outside the clip picture');
  const id = await host.call('dec:open', { file: m.path, start: c.in + (t0 - c.start) * c.speed, speed: c.speed, fps, width: W, height: H, duration: t1 - t0 });
  const grab = (g, X, Y) => { const o = new Float32Array((2 * hw + 1) * (2 * hh + 1)); let i = 0; for (let j = -hh; j <= hh; j++) for (let k = -hw; k <= hw; k++) o[i++] = g[Math.min(H - 1, Math.max(0, Y + j)) * W + Math.min(W - 1, Math.max(0, X + k))]; return o; };
  // Similarity from -1 to 1 that ignores overall brightness changes.
  const score = (g, X, Y, step) => { let n = 0, sa = 0, sb = 0, aa = 0, bb = 0, ab = 0; const w = 2 * hw + 1; for (let j = -hh; j <= hh; j += step) for (let k = -hw; k <= hw; k += step) { const u = tpl[(j + hh) * w + k + hw], v = g[Math.min(H - 1, Math.max(0, Y + j)) * W + Math.min(W - 1, Math.max(0, X + k))]; n++; sa += u; sb += v; aa += u * u; bb += v * v; ab += u * v; } return (ab - (sa * sb) / n) / Math.sqrt(Math.max(1e-6, (aa - (sa * sa) / n) * (bb - (sb * sb) / n))); };
  try {
    for (let f = 0; f < total; f++) {
      const d = await host.call('dec:read', id); if (!d) break;
      const g = new Float32Array(W * H); for (let i = 0; i < g.length; i++) g[i] = 0.3 * d[i * 4] + 0.59 * d[i * 4 + 1] + 0.11 * d[i * 4 + 2];
      if (!tpl) tpl = grab(g, x, y);
      else {
        const px = Math.round(x + vx), py = Math.round(y + vy), R = lost ? 48 : 24; let best = -2, bx = px, by = py;
        for (let j = -R; j <= R; j += 4) for (let k = -R; k <= R; k += 4) { const s = score(g, px + k, py + j, 3); if (s > best) { best = s; bx = px + k; by = py + j; } }
        const ax = bx, ay = by; best = -2; for (let j = -4; j <= 4; j++) for (let k = -4; k <= 4; k++) { const s = score(g, ax + k, ay + j, 1); if (s > best) { best = s; bx = ax + k; by = ay + j; } }
        if (best > 0.55) { vx = (vx + bx - x) / 2; vy = (vy + by - y) / 2; x = bx; y = by; lost = 0; if (best > 0.7) { const now = grab(g, x, y); for (let i = 0; i < tpl.length; i++) tpl[i] = tpl[i] * 0.93 + now[i] * 0.07; } } else { vx = vy = 0; if (++lost > fps * 2) break; }
      }
      if (!lost) path.push({ t: t0 + f / fps, x: x / W, y: y / H });
    }
  } finally { host.call('dec:close', id); }
  if (path.length < 2) throw new Error('The subject could not be followed. Try a box with more detail in it.');
  const smooth = path.map((q, i) => { const s = path.slice(Math.max(0, i - 2), i + 3); return { t: q.t, x: s.reduce((z, e) => z + e.x, 0) / s.length, y: s.reduce((z, e) => z + e.y, 0) / s.length }; });
  app.group(() => {
    if (a.followClipId) {
      const f = find(app.project.clips, a.followClipId, 'Clip'), [sx, sy] = [smooth[0].x, smooth[0].y], fx = f.props.x ?? 0, fy = f.props.y ?? 0, keys = smooth.filter((q) => q.t >= f.start && q.t <= endOf(f));
      if (keys.length < 2) throw new Error('The following clip is not on screen while the subject is tracked');
      app.exec('set_keyframes', { clipId: f.id, prop: 'x', keyframes: keys.map((q) => ({ t: q.t - f.start, v: fx + (q.x - sx) * kw, ease: 'linear' })) }); app.exec('set_keyframes', { clipId: f.id, prop: 'y', keyframes: keys.map((q) => ({ t: q.t - f.start, v: fy + (q.y - sy) * kh, ease: 'linear' })) });
    } else {
      const z = sc * (a.zoom ?? 1.6), kx = (kw / sc) * z, ky = (kh / sc) * z, lim = (v, k) => { const e = Math.max(0, (k - 1) / 2); return Math.min(e, Math.max(-e, v)); };
      app.exec('set_clip', { clipIds: [c.id], props: { scale: z } });
      app.exec('set_keyframes', { clipId: c.id, prop: 'x', keyframes: smooth.map((q) => ({ t: q.t - c.start, v: lim((0.5 - q.x) * kx, kx), ease: 'linear' })) }); app.exec('set_keyframes', { clipId: c.id, prop: 'y', keyframes: smooth.map((q) => ({ t: q.t - c.start, v: lim((0.5 - q.y) * ky, ky), ease: 'linear' })) });
    }
  });
  return { trackedSeconds: r3(path[path.length - 1].t - path[0].t), stoppedEarly: path[path.length - 1].t < t1 - 0.3, end: { x: r3((smooth.at(-1).x - 0.5) * kw + 0.5 + ox), y: r3((smooth.at(-1).y - 0.5) * kh + 0.5 + oy) } };
});
def('fill_frame', 'Scale clips so they cover the whole frame with no bars. Use after changing the aspect ratio.', { clipIds: { type: 'array', items: clipId } }, ['clipIds'], (a, app) => app.group(() => {
  for (const id of a.clipIds) { const p = app.project, c = find(p.clips, id, 'Clip'), m = p.media.find((x) => x.id === c.mediaId); if (!m?.width) throw new Error(`${id} has no picture`); app.exec('set_clip', { clipIds: [id], props: { scale: r3(Math.max(p.width / m.width, p.height / m.height) / Math.min(p.width / m.width, p.height / m.height)) } }); }
  return { ok: true };
}));
def('export_video', 'Save the finished video. It goes into Videos\\VideoScrive unless a folder is given, and never replaces a file. Only when the user asks to export.', { format: S('file type', { enum: ['mp4_h264', 'mp4_h265', 'mp4_av1', 'webm', 'mov_prores', 'gif', 'mp3', 'wav'] }), quality: S('quality', { enum: ['draft', 'good', 'best'] }), height: N('picture height, for example 1080', 144, 4320), fps: N('frames a second; the project rate if left out', 1, 120), folder: S('full path of an existing folder to save in'), name: S('file name without its ending; the project name if left out'), start: N('first second to export', 0), end: N('last second to export', 0) }, [], async (a, app) => {
  const format = a.format || 'mp4_h264', out = await host.call('export:autoname', { name: a.name || app.project.name, format, folder: a.folder });
  return { saved: await app.busy('Exporting', (progress, job) => exportVideo(a.start != null || a.end != null ? onlyRange(app.project, { start: a.start ?? 0, end: a.end ?? projectDuration(app.project) }) : app.project, { format, quality: a.quality || 'good', height: a.height, fps: a.fps && Math.round(a.fps), out, hardware: true }, progress, job)) };
});

export const ALL_TOOLS = [...Object.values(HOST), ...Object.values(COMMANDS).filter((c) => !c.hidden)];
export async function callTool(app, name, args) {
  const h = HOST[name];
  if (h) { HOST._app = app; validate(h.schema, args); return h.run(args, app); }
  if (COMMANDS[name]?.hidden) throw new Error(`Unknown tool "${name}"`);
  return app.exec(name, args);
}
Object.defineProperty(HOST, '_app', { enumerable: false, writable: true, value: null });
export { PROPS };
