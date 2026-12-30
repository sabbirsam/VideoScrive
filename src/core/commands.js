// Every editing tool lives here once. Buttons, shortcuts and the AI all call the same commands.
import { PROPS, BLENDS, EASES, VOICES, CHARACTERS, SOUND_CHANNELS, MASKS, SHAPES, TEXT_ANIMS, TEXT_DEFAULT, TEXT_TEMPLATES, MIN, uid, quant, endOf, clipsOn, find, newClip, valueAt, fitStart, previousClip, nextClip, emptyColumns, projectDuration } from './model.js';
import { HUES, ZONES, WHEELS, CHANNELS, HUE_CURVES, SECTIONS } from './grade.js';
import { ENTRANCES, LOOP_NAMES, MOVE_IN, BOUNCY, LOOPS, CAMERA, RAMPS } from './moves.js';
import { effectById, transitionById, LOOKS, EFFECTS, TRANSITIONS } from './effects.js';
import { EQ_PRESETS } from './audio.js';

const str = (description, extra) => ({ type: 'string', description, ...extra });
const num = (description, minimum, maximum) => ({ type: 'number', description, ...(minimum != null && { minimum }), ...(maximum != null && { maximum }) });
const bool = (description) => ({ type: 'boolean', description });
const list = (items, description) => ({ type: 'array', items, description });
const obj = (properties, required = [], description) => ({ type: 'object', properties, required, additionalProperties: false, ...(description && { description }) });
const clipId = str('clip id, for example c7');

export const PROP_SCHEMA = obj(Object.fromEntries(Object.entries(PROPS).map(([k, [, a, b, d]]) => [k, num(d, a, b)])));
const TEXT_SCHEMA = {
  content: str('the words shown; use \\n for a new line'), font: str('installed font name'), size: num('pixels at 1080p', 6, 800), color: str('#rrggbb'), bold: bool('bold'), italic: bool('italic'),
  align: str('alignment', { enum: ['left', 'center', 'right'] }), stroke: str('outline colour'), strokeWidth: num('outline width', 0, 60), shadow: num('shadow strength', 0, 1), background: str('box colour #rrggbbaa, empty for none'),
  padding: num('box padding', 0, 200), radius: num('box corner radius', 0, 200), depth: num('3D thickness of the letters', 0, 80), depthColor: str('colour of the 3D sides'), letterSpacing: num('letter spacing', -20, 100), lineHeight: num('line height', 0.6, 4), highlight: str('karaoke highlight colour'),
  animIn: str('entrance animation', { enum: TEXT_ANIMS }), animOut: str('exit animation', { enum: TEXT_ANIMS }), animDuration: num('animation seconds', 0.05, 10),
};

export function validate(schema, v, path = 'input') {
  if (schema.enum && !schema.enum.includes(v)) throw new Error(`${path} must be one of: ${schema.enum.join(', ')}`);
  const t = schema.type;
  if (t === 'number') {
    if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error(`${path} must be a number`);
    if (schema.minimum != null && v < schema.minimum) throw new Error(`${path} must be at least ${schema.minimum}`);
    if (schema.maximum != null && v > schema.maximum) throw new Error(`${path} must be at most ${schema.maximum}`);
  } else if (t === 'string') { if (typeof v !== 'string') throw new Error(`${path} must be text`); }
  else if (t === 'boolean') { if (typeof v !== 'boolean') throw new Error(`${path} must be true or false`); }
  else if (t === 'array') { if (!Array.isArray(v)) throw new Error(`${path} must be a list`); v.forEach((x, i) => validate(schema.items, x, `${path}[${i}]`)); }
  else if (t === 'object') {
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error(`${path} must be an object`);
    for (const r of schema.required || []) if (v[r] === undefined) throw new Error(`${path}.${r} is required`);
    for (const k of Object.keys(v)) {
      const s = schema.properties?.[k] || (typeof schema.additionalProperties === 'object' ? schema.additionalProperties : null);
      if (s) validate(s, v[k], `${path}.${k}`);
      else if (schema.additionalProperties === false) throw new Error(`${path}.${k} is not a known option`);
    }
  }
}

export const COMMANDS = {};
const def = (name, description, properties, required, run) => { COMMANDS[name] = { name, description, schema: obj(properties, required), run }; };

const track = (p, id) => find(p.tracks, id, 'Track');
const clip = (p, id) => {
  const c = find(p.clips, id, 'Clip');
  if (track(p, c.trackId).locked) throw new Error(`Track ${c.trackId} is locked`);
  return c;
};
const brief = (c) => ({ id: c.id, trackId: c.trackId, start: +c.start.toFixed(3), duration: +c.duration.toFixed(3) });
// Length of what is behind a clip: its file, or the clips inside a compound. Infinity for pictures and text.
const sourceLength = (p, c) => { if (c.type === 'compound') return c.inner.duration; const m = c.mediaId && p.media.find((x) => x.id === c.mediaId); return m && m.kind !== 'image' ? m.duration : Infinity; };
const mediaRoom = (p, c) => (sourceLength(p, c) - c.in) / c.speed;

function pickTrack(p, type, start, dur, wanted) {
  if (wanted) {
    const t = track(p, wanted);
    if (t.locked) throw new Error(`Track ${wanted} is locked`);
    if (t.type !== type) throw new Error(`Track ${wanted} holds ${t.type} clips, not ${type}`);
    return t;
  }
  // A picture, title or shape goes above everything that shows at that time, so nothing covers it. When no track is free there, a new one is made on top.
  const list = p.tracks.filter((t) => t.type === type), low = type === 'video' ? 1 + Math.max(-1, ...p.clips.filter((c) => c.start < start + dur - 1e-4 && endOf(c) > start + 1e-4).map((c) => list.findIndex((t) => t.id === c.trackId))) : 0;
  return list.slice(low).find((t) => !t.locked && p.clips.every((c) => c.trackId !== t.id || start + dur <= c.start + 1e-4 || start >= endOf(c) - 1e-4)) || addTrack(p, type);
}
function addTrack(p, type) {
  const n = p.tracks.filter((t) => t.type === type).length + 1;
  const t = { id: uid(p, 't'), type, name: (type === 'video' ? 'V' : 'A') + n, muted: false, hidden: false, locked: false };
  const last = p.tracks.map((x) => x.type).lastIndexOf(type);
  p.tracks.splice(last + 1, 0, t);
  return t;
}
function sliceKeys(c, from, to) {
  const out = {};
  for (const [k, keys] of Object.entries(c.keyframes)) {
    const inside = keys.filter((f) => f.t > from + 1e-4 && f.t < to - 1e-4).map((f) => ({ ...f, t: f.t - from }));
    const easing = [...keys].reverse().find((f) => f.t <= from + 1e-4)?.ease || 'linear';
    out[k] = [{ t: 0, v: valueAt(c, k, from), ease: easing }, ...inside, { t: to - from, v: valueAt(c, k, to), ease: 'linear' }];
  }
  return out;
}
export function splitAt(p, c, t) {
  t = quant(p, t);
  const off = t - c.start;
  if (off < MIN - 1e-6 || off > c.duration - MIN + 1e-6) return null;
  const b = structuredClone(c);
  b.id = uid(p, 'c'); b.start = t; b.duration = c.duration - off; b.in = c.in + off * c.speed; b.fadeIn = 0; delete b.transition;
  b.keyframes = sliceKeys(c, off, c.duration);
  c.keyframes = sliceKeys(c, 0, off);
  // Animated effect settings are cut at the same place, keeping their value at the cut.
  const at = (ks, x) => { if (x <= ks[0].t) return ks[0].v; for (let i = 1; i < ks.length; i++) if (x <= ks[i].t) { const u = ks[i - 1], w = ks[i]; return u.v + (w.v - u.v) * ((x - u.t) / Math.max(1e-6, w.t - u.t)); } return ks[ks.length - 1].v; };
  c.effects.forEach((e, i) => { const f = b.effects[i]; for (const [k, ks] of Object.entries(e.keys || {})) { if (!ks.length) continue; const v = at(ks, off); f.keys[k] = [{ t: 0, v }, ...ks.filter((q) => q.t > off).map((q) => ({ t: q.t - off, v: q.v }))]; e.keys[k] = [...ks.filter((q) => q.t < off), { t: off, v }]; } });
  if (c.text?.words) {
    b.text.words = c.text.words.filter((w) => w.start >= off).map((w) => ({ ...w, start: w.start - off, end: w.end - off }));
    c.text.words = c.text.words.filter((w) => w.start < off);
  }
  c.duration = off; c.fadeOut = 0; delete c.transitionOut;
  p.clips.push(b);
  return b;
}
function rippleDelete(p, ranges) {
  const merged = [];
  for (const r of ranges.map((r) => ({ start: quant(p, r.start), end: quant(p, r.end) })).filter((r) => r.end > r.start).sort((a, b) => a.start - b.start)) {
    const l = merged[merged.length - 1];
    if (l && r.start <= l.end) l.end = Math.max(l.end, r.end); else merged.push(r);
  }
  const locked = new Set(p.tracks.filter((t) => t.locked).map((t) => t.id));
  for (const r of merged.reverse()) {
    for (const edge of [r.start, r.end]) for (const c of [...p.clips]) if (!locked.has(c.trackId) && c.start < edge && endOf(c) > edge) splitAt(p, c, edge);
    p.clips = p.clips.filter((c) => locked.has(c.trackId) || c.start < r.start - 1e-4 || endOf(c) > r.end + 1e-4);
    const d = r.end - r.start;
    for (const c of p.clips) if (!locked.has(c.trackId) && c.start >= r.end - 1e-4) c.start = quant(p, c.start - d);
    for (const m of p.markers) if (m.time >= r.end) m.time -= d;
  }
  return merged.reduce((s, r) => s + r.end - r.start, 0);
}

