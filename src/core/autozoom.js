// Smart zoom for screen recordings: zoom in where something happens (clicks, the pointer resting after it moved),
// follow the pointer gently while zoomed, and zoom out when the action moves far away or stops.
// Pure functions on the pointer data saved with a recording. Times are seconds in the recording, positions 0..1.
// The result is camera keys { t, z, cx, cy, ease }: zoom level and the point of the picture in the middle.

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const ZOOM_DEFAULTS = { zoom: 1.8, lead: 0.6, ramp: 0.7, hold: 1.4, gap: 2.2, reach: 0.32, dwell: 0.7, still: 0.025, deadZone: 0.55, step: 0.25, onlyClicks: false, minPan: 0.02 };

// The pointer at time t, between samples.
export function pointerAt(samples, t) {
  if (!samples.length) return { x: 0.5, y: 0.5 }; let lo = 0, hi = samples.length - 1;
  if (t <= samples[0].t) return samples[0]; if (t >= samples[hi].t) return samples[hi];
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (samples[m].t <= t) lo = m; else hi = m; }
  const a = samples[lo], b = samples[hi], k = (t - a.t) / (b.t - a.t || 1); return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
}
const inside = (q) => q.x >= 0 && q.x <= 1 && q.y >= 0 && q.y <= 1;

// Moments worth zooming on: every click, and each time the pointer comes to rest after moving.
export function activity(samples, clicks = [], o = ZOOM_DEFAULTS) {
  const ev = clicks.filter(inside).map((c) => ({ t: c.t, x: c.x, y: c.y, kind: 'click' }));
  if (!o.onlyClicks && samples.length > 2) {
    let i = 0;
    while (i < samples.length - 1) {
      let j = i; while (j + 1 < samples.length && dist(samples[j + 1], samples[i]) <= o.still) j++;
      const moved = i > 0 && dist(samples[Math.max(0, i - Math.round(0.6 / Math.max(1e-3, samples[1].t - samples[0].t)))], samples[i]) > o.still * 3;
      if (samples[j].t - samples[i].t >= o.dwell && moved && inside(samples[i])) ev.push({ t: samples[i].t, x: samples[i].x, y: samples[i].y, kind: 'rest' });
      i = Math.max(j, i + 1);
    }
  }
  return ev.sort((a, b) => a.t - b.t);
}

// Groups of nearby moments; each becomes one zoomed stretch.
export function segments(events, o = ZOOM_DEFAULTS) {
  const out = [];
  for (const e of events) {
    const s = out.at(-1), c = s && { x: s.pts.reduce((z, p) => z + p.x, 0) / s.pts.length, y: s.pts.reduce((z, p) => z + p.y, 0) / s.pts.length };
    if (s && e.t - s.end <= o.gap && dist(e, c) <= o.reach) { s.end = e.t; s.pts.push(e); } else out.push({ start: e.t, end: e.t, pts: [e] });
  }
  return out.map((s) => ({ ...s, from: s.start - o.lead, to: s.end + o.hold }));
}

// Camera centre that follows the pointer only when it leaves the middle part of the zoomed view.
function follow(samples, from, to, z, start, o) {
  const half = 0.5 / z, dz = half * o.deadZone, keys = []; let c = { ...start };
  const fit = (q) => ({ x: clamp(q.x, half, 1 - half), y: clamp(q.y, half, 1 - half) }); c = fit(c); keys.push({ t: from, ...c });
  for (let t = from + o.step; t < to; t += o.step) {
    const p = pointerAt(samples, t); if (!inside(p)) continue;
    const dx = p.x - c.x, dy = p.y - c.y, n = { x: c.x + Math.sign(dx) * Math.max(0, Math.abs(dx) - dz), y: c.y + Math.sign(dy) * Math.max(0, Math.abs(dy) - dz) }, f = fit(n);
    if (dist(f, keys.at(-1)) >= o.minPan) { keys.push({ t, ...f }); } c = f;
  }
  return { keys, last: c };
}

