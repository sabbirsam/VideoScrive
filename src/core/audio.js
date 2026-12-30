// Builds the FFmpeg audio mix for a project. Pure code.
import { PROPS, expand } from './model.js';

const n = (x) => +x.toFixed(5);
export function tempoChain(speed) {
  const out = [];
  while (speed < 0.5) { out.push('atempo=0.5'); speed /= 0.5; }
  if (Math.abs(speed - 1) > 1e-6) out.push(`atempo=${n(speed)}`);
  return out;
}
const VOICE = {
  phone: ['highpass=f=350', 'lowpass=f=3200', 'acompressor=threshold=0.1:ratio=6:makeup=2'], radio: ['highpass=f=200', 'lowpass=f=5000', 'acompressor=threshold=0.06:ratio=8:makeup=2.5', 'acrusher=bits=10:mix=0.25'], megaphone: ['highpass=f=500', 'lowpass=f=3500', 'acrusher=bits=6:mix=0.5', 'volume=1.6', 'alimiter=limit=0.9:level=0'],
  echo: ['aecho=0.8:0.7:320|640:0.4|0.2'], cave: ['aecho=0.8:0.8:90|190|330|520:0.5|0.4|0.3|0.2'], hall: ['aecho=0.8:0.85:40|70|110|160:0.35|0.28|0.2|0.12'], underwater: ['lowpass=f=450', 'vibrato=f=3:d=0.25', 'volume=1.6'],
  robot: ["afftfilt=real='hypot(re,im)*sin(0)':imag='hypot(re,im)*cos(0)':win_size=512:overlap=0.75"], old_record: ['highpass=f=280', 'lowpass=f=3800', 'vibrato=f=0.8:d=0.12', 'acrusher=bits=9:mix=0.3'],
};
// Semitones, whether the voice keeps its natural tone, and extra filters.
const CHARACTER = { chipmunk: [9, 0], child: [4, 0], higher: [2, 1], deeper: [-2, 1], giant: [-7, 0], monster: [-9, 0, 'acrusher=bits=8:mix=0.3'], alien: [3, 0, 'vibrato=f=9:d=0.5', 'aecho=0.8:0.6:25:0.5'] };
const pitch = (semis, keep) => `rubberband=pitch=${n(2 ** (semis / 12))}:formant=${keep ? 'preserved' : 'shifted'}`;
// Filters that cannot run live. The preview plays a file made with them, and export uses the same list, so both sound alike.
export function soundChain(c) {
  const s = c.sound || {}, f = [], ch = { left_to_both: 'pan=stereo|c0=c0|c1=c0', right_to_both: 'pan=stereo|c0=c1|c1=c1', mono: 'pan=stereo|c0=.5*c0+.5*c1|c1=.5*c0+.5*c1', swap: 'pan=stereo|c0=c1|c1=c0' }[s.channels]; if (ch) f.push(ch);
  if (c.denoise) f.push('highpass=f=70', `afftdn=nr=${n(6 + (s.denoise ?? 0.5) * 24)}:nf=-35:tn=1`);
  // Reduce echo: even out the speech level, then gently lower the room's tail between and after words
  // (a downward expander), and take some boom out of the low mids where room sound builds up.
  if (s.dereverb) { const k = Math.min(1, Math.max(0, s.dereverb)); f.push('highpass=f=80', 'dynaudnorm=f=200:g=15:p=0.9:m=12', `agate=threshold=${n(0.02 + k * 0.05)}:ratio=${n(1.5 + k * 2.5)}:range=${n(0.6 - k * 0.45)}:attack=4:release=${Math.round(160 - k * 90)}:knee=3`, `equalizer=f=280:t=q:w=1.1:g=${n(-2 - k * 3)}`, `equalizer=f=3200:t=q:w=1.4:g=${n(1 + k * 1.5)}`); }
  if (c.voiceEnhance) { const k = s.clarity ?? 0.8, b = s.beauty ?? 0.7; f.push('highpass=f=85', 'acompressor=threshold=0.09:ratio=3:attack=12:release=180:makeup=1.8', `equalizer=f=3200:t=q:w=1.2:g=${n(k * 4)}`, `equalizer=f=180:t=q:w=1:g=${n(b * 2.5)}`, `treble=f=9000:g=${n(b * 2)}`, 'deesser'); }
  if (s.pitch) f.push(pitch(s.pitch, false)); const p = CHARACTER[s.character]; if (p) f.push(pitch(p[0], p[1]), ...p.slice(2)); f.push(...(VOICE[s.voice] || [])); return f;
}
// Room reverb: the clip is split, one copy goes through the room's impulse response (input `ir`), then both are mixed.
// Returns a piece of filter graph that continues the chain; `k` keeps labels unique.
export const reverbOf = (c) => (c.sound?.reverb?.path ? c.sound.reverb : null);
export function reverbGraph(r, k, ir) {
  const mix = n(Math.min(1, Math.max(0, r.mix ?? 0.35)));
  return `asplit=2[rd${k}][rw${k}];${ir}aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo[ri${k}];[rw${k}][ri${k}]afir=dry=10:wet=10:length=1[rx${k}];[rd${k}][rx${k}]amix=inputs=2:weights='${n(1 - mix)} ${mix}':normalize=0`;
}
// 10-band graphic equalizer. Export and the live preview both use a peaking filter with this Q (about one octave), so they sound the same.
export const EQ_BANDS = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000], EQ_Q = 1.41;
export const EQ_PRESETS = {
  'Flat': [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  'Bass boost': [6, 7, 5, 3, 1, 0, 0, 0, 0, 0],
  'Bass cut': [-9, -8, -6, -3, -1, 0, 0, 0, 0, 0],
  'Treble boost': [0, 0, 0, 0, 0, 1, 3, 5, 6, 6],
  'Voice clarity': [-8, -6, -3, -2, -1, 1, 3, 4, 2, 0],
  'Podcast': [-9, -5, 1, 2, -2, 0, 2, 3, 1, -1],
  'Music': [3, 3, 2, 0, -1, -1, 1, 2, 3, 3],
  'Warm': [2, 3, 4, 3, 1, 0, -1, -2, -3, -4],
  'Bright': [-2, -2, -1, -1, 0, 1, 3, 4, 5, 4],
  'Telephone': [-12, -12, -12, -6, 1, 4, 4, 1, -12, -12],
  'Rock': [5, 4, 3, 1, -1, -2, 1, 3, 4, 4],
  'Electronic': [6, 5, 2, 0, -2, 0, 1, 2, 4, 5],
  'Acoustic': [3, 3, 2, 1, 1, 1, 2, 2, 2, 1],
  'Small speakers': [-10, -4, 4, 5, 2, 0, 1, 2, 2, 0],
};
export const bandFilters = (eq) => EQ_BANDS.flatMap((f, i) => (eq?.bands?.[i] ? [`equalizer=f=${f}:t=q:w=${EQ_Q}:g=${n(eq.bands[i])}`] : []));
// The sound track of the file a clip plays. A number the file does not have falls back to the first.
export const streamOf = (c, m) => { const k = c.audioStream || 0; return m?.audioStreams && k >= m.audioStreams.length ? 0 : k; };
// Piecewise expression for an animated property in clip time `t`.
export function volumeExpr(c, prop = 'volume') {
  const k = c.keyframes[prop], base = c.props[prop] ?? PROPS[prop][0];
  if (!k?.length) return String(n(base));
  let e = String(n(k[k.length - 1].v));
  for (let i = k.length - 2; i >= 0; i--) {
    const a = k[i], b = k[i + 1];
    const seg = a.ease === 'hold' || b.t - a.t < 1e-4 ? String(n(a.v)) : `${n(a.v)}+${n((b.v - a.v) / (b.t - a.t))}*(t-${n(a.t)})`;
    e = `if(lt(t,${n(b.t)}),${seg},${e})`;
  }
  return `if(lt(t,${n(k[0].t)}),${n(k[0].v)},${e})`;
}
// An audio track with its effects switched off plays its clips as they were recorded (volume, balance and fades stay).
export const plainSound = (c, track) => (track?.effectsOff && track.type === 'audio' ? { ...c, sound: undefined, denoise: false, voiceEnhance: false, eq: { low: 0, mid: 0, high: 0 } } : c);
export function audibleClips(p) {
  const tracks = new Map(p.tracks.map((t) => [t.id, t])), media = new Map(p.media.map((m) => [m.id, m]));
  return p.clips.filter((c) => { const m = media.get(c.mediaId); return m && (m.kind === 'audio' || m.hasAudio) && !c.muted && !c.disabled && !tracks.get(c.trackId).muted; });
}
const balance = (e) => `aeval=exprs='val(0)*min(1,1-(${e}))|val(1)*min(1,1+(${e}))':c=same`;
export function clipFilters(c, track = {}, ir) {
  const f = ['aresample=48000', 'aformat=sample_fmts=fltp:channel_layouts=stereo', ...soundChain(c), ...tempoChain(c.speed)], r = reverbOf(c);
  if (r && ir) f.push(reverbGraph(r, c.id.replace(/\W/g, ''), ir));
  if (c.eq?.low) f.push(`bass=g=${n(c.eq.low)}:f=200`);
  if (c.eq?.mid) f.push(`equalizer=f=1000:t=q:w=0.8:g=${n(c.eq.mid)}`);
  if (c.eq?.high) f.push(`treble=g=${n(c.eq.high)}:f=4000`);
  f.push(...bandFilters(c.eq));
  f.push(`volume='${volumeExpr(c)}':eval=frame`);
  if (c.props.pan || c.keyframes.pan?.length) f.push(balance(volumeExpr(c, 'pan')));
  if ((track.volume ?? 1) !== 1) f.push(`volume=${n(track.volume)}`); if (track.pan) f.push(balance(n(track.pan)));
  if (c.fadeIn) f.push(`afade=t=in:st=0:d=${n(c.fadeIn)}`);
  if (c.fadeOut) f.push(`afade=t=out:st=${n(Math.max(0, c.duration - c.fadeOut))}:d=${n(c.fadeOut)}`);
  f.push(`apad`, `atrim=0:${n(c.duration)}`);
  if (c.start > 0) f.push(`adelay=${Math.round(c.start * 1000)}:all=1`);
  return f.join(',');
}
// Returns { inputs: [ffmpeg args], filter } and the mix is labelled [aout].
export function audioMix(p, duration) {
  p = expand(p);
  const tracks = new Map(p.tracks.map((t) => [t.id, t])), media = new Map(p.media.map((m) => [m.id, m])), clips = audibleClips(p).filter((c) => c.start < duration).map((c) => plainSound(c, tracks.get(c.trackId)));
  const inputs = [], chains = [`anullsrc=r=48000:cl=stereo,atrim=0:${n(duration)}[s]`];
  // Clip inputs come first, so input i is clip i. Reverb rooms are added after them.
  clips.forEach((c) => inputs.push('-ss', String(n(c.in)), '-t', String(n(c.duration * c.speed + 0.1)), '-i', media.get(c.mediaId).path));
  let extra = clips.length;
  clips.forEach((c, i) => {
    const r = reverbOf(c); let ir; if (r) { inputs.push('-i', r.path); ir = `[${extra++}:a]`; }
    chains.push(`[${i}:a:${streamOf(c, media.get(c.mediaId))}]${clipFilters(c, tracks.get(c.trackId), ir)}[a${i}]`);
  });
  chains.push(`[s]${clips.map((_, i) => `[a${i}]`).join('')}amix=inputs=${clips.length + 1}:duration=first:normalize=0,alimiter=limit=0.97:level=0[aout]`);
  return { inputs, filter: chains.join(';'), count: clips.length };
}
