// Project data model. Pure code: no DOM, no Node APIs.
import { SECTION_OF } from './grade.js';
export const MIN = 1 / 30;

// Numeric clip properties: [default, min, max, description]. All of them can be keyframed.
export const PROPS = {
  x: [0, -3, 3, 'horizontal offset from centre, 1 = frame width'], y: [0, -3, 3, 'vertical offset from centre, 1 = frame height, positive is down'],
  scale: [1, 0, 20, 'size, 1 = fit inside the frame'], rotation: [0, -3600, 3600, 'degrees clockwise'], opacity: [1, 0, 1, 'opacity'],
  cropL: [0, 0, 0.95, 'crop left'], cropR: [0, 0, 0.95, 'crop right'], cropT: [0, 0, 0.95, 'crop top'], cropB: [0, 0, 0.95, 'crop bottom'],
  exposure: [0, -1, 1, 'exposure'], contrast: [0, -1, 1, 'contrast'], saturation: [0, -1, 1, 'saturation, -1 = grey'], vibrance: [0, -1, 1, 'vibrance'],
  temperature: [0, -1, 1, 'cool to warm'], tint: [0, -1, 1, 'green to magenta'], hue: [0, -180, 180, 'hue shift in degrees'],
  highlights: [0, -1, 1, 'highlights'], shadows: [0, -1, 1, 'shadows'], sharpen: [0, 0, 1, 'sharpening'], vignette: [0, 0, 1, 'vignette'],
  scaleX: [1, 0, 10, 'extra width, 1 = unchanged'], scaleY: [1, 0, 10, 'extra height, 1 = unchanged'], anchorX: [0, -0.5, 0.5, 'turning and sizing point across the clip, 0 = centre'], anchorY: [0, -0.5, 0.5, 'turning and sizing point down the clip, 0 = centre'],
  tiltX: [0, -85, 85, '3D tilt forwards or backwards in degrees'], tiltY: [0, -85, 85, '3D turn left or right in degrees'], radius: [0, 0, 1, 'rounded corners'], shadow: [0, 0, 1, 'drop shadow strength'], shadowSize: [0.3, 0, 1, 'drop shadow distance and softness'],
  brightness: [0, -1, 1, 'brightness of the middle tones'], whites: [0, -1, 1, 'brightest parts'], blacks: [0, -1, 1, 'darkest parts'],
  pan: [0, -1, 1, 'sound balance, -1 = left only, 1 = right only'],
  volume: [1, 0, 4, 'audio volume, 1 = original'],
};
export const BLENDS = ['normal', 'multiply', 'screen', 'overlay', 'add', 'darken', 'lighten', 'difference', 'soft_light', 'subtract'];
export const EASES = ['linear', 'ease', 'ease_in', 'ease_out', 'bounce', 'hold'];
// Sound choices. The filters behind them are in audio.js.
export const VOICES = ['none', 'phone', 'radio', 'megaphone', 'echo', 'cave', 'hall', 'underwater', 'robot', 'old_record'];
export const CHARACTERS = ['none', 'chipmunk', 'child', 'higher', 'deeper', 'giant', 'monster', 'alien'];
export const SOUND_CHANNELS = ['none', 'left_to_both', 'right_to_both', 'mono', 'swap'];
export const MASKS = ['none', 'rect', 'ellipse', 'linear'];
export const SHAPES = ['rect', 'round_rect', 'ellipse', 'triangle', 'star', 'heart', 'arrow', 'line', 'bubble', 'ring', 'burst'];
export const TEXT_ANIMS = ['none', 'fade', 'rise', 'drop', 'slide_left', 'slide_right', 'pop', 'typewriter', 'wave', 'blur_in', 'word_by_word', 'karaoke', 'spin_in', 'letters_pop', 'letters_rise', 'letters_drop', 'letters_fade', 'letters_blur', 'letters_spin', 'letters_flip', 'letters_scatter', 'letters_wave_in', 'letters_random', 'letters_center_out', 'letters_typeglow'];
export const TEXT_DEFAULT = { content: 'Your text', font: 'Segoe UI', size: 90, color: '#ffffff', bold: true, italic: false, align: 'center', stroke: '#000000', strokeWidth: 0, shadow: 0.4, background: '', padding: 24, radius: 14, depth: 0, depthColor: '#7a2cff', letterSpacing: 0, lineHeight: 1.2, highlight: '#ffb020', animIn: 'fade', animOut: 'fade', animDuration: 0.5 };
export const TEXT_TEMPLATES = {
  plain_title: {}, bold_impact: { font: 'Impact', size: 150, bold: false, strokeWidth: 8, animIn: 'pop' },
  lower_third: { size: 54, align: 'left', background: '#1b1530dd', animIn: 'slide_right', animOut: 'slide_left' },
  subtitle: { size: 52, background: '#000000aa', animIn: 'none', animOut: 'none' }, karaoke_caption: { size: 68, strokeWidth: 6, animIn: 'karaoke', animOut: 'none' },
  typewriter: { font: 'Consolas', size: 64, animIn: 'typewriter', animDuration: 1.5 }, elegant: { font: 'Georgia', size: 96, bold: false, italic: true, letterSpacing: 4, animIn: 'blur_in', animDuration: 1 },
  neon: { size: 120, color: '#ff7ad9', stroke: '#7a2cff', strokeWidth: 4, shadow: 1, animIn: 'fade' }, sticker: { size: 80, color: '#20143a', background: '#ffd23f', animIn: 'pop' },
  chapter: { font: 'Segoe UI Light', size: 120, bold: false, letterSpacing: 10, animIn: 'rise', animDuration: 0.9 }, wave_fun: { font: 'Comic Sans MS', size: 110, strokeWidth: 6, animIn: 'wave' },
  end_credits: { size: 56, bold: false, lineHeight: 1.7, animIn: 'rise', animDuration: 1.2 }, block_3d: { size: 170, color: '#ffd23f', depth: 18, depthColor: '#b3412e', shadow: 0.5, animIn: 'pop' }, quote: { font: 'Georgia', size: 72, bold: false, italic: true, background: '#ffffff14', animIn: 'word_by_word', animDuration: 1.5 },
  youtube_bold: { font: 'Anton', size: 160, bold: false, color: '#ffe500', strokeWidth: 10, shadow: 0.6, animIn: 'letters_pop' },
  youtube_alert: { font: 'Archivo Black', size: 120, bold: false, background: '#e5231f', radius: 6, animIn: 'pop' },
  minimal_clean: { font: 'Inter', size: 72, bold: false, shadow: 0, letterSpacing: 2, animIn: 'letters_fade', animDuration: 0.8 },
  minimal_caps: { font: 'Montserrat', size: 64, bold: false, shadow: 0.2, letterSpacing: 14, animIn: 'letters_center_out', animDuration: 1 },
  sports_impact: { font: 'Anton', size: 180, bold: false, italic: true, stroke: '#0b2a6f', strokeWidth: 8, depth: 12, depthColor: '#d7261e', animIn: 'slide_right', animOut: 'slide_left' },
  sports_score: { font: 'Oswald', size: 100, italic: true, color: '#0d0d0d', background: '#c6ff00', radius: 4, shadow: 0, animIn: 'letters_drop' },
  comic_boom: { font: 'Bangers', size: 190, bold: false, color: '#ffd400', strokeWidth: 9, depth: 14, depthColor: '#c2185b', letterSpacing: 3, animIn: 'letters_pop', animDuration: 0.7 },
  comic_shout: { font: 'Bangers', size: 130, bold: false, color: '#111111', background: '#ffffff', stroke: '#ffffff', radius: 40, shadow: 0.5, animIn: 'letters_spin', animDuration: 0.8 },
  cinematic_epic: { font: 'Bebas Neue', size: 150, bold: false, color: '#f3e9d2', letterSpacing: 18, shadow: 0.8, animIn: 'letters_blur', animOut: 'blur_in', animDuration: 1.4 },
  cinematic_serif: { font: 'Playfair Display', size: 110, bold: false, color: '#f5e6c4', letterSpacing: 6, animIn: 'letters_fade', animDuration: 1.6 },
  cinematic_gold: { font: 'Abril Fatface', size: 130, bold: false, color: '#e8c36a', depth: 6, depthColor: '#5c4413', shadow: 0.7, animIn: 'letters_random', animDuration: 1.5 },
  trailer_slam: { font: 'Oswald', size: 170, letterSpacing: 6, stroke: '#1a1a1a', strokeWidth: 3, shadow: 1, animIn: 'letters_scatter', animDuration: 1 },
  elegant_serif: { font: 'Playfair Display', size: 96, bold: false, italic: true, letterSpacing: 2, animIn: 'letters_rise', animDuration: 1.2 },
  fashion_mag: { font: 'Abril Fatface', size: 140, bold: false, color: '#ffffff', shadow: 0.3, animIn: 'letters_flip', animDuration: 1 },
  social_pill: { font: 'Poppins', size: 56, color: '#111111', background: '#ffffff', radius: 50, shadow: 0.3, animIn: 'pop' },
  social_hook: { font: 'Montserrat', size: 84, strokeWidth: 8, highlight: '#39ff88', animIn: 'karaoke', animOut: 'none' },
  social_pop_word: { font: 'Poppins', size: 92, color: '#ffffff', stroke: '#6d28d9', strokeWidth: 7, animIn: 'word_by_word', animDuration: 1.2 },
  social_hashtag: { font: 'Poppins', size: 64, color: '#ffffff', background: '#0ea5e9', radius: 18, animIn: 'letters_wave_in', animDuration: 0.8 },
  social_story: { font: 'Righteous', size: 100, bold: false, color: '#fff1f7', background: '#e1306ccc', radius: 24, animIn: 'letters_rise', animDuration: 0.8 },
  caption_box: { font: 'Roboto', size: 52, bold: false, background: '#000000cc', radius: 8, animIn: 'none', animOut: 'none' },
  caption_yellow: { font: 'Roboto', size: 58, color: '#ffe14d', strokeWidth: 4, animIn: 'none', animOut: 'none' },
  caption_karaoke_bold: { font: 'Anton', size: 82, bold: false, strokeWidth: 7, highlight: '#ffe500', letterSpacing: 1, animIn: 'karaoke', animOut: 'none' },
  news_banner: { font: 'Oswald', size: 56, align: 'left', background: '#b80f0a', radius: 0, shadow: 0, animIn: 'slide_right', animOut: 'slide_left' },
  news_ticker: { font: 'Roboto', size: 44, color: '#111111', align: 'left', background: '#f5f5f5', radius: 0, shadow: 0, animIn: 'letters_typeglow', highlight: '#c1121f', animDuration: 1.2 },
  lower_modern: { font: 'Inter', size: 50, align: 'left', background: '#101418e6', radius: 10, animIn: 'letters_rise', animOut: 'fade', animDuration: 0.7 },
  lower_accent: { font: 'Montserrat', size: 52, align: 'left', color: '#101010', background: '#ffb020', radius: 4, shadow: 0, animIn: 'slide_right', animOut: 'slide_left' },
  neon_cyan: { font: 'Righteous', size: 130, bold: false, color: '#c9fbff', stroke: '#00c2ff', strokeWidth: 4, shadow: 1, animIn: 'letters_random', animDuration: 1 },
  neon_script: { font: 'Pacifico', size: 120, bold: false, color: '#ffe3f6', stroke: '#ff2bb5', strokeWidth: 4, shadow: 1, animIn: 'blur_in', animDuration: 0.9 },
  retro_sunset: { font: 'Righteous', size: 140, bold: false, color: '#ffcf56', depth: 16, depthColor: '#e0475b', animIn: 'letters_drop', animDuration: 1 },
  retro_diner: { font: 'Lobster', size: 140, bold: false, color: '#fff3d6', stroke: '#b23a48', strokeWidth: 6, depth: 8, depthColor: '#1f6f78', animIn: 'pop' },
  pixel_8bit: { font: 'Press Start 2P', size: 70, bold: false, color: '#7cff4f', depth: 8, depthColor: '#14532d', shadow: 0, lineHeight: 1.6, animIn: 'letters_typeglow', highlight: '#ffffff', animDuration: 1.5 },
  pixel_game_over: { font: 'Press Start 2P', size: 90, bold: false, color: '#ff3b3b', stroke: '#ffffff', strokeWidth: 3, shadow: 0, lineHeight: 1.6, animIn: 'letters_drop', animDuration: 1.2 },
  hand_note: { font: 'Caveat', size: 100, color: '#fdf6e3', animIn: 'letters_typeglow', highlight: '#ffd166', animDuration: 1.8 },
  hand_marker: { font: 'Caveat', size: 110, color: '#1d1d1d', background: '#fff59d', radius: 6, shadow: 0.2, animIn: 'letters_wave_in', animDuration: 1 },
  hand_signature: { font: 'Dancing Script', size: 120, animIn: 'letters_fade', animDuration: 1.8 },
  hand_wedding: { font: 'Dancing Script', size: 130, bold: false, color: '#f8e1c4', shadow: 0.6, animIn: 'blur_in', animDuration: 1.4 },
  hand_summer: { font: 'Pacifico', size: 120, bold: false, color: '#ffffff', depth: 10, depthColor: '#0f8b8d', animIn: 'letters_pop', animDuration: 0.9 },
  bangla_caption: { font: 'Hind Siliguri', size: 58, background: '#000000b3', radius: 10, animIn: 'none', animOut: 'none' },
  bangla_title: { font: 'Noto Sans Bengali', size: 120, color: '#ffd23f', strokeWidth: 7, shadow: 0.6, animIn: 'letters_pop' },
  bangla_karaoke: { font: 'Hind Siliguri', size: 68, strokeWidth: 6, highlight: '#4ade80', animIn: 'karaoke', animOut: 'none' },
  bangla_news: { font: 'Noto Sans Bengali', size: 52, align: 'left', background: '#a4161a', radius: 0, shadow: 0, animIn: 'slide_right', animOut: 'slide_left' },
};

