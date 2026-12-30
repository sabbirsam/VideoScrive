// FFmpeg work: reading media info, analysis, processing jobs, and raw frame streams for export.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { audioMix, soundChain, reverbOf, reverbGraph } from '../core/audio.js';

let FF = 'ffmpeg', DIR = '.', MODELS = '.';
export function setup({ ffmpeg, dataDir, models }) { FF = ffmpeg; DIR = path.join(dataDir, 'generated'); MODELS = models || path.join(dataDir, 'models'); fs.mkdirSync(DIR, { recursive: true }); fs.mkdirSync(MODELS, { recursive: true }); }
const live = new Set();
const track = (c) => { live.add(c); c.on('close', () => live.delete(c)); return c; };
export const killAll = () => { for (const c of live) c.kill(); };

export function run(args, { cwd, onLine, raw, ok = false, signal } = {}) {
  return new Promise((resolve, reject) => {
    const c = track(spawn(FF, ['-hide_banner', '-nostdin', ...args], { cwd, windowsHide: true, signal }));
    let err = ''; const out = [];
    c.stdout.on('data', (d) => (raw ? raw(d) : out.push(d)));
    c.stderr.on('data', (d) => { err += d; if (err.length > 4e6) err = err.slice(-2e6); if (onLine) String(d).split(/[\r\n]+/).forEach(onLine); });
    c.on('error', reject);
    c.on('close', (code) => (code === 0 || ok ? resolve({ err, out: Buffer.concat(out) }) : reject(new Error('FFmpeg: ' + (err.trim().split(/\r?\n/).slice(-3).join(' ') || `stopped (${code})`)))));
  });
}
const progress = (total, cb) => (l) => { const m = /time=(\d+):(\d+):([\d.]+)/.exec(l); if (m && total) cb?.(Math.min(1, (+m[1] * 3600 + +m[2] * 60 + +m[3]) / total)); };

