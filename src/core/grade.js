// Colour grading beyond the basic sliders. Everything here depends only on a pixel's own colour, so it is baked into one lookup table.
export const HUES = { red: 0, orange: 30, yellow: 60, green: 120, cyan: 180, blue: 235, purple: 275, magenta: 315 };
export const ZONES = { black: 0.02, dark: 0.16, shadow: 0.34, light: 0.58, highlight: 0.8, specular: 0.97 };
export const WHEELS = ['shadows', 'midtones', 'highlights'], CHANNELS = ['y', 'r', 'g', 'b'], HUE_CURVES = ['sat', 'hue', 'lum'];
// Clip parts that can be switched off without losing their settings, and the properties in each.
export const SECTIONS = {
  transform: ['x', 'y', 'scale', 'scaleX', 'scaleY', 'rotation', 'anchorX', 'anchorY', 'tiltX', 'tiltY', 'radius'], compositing: ['opacity'], shadow: ['shadow', 'shadowSize'],
  color: ['temperature', 'tint', 'vibrance', 'saturation', 'hue'], light: ['exposure', 'brightness', 'contrast', 'highlights', 'shadows', 'whites', 'blacks'], adjust: ['sharpen', 'vignette'], lut: [], hsl: [], curves: [], hueCurves: [], wheels: [], hdr: [],
};
export const SECTION_OF = Object.fromEntries(Object.entries(SECTIONS).flatMap(([s, l]) => l.map((k) => [k, s])));
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); }, L = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

// Smooth curve through points that never overshoots between them.
export function curveFn(points) {
  const p = [...points].sort((a, b) => a[0] - b[0]).filter((q, i, l) => !i || q[0] - l[i - 1][0] > 1e-4), n = p.length; if (!n) return (x) => x; if (n === 1) return () => p[0][1];
  const d = [], m = []; for (let i = 0; i < n - 1; i++) d.push((p[i + 1][1] - p[i][1]) / (p[i + 1][0] - p[i][0]));
  for (let i = 0; i < n; i++) m.push(i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]));
  return (x) => { if (x <= p[0][0]) return p[0][1]; if (x >= p[n - 1][0]) return p[n - 1][1]; let i = 0; while (x > p[i + 1][0]) i++; const w = p[i + 1][0] - p[i][0], t = (x - p[i][0]) / w, a = t * t, b = a * t; return (2 * b - 3 * a + 1) * p[i][1] + (b - 2 * a + t) * w * m[i] + (3 * a - 2 * b) * p[i + 1][1] + (b - a) * w * m[i + 1]; };
}
// The same curve over the hue circle, so both ends meet.
export const hueFn = (points) => { if (!points?.length) return () => 0; const p = [...points].sort((a, b) => a[0] - b[0]); return curveFn([...p.map(([x, y]) => [x - 1, y]), ...p, ...p.map(([x, y]) => [x + 1, y])]); };
export function toHSL([r, g, b]) { const x = Math.max(r, g, b), n = Math.min(r, g, b), l = (x + n) / 2, d = x - n; if (d < 1e-6) return [0, 0, l]; return [((x === r ? (g - b) / d + 6 : x === g ? (b - r) / d + 2 : (r - g) / d + 4) / 6) % 1, d / (1 - Math.abs(2 * l - 1) || 1e-6), l]; }
export function fromHSL([h, s, l]) { const f = (n) => { const k = (n + h * 12) % 12; return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)); }; return [f(0), f(8), f(4)]; }
const centers = Object.values(HUES), names = Object.keys(HUES);
// How much each named hue applies at an angle. Neighbours always add up to 1.
function hueWeights(deg) { const w = new Array(8).fill(0); for (let i = 0; i < 8; i++) { const a = centers[i], b = i === 7 ? 360 : centers[i + 1]; if (deg >= a && deg < b) { const t = smooth(a, b, deg); w[i] = 1 - t; w[(i + 1) % 8] += t; break; } } return w; }