export function createProject(o = {}) {
  return {
    app: 'VideoScrive', version: 1, name: o.name || 'Untitled', width: o.width || 1920, height: o.height || 1080, fps: o.fps || 30, background: '#000000', nextId: 6,
    media: [], clips: [], markers: [], marks: [],
    tracks: ['V1', 'V2', 'V3', 'A1', 'A2'].map((name, i) => ({ id: 't' + (i + 1), type: name[0] === 'V' ? 'video' : 'audio', name, muted: false, hidden: false, locked: false })),
  };
}
export const uid = (p, k) => k + p.nextId++;
export const quant = (p, t) => Math.round(t * p.fps) / p.fps;
export const endOf = (c) => c.start + c.duration;
export const projectDuration = (p) => p.clips.reduce((m, c) => Math.max(m, endOf(c)), 0);
export const clipsOn = (p, trackId) => p.clips.filter((c) => c.trackId === trackId).sort((a, b) => a.start - b.start);
export function find(list, id, what) {
  const r = list.find((x) => x.id === id);
  if (!r) throw new Error(`${what} "${id}" does not exist`);
  return r;
}
export function newClip(p, o) {
  return { id: uid(p, 'c'), type: 'media', start: 0, duration: 1, in: 0, speed: 1, props: {}, keyframes: {}, effects: [], blend: 'normal', flipH: false, flipV: false, mask: { type: 'none', x: 0.5, y: 0.5, w: 0.6, h: 0.6, feather: 0.02, invert: false }, fadeIn: 0, fadeOut: 0, eq: { low: 0, mid: 0, high: 0 }, muted: false, ...o };
}