// ---- Project and tracks
// Names the tools accept. Kept as one array each and refilled in place, so effects, filters and title styles from packs work at once.
export const EFFECT_IDS = EFFECTS.map((e) => e.id), LOOK_IDS = Object.keys(LOOKS), TITLE_IDS = Object.keys(TEXT_TEMPLATES);
export function refreshNames() { for (const [a, b] of [[EFFECT_IDS, EFFECTS.map((e) => e.id)], [LOOK_IDS, Object.keys(LOOKS)], [TITLE_IDS, Object.keys(TEXT_TEMPLATES)]]) { a.length = 0; a.push(...b); } }
def('update_project', 'Change the project name, frame size, frame rate or background colour. Use 1920x1080 for 16:9, 1080x1920 for 9:16, 1080x1080 for 1:1.', { name: str('project name'), width: num('pixels', 16, 7680), height: num('pixels', 16, 7680), fps: num('frames per second', 1, 120), background: str('#rrggbb') }, [], (p, a) => {
  for (const k of ['width', 'height']) if (a[k]) a[k] = Math.round(a[k] / 2) * 2;
  Object.assign(p, a); return { width: p.width, height: p.height, fps: p.fps };
});
def('add_track', 'Add an empty track. Later video tracks draw on top of earlier ones.', { type: str('track type', { enum: ['video', 'audio'] }) }, ['type'], (p, a) => ({ trackId: addTrack(p, a.type).id }));
def('update_track', 'Rename, mute, hide or lock a track.', { trackId: str('track id'), name: str('name'), muted: bool('silence it'), hidden: bool('hide its picture'), locked: bool('protect it from edits'), effectsOff: bool('ignore all effects on this track'), volume: num('volume of the whole track', 0, 4), pan: num('left to right balance of the whole track', -1, 1), height: num('height in the timeline, 1 = normal', 0.6, 3) }, ['trackId'], (p, { trackId, ...rest }) => { Object.assign(track(p, trackId), rest); return { ok: true }; });
def('remove_track', 'Delete a track and every clip on it.', { trackId: str('track id') }, ['trackId'], (p, a) => {
  const t = track(p, a.trackId);
  if (t.locked) throw new Error('That track is locked');
  p.tracks = p.tracks.filter((x) => x !== t); p.clips = p.clips.filter((c) => c.trackId !== t.id); return { ok: true };
});

// ---- Adding things
def('add_clip', 'Place imported media on the timeline. Leave out start to append it after the last clip on the track.', { mediaId: str('media id, for example m3'), trackId: str('track id; chosen for you if left out'), start: num('timeline seconds', 0), in: num('start point inside the source, seconds', 0), duration: num('seconds on the timeline', MIN), insert: bool('push later clips on that track to the right to make room') }, ['mediaId'], (p, a) => {
  const m = find(p.media, a.mediaId, 'Media');
  const type = m.kind === 'audio' ? 'audio' : 'video';
  const from = a.in || 0;
  if (m.kind !== 'image' && from >= m.duration) throw new Error(`in is past the end of the source (${m.duration}s)`);
  const dur = Math.max(MIN, quant(p, Math.min(a.duration ?? (m.kind === 'image' ? 5 : m.duration - from), m.kind === 'image' ? Infinity : m.duration - from)));
  const t = a.start == null && !a.trackId ? p.tracks.find((x) => x.type === type && !x.locked) || addTrack(p, type) : pickTrack(p, type, a.start ?? 0, dur, a.trackId);
  let start = quant(p, a.start ?? clipsOn(p, t.id).reduce((e, c) => Math.max(e, endOf(c)), 0));
  if (a.insert) {
    const hit = clipsOn(p, t.id).find((c) => c.start < start && endOf(c) > start);
    if (hit) splitAt(p, hit, start);
    for (const c of clipsOn(p, t.id)) if (c.start >= start - 1e-4) c.start += dur;
  } else start = fitStart(p, t.id, start, dur);
  const c = newClip(p, { trackId: t.id, mediaId: m.id, start, duration: dur, in: from });
  p.clips.push(c); return brief(c);
});
def('add_text', 'Add a title or text layer.', { ...TEXT_SCHEMA, start: num('timeline seconds', 0), duration: num('seconds', MIN), template: str('style preset', { enum: TITLE_IDS }), x: num('horizontal offset, 0 = centre', -1, 1), y: num('vertical offset, 0 = centre, 0.35 = lower area', -1, 1), trackId: str('video track id') }, ['content', 'start'], (p, { start, duration = 4, template, x = 0, y = 0, trackId, ...text }) => {
  const t = pickTrack(p, 'video', start, duration, trackId);
  const c = newClip(p, { type: 'text', trackId: t.id, start: fitStart(p, t.id, start, duration), duration: quant(p, duration), text: { ...TEXT_DEFAULT, ...TEXT_TEMPLATES[template], ...text }, props: { x, y } });
  p.clips.push(c); return brief(c);
});
def('add_shape', 'Add a drawn shape, callout or emoji sticker. For an emoji set emoji instead of shape.', { shape: str('shape', { enum: SHAPES }), emoji: str('an emoji used as a sticker'), color: str('#rrggbb'), filled: bool('filled or outline only'), start: num('timeline seconds', 0), duration: num('seconds', MIN), x: num('offset from centre', -1, 1), y: num('offset from centre', -1, 1), w: num('width as part of the frame', 0.01, 1), h: num('height as part of the frame', 0.01, 1), trackId: str('video track id') }, ['start'], (p, { start, duration = 4, x = 0, y = 0, trackId, ...s }) => {
  const t = pickTrack(p, 'video', start, duration, trackId);
  const c = newClip(p, { type: 'shape', trackId: t.id, start: fitStart(p, t.id, start, duration), duration: quant(p, duration), shape: { shape: 'rect', color: '#ffb020', filled: true, w: 0.25, h: 0.25, ...s }, props: { x, y } });
  p.clips.push(c); return brief(c);
});
def('add_adjustment', 'Add an adjustment layer. Effects and colour set on it change every track below it for its length.', { start: num('timeline seconds', 0), duration: num('seconds', MIN) }, ['start', 'duration'], (p, a) => {
  const top = [...p.tracks].reverse().find((t) => t.type === 'video' && !t.locked && fitStart(p, t.id, a.start, a.duration) === quant(p, a.start));
  const above = top && !p.clips.some((c) => p.tracks.findIndex((t) => t.id === c.trackId) > p.tracks.indexOf(top) && track(p, c.trackId).type === 'video' && c.start < a.start + a.duration && endOf(c) > a.start);
  const t = above ? top : addTrack(p, 'video');
  const c = newClip(p, { type: 'adjust', trackId: t.id, start: quant(p, a.start), duration: quant(p, a.duration) });
  p.clips.push(c); return brief(c);
});
def('add_captions', 'Add timed captions as text clips. Give words with their own times to get karaoke highlighting.', { captions: list(obj({ start: num('seconds', 0), end: num('seconds', 0), text: str('caption'), words: list(obj({ start: num('seconds from the caption start', 0), end: num('seconds from the caption start', 0), text: str('word') }, ['start', 'end', 'text'])) }, ['start', 'end', 'text'])), template: str('style preset', { enum: TITLE_IDS }), y: num('vertical offset, 0.38 = near the bottom', -1, 1) }, ['captions'], (p, a) => {
  const items = a.captions.filter((c) => c.end > c.start && c.text.trim()).sort((x, y) => x.start - y.start);
  if (!items.length) throw new Error('No usable captions');
  const t = addTrack(p, 'video'); t.name = 'Captions'; t.captions = true;
  let prev = 0;
  for (const k of items) {
    const start = Math.max(prev, quant(p, k.start)), end = quant(p, k.end);
    if (end - start < MIN) continue;
    p.clips.push(newClip(p, { type: 'text', trackId: t.id, start, duration: end - start, text: { ...TEXT_DEFAULT, ...TEXT_TEMPLATES[a.template || 'subtitle'], content: k.text.trim(), ...(k.words && { words: k.words }) }, props: { x: 0, y: a.y ?? 0.38 } }));
    prev = end;
  }
  return { trackId: t.id, count: clipsOn(p, t.id).length };
});

