// A small sound synthesizer for sound effects made by people or AI (clicks, dings, whooshes, pops ...).
// A recipe is plain JSON, so the exact same sound can be made again or changed later. Pure functions: no Web Audio.
//
// recipe = { duration, volume, layers: [{
//   wave: 'sine'|'square'|'saw'|'triangle'|'noise', freq, freqEnd, curve ('exp'|'linear'), gain,
//   start, attack, decay, sustain, hold, release,               // envelope in seconds (sustain is a level 0..1)
//   filter: { type: 'lowpass'|'highpass'|'bandpass', freq, freqEnd, q },
//   repeat: { count, every, jitter, pitchJitter, seed }          // the same layer again (typing, ticks)
// }] }

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const rng = (seed) => { let s = (seed >>> 0) || 1; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; };
export const MAX_SECONDS = 30;

function biquad(type, f, q, sr) {
  const w = (2 * Math.PI * clamp(f, 10, sr / 2 - 10)) / sr, a = Math.sin(w) / (2 * Math.max(0.1, q)), c = Math.cos(w);
  let b0, b1, b2; const a0 = 1 + a, a1 = -2 * c, a2 = 1 - a;
  if (type === 'highpass') { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = (1 + c) / 2; } else if (type === 'bandpass') { b0 = a; b1 = 0; b2 = -a; } else { b0 = (1 - c) / 2; b1 = 1 - c; b2 = (1 - c) / 2; }
  return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
}

function layer(out, L, sr, offset, pitch, rand) {
  const atk = Math.max(0.0005, L.attack ?? 0.002), dec = Math.max(0, L.decay ?? 0.05), sus = clamp(L.sustain ?? 0, 0, 1), hold = Math.max(0, L.hold ?? 0), rel = Math.max(0.001, L.release ?? 0.03);
  const len = atk + dec + hold + rel, start = Math.round(((L.start || 0) + offset) * sr), n = Math.round(len * sr), gain = clamp(L.gain ?? 0.8, 0, 2);
  const f0 = (L.freq || 440) * pitch, f1 = (L.freqEnd ?? L.freq ?? 440) * pitch, exp = L.curve !== 'linear' && f0 > 0 && f1 > 0;
  let phase = 0, z1 = 0, z2 = 0, x1 = 0, x2 = 0, coef = null, coefAt = -1;
  for (let i = 0; i < n; i++) {
    const at = start + i; if (at < 0 || at >= out.length) continue;
    const t = i / sr, k = len > 0 ? t / len : 0, f = exp ? f0 * Math.pow(f1 / f0, k) : f0 + (f1 - f0) * k;
    let s;
    switch (L.wave) {
      case 'noise': s = rand() * 2 - 1; break;
      case 'square': s = Math.sin(phase) >= 0 ? 1 : -1; break;
      case 'saw': s = (phase / Math.PI) % 2 - 1; break;
      case 'triangle': s = (2 / Math.PI) * Math.asin(Math.sin(phase)); break;
      default: s = Math.sin(phase);
    }
    phase += (2 * Math.PI * f) / sr; if (phase > 2 * Math.PI * 1e6) phase %= 2 * Math.PI;
    if (L.filter) { // the filter can sweep; coefficients are refreshed every 64 samples
      if (i - coefAt >= 64 || !coef) { const ff = L.filter.freqEnd != null ? L.filter.freq + (L.filter.freqEnd - L.filter.freq) * k : L.filter.freq; coef = biquad(L.filter.type || 'lowpass', ff || 1000, L.filter.q ?? 0.7, sr); coefAt = i; }
      const y = coef[0] * s + coef[1] * x1 + coef[2] * x2 - coef[3] * z1 - coef[4] * z2; x2 = x1; x1 = s; z2 = z1; z1 = y; s = y;
    }
    const env = t < atk ? t / atk : t < atk + dec ? 1 - (1 - sus) * ((t - atk) / Math.max(1e-6, dec)) : t < atk + dec + hold ? sus : sus * (1 - (t - atk - dec - hold) / rel);
    out[at] += s * env * gain;
  }
}

// Returns Float32Array samples (mono) at sampleRate.
export function renderSound(recipe, sampleRate = 48000) {
  const layers = (recipe?.layers || []).slice(0, 24); if (!layers.length) throw new Error('A sound needs at least one layer');
  const longest = Math.max(...layers.map((L) => { const r = L.repeat ? (L.repeat.count - 1) * (L.repeat.every || 0.1) : 0; return (L.start || 0) + r + (L.attack ?? 0.002) + (L.decay ?? 0.05) + (L.hold ?? 0) + (L.release ?? 0.03) + 0.02; }));
  const dur = clamp(recipe.duration || longest, 0.02, MAX_SECONDS), out = new Float32Array(Math.round(dur * sampleRate));
  for (const L of layers) {
    const r = L.repeat, count = clamp(r?.count || 1, 1, 400), rand = rng(r?.seed ?? 7);
    for (let i = 0; i < count; i++) { const off = i * (r?.every || 0) + (r?.jitter ? (rand() - 0.5) * 2 * r.jitter : 0), pitch = r?.pitchJitter ? 1 + (rand() - 0.5) * 2 * r.pitchJitter : 1; layer(out, L, sampleRate, Math.max(0, off), pitch, rand); }
  }
  // Normalise to the requested volume (peak), with a soft limit.
  let peak = 0; for (const v of out) peak = Math.max(peak, Math.abs(v)); const want = clamp(recipe.volume ?? 0.8, 0.05, 1), g = peak > 0 ? want / peak : 1;
  for (let i = 0; i < out.length; i++) out[i] = Math.tanh(out[i] * g * 1.1) / Math.tanh(1.1);
  return out;
}