const ease = {
  linear: (t) => t, ease: (t) => t * t * (3 - 2 * t), ease_in: (t) => t * t * t, ease_out: (t) => 1 - (1 - t) ** 3, hold: () => 0,
  bounce: (t) => { const n = 7.5625, d = 2.75; if (t < 1 / d) return n * t * t; if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75; if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375; return n * (t -= 2.625 / d) * t + 0.984375; },
};
export const easeFn = (name) => ease[name] || ease.linear;

// Value of a property at `t` seconds after the clip start.
export function valueAt(c, prop, t) {
  if (c.off?.includes(SECTION_OF[prop])) return PROPS[prop][0];
  const base = c.props[prop] ?? PROPS[prop][0];
  const k = c.keyframes[prop];
  if (!k || !k.length) return base;
  if (t <= k[0].t) return k[0].v;
  for (let i = 1; i < k.length; i++) {
    if (t < k[i].t) {
      const a = k[i - 1], b = k[i];
      // A curved path rounds the corners of a movement instead of going in straight lines.
      if (c.curve && k.length > 2 && (prop === 'x' || prop === 'y')) { const p0 = k[i - 2]?.v ?? a.v, p3 = k[i + 1]?.v ?? b.v, u = (t - a.t) / (b.t - a.t); return 0.5 * (2 * a.v + (b.v - p0) * u + (2 * p0 - 5 * a.v + 4 * b.v - p3) * u * u + (3 * a.v - p0 - 3 * b.v + p3) * u ** 3); }
      return a.v + (b.v - a.v) * easeFn(a.ease)((t - a.t) / (b.t - a.t)); }
  }
  return k[k.length - 1].v;
}