def('detach_audio', 'Separate the sound of a video clip onto its own audio track so it can be edited alone. The video clip is muted.', { clipId }, ['clipId'], (p, a) => {
  const c = clip(p, a.clipId), m = p.media.find((x) => x.id === c.mediaId);
  if (!m?.hasAudio || track(p, c.trackId).type !== 'video') throw new Error('That clip has no sound to detach');
  const t = pickTrack(p, 'audio', c.start, c.duration);
  const b = newClip(p, { trackId: t.id, mediaId: m.id, start: c.start, duration: c.duration, in: c.in, speed: c.speed, fadeIn: c.fadeIn, fadeOut: c.fadeOut, eq: { ...c.eq }, ...(c.audioStream && { audioStream: c.audioStream }), denoise: c.denoise, voiceEnhance: c.voiceEnhance, ...(c.sound && { sound: { ...c.sound } }), props: { volume: c.props.volume ?? 1 } });
  if (c.keyframes.volume) b.keyframes.volume = structuredClone(c.keyframes.volume);
  c.muted = true; p.clips.push(b); return brief(b);
});
def('add_media', 'Register an imported file.', { media: { type: 'object', additionalProperties: true } }, ['media'], (p, { media }) => {
  const old = p.media.find((m) => m.path === media.path);
  if (old) return { mediaId: old.id };
  const m = { ...media, id: uid(p, 'm') }; p.media.push(m); return { mediaId: m.id };
});
def('replace_media', 'Swap the file behind a clip.', { clipId, mediaId: str('media id'), in: num('source start', 0), speed: num('speed', 0.1, 16) }, ['clipId', 'mediaId'], (p, a) => {
  const c = clip(p, a.clipId), m = find(p.media, a.mediaId, 'Media');
  c.mediaId = m.id; c.in = a.in ?? 0; if (a.speed) c.speed = a.speed;
  c.duration = Math.max(MIN, Math.min(c.duration, mediaRoom(p, c))); return brief(c);
});
for (const n of ['add_media', 'replace_media']) COMMANDS[n].hidden = true;

// ---- Cutting and arranging
def('move_clip', 'Move a clip in time or to another track of the same type. If the spot is taken it lands in the nearest free spot.', { clipId, start: num('new timeline seconds', 0), trackId: str('target track id') }, ['clipId'], (p, a) => {
  const c = clip(p, a.clipId);
  const t = a.trackId ? pickTrack(p, track(p, c.trackId).type, 0, 0, a.trackId) : track(p, c.trackId);
  c.start = fitStart(p, t.id, a.start ?? c.start, c.duration, c.id); c.trackId = t.id; return brief(c);
});
def('trim_clip', 'Set where a clip starts or ends on the timeline, keeping the picture in place. Use ripple to close the gap it leaves.', { clipId, start: num('new timeline start', 0), end: num('new timeline end', 0), ripple: bool('shift later clips on this track') }, ['clipId'], (p, a) => {
  const c = clip(p, a.clipId), others = clipsOn(p, c.trackId).filter((x) => x !== c), oldEnd = endOf(c), oldStart = c.start;
  if (a.start != null) {
    let s = quant(p, a.start);
    if (sourceLength(p, c) !== Infinity) s = Math.max(s, c.start - c.in / c.speed);
    s = Math.min(Math.max(s, ...others.filter((o) => endOf(o) <= c.start + 1e-4).map(endOf), 0), oldEnd - MIN);
    const d = s - c.start;
    for (const keys of Object.values(c.keyframes)) for (const k of keys) k.t -= d;
    c.in = Math.max(0, c.in + d * c.speed); c.start = s; c.duration = oldEnd - s;
  }
  if (a.end != null) {
    const next = a.ripple ? Infinity : Math.min(Infinity, ...others.filter((o) => o.start >= oldEnd - 1e-4).map((o) => o.start));
    c.duration = Math.max(MIN, Math.min(quant(p, a.end) - c.start, next - c.start, mediaRoom(p, c)));
  }
  if (a.ripple) {
    const lead = c.start - oldStart, d = endOf(c) - lead - oldEnd;
    c.start = oldStart;
    for (const o of others) if (o.start >= oldEnd - 1e-4) o.start = Math.max(0, quant(p, o.start + d));
  }
  return brief(c);
});
def('split_clip', 'Cut a clip in two at a timeline time. Leave out clipId to cut every clip under that time.', { time: num('timeline seconds', 0), clipId, clipIds: list(str('clip id'), 'cut only these clips') }, ['time'], (p, a) => {
  const pool = a.clipIds?.length ? a.clipIds.map((id) => clip(p, id)) : a.clipId ? [clip(p, a.clipId)] : p.clips.filter((c) => !track(p, c.trackId).locked && c.start < a.time && endOf(c) > a.time);
  const made = pool.map((c) => splitAt(p, c, a.time)).filter(Boolean);
  if (!made.length) throw new Error('No clip can be split at that time');
  // Linked clips stay linked on each side of the cut, but the two sides come apart, so one part can be deleted alone.
  for (const g of new Set(made.map((c) => c.group).filter(Boolean))) {
    const all = p.clips.filter((c) => c.group === g), at = made.find((c) => c.group === g).start, right = all.filter((c) => c.start >= at - 1e-4);
    if (all.every((c) => c.start >= at - 1e-4 || endOf(c) <= at + 1e-4)) { const n = uid(p, 'g'); for (const c of right) c.group = n; }
  }
  return { newClips: made.map(brief) };
});
// Closes the hole left by deleted clips. When nothing else uses that time, everything after it moves together, so titles and music stay in step.
// When another track still has a part there, only the tracks that lost something move. Something that lay over a running video leaves its hole.
function closeAfter(p, gone) {
  const cols = [], locked = new Set(p.tracks.filter((t) => t.locked).map((t) => t.id)), video = new Set(p.tracks.filter((t) => t.type === 'video').map((t) => t.id));
  for (const c of [...gone].sort((x, y) => x.start - y.start)) { const l = cols.at(-1); if (l && c.start <= l.end + 1e-3) { l.end = Math.max(l.end, endOf(c)); l.gone.push(c); } else cols.push({ start: c.start, end: endOf(c), gone: [c] }); }
  for (const { start: s, end: e, gone: g } of cols.reverse()) {
    const over = p.clips.filter((c) => c.start < e - 1e-3 && endOf(c) > s + 1e-3), across = over.filter((c) => c.start < s - 1e-3 && endOf(c) > e + 1e-3), partly = over.length > across.length;
    if (across.some((c) => video.has(c.trackId)) || (over.length && !g.some((c) => ['media', 'compound'].includes(c.type)))) continue;
    const own = new Set(g.map((c) => c.trackId)), stay = new Set(across.map((c) => c.trackId));
    for (const c of p.clips) if (c.start >= e - 1e-3 && !locked.has(c.trackId) && (partly ? own.has(c.trackId) : !stay.has(c.trackId))) c.start = Math.max(0, quant(p, c.start - (e - s)));
    if (!partly) for (const m of p.markers) if (m.time >= e) m.time -= e - s;
  }
}
def('delete_clips', 'Delete clips. With ripple, later clips on the same track move left to close the gap. With magnet, everything after the gap moves left together, on every track, when nothing else plays there.', { clipIds: list(str('clip id')), ripple: bool('close the gap on that track'), magnet: bool('close the gap on all tracks, keeping them in step') }, ['clipIds'], (p, a) => {
  if (a.magnet) { const gone = [...new Set(a.clipIds)].map((id) => clip(p, id)); p.clips = p.clips.filter((c) => !gone.includes(c)); closeAfter(p, gone); return { deleted: gone.length }; }
  for (const id of a.clipIds) {
    const c = clip(p, id);
    p.clips = p.clips.filter((x) => x !== c);
    if (a.ripple) for (const o of clipsOn(p, c.trackId)) if (o.start >= endOf(c) - 1e-4) o.start = quant(p, o.start - c.duration);
  }
  return { deleted: a.clipIds.length };
});
def('delete_ranges', 'Cut whole time ranges out of every unlocked track and close the gaps. Best for removing silences, mistakes or filler words.', { ranges: list(obj({ start: num('seconds', 0), end: num('seconds', 0) }, ['start', 'end'])) }, ['ranges'], (p, a) => ({ removedSeconds: +rippleDelete(p, a.ranges).toFixed(3), newDuration: +projectDuration(p).toFixed(3) }));
def('open_gap', 'Move everything that starts at or after a time to the right, on every unlocked track.', { time: num('timeline seconds', 0), duration: num('seconds', 0) }, ['time', 'duration'], (p, a) => {
  const locked = new Set(p.tracks.filter((t) => t.locked).map((t) => t.id)); for (const c of p.clips) if (!locked.has(c.trackId) && c.start >= a.time - 1e-3) c.start = quant(p, c.start + a.duration); for (const m of p.markers) if (m.time >= a.time) m.time += a.duration; return { ok: true };
});
COMMANDS.open_gap.hidden = true;
def('close_gaps', 'Remove the empty gaps between clips on a track. Without a track, remove the stretches where every track is empty.', { trackId: str('track id') }, [], (p, a) => {
  if (!a.trackId) { const l = emptyColumns(p), locked = new Set(p.tracks.filter((t) => t.locked).map((t) => t.id)); for (const g of l.reverse()) { for (const c of p.clips) if (!locked.has(c.trackId) && c.start >= g.end - 1e-3) c.start = Math.max(0, quant(p, c.start - (g.end - g.start))); for (const m of p.markers) if (m.time >= g.end) m.time -= g.end - g.start; } return { closed: l.length }; }
  if (track(p, a.trackId).locked) throw new Error('That track is locked'); let t = 0; for (const c of clipsOn(p, a.trackId)) { c.start = quant(p, t); t = endOf(c); } return { trackEnd: t }; });
