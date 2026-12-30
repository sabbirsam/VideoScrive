// Picture recognition on this PC with MediaPipe (Apache 2.0): cut people out of the background and hide faces.
const BASE = '/vendor/mediapipe/'; let lib, segmenter, detector, stamp = 0;
const set = { wasmLoaderPath: BASE + 'vision_wasm_internal.js', wasmBinaryPath: BASE + 'vision_wasm_internal.wasm' };
async function people() { lib ||= await import(BASE + 'vision_bundle.mjs'); return (segmenter ||= await lib.ImageSegmenter.createFromOptions(set, { baseOptions: { modelAssetPath: BASE + 'selfie_segmenter.tflite', delegate: 'CPU' }, runningMode: 'VIDEO', outputConfidenceMasks: true, outputCategoryMask: false })); }
async function faces() { lib ||= await import(BASE + 'vision_bundle.mjs'); return (detector ||= await lib.FaceDetector.createFromOptions(set, { baseOptions: { modelAssetPath: BASE + 'blaze_face_short_range.tflite', delegate: 'CPU' }, runningMode: 'VIDEO', minDetectionConfidence: 0.45 })); }
// Runs work(canvas, context, time) on every frame of part of a file and saves the result as a new file.
async function rebuild({ m, range, alpha, work, onProgress, job }) {
  const k = Math.min(1, 1920 / Math.max(m.width, m.height)), width = Math.round((m.width * k) / 2) * 2, height = Math.round((m.height * k) / 2) * 2, still = m.kind === 'image', fps = still ? 1 : Math.min(60, m.fps || 30), total = still ? 1 : Math.max(1, Math.round(range.duration * fps)), canvas = new OffscreenCanvas(width, height), g = canvas.getContext('2d', { willReadFrequently: true });
  if (still) { const i = new Image(); i.src = 'wvs://app/__media?path=' + encodeURIComponent(m.path); await i.decode(); g.drawImage(i, 0, 0, width, height); for (let n = 0; n < 3; n++) await work(canvas, g, 0, n === 2); return host.call('media:record', { bytes: new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer()), ext: 'png' }); }
  const dec = await host.call('dec:open', { file: m.path, start: range.start, speed: 1, fps, width, height, duration: range.duration }); let enc, good = false;
  try {
    enc = await host.call('raw:open', { width, height, fps, alpha, file: m.path, start: range.start, duration: range.duration, sound: m.hasAudio }); let last;
    for (let i = 0; i < total; i++) {
      if (job?.cancelled) throw new Error('Stopped'); const d = await host.call('dec:read', dec); if (d) last = d; if (!last) throw new Error('The clip could not be read');
      g.globalCompositeOperation = 'source-over'; g.putImageData(new ImageData(new Uint8ClampedArray(last.buffer, last.byteOffset, last.byteLength).slice(), width, height), 0, 0); await work(canvas, g, i / fps, true);
      await host.call('enc:write', { id: enc, bytes: new Uint8Array(g.getImageData(0, 0, width, height).data.buffer) }); onProgress?.((i + 1) / total);
    }
    good = true; return await host.call('enc:close', { id: enc });
  } finally { host.call('dec:close', dec); if (enc && !good) await host.call('enc:close', { id: enc, cancel: true }).catch(() => {}); }
}
export async function removeBackground(o) {
  const net = await people(), small = new OffscreenCanvas(256, 256), sg = small.getContext('2d', { willReadFrequently: true }), mask = new OffscreenCanvas(256, 256), mg = mask.getContext('2d'); let before, seen = 0;
  const work = (canvas, g, t, apply) => {
    sg.drawImage(canvas, 0, 0, 256, 256); const r = net.segmentForVideo(small, ++stamp * 34), m = r.confidenceMasks[0], v = Float32Array.from(m.getAsFloat32Array()), w = m.width, h = m.height; r.close?.();
    const px = new ImageData(w, h); for (let i = 0; i < v.length; i++) { if (before && before.length === v.length) v[i] = v[i] * 0.7 + before[i] * 0.3; const a = Math.min(1, Math.max(0, (v[i] - 0.3) / 0.45)); seen += a; px.data[i * 4 + 3] = a * a * (3 - 2 * a) * 255; } before = v; if (!apply) return;
    if (mask.width !== w || mask.height !== h) { mask.width = w; mask.height = h; } mg.putImageData(px, 0, 0); g.globalCompositeOperation = 'destination-in'; g.imageSmoothingQuality = 'high'; g.drawImage(mask, 0, 0, canvas.width, canvas.height); g.globalCompositeOperation = 'source-over';
  };
  const out = await rebuild({ ...o, alpha: true, work }); if (seen < 50) throw new Error('No person was found in this clip. For a plain coloured background use the Chroma Key effect.'); return out;
}
export async function hideFaces(o) {
  const net = await faces(), tiny = new OffscreenCanvas(2, 2), tg = tiny.getContext('2d'); let held = [], miss = 0, count = 0;
  const work = (canvas, g) => {
    const f = net.detectForVideo(canvas, ++stamp * 34).detections.map((d) => d.boundingBox); if (f.length) { held = f; miss = 0; count++; } else if (++miss > 15) held = [];
    for (const b of held) { const x = b.originX - b.width * 0.2, y = b.originY - b.height * 0.45, w = b.width * 1.4, h = b.height * 1.65; tiny.width = 9; tiny.height = 11; tg.drawImage(canvas, x, y, w, h, 0, 0, 9, 11); g.save(); g.beginPath(); g.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, 7); g.clip(); g.imageSmoothingEnabled = false; g.drawImage(tiny, x, y, w, h); g.restore(); }
  };
  const out = await rebuild({ ...o, work }); if (!count) throw new Error('No face was found in this clip'); return { file: out, frames: count };
}