// Nearest start time on a track where [start, start+dur) overlaps nothing.
export function fitStart(p, trackId, start, dur, exceptId) {
  const list = clipsOn(p, trackId).filter((c) => c.id !== exceptId);
  start = Math.max(0, quant(p, start));
  const free = (s) => s >= -1e-6 && list.every((c) => s + dur <= c.start + 1e-4 || s >= endOf(c) - 1e-4);
  if (free(start)) return start;
  const cand = [0, ...list.flatMap((c) => [endOf(c), c.start - dur])].filter(free);
  return Math.max(0, cand.sort((a, b) => Math.abs(a - start) - Math.abs(b - start))[0]);
}
// The clip a transition blends from: the one that ends where this clip begins.
export const previousClip = (p, c) => p.clips.find((o) => o.trackId === c.trackId && o.id !== c.id && Math.abs(endOf(o) - c.start) < 0.02);
export const nextClip = (p, c) => p.clips.find((o) => o.trackId === c.trackId && o.id !== c.id && Math.abs(o.start - endOf(c)) < 0.02);
// A transition can begin before the cut: `lead` is how many of its seconds play over the end of the clip before.
export const leadOf = (p, c) => (c.transition?.lead && previousClip(p, c) ? Math.min(c.transition.lead, c.transition.duration) : 0);
// How long a clip stays on screen after its end, because the next clip's transition still shows it.
export function tailOf(p, c) { const n = p.clips.find((x) => x.transition && x.trackId === c.trackId && previousClip(p, x)?.id === c.id); return n ? n.transition.duration - leadOf(p, n) : 0; }
// The transition playing at time t while clip c is the one on its track: { type, from, to, k } with k from 0 to 1. A missing side is empty.
export function transitionAt(p, c, t) {
  const usable = (x) => x && !x.disabled && x.type !== 'adjust', n = p.clips.find((x) => x.transition?.lead && x.trackId === c.trackId && usable(x) && t >= x.start - x.transition.lead - 1e-6 && previousClip(p, x)?.id === c.id);
  if (n) return { type: n.transition.type, from: c, to: n, k: (t - n.start + leadOf(p, n)) / n.transition.duration };
  if (c.transition) { const lead = leadOf(p, c), d = c.transition.duration, prev = previousClip(p, c); if (t < c.start + d - lead) return { type: c.transition.type, from: usable(prev) ? prev : null, to: c, k: (t - c.start + lead) / d }; }
  if (c.transitionOut && t > endOf(c) - c.transitionOut.duration) return { type: c.transitionOut.type, from: c, to: null, k: 1 - (endOf(c) - t) / c.transitionOut.duration };
  return null;
}
// Stretches of time where no track has anything, up to the end of the last clip.
export function emptyColumns(p) { const l = []; let t = 0; for (const c of [...p.clips].sort((a, b) => a.start - b.start)) { if (c.start > t + 1e-3) l.push({ start: t, end: c.start }); t = Math.max(t, endOf(c)); } return l; }