def('duplicate_clip', 'Copy a clip. The copy goes right after the original unless start is given.', { clipId, start: num('timeline seconds', 0) }, ['clipId'], (p, a) => {
  const c = clip(p, a.clipId), b = structuredClone(c);
  b.id = uid(p, 'c'); delete b.transition; delete b.group; b.start = fitStart(p, c.trackId, a.start ?? endOf(c), c.duration); p.clips.push(b); return brief(b);
});
def('paste_clips', 'Paste copied clips.', { clips: list({ type: 'object' }), time: num('timeline seconds', 0) }, ['clips', 'time'], (p, a) => {
  const t0 = Math.min(...a.clips.map((c) => c.start)), made = [], groups = new Map();
  for (const src of a.clips) {
    const b = structuredClone(src), home = p.tracks.find((t) => t.id === b.trackId), type = home?.type || (b.type === 'media' && p.media.find((m) => m.id === b.mediaId)?.kind === 'audio' ? 'audio' : 'video'), at = quant(p, a.time + b.start - t0);
    if (b.mediaId && !p.media.some((m) => m.id === b.mediaId)) throw new Error('The copied clip uses media that is not in this project');
    const free = home && !home.locked && fitStart(p, home.id, at, b.duration) === at; b.trackId = free ? home.id : pickTrack(p, type, at, b.duration).id;
    if (b.group) { if (!groups.has(b.group)) groups.set(b.group, uid(p, 'g')); b.group = groups.get(b.group); }
    b.id = uid(p, 'c'); delete b.transition; b.start = at; p.clips.push(b); made.push(b.id);
  }
  return { clipIds: made };
});
COMMANDS.paste_clips.hidden = true;
def('group_clips', 'Tie clips together so they are selected and moved as one. With off, untie them.', { clipIds: list(str('clip id')), off: bool('untie') }, ['clipIds'], (p, a) => { const g = uid(p, 'g'); for (const id of a.clipIds) { const c = clip(p, id); if (a.off) delete c.group; else c.group = g; } return { group: a.off ? null : g }; });
def('make_compound', 'Combine clips into one compound clip that can be moved, trimmed, sped up and given effects as a whole.', { clipIds: list(str('clip id')) }, ['clipIds'], (p, a) => {
  const picks = [...new Set(a.clipIds)].map((id) => clip(p, id)); if (!picks.length) throw new Error('Choose at least one clip');
  const t0 = Math.min(...picks.map((c) => c.start)), t1 = Math.max(...picks.map(endOf)), used = p.tracks.filter((t) => picks.some((c) => c.trackId === t.id)), home = used.find((t) => t.type === 'video') || used[0];
  p.clips = p.clips.filter((c) => !picks.includes(c));
  const spot = fitStart(p, home.id, t0, t1 - t0) === quant(p, t0) ? home : pickTrack(p, home.type, t0, t1 - t0);
  const c = newClip(p, { type: 'compound', trackId: spot.id, start: t0, duration: t1 - t0, inner: { duration: t1 - t0, tracks: used.map((t) => ({ ...t, locked: false })), clips: picks.map((x) => { const y = { ...x, start: x.start - t0 }; delete y.group; return y; }) } });
  p.clips.push(c); return brief(c);
});
def('open_compound', 'Break a compound clip back into the clips inside it. Effects put on the compound itself are lost.', { clipId }, ['clipId'], (p, a) => {
  const c = clip(p, a.clipId); if (c.type !== 'compound') throw new Error('That is not a compound clip');
  // Only this level is opened: compounds inside it stay whole.
  const stop = c.in + c.duration * c.speed, inside = [...c.inner.clips].sort((x, y) => x.start - y.start), made = [], map = new Map(); p.clips = p.clips.filter((x) => x !== c);
  for (const src of inside) {
    const s = Math.max(src.start, c.in), e = Math.min(endOf(src), stop); if (e - s < MIN / 2) continue;
    const i = structuredClone(src), cut = s - i.start; i.id = uid(p, 'c'); i.keyframes = sliceKeys(i, cut, e - i.start); for (const f of Object.values(i.keyframes)) for (const x of f) x.t /= c.speed; for (const [k, f] of Object.entries(i.keyframes)) if (!src.keyframes[k]?.length) delete i.keyframes[k]; else i.keyframes[k] = f;
    i.start = quant(p, c.start + (s - c.in) / c.speed); i.duration = Math.max(MIN, quant(p, (e - s) / c.speed)); i.in += cut * i.speed; i.speed *= c.speed; if (cut) delete i.transition;
    const type = c.inner.tracks.find((t) => t.id === src.trackId).type, want = map.get(src.trackId) || p.tracks.find((t) => t.id === src.trackId && !t.locked)?.id, free = want && fitStart(p, want, i.start, i.duration) === i.start;
    i.trackId = free ? want : pickTrack(p, type, i.start, i.duration).id; map.set(src.trackId, i.trackId); p.clips.push(i); made.push(i.id);
  }
  return { clipIds: made };
});
def('set_lut', 'Give clips a colour lookup table that the user imported. An empty path removes it.', { clipIds: list(str('clip id')), path: str('path of the .cube file'), name: str('name'), amount: num('strength', 0, 1) }, ['clipIds'], (p, a) => { for (const id of a.clipIds) { const c = clip(p, id); if (a.path === '') delete c.lut; else if (a.path) c.lut = { path: a.path, name: a.name || 'LUT', amount: a.amount ?? 1 }; else if (c.lut && a.amount != null) c.lut.amount = a.amount; else throw new Error('Import a LUT first'); } return { ok: true }; });
COMMANDS.set_lut.hidden = true;
def('set_speed', 'Change clip speed. 2 is twice as fast, 0.5 is slow motion. Later clips on the track shift to fit.', { clipId, speed: num('speed', 0.1, 16) }, ['clipId', 'speed'], (p, a) => {
  const c = clip(p, a.clipId), old = endOf(c), k = c.speed / a.speed;
  c.duration = Math.max(MIN, quant(p, c.duration * k)); c.speed = a.speed;
  c.duration = Math.min(c.duration, mediaRoom(p, c));
  for (const keys of Object.values(c.keyframes)) for (const f of keys) f.t *= k;
  for (const o of clipsOn(p, c.trackId)) if (o !== c && o.start >= old - 1e-4) o.start = quant(p, o.start + endOf(c) - old);
  return brief(c);
});