const IMG = /\.(png|jpe?g|webp|bmp|tiff?|avif|jxl)$/i;
// Every sound track of a file, in the order FFmpeg counts them (0:a:N).
export function audioStreams(err) {
  const out = []; let s = null;
  for (const line of err.split(/\r?\n/)) {
    if (/^\s*Stream #/.test(line)) {
      const m = /Stream #\d+:\d+(?:\[\w+\])?(?:\((\w+)\))?.*?: Audio: (.*)$/.exec(line); s = null; if (!m) continue;
      const layout = /Hz, ([^,]+)/.exec(m[2])?.[1].trim() || '', channels = { mono: 1, stereo: 2 }[layout] || (/^(\d+) channels/.exec(layout) ? parseInt(layout, 10) : /^(\d+)\.(\d+)/.exec(layout)?.slice(1).reduce((t, x) => t + +x, 0) || (layout === 'quad' ? 4 : 0));
      out.push((s = { index: out.length, channels, ...(m[1] && m[1] !== 'und' && { language: m[1] }) }));
    } else if (s) {
      const t = /^\s+(title|handler_name)\s*:\s*(.*\S)/.exec(line);
      if (t && !/^(Sound|Core Media Audio|Sound Media )Handler$|^SoundHandle/i.test(t[2]) && (t[1] === 'title' || !s.title)) s.title = t[2];
    }
  }
  return out;
}
export function parseProbe(err, file) {
  const d = /Duration: (\d+):(\d+):([\d.]+)/.exec(err);
  const v = err.split(/\r?\n/).find((l) => /Stream #.*Video:/.test(l) && !/attached pic/.test(l)), a = /Stream #.*Audio:/.test(err);
  if (!v && !a) throw new Error(`${path.basename(file)} has no picture or sound that can be read`);
  const s = v && /, (\d{2,5})x(\d{2,5})/.exec(v), fps = v && /([\d.]+) fps/.exec(v), rot = Math.abs(Number(/rotation of (-?[\d.]+)/.exec(err)?.[1] || 0)) % 180 === 90;
  let [w, h] = s ? [+s[1], +s[2]] : [0, 0];
  const sar = v && /SAR (\d+):(\d+)/.exec(v);
  if (sar && +sar[1] && +sar[2]) w = Math.round((w * sar[1]) / sar[2]);
  if (rot) [w, h] = [h, w];
  const duration = d ? +d[1] * 3600 + +d[2] * 60 + +d[3] : 0;
  const image = !!v && (IMG.test(file) || (!duration && !a));
  return { kind: image ? 'image' : v ? 'video' : 'audio', name: path.basename(file), path: file, duration: image ? 0 : duration, width: w, height: h, fps: fps ? +fps[1] : 0, hasAudio: a && !image, ...(a && !image && { audioStreams: audioStreams(err) }) };
}
export async function probe(file) {
  if (!path.isAbsolute(file) || !fs.existsSync(file) || !fs.statSync(file).isFile()) throw new Error('File not found: ' + file);
  if (/\.svg$/i.test(file)) {
    const b = /viewBox=["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/.exec(fs.readFileSync(file, 'utf8').slice(0, 5000));
    return { kind: 'image', name: path.basename(file), path: file, duration: 0, width: b ? Math.ceil(+b[1]) : 1000, height: b ? Math.ceil(+b[2]) : 1000, fps: 0, hasAudio: false };
  }
  const m = parseProbe((await run(['-i', file], { ok: true })).err, file);
  if (m.kind !== 'image' && !m.duration) throw new Error(`${m.name} has no readable length`);
  return m;
}
export async function thumb(file, t = 0, height = 120) {
  const { out } = await run(['-ss', String(t), '-i', file, '-frames:v', '1', '-vf', `scale=-2:${height}`, '-f', 'mjpeg', '-q:v', '5', '-']);
  return out.length ? 'data:image/jpeg;base64,' + out.toString('base64') : null;
}
async function pcm(file, rate, { start = 0, duration } = {}) {
  const parts = [];
  await run(['-ss', String(start), ...(duration ? ['-t', String(duration)] : []), '-i', file, '-vn', '-ac', '1', '-ar', String(rate), '-f', 's16le', '-'], { raw: (d) => parts.push(d) });
  const b = Buffer.concat(parts), u = new Uint8Array(b.length & ~1);
  u.set(b.subarray(0, u.length));
  return new Int16Array(u.buffer);
}
// 50 peaks per second, 0..1.
export async function waveform(file) {
  const s = await pcm(file, 4000), step = 80, out = new Array(Math.ceil(s.length / step));
  for (let i = 0; i < out.length; i++) { let m = 0; for (let j = i * step; j < Math.min(s.length, (i + 1) * step); j++) m = Math.max(m, Math.abs(s[j])); out[i] = +(m / 32768).toFixed(3); }
  return out;
}
export async function silences(file, { start = 0, duration, threshold = -35, minimum = 0.5 } = {}) {
  const { err } = await run(['-ss', String(start), ...(duration ? ['-t', String(duration)] : []), '-i', file, '-vn', '-af', `silencedetect=n=${threshold}dB:d=${minimum}`, '-f', 'null', '-']);
  const s = [...err.matchAll(/silence_start: (-?[\d.]+)/g)].map((m) => Math.max(0, +m[1])), e = [...err.matchAll(/silence_end: ([\d.]+)/g)].map((m) => +m[1]);
  return s.map((x, i) => ({ start: x, end: e[i] ?? duration ?? x })).filter((r) => r.end > r.start);
}
export async function scenes(file, { start = 0, duration, threshold = 0.3 } = {}) {
  const { err } = await run(['-ss', String(start), ...(duration ? ['-t', String(duration)] : []), '-i', file, '-an', '-vf', `scale=320:-2,select='gt(scene,${threshold})',showinfo`, '-f', 'null', '-']);
  return [...err.matchAll(/pts_time:([\d.]+)/g)].map((m) => +m[1]);
}
export async function loudness(file, { start = 0, duration } = {}) {
  const { err } = await run(['-ss', String(start), ...(duration ? ['-t', String(duration)] : []), '-i', file, '-vn', '-af', 'ebur128', '-f', 'null', '-']);
  const m = [...err.matchAll(/I:\s+(-?[\d.]+) LUFS/g)].pop();
  return m ? +m[1] : null;
}
// Beats from jumps in loudness, spaced by the strongest repeating interval.
export async function beats(file, { start = 0, duration } = {}) {
  const rate = 11025, hop = 256, s = await pcm(file, rate, { start, duration }), n = Math.floor(s.length / hop), env = new Float32Array(n);
  let prev = 0;
  for (let i = 0; i < n; i++) { let e = 0; for (let j = 0; j < hop; j++) { const v = s[i * hop + j] / 32768; e += v * v; } e = Math.log(1e-6 + e); env[i] = i ? Math.max(0, e - prev) : 0; prev = e; }
  const fr = rate / hop, lo = Math.floor((fr * 60) / 180), hi = Math.ceil((fr * 60) / 70);
  let best = 0, lag = 0;
  for (let l = lo; l <= hi; l++) { let c = 0; for (let i = l; i < n; i++) c += env[i] * env[i - l]; c /= n - l; if (c > best) { best = c; lag = l; } }
  if (!lag) return { bpm: 0, beats: [] };
  let phase = 0, top = -1;
  for (let o = 0; o < lag; o++) { let c = 0; for (let i = o; i < n; i += lag) c += env[i]; if (c > top) { top = c; phase = o; } }
  const out = [];
  for (let i = phase; i < n; ) { let b = i; for (let k = Math.max(0, i - 3); k <= Math.min(n - 1, i + 3); k++) if (env[k] > env[b]) b = k; out.push(+(start + b / fr).toFixed(3)); i = b + lag; }
  return { bpm: Math.round((60 * fr) / lag), beats: out };
}

// ---- Speech to text with Whisper, on this PC
export const WHISPER = { base: { file: 'ggml-base.bin', mb: 142 }, small: { file: 'ggml-small.bin', mb: 466 }, turbo: { file: 'ggml-large-v3-turbo-q5_0.bin', mb: 547 } };
export const whisperReady = () => Object.keys(WHISPER).filter((k) => fs.existsSync(path.join(MODELS, WHISPER[k].file)));
export async function whisperDownload(size, onProgress) {
  const m = WHISPER[size];
  if (!m) throw new Error('Unknown speech model');
  const to = path.join(MODELS, m.file), tmp = to + '.part';
  const res = await fetch('https://huggingface.co/ggerganov/whisper.cpp/resolve/main/' + m.file);
  if (!res.ok) throw new Error(`Download failed (${res.status})`);
  const total = Number(res.headers.get('content-length')) || m.mb * 1048576, f = fs.createWriteStream(tmp);
  let got = 0;
  for await (const d of res.body) { got += d.length; if (!f.write(d)) await new Promise((r) => f.once('drain', r)); onProgress?.(got / total); }
  await new Promise((r, j) => f.end((e) => (e ? j(e) : r())));
  if (got < total * 0.99) { fs.rmSync(tmp); throw new Error('The download stopped early. Try again.'); }
  fs.renameSync(tmp, to);
}
// FFmpeg does not escape quotation marks inside the recognised words, so its lines are not always valid JSON.
export function speechLine(l) { try { return JSON.parse(l); } catch { const m = /^\{"start":(\d+),"end":(\d+),"text":"(.*)"\}\s*$/.exec(l); return m && { start: +m[1], end: +m[2], text: m[3] }; } }
export async function transcribe(file, { start = 0, duration, language = 'auto', size } = {}, onProgress) {
  const ready = whisperReady(), use = size && ready.includes(size) ? size : ['turbo', 'small', 'base'].find((s) => ready.includes(s));
  if (!use) throw new Error('Speech-to-text needs a one-time model download. Open AI settings and choose Download under Speech.');
  if (!/^[a-z]{2,4}$/.test(language)) throw new Error('language must be a short code such as en or bn, or auto');
  // Whisper reads up to 30 seconds at once. The sound is divided at pauses, so no word is cut in two.
  const total = duration || (await probe(file)).duration - start, level = (await loudness(file, { start, duration: total })) ?? -40;
  const parts = speechParts(total, await silences(file, { start, duration: total, threshold: Math.max(-75, Math.min(-25, level - 18)), minimum: 0.2 })), found = []; let next = 0, done = 0;
  const work = async () => {
    for (let n; (n = next++) < parts.length;) {
      const [a, b] = parts[n], out = `stt-${process.pid}-${Date.now()}-${n}.json`, p = path.join(MODELS, out);
      try {
        // The GPU mode of this FFmpeg build crashes on some PCs, and the CPU is fast enough.
        // File names stay relative to cwd because ":" in a Windows path breaks filter options.
        await run(['-ss', String(start + a), '-t', String(b - a), '-i', file, '-vn', '-af', `aresample=16000,apad=pad_dur=0.5,whisper=model=${WHISPER[use].file}:language=${language}:queue=30:use_gpu=false:destination=${out}:format=json`, '-f', 'null', '-'], { cwd: MODELS });
        found[n] = (fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '').split(/\r?\n/).map(speechLine).filter(Boolean).map((s) => ({ start: +(start + a + s.start / 1000).toFixed(3), end: +(start + Math.min(b, a + s.end / 1000)).toFixed(3), text: s.text.trim() })).filter((s) => s.text && s.end > s.start && !/^[[(].*[\])]$/.test(s.text));
      } finally { fs.rmSync(p, { force: true }); }
      onProgress?.(++done / parts.length);
    }
  };
  const all = await Promise.allSettled([work(), work()]), bad = all.find((r) => r.status === 'rejected'); if (bad) throw bad.reason; // both have ended, so no file is left behind
  return found.flat();
}
// Cuts [0, total] into parts of at most 28 seconds, each ending in the last pause that fits. pauses: [{start, end}].
export function speechParts(total, pauses, max = 28) {
  const parts = []; let at = 0;
  while (total - at > max) { const fit = pauses.map((p) => Math.min((p.start + p.end) / 2, p.end - 0.05)).filter((x) => x > at + 4 && x <= at + max), cut = fit.length ? fit.at(-1) : at + max; parts.push([at, cut]); at = cut; }
  if (total - at > 0.05) parts.push([at, total]); return parts;
}
// Remux so the recording seeks well. H.264 from the recorder goes in Matroska (WebM only allows VP8/VP9/AV1).
// Remuxes a fresh recording (proper index and length). An H.264 recording also gets correct BT.709 studio-range colour
// labels in the file, so players neither guess the colours nor fall back to slow decoding.
export async function fixRecording(f) { const out = f.replace(/\.(webm|mkv)$/, '-fixed.$1'); await run(['-i', f, '-c', 'copy', ...(/\.mkv$/i.test(f) ? ['-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709'] : []), out]); try { fs.rmSync(f, { force: true }); } catch {} return probe(out); }
export function saveRecording(bytes, ext) {
  if (!/^(webm|mkv|wav|png|jpg)$/.test(ext)) throw new Error('Unsupported recording type');
  const f = path.join(DIR, `rec-${Date.now()}.${ext}`); fs.writeFileSync(f, Buffer.from(bytes)); return f;
}

// ---- Jobs that make a new media file from part of an old one
const X264 = ['-c:v', 'libx264', '-crf', '16', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '256k'];
// The sound of a whole file with a clip's voice, noise and channel settings, so the preview matches the export. Made once per setting.
const making = new Map();
export function soundFile({ file, ...c }) {
  const chain = soundChain(c), r = reverbOf(c), stream = Math.max(0, Math.trunc(Number(c.audioStream) || 0)); if (!chain.length && !r && !stream) throw new Error('Nothing to do'); const st = fs.statSync(file), out = path.join(DIR, `sound-${crypto.createHash('sha1').update([file, st.size, st.mtimeMs, ...chain, r ? `${r.path}|${r.mix}` : '', ...(stream ? [`stream ${stream}`] : [])].join('|')).digest('hex').slice(0, 20)}.flac`);
  const base = ['aresample=48000', 'aformat=sample_fmts=fltp:channel_layouts=stereo', ...chain];
  const graph = r ? ['-i', r.path, '-filter_complex', `[0:a:${stream}]${[...base, reverbGraph(r, 'p', '[1:a]')].join(',')}[o]`, '-map', '[o]'] : ['-map', `0:a:${stream}`, '-af', base.join(',')];
  if (!making.has(out)) making.set(out, (async () => { if (fs.existsSync(out)) return out; const part = out.replace('.flac', '.part.flac'); await run(['-y', '-i', file, '-vn', ...graph, '-c:a', 'flac', '-compression_level', '1', part]); fs.renameSync(part, out); return out; })().finally(() => making.delete(out)));
  return making.get(out);
}
export async function processMedia(kind, file, { start = 0, duration, factor = 2, strength = 12, box, edges = 'zoom', tripod = false } = {}, onProgress) {
  const id = `${kind}-${Date.now()}`, cut = ['-ss', String(start), ...(duration ? ['-t', String(duration)] : []), '-i', file], line = { onLine: progress(duration, onProgress), cwd: DIR };
  const mp4 = path.join(DIR, id + '.mp4');
  if (kind === 'reverse') { if (duration > 120) throw new Error('Reverse works on up to 2 minutes at a time. Split the clip first.'); const info = await probe(file); await run([...cut, ...(info.kind === 'audio' ? ['-vn'] : ['-vf', 'reverse']), ...(info.hasAudio ? ['-af', 'areverse'] : []), ...X264, mp4], line); return mp4; }
  if (kind === 'audio') { const f = path.join(DIR, id + '.wav'); await run([...cut, '-vn', '-c:a', 'pcm_s16le', f], line); return f; }
  if (kind === 'denoise') { const f = path.join(DIR, id + '.wav'); await run([...cut, '-vn', '-af', `highpass=f=70,afftdn=nr=${strength}:nf=-35:tn=1`, f], line); return f; }
  if (kind === 'proxy') { await run(['-i', file, '-map', '0:v:0', '-map', '0:a:0?', '-vf', "scale=-2:'min(720,ih)'", '-c:v', 'libx264', '-crf', '23', '-preset', 'ultrafast', '-g', '15', '-pix_fmt', 'yuv420p', '-c:a', 'aac', mp4], line); return mp4; }
  if (kind === 'freeze') { const f = path.join(DIR, id + '.png'); await run(['-ss', String(start), '-i', file, '-frames:v', '1', f], { cwd: DIR }); return f; }
  // Voices usually sit in the middle of a stereo mix, so subtracting the sides removes them. Bass is kept from the original.
  if (kind === 'vocals') { const f = path.join(DIR, id + '.wav'); await run([...cut, '-vn', '-filter_complex', '[0:a]aformat=channel_layouts=stereo,asplit[a][b];[a]lowpass=f=160[l];[b]pan=stereo|c0=c0-c1|c1=c1-c0,highpass=f=160[h];[l][h]amix=inputs=2:normalize=0,alimiter=limit=0.97:level=0[o]', '-map', '[o]', '-c:a', 'pcm_s16le', f], line); const l = await loudness(f); if (l == null || l < -50) { fs.rmSync(f, { force: true }); throw new Error('This sound is mono, so the voice cannot be separated from the music'); } return f; }
  // Fills a fixed area from the pixels around it. Good for logos, dates and spots that do not move.
  if (kind === 'erase') { const i = await probe(file), W = i.width, H = i.height, x = Math.min(W - 4, Math.max(1, Math.round(box.x * W))), y = Math.min(H - 4, Math.max(1, Math.round(box.y * H))), w = Math.min(W - 1 - x, Math.max(2, Math.round(box.w * W))), hh = Math.min(H - 1 - y, Math.max(2, Math.round(box.h * H))); if (i.kind === 'image') { const f = path.join(DIR, id + '.png'); await run(['-i', file, '-vf', `delogo=x=${x}:y=${y}:w=${w}:h=${hh}`, '-frames:v', '1', f]); return f; } await run([...cut, '-vf', `delogo=x=${x}:y=${y}:w=${w}:h=${hh}`, ...X264, mp4], line); return mp4; }
  if (kind === 'enhance') { const i = await probe(file), k = Math.max(i.width, i.height) < 1900 ? 2 : 1; await run([...cut, '-vf', `hqdn3d=2:1.5:4:4,scale=${i.width * k}:-2:flags=lanczos,cas=0.45,unsharp=5:5:0.35`, ...X264, mp4], line); return mp4; }
  if (kind === 'smooth') { await run([...cut, '-vf', `minterpolate=fps=${Math.min(120, Math.round((await probe(file)).fps * factor))}:mi_mode=mci:mc_mode=aobmc:vsbmc=1`, ...X264, mp4], line); return mp4; }
  if (kind === 'stabilize') {
    const trf = id + '.trf';
    try {
      // Pass 1 measures the camera motion; pass 2 smooths it. Edges: zoom in to hide them, fill from nearby frames, or leave black.
      const shaky = Math.min(10, Math.max(1, Math.round(3 + strength / 4))), tp = tripod ? ':tripod=1' : '';
      await run([...cut, '-an', '-vf', `vidstabdetect=shakiness=${shaky}:accuracy=15:stepsize=6${tp}:result=${trf}`, '-f', 'null', '-'], { cwd: DIR, onLine: progress(duration, (x) => onProgress?.(x / 2)) });
      await run([...cut, '-vf', `vidstabtransform=input=${trf}:smoothing=${tripod ? 0 : Math.round(strength * 2)}${tp}:optzoom=${edges === 'zoom' ? 1 : 0}:crop=${edges === 'fill' ? 'keep' : 'black'}:interpol=bicubic,unsharp=5:5:0.4`, ...X264, mp4], { cwd: DIR, onLine: progress(duration, (x) => onProgress?.(0.5 + x / 2)) });
    } finally { fs.rmSync(path.join(DIR, trf), { force: true }); }
    return mp4;
  }
  throw new Error('Unknown job ' + kind);
}

// ---- Raw RGBA frames for export
const decoders = new Map(), encoders = new Map(); let next = 1;
const alphas = new Map();
// FFmpeg's own VP9 decoder drops transparency, so see-through files need libvpx.
// Transparency, and whether an HD file named its colors only partly or not at all. Players treat untagged HD as BT.709, but FFmpeg would guess BT.601.
async function looks(f) {
  if (!alphas.has(f)) { const { err } = await run(['-i', f], { ok: true }), v = /Video:.*/.exec(err)?.[0] || '', size = /, (\d{2,5})x(\d{2,5})/.exec(v); alphas.set(f, { alpha: /alpha_mode\s*:\s*1/i.test(err) || /\b(yuva\w+|rgba\w*|argb|bgra|abgr|gbrap\w*|pal8)\b/i.test(v), hd709: !!size && +size[2] >= 720 && /\byuv\w*/.test(v) && (/\/unknown\/unknown/.test(v) || !/bt\d{3,4}|smpte|fcc|gbr/.test(v)) }); }
  return alphas.get(f);
}
export async function openDecoder({ file, start, speed, fps, width, height, duration, compact }) {
  const { alpha: clear, hd709 } = await looks(file), nv12 = compact && !clear, id = next++, size = width * height * (nv12 ? 1.5 : 4);
  const c = track(spawn(FF, ['-hide_banner', '-loglevel', 'error', '-nostdin', ...(clear && /\.webm$/i.test(file) ? ['-c:v', 'libvpx-vp9'] : []), '-ss', String(Math.max(0, start)), '-t', String(duration * speed + 1), '-i', file, '-an', '-vf', `setpts=(PTS-STARTPTS)/${speed},fps=${fps},scale=${width}:${height}:flags=bicubic${hd709 ? ':in_color_matrix=bt709' : ''}${nv12 ? ':out_color_matrix=bt709:out_range=tv,format=nv12' : ',format=rgba'}`, '-f', 'rawvideo', '-'], { windowsHide: true }));
  const d = { c, size, chunks: [], have: 0, last: null, ended: false, wake: null, err: '' };
  c.stdout.on('data', (b) => { d.chunks.push(b); d.have += b.length; if (d.have > size * 3) c.stdout.pause(); d.wake?.(); });
  c.stderr.on('data', (b) => { d.err += b; });
  const end = () => { d.ended = true; d.wake?.(); };
  c.on('error', (e) => { d.err += e.message; end(); }); c.on('close', end);
  decoders.set(id, d); return id;
}
export async function readFrame(id) {
  const d = decoders.get(id);
  while (d.have < d.size && !d.ended) await new Promise((r) => { d.wake = r; });
  d.wake = null;
  if (d.have < d.size) { if (!d.last) throw new Error('Could not decode a frame. ' + d.err.slice(-300)); return null; } // past the end: keep showing the last frame
  const f = Buffer.allocUnsafe(d.size); let n = 0;
  while (n < d.size) { const b = d.chunks[0], take = Math.min(b.length, d.size - n); b.copy(f, n, 0, take); n += take; if (take === b.length) d.chunks.shift(); else d.chunks[0] = b.subarray(take); }
  d.have -= d.size; if (d.have < d.size * 2) d.c.stdout.resume();
  d.last = true; return f;
}
export function closeDecoder(id) { const d = decoders.get(id); decoders.delete(id); d?.c.kill(); }

const RATE = { draft: 30, good: 21, best: 16 };
export function videoArgs(format, quality, hw) {
  const q = String(RATE[quality] || 21);
  const nv = (c) => ['-c:v', c, '-preset', 'p5', '-rc', 'vbr', '-cq', q, '-b:v', '0'];
  switch (format) {
    case 'mp4_h265': return [...(hw ? nv('hevc_nvenc') : ['-c:v', 'libx265', '-crf', q, '-preset', 'medium']), '-tag:v', 'hvc1', '-pix_fmt', 'yuv420p'];
    case 'mp4_av1': return [...(hw ? nv('av1_nvenc') : ['-c:v', 'libsvtav1', '-crf', String(+q + 9), '-preset', '7']), '-pix_fmt', 'yuv420p'];
    case 'webm': return ['-c:v', 'libvpx-vp9', '-crf', String(+q + 9), '-b:v', '0', '-row-mt', '1', '-cpu-used', '4', '-pix_fmt', 'yuv420p'];
    case 'mov_prores': return ['-c:v', 'prores_ks', '-profile:v', '3', '-pix_fmt', 'yuv422p10le'];
    default: return [...(hw ? nv('h264_nvenc') : ['-c:v', 'libx264', '-crf', q, '-preset', 'medium']), '-pix_fmt', 'yuv420p'];
  }
}
export const FORMATS = { mp4_h264: 'mp4', mp4_h265: 'mp4', mp4_av1: 'mp4', webm: 'webm', mov_prores: 'mov', gif: 'gif', mp3: 'mp3', wav: 'wav' };
let nvenc;
export async function hasNvenc() { return (nvenc ??= await run(['-f', 'lavfi', '-i', 'color=s=256x256:d=0.1', '-c:v', 'h264_nvenc', '-f', 'null', '-']).then(() => true, () => false)); }
const audioArgs = (f) => (f === 'webm' ? ['-c:a', 'libopus', '-b:a', '192k'] : f === 'mov_prores' || f === 'wav' ? ['-c:a', 'pcm_s16le'] : f === 'mp3' ? ['-c:a', 'libmp3lame', '-q:a', '2'] : ['-c:a', 'aac', '-b:a', '256k']);

// The mix is made first as a file, so the frame pipe never waits on audio decoding.
export async function renderAudio(project, duration, out, format = 'wav') {
  const a = audioMix(project, duration);
  await run(['-y', ...a.inputs, '-filter_complex', a.filter, '-map', '[aout]', ...audioArgs(format), out]); return out;
}
export async function openEncoder({ project, width, height, fps, duration, format, quality, out, hardware, compact }) {
  if (!FORMATS[format]) throw new Error('Unknown format');
  const id = next++, gif = format === 'gif', wav = path.join(DIR, `mix-${process.pid}-${id}.wav`), hw = hardware && !['webm', 'gif', 'mov_prores'].includes(format) && (await hasNvenc());
  if (!gif) await renderAudio(project, duration, wav);
  const args = ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', compact ? 'nv12' : 'rgba', '-s', `${width}x${height}`, '-r', String(fps), '-i', 'pipe:0'];
  if (gif) args.push('-filter_complex', "[0:v]split[a][b];[a]palettegen[p];[b][p]paletteuse=dither=sierra2_4a", '-an');
  else args.push('-i', wav, '-map', '0:v', '-map', '1:a', '-vf', compact ? 'setparams=range=tv:colorspace=bt709:color_primaries=bt709:color_trc=bt709' : 'scale=out_color_matrix=bt709:out_range=tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', ...videoArgs(format, quality, hw && !(format === 'mp4_h264' && Math.max(width, height) > 4096)), ...(width * height > 9e6 ? (format === 'mp4_h264' ? ['-rc-lookahead', '10', '-threads', '8'] : format === 'mp4_h265' ? ['-x265-params', 'pools=8:rc-lookahead=10'] : []) : []), ...audioArgs(format), '-shortest', ...(out.endsWith('.mp4') || out.endsWith('.mov') ? ['-movflags', '+faststart'] : []));
  const part = out.replace(/(\.\w+)$/, '.part$1');
  const c = track(spawn(FF, [...args, part], { windowsHide: true })), e = { c, err: '', out, part, wav, hw };
  c.stderr.on('data', (d) => { e.err = (e.err + d).slice(-2000); }); c.stdin.on('error', () => {});
  e.done = new Promise((r) => { c.on('close', r); c.on('error', (x) => { e.err += x.message; r(-1); }); });
  encoders.set(id, e); return { id, hardware: !!hw, compact };
}
// Encoder for tools that redraw a clip frame by frame. `alpha` keeps transparency.
export function openRaw({ width, height, fps, alpha, file, start, duration, sound }) {
  const id = next++, out = path.join(DIR, `${alpha ? 'cutout' : 'redrawn'}-${Date.now()}.${alpha ? 'webm' : 'mp4'}`), part = out.replace(/(\.\w+)$/, '.part$1');
  const c = track(spawn(FF, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${width}x${height}`, '-r', String(fps), '-i', 'pipe:0', ...(sound ? ['-ss', String(start), '-t', String(duration), '-i', file, '-map', '0:v', '-map', '1:a:0'] : []), '-vf', 'scale=out_color_matrix=bt709:out_range=tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', ...(alpha ? ['-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-crf', '20', '-b:v', '0', '-row-mt', '1', '-cpu-used', '5', '-g', '15', '-auto-alt-ref', '0', '-c:a', 'libopus', '-b:a', '192k'] : X264), part], { windowsHide: true })), e = { c, err: '', out, part };
  c.stderr.on('data', (d) => { e.err = (e.err + d).slice(-2000); }); c.stdin.on('error', () => {}); e.done = new Promise((r) => { c.on('close', r); c.on('error', (x) => { e.err += x.message; r(-1); }); }); encoders.set(id, e); return id;
}
// Numbered pictures (shot_001.png, shot_002.png ...) become one video.
export async function importSequence(first, fps) {
  const m = /^(.*?)(\d+)(\.\w+)$/.exec(path.basename(first)); if (!m) throw new Error('Choose the first picture of a numbered set, for example shot_001.png');
  const dir = path.dirname(first), nums = fs.readdirSync(dir).map((f) => /^(.*?)(\d+)(\.\w+)$/.exec(f)).filter((x) => x && x[1] === m[1] && x[3].toLowerCase() === m[3].toLowerCase() && x[2].length === m[2].length).map((x) => +x[2]); let n = 0; while (nums.includes(+m[2] + n)) n++; if (n < 2) throw new Error('Only one picture was found. The names must count up without gaps.');
  const out = path.join(DIR, `sequence-${Date.now()}.mp4`), safe = (s) => s.replace(/%/g, '%%'); await run(['-framerate', String(fps), '-start_number', String(+m[2]), '-i', path.join(safe(dir), `${safe(m[1])}%0${m[2].length}d${m[3]}`), '-frames:v', String(n), '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', '-c:v', 'libx264', '-crf', '12', '-preset', 'fast', '-pix_fmt', 'yuv420p', out]); return out;
}
export const dir = () => DIR;
export const ffmpegPath = () => FF;
export async function writeFrame(id, bytes) {
  const e = encoders.get(id);
  if (!e) throw new Error('Export was stopped');
  if (e.c.exitCode != null) throw new Error('Encoder stopped: ' + e.err);
  if (!e.c.stdin.write(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength))) await Promise.race([new Promise((r) => e.c.stdin.once('drain', r)), e.done]);
}
export async function closeEncoder(id, cancel) {
  const e = encoders.get(id); if (!e) return null;
  encoders.delete(id);
  if (cancel) e.c.kill(); else e.c.stdin.end();
  const code = await e.done;
  if (e.wav) fs.rmSync(e.wav, { force: true });
  if (cancel || code !== 0) { fs.rmSync(e.part, { force: true }); if (cancel) return null; throw new Error('Export failed: ' + e.err); }
  fs.renameSync(e.part, e.out); return e.out;
}