// zooms: keyboard zooms made while recording, [{ t, level, x, y }]; level 1 or less means back to full view.
export function planZoom(data, opts = {}) {
  const o = { ...ZOOM_DEFAULTS, ...opts }, samples = data.samples || [], end = samples.at(-1)?.t ?? 0, out = [];
  const manual = (data.zooms || []).slice().sort((a, b) => a.t - b.t), spans = [];
  for (let i = 0; i < manual.length; i++) { const m = manual[i], next = manual[i + 1]?.t ?? end; if (m.level > 1.01 && next > m.t) spans.push({ from: m.t, to: next, z: Math.min(4, m.level), x: m.x, y: m.y, manual: true }); }
  let auto = o.auto === false ? [] : segments(activity(samples, data.clicks || [], o), o).map((s) => ({ from: Math.max(0, s.from), to: Math.min(end, s.to), z: o.zoom, x: s.pts.reduce((z, p) => z + p.x, 0) / s.pts.length, y: s.pts.reduce((z, p) => z + p.y, 0) / s.pts.length }));
  auto = auto.filter((s) => s.to - s.from > 0.8 && !spans.some((m) => s.from < m.to + o.ramp && s.to > m.from - o.ramp));
  // Stretches close together become one, so the camera pans instead of zooming out and in again.
  const all = [...spans, ...auto].sort((a, b) => a.from - b.from), merged = [];
  for (const s of all) { const p = merged.at(-1); if (p && !p.manual && !s.manual && s.from - p.to < o.ramp * 2) { p.to = Math.max(p.to, s.to); } else merged.push({ ...s }); }
  for (const s of merged) {
    const inAt = s.manual ? s.from : Math.max(0, s.from), f = follow(samples, inAt + (s.manual ? o.ramp * 0.6 : o.ramp), s.to, s.z, { x: s.x, y: s.y }, o);
    out.push({ t: Math.max(0, inAt), z: 1, cx: f.keys[0].x, cy: f.keys[0].y, ease: 'ease' });
    for (const k of f.keys) out.push({ t: k.t, z: s.z, cx: k.x, cy: k.y, ease: 'ease' });
    out.push({ t: s.to, z: s.z, cx: f.last.x, cy: f.last.y, ease: 'ease' }, { t: Math.min(end, s.to + o.ramp), z: 1, cx: f.last.x, cy: f.last.y, ease: 'ease' });
  }
  return out.filter((k, i) => i === 0 || k.t > out[i - 1].t + 1e-3);
}