// ---- Look and motion
const BANDS = list(num('dB', -12, 12), 'ten gains in dB for 31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000 Hz');
const checkBands = (b) => { if (b.length !== 10) throw new Error('bands needs ten numbers'); };
def('set_eq', 'Set the 10-band graphic equalizer of clips with sound. Give a preset, or bands: ten gains in dB for 31, 62, 125, 250, 500, 1000, 2000, 4000, 8000 and 16000 Hz. A preset also resets the 3-band bass, mid and treble; bands alone leave them.', { clipIds: list(str('clip id')), preset: str('ready-made setting', { enum: Object.keys(EQ_PRESETS) }), bands: BANDS }, ['clipIds'], (p, a) => {
  if (!a.preset && !a.bands) throw new Error('Give a preset or bands');
  if (a.bands) checkBands(a.bands);
  for (const id of a.clipIds) { const c = clip(p, id); c.eq = { ...(a.preset ? { low: 0, mid: 0, high: 0 } : c.eq), bands: [...(a.bands || EQ_PRESETS[a.preset])] }; }
  return { updated: a.clipIds };
});
def('set_clip', 'Change how a clip looks or sounds. props holds the numeric settings (position, size, crop, colour, volume).', { clipIds: list(str('clip id')), props: PROP_SCHEMA, blend: str('blend mode', { enum: BLENDS }), flipH: bool('mirror left-right'), flipV: bool('mirror top-bottom'), muted: bool('silence its audio'), disabled: bool('switch the whole clip off without deleting it'), curve: bool('round off the path between position keyframes'), fadeIn: num('fade in seconds, picture and sound', 0, 30), fadeOut: num('fade out seconds, picture and sound', 0, 30), eq: obj({ low: num('bass dB', -24, 24), mid: num('mid dB', -24, 24), high: num('treble dB', -24, 24), bands: BANDS }), audioStream: num('which sound track of the file plays, 0 is the first', 0, 63), denoise: bool('reduce background noise'), voiceEnhance: bool('voice clean-up and levelling'), motionBlur: num('blur of moving clips, 0 = off', 0, 1), label: str('name shown on the timeline'), mark: str('colour mark #rrggbb, empty for none'), sound: obj({ channels: str('stereo handling', { enum: SOUND_CHANNELS }), pitch: num('semitones', -12, 12), voice: str('voice filter', { enum: VOICES }), character: str('voice character', { enum: CHARACTERS }), denoise: num('noise reduction strength', 0, 1), clarity: num('voice clarity', 0, 1), dereverb: num('reduce echo and room sound, 0 = off', 0, 1), beauty: num('voice warmth and air', 0, 1), reverb: obj({ path: str('room sound file from list_content, empty to remove'), name: str('room name'), mix: num('how much room sound', 0, 1) }, [], 'room reverb; easier with set_reverb') }) }, ['clipIds'], (p, { clipIds, props, eq, sound, ...rest }) => {
  for (const id of clipIds) {
    const c = clip(p, id);
    for (const [k, v] of Object.entries(props || {})) { c.props[k] = v; if (c.keyframes[k]?.length) { const d = v - c.keyframes[k][0].v; const [, lo, hi] = PROPS[k]; c.keyframes[k].forEach((f) => { f.v = Math.min(hi, Math.max(lo, f.v + d)); }); } }
    if (eq) { if (eq.bands) checkBands(eq.bands); Object.assign(c.eq, eq); }
    if (rest.audioStream != null) { const m = p.media.find((x) => x.id === c.mediaId); if (!Number.isInteger(rest.audioStream) || (m?.audioStreams && rest.audioStream >= Math.max(1, m.audioStreams.length))) throw new Error(`audioStream must be a whole number below ${m?.audioStreams?.length || 1} for ${id}`); }
    if (sound) { c.sound = { ...c.sound, ...sound }; if (c.sound.reverb && !c.sound.reverb.path) delete c.sound.reverb; }
    Object.assign(c, rest);
  }
  return { updated: clipIds };
});
def('set_text', 'Change the words or style of text clips.', { clipIds: list(str('text clip id')), template: str('style preset', { enum: TITLE_IDS }), ...TEXT_SCHEMA }, ['clipIds'], (p, { clipIds, template, ...t }) => {
  for (const id of clipIds) {
    const c = clip(p, id);
    if (c.type !== 'text') throw new Error(`${id} is not a text clip`);
    if (t.content != null && t.content !== c.text.content) delete c.text.words;
    c.text = { ...(template ? { ...TEXT_DEFAULT, content: c.text.content, words: c.text.words, ...TEXT_TEMPLATES[template] } : c.text), ...t };
  }
  return { updated: clipIds };
});
def('set_shape', 'Change a shape or sticker clip.', { clipId, shape: str('shape', { enum: SHAPES }), emoji: str('emoji'), color: str('#rrggbb'), filled: bool('filled'), w: num('width', 0.01, 1), h: num('height', 0.01, 1) }, ['clipId'], (p, { clipId: id, ...s }) => { const c = clip(p, id); if (c.type !== 'shape') throw new Error(`${id} is not a shape`); Object.assign(c.shape, s); return { ok: true }; });
def('set_mask', 'Show only part of a clip through a mask.', { clipId, type: str('mask', { enum: MASKS }), x: num('centre x', 0, 1), y: num('centre y', 0, 1), w: num('width', 0, 2), h: num('height', 0, 2), feather: num('soft edge', 0, 1), invert: bool('swap inside and outside') }, ['clipId', 'type'], (p, { clipId: id, ...m }) => { Object.assign(clip(p, id).mask, m); return { ok: true }; });
def('set_keyframes', 'Animate one property over time. Times are seconds from the clip start. An empty list removes the animation.', { clipId, prop: str('property', { enum: Object.keys(PROPS) }), keyframes: list(obj({ t: num('seconds from the clip start', 0), v: num('value'), ease: str('how it moves to the next keyframe', { enum: EASES }) }, ['t', 'v'])) }, ['clipId', 'prop', 'keyframes'], (p, a) => {
  const c = clip(p, a.clipId), [, lo, hi] = PROPS[a.prop];
  if (!a.keyframes.length) { delete c.keyframes[a.prop]; return { ok: true }; }
  const m = new Map(a.keyframes.map((k) => [quant(p, Math.min(k.t, c.duration)), { t: quant(p, Math.min(k.t, c.duration)), v: Math.min(hi, Math.max(lo, k.v)), ease: k.ease || 'ease' }]));
  c.keyframes[a.prop] = [...m.values()].sort((x, y) => x.t - y.t); return { count: m.size };
});
def('pan_zoom', 'Animate a slow move between two framings (Ken Burns, or zoom to a spot). Focus points are 0..1 across the frame.', { clipId, from: obj({ zoom: num('zoom', 0.1, 10), fx: num('focus x', 0, 1), fy: num('focus y', 0, 1) }, ['zoom']), to: obj({ zoom: num('zoom', 0.1, 10), fx: num('focus x', 0, 1), fy: num('focus y', 0, 1) }, ['zoom']), start: num('seconds from the clip start', 0), end: num('seconds from the clip start', 0) }, ['clipId', 'from', 'to'], (p, a) => {
  const c = clip(p, a.clipId), t0 = a.start ?? 0, t1 = Math.min(a.end ?? c.duration, c.duration);
  if (t1 <= t0) throw new Error('end must be after start');
  const key = (f, k) => (k === 'scale' ? f.zoom : -((k === 'x' ? f.fx : f.fy) ?? 0.5) * f.zoom + 0.5 * f.zoom);
  for (const k of ['scale', 'x', 'y']) c.keyframes[k] = [{ t: t0, v: key(a.from, k), ease: 'ease' }, { t: t1, v: key(a.to, k), ease: 'linear' }];
  return { ok: true };
});
def('animate_clip', 'Give clips a ready-made move for their entrance, their exit, or the whole clip (loop). Combine them freely.', { clipIds: list(str('clip id')), in: str('entrance', { enum: ENTRANCES }), out: str('exit', { enum: ENTRANCES }), loop: str('whole-clip movement', { enum: LOOP_NAMES }), seconds: num('length of the entrance and exit', 0.1, 5) }, ['clipIds'], (p, a) => {
  for (const id of a.clipIds) {
    const c = clip(p, id), d = Math.min(a.seconds ?? 0.7, c.duration / 2), base = (k) => c.props[k] ?? PROPS[k][0], keys = {}, fit = (k, v) => Math.min(PROPS[k][2], Math.max(PROPS[k][1], v));
    const away = (k, [v, how]) => fit(k, how === 'mul' ? base(k) * v : how === 'add' ? base(k) + v : v);
    if (a.loop) { const [k, size, per] = LOOPS[a.loop], amp = k === 'scale' ? size * base('scale') : size, n = Math.min(240, Math.max(2, Math.round(c.duration / per))); keys[k] = Array.from({ length: n + 1 }, (_, i) => ({ t: (c.duration * i) / n, v: fit(k, base(k) + (i % 2 ? amp : ['scale', 'opacity'].includes(k) ? 0 : -amp)), ease: 'ease' })); }
    if (a.in) for (const [k, o] of Object.entries(MOVE_IN[a.in])) keys[k] = [{ t: 0, v: away(k, o), ease: BOUNCY.has(a.in) ? 'bounce' : 'ease_out' }, { t: d, v: base(k), ease: 'linear' }, ...(keys[k] || []).filter((f) => f.t > d)];
    if (a.out) for (const [k, o] of Object.entries(MOVE_IN[a.out])) keys[k] = [...(keys[k] || []).filter((f) => f.t < c.duration - d - 1e-4), { t: c.duration - d, v: base(k), ease: 'ease_in' }, { t: c.duration, v: away(k, o), ease: 'linear' }];
    Object.assign(c.keyframes, keys);
  }
  return { updated: a.clipIds };
});
def('camera_move', 'Give clips a ready-made slow camera move over their whole length.', { clipIds: list(str('clip id')), move: str('move', { enum: Object.keys(CAMERA) }) }, ['clipIds', 'move'], (p, a) => { const [z0, x0, y0, z1, x1, y1] = CAMERA[a.move]; for (const id of a.clipIds) COMMANDS.pan_zoom.run(p, { clipId: id, from: { zoom: z0, fx: x0, fy: y0 }, to: { zoom: z1, fx: x1, fy: y1 } }); return { updated: a.clipIds }; });
def('speed_ramp', 'Change speed smoothly over a clip, with a preset or your own points. The clip is cut into short grouped pieces, each with its own speed.', { clipId, preset: str('preset', { enum: Object.keys(RAMPS) }), points: list(obj({ at: num('part of the clip, 0 = start, 1 = end', 0, 1), speed: num('speed there', 0.1, 8) }, ['at', 'speed'])) }, ['clipId'], (p, a) => {
  const pts = a.points?.length ? [...a.points].sort((x, y) => x.at - y.at).map((q) => [q.at, q.speed]) : RAMPS[a.preset]; if (!pts) throw new Error('Give a preset or points');
  const c = clip(p, a.clipId), at = (u) => { const i = pts.findIndex((q) => q[0] >= u); if (i <= 0) return (pts[i] || pts[pts.length - 1])[1]; const [a0, v0] = pts[i - 1], [a1, v1] = pts[i], t = (u - a0) / (a1 - a0 || 1); return v0 * (v1 / v0) ** (t * t * (3 - 2 * t)); };
  if (c.duration < 0.5) throw new Error('The clip is too short for a speed ramp'); const n = Math.min(16, Math.max(3, Math.floor(c.duration / 0.25))), parts = [c], from = c.start, len = c.duration, g = uid(p, 'g');
  for (let i = 1; i < n; i++) { const b = splitAt(p, parts[parts.length - 1], from + (len * i) / n); if (b) parts.push(b); }
  parts.forEach((x, i) => { x.group = g; COMMANDS.set_speed.run(p, { clipId: x.id, speed: Math.min(16, Math.max(0.1, x.speed * at((i + 0.5) / parts.length))) }); }); return { clipIds: parts.map((x) => x.id), duration: +(endOf(parts[parts.length - 1]) - from).toFixed(3) };
});

