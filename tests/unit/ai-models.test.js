import test from 'node:test'; import assert from 'node:assert/strict';
import { MODELS, pickImageProvider, imageRequest, imageFromReply, NO_IMAGE_KEY } from '../../src/main/feat-ai.js';
import { otsu, maskStats, tiles } from '../../src/renderer/feat-ai.js';

const P = (id, keys = 1, extra = {}) => ({ id, keys: Array.from({ length: keys }, (_, i) => ({ id: id + i, sealed: 'x' })), ...extra });

test('only permissively licensed models are on the download list', () => {
  for (const m of Object.values(MODELS)) { assert.match(m.licence, /^(Apache-2\.0|MIT)$/); assert.ok(m.files.includes('config.json') && m.files.some((f) => f.endsWith('.onnx')) && m.mb > 0); assert.ok(!/briaai|rmbg/i.test(m.repo)); }
});
test('picture provider: asked for, active, first with a key, or a clear message', () => {
  const list = [P('anthropic'), P('openai', 0), P('gemini'), P('xai')];
  assert.equal(pickImageProvider(list, { active: 'anthropic' }).id, 'gemini');
  assert.equal(pickImageProvider(list, { active: 'xai' }).id, 'xai');
  assert.equal(pickImageProvider(list, { want: 'xai', active: 'gemini' }).id, 'xai');
  assert.throws(() => pickImageProvider(list, { want: 'openai' }), /no OpenAI key/);
  assert.throws(() => pickImageProvider([P('anthropic'), P('openai', 0)], {}), (e) => e.message === NO_IMAGE_KEY && /AI settings/.test(e.message));
  assert.throws(() => pickImageProvider([P('openai', 1)].map((p) => ({ ...p, keys: [{ id: 'a', off: true }] })), {}), /AI settings/);
  assert.throws(() => pickImageProvider(list, { want: 'groq' }), /cannot make pictures/);
  assert.throws(() => pickImageProvider([P('custom', 1, { baseURL: 'http://x' })], {}), /AI settings/, 'custom needs a model name');
  assert.equal(pickImageProvider([P('custom', 1, { baseURL: 'http://x' })], { model: 'flux' }).id, 'custom');
});
test('picture requests put the key only in a header', () => {
  const o = imageRequest(P('openai'), 'sk-secret', { prompt: 'cat', size: 'wide' }); assert.equal(o.url, 'https://api.openai.com/v1/images/generations'); assert.equal(o.headers.authorization, 'Bearer sk-secret'); assert.equal(o.body.size, '1536x1024'); assert.equal(o.body.model, 'gpt-image-1'); assert.ok(!o.url.includes('secret') && !JSON.stringify(o.body).includes('secret'));
  const g = imageRequest(P('gemini', 1, { baseURL: 'https://generativelanguage.googleapis.com/v1beta/openai/' }), 'AIza-k', { prompt: 'cat', size: 'tall' }); assert.equal(g.url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent'); assert.equal(g.headers['x-goog-api-key'], 'AIza-k'); assert.equal(g.body.generationConfig.imageConfig.aspectRatio, '9:16'); assert.ok(!g.url.includes('AIza'));
  const x = imageRequest(P('xai'), 'k', { prompt: 'cat' }); assert.equal(x.url, 'https://api.x.ai/v1/images/generations'); assert.equal(x.body.size, undefined); assert.equal(x.body.response_format, 'b64_json');
});
test('pictures are found in each kind of reply', () => {
  assert.equal(imageFromReply(P('openai'), { data: [{ b64_json: 'AAA' }] }).b64, 'AAA'); assert.equal(imageFromReply(P('xai'), { data: [{ url: 'https://x/y.png' }] }).url, 'https://x/y.png');
  assert.throws(() => imageFromReply(P('openai'), { data: [{ url: 'http://insecure' }] }), /no picture/);
  assert.equal(imageFromReply(P('gemini'), { candidates: [{ content: { parts: [{ text: 'here' }, { inlineData: { mimeType: 'image/png', data: 'BBB' } }] } }] }).b64, 'BBB');
  assert.throws(() => imageFromReply(P('gemini'), { candidates: [{ finishReason: 'SAFETY', content: { parts: [] } }] }), /SAFETY/);
});
test('Otsu splits two groups of depth values', () => {
  const v = new Float32Array(1000); for (let i = 0; i < 1000; i++) v[i] = i < 600 ? 0.1 + (i % 10) * 0.01 : 0.8 + (i % 10) * 0.01; const t = otsu(v); assert.ok(t > 0.2 && t <= 0.8, String(t));
});
test('mask area, box and a middle that lies on the mask', () => {
  const w = 10, h = 10, m = new Uint8Array(100); for (let y = 2; y < 6; y++) for (let x = 3; x < 8; x++) m[y * w + x] = 1; const s = maskStats(m, w, h); assert.equal(s.area, 20); assert.deepEqual(s.box, { x0: 3, y0: 2, x1: 8, y1: 6 }); assert.equal(s.cx, 5); assert.equal(s.cy, 3.5);
  const ring = new Uint8Array(100); for (let i = 0; i < 10; i++) { ring[i] = 1; ring[90 + i] = 1; ring[i * 10] = 1; ring[i * 10 + 9] = 1; } const r = maskStats(ring, w, h); assert.ok(ring[Math.round(r.cy) * w + Math.round(r.cx)] === 1, 'middle moved onto the ring');
  assert.equal(maskStats(new Uint8Array(100), w, h).area, 0);
});
test('upscale tiles cover the picture once, with margins inside it', () => {
  const W = 300, H = 170, seen = new Uint8Array(W * H); for (const t of tiles(W, H)) { assert.ok(t.ax >= 0 && t.ay >= 0 && t.ax + t.aw <= W && t.ay + t.ah <= H && t.ax <= t.x && t.ay <= t.y && t.ax + t.aw >= t.x + t.w); for (let y = t.y; y < t.y + t.h; y++) for (let x = t.x; x < t.x + t.w; x++) seen[y * W + x]++; }
  assert.ok(seen.every((v) => v === 1));
});
test('cut-out masks move along the path between key frames', async () => {
  const { maskShift } = await import('../../src/renderer/feat-ai.js'), A = {}, B = {}, keys = [{ t: 0, mask: A, cx: 0.2, cy: 0.5 }, { t: 0.25, mask: B, cx: 0.4, cy: 0.5 }, { t: 0.5, mask: null }];
  let s = maskShift(keys, 0.05); assert.equal(s.key.mask, A); assert.ok(Math.abs(s.dx - 0.04) < 1e-9 && s.dy === 0);
  s = maskShift(keys, 0.2); assert.equal(s.key.mask, B); assert.ok(Math.abs(s.dx + 0.04) < 1e-9);
  assert.equal(maskShift(keys, 0.49), null, 'lost: nothing shown'); s = maskShift(keys, 0.3); assert.equal(s.key.mask, B); assert.equal(s.dx, 0);
  assert.equal(maskShift([{ t: 0, mask: null }], 0), null);
});
test('detailed background removal picks BiRefNet only on a capable graphics card', async () => {
  const { pickBackgroundModel } = await import('../../src/renderer/feat-ai.js');
  assert.equal(pickBackgroundModel('auto', 'webgpu', null), 'birefnet'); assert.equal(pickBackgroundModel('auto', 'wasm', null), 'u2net'); assert.equal(pickBackgroundModel(undefined, 'webgpu', '1'), 'u2net'); assert.equal(pickBackgroundModel('birefnet', 'wasm', '1'), 'birefnet');
});