// Replaces compound clips with the clips inside them, timed for the outer timeline. Ids become "outer/inner".
const expanded = new WeakMap();
export function expand(p) {
  if (!p.clips.some((c) => c.type === 'compound')) return p;
  if (expanded.has(p)) return expanded.get(p);
  const tracks = [...p.tracks], clips = [], vol = (c) => c.props.volume ?? 1;
  for (const c of p.clips) {
    if (c.type !== 'compound') { clips.push(c); continue; }
    const q = expand({ ...p, clips: c.inner.clips, tracks: c.inner.tracks }), home = p.tracks.find((t) => t.id === c.trackId), stop = c.in + c.duration * c.speed;
    for (const t of q.tracks) tracks.push({ ...t, id: `${c.id}/${t.id}`, hidden: t.hidden || home.hidden, muted: t.muted || home.muted || c.muted, volume: (t.volume ?? 1) * (home.volume ?? 1), pan: Math.max(-1, Math.min(1, (t.pan || 0) + (home.pan || 0) + (c.props.pan || 0))) });
    for (const i of q.clips) {
      const s = Math.max(i.start, c.in), e = Math.min(endOf(i), stop); if (e - s < 1e-4) continue;
      const cut = s - i.start, n = { ...i, id: `${c.id}/${i.id}`, trackId: `${c.id}/${i.trackId}`, start: c.start + (s - c.in) / c.speed, duration: (e - s) / c.speed, in: i.in + cut * i.speed, speed: i.speed * c.speed, disabled: i.disabled || c.disabled, denoise: i.denoise || c.denoise, sound: i.sound || c.sound, voiceEnhance: i.voiceEnhance || c.voiceEnhance, eq: { low: i.eq.low + c.eq.low, mid: i.eq.mid + c.eq.mid, high: i.eq.high + c.eq.high, ...((i.eq.bands || c.eq.bands) && { bands: Array.from({ length: 10 }, (_, k) => (i.eq.bands?.[k] || 0) + (c.eq.bands?.[k] || 0)) }) }, props: { ...i.props, volume: Math.min(4, vol(i) * vol(c)) }, keyframes: Object.fromEntries(Object.entries(i.keyframes).map(([k, f]) => [k, f.map((x) => ({ ...x, t: (x.t - cut) / c.speed, v: k === 'volume' ? x.v * vol(c) : x.v }))])) };
      n.fadeIn = cut ? 0 : i.fadeIn / c.speed; n.fadeOut = e < endOf(i) - 1e-4 ? 0 : i.fadeOut / c.speed;
      if (c.fadeIn && n.start - c.start < 0.02) n.fadeIn = Math.max(n.fadeIn, c.fadeIn); if (c.fadeOut && Math.abs(endOf(n) - endOf(c)) < 0.02) n.fadeOut = Math.max(n.fadeOut, c.fadeOut);
      if (i.transition) { if (cut) delete n.transition; else n.transition = { ...i.transition, duration: i.transition.duration / c.speed, lead: (i.transition.lead || 0) / c.speed }; }
      if (i.transitionOut) { if (e < endOf(i) - 1e-4) delete n.transitionOut; else n.transitionOut = { ...i.transitionOut, duration: i.transitionOut.duration / c.speed }; }
      clips.push(n);
    }
  }
  const out = { ...p, tracks, clips }; expanded.set(p, out); return out;
}
// The project inside a compound clip, with the same ids expand() gives.
const inner = new WeakMap();
export function insideOf(p, c) {
  let q = inner.get(c); if (q && q.media === p.media) return q;
  q = { ...p, clips: c.inner.clips.map((i) => ({ ...i, id: `${c.id}/${i.id}` })), tracks: c.inner.tracks }; inner.set(c, q); return q;
}
export function checkProject(p) {
  if (!p || p.app !== 'VideoScrive' || !Array.isArray(p.clips) || !Array.isArray(p.tracks) || !Array.isArray(p.media)) throw new Error('This is not a VideoScrive project file');
  p.marks ||= []; p.markers ||= [];
  return p;
}