// The basic sliders, matching the picture engine's own shader.
function basic(c, p) {
  const v = (k) => p[k] || 0; let r = c.map((x) => x * 2 ** (v('exposure') * 2)); r = [r[0] * (1 + v('temperature') * 0.25), r[1] * (1 - v('tint') * 0.2), r[2] * (1 - v('temperature') * 0.25)];
  let l = L(r); const add = v('shadows') * 0.35 * (1 - smooth(0, 0.55, l)) * (l + 0.08) + v('highlights') * 0.35 * smooth(0.45, 1, l) * (1.1 - l * 0.3) + v('brightness') * 0.35 * (1 - (2 * clamp(l) - 1) ** 2 * 0.6) + v('whites') * 0.3 * smooth(0.6, 1, l) + v('blacks') * 0.25 * (1 - smooth(0, 0.35, l));
  const k = v('contrast') > 0 ? 1 + v('contrast') * 1.5 : 1 + v('contrast') * 0.8; r = r.map((x) => Math.max(0, (x + add - 0.5) * k + 0.5)); l = L(r); r = r.map((x) => l + (x - l) * (1 + v('saturation')));
  const s = clamp(Math.max(...r) - Math.min(...r)); r = r.map((x) => l + (x - l) * (1 + v('vibrance') * (1 - s)));
  if (v('hue')) { const h = (v('hue') * Math.PI) / 180, C = Math.cos(h), S = Math.sin(h), q = 0.57735, d = q * (r[0] + r[1] + r[2]) * (1 - C) * q, [a, b, e] = r; r = [a * C + q * (e - b) * S + d, b * C + q * (a - e) * S + d, e * C + q * (b - a) * S + d]; }
  return r.map((x) => clamp(x));
}
const on = (off, k) => !off?.includes(k), some = (o) => !!o && Object.values(o).some((x) => (typeof x === 'object' ? some(x) : x));
const bent = (c) => !!c && Object.values(c).some((l) => l?.some(([x, y]) => Math.abs(x - y) > 1e-4));
// True when there is anything to do.
export function hasGrade(g, off) { return !!g && ((on(off, 'hsl') && some(g.hsl)) || (on(off, 'curves') && bent(g.curves)) || (on(off, 'hueCurves') && Object.values(g.hueCurves || {}).some((l) => l?.some((q) => q[1]))) || (on(off, 'wheels') && some(g.wheels)) || (on(off, 'hdr') && some(g.hdr))); }
export function gradeFn(g = {}, props = null, off = null) {
  const steps = [];
  if (props) { const p = Object.fromEntries(Object.entries(props).filter(([k]) => on(off, SECTION_OF[k]))); if (some(p)) steps.push((c) => basic(c, p)); }
  if (on(off, 'hdr') && some(g.hdr)) { const z = Object.entries(ZONES).map(([k, m]) => [m, g.hdr[k] || 0]); steps.push((c) => { const l = L(c); let e = 0, n = 0; for (const [m, v] of z) { const w = Math.exp(-(((l - m) / 0.13) ** 2)); e += w * v; n += w; } return c.map((x) => clamp(x * 2 ** ((e / (n || 1)) * 1.6))); }); }
  if (on(off, 'wheels') && some(g.wheels)) { const w = (k, i) => { const q = g.wheels[k] || {}; return (q[['r', 'g', 'b'][i]] || 0) + (q.l || 0); }, s = [0, 1, 2].map((i) => [w('shadows', i), w('midtones', i), w('highlights', i)]); steps.push((c) => c.map((x, i) => clamp(clamp(x + s[i][0] * 0.35 * (1 - x) ** 2) ** (2 ** (-s[i][1] * 1.2)) * (1 + s[i][2] * 0.5)))); }
  if (on(off, 'curves') && bent(g.curves)) { const f = CHANNELS.map((k) => (g.curves[k]?.length ? curveFn(g.curves[k]) : (x) => x)); steps.push((c) => c.map((x, i) => clamp(f[i + 1](clamp(f[0](x)))))); }
  const hsl = on(off, 'hsl') && some(g.hsl), hc = on(off, 'hueCurves') && g.hueCurves;
  if (hsl || hc) { const cs = hueFn(hc && hc.sat), ch = hueFn(hc && hc.hue), cl = hueFn(hc && hc.lum); steps.push((c) => { const [h, s, l] = toHSL(c); if (s < 1e-4) return c; let dh = ch(h) * 60, ds = cs(h), dl = cl(h); if (hsl) hueWeights(h * 360).forEach((w, i) => { const q = w && g.hsl[names[i]]; if (q) { dh += w * (q.h || 0) * 45; ds += w * (q.s || 0); dl += w * (q.l || 0); } }); const m = Math.min(1, s * 2); return fromHSL([(((h + (dh * m) / 360) % 1) + 1) % 1, clamp(s * (1 + ds)), clamp(l + dl * 0.35 * m)]).map((x) => clamp(x)); }); }
  return (c) => { for (const f of steps) c = f(c); return c; };
}
export function bake(fn, n = 33) { const data = new Float32Array(n * n * n * 4), k = 1 / (n - 1); for (let b = 0; b < n; b++) for (let g = 0; g < n; g++) for (let r = 0; r < n; r++) { const i = (g * n * n + b * n + r) * 4, c = fn([r * k, g * k, b * k]); data[i] = c[0]; data[i + 1] = c[1]; data[i + 2] = c[2]; data[i + 3] = 1; } return { n, float: data, width: n * n, height: n }; }
