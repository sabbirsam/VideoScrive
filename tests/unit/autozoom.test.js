import test from 'node:test'; import assert from 'node:assert/strict';
import { planZoom, planFollow, planCamera, activity, segments, pointerAt } from '../../src/core/autozoom.js';
import { layoutOf, placeIn, cropTo } from '../../src/core/screens.js';

// 20 s of pointer: still in the middle, then a move to the top-left with two clicks at 6 s and 7 s, then far right.
const samples = []; for (let t = 0; t <= 20; t += 1 / 30) { const x = t < 5 ? 0.5 : t < 9 ? 0.2 : 0.85, y = t < 5 ? 0.5 : t < 9 ? 0.25 : 0.8; samples.push({ t: +t.toFixed(3), x, y }); }
const clicks = [{ t: 6, x: 0.2, y: 0.25 }, { t: 7, x: 0.21, y: 0.26 }];

test('no activity means no zoom', () => {
  const still = samples.map((s) => ({ ...s, x: 0.5, y: 0.5 }));
  assert.deepEqual(planZoom({ samples: still, clicks: [] }), []);
});

test('clicks close together make one zoom on that area, eased in and out, inside the picture', () => {
  const keys = planZoom({ samples, clicks }, { onlyClicks: true });
  assert.ok(keys.length >= 4); assert.equal(keys[0].z, 1); assert.equal(keys.at(-1).z, 1);
  const zoomed = keys.filter((k) => k.z > 1.5); assert.ok(zoomed.length >= 2);
  assert.ok(zoomed.every((k) => k.t >= 5 && k.t <= 9.5), 'zoom stays around the clicks ' + JSON.stringify(zoomed.map((k) => k.t)));
  const half = 0.5 / 1.8; assert.ok(zoomed.every((k) => k.cx >= half - 1e-9 && k.cx <= 1 - half + 1e-9 && k.cy >= half - 1e-9), 'camera stays inside the picture');
  assert.ok(Math.abs(zoomed[0].cx - half) < 0.05 && Math.abs(zoomed[0].cy - half) < 0.05, 'zoom goes to the top-left corner ' + JSON.stringify(zoomed[0]));
  assert.ok(keys.every((k) => k.ease === 'ease'));
});

test('resting after a move counts as activity; far apart groups stay separate', () => {
  const ev = activity(samples, clicks); assert.ok(ev.some((e) => e.kind === 'rest' && e.t > 8.9), 'rest at the far right found');
  const segs = segments(ev); assert.ok(segs.length >= 2);
});

test('keyboard zooms made while recording win over automatic ones', () => {
  const keys = planZoom({ samples, clicks, zooms: [{ t: 10, level: 2.5, x: 0.85, y: 0.8 }, { t: 14, level: 1, x: 0.85, y: 0.8 }] });
  const k = keys.filter((q) => q.z === 2.5); assert.ok(k.length >= 2 && k[0].t >= 10 && k.at(-1).t <= 14.01, JSON.stringify(k.map((q) => q.t)));
  assert.ok(keys.filter((q) => q.z > 1 && q.t > 10 && q.t < 14).every((q) => q.z === 2.5), 'no automatic zoom inside the keyboard zoom');
});

test('follow keeps the pointer in view at one zoom', () => {
  const keys = planFollow({ samples }, { zoom: 2 }); assert.ok(keys.length >= 2 && keys.every((k) => k.z === 2));
  for (const t of [3, 7, 15]) { const p = pointerAt(samples, t), k = keys.filter((q) => q.t <= t).at(-1); assert.ok(Math.abs(p.x - k.cx) <= 0.25 + 0.03 && Math.abs(p.y - k.cy) <= 0.25 + 0.03, `pointer out of view at ${t}`); }
});

test('desktop layout of several screens', () => {
  const l = layoutOf([{ id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 } }, { id: 2, bounds: { x: 1920, y: -200, width: 1280, height: 1024 } }]);
  assert.deepEqual(l.bounds, { x: 0, y: -200, width: 3200, height: 1280 });
  assert.equal(l.screens[1].x, 0.6); assert.equal(l.screens[0].y, 200 / 1280);
});