// ---- Grading
const pairs = (d) => list(list(num('0 to 1 across, then the value')), d), wheel = obj({ r: num('red', -1, 1), g: num('green', -1, 1), b: num('blue', -1, 1), l: num('lightness', -1, 1) });
const GRADE_SCHEMA = {
  hsl: obj(Object.fromEntries(Object.keys(HUES).map((k) => [k, obj({ h: num('hue shift', -1, 1), s: num('saturation', -1, 1), l: num('lightness', -1, 1) })])), [], 'change one range of colours'),
  curves: obj(Object.fromEntries(CHANNELS.map((k) => [k, pairs(`points [input, output] from 0 to 1 for ${{ y: 'all channels', r: 'red', g: 'green', b: 'blue' }[k]}`)]))), hueCurves: obj(Object.fromEntries(HUE_CURVES.map((k) => [k, pairs(`points [hue 0..1, change -1..1] for ${{ sat: 'saturation', hue: 'hue', lum: 'lightness' }[k]}`)]))),
  wheels: obj(Object.fromEntries(WHEELS.map((k) => [k, wheel])), [], 'colour wheels'), hdr: obj(Object.fromEntries(Object.keys(ZONES).map((k) => [k, num('exposure of this brightness zone', -1, 1)])), [], 'exposure by brightness zone'), reset: list(str('part to reset', { enum: ['hsl', 'curves', 'hueCurves', 'wheels', 'hdr'] })),
};
const mergeGrade = (g = {}, { reset = [], ...a }) => {
  for (const k of reset) delete g[k];
  for (const [part, v] of Object.entries(a)) { g[part] ||= {}; for (const [k, x] of Object.entries(v)) { if (Array.isArray(x)) { if (x.some((q) => q.length !== 2 || q[0] < 0 || q[0] > 1 || Math.abs(q[1]) > 1)) throw new Error(`${part}.${k} needs pairs such as [0.5, 0.6]`); g[part][k] = x; } else g[part][k] = x && typeof x === 'object' ? { ...g[part][k], ...x } : x; } }
  return g;
};
def('set_grade', 'Advanced colour grading of clips: HSL by colour, curves, hue curves, colour wheels and HDR zones. Only the parts given change.', { clipIds: list(str('clip id')), ...GRADE_SCHEMA }, ['clipIds'], (p, { clipIds, ...g }) => { for (const id of clipIds) { const c = clip(p, id); c.grade = mergeGrade(c.grade, structuredClone(g)); } return { updated: clipIds }; });
const LAYER_PROPS = obj(Object.fromEntries([...SECTIONS.color, ...SECTIONS.light].map((k) => [k, num(PROPS[k][3], PROPS[k][1], PROPS[k][2])])));
const LAYER_SCHEMA = { name: str('name'), enabled: bool('on or off'), strength: num('strength', 0, 1), mask: obj({ type: str('area', { enum: MASKS }), x: num('centre x of the frame', 0, 1), y: num('centre y', 0, 1), w: num('width', 0, 2), h: num('height', 0, 2), feather: num('soft edge', 0, 1), invert: bool('swap inside and outside') }), key: obj({ on: bool('only change one colour'), hue: num('that colour, degrees', 0, 360), range: num('how far around it, degrees', 1, 180), soft: num('soft edge', 0, 1), minSat: num('ignore greyer pixels', 0, 1) }), props: LAYER_PROPS, ...GRADE_SCHEMA };
const applyLayer = (l, { mask, key, props, name, enabled, strength, ...g }) => { Object.assign(l, Object.fromEntries(Object.entries({ name, enabled, strength }).filter(([, v]) => v !== undefined))); Object.assign(l.mask, mask); Object.assign(l.key, key); Object.assign(l.props, props); mergeGrade(l.grade, g); };
def('add_grading_layer', 'Add a colour mask layer: a grade that only affects one area, one colour, or both.', { clipId, ...LAYER_SCHEMA }, ['clipId'], (p, { clipId: id, ...a }) => { const c = clip(p, id), l = { id: uid(p, 'l'), name: `Layer ${(c.layers?.length || 0) + 1}`, enabled: true, strength: 1, mask: { type: 'none', x: 0.5, y: 0.5, w: 0.5, h: 0.5, feather: 0.1, invert: false }, key: { on: false, hue: 0, range: 30, soft: 0.5, minSat: 0.1 }, props: {}, grade: {} }; applyLayer(l, structuredClone(a)); (c.layers ||= []).push(l); return { layerId: l.id }; });
def('update_grading_layer', 'Change a colour mask layer.', { clipId, layerId: str('layer id'), ...LAYER_SCHEMA }, ['clipId', 'layerId'], (p, { clipId: id, layerId, ...a }) => { applyLayer(find(clip(p, id).layers || [], layerId, 'Layer'), structuredClone(a)); return { ok: true }; });
def('remove_grading_layer', 'Delete a colour mask layer.', { clipId, layerId: str('layer id') }, ['clipId', 'layerId'], (p, a) => { const c = clip(p, a.clipId); find(c.layers || [], a.layerId, 'Layer'); c.layers = c.layers.filter((l) => l.id !== a.layerId); return { ok: true }; });
def('set_section', 'Switch a group of clip settings off or on without losing them.', { clipIds: list(str('clip id')), section: str('group', { enum: Object.keys(SECTIONS) }), on: bool('on or off') }, ['clipIds', 'section', 'on'], (p, a) => { for (const id of a.clipIds) { const c = clip(p, id); c.off = (c.off || []).filter((k) => k !== a.section); if (!a.on) c.off.push(a.section); if (!c.off.length) delete c.off; } return { ok: true }; });
def('set_track_matte', 'Use the picture on another video track as a stencil for a clip. That track is then not drawn by itself while the clip shows. Leave out trackId to remove it.', { clipId, trackId: str('track with the stencil'), mode: str('what decides visibility', { enum: ['alpha', 'luma'] }), invert: bool('swap shown and hidden') }, ['clipId'], (p, a) => { const c = clip(p, a.clipId); if (!a.trackId) { delete c.matte; return { ok: true }; } const t = track(p, a.trackId); if (t.type !== 'video' || t.id === c.trackId) throw new Error('Choose another video track'); c.matte = { trackId: t.id, mode: a.mode || 'alpha', invert: !!a.invert }; return { ok: true }; });
// What "Copy attributes" carries over, by the names shown in the menu.
export const ATTRIBUTES = { transform: ['x', 'y', 'scale', 'scaleX', 'scaleY', 'rotation', 'anchorX', 'anchorY', 'tiltX', 'tiltY', 'radius', 'cropL', 'cropR', 'cropT', 'cropB', 'shadow', 'shadowSize'], compositing: ['opacity'], color: [...SECTIONS.color, ...SECTIONS.light, ...SECTIONS.adjust], audio: ['volume', 'pan'], effects: [], animation: [] };
const PARTS = { transform: ['flipH', 'flipV', 'mask', 'motionBlur'], compositing: ['blend'], color: ['grade', 'layers', 'lut'], audio: ['eq', 'denoise', 'voiceEnhance', 'sound', 'fadeIn', 'fadeOut'], effects: ['effects'], animation: ['keyframes', 'curve'] };
def('copy_attributes', 'Give clips the same settings as another clip.', { from: str('clip to copy from'), clipIds: list(str('clip id')), what: list(str('group', { enum: Object.keys(ATTRIBUTES) }), 'all groups if left out') }, ['from', 'clipIds'], (p, a) => { const src = structuredClone(find(p.clips, a.from, 'Clip')); for (const id of a.clipIds) { const c = clip(p, id); if (c.id === src.id) continue; for (const g of a.what || Object.keys(ATTRIBUTES)) { for (const k of ATTRIBUTES[g]) if (src.props[k] === undefined) delete c.props[k]; else c.props[k] = src.props[k]; for (const k of PARTS[g]) if (src[k] === undefined) delete c[k]; else c[k] = structuredClone(src[k]); } for (const [k, f] of Object.entries(c.keyframes)) { c.keyframes[k] = f.filter((q) => q.t <= c.duration); if (!c.keyframes[k].length) delete c.keyframes[k]; } for (const e of c.effects) e.id = uid(p, 'e'); c.fadeIn = Math.min(c.fadeIn, c.duration); c.fadeOut = Math.min(c.fadeOut, c.duration); } return { updated: a.clipIds }; });
def('reset_attributes', 'Put clips back to how they were when added.', { clipIds: list(str('clip id')), what: list(str('group', { enum: Object.keys(ATTRIBUTES) }), 'all groups if left out') }, ['clipIds'], (p, a) => { const plain = newClip({ nextId: 0 }, {}); for (const id of a.clipIds) { const c = clip(p, id); for (const g of a.what || Object.keys(ATTRIBUTES)) { for (const k of ATTRIBUTES[g]) { delete c.props[k]; delete c.keyframes[k]; } for (const k of PARTS[g]) if (plain[k] === undefined) delete c[k]; else c[k] = structuredClone(plain[k]); } } return { updated: a.clipIds }; });
def('update_media', 'Rename an imported file in the project, or put it in a folder of the media list.', { mediaIds: list(str('media id')), name: str('name'), folder: str('folder name, empty for none') }, ['mediaIds'], (p, a) => { for (const id of a.mediaIds) { const m = find(p.media, id, 'Media'); if (a.name) m.name = a.name; if (a.folder === '') delete m.folder; else if (a.folder) m.folder = a.folder; } return { ok: true }; });
def('remove_media', 'Take imported files out of the project. Files still used on the timeline are refused. Nothing on disk is deleted.', { mediaIds: list(str('media id')) }, ['mediaIds'], (p, a) => { const deep = (l) => l.some((c) => a.mediaIds.includes(c.mediaId) || (c.inner && deep(c.inner.clips))); if (deep(p.clips)) throw new Error('That file is still used on the timeline'); for (const id of a.mediaIds) find(p.media, id, 'Media'); p.media = p.media.filter((m) => !a.mediaIds.includes(m.id)); return { ok: true }; });
def('apply_look', 'Apply a colour look to clips.', { clipIds: list(str('clip id')), look: str('look', { enum: LOOK_IDS }), strength: num('strength', 0, 1.5) }, ['clipIds', 'look'], (p, a) => {
  const keys = [...SECTIONS.color, ...SECTIONS.light, ...SECTIONS.adjust];
  for (const id of a.clipIds) { const c = clip(p, id); for (const k of keys) { delete c.props[k]; delete c.keyframes[k]; if (LOOKS[a.look][k]) c.props[k] = Math.max(PROPS[k][1], Math.min(PROPS[k][2], LOOKS[a.look][k] * (a.strength ?? 1))); } }
  return { updated: a.clipIds };
});
const params = { type: 'object', additionalProperties: { type: 'number' }, description: 'effect settings by name; see list_effects' };
const cleanParams = (e, given = {}) => {
  for (const k of Object.keys(given)) if (!e.params.some((q) => q.key === k)) throw new Error(`${e.id} has no setting "${k}". It has: ${e.params.map((q) => q.key).join(', ')}`);
  return Object.fromEntries(Object.entries(given).map(([k, v]) => { const q = e.params.find((z) => z.key === k); return [k, Math.min(q.max, Math.max(q.min, v))]; }));
};
def('add_effect', 'Add a visual effect to clips. Effects run in order.', { clipIds: list(str('clip id')), effect: str('effect id', { enum: EFFECT_IDS }), params }, ['clipIds', 'effect'], (p, a) => {
  const e = effectById.get(a.effect), given = cleanParams(e, a.params), ids = [];
  for (const id of a.clipIds) { const f = { id: uid(p, 'e'), type: e.id, enabled: true, params: { ...Object.fromEntries(e.params.map((q) => [q.key, q.def])), ...given } }; clip(p, id).effects.push(f); ids.push(f.id); }
  return { effectIds: ids };
});
def('update_effect', 'Change an effect already on a clip. keys animates settings: for each setting a list of { t: seconds from the clip start, v: value }; an empty list stops animating it.', { clipId, effectId: str('effect instance id'), params, enabled: bool('on or off'), keys: { type: 'object', description: 'setting name to keyframes', additionalProperties: list(obj({ t: num('seconds from the clip start', 0), v: num('value') }, ['t', 'v'])) } }, ['clipId', 'effectId'], (p, a) => {
  const f = find(clip(p, a.clipId).effects, a.effectId, 'Effect'), d = effectById.get(f.type);
  if (a.params) Object.assign(f.params, cleanParams(d, a.params));
  for (const [k, list] of Object.entries(a.keys || {})) {
    const q = d.params.find((z) => z.key === k); if (!q) throw new Error(`${f.type} has no setting "${k}". It has: ${d.params.map((z) => z.key).join(', ')}`);
    f.keys ||= {}; if (!list.length) delete f.keys[k]; else f.keys[k] = [...list].sort((x, y) => x.t - y.t).map(({ t, v }) => ({ t, v: Math.min(q.max, Math.max(q.min, v)) }));
    if (!Object.keys(f.keys).length) delete f.keys;
  }
  if (a.enabled != null) f.enabled = a.enabled;
  return { ok: true };
});
def('remove_effect', 'Remove one effect from a clip, or all of them if effectId is left out.', { clipId, effectId: str('effect instance id') }, ['clipId'], (p, a) => { const c = clip(p, a.clipId); if (a.effectId) find(c.effects, a.effectId, 'Effect'); c.effects = a.effectId ? c.effects.filter((f) => f.id !== a.effectId) : []; return { ok: true }; });
def('set_transition', 'Set the transition into a clip from the clip just before it on the same track, or with side "end" how a clip leaves when nothing follows it. Works on video, pictures, titles and shapes. Use "none" to remove it.', { clipId, transition: str('transition id, or none. Built in: ' + TRANSITIONS.map((t) => t.id).join(', ') + '. Hundreds more from content packs: see list_content'), duration: num('seconds', 0.05, 10), lead: num('how many of those seconds play before the cut, over the end of the clip before. 0 = begins at the cut, half the duration = centred on the cut', 0, 10), side: str('start (default) or end of the clip', { enum: ['start', 'end'] }) }, ['clipId', 'transition'], (p, a) => {
  const c = clip(p, a.clipId), key = a.side === 'end' ? 'transitionOut' : 'transition';
  if (a.transition === 'none') { delete c[key]; return { ok: true }; }
  if (!transitionById.has(a.transition)) throw new Error('Unknown transition');
  if (key === 'transitionOut') { if (nextClip(p, c)) throw new Error('Another clip follows. Set the transition on that clip instead.'); c.transitionOut = { type: a.transition, duration: Math.min(a.duration ?? c.transitionOut?.duration ?? 0.8, c.duration) }; return { ok: true }; }
  const old = c.transition, prev = previousClip(p, c), wish = a.duration ?? 0.8, before = prev ? Math.min(a.lead ?? (old?.lead ? (wish * old.lead) / old.duration : 0), wish, prev.duration) : 0, after = Math.min(wish - before, c.duration);
  c.transition = { type: a.transition, duration: Math.max(0.05, before + after), ...(before && { lead: before }) }; if (prev) delete prev.transitionOut;
  return { ok: true, from: previousClip(p, c)?.id || 'nothing: no clip touches its start, so it fades in from empty' };
});