// Where the faces are over time, for auto reframe: [{ t, x, y }] in 0..1 of the source picture, t in seconds of the file.
// With boxes: true each entry is { t, faces: [{ x, y, w, h }] } (0..1), for following one chosen person.
export async function faceCenters({ m, start, duration, fps = 4, job, onProgress, boxes = false }) {
  const net = await faces(), W = 320, H = Math.max(2, Math.round((320 * m.height) / m.width / 2) * 2), total = Math.max(1, Math.floor(duration * fps)), out = [];
  const id = await host.call('dec:open', { file: m.path, start, speed: 1, fps, width: W, height: H, duration }), canvas = new OffscreenCanvas(W, H), g = canvas.getContext('2d', { willReadFrequently: true });
  try {
    for (let i = 0; i < total; i++) {
      if (job?.cancelled) throw new Error('Stopped'); const d = await host.call('dec:read', id); if (!d) break;
      g.putImageData(new ImageData(new Uint8ClampedArray(d.buffer, d.byteOffset, d.byteLength).slice(), W, H), 0, 0);
      const f = net.detectForVideo(canvas, ++stamp * 34).detections.map((x) => x.boundingBox), area = f.reduce((s, b) => s + b.width * b.height, 0);
      if (boxes) out.push({ t: start + i / fps, faces: f.map((q) => ({ x: (q.originX + q.width / 2) / W, y: (q.originY + q.height / 2) / H, w: q.width / W, h: q.height / H })) });
      else if (area) out.push({ t: start + i / fps, x: f.reduce((s, b) => s + (b.originX + b.width / 2) * b.width * b.height, 0) / area / W, y: f.reduce((s, b) => s + (b.originY + b.height / 2) * b.width * b.height, 0) / area / H });
      onProgress?.((i + 1) / total);
    }
  } finally { host.call('dec:close', id); }
  return out;
}

// Faces in one picture, in its pixels: [{ x, y, w, h, score }].
export async function detectFaces(canvas) { const net = await faces(); return net.detectForVideo(canvas, ++stamp * 34).detections.map((d) => ({ x: d.boundingBox.originX, y: d.boundingBox.originY, w: d.boundingBox.width, h: d.boundingBox.height, score: d.categories?.[0]?.score ?? 1 })); }

// For the AI model features (feat-ai.js): the same frame-by-frame rebuild.
export { rebuild as rebuildFrames };
