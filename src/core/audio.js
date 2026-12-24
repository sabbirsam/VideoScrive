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
  if (c.voiceEnhance) { const k = s.clarity ?? 0.8, b = s.beauty ?? 0.7; f.push('highpass=f=85', 'acompressor=threshold=0.09:ratio=3:attack=12:release=180:makeup=1.8', `equalizer=f=3200:t=q:w=1.2:g=${n(k * 4)}`, `equalizer=f=180:t=q:w=1:g=${n(b * 2.5)}`, `treble=f=9000:g=${n(b * 2)}`, 'deesser'); }
  if (s.pitch) f.push(pitch(s.pitch, false)); const p = CHARACTER[s.character]; if (p) f.push(pitch(p[0], p[1]), ...p.slice(2)); f.push(...(VOICE[s.voice] || [])); return f;
}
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
export function audibleClips(p) {
  const tracks = new Map(p.tracks.map((t) => [t.id, t])), media = new Map(p.media.map((m) => [m.id, m]));
  return p.clips.filter((c) => { const m = media.get(c.mediaId); return m && (m.kind === 'audio' || m.hasAudio) && !c.muted && !c.disabled && !tracks.get(c.trackId).muted; });
}
const balance = (e) => `aeval=exprs='val(0)*min(1,1-(${e}))|val(1)*min(1,1+(${e}))':c=same`;
export function clipFilters(c, track = {}) {
  const f = ['aresample=48000', 'aformat=sample_fmts=fltp:channel_layouts=stereo', ...soundChain(c), ...tempoChain(c.speed)];
  if (c.eq?.low) f.push(`bass=g=${n(c.eq.low)}:f=200`);
  if (c.eq?.mid) f.push(`equalizer=f=1000:t=q:w=0.8:g=${n(c.eq.mid)}`);
  if (c.eq?.high) f.push(`treble=g=${n(c.eq.high)}:f=4000`);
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
  const tracks = new Map(p.tracks.map((t) => [t.id, t])), media = new Map(p.media.map((m) => [m.id, m])), clips = audibleClips(p).filter((c) => c.start < duration);
  const inputs = [], chains = [`anullsrc=r=48000:cl=stereo,atrim=0:${n(duration)}[s]`];
  clips.forEach((c, i) => {
    inputs.push('-ss', String(n(c.in)), '-t', String(n(c.duration * c.speed + 0.1)), '-i', media.get(c.mediaId).path);
    chains.push(`[${i}:a:0]${clipFilters(c, tracks.get(c.trackId))}[a${i}]`);
  });
  chains.push(`[s]${clips.map((_, i) => `[a${i}]`).join('')}amix=inputs=${clips.length + 1}:duration=first:normalize=0,alimiter=limit=0.97:level=0[aout]`);
  return { inputs, filter: chains.join(';'), count: clips.length };
}