// ---- Markers and marks
def('set_range', 'Set the in and out points of the timeline, used for playing, exporting or cutting one part. Leave out both to clear them.', { start: num('in point, seconds', 0), end: num('out point, seconds', 0) }, [], (p, a) => {
  if (a.start == null && a.end == null) { delete p.range; return { range: null }; }
  const d = projectDuration(p), r = { start: quant(p, a.start ?? p.range?.start ?? 0), end: quant(p, a.end ?? p.range?.end ?? d) }; if (r.end <= r.start) { if (a.end == null) r.end = Math.max(d, r.start + 1); else if (a.start == null) r.start = 0; } if (r.end - r.start < MIN / 2) throw new Error('The out point must come after the in point'); p.range = r; return { range: r };
});
def('add_marker', 'Put a named marker on the timeline.', { time: num('seconds', 0), label: str('label'), color: str('#rrggbb') }, ['time'], (p, a) => { const m = { id: uid(p, 'k'), label: '', color: '#ffb020', ...a }; p.markers.push(m); return { markerId: m.id }; });
def('remove_marker', 'Delete a timeline marker.', { markerId: str('marker id') }, ['markerId'], (p, a) => { find(p.markers, a.markerId, 'Marker'); p.markers = p.markers.filter((m) => m.id !== a.markerId); return { ok: true }; });
def('add_mark', 'Mark a spot or area of the picture, or a time range, to talk about it.', { time: num('seconds', 0), end: num('seconds, for a range', 0), rect: obj({ x: num('left', 0, 1), y: num('top', 0, 1), w: num('width', 0, 1), h: num('height', 0, 1) }, ['x', 'y', 'w', 'h']), note: str('note') }, ['time'], (p, a) => { const m = { id: uid(p, 'n'), note: '', ...a }; p.marks.push(m); return { markId: m.id }; });
def('update_mark', 'Change a mark: the note (what to check or fix there), its area or its time.', { markId: str('mark id'), note: str('note'), time: num('seconds', 0), rect: obj({ x: num('left', 0, 1), y: num('top', 0, 1), w: num('width', 0, 1), h: num('height', 0, 1) }, ['x', 'y', 'w', 'h']) }, ['markId'], (p, a) => { const m = find(p.marks, a.markId, 'Mark'); for (const k of ['note', 'time', 'rect']) if (a[k] !== undefined) m[k] = a[k]; return { ok: true }; });
def('remove_mark', 'Delete a mark, or all marks if markId is left out.', { markId: str('mark id') }, [], (p, a) => { if (a.markId) find(p.marks, a.markId, 'Mark'); p.marks = a.markId ? p.marks.filter((m) => m.id !== a.markId) : []; return { ok: true }; });

