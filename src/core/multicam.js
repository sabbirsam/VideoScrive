// Multicam maths: lining up recordings by their sound and choosing angles. Pure code: no DOM, no Node APIs.

// Loudness of each `hop` samples of 16 bit (or -1..1 with full = 1) mono sound, 0..1.
export function envelope(samples, hop, full = 32768) {
  const out = new Float64Array(Math.floor(samples.length / hop));
  for (let i = 0; i < out.length; i++) { let e = 0; for (let j = i * hop; j < (i + 1) * hop; j++) { const v = samples[j] / full; e += v * v; } out[i] = Math.sqrt(e / hop); }
  return out;
}

// Fast Fourier transform in place; the length must be a power of two.
function fft(re, im, back) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j |= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len *= 2) {
    const step = ((back ? 2 : -2) * Math.PI) / len, half = len / 2;
    for (let k = 0; k < half; k++) {
      const wr = Math.cos(step * k), wi = Math.sin(step * k);
      for (let a = k; a < n; a += len) {
        const b = a + half, tr = re[b] * wr - im[b] * wi, ti = re[b] * wi + im[b] * wr;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
      }
    }
  }
}

// How many samples after `a` the recording `b` started: b[i] matches a[i + lag]. score is the correlation
// (-1..1) of the overlapping part at that lag, second the best score somewhere clearly else.
export function correlate(a, b, { maxLag = Infinity, minOverlap, guard = 1 } = {}) {
  const na = a.length, nb = b.length, none = { lag: 0, score: 0, second: 0 };
  if (!na || !nb) return none;
  // Very short overlaps match by chance, so at least a quarter of the shorter recording must overlap.
  const need = Math.max(2, Math.min(minOverlap ?? Math.max(16, Math.round(Math.min(na, nb) / 4)), na, nb));
  let size = 1; while (size < na + nb) size *= 2;
  const mean = (x) => x.reduce((s, v) => s + v, 0) / x.length, ma = mean(a), mb = mean(b);
  const ar = new Float64Array(size), ai = new Float64Array(size), br = new Float64Array(size), bi = new Float64Array(size);
  for (let i = 0; i < na; i++) ar[i] = a[i] - ma;
  for (let i = 0; i < nb; i++) br[i] = b[i] - mb;
  const sums = (x, n) => { const s = new Float64Array(n + 1), q = new Float64Array(n + 1); for (let i = 0; i < n; i++) { s[i + 1] = s[i] + x[i]; q[i + 1] = q[i] + x[i] * x[i]; } return [s, q]; };
  const [sa, qa] = sums(ar, na), [sb, qb] = sums(br, nb);
  fft(ar, ai); fft(br, bi);
  for (let i = 0; i < size; i++) { const r = ar[i] * br[i] + ai[i] * bi[i], m = ai[i] * br[i] - ar[i] * bi[i]; ar[i] = r; ai[i] = m; }
  fft(ar, ai, true);
  const lo = -Math.min(maxLag, nb - need), hi = Math.min(maxLag, na - need);
  if (hi < lo) return none;
  const r = new Float64Array(hi - lo + 1);
  for (let lag = lo; lag <= hi; lag++) {
    const from = Math.max(0, -lag), to = Math.min(nb, na - lag), n = to - from; if (n < need) continue;
    const x = sa[to + lag] - sa[from + lag], y = sb[to] - sb[from];
    const xx = qa[to + lag] - qa[from + lag] - (x * x) / n, yy = qb[to] - qb[from] - (y * y) / n;
    // A part with no change in loudness (silence, a steady tone) says nothing about timing.
    if (xx / n < 1e-6 || yy / n < 1e-6) continue;
    r[lag - lo] = (ar[(lag + size) % size] / size - (x * y) / n) / Math.sqrt(xx * yy);
  }
  let best = 0; for (let i = 1; i < r.length; i++) if (r[i] > r[best]) best = i;
  if (r[best] <= 0) return none;
  let second = 0; for (let i = 0; i < r.length; i++) if (Math.abs(i - best) > guard && r[i] > second) second = r[i];
  // A parabola through the peak and its neighbours gives the time between two samples.
  const l = r[best - 1] ?? r[best], m = r[best], n = r[best + 1] ?? r[best], bend = l - 2 * m + n;
  return { lag: best + lo + (bend < 0 ? (0.5 * (l - n)) / bend : 0), score: Math.min(1, m), second };
}

// Angle clips are named "<multicam> · Cam <number>", which survives cutting and saving.
export const angleLabel = (name, angle) => `${name} · Cam ${angle}`;
export const audioLabel = (name) => `${name} · Audio`;
export function readLabel(label) { const m = /^(.*) · Cam (\d+)$/.exec(label || ''); return m && { name: m[1], angle: +m[2] }; }

// Which angle to show in each section. levels[s][i] is the loudness of angle i + 1 in section s, or null when
// it has no footage there. A new angle must be clearly louder, so the picture does not flicker.
export function pickLoudest(levels, margin = 1.15) {
  let last = 0;
  return levels.map((row) => {
    let best = 0;
    row.forEach((v, i) => { if (v != null && (!best || v > row[best - 1])) best = i + 1; });
    if (last && best && row[last - 1] != null && row[best - 1] <= row[last - 1] * margin) best = last;
    return (last = best || last);
  });
}
// Takes turns, passing over angles without footage.
export function pickRotating(present) {
  let last = 0;
  return present.map((row) => { for (let k = 0; k < row.length; k++) { const i = (last + k) % row.length; if (row[i]) return (last = i + 1); } return last; });
}