// The camera of a new recording. Nothing moves unless the person zooms with the keyboard or follow is on.
// follow off: a keyboard zoom goes to where the pointer was and stays still there.
// follow on: while zoomed, the picture glides after the pointer. auto: zoomed from the start; otherwise only between
// the zoom in and zoom out keys. The movement is a damped spring, so it starts and stops softly.
export function planCamera(data, opts = {}) {
  const o = { zoom: 1.25, follow: false, auto: false, speed: 4.5, deadZone: 0.45, tolerance: 0.0006, ...opts }, samples = data.samples || [], zooms = (data.zooms || []).slice().sort((a, b) => a.t - b.t);
  const end = Math.max(samples.at(-1)?.t ?? 0, zooms.length ? zooms.at(-1).t + 2 : 0), auto = o.auto && o.follow && end > 0;
  const steps = [...(auto ? [{ t: Math.min(0.4, end / 4), level: o.zoom, ...at(samples, 0.4) }] : []), ...zooms]; if (!steps.length) return [];
  if (auto && end > 5) steps.push({ t: end - 1.2, level: 1, x: 0.5, y: 0.5 }); steps.sort((a, b) => a.t - b.t);
  const dt = 1 / 30, w = o.speed, v = [0, 0, 0], s = [1, 0, 0]; let level = 1, goal = { x: 0.5, y: 0.5 }, n = 0; const raw = [];
  const fit = (q) => { const half = 0.5 / level; return { x: clamp(q.x, half, 1 - half), y: clamp(q.y, half, 1 - half) }; };
  for (let i = 0; i * dt <= end + 1e-6; i++) {
    const t = i * dt;
    while (n < steps.length && steps[n].t <= t + 1e-6) { const q = steps[n++], out = q.level < level; level = clamp(q.level, 1, 4); if (!out) goal = { x: q.x, y: q.y }; goal = fit(goal); }
    if (o.follow && level > 1) { const p = at(samples, t); if (inside(p)) { const dz = (0.5 / level) * o.deadZone, dx = p.x - goal.x, dy = p.y - goal.y; goal = fit({ x: goal.x + Math.sign(dx) * Math.max(0, Math.abs(dx) - dz), y: goal.y + Math.sign(dy) * Math.max(0, Math.abs(dy) - dz) }); } }
    // Zoom and shift move together, and the shift never passes the edge of the picture.
    const to = [level, (goal.x - 0.5) * level, (goal.y - 0.5) * level], m = (s[0] - 1) / 2;
    raw.push([t, s[0], clamp(s[1], -m, m), clamp(s[2], -m, m)]);
    for (let k = 0; k < 3; k++) { const e = Math.exp(-w * dt), d = s[k] - to[k], j = (v[k] + w * d) * dt; v[k] = (v[k] - w * j) * e; s[k] = to[k] + (d + j) * e; }
    if (s[0] < 1) s[0] = 1;
  }
  return thin(raw, o.tolerance).map(([t, z, x, y]) => ({ t, z, cx: 0.5 + x / z, cy: 0.5 + y / z, ease: 'linear' }));
}
const at = (samples, t) => { const q = pointerAt(samples, t); return { x: q.x, y: q.y }; };
// Keeps only the points needed to redraw the path with straight lines, within the tolerance.
function thin(pts, tol) {
  const out = [pts[0]]; let a = pts[0], lo = [-Infinity, -Infinity, -Infinity], hi = [Infinity, Infinity, Infinity];
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i], slope = (k) => (p[k + 1] - a[k + 1]) / (p[0] - a[0]);
    if ([0, 1, 2].some((k) => slope(k) < lo[k] || slope(k) > hi[k])) { a = pts[i - 1]; out.push(a); lo = lo.map(() => -Infinity); hi = hi.map(() => Infinity); }
    const d = tol / (p[0] - a[0]); for (let k = 0; k < 3; k++) { lo[k] = Math.max(lo[k], slope(k) - d); hi[k] = Math.min(hi[k], slope(k) + d); }
  }
  if (pts.length > 1) out.push(pts.at(-1)); return out;
}

// Follow the pointer the whole time at one zoom level (for vertical clips made from a wide recording).
export function planFollow(data, opts = {}) {
  const o = { ...ZOOM_DEFAULTS, deadZone: 0.35, ...opts }, samples = data.samples || []; if (!samples.length) return [];
  const z = Math.max(1, opts.zoom || 1.6), f = follow(samples, samples[0].t, samples.at(-1).t, z, samples.find(inside) || { x: 0.5, y: 0.5 }, o);
  return f.keys.map((k) => ({ t: k.t, z, cx: k.x, cy: k.y, ease: 'ease' }));
}

// Follow one person among several: start with the face nearest the chosen point, then each frame take the face
// nearest the last place (if it is not too far); hold the last place while the face is missing.
export function pickPerson(frames, start, { maxJump = 0.18, smooth = 3 } = {}) {
  let cur = null; const out = [];
  for (const f of frames) {
    const list = f.faces || []; if (!cur) { const first = list.slice().sort((a, b) => dist(a, start) - dist(b, start))[0]; if (first && dist(first, start) < 0.25) cur = first; }
    else { const n = list.slice().sort((a, b) => dist(a, cur) - dist(b, cur))[0]; if (n && dist(n, cur) <= maxJump) cur = n; }
    if (cur) out.push({ t: f.t, x: cur.x, y: cur.y, w: cur.w, h: cur.h });
  }
  return out.map((q, i) => { const w = out.slice(Math.max(0, i - smooth), i + smooth + 1); return { ...q, x: w.reduce((z, p) => z + p.x, 0) / w.length, y: w.reduce((z, p) => z + p.y, 0) / w.length }; });
}