export function toWav(samples, sampleRate = 48000) {
  const n = samples.length, b = new ArrayBuffer(44 + n * 2), v = new DataView(b), w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.round(clamp(samples[i], -1, 1) * 32767), true);
  return new Uint8Array(b);
}

// Ready recipes. They are also the default "VideoScrive" sound set in the Audio library.
export const SOUND_PRESETS = {
  'Mouse Click': { volume: 0.8, layers: [{ wave: 'noise', gain: 1, attack: 0.0005, decay: 0.012, release: 0.004, filter: { type: 'bandpass', freq: 3200, q: 1.4 } }, { wave: 'sine', freq: 1800, freqEnd: 900, gain: 0.35, attack: 0.0005, decay: 0.01, release: 0.003 }] },
  'Double Click': { volume: 0.8, layers: [{ wave: 'noise', gain: 1, attack: 0.0005, decay: 0.012, release: 0.004, filter: { type: 'bandpass', freq: 3200, q: 1.4 }, repeat: { count: 2, every: 0.11 } }] },
  'Soft Tap': { volume: 0.6, layers: [{ wave: 'sine', freq: 520, freqEnd: 300, gain: 1, attack: 0.001, decay: 0.05, release: 0.02 }, { wave: 'noise', gain: 0.25, attack: 0.0005, decay: 0.006, release: 0.004, filter: { type: 'lowpass', freq: 2000 } }] },
  'Keyboard Typing': { volume: 0.7, layers: [{ wave: 'noise', gain: 1, attack: 0.0005, decay: 0.018, release: 0.006, filter: { type: 'bandpass', freq: 2600, q: 1.1 }, repeat: { count: 14, every: 0.105, jitter: 0.03, pitchJitter: 0.2, seed: 11 } }, { wave: 'sine', freq: 180, gain: 0.3, attack: 0.001, decay: 0.02, release: 0.01, repeat: { count: 14, every: 0.105, jitter: 0.03, seed: 11 } }] },
  'Notification': { volume: 0.7, layers: [{ wave: 'sine', freq: 880, gain: 0.8, attack: 0.004, decay: 0.25, release: 0.15 }, { wave: 'sine', freq: 1318.5, gain: 0.7, start: 0.12, attack: 0.004, decay: 0.3, release: 0.2 }, { wave: 'sine', freq: 2637, gain: 0.12, start: 0.12, attack: 0.004, decay: 0.15, release: 0.1 }] },
  'Success': { volume: 0.75, layers: [523.25, 659.25, 783.99, 1046.5].map((f, i) => ({ wave: 'triangle', freq: f, gain: 0.7, start: i * 0.09, attack: 0.005, decay: 0.2, sustain: 0.2, hold: 0.05, release: 0.25 })) },
  'Error': { volume: 0.7, layers: [{ wave: 'square', freq: 220, gain: 0.4, attack: 0.004, decay: 0.1, sustain: 0.5, hold: 0.05, release: 0.05, filter: { type: 'lowpass', freq: 1400 }, repeat: { count: 2, every: 0.18 } }] },
  'Whoosh': { volume: 0.75, layers: [{ wave: 'noise', gain: 1, attack: 0.18, decay: 0.12, sustain: 0.3, release: 0.25, filter: { type: 'bandpass', freq: 300, freqEnd: 3800, q: 1.2 } }] },
  'Pop': { volume: 0.8, layers: [{ wave: 'sine', freq: 900, freqEnd: 180, gain: 1, attack: 0.001, decay: 0.07, release: 0.03 }] },
  'Tick': { volume: 0.6, layers: [{ wave: 'sine', freq: 4000, gain: 0.8, attack: 0.0003, decay: 0.008, release: 0.004 }] },
  'Camera Shutter': { volume: 0.8, layers: [{ wave: 'noise', gain: 1, attack: 0.001, decay: 0.03, release: 0.02, filter: { type: 'highpass', freq: 1500 } }, { wave: 'noise', gain: 0.8, start: 0.07, attack: 0.001, decay: 0.04, release: 0.03, filter: { type: 'bandpass', freq: 2500 } }] },
  'Rise': { volume: 0.7, layers: [{ wave: 'saw', freq: 120, freqEnd: 1200, gain: 0.5, attack: 0.9, decay: 0.05, sustain: 0.8, release: 0.1, filter: { type: 'lowpass', freq: 400, freqEnd: 6000 } }, { wave: 'noise', gain: 0.4, attack: 0.9, release: 0.1, filter: { type: 'highpass', freq: 3000 } }] },
};