// Runs one command on a copy, so a failed command never leaves half an edit behind.
export function runCommand(project, name, args = {}) {
  const c = COMMANDS[name];
  if (!c) throw new Error(`Unknown command "${name}"`);
  validate(c.schema, args);
  const draft = structuredClone(project);
  const result = c.run(draft, structuredClone(args));
  return { project: draft, result };
}

export class History {
  constructor(project) { this.project = project; this.undoStack = []; this.redoStack = []; this.group = null; }
  run(name, args) {
    const { project, result } = runCommand(this.project, name, args);
    if (!this.group || !this.group.used) { this.undoStack.push(this.project); if (this.undoStack.length > 200) this.undoStack.shift(); if (this.group) this.group.used = true; }
    this.redoStack = []; this.project = project; return result;
  }
  // A drag or typing: every call with the same key replaces the one before it, starting again from the same project, so it is one undo step.
  live(key, fn) {
    if (key === this.liveKey && this.undoStack.length && this.undoStack.at(-1) === this.liveBase) this.project = this.undoStack.pop();
    this.liveKey = key; this.liveBase = this.project; const own = !this.group; if (own) this.begin(); try { return fn(); } finally { if (own) this.end(); }
  }
  // Everything run between begin and end is undone in one step.
  begin() { this.group = { used: false }; }
  end() { this.group = null; }
  undo() { if (!this.undoStack.length) return false; this.redoStack.push(this.project); this.project = this.undoStack.pop(); return true; }
  redo() { if (!this.redoStack.length) return false; this.undoStack.push(this.project); this.project = this.redoStack.pop(); return true; }
}