test('placing screens side by side and cropping to an area', () => {
  // Two equal screens side by side in a 16:9 frame: each takes half the width, centred vertically.
  const a = placeIn({ x: 0, y: 0, w: 0.5, h: 1, lw: 3840, lh: 1080 }, { width: 1920, height: 1080 }, 1920, 1080);
  assert.equal(a.scale, 0.5); assert.equal(a.x, -0.25); assert.equal(a.y, 0);
  // The middle quarter of a recording fills the frame at 2x.
  const c = cropTo({ x: 0.25, y: 0.25, w: 0.5, h: 0.5 }, { width: 1920, height: 1080 }, 1920, 1080);
  assert.equal(c.scale, 2); assert.equal(c.x, 0); assert.equal(c.cropL, 0.25); assert.equal(c.cropB, 0.25);
  // The top-left quarter moves right and down.
  const d = cropTo({ x: 0, y: 0, w: 0.5, h: 0.5 }, { width: 1920, height: 1080 }, 1920, 1080); assert.equal(d.x, 0.5); assert.equal(d.y, 0.5);
});

test('following one person among several', async () => {
  const { pickPerson } = await import('../../src/core/autozoom.js');
  // Two people; the chosen one (left) walks right, the other stays; one frame misses the chosen face.
  const frames = []; for (let i = 0; i < 20; i++) frames.push({ t: i / 4, faces: i === 8 ? [{ x: 0.8, y: 0.5, w: 0.1, h: 0.15 }] : [{ x: 0.2 + i * 0.02, y: 0.5, w: 0.1, h: 0.15 }, { x: 0.8, y: 0.5, w: 0.1, h: 0.15 }] });
  const path = pickPerson(frames, { x: 0.2, y: 0.5 }, { smooth: 0 });
  assert.equal(path.length, 20); assert.ok(path.every((q) => q.x < 0.65), 'jumped to the other person ' + JSON.stringify(path.map((q) => q.x)));
  assert.ok(path.at(-1).x > 0.55);
});

test('recording camera: still by default, smooth keyboard zoom, follow only when on, never past the edge', () => {
  assert.deepEqual(planCamera({ samples, clicks }), []); assert.deepEqual(planCamera({ samples, clicks }, { follow: true }), []);
  const val = (keys, t) => { const i = keys.findIndex((k) => k.t >= t), b = keys[i < 0 ? keys.length - 1 : i], a = keys[Math.max(0, i - 1)], f = b.t > a.t ? (t - a.t) / (b.t - a.t) : 0, off = (k, p) => (k[p] - 0.5) * k.z, mix = (x, y) => x + (y - x) * f; return { z: mix(a.z, b.z), x: mix(off(a, 'cx'), off(b, 'cx')), y: mix(off(a, 'cy'), off(b, 'cy')) }; };
  const check = (keys) => { let p = val(keys, 0); for (let t = 0; t < 20; t += 1 / 30) { const q = val(keys, t), m = (q.z - 1) / 2 + 0.002; assert.ok(Math.abs(q.x) <= m && Math.abs(q.y) <= m, 'edge shows at ' + t); assert.ok(Math.abs(q.z - p.z) < 0.05 && Math.abs(q.x - p.x) < 0.05, 'jump at ' + t); p = q; } };
  const zooms = [{ t: 6, level: 1.5, x: 0.2, y: 0.25 }, { t: 8, level: 1.75, x: 0.2, y: 0.25 }, { t: 14, level: 1, x: 0.85, y: 0.8 }];
  const still = planCamera({ samples, zooms }); check(still); assert.equal(val(still, 5).z, 1); assert.ok(Math.abs(val(still, 7.9).z - 1.5) < 0.01); assert.ok(val(still, 8.3).z > 1.49, 'no dip between two zooms'); assert.ok(val(still, 13).x < 0, 'stays where it was zoomed'); assert.ok(Math.abs(val(still, 18).z - 1) < 0.01);
  const keys = planCamera({ samples, zooms }, { follow: true }); check(keys); assert.ok(val(keys, 13).x > 0.1, 'follows the pointer to the right'); assert.equal(val(keys, 5).z, 1);
  const auto = planCamera({ samples }, { follow: true, auto: true, zoom: 1.25 }); check(auto); assert.ok(Math.abs(val(auto, 4).z - 1.25) < 0.01 && val(auto, 8).x < 0 && val(auto, 15).x > 0); assert.ok(auto.length < 120, 'too many keys ' + auto.length);
});
