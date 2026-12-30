// Feature: AI models that run on this PC, and pictures made with the user's own keys.
// Local models (Transformers.js + ONNX Runtime Web, in this page): portrait blur by depth, cut out an object
// picked with a click (Segment Anything), detailed background removal for any subject, and 2x upscaling.
// The main process downloads each model once from a fixed list and lets the page read only those files.
import { rebuildFrames, detectFaces } from './ml.js';
import { endOf, projectDuration } from '../core/model.js';

const V = '/vendor/transformers/', MEAN = [0.485, 0.456, 0.406], STD = [0.229, 0.224, 0.225];
let lib, info, dev;
const loaded = new Map();

// ---- Model files and runtime
async function catalog(fresh) { if (!info || fresh) info = await host.call('ai2:models'); return info; }
const spec = async (id) => (await catalog()).list.find((m) => m.id === id);
async function tf() {
  if (lib) return lib;
  const t = await import(V + 'transformers.min.js'), { env } = t, abs = (u) => new URL(u, location.href).href;
  env.allowRemoteModels = false; env.allowLocalModels = true; env.localModelPath = '/vsm/'; env.useBrowserCache = false; env.useWasmCache = false; env.logLevel = 40;
  const o = env.backends.onnx, w = o.wasm || (o.wasm = {}); w.wasmPaths = { mjs: abs(V + 'ort-wasm-simd-threaded.asyncify.mjs'), wasm: abs(V + 'ort-wasm-simd-threaded.asyncify.wasm') }; w.numThreads = self.crossOriginIsolated ? Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 4) >> 1)) : 1;
  // Model files come from the downloaded folder through wvs://app/__media; anything not on the model's list is "not found".
  env.fetch = async (u, init) => {
    const s = typeof u === 'string' ? u : u?.url || String(u), i = s.indexOf('/vsm/'); if (i < 0) return fetch(u, init);
    const rest = decodeURIComponent(s.slice(i + 5)).replace(/[?#].*$/, ''), c = await catalog(), m = c.list.find((x) => rest.startsWith(x.repo + '/'));
    if (!m || !m.files.includes(rest.slice(m.repo.length + 1))) return new Response(null, { status: 404 });
    return fetch('/__media?path=' + encodeURIComponent(c.root + '/' + rest), init);
  };
  return (lib = t);
}
let roomy = false; // the card allows more than 16 storage buffers per shader, which BiRefNet needs
async function device() { if (!dev) { try { const a = await navigator.gpu?.requestAdapter(); dev = a ? 'webgpu' : 'wasm'; roomy = (a?.limits?.maxStorageBuffersPerShaderStage || 0) > 16; } catch { dev = 'wasm'; } } return dev; }
const bgChoice = async (want) => pickBackgroundModel(want, (await device()) === 'webgpu' && roomy ? 'webgpu' : 'wasm', localStorage.getItem('ai-cpu-birefnet'));
// Downloads the model once (with progress and a Stop button), then lets the page read its files.
export async function ensureModel(app, id) {
  let m = (await catalog(true)).list.find((x) => x.id === id), fetched = false; if (!m) throw new Error('Unknown AI model');
  if (!m.ready) {
    const old = app.on.job;
    try {
      await app.busy(`Downloading ${m.name} (${m.mb} MB, only once)`, async (progress, job) => {
        app.on.job = (j) => progress(j.x); const t = setInterval(() => { if (job.cancelled) host.call('ai2:cancel', id).catch(() => {}); }, 250);
        try { await host.call('ai2:download', id); } finally { clearInterval(t); }
      });
    } finally { app.on.job = old; }
    m = (await catalog(true)).list.find((x) => x.id === id); fetched = true;
  }
  await host.call('ai2:open', id); return { ...m, fetched };
}
const MAKE = {
  depth: (t, repo, d) => t.AutoModel.from_pretrained(repo, { device: d, dtype: 'fp32' }).then((net) => ({ net })),
  sam: async (t, repo, d) => ({ net: await t.SamModel.from_pretrained(repo, { device: d, dtype: 'fp32' }), proc: await t.AutoProcessor.from_pretrained(repo) }),
  // BiRefNet at 1024 x 1024 needs more memory than the processor path (32-bit WebAssembly) has, so it only runs on a graphics card.
  birefnet: async (t, repo, d) => { if (d !== 'webgpu') throw Object.assign(new Error('BiRefNet needs a graphics card that can run it'), { gpuOnly: true }); return { net: await t.AutoModel.from_pretrained(repo, { device: d, dtype: 'fp32' }).catch(() => t.PreTrainedModel.from_pretrained(repo, { device: d, dtype: 'fp32' })) }; },
  u2net: (t, repo, d) => t.PreTrainedModel.from_pretrained(repo, { device: d, dtype: 'fp32' }).then((net) => ({ net })),
  face: async (t, repo) => ({ net: await t.AutoModel.from_pretrained(repo, { device: 'wasm', dtype: 'q8' }), proc: await t.AutoImageProcessor.from_pretrained(repo), device: 'wasm' }),
  upscale: (t, repo, d) => t.AutoModel.from_pretrained(repo, { device: d, dtype: 'fp32' }).then((net) => ({ net })),
};
// Loads a model once per session: the graphics card if there is one, otherwise the processor.
async function model(app, id) {
  const m = await ensureModel(app, id);
  if (!loaded.has(id)) loaded.set(id, (async () => { const t = await tf(); let d = localStorage.getItem('ai-cpu-' + id) ? 'wasm' : await device(); try { return { device: d, ...(await MAKE[id](t, m.repo, d)), t }; } catch (e) { if (d !== 'webgpu') throw e; console.warn('AI model falls back to the processor: ' + e.message); d = 'wasm'; return { device: d, ...(await MAKE[id](t, m.repo, d)), t }; } })().catch((e) => { loaded.delete(id); throw e; }));
  return { ...(await loaded.get(id)), fetched: m.fetched, info: m };
}
// Runs fn with the model. Some models load on the graphics card but fail when run (too many buffers on some cards):
// then it is loaded again on the processor, remembered for next time, and fn runs once more.
async function withModel(app, id, fn) {
  let x = await model(app, id);
  try { return await fn(x); } catch (e) {
    if (x.device !== 'webgpu' || !/OrtRun|webgpu|shader|GPU|buffer/i.test(e.message)) throw e;
    if (id === 'birefnet') { localStorage.setItem('ai-cpu-birefnet', '1'); loaded.delete(id); throw Object.assign(new Error('BiRefNet cannot run on this graphics card: ' + e.message.slice(0, 160)), { gpuOnly: true }); }
    console.warn(`${x.info.name} failed on the graphics card, so it now runs on the processor: ${e.message.slice(0, 200)}`); localStorage.setItem('ai-cpu-' + id, '1');
    loaded.set(id, (async () => ({ ...(await MAKE[id](x.t, x.info.repo, 'wasm')), device: 'wasm', t: x.t }))().catch((er) => { loaded.delete(id); throw er; })); x = await model(app, id); return fn(x);
  }
}
const fetchedNote = (x) => (x.fetched ? ` ${x.info.name} (${x.info.mb} MB) was downloaded first.` : '');

// ---- Small picture helpers
const canvas2d = (w, h) => { const c = new OffscreenCanvas(Math.max(1, w), Math.max(1, h)); return [c, c.getContext('2d', { willReadFrequently: true })]; };
function toTensor(t, g, w, h, norm) {
  const d = g.getImageData(0, 0, w, h).data, n = w * h, f = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) { const v = d[i * 4 + c] / 255; f[c * n + i] = norm ? (v - MEAN[c]) / STD[c] : v; }
  return new t.Tensor('float32', f, [1, 3, h, w]);
}
const smooth = (a, b, v) => { const x = Math.min(1, Math.max(0, (v - a) / (b - a || 1e-6))); return x * x * (3 - 2 * x); };
// Otsu's threshold on values in 0..1: the split that best separates two groups (for example subject and background).
export function otsu(v, bins = 64) {
  const hist = new Float64Array(bins); for (const x of v) hist[Math.min(bins - 1, Math.max(0, Math.floor(x * bins)))]++;
  let total = v.length, sum = 0; for (let i = 0; i < bins; i++) sum += i * hist[i];
  let wB = 0, sB = 0, best = -1, at = 0.5; for (let i = 0; i < bins; i++) { wB += hist[i]; if (!wB) continue; const wF = total - wB; if (!wF) break; sB += i * hist[i]; const mB = sB / wB, mF = (sum - sB) / wF, between = wB * wF * (mB - mF) ** 2; if (between > best) { best = between; at = (i + 1) / bins; } }
  return at;
}
// Area, box and middle of a mask (values > 0), in pixels.
export function maskStats(mask, w, h) {
  let n = 0, sx = 0, sy = 0, x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (mask[y * w + x] > 0) { n++; sx += x; sy += y; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (!n) return { area: 0 };
  let cx = sx / n, cy = sy / n;
  // A ring or a C shape can have its middle outside itself: then use the mask pixel nearest to the middle.
  if (!(mask[Math.round(cy) * w + Math.round(cx)] > 0)) { let bd = Infinity, bx = cx, by = cy; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (mask[y * w + x] > 0) { const d = (x - cx) ** 2 + (y - cy) ** 2; if (d < bd) { bd = d; bx = x; by = y; } } cx = bx; cy = by; }
  return { area: n, cx, cy, box: { x0, y0, x1: x1 + 1, y1: y1 + 1 } };
}
// Tiles for upscaling: each tile's own area plus a margin, so seams do not show.
export function tiles(W, H, size = 128, pad = 8) {
  const out = []; for (let y = 0; y < H; y += size) for (let x = 0; x < W; x += size) { const ax = Math.max(0, x - pad), ay = Math.max(0, y - pad), bx = Math.min(W, x + size + pad), by = Math.min(H, y + size + pad); out.push({ x, y, w: Math.min(size, W - x), h: Math.min(size, H - y), ax, ay, aw: bx - ax, ah: by - ay }); }
  return out;
}

// ---- Depth: a map of how near each spot is (1 = nearest), at about 280 pixels on the long side.
export async function depthOf(x, src) {
  const k = 280 / Math.max(src.width, src.height), w = Math.max(14, Math.round((src.width * k) / 14) * 14), h = Math.max(14, Math.round((src.height * k) / 14) * 14), [, g] = canvas2d(w, h);
  g.drawImage(src, 0, 0, w, h); const out = await x.net({ pixel_values: toTensor(x.t, g, w, h, true) }), p = out.predicted_depth || Object.values(out)[0], d = Float32Array.from(p.data);
  const [dh, dw] = p.dims.slice(-2); let lo = Infinity, hi = -Infinity; for (const v of d) { if (v < lo) lo = v; if (v > hi) hi = v; } const r = hi - lo || 1; for (let i = 0; i < d.length; i++) d[i] = (d[i] - lo) / r;
  return { data: d, w: dw, h: dh };
}
async function depthBlur(x, { m, range, focus = 'near', amount = 0.6, job, onProgress }) {
  let map, at = -Infinity; const [mask, mg] = canvas2d(1, 1), [bg, bgc] = canvas2d(1, 1), [fg, fgc] = canvas2d(1, 1);
  const work = async (canvas, g, time, apply) => {
    if (!apply) return; const W = canvas.width, H = canvas.height;
    // Depth about 6 times a second, blended with the last map so the blur does not flicker.
    if (time - at >= 0.16 || time < at) {
      const d = await depthOf(x, canvas); if (map && map.data.length === d.data.length) for (let i = 0; i < d.data.length; i++) map.data[i] = map.data[i] * 0.4 + d.data[i] * 0.6; else map = d; at = time;
      const th = otsu(map.data), px = new ImageData(map.w, map.h); for (let i = 0; i < map.data.length; i++) { const near = smooth(th - 0.07, th + 0.07, map.data[i]); px.data[i * 4 + 3] = 255 * (focus === 'far' ? 1 - near : near); }
      mask.width = map.w; mask.height = map.h; mg.putImageData(px, 0, 0);
    }
    for (const c of [bg, fg]) if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    const r = Math.max(1, amount * W * 0.022);
    bgc.filter = 'none'; bgc.globalCompositeOperation = 'copy'; bgc.drawImage(canvas, 0, 0); bgc.globalCompositeOperation = 'source-over'; bgc.filter = `blur(${r.toFixed(1)}px)`; bgc.drawImage(canvas, 0, 0); bgc.filter = 'none';
    fgc.globalCompositeOperation = 'copy'; fgc.drawImage(canvas, 0, 0); fgc.globalCompositeOperation = 'destination-in'; fgc.imageSmoothingQuality = 'high'; fgc.filter = `blur(${Math.max(1, W / mask.width / 2).toFixed(1)}px)`; fgc.drawImage(mask, 0, 0, W, H); fgc.filter = 'none'; fgc.globalCompositeOperation = 'source-over';
    g.globalCompositeOperation = 'source-over'; g.drawImage(bg, 0, 0); g.drawImage(fg, 0, 0);
  };
  return rebuildFrames({ m, range, work, onProgress, job });
}

// ---- Segment Anything: the object under a point or inside a box, followed from frame to frame.
// The model looks at a few key frames a second (each takes seconds); frames in between reuse the nearest
// key frame's mask, moved along the path between the key frames' middles.
export const KEY_RATE = 4;
// Where the mask of key frame k should be drawn at time t: its offset (0..1 of the frame) from the path.
export function maskShift(keys, t) {
  const found = keys.filter((k) => k.mask); if (!found.length) return null;
  let a = null, b = null; for (const k of keys) { if (k.t <= t + 1e-6) a = k; else { b = k; break; } }
  const near = [a, b].filter(Boolean).sort((p, q) => Math.abs(p.t - t) - Math.abs(q.t - t))[0];
  if (!near?.mask) return null;
  if (!a?.mask || !b?.mask) return { key: near, dx: 0, dy: 0 };
  const f = (t - a.t) / (b.t - a.t || 1), x = a.cx + (b.cx - a.cx) * f, y = a.cy + (b.cy - a.cy) * f; return { key: near, dx: x - near.cx, dy: y - near.cy };
}
// One SAM run: the best mask for a point (and the box around the object, as negative points outside it).
async function samMask(x, g, sw, sh, pt, box, prevA) {
  const t = x.t, img = new t.RawImage(new Uint8ClampedArray(g.getImageData(0, 0, sw, sh).data), sw, sh, 4).rgb(), pts = [[pt.x * sw, pt.y * sh]], labels = [1], extra = {};
  if (box) {
    const b = [box.x * sw, box.y * sh, (box.x + box.w) * sw, (box.y + box.h) * sh];
    if (x.net.sessions?.prompt_encoder_mask_decoder?.inputNames?.includes('input_boxes')) extra.input_boxes = [[b]];
    else { const px = Math.max(4, (b[2] - b[0]) * 0.12), py = Math.max(4, (b[3] - b[1]) * 0.12); for (const [qx, qy] of [[b[0] - px, b[1] - py], [b[2] + px, b[1] - py], [b[0] - px, b[3] + py], [b[2] + px, b[3] + py]]) if (qx >= 0 && qy >= 0 && qx < sw && qy < sh) { pts.push([qx, qy]); labels.push(0); } }
  }
  const inputs = await x.proc(img, { input_points: [pts], input_labels: [labels], ...extra }), out = await x.net(inputs), masks = await x.proc.post_process_masks(out.pred_masks, inputs.original_sizes, inputs.reshaped_input_sizes);
  const mk = masks[0], [, nm, mh, mw] = mk.dims, n = mh * mw, iou = out.iou_scores.data, cand = [];
  for (let j = 0; j < nm; j++) { const one = mk.data.subarray(j * n, (j + 1) * n); let a = 0; for (let i = 0; i < n; i++) a += one[i] ? 1 : 0; cand.push({ one, a, s: iou[j] - (prevA ? 0.25 * Math.abs(Math.log((a + 1) / (prevA + 1))) : 0) }); }
  // A click can mean a small part or the whole thing (a shirt or the person). On the first look, take the largest
  // guess that scores nearly as well as the best one; after that the size of the last mask decides.
  const ok = cand.filter((c) => c.a < n * 0.9).sort((p, q) => q.s - p.s), top = ok[0]?.s ?? 0, best = prevA ? ok[0] : ok.filter((c) => c.s >= top - 0.15).sort((p, q) => q.a - p.a)[0], st = best && maskStats(best.one, mw, mh);
  return st?.area >= n * 0.0003 ? { ...st, one: best.one, w: mw, h: mh } : null;
}
async function cutOut(x, { m, range, point, rect, job, onProgress }) {
  const still = m.kind === 'image', L = 640, k = Math.min(1, L / Math.max(m.width, m.height)), sw = Math.max(2, Math.round((m.width * k) / 2) * 2), sh = Math.max(2, Math.round((m.height * k) / 2) * 2), [, sg] = canvas2d(sw, sh);
  let pt = point || { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 }, box = rect ? { ...rect } : null, prevA = 0, lost = 0; const keys = [];
  const step = (r) => {
    if (!r) { keys.at(-1).mask = ++lost > 2 ? null : keys.at(-2)?.mask || null; if (keys.at(-1).mask) Object.assign(keys.at(-1), { cx: keys.at(-2).cx, cy: keys.at(-2).cy }); return; }
    lost = 0; prevA = r.area; const here = { x: r.cx / r.w, y: r.cy / r.h }, last = keys.slice(0, -1).reverse().find((q) => q.mask);
    // Look for it next where it is heading: move the point and the box on by the last step, and leave room for that
    // much movement, so the "not this" points around the box never land on the object itself.
    const v = last ? { x: here.x - last.cx, y: here.y - last.cy } : { x: 0, y: 0 }, bw = (r.box.x1 - r.box.x0) / r.w, bh = (r.box.y1 - r.box.y0) / r.h;
    const mx = bw * 0.1 + Math.abs(v.x) * 1.5, my = bh * 0.1 + Math.abs(v.y) * 1.5, x0 = r.box.x0 / r.w + v.x - mx, y0 = r.box.y0 / r.h + v.y - my;
    pt = { x: Math.min(1, Math.max(0, here.x + v.x)), y: Math.min(1, Math.max(0, here.y + v.y)) }; box = { x: Math.max(0, x0), y: Math.max(0, y0), w: Math.min(1 - Math.max(0, x0), bw + 2 * mx), h: Math.min(1 - Math.max(0, y0), bh + 2 * my) };
    const keep = here;
    const [c, g] = canvas2d(r.w, r.h), px = new ImageData(r.w, r.h); for (let i = 0; i < r.one.length; i++) px.data[i * 4 + 3] = r.one[i] ? 255 : 0; g.putImageData(px, 0, 0); Object.assign(keys.at(-1), { mask: c, cx: keep.x, cy: keep.y });
  };
  // Pass 1: key frames only, small.
  if (still) { const i = new Image(); i.src = 'wvs://app/__media?path=' + encodeURIComponent(m.path); await i.decode(); sg.drawImage(i, 0, 0, sw, sh); keys.push({ t: 0 }); step(await samMask(x, sg, sw, sh, pt, box, 0)); }
  else {
    const total = Math.max(1, Math.ceil(range.duration * KEY_RATE)), id = await host.call('dec:open', { file: m.path, start: range.start, speed: 1, fps: KEY_RATE, width: sw, height: sh, duration: range.duration });
    try { for (let i = 0; i < total; i++) { if (job?.cancelled) throw new Error('Stopped'); const d = await host.call('dec:read', id); if (!d) break; sg.putImageData(new ImageData(new Uint8ClampedArray(d.buffer, d.byteOffset, d.byteLength).slice(), sw, sh), 0, 0); keys.push({ t: i / KEY_RATE }); step(await samMask(x, sg, sw, sh, pt, box, prevA)); onProgress?.(((i + 1) / total) * 0.85); } }
    finally { host.call('dec:close', id); }
  }
  const found = keys.filter((q) => q.mask).length; if (!found) throw new Error('Nothing was found at that spot. Click right on the object, or mark a box around it.');
  // Pass 2: every frame, with the mask moved along the path.
  const work = (canvas, g, time, apply) => {
    if (!apply) return; const W = canvas.width, H = canvas.height, s = maskShift(keys, time);
    g.globalCompositeOperation = 'destination-in'; if (s) { g.imageSmoothingQuality = 'high'; g.filter = `blur(${Math.max(0.6, (W / sw) * 0.6).toFixed(1)}px)`; g.drawImage(s.key.mask, s.dx * W, s.dy * H, W, H); g.filter = 'none'; } else g.clearRect(0, 0, W, H);
    g.globalCompositeOperation = 'source-over';
  };
  const file = await rebuildFrames({ m, range, alpha: true, work, onProgress: still ? null : (p) => onProgress?.(0.85 + p * 0.15), job });
  return { file, keys: keys.length, found };
}

// ---- Detailed background removal for any subject: BiRefNet lite (1024 x 1024 inside) on a graphics card that can run it,
// otherwise U²-Net (320 x 320 inside), which also finds any main subject but with softer edges.
export const pickBackgroundModel = (want, dev, gpuFailed) => (want && want !== 'auto' ? want : dev === 'webgpu' && !gpuFailed ? 'birefnet' : 'u2net');
async function cutBackground(x, { m, range, job, onProgress }) {
  const u2 = x.info.id === 'u2net', S = u2 ? 320 : 1024, [, sg] = canvas2d(S, S), [mask, mg] = canvas2d(S, S), name = x.net.sessions?.model?.inputNames?.[0] || (u2 ? 'input.1' : 'input_image'); let before, seen = 0;
  const work = async (canvas, g, time, apply) => {
    if (!apply) return; sg.drawImage(canvas, 0, 0, S, S); const out = await x.net({ [name]: toTensor(x.t, sg, S, S, true) }), o = out.output_image || out['1959'] || Object.values(out).find((v) => v?.dims), d = o.data, n = S * S, px = new ImageData(S, S);
    let raw = false, lo = Infinity, hi = -Infinity; for (let i = 0; i < n; i++) { if (d[i] < lo) lo = d[i]; if (d[i] > hi) hi = d[i]; } raw = lo < -0.01 || hi > 1.01; const span = hi - lo || 1;
    const a = new Float32Array(n); for (let i = 0; i < n; i++) { let v = raw ? 1 / (1 + Math.exp(-d[i])) : u2 ? (d[i] - lo) / span : d[i]; if (before) v = v * 0.75 + before[i] * 0.25; a[i] = v; seen += v; px.data[i * 4 + 3] = v * 255; } before = a;
    mg.putImageData(px, 0, 0); g.globalCompositeOperation = 'destination-in'; g.imageSmoothingQuality = 'high'; g.drawImage(mask, 0, 0, canvas.width, canvas.height); g.globalCompositeOperation = 'source-over';
  };
  const file = await rebuildFrames({ m, range, alpha: true, work, onProgress, job }); if (seen < 100) throw new Error('No subject was found in this clip'); return file;
}

// ---- 2x upscale (Swin2SR), in tiles so memory stays small.
async function upscaleCanvas(x, src, job) {
  const W = src.width, H = src.height, sg = src.getContext('2d', { willReadFrequently: true }), [out, og] = canvas2d(W * 2, H * 2), img = og.createImageData(W * 2, H * 2);
  for (const q of tiles(W, H)) {
    if (job?.cancelled) throw new Error('Stopped');
    const pw = Math.ceil(q.aw / 8) * 8, ph = Math.ceil(q.ah / 8) * 8, d = sg.getImageData(q.ax, q.ay, q.aw, q.ah).data, n = pw * ph, f = new Float32Array(3 * n);
    for (let y = 0; y < ph; y++) for (let xx = 0; xx < pw; xx++) { const s = (Math.min(y, q.ah - 1) * q.aw + Math.min(xx, q.aw - 1)) * 4, i = y * pw + xx; for (let c = 0; c < 3; c++) f[c * n + i] = d[s + c] / 255; }
    const r = await x.net({ pixel_values: new x.t.Tensor('float32', f, [1, 3, ph, pw]) }), o = r.reconstruction || Object.values(r).find((v) => v?.dims), [oh, ow] = o.dims.slice(-2), on = oh * ow;
    for (let y = 2 * q.y; y < 2 * (q.y + q.h); y++) for (let xx = 2 * q.x; xx < 2 * (q.x + q.w); xx++) { const ry = y - 2 * q.ay, rx = xx - 2 * q.ax, k = (y * W * 2 + xx) * 4; for (let c = 0; c < 3; c++) img.data[k + c] = Math.round(Math.min(1, Math.max(0, o.data[c * on + ry * ow + rx])) * 255); img.data[k + 3] = 255; }
  }
  og.putImageData(img, 0, 0); return out;
}
async function upscaleMedia(x, { m, range, job, onProgress }) {
  if (m.kind === 'image') {
    const i = new Image(); i.src = 'wvs://app/__media?path=' + encodeURIComponent(m.path); await i.decode(); const [c, g] = canvas2d(i.naturalWidth, i.naturalHeight); g.drawImage(i, 0, 0);
    const out = await upscaleCanvas(x, c, job); onProgress?.(1); return host.call('media:record', { bytes: new Uint8Array(await (await out.convertToBlob({ type: 'image/png' })).arrayBuffer()), ext: 'png' });
  }
  const W = Math.round(m.width / 2) * 2, H = Math.round(m.height / 2) * 2, fps = Math.min(30, m.fps || 30), total = Math.max(1, Math.round(range.duration * fps)), [c, g] = canvas2d(W, H);
  const dec = await host.call('dec:open', { file: m.path, start: range.start, speed: 1, fps, width: W, height: H, duration: range.duration }); let enc, good = false, last;
  try {
    enc = await host.call('raw:open', { width: W * 2, height: H * 2, fps, alpha: false, file: m.path, start: range.start, duration: range.duration, sound: m.hasAudio });
    for (let i = 0; i < total; i++) {
      if (job?.cancelled) throw new Error('Stopped'); const d = await host.call('dec:read', dec); if (d) last = d; if (!last) throw new Error('The clip could not be read');
      g.putImageData(new ImageData(new Uint8ClampedArray(last.buffer, last.byteOffset, last.byteLength).slice(), W, H), 0, 0); const out = await upscaleCanvas(x, c, job);
      await host.call('enc:write', { id: enc, bytes: new Uint8Array(out.getContext('2d').getImageData(0, 0, W * 2, H * 2).data.buffer) }); onProgress?.((i + 1) / total);
    }
    good = true; return await host.call('enc:close', { id: enc });
  } finally { host.call('dec:close', dec); if (enc && !good) await host.call('enc:close', { id: enc, cancel: true }).catch(() => {}); }
}

// ---- One person, found again: faces are compared by what they look like (DINOv2), not by who they are.
const cosine = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
const unit = (v) => { let n = 0; for (const x of v) n += x * x; n = Math.sqrt(n) || 1; return Float32Array.from(v, (x) => x / n); };
export const iou = (a, b) => { const x0 = Math.max(a.x, b.x), y0 = Math.max(a.y, b.y), x1 = Math.min(a.x + a.w, b.x + b.w), y1 = Math.min(a.y + a.h, b.y + b.h), i = Math.max(0, x1 - x0) * Math.max(0, y1 - y0); return i / (a.w * a.h + b.w * b.h - i || 1); };
// Pure part: joins face sightings ({ i: sample number, box, sim }) into tracks of the same face from sample to sample.
export function faceTracks(samples, { gap = 3, minIou = 0.2 } = {}) {
  const tracks = [], open = [];
  for (const s of samples) { // samples: [{ i, faces: [{ box, sim, vec }] }]
    const used = new Set();
    for (const f of s.faces.sort((a, b) => b.box.w * b.box.h - a.box.w * a.box.h)) {
      let best = null, bi = minIou; for (const t of open) { if (used.has(t) || s.i - t.at.at(-1).i > gap) continue; const v = iou(t.at.at(-1).box, f.box); if (v > bi) { bi = v; best = t; } }
      if (!best) { best = { at: [] }; tracks.push(best); open.push(best); } used.add(best); best.at.push({ i: s.i, ...f });
    }
    for (let k = open.length - 1; k >= 0; k--) if (s.i - open[k].at.at(-1).i > gap) open.splice(k, 1);
  }
  return tracks;
}
// Pure part: which tracks are the person. A track counts when its typical likeness is high enough, or when a few looks are clearly him.
// A track that looks more like someone marked as "not this person" is left alone.
export function pickTracks(tracks, refs, threshold, nots = []) {
  const best = (list, v) => (list.length ? Math.max(...list.map((r) => cosine(r, v))) : -1), mid = (s) => s.sort((a, b) => b - a)[Math.floor(s.length / 2)];
  const score = (t) => { const s = t.at.map((q) => best(refs, q.vec)), o = t.at.map((q) => best(nots, q.vec)); return { med: mid([...s]), top: [...s].sort((a, b) => b - a)[Math.min(s.length - 1, 1)], other: mid([...o]) }; };
  return tracks.map((t) => ({ t, ...score(t) })).filter((x) => (x.med >= threshold || x.top >= threshold + 0.08) && !(nots.length && x.other >= x.med));
}
async function embedFace(x, src, box) {
  const S = 224, side = Math.max(box.w, box.h) * 1.35, cx = box.x + box.w / 2, cy = box.y + box.h / 2, [c, g] = canvas2d(S, S); g.fillStyle = '#808080'; g.fillRect(0, 0, S, S); g.drawImage(src, cx - side / 2, cy - side / 2, side, side, 0, 0, S, S);
  const img = new x.t.RawImage(new Uint8ClampedArray(g.getImageData(0, 0, S, S).data), S, S, 4).rgb(), inp = await x.proc(img), out = await x.net(inp), o = out.pooler_output || out.last_hidden_state, d = o.dims.length === 3 ? o.data.subarray(0, o.dims[2]) : o.data;
  return unit(d);
}
// Reads one clip at `fps` and returns every face seen, with its likeness vector, in source pixels of a W-wide picture.
// Faces already read stay in memory, so teaching more looks of a person or marking someone else is quick.
const faceCache = new Map();
async function scanFaces(x, o) { const k = [o.m.path, o.from.toFixed(3), o.dur.toFixed(3), o.fps, o.W].join('|'); if (faceCache.has(k)) { o.onProgress?.(1); return faceCache.get(k); } const r = await scanFacesNow(x, o); faceCache.set(k, r); if (faceCache.size > 40) faceCache.delete(faceCache.keys().next().value); return r; }
async function scanFacesNow(x, { m, from, dur, fps, W, job, onProgress }) {
  const H = Math.max(2, Math.round((W * m.height) / m.width / 2) * 2), [cv, g] = canvas2d(W, H), total = Math.max(1, Math.floor(dur * fps)), id = await host.call('dec:open', { file: m.path, start: from, speed: 1, fps, width: W, height: H, duration: dur }), out = [];
  try {
    for (let i = 0; i < total; i++) {
      if (job?.cancelled) throw new Error('Stopped'); const d = await host.call('dec:read', id); if (!d) break; g.putImageData(new ImageData(new Uint8ClampedArray(d.buffer, d.byteOffset, d.byteLength).slice(), W, H), 0, 0);
      const faces = []; for (const f of await detectFaces(cv)) if (f.h >= H * 0.045 && f.score > 0.5) faces.push({ box: { x: f.x, y: f.y, w: f.w, h: f.h }, vec: await embedFace(x, cv, f) });
      out.push({ i, s: from + i / fps, faces }); onProgress?.((i + 1) / total);
    }
  } finally { host.call('dec:close', id); }
  return { samples: out, W, H };
}

// ---- Tools for the AI and MCP
export function register(kit) {
  const { def, S, N, B, clipId, find } = kit;
  const pictureClip = (app, id) => { const p = app.project, c = find(p.clips, id, 'Clip'), m = p.media.find((q) => q.id === c.mediaId); if (!m?.width) throw new Error('That clip has no picture'); return { c, m, range: { start: c.in, duration: m.kind === 'image' ? 0 : c.duration * c.speed } }; };
  const swap = (app, c, m, made, what) => app.group(() => { const { mediaId } = app.exec('add_media', { media: { ...made, name: `${m.name} (${what})` } }); return app.exec('replace_media', { clipId: c.id, mediaId, in: 0 }); });
  const limit = (x, secs, a, what) => { if (x.m.kind !== 'image' && x.range.duration > secs && !a.long) throw new Error(`${what} is slow, so it is limited to ${secs} seconds. Split or trim the clip first, or pass long: true.`); };
  const long = B('allow a longer clip (very slow)'), rect = { type: 'object', properties: { x: N('left', 0, 1), y: N('top', 0, 1), w: N('width', 0.01, 1), h: N('height', 0.01, 1) }, required: ['x', 'y', 'w', 'h'], additionalProperties: false };
  const timeNote = (t0, x) => `Took ${Math.round((performance.now() - t0) / 1000)} s on the ${x.device === 'webgpu' ? 'graphics card' : 'processor'}.`;

  def('list_ai_models', 'List the AI models that run on this PC (depth, Segment Anything, detailed background removal, upscale) with licence, download size and whether each is downloaded.', {}, [], async () => ({ models: (await catalog(true)).list.map(({ id, name, repo, licence, mb, ready }) => ({ id, name, source: 'huggingface.co/' + repo, licence, downloadMB: mb, ready })) }), { reads: true });
  def('download_ai_model', 'Download one of the local AI models now (once), so later tools work offline. See list_ai_models.', { model: S('model id', { enum: ['depth', 'sam', 'birefnet', 'u2net', 'upscale'] }) }, ['model'], async (a, app) => { const m = await ensureModel(app, a.model); return { model: a.model, ready: true, downloadedMB: m.fetched ? m.mb : 0 }; });
  def('depth_blur', 'Portrait mode: blur the background (focus near) or the front (focus far) of a video or picture clip by how far away things are, using a local depth AI model (Depth Anything V2 Small, 99 MB download the first time). Makes a new file and puts it in the clip. Slow: about half a second per frame on the processor, so keep videos short.', { clipId, focus: S('what stays sharp', { enum: ['near', 'far'] }), amount: N('blur strength, normally 0.6', 0, 1), long }, ['clipId'], async (a, app) => {
    const x = pictureClip(app, a.clipId); limit(x, 60, a, 'Portrait blur'); const t0 = performance.now(); let net;
    const file = await withModel(app, 'depth', (n) => { net = n; return app.busy('Blurring by depth', (onProgress, job) => depthBlur(n, { ...x, focus: a.focus || 'near', amount: a.amount ?? 0.6, onProgress, job })); });
    return { ...swap(app, x.c, x.m, await host.call('media:probe', file), a.focus === 'far' ? 'front blurred' : 'portrait blur'), note: `Portrait blur done. ${timeNote(t0, net)}${fetchedNote(net)}` };
  });
  def('cut_out_object', 'Cut one object out of a clip with Segment Anything (SlimSAM, 40 MB download the first time) and make everything else see-through. Give point (0..1 of the frame, on the object) or rect (a box around it); without either, the newest marked area is used. The object is followed from frame to frame. Assumes the clip fills the frame. Honest warning: slow. The model looks at 4 frames per second of video and each look takes several seconds (about 5 to 8 s on a typical PC), so a 20 second clip takes several minutes; it is limited to 20 seconds.', { clipId, point: { type: 'object', properties: { x: N('across, 0..1', 0, 1), y: N('down, 0..1', 0, 1) }, required: ['x', 'y'], additionalProperties: false }, rect, long }, ['clipId'], async (a, app) => {
    const x = pictureClip(app, a.clipId); limit(x, 20, a, 'Cutting out an object'); let r = a.rect, point = a.point;
    if (!point && !r) { r = [...app.project.marks].reverse().find((q) => q.rect)?.rect; if (!r) throw new Error('Click on the object (point) or mark an area around it first (Shift+M)'); }
    const t0 = performance.now(); let net; const res = await withModel(app, 'sam', (n) => { net = n; return app.busy('Cutting out the object (slow)', (onProgress, job) => cutOut(n, { ...x, point, rect: r, onProgress, job })); });
    const made = await host.call('media:probe', res.file);
    return { ...swap(app, x.c, x.m, made, 'cut out'), keyFramesFound: `${res.found} of ${res.keys}`, note: `Object cut out. Put a new background on a lower track. ${timeNote(t0, net)}${res.found < res.keys ? ' The object was not found in every key frame.' : ''}${fetchedNote(net)}` };
  });
  def('hide_person', 'Hide one person\'s face wherever that person appears (blur, mosaic, coloured mosaic, solid, frosted or erase), and leave everyone else visible. Show which person once: rect is a box around their face at time (timeline seconds), or the newest marked area is used. The face is remembered in the project under name, so later calls can pass only name; a new rect with the same name adds that look (another angle or light) and makes that person\'s hide areas again. Each appearance gets its own hide area that follows the face on every looked-at frame (exact keyframes), so check a few frames with view_frame and fix moments with set_hide_path. Faces are matched by how they look with DINOv2 (24 MB download the first time); a very different angle or light can be missed, so lower threshold (0.62) if it misses them, raise it (0.78) if it hides someone else, or better, give notRect and notTime on the wrong face so that person is left alone. Slow: about 1 s of work per second of video.', { rect: { type: 'object', properties: { x: N('left', 0, 1), y: N('top', 0, 1), w: N('width', 0.01, 1), h: N('height', 0.01, 1) }, required: ['x', 'y', 'w', 'h'], additionalProperties: false }, time: N('timeline seconds where rect shows the face; the mark time or the playhead if left out', 0), name: S('a name to remember this person by, or the name of one remembered before'), style: S('how it is hidden', { enum: ['blur', 'mosaic', 'color_mosaic', 'solid', 'frosted', 'erase'] }), color: S('#rrggbb for color_mosaic and solid'), strength: N('blur or block size, 0..1', 0, 1), padding: N('grow the box around the head, normally 0.3', 0, 2), start: N('timeline seconds to begin; the start if left out', 0), end: N('timeline seconds to stop; the end if left out', 0), threshold: N('how alike a face must be, 0..1, normally 0.7', 0.3, 0.95), notRect: { type: 'object', properties: { x: N('left', 0, 1), y: N('top', 0, 1), w: N('width', 0.01, 1), h: N('height', 0.01, 1) }, required: ['x', 'y', 'w', 'h'], additionalProperties: false, description: 'a box on someone who was hidden by mistake: they are remembered as not this person' }, notTime: N('timeline seconds where notRect is', 0), fps: N('looks a second, normally 12', 2, 30), listFaces: B('also list every face track found, with its likeness, to choose rect or notRect'), long: B('allow more than 120 seconds') }, [], async (a, app) => {
    const p = app.project, { callTool } = await import('./tools.js'), fps = a.fps || 12, thr = a.threshold ?? 0.7, padF = a.padding ?? 0.3, people = (p.people ||= {}), key = (a.name || '').trim() || 'Person ' + (Object.keys(people).length + 1);
    const total = projectDuration(p), from = Math.max(0, a.start ?? 0), to = Math.min(total, a.end ?? total); if (!(to > from)) throw new Error('The end must be after the start'); if (to - from > 120 && !a.long) throw new Error('Finding a person is slow, so it is limited to 120 seconds at a time. Give start and end, or pass long: true.');
    const visual = (c) => { const m = p.media.find((q) => q.id === c.mediaId), t = p.tracks.find((k) => k.id === c.trackId); return m?.kind === 'video' && t?.type === 'video' && !t.hidden ? m : null; };
    const order = (c) => p.tracks.findIndex((k) => k.id === c.trackId), clips = p.clips.filter((c) => visual(c) && c.start < to && endOf(c) > from);
    const fit = (c, m) => { const k = Math.min(p.width / m.width, p.height / m.height) * (c.props.scale ?? 1); return { kw: (m.width * k) / p.width, kh: (m.height * k) / p.height, ox: c.props.x ?? 0, oy: c.props.y ?? 0 }; };
    const t0 = performance.now(); let net, refs, nots = [];
    return withModel(app, 'face', (n) => { net = n; return app.busy('Finding the person (slow)', async (onProgress, job) => {
      // 1. The face to look for: the face found inside the box at that moment, or the box itself.
      // A face somebody marked: the detected face inside the box at that moment, or the box itself.
      const lookAt = async (rect, at) => {
        const c = p.clips.filter((q) => visual(q) && q.start <= at + 1e-3 && endOf(q) > at).sort((u, v) => order(v) - order(u))[0]; if (!c) throw new Error('There is no video under the box at that time');
        const m = visual(c), f = fit(c, m), W = 640, src = c.in + (at - c.start) * c.speed, one = await scanFaces(net, { m, from: Math.max(0, src), dur: 1 / fps, fps, W });
        const toSrc = { x: ((rect.x - 0.5 - f.ox) / f.kw + 0.5) * one.W, y: ((rect.y - 0.5 - f.oy) / f.kh + 0.5) * one.H, w: (rect.w / f.kw) * one.W, h: (rect.h / f.kh) * one.H };
        const hit = (one.samples[0]?.faces || []).map((q) => ({ q, v: iou(q.box, toSrc) })).sort((u, v) => v.v - u.v)[0]; if (hit?.v > 0.05) return hit.q.vec;
        const H = one.H, [cv, g] = canvas2d(W, H), id = await host.call('dec:open', { file: m.path, start: Math.max(0, src), speed: 1, fps, width: W, height: H, duration: 1 / fps }); try { const d = await host.call('dec:read', id); g.putImageData(new ImageData(new Uint8ClampedArray(d.buffer, d.byteOffset, d.byteLength).slice(), W, H), 0, 0); } finally { host.call('dec:close', id); }
        return embedFace(net, cv, toSrc);
      };
      const v5 = (vec) => Array.from(vec, (v) => +v.toFixed(5));
      if (a.notRect && !people[key]) throw new Error('Show the person first (rect), then mark who is not them');
      if (a.rect || !people[key]) {
        const mark = [...p.marks].reverse().find((q) => q.rect), rect = a.rect || mark?.rect; if (!rect) throw new Error('Mark a box around the person\'s face first (Shift+M), or give rect and time');
        const vec = await lookAt(rect, a.time ?? (a.rect ? app.player.time : mark.time));
        // A new box for a known person adds that look (another angle or light) to what is remembered.
        people[key] = { ...people[key], vectors: [...(people[key]?.vectors || []), v5(vec)].slice(-16) }; // marked by the person: never replaced by learned looks
      }
      refs = [...people[key].vectors, ...(people[key].learned || [])].map((v) => Float32Array.from(v)); nots = (people[key].nots || []).map((v) => Float32Array.from(v));
      // 2. Every face in every clip, joined into tracks, then the tracks that are this person.
      const found = []; let done = 0; const span = clips.reduce((s, c) => s + Math.min(to, endOf(c)) - Math.max(from, c.start), 0) || 1;
      for (const c of clips) {
        const m = visual(c), a0 = Math.max(from, c.start), a1 = Math.min(to, endOf(c)), part = a1 - a0, r = await scanFaces(net, { m, from: c.in + (a0 - c.start) * c.speed, dur: part * c.speed, fps: fps * c.speed, W: 640, job, onProgress: (q) => onProgress?.((done + q * part) / span) });
        done += part; const tracks = faceTracks(r.samples.map((q) => ({ i: q.i, faces: q.faces })));
        found.push({ c, m, r, a0, tracks });
      }
      // Someone hidden by mistake: every look of the face track under notRect at notTime is remembered as "not this person".
      if (a.notRect) {
        const at = a.notTime ?? app.player.time, f = found.find((q) => q.c.start <= at + 1e-3 && endOf(q.c) > at); let vecs = [];
        if (f) { const fz = fit(f.c, f.m), r = a.notRect, box = { x: ((r.x - 0.5 - fz.ox) / fz.kw + 0.5) * f.r.W, y: ((r.y - 0.5 - fz.oy) / fz.kh + 0.5) * f.r.H, w: (r.w / fz.kw) * f.r.W, h: (r.h / fz.kh) * f.r.H }, i = Math.round((at - f.a0) * fps);
          const t = f.tracks.map((q) => ({ q, v: Math.max(0, ...q.at.filter((s) => Math.abs(s.i - i) <= 3).map((s) => iou(s.box, box))) })).sort((u, v) => v.v - u.v)[0]; if (t?.v > 0.05) vecs = t.q.at.filter((_, k) => k % 3 === 0).map((s) => s.vec).slice(0, 8); }
        if (!vecs.length) vecs = [await lookAt(a.notRect, at)];
        nots.push(...vecs); people[key].nots = [...(people[key].nots || []), ...vecs.map(v5)].slice(-48);
      }
      let picked = found.map((f) => ({ ...f, his: pickTracks(f.tracks, refs, thr, nots) }));
      // Learn from the sure matches (more angles of the same face), then look once more.
      const extra = picked.flatMap((f) => f.his.filter((h) => h.med >= Math.max(thr + 0.12, 0.85)).flatMap((h) => h.t.at.filter((_, i) => i % 6 === 0).map((q) => q.vec))).slice(0, 12);
      if (extra.length) { refs = [...refs, ...extra]; picked = found.map((f) => ({ ...f, his: pickTracks(f.tracks, refs, thr, nots) })); people[key].learned = [...(people[key].learned || []), ...extra.slice(0, 6).map(v5)].slice(-12); }
      return picked;
    }); }).then(async (picked) => {
      // 3. One exact hide area per appearance, following the head. Hide areas made for this person before (in this time) are made again.
      const old = p.clips.filter((c) => c.type === 'adjust' && c.label === key && c.start < to && endOf(c) > from).map((c) => c.id); if (old.length) app.exec('delete_clips', { clipIds: old });
      const made = [], style = a.style || 'blur';
      for (const f of picked) for (const h of f.his) {
        const { c, m, r, a0 } = f, fz = fit(c, m), pts = h.t.at.map((q) => { const b = q.box, hx = b.x - b.w * 0.2, hy = b.y - b.h * 0.45, hw = b.w * 1.4, hh = b.h * 1.65, px = hw * padF, py = hh * padF;
          let x = ((hx - px / 2) / r.W - 0.5) * fz.kw + 0.5 + fz.ox, y = ((hy - py / 2) / r.H - 0.5) * fz.kh + 0.5 + fz.oy, w = ((hw + px) / r.W) * fz.kw, hgt = ((hh + py) / r.H) * fz.kh;
          if (x < 0) { w += x; x = 0; } if (y < 0) { hgt += y; y = 0; } w = Math.min(w, 1 - x); hgt = Math.min(hgt, 1 - y);
          return { t: +(a0 + q.i / fps).toFixed(6), x: +x.toFixed(5), y: +y.toFixed(5), w: +Math.max(0.01, w).toFixed(5), h: +Math.max(0.01, hgt).toFixed(5) }; });
        const s0 = Math.max(c.start, pts[0].t - 0.5 / fps), s1 = Math.min(endOf(c), pts.at(-1).t + 1 / fps); if (s1 - s0 < 0.05) continue;
        const res = await callTool(app, 'censor_area', { path: pts.length > 1 ? pts : [pts[0], { ...pts[0], t: s1 }], start: s0, end: s1, style, ...(a.color && { color: a.color }), ...(a.strength != null && { strength: a.strength }), shape: 'ellipse' });
        app.exec('set_clip', { clipIds: [res.clipId], label: key });
        made.push({ clipId: res.clipId, start: +s0.toFixed(3), end: +s1.toFixed(3), keyframes: pts.length, likeness: +h.med.toFixed(2), ...(h.other > -1 && { likeOthers: +h.other.toFixed(2) }) });
      }
      const all = picked.reduce((n, f) => n + f.tracks.length, 0);
      const tracks = a.listFaces ? picked.flatMap((f) => pickTracks(f.tracks, refs, -1, []).map((x) => { const o = pickTracks([x.t], nots.length ? nots : refs, -1, [])[0]; return { from: +(f.a0 + x.t.at[0].i / fps).toFixed(2), to: +(f.a0 + x.t.at.at(-1).i / fps).toFixed(2), looks: x.t.at.length, likeness: +x.med.toFixed(2), likeOthers: nots.length ? +o.med.toFixed(2) : null, hidden: f.his.some((h) => h.t === x.t) }; })) : undefined;
      return { person: key, appearances: made.length, hidden: made, ...(tracks && { faces: tracks }), facesSeen: all, otherFacesLeft: all - made.length, note: (made.length ? `Hidden in ${made.length} appearance${made.length > 1 ? 's' : ''}. ` : `${key} was not found. Try threshold 0.62, or mark the face where it is large and facing the camera. `) + `${timeNote(t0, net)}${fetchedNote(net)}` };
    });
  });
  def('remove_background_hq', 'Detailed background removal for any subject (people, products, animals, objects). model auto uses BiRefNet lite (MIT, 224 MB download, fine edges such as hair) when the graphics card can run it, otherwise U²-Net (Apache-2.0, 176 MB download, softer edges). Slower than remove_background, which only finds people: up to several seconds per frame, so videos are limited to 10 seconds.', { clipId, model: S('which model', { enum: ['auto', 'birefnet', 'u2net'] }), long }, ['clipId'], async (a, app) => {
    const x = pictureClip(app, a.clipId); limit(x, 10, a, 'Detailed background removal'); const t0 = performance.now(); let net, id = await bgChoice(a.model), note = '';
    const go = (which) => withModel(app, which, (n) => { net = n; return app.busy('Removing the background (detailed)', (onProgress, job) => cutBackground(n, { ...x, onProgress, job })); });
    let file; try { file = await go(id); } catch (e) { if (!e.gpuOnly || (a.model && a.model !== 'auto')) throw e; note = ' BiRefNet cannot run on this graphics card, so U²-Net was used.'; id = 'u2net'; file = await go(id); }
    return { ...swap(app, x.c, x.m, await host.call('media:probe', file), 'no background, detailed'), model: id, note: `Background removed with ${net.info.name}.${note} ${timeNote(t0, net)}${fetchedNote(net)}` };
  });
  def('upscale', 'Make a picture or short video twice as wide and tall with AI (Swin2SR, 54 MB download the first time), sharper than plain resizing. For small sources only (up to 1280 pixels wide); videos are limited to 10 seconds because each frame takes seconds.', { clipId, long }, ['clipId'], async (a, app) => {
    const x = pictureClip(app, a.clipId); if (Math.max(x.m.width, x.m.height) > 1280) throw new Error('That source is already large (over 1280 pixels). Upscaling is for small pictures and clips.'); limit(x, 10, a, 'AI upscaling');
    const t0 = performance.now(); let net; const file = await withModel(app, 'upscale', (n) => { net = n; return app.busy('Upscaling with AI', (onProgress, job) => upscaleMedia(n, { ...x, onProgress, job })); }), made = await host.call('media:probe', file);
    return { ...swap(app, x.c, x.m, made, '2x'), size: `${made.width}x${made.height}`, note: `Upscaled to ${made.width}x${made.height}. ${timeNote(t0, net)}${fetchedNote(net)}` };
  });
  def('generate_image', 'Make a picture from a description with the user\'s own OpenAI (gpt-image-1), Google Gemini (image model) or xAI key, save it in the project media and put it on the timeline at the playhead. Costs the user money on their account. Video generation is not available.', { prompt: S('what the picture shows'), size: S('shape', { enum: ['square', 'wide', 'tall'] }), provider: S('which key to use; the first that can make pictures if left out', { enum: ['openai', 'gemini', 'xai', 'custom'] }), model: S('image model name, to override the default'), start: N('timeline seconds; the playhead if left out', 0), place: B('put it on the timeline (default true)') }, ['prompt'], async (a, app) => {
    const made = await app.busy('Making the picture', () => host.call('ai2:image', { prompt: a.prompt, size: a.size || (app.project.width > app.project.height ? 'wide' : app.project.width < app.project.height ? 'tall' : 'square'), provider: a.provider, model: a.model }));
    return app.group(() => { const { mediaId } = app.exec('add_media', { media: { ...made, name: 'AI picture: ' + a.prompt.trim().replace(/\s+/g, ' ').slice(0, 30) } }); const c = a.place === false ? null : app.exec('add_clip', { mediaId, start: a.start ?? app.player.time }); return { mediaId, clipId: c?.id, provider: made.provider, model: made.model, size: `${made.width}x${made.height}` }; });
  });
}

// ---- Menu actions with small choosers
export function actions(app, ui, A, x) {
  const { h, modal, field, slider } = x, pic = () => { const c = x.first(); return !!c && !!x.media(c)?.width; };
  const modelNote = (id) => { const n = h('p', { class: 'dim' }, 'Checking the AI model…'); catalog(true).then((c) => { const m = c.list.find((q) => q.id === id); n.textContent = m.ready ? `Uses ${m.name} (${m.licence}, ${m.mb} MB), already on this PC. Works offline.` : `Needs ${m.name} (${m.licence}): a ${m.mb} MB download the first time, then it works offline.`; }, (e) => { n.textContent = e.message; }); return n; };
  const bgNote = () => { const n = h('div'); bgChoice('auto').then((id) => n.replaceChildren(modelNote(id))); return n; };
  const pickRow = (o, key, list) => h('div', { class: 'row tools' }, list.map(([v, l]) => { const b = h('button', { class: 'btn' + (o[key] === v ? ' on' : ''), onclick: () => { o[key] = v; b.parentNode.querySelectorAll('button').forEach((q) => q.classList.toggle('on', q === b)); } }, l); return b; }));
  const depth = () => { const o = { focus: 'near', amount: 0.6 }; let m; m = modal('Portrait blur (AI depth)', [h('p', {}, 'Blurs what is far away (or near) by depth, like a phone\'s portrait mode. Makes a new file for this clip.'), modelNote('depth'), field('Keep sharp', pickRow(o, 'focus', [['near', 'What is near'], ['far', 'What is far']])), slider('Blur %', 60, 5, 100, 1, (v) => { o.amount = v / 100; }), h('div', { class: 'row' }, h('button', { class: 'btn hot', onclick: () => { m.close(); app.runTool('depth_blur', { clipId: x.first().id, ...o }); } }, 'Start'))]); };
  const cutout = () => {
    const c = x.first(), mark = [...x.p().marks].reverse().find((q) => q.rect); let mm;
    const click = () => { mm.close(); const frame = document.querySelector('.frame'), cv = app.canvas; if (!frame || !cv) return app.toast('The player is not open', true); app.toast('Click on the object in the player');
      const on = (e) => { e.preventDefault(); e.stopPropagation(); frame.removeEventListener('pointerdown', on, true); const r = cv.getBoundingClientRect(), px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height; if (px < 0 || py < 0 || px > 1 || py > 1) return app.toast('That was outside the picture', true); app.runTool('cut_out_object', { clipId: c.id, point: { x: +px.toFixed(4), y: +py.toFixed(4) } }); };
      frame.addEventListener('pointerdown', on, true); };
    mm = modal('Cut out an object (AI)', [h('p', {}, 'Pick the object: click on it in the player, or use a box marked around it. It is followed through the clip and everything else becomes see-through. Slow: several seconds for each quarter second of video.'), modelNote('sam'),
      h('div', { class: 'row tools' }, h('button', { class: 'btn hot', onclick: click }, 'Click on the object'), mark ? h('button', { class: 'btn', onclick: () => { mm.close(); app.runTool('cut_out_object', { clipId: c.id, rect: mark.rect }); } }, 'Use the marked area') : h('button', { class: 'btn', onclick: () => { mm.close(); ui.setMarking(true, ['ai']); } }, 'Mark an area first'))]);
  };
  const simple = (title, text, id, tool) => () => { let m; m = modal(title, [h('p', {}, text), modelNote(id), h('div', { class: 'row' }, h('button', { class: 'btn hot', onclick: () => { m.close(); app.runTool(tool, { clipId: x.first().id }); } }, 'Start'))]); };
  const image = () => {
    const o = { size: x.p().width > x.p().height ? 'wide' : x.p().width < x.p().height ? 'tall' : 'square' }, text = h('textarea', { rows: 4, placeholder: 'For example: a calm mountain lake at sunrise, photo', 'aria-label': 'Describe the picture' }); let m;
    m = modal('Make a picture with AI', [h('p', { class: 'dim' }, 'Uses your own OpenAI, Google Gemini or xAI key from AI settings, and costs a little on that account. The picture is added at the playhead.'), field('Describe it', text), field('Shape', pickRow(o, 'size', [['square', 'Square'], ['wide', 'Wide'], ['tall', 'Tall']])), h('div', { class: 'row' }, h('button', { class: 'btn hot', onclick: () => { if (!text.value.trim()) return text.focus(); m.close(); app.runTool('generate_image', { prompt: text.value.trim(), size: o.size }); } }, 'Make it'))]);
  };
  const models = () => {
    const body = h('div'), draw = async () => { let c; try { c = await catalog(true); } catch (e) { body.replaceChildren(h('p', {}, e.message)); return; }
      body.replaceChildren(h('p', { class: 'dim' }, 'These run on this PC. Each is downloaded once from Hugging Face, then works offline.'), ...c.list.map((q) => h('div', { class: 'row' }, h('span', { class: 'grow' }, `${q.name}, ${q.licence}, ${q.mb} MB`), q.ready ? [h('span', { class: 'st ready' }, 'Installed'), h('button', { class: 'btn', onclick: () => app.attempt(async () => { loaded.delete(q.id); await host.call('ai2:remove', q.id); draw(); }) }, 'Remove')] : h('button', { class: 'btn', onclick: () => app.attempt(async () => { await ensureModel(app, q.id); app.toast(q.name + ' is ready'); draw(); }) }, 'Download')))); };
    modal('AI models on this PC', body); draw();
  };
  return {
    aiDepth: A('Portrait blur (AI depth)', '', depth, pic),
    aiCutout: A('Cut out an object (AI)', '', cutout, pic),
    aiBgHq: A('Remove background, detailed (AI)', '', () => { let m; m = modal('Remove background, detailed (AI)', [h('p', {}, 'Cuts out the main subject, whatever it is. Up to several seconds per frame, so use it on pictures and short clips.'), bgNote(), h('div', { class: 'row' }, h('button', { class: 'btn hot', onclick: () => { m.close(); app.runTool('remove_background_hq', { clipId: x.first().id }); } }, 'Start'))]); }, pic),
    aiUpscale: A('Upscale 2x (AI)', '', simple('Upscale 2x (AI)', 'Makes a small picture or a short clip twice as wide and tall, sharper than plain resizing. Several seconds per frame.', 'upscale', 'upscale'), pic),
    aiImage: A('Make a picture with AI', '', image),
    aiModels: A('AI models on this PC', '', models),
  };
}
export const menus = { AI: ['aiImage', 'aiDepth', 'aiCutout', 'aiBgHq', 'aiUpscale', 'aiModels'], Tools: ['aiDepth', 'aiCutout', 'aiBgHq', 'aiUpscale'] };

// ---- Self tests. Without internet the model download fails and the test says NOT TESTED instead of failing.
export async function selftests({ app, test, ok, near, base, callTool, files, mk }) {
  const offline = (e) => /No internet|fetch failed|ENOTFOUND|ETIMEDOUT|ECONNRESET|network/i.test(e.message);
  const tryModel = async (id) => { try { await ensureModel(app, id); return null; } catch (e) { if (offline(e)) return 'NOT TESTED: no internet, so the model could not be downloaded (' + e.message + ')'; throw e; } };
  const savePng = async (c) => host.call('media:record', { bytes: new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer()), ext: 'png' });
  const readPng = async (file) => { const i = new Image(); i.src = 'wvs://app/__media?path=' + encodeURIComponent(file); await i.decode(); const [c, g] = canvas2d(i.naturalWidth, i.naturalHeight); g.drawImage(i, 0, 0); return { w: c.width, h: c.height, at: (x, y) => [...g.getImageData(Math.min(c.width - 1, Math.floor(x * c.width)), Math.min(c.height - 1, Math.floor(y * c.height)), 1, 1).data] }; };
  const place = async (file) => { base(); const [m] = await app.importFiles([file]); return app.exec('add_clip', { mediaId: m.id, start: 0 }); };
  const mediaOf = (clipId) => { const c = app.project.clips.find((q) => q.id === clipId); return app.project.media.find((m) => m.id === c.mediaId); };
  // A floor of tiles running to the horizon: the bottom is near, the top far away.
  const floor = (W, H) => { const [c, g] = canvas2d(W, H), px = g.createImageData(W, H), hz = H * 0.25; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = (y * W + x) * 4; if (y < hz) { px.data[k] = 150; px.data[k + 1] = 190; px.data[k + 2] = 235; } else { const z = 40 / (y - hz + 1), u = (x - W / 2) * z * 0.25, v = z * 6, on = (Math.floor(u) + Math.floor(v)) & 1; px.data[k] = on ? 230 : 40; px.data[k + 1] = on ? 200 : 60; px.data[k + 2] = on ? 160 : 50; } px.data[k + 3] = 255; } g.putImageData(px, 0, 0); return c; };
  const contrast = (img, y) => { const v = []; for (let i = 0; i < 60; i++) { const p = img.at(0.2 + i * 0.01, y); v.push(p[0] + p[1] + p[2]); } return Math.max(...v) - Math.min(...v); };

  await test('AI model: depth map and portrait blur', async () => {
    const skip = await tryModel('depth'); if (skip) return skip; const c = floor(320, 240); let x; const d = await withModel(app, 'depth', (n) => { x = n; return depthOf(n, c); }), row = (f) => { let s = 0; const y = Math.floor(f * d.h); for (let i = 0; i < d.w; i++) s += d.data[y * d.w + i]; return s / d.w; };
    ok(row(0.92) > row(0.35) + 0.15, `the near floor should be nearer than the far floor: bottom ${row(0.92).toFixed(2)}, top ${row(0.35).toFixed(2)}`);
    const file = await savePng(c), clip = await place(file), before = await readPng(file), r = await callTool(app, 'depth_blur', { clipId: clip.id, focus: 'near', amount: 1 }), after = await readPng(mediaOf(r.clipId || clip.id).path);
    const far0 = contrast(before, 0.3), far1 = contrast(after, 0.3), near0 = contrast(before, 0.95), near1 = contrast(after, 0.95);
    ok(far1 < far0 * 0.75, `the far part was not blurred: contrast ${far0} became ${far1}`); ok(near1 > near0 * 0.7, `the near part lost its detail: contrast ${near0} became ${near1}`);
    return `depth bottom ${row(0.92).toFixed(2)} top ${row(0.35).toFixed(2)}; far contrast ${far0}→${far1}, near ${near0}→${near1}; ${x.device}`;
  });
  await test('hide one person: faces joined into tracks, him picked, others left', async () => {
    const u = (...v) => { const n = Math.hypot(...v); return Float32Array.from(v, (x) => x / n); }, him = u(1, 0.1, 0), other = u(0.1, 1, 0), boy = u(0.8, 0.5, 0.1); // looks a lot like him (0.89)
    // Two faces side by side for 10 looks (him moving right, another standing), then a cut to a third face.
    const samples = Array.from({ length: 14 }, (_, i) => ({ i, faces: i < 10 ? [{ box: { x: 10 + i * 3, y: 20, w: 40, h: 50 }, vec: him }, { box: { x: 200, y: 20, w: 40, h: 50 }, vec: other }] : [{ box: { x: 100, y: 30, w: 40, h: 50 }, vec: boy }] }));
    const tracks = faceTracks(samples); ok(tracks.length === 3 && tracks[0].at.length === 10, 'tracks ' + tracks.map((t) => t.at.length));
    let picked = pickTracks(tracks, [him], 0.7); ok(picked.length === 2 && picked.some((p) => p.t === tracks[0]), 'picked ' + picked.map((p) => p.med.toFixed(2)));
    picked = pickTracks(tracks, [him], 0.7, [boy]); ok(picked.length === 1 && picked[0].t === tracks[0], 'not-this-person did not leave the boy alone');
    return `3 tracks; him ${picked[0].med.toFixed(2)}`;
  });
  await test('AI model: SAM cut out a moving square', async () => {
    const skip = await tryModel('sam'); if (skip) return skip; base(); const [m] = await app.importFiles([files.box]), clip = app.exec('add_clip', { mediaId: m.id, start: 0, duration: 1 });
    const r = await callTool(app, 'cut_out_object', { clipId: clip.id, point: { x: 100 / 640, y: 180 / 360 } }), made = mediaOf(clip.id); ok(made.id !== m.id && /webm$/i.test(made.path), 'no new see-through file');
    const { renderStill } = await import('./exporter.js'), b = await createImageBitmap(await renderStill(app.project, 0.5, 360)), [cv, g] = canvas2d(b.width, b.height); g.drawImage(b, 0, 0); const at = (x, y) => [...g.getImageData(Math.floor(x * b.width), Math.floor(y * b.height), 1, 1).data];
    const bg = at(0.85, 0.2), sq = at(150 / 640, 180 / 360); ok(Math.max(...bg.slice(0, 3)) < 25, `the grey background was not removed: ${bg}`); ok(Math.max(...sq.slice(0, 3)) > 40, `the square is missing at its new place: ${sq}`);
    return `${r.keyFramesFound} key frames; ${r.note}`;
  });
  await test('AI model: detailed background removal', async () => {
    const which = await bgChoice('auto'), skip = await tryModel(which); if (skip) return skip; const [c, g] = canvas2d(320, 240); g.fillStyle = '#d8d8d8'; g.fillRect(0, 0, 320, 240); g.fillStyle = '#e02020'; g.beginPath(); g.arc(160, 125, 60, 0, 7); g.fill(); g.fillStyle = '#ffe040'; g.beginPath(); g.arc(140, 105, 18, 0, 7); g.fill();
    const clip = await place(await savePng(c)), r = await callTool(app, 'remove_background_hq', { clipId: clip.id }), out = await readPng(mediaOf(clip.id).path), mid = out.at(0.5, 0.52)[3], corner = out.at(0.05, 0.05)[3];
    ok(mid > 200, `the subject is see-through: alpha ${mid}`); ok(corner < 60, `the background stayed: alpha ${corner}`); return `${r.model}: alpha subject ${mid}, corner ${corner}; ${r.note}`;
  });
  await test('AI model: upscale doubles the size', async () => {
    const skip = await tryModel('upscale'); if (skip) return skip; const [c, g] = canvas2d(48, 32); for (let i = 0; i < 6; i++) { g.fillStyle = `hsl(${i * 60} 80% 50%)`; g.fillRect(i * 8, 0, 8, 32); } g.fillStyle = '#fff'; g.fillRect(10, 10, 20, 6);
    const clip = await place(await savePng(c)), r = await callTool(app, 'upscale', { clipId: clip.id }), out = await readPng(mediaOf(clip.id).path); ok(out.w === 96 && out.h === 64, `size ${out.w}x${out.h}`);
    const p = out.at(4 / 48 + 0.001, 0.8); ok(p[0] > 150 && p[1] < 120, `colours changed: ${p}`); return `${r.size}; ${r.note}`;
  });
  await test('AI model: also runs on the processor', async () => {
    const skip = await tryModel('upscale'); if (skip) return skip; const had = localStorage.getItem('ai-cpu-upscale'); localStorage.setItem('ai-cpu-upscale', '1'); loaded.delete('upscale');
    try { const [c, g] = canvas2d(24, 16); g.fillStyle = '#2050e0'; g.fillRect(0, 0, 24, 16); const clip = await place(await savePng(c)), r = await callTool(app, 'upscale', { clipId: clip.id }), out = await readPng(mediaOf(clip.id).path); ok(out.w === 48 && out.h === 32, `size ${out.w}x${out.h}`); ok(/processor/.test(r.note), 'did not run on the processor: ' + r.note); const p = out.at(0.5, 0.5); ok(p[2] > 180 && p[0] < 80, 'colour changed ' + p); return r.note; }
    finally { if (!had) localStorage.removeItem('ai-cpu-upscale'); loaded.delete('upscale'); }
  });
  await test('AI model: menu choosers open and close', async () => {
    base(); const [m] = await app.importFiles([files.bars]), c = app.exec('add_clip', { mediaId: m.id, start: 0 }); app.select([c.id]); const q = (k) => document.querySelectorAll(k), names = ['aiDepth', 'aiCutout', 'aiBgHq', 'aiUpscale', 'aiImage', 'aiModels'];
    for (const n of names) { const a = app.actions[n]; ok(a && a.on(), n + ' is missing or off'); a.run(); for (let i = 0; i < 40 && n !== 'aiImage' && !/MB|Installed/.test(q('.modal')[0]?.textContent || ''); i++) await new Promise((r) => setTimeout(r, 100)); ok(q('.shade').length === 1, n + ' did not open one dialog'); const t = q('.modal')[0].textContent; ok(!/undefined|null|\[object/.test(t), n + ' shows raw values: ' + t.slice(0, 200)); if (n !== 'aiImage') ok(/MB|Installed/.test(t), n + ' does not show the download size'); q('.modal header button')[0].click(); ok(!q('.shade').length, n + ' did not close'); }
  });
  await test('AI model: generate_image asks for a key', async () => {
    const s = await host.call('settings:get'); if (s.providers.some((p) => ['openai', 'gemini', 'xai', 'custom'].includes(p.id) && p.keys.length)) return 'NOT TESTED: a picture key is set, and tests never call a paid service';
    base(); const n = app.project.clips.length, k = app.project.media.length; let err; try { await callTool(app, 'generate_image', { prompt: 'a red apple' }); } catch (e) { err = e; } ok(err && /AI settings/.test(err.message) && /OpenAI/.test(err.message), 'no clear message: ' + err?.message);
    ok(app.project.clips.length === n && app.project.media.length === k, 'something was added'); return err.message;
  });
}
