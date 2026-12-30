// Feature: screen recorder. Record a screen, all screens, a window or an area, with the PC's sound, the microphone and
// the camera; pause, a countdown, a control bar and shortcuts that zoom while recording. The result lands on the
// timeline (or in Media). The picture stays still unless the person zooms with the keyboard or switches Follow cursor on.
// The settings show in a window (F10, Record in Media) and in the Record tab of the library.
import { h, fill, modal, icon } from './ui.js';
import { valueAt } from '../core/model.js';
import { planZoom, planFollow, planCamera, pickPerson } from '../core/autozoom.js';
import { placeIn, cropTo } from '../core/screens.js';

const OPT = 'vs.recorder', ALLOW = 'vs.recorder.aiAllowed', SELF = new URLSearchParams(location.search).has('selftest');
const DEFAULTS = { kind: 'screen', display: '', window: '', fps: 60, size: '1080', quality: 'high', mic: true, micId: '', system: true, camera: false, countdown: 3, hide: true, cameraPip: false, alwaysDisplay: '', cameraId: '', cameraCorner: 'bottom-right', cameraSize: 0.2, cameraShape: 'circle', always: false, insert: 'playhead', followCursor: false, followBy: 'auto', zoomBy: 1.25, layout: 'side', aspect: 'free', clickSounds: true };
// Only known options are read, so settings saved by older versions (always-on smart zoom) no longer count.
export const recOptions = () => { try { const was = JSON.parse(localStorage.getItem(OPT) || '{}'); return Object.fromEntries(Object.entries(DEFAULTS).map(([k, v]) => [k, k === 'fps' ? Math.min(60, +(was[k] ?? v) || v) : (was[k] ?? v)])); } catch { return { ...DEFAULTS }; } }; // 120 fps is for one recording only; every new one starts at 60 or less
const keep = (o) => localStorage.setItem(OPT, JSON.stringify(Object.fromEntries(Object.keys(DEFAULTS).map((k) => [k, o[k]]))));
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), r3 = (v) => Math.round(v * 1000) / 1000;
// The codec list must match what the stream holds: asking for opus without a sound track makes Chromium write nothing.
// H.264 stops at 4096 pixels wide, so bigger screens use VP9.
const mimeFor = (video, audio, wide) => (video ? ['h264', 'vp9', 'vp8'].filter((k) => !(wide && k === 'h264')).map((k) => `video/webm;codecs=${k}${audio ? ',opus' : ''}`).concat('video/webm') : ['audio/webm;codecs=opus', 'audio/webm']).find((t) => MediaRecorder.isTypeSupported(t));
const bitsFor = (s, q) => { const t = s.getVideoTracks()[0], v = { ...(t?.getSettings() || {}), ...(t?.size || {}) }; const px = (v.width || 1920) * (v.height || 1080) * (v.frameRate || 30); return Math.round(Math.min(240e6, Math.max(8e6, px / ({ good: 10, high: 5, best: 2.5 }[q] || 5)))); };
let rec = null;
export const recording = () => rec;

// ---- Hardware recording (WebCodecs) ----
// Screen frames go straight to the graphics card's H.264 encoder on a fixed clock (the last picture repeats while the
// screen is still), and FFmpeg writes the stream into a file. Smooth 4K at 60 fps, and 120 fps where the card can.
// Some graphics cards say a setting works and then fail when encoding, so a few blank frames are encoded first.
// The encoder that passed is kept and used for the recording (opening a second one right away can fail on some cards).
const within = (p, ms) => Promise.race([p, wait(ms).then(() => { throw new Error('The encoder did not answer'); })]);
async function trial(config) {
  let bad = false, got = 0; const enc = new VideoEncoder({ output: (c, m) => { if (enc.out) enc.out(c, m); else got++; }, error: (e) => { if (enc.fail) enc.fail(e); else bad = true; } });
  try { enc.configure(config); const c = new OffscreenCanvas(config.width, config.height), g = c.getContext('2d'); for (let i = 0; i < 4; i++) { g.fillStyle = i % 2 ? '#222' : '#ddd'; g.fillRect(0, 0, config.width, config.height); const f = new VideoFrame(c, { timestamp: Math.round((i * 1e6) / config.framerate) }); enc.encode(f, { keyFrame: i === 0 }); f.close(); } await within(enc.flush(), 4000); } catch { bad = true; }
  if (bad || !got || enc.state !== 'configured') { try { enc.close(); } catch {} return null; }
  return enc;
}
async function pickEncoder(w, h, fps, quality) {
  const tries = fps > 60 ? [fps, 60] : [fps], div = { good: 14, high: 8, best: 5 }[quality] || 8;
  for (const f of tries) for (const hw of ['prefer-hardware', ...(w * h * f <= 1920 * 1080 * 60 ? ['no-preference'] : [])]) for (const codec of ['avc1.640034', 'avc1.64003c', 'avc1.640033', 'avc1.64002a']) for (const [latencyMode, bitrateMode] of [['realtime', 'variable'], ['quality', 'variable'], ['realtime', 'constant'], [undefined, undefined]]) {
    const config = { codec, width: w, height: h, framerate: f, bitrate: Math.round(Math.min(120e6, Math.max(6e6, (w * h * f) / div))), hardwareAcceleration: hw, ...(latencyMode && { latencyMode }), ...(bitrateMode && { bitrateMode }) };
    try { const r = await VideoEncoder.isConfigSupported(config); const enc = r.supported && (await trial(config)); if (enc) return { config, fps: f, hardware: hw === 'prefer-hardware', enc }; } catch {}
  }
  return null;
}
export async function hwPrepare(track, o) {
  if (!('VideoEncoder' in window) || !('MediaStreamTrackProcessor' in window)) { hwPrepare.why = 'WebCodecs is not available'; return null; }
  const rd = new MediaStreamTrackProcessor({ track }).readable.getReader(), first = await Promise.race([rd.read(), wait(o.firstWait || 5000).then(() => null)]);
  if (!first || first.done || !first.value) { rd.cancel().catch(() => {}); hwPrepare.why = 'no picture from the capture within 5 s'; return null; }
  let latest = first.value; const w = latest.displayWidth & ~1, h = latest.displayHeight & ~1, pick = await pickEncoder(w, h, o.fps, o.quality);
  if (!pick) { latest.close(); rd.cancel().catch(() => {}); hwPrepare.why = `no H.264 encoder for ${w}x${h}`; return null; }
  const ready = pick.enc;
  let onFrame = null, stopped = false;
  (async () => { try { while (!stopped) { const { value, done } = await rd.read(); if (done) break; latest?.close(); latest = value; onFrame?.(value); } } catch {} })();
  return {
    width: w, height: h, fps: pick.fps, hardware: pick.hardware, note: pick.fps < o.fps ? `This graphics card records ${w}x${h} at up to ${pick.fps} fps, so ${pick.fps} fps is used` : '',
    async start() {
      // Variable frame rate: a frame is encoded when the screen changes (at most fps a second), stamped with its real
      // time; a still screen repeats its picture about once a second. If the encoder falls behind, a frame is skipped.
      const stats = (hwPrepare.stats = { encoded: 0, skipped: 0, repeats: 0, maxQ: 0 }), period = 1e6 / pick.fps, maxQueue = Math.max(3, Math.round(pick.fps / 8));
      let id = null, failed = null, pending = [], sending = null, t0 = performance.now(), pausedAt = 0, pausedTotal = 0, lastTs = -1e12, lastKey = -1e12, avcC = null;
      const now = () => Math.round((performance.now() - t0 - pausedTotal) * 1000);
      const send = () => { if (sending || !pending.length || !id) return sending; const frames = pending; pending = []; sending = host.call('rec:enc_write', { id, frames }).catch((e) => { failed = failed || e; }).finally(() => { sending = null; send(); }); return sending; };
      let startOpen; const opening = new Promise((k) => { startOpen = { k }; });
      const enc = ready, handlers = {
        output: async (chunk, meta) => { const b = new Uint8Array(chunk.byteLength); chunk.copyTo(b); pending.push({ t: chunk.timestamp, key: chunk.type === 'key', data: b });
          if (!avcC && meta?.decoderConfig?.description) { avcC = new Uint8Array(meta.decoderConfig.description.buffer ? meta.decoderConfig.description.buffer.slice(0) : meta.decoderConfig.description); id = (await host.call('rec:enc_open', { width: w, height: h, avcC })).id; startOpen.k(); } send(); },
        error: (e) => { failed = failed || new Error(`${e.message} (${w}x${h} at ${pick.fps} fps)`); } };
      enc.out = handlers.output; enc.fail = handlers.error;
      const put = (frame, ts, repeat) => {
        if (enc.state !== 'configured' || pausedAt) return; stats.maxQ = Math.max(stats.maxQ, enc.encodeQueueSize);
        if (!repeat && ts - lastTs < period * 0.8) return; if (enc.encodeQueueSize > maxQueue) { stats.skipped++; return; }
        const f = new VideoFrame(frame, { timestamp: ts }), key = ts - lastKey >= 2e6; enc.encode(f, { keyFrame: key }); f.close(); if (key) lastKey = ts; lastTs = ts; stats.encoded++; if (repeat) stats.repeats++;
      };
      onFrame = (f) => put(f, now(), false); if (latest) put(latest, now(), true);
      const idle = setInterval(() => { if (latest && now() - lastTs > 1e6) put(latest, now(), true); }, 250);
      let fin; const done = new Promise((k, no) => { fin = { k, no }; }); done.catch(() => {});
      const r = { state: 'recording', mimeType: 'video/x-matroska;codecs=avc1', frames: () => stats.encoded,
        pause() { if (!pausedAt) { pausedAt = performance.now(); r.state = 'paused'; } }, resume() { if (pausedAt) { pausedTotal += performance.now() - pausedAt; pausedAt = 0; r.state = 'recording'; } },
        stop() { if (r.state === 'inactive') return; if (r.state === 'paused') r.resume(); const end = now(); if (latest) put(latest, end, true); r.state = 'inactive'; clearInterval(idle); onFrame = null;
          (async () => { if (enc.state === 'configured') { try { await within(enc.flush(), 8000); } catch (e) { failed = failed || e; } try { enc.close(); } catch {} }
            await Promise.race([opening, wait(3000)]); for (let i = 0; i < 400 && (sending || pending.length); i++) { send(); await (sending || wait(5)); }
            stopped = true; rd.cancel().catch(() => {}); latest?.close(); latest = null; track.stop(); if (failed) throw failed; if (!id) throw new Error('Nothing was recorded'); return { id, seconds: end / 1e6 }; })().then(fin.k, fin.no); } };
      return { r, done };
    },
    cancel() { stopped = true; try { ready.close(); } catch {} rd.cancel().catch(() => {}); latest?.close(); latest = null; },
  };
}

// ---- Native capture (like OBS) ----
// FFmpeg captures the monitor or window on the graphics card and encodes it with the card's own encoder.
// Pausing ends a piece and resuming starts the next; the pieces are joined without re-encoding.
function nativeRecorder(target, o) {
  const files = [], waits = []; let id = null;
  const begin = async () => { id = (await host.call('rec:native_start', { ...target, fps: o.fps, quality: o.quality })).id; }; // target carries fit for Full HD
  const end = () => { if (id == null) return; const k = id; id = null; waits.push(host.call('rec:native_stop', { id: k, raw: true }).then((x) => files.push(x.file))); };
  return { async start() {
    await begin(); let fin; const done = new Promise((k, no) => { fin = { k, no }; }); done.catch(() => {});
    const r = { state: 'recording', mimeType: 'video/x-matroska;codecs=avc1 (native)',
      pause() { if (r.state === 'recording') { r.state = 'paused'; end(); } },
      resume() { if (r.state === 'paused') { r.state = 'recording'; waits.push(begin()); } },
      stop() { if (r.state === 'inactive') return; const was = r.state; r.state = 'inactive'; (async () => { await Promise.all(waits); if (was === 'recording') end(); await Promise.all(waits); if (!files.length) throw new Error('Nothing was recorded'); return { files }; })().then(fin.k, fin.no); } };
    return { r, done };
  } };
}

// ---- Starting and stopping ----
// Chromium's video encoder needs a moment the first time it is used; until then it drops frames. A tiny recording
// of a small canvas wakes it up, so the first real recording is complete from its first second.
let warm = null;
export function warmEncoder() {
  if (warm) return warm;
  warm = (async () => {
    const c = Object.assign(document.createElement('canvas'), { width: 320, height: 180 }), g = c.getContext('2d'), st = c.captureStream(30); let n = 0;
    const id = setInterval(() => { g.fillStyle = `hsl(${(n++ * 9) % 360},60%,50%)`; g.fillRect(0, 0, 320, 180); }, 33);
    try {
      for (const audio of [false]) {
        const r = new MediaRecorder(st, { mimeType: mimeFor(true, audio) }); let got = false; r.ondataavailable = (e) => { if (e.data.size > 100) got = true; }; r.start(250);
        for (let i = 0; i < 30 && !got; i++) await wait(100); r.stop();
      }
    } catch {} finally { clearInterval(id); st.getTracks().forEach((t) => t.stop()); }
    return true;
  })();
  return warm;
}

// Windows sends screen frames only when something changes. This repeats the last frame at the chosen rate while the
// screen is still, so a recording always keeps real time (no short videos when nothing moved).
export async function steady(track, fps) {
  // The screen plays into a hidden video element and is drawn onto a canvas at a steady rate; the canvas is recorded.
  // Every frame is a fresh picture stamped with real time, so still moments keep their length and nothing is dropped.
  const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.srcObject = new MediaStream([track]); v.play().catch(() => {});
  // The real size is known only from the first picture (the track's settings report the largest size allowed).
  // The canvas size is then fixed: a recorder stops if the picture size changes while it runs.
  for (let i = 0; i < 80 && !v.videoWidth; i++) await wait(50);
  if (!v.videoWidth) return track;
  const c = Object.assign(document.createElement('canvas'), { width: v.videoWidth & ~1, height: v.videoHeight & ~1 }), g = c.getContext('2d', { alpha: false, desynchronized: true }), out = c.captureStream(Math.max(1, fps)).getVideoTracks()[0], counts = { frames: 0 };
  // Each new screen frame is drawn as soon as it arrives (smooth motion at 60 or 120 fps), never more often than
  // the chosen rate; while the screen is still, the timer repeats the last picture so time keeps going.
  const period = 1000 / Math.max(1, fps); let last = 0, done = false;
  const draw = (now) => { if (done) return; if (now - last < period * 0.8) return; last = now; g.drawImage(v, 0, 0, c.width, c.height); counts.frames++; };
  const end = () => { done = true; clearInterval(id); v.srcObject = null; if (out.readyState !== 'ended') out.stop(); };
  const onFrame = (now) => { if (done) return; if (track.readyState === 'ended' || out.readyState === 'ended') return end(); draw(performance.now()); v.requestVideoFrameCallback(onFrame); };
  if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(onFrame);
  draw(performance.now()); const id = setInterval(() => { if (track.readyState === 'ended' || out.readyState === 'ended') return end(); const now = performance.now(); if (now - last >= period * 1.5) draw(now); }, period / 2);
  const stop = out.stop.bind(out); Object.defineProperty(out, 'stop', { value: () => { stop(); track.stop(); clearInterval(id); v.srcObject = null; } });
  Object.defineProperty(out, 'source', { value: track }); Object.defineProperty(out, 'counts', { value: counts }); Object.defineProperty(out, 'size', { value: { width: c.width, height: c.height } });
  return out;
}

async function screenStream(sourceId, o) {
  const raw = await navigator.mediaDevices.getUserMedia({ video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: sourceId, maxFrameRate: o.fps, maxWidth: o.size === 'native' ? 7680 : 1920, maxHeight: o.size === 'native' ? 4320 : 1080 } } });
  const t = raw.getVideoTracks()[0], hw = o.webcodecs ? await hwPrepare(t, o).catch(() => null) : null; if (hw) return { stream: raw, hw };
  const g = await steady(t, o.fps); return { stream: g === t ? raw : new MediaStream([g]) };
}
function testStream() {
  const c = Object.assign(document.createElement('canvas'), { width: 640, height: 360 }), g = c.getContext('2d'); let f = 0;
  const id = setInterval(() => { f++; g.fillStyle = '#1b2440'; g.fillRect(0, 0, 640, 360); g.fillStyle = '#ffb020'; g.fillRect(40 + ((f * 6) % 520), 150, 80, 60); g.fillStyle = '#fff'; g.font = '28px Segoe UI'; g.fillText('Recorder test ' + f, 20, 40); }, 33);
  const s = c.captureStream(30); s.getVideoTracks()[0].addEventListener('ended', () => clearInterval(id)); s.stopDraw = () => clearInterval(id); return s;
}

// What to record, resolved to capture sources. o.kind: screen | all | window | area | test.
async function resolve(o) {
  if (o.kind === 'test') return { list: [{ kind: 'screen', test: true, box: null }], layout: null, bounds: null };
  const src = await host.call('rec:sources'), pick = (id) => src.displays.find((d) => d.id === String(id)) || src.displays.find((d) => d.primary) || src.displays[0];
  if (!src.displays.length) throw new Error('No screen can be recorded');
  if (o.kind === 'all') return { list: src.displays.map((d) => ({ kind: 'screen', sourceId: d.sourceId, display: d, box: src.layout.screens.find((s) => s.id === d.id) })), layout: src.layout, bounds: src.layout.bounds };
  if (o.kind === 'window') { const w = src.windows.find((x) => x.sourceId === o.window) || src.windows.find((x) => o.window && x.name.toLowerCase().includes(String(o.window).toLowerCase())); if (!w) throw new Error('That window is not open'); return { list: [{ kind: 'screen', sourceId: w.sourceId, window: w.name }], cursorId: w.sourceId }; }
  const d = pick(o.display); return { list: [{ kind: 'screen', sourceId: d.sourceId, display: d }], bounds: d.bounds, area: o.kind === 'area' ? o.rect : null, display: d };
}

export async function startRecording(app, o) {
  if (rec) throw new Error('A recording is already running');
  const plan = await resolve(o), streams = [];
  if (o.kind === 'area' && !plan.area) { plan.area = await host.call('rec:area', { displayId: plan.display.id, aspect: o.aspect }); if (!plan.area) return { cancelled: true }; }
  // Straight after Start: hide the editor, show the camera bubble and count down 3-2-1 on the recorded screen.
  // Everything else (encoder, capture, devices) is prepared during the countdown, so recording begins right when it ends.
  const onScreen = plan.display?.id || (await host.call('rec:sources').catch(() => ({ displays: [] }))).displays.find((d) => d.primary)?.id;
  if (o.hide && !plan.list[0].test) await host.call('rec:hide', { hide: true });
  if (o.cameraId && !plan.list[0].test) host.call('rec:camera', { show: true, displayId: onScreen, corner: o.cameraCorner, size: o.cameraSize, shape: o.cameraShape, deviceId: o.cameraId }).catch(() => app.toast('The camera bubble could not open', true));
  const counting = o.countdown > 0 && !SELF && !plan.list[0].test ? host.call('rec:overlay', { displayId: onScreen, mode: 'countdown', rect: o.kind === 'area' ? plan.area : null, seconds: o.countdown }) : Promise.resolve();
  await Promise.race([warmEncoder(), wait(3500)]);
  // Native capture when the graphics card's encoder was found and every source has a Windows handle.
  const caps = plan.list[0].test || o.native === false ? null : await Promise.race([host.call('rec:native_caps').catch(() => null), wait(5000).then(() => null)]);
  // Full HD (the default): a screen bigger than 1920x1080 is scaled down to fit, keeping its shape; smaller ones stay as they are.
  const screenPx = (x) => x.display?.pixels || plan.display?.pixels || { width: Math.round(screen.width * devicePixelRatio), height: Math.round(screen.height * devicePixelRatio) };
  const fit = (x) => { if (o.size === 'native') return null; const px = screenPx(x); return px.width > 1920 || px.height > 1080 ? { w: 1920, h: 1080 } : null; };
  const target = (x) => { const t = x.window ? { hwnd: String(x.sourceId).split(':')[1] } : x.display?.hmonitor ? { hmonitor: x.display.hmonitor } : null; if (t && fit(x)) t.fit = fit(x); return t; };
  const native = !!caps?.encoder && plan.list.every((x) => target(x));
  try {
    if (native && o.kind === 'area' && plan.area) { const px = plan.display.pixels, A = plan.area, l = Math.round(A.x * px.width) & ~1, t = Math.round(A.y * px.height) & ~1, w = Math.round(A.w * px.width) & ~1, hh = Math.round(A.h * px.height) & ~1; plan.crop = { l, t, r: Math.max(0, px.width - l - w), b: Math.max(0, px.height - t - hh) }; }
    for (const s of plan.list) streams.push({ ...s, ...(native ? { native: { ...target(s), ...(plan.crop && { crop: plan.crop }) } } : s.test ? { stream: testStream() } : await screenStream(s.sourceId, o)) });
    if (o.system && !plan.list[0].test) {
      try { await host.call('rec:loopback', plan.list[0].sourceId); const d = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true }); d.getVideoTracks().forEach((t) => t.stop()); const a = d.getAudioTracks()[0]; if (a) { if (streams[0].hw || streams[0].native) streams.push({ kind: 'system', stream: new MediaStream([a]) }); else streams[0].stream = new MediaStream([...streams[0].stream.getVideoTracks(), a]); } }
      catch { app.toast('The PC sound could not be recorded; recording the picture'); }
    }
    if (o.mic) try { streams.push({ kind: 'mic', stream: await navigator.mediaDevices.getUserMedia({ audio: { deviceId: o.micId ? { exact: o.micId } : undefined, echoCancellation: false, noiseSuppression: false } }) }); } catch { app.toast('No microphone; recording without it'); }
    if (o.camera && !o.cameraId) try { streams.push({ kind: 'camera', stream: await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } } }) }); } catch { app.toast('No camera; recording without it'); }
  } catch (e) { streams.forEach((s) => s.stream?.getTracks().forEach((t) => t.stop())); host.call('rec:overlay', { mode: 'off' }).catch(() => {}); host.call('rec:camera', { show: false }).catch(() => {}); if (o.hide) host.call('rec:hide', { hide: false }).catch(() => {}); throw e; }

  // The first capture after start-up can take a second or two to send its first picture; start everything together after it.
  // Countdown, then hide the editor and show the control bar.
  await counting;
  if (!SELF && !plan.list[0].test) await host.call('rec:overlay', { displayId: onScreen, mode: o.kind === 'area' ? 'frame' : 'off', rect: o.kind === 'area' ? plan.area : null });
  const R = (rec = { o, plan, streams, t0: performance.now(), paused: 0, pausedAt: 0, level: o.followCursor && o.followBy === 'auto' && plan.list.length === 1 ? o.zoomBy : 1, zooms: [], meter: 0, at: app.player.time, sel: [...app.sel] });
  for (const s of streams) {
    if (s.hw) { const h = await s.hw.start(); s.r = h.r; s.done = h.done; if (s.hw.note) app.toast(s.hw.note); continue; }
    if (s.native) { const h = await nativeRecorder(s.native, o).start(); s.r = h.r; s.done = h.done; R.t0 = performance.now(); continue; }
    const video = s.stream.getVideoTracks().length, audio = s.stream.getAudioTracks().length, r = new MediaRecorder(s.stream, { mimeType: mimeFor(video, audio, (s.stream.getVideoTracks()[0]?.size?.width || 0) > 4096), ...(video && { videoBitsPerSecond: bitsFor(s.stream, o.quality) }), ...(audio && { audioBitsPerSecond: 256000 }) }), parts = [];
    s.sizes = []; r.ondataavailable = (e) => { s.sizes.push(e.data.size); if (e.data.size) parts.push(e.data); }; r.onerror = (e) => { s.err = e.error?.message || e.error?.name || 'error'; }; s.done = new Promise((k, no) => { r.onstop = () => { s.stream.getTracks().forEach((t) => t.stop()); s.stream.stopDraw?.(); parts.length ? k(new Blob(parts)) : no(new Error('Nothing was recorded')); }; }); s.done.catch(() => {}); s.r = r; r.start(1000);
    const vt = s.stream.getVideoTracks()[0]; (vt?.source || vt)?.addEventListener('ended', () => { if (rec === R && s.kind === 'screen') stopAndPlace(app).catch((e) => app.toast(e.message, true)); });
  }
  const mic = streams.find((s) => s.kind === 'mic'); if (mic) { try { const ac = new AudioContext(), an = ac.createAnalyser(); ac.createMediaStreamSource(mic.stream).connect(an); const buf = new Float32Array(an.fftSize); R.meterStop = () => ac.close(); R.meterRead = () => { an.getFloatTimeDomainData(buf); let m = 0; for (const v of buf) m = Math.max(m, Math.abs(v)); return m; }; } catch {} }
  if (!plan.list[0].test) {
    const cur = plan.cursorId ? plan.cursorId : plan.layout ? { bounds: plan.bounds, layout: plan.layout } : { bounds: plan.bounds };
    if (!o.noCursor) R.pointer = host.call('cursor:start', cur).catch(() => null);
    R.keys = await host.call('rec:keys', { on: true }).catch(() => null); if (!o.noBar) await host.call('rec:bar', { show: true }).catch(() => {});
  }
  R.tick = setInterval(() => host.call('rec:state', { seconds: elapsed(R), paused: !!R.pausedAt, level: R.meterRead?.() || 0, zoom: R.level }).catch(() => {}), 250);
  app.emit?.('recording', true);
  return { recording: true, native: native ? caps.encoder : null, sources: plan.list.map((s) => s.display?.name || s.window || (s.test ? 'test' : 'screen')), area: plan.area || null, shortcuts: R.keys?.keys || null };
}
const elapsed = (R) => ((R.pausedAt || performance.now()) - R.t0 - R.paused) / 1000;

export async function pauseRecording(on) {
  const R = rec; if (!R) throw new Error('Nothing is recording'); const now = on ?? !R.pausedAt;
  if (now && !R.pausedAt) { R.pausedAt = performance.now(); R.streams.forEach((s) => s.r.state === 'recording' && s.r.pause()); }
  else if (!now && R.pausedAt) { R.paused += performance.now() - R.pausedAt; R.pausedAt = 0; R.streams.forEach((s) => s.r.state === 'paused' && s.r.resume()); }
  await host.call('cursor:pause', !!R.pausedAt).catch(() => {}); return { paused: !!R.pausedAt, seconds: r3(elapsed(R)) };
}
// A zoom made while recording, at the pointer: kept with the recording and applied to the clip afterwards.
export async function zoomRecording(level) {
  const R = rec; if (!R) throw new Error('Nothing is recording'); R.level = Math.max(1, Math.min(4, level));
  const q = (R.pointer && (await host.call('cursor:now').catch(() => null))) || { t: elapsed(R), x: 0.5, y: 0.5 }; R.zooms.push({ t: q.t, level: R.level, x: q.x, y: q.y }); return { zoom: R.level };
}

export async function stopAndPlace(app) {
  const R = rec; if (!R) throw new Error('Nothing is recording'); rec = null;
  clearInterval(R.tick); R.meterStop?.(); if (R.pausedAt) { R.paused += performance.now() - R.pausedAt; R.pausedAt = 0; }
  const seconds = elapsed(R); R.streams.forEach((s) => s.r.state !== 'inactive' && s.r.stop());
  await host.call('rec:keys', { on: false }).catch(() => {}); await host.call('rec:bar', { show: false }).catch(() => {}); await host.call('rec:camera', { show: false }).catch(() => {}); await host.call('rec:overlay', { mode: 'off' }).catch(() => {}); if (R.o.hide) await host.call('rec:hide', { hide: false }).catch(() => {});
  const trail = R.pointer ? (await R.pointer, await host.call('cursor:stop').catch(() => null)) : R.o.testCursor || null;
  if (trail) { trail.zooms = R.zooms; if (R.plan.area) trail.area = R.plan.area; }
  app.emit?.('recording', false);
  const files = []; let sysFile = null;
  for (const s of R.streams.filter((x) => x.kind === 'system')) { try { const b = await s.done; sysFile = await host.call('media:record', { bytes: new Uint8Array(await b.arrayBuffer()), ext: 'webm' }); } catch {} }
  for (const s of R.streams) {
    if (s.kind === 'system') continue;
    if (s.native) { try { const { files: parts } = await s.done; const f = await host.call('rec:native_join', { files: parts, audio: files.some((x) => x.kind === 'screen') ? null : sysFile }), media = await host.call('media:fix', f); if (trail) await host.call('cursor:save', { file: media.path, data: { ...(s.box ? { ...trail, screen: s.box } : trail), ...(R.plan.crop && { cropped: true }) } }).catch(() => {}); files.push({ ...s, media }); } catch (e) { app.toast('A screen could not be saved: ' + e.message.slice(0, 600), true); console.warn('native save', e.message); } continue; }
    if (s.hw) { try { const { id } = await s.done; const f = await host.call('rec:enc_close', { id, audio: files.some((x) => x.kind === 'screen') ? null : sysFile }), media = await host.call('media:fix', f); if (trail) await host.call('cursor:save', { file: media.path, data: s.box ? { ...trail, screen: s.box } : trail }).catch(() => {}); files.push({ ...s, media }); } catch (e) { app.toast('A screen could not be saved: ' + e.message, true); } continue; }
    let blob; try { blob = await s.done; } catch { continue; }
    const f = await host.call('media:record', { bytes: new Uint8Array(await blob.arrayBuffer()), ext: /h264|avc1|matroska/i.test(s.r.mimeType || '') ? 'mkv' : 'webm' }), media = await host.call('media:fix', f);
    if (s.kind === 'screen' && trail) await host.call('cursor:save', { file: media.path, data: s.box ? { ...trail, screen: s.box } : trail }).catch(() => {});
    files.push({ ...s, media });
  }
  if (!files.some((f) => f.kind === 'screen')) throw new Error('Nothing was recorded. Record for a little longer.');
  // A click sound for each recorded mouse click (the "Mouse Click" sound of the VideoScrive set).
  if (trail?.clicks?.length && R.o.clickSounds !== false && R.o.insert !== 'media') { try { const x = (app.content?.sounds || []).find((q) => q.id === 'sfx_mouse_click') || (app.content?.sounds || []).find((q) => /click/i.test(q.name)); if (x) R.clickMedia = app.project.media.find((m) => m.path === x.file)?.id || (await app.importFiles([x.file]))[0].id; } catch {} }
  const out = place(app, R, files, trail, seconds), main = files.find((f) => f.kind === 'screen'), pm = app.project.media.find((x) => x.path === main?.media.path), pc = app.project.clips.find((c) => c.id === out.clips[0]);
  if (pm && !SELF) app.recorded(pm, pc, `Screen recording (${Math.round(seconds)} s${out.autoZoom?.keyframes ? ', zoom added' : ''})`);
  return out;
}

// ---- Putting the recording in the project ----
function place(app, R, files, trail, seconds) {
  const o = R.o, p = app.project, out = { seconds: r3(seconds), clips: [], media: [], clicks: trail?.clicks?.length || 0, zooms: R.zooms.length, notes: [] };
  return app.group(() => {
    const ids = files.map((f) => { const { mediaId } = app.exec('add_media', { media: f.media }); out.media.push(mediaId); return { ...f, mediaId }; });
    if (o.insert === 'media') return out;
    let at = R.at, len = null;
    if (o.insert === 'replace' && R.sel.length) { const c = p.clips.find((x) => x.id === R.sel[0]); if (c) { at = c.start; len = c.duration; app.exec('delete_clips', { clipIds: [c.id] }); } }
    const screens = ids.filter((f) => f.kind === 'screen');
    for (const f of screens) {
      const { trackId } = app.exec('add_track', { type: 'video' }), c = app.exec('add_clip', { mediaId: f.mediaId, trackId, start: at, ...(len && { duration: Math.min(len, f.media.duration || len) }) }); out.clips.push(c.id);
      const m = app.project.media.find((x) => x.id === f.mediaId);
      if (f.box && o.layout === 'side' && R.plan.layout) app.exec('set_clip', { clipIds: [c.id], props: placeIn({ ...f.box, lw: R.plan.layout.bounds.width, lh: R.plan.layout.bounds.height }, m, p.width, p.height), label: f.display?.name });
      else if (R.plan.area && m?.width && !f.native) app.exec('set_clip', { clipIds: [c.id], props: cropTo(R.plan.area, m, p.width, p.height), label: 'Area recording' });
      else if (R.plan.area) app.exec('set_clip', { clipIds: [c.id], label: 'Area recording' });
    }
    for (const f of ids.filter((x) => x.kind === 'mic')) out.clips.push(app.exec('add_clip', { mediaId: f.mediaId, start: at }).id);
    for (const f of ids.filter((x) => x.kind === 'camera')) { const { trackId } = app.exec('add_track', { type: 'video' }), c = app.exec('add_clip', { mediaId: f.mediaId, trackId, start: at }); app.exec('set_clip', { clipIds: [c.id], props: { scale: 0.26, x: 0.34, y: 0.33, radius: 0.5, shadow: 0.5 }, label: 'Camera' }); out.clips.push(c.id); }
    if (R.clickMedia && trail?.clicks?.length && out.clips[0]) {
      const c = app.project.clips.find((x) => x.id === out.clips[0]), { trackId } = app.exec('add_track', { type: 'audio' }); let n = 0;
      for (const k of trail.clicks.slice(0, 300)) { const t = c.start + (k.t - (c.in || 0)) / (c.speed || 1); if (t < c.start || t > c.start + c.duration) continue; try { const s2 = app.exec('add_clip', { mediaId: R.clickMedia, trackId, start: Math.max(0, t - 0.005) }); app.exec('set_clip', { clipIds: [s2.id], props: { volume: 0.55 } }); n++; } catch {} }
      out.clickSounds = n;
    }
    if (trail && screens.length === 1 && (o.autoZoom === 'smart' || o.followCursor || R.zooms.length)) { try { out.autoZoom = applyCamera(app, out.clips[0], trail, o.autoZoom === 'smart' ? 'smart' : 'camera', o.autoZoom === 'smart' ? {} : { zoom: o.zoomBy, follow: o.followCursor, auto: o.followBy === 'auto' }); } catch (e) { out.notes.push(e.message); } }
    return out;
  });
}

// Camera keys (zoom level + the point in the middle, 0..1 of the recorded area) become scale, x and y keyframes.
export function applyCamera(app, clipId, data, mode = 'smart', opts = {}) {
  const p = app.project, c = p.clips.find((x) => x.id === clipId); if (!c) throw new Error('No clip ' + clipId);
  const m = p.media.find((x) => x.id === c.mediaId); if (!m?.width) throw new Error('Choose a video clip');
  if (['x', 'y', 'scale'].some((k) => c.keyframes?.[k]?.length)) throw new Error('This clip already moves or zooms. Remove that animation first.');
  const a = data.area || { x: 0, y: 0, w: 1, h: 1 }, norm = (q) => ({ ...q, x: (q.x - a.x) / a.w, y: (q.y - a.y) / a.h });
  const d = { samples: (data.samples || []).map(norm), clicks: (data.clicks || []).map(norm), zooms: (data.zooms || []).map(norm) };
  const keys = mode === 'camera' ? planCamera(d, opts) : mode === 'follow' ? planFollow(d, { zoom: opts.zoom || 1.6 }) : planZoom(d, { zoom: opts.zoom || 1.8, onlyClicks: !!opts.onlyClicks });
  const local = keys.map((k) => ({ ...k, t: (k.t - c.in) / (c.speed || 1) })).filter((k) => k.t >= -0.5 && k.t <= c.duration + 0.5).map((k) => ({ ...k, t: Math.min(c.duration, Math.max(0, k.t)) }));
  if (!local.length) return { keyframes: 0, note: mode === 'follow' ? 'The pointer path does not cover this clip' : 'Nothing to zoom on: no clicks or pauses of the pointer here' };
  const fit = Math.min(p.width / m.width, p.height / m.height), kw = (m.width * fit) / p.width, kh = (m.height * fit) / p.height, B = valueAt(c, 'scale', 0) || 1, M = data.cropped ? { x: 0, y: 0, w: 1, h: 1 } : a;
  const edge = (v, z) => { const half = Math.min(0.5, 0.5 / z); return Math.min(1 - half, Math.max(half, v)); }, fx = (k) => M.x + edge(k.cx, k.z) * M.w, fy = (k) => M.y + edge(k.cy, k.z) * M.h, r5 = (v) => Math.round(v * 1e5) / 1e5, uniq = (l) => l.filter((q, i) => i === 0 || q.t > l[i - 1].t + 1e-3);
  // edge() keeps the picture filling the frame: at full view the middle is always the middle, wherever the pointer is.
  const kf = (fn) => uniq(local.map((k) => ({ t: r3(k.t), v: r5(fn(k)), ease: k.ease || 'ease' })));
  app.exec('set_keyframes', { clipId, prop: 'scale', keyframes: kf((k) => B * k.z) });
  app.exec('set_keyframes', { clipId, prop: 'x', keyframes: kf((k) => -(fx(k) - 0.5) * kw * B * k.z) });
  app.exec('set_keyframes', { clipId, prop: 'y', keyframes: kf((k) => -(fy(k) - 0.5) * kh * B * k.z) });
  return { keyframes: local.length, zoomedSeconds: r3(local.reduce((s, k, i) => s + (i && local[i - 1].z > 1 ? k.t - local[i - 1].t : 0), 0)), mode };
}
async function cursorOf(app, clipId) {
  const c = app.project.clips.find((x) => x.id === clipId); if (!c) throw new Error('No clip ' + clipId); const m = app.project.media.find((x) => x.id === c.mediaId);
  const d = m?.path && (await host.call('cursor:load', m.path).catch(() => null)); if (!d) throw new Error('This clip has no pointer path. It must be a screen recording made in VideoScrive.'); return d;
}

// ---- Asking the person ----
function ask(title, text, buttons) { return new Promise((res) => { let m; m = modal(title, [h('p', {}, text), h('div', { class: 'row end' }, buttons.map(([v, label, hot]) => h('button', { class: 'btn' + (hot ? ' hot' : ''), onclick: () => { res(v); m.close(); } }, label)))], { onclose: () => res(null) }); }); }
async function permit(what) {
  if (SELF || localStorage.getItem(ALLOW) === '1') return true;
  const r = await ask('Allow the AI to record your screen?', `The AI wants to record ${what}. Only allow this if you asked it to.`, [['no', 'Don\'t allow'], ['always', 'Always allow'], ['once', 'Allow once', true]]);
  if (r === 'always') localStorage.setItem(ALLOW, '1'); return r === 'once' || r === 'always';
}

// ---- The recorder window ----
// ---- Devices ----
// Camera and microphone access. Windows can block desktop apps in its privacy settings; then we say so and offer the page.
async function openDevice(app, kind, deviceId) {
  try { return await navigator.mediaDevices.getUserMedia(kind === 'camera' ? { video: { ...(deviceId ? { deviceId: { exact: deviceId } } : {}), width: { ideal: 1280 }, height: { ideal: 720 } } } : { audio: { ...(deviceId ? { deviceId: { exact: deviceId } } : {}), echoCancellation: false, noiseSuppression: false } }); }
  catch (e) {
    const what = kind === 'camera' ? 'camera' : 'microphone', why = e.name === 'NotAllowedError' || e.name === 'SecurityError' ? `Windows is blocking the ${what} for desktop apps.` : e.name === 'NotReadableError' ? `The ${what} is being used by another app (close it and try again).` : e.name === 'NotFoundError' || e.name === 'OverconstrainedError' ? `No ${what} was found.` : `The ${what} could not start: ${e.message}`;
    const err = new Error(why); err.privacy = e.name === 'NotAllowedError' || e.name === 'SecurityError'; err.what = what; throw err;
  }
}
const devices = async () => { const l = await navigator.mediaDevices.enumerateDevices().catch(() => []); return { cams: l.filter((d) => d.kind === 'videoinput' && d.deviceId), mics: l.filter((d) => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'communications') }; };
function meter(stream) { try { const ac = new AudioContext(), an = ac.createAnalyser(); ac.createMediaStreamSource(stream).connect(an); const buf = new Float32Array(an.fftSize); return { read: () => { an.getFloatTimeDomainData(buf); let m = 0; for (const v of buf) m = Math.max(m, Math.abs(v)); return m; }, close: () => ac.close() }; } catch { return { read: () => 0, close: () => {} }; } }

// ---- Camera-only and voice-only recording ----
async function recordLocal(app, o) {
  const cam = o.kind === 'camera', streams = [];
  try { if (cam) streams.push(await openDevice(app, 'camera', o.cameraId)); if (o.micId !== 'none') streams.push(await openDevice(app, 'mic', o.micId === 'default' ? '' : o.micId)); }
  catch (e) { streams.forEach((x) => x.getTracks().forEach((t) => t.stop())); return deviceError(app, e); }
  const all = new MediaStream(streams.flatMap((x) => x.getTracks())); if (!all.getTracks().length) return app.toast('Choose a microphone first', true);
  const video = h('video', { class: 'rec-live', autoplay: true, muted: true, playsInline: true }); if (cam) video.srcObject = all;
  const big = h('div', { class: 'rec-big' }, cam ? video : h('div', { class: 'rec-voice' }, h('div', { class: 'rec-vm' }, h('i', {}))));
  const time = h('b', { class: 'rec-time' }, '00:00'), stopBtn = h('button', { class: 'btn bad' }, icon('stop'), 'Stop'), status = h('span', { class: 'dim' }, 'Starting…'), lv = meter(all), m = modal(cam ? 'Camera recording' : 'Voiceover', [big, h('div', { class: 'row' }, status, h('span', { class: 'grow' }), time, stopBtn)], { wide: cam, onclose: () => finish(false) });
  const level = setInterval(() => { const v = Math.min(1, lv.read() * 1.6); const bar = big.querySelector('.rec-vm i'); if (bar) bar.style.width = Math.round(v * 100) + '%'; }, 80);
  let r, parts = [], t0 = 0, tick, ended = false;
  const finish = async (keep) => {
    if (ended) return; ended = true; clearInterval(tick); clearInterval(level); lv.close();
    if (r && r.state !== 'inactive') { await new Promise((k) => { r.onstop = k; r.stop(); }); }
    all.getTracks().forEach((t) => t.stop()); m.close();
    if (!keep) return; if (!parts.length || (performance.now() - t0) < 500) return app.toast('Nothing was recorded. Record for at least a second.', true);
    const f = await host.call('media:record', { bytes: new Uint8Array(await new Blob(parts).arrayBuffer()), ext: /h264|avc1|matroska/i.test(r.mimeType) ? 'mkv' : 'webm' }), media = await host.call('media:fix', f), at = app.player.time;
    let placed; app.group(() => { const { mediaId } = app.exec('add_media', { media }); const tr = app.exec('add_track', { type: cam ? 'video' : 'audio' }).trackId; placed = app.exec('add_clip', { mediaId, start: at, trackId: tr }); if (cam && o.cameraPip) app.exec('set_clip', { clipIds: [placed.id], props: { scale: 0.3, x: o.cameraCorner?.includes('left') ? -0.33 : 0.33, y: o.cameraCorner?.includes('top') ? -0.3 : 0.3, radius: o.cameraShape === 'circle' ? 0.5 : 0.12, shadow: 0.5 }, label: 'Camera' }); });
    app.recorded(app.project.media.find((x) => x.path === media.path), app.project.clips.find((c) => c.id === placed.id), cam ? 'Camera recording' : 'Voiceover');
  };
  stopBtn.onclick = () => finish(true);
  for (let n = o.countdown || 0; n > 0; n--) { status.textContent = `Starting in ${n}…`; await wait(1000); if (ended) return; }
  const v = all.getVideoTracks().length, a = all.getAudioTracks().length;
  r = new MediaRecorder(all, { mimeType: v ? mimeFor(true, a, false) : mimeFor(false), ...(v && { videoBitsPerSecond: 12e6 }), ...(a && { audioBitsPerSecond: 256000 }) });
  r.ondataavailable = (e) => e.data.size && parts.push(e.data); r.start(1000); t0 = performance.now(); status.textContent = cam ? '● Recording camera' : '● Recording voice';
  tick = setInterval(() => { const s2 = Math.floor((performance.now() - t0) / 1000); time.textContent = `${String(Math.floor(s2 / 60)).padStart(2, '0')}:${String(s2 % 60).padStart(2, '0')}`; }, 250);
  all.getTracks().forEach((t) => t.addEventListener('ended', () => finish(true)));
}
function deviceError(app, e) {
  if (e.privacy) { const m = modal('Allow the ' + e.what, [h('p', {}, e.message), h('p', { class: 'dim' }, `Open Windows Settings, Privacy and security, ${e.what === 'camera' ? 'Camera' : 'Microphone'}, and switch on "Let desktop apps access your ${e.what}".`), h('div', { class: 'row end' }, h('button', { class: 'btn hot', onclick: () => { host.call('rec:privacy', { what: e.what }); m.close(); } }, 'Open Windows privacy settings'))]); return; }
  app.toast(e.message, true);
}

// ---- The recorder panel ----
async function dialog(app, preset = {}) {
  let m; const p = await recorderPanel(app, preset, { begin: () => m.close() }); m = modal('Record', [p.body], { wide: true, onclose: p.stop }); await p.start();
}
// The settings themselves. In the Record tab (tab: true) they stay open; begin is called when recording starts.
export async function recorderPanel(app, preset = {}, { tab = false, begin } = {}) {
  // Shown at once with what Windows knows; pictures, camera and microphone names follow in start().
  const o = { ...recOptions(), ...preset }, src = await host.call('rec:sources', { part: 'list' }); let busy = false, was = !!rec, looked = false, devs = o.cameraId === 'first' ? await devices() : { cams: [], mics: [] };
  if (!o.display || !src.displays.some((d) => d.id === o.display)) o.display = (src.displays.find((d) => d.primary) || src.displays[0])?.id || '';
  if (o.cameraId === 'first') o.cameraId = devs.cams[0]?.deviceId || '';
  if (o.cameraId && devs.cams.length && devs.cams.every((d) => d.deviceId !== o.cameraId) && devs.cams.some((d) => !d.label)) { /* labels appear after the first permission; keep the saved id */ }
  const NAMES = { h264_nvenc: 'your NVIDIA graphics card (NVENC)', h264_amf: 'your AMD graphics card (AMF)', h264_qsv: 'your Intel graphics (Quick Sync)', libx264: 'the processor (x264, slower)' };
  const encLine = h('p', { class: 'dim small' }, ''), readCaps = () => host.call('rec:native_caps').then((c) => { encLine.textContent = c?.encoder ? `Records on ${NAMES[c.encoder] || c.encoder}: smooth up to 4K. 120 fps needs a 120 Hz screen.` : ''; }).catch(() => {});
  let camStream = null, micStream = null, lv = null, live = null; const preview = h('video', { class: 'rec-prev', autoplay: true, muted: true, playsInline: true }), level = h('div', { class: 'rec-vm' }, h('i', {})), camNote = h('p', { class: 'dim small' }, '');
  const stopPreview = () => { camStream?.getTracks().forEach((t) => t.stop()); micStream?.getTracks().forEach((t) => t.stop()); camStream = micStream = null; lv?.close(); lv = null; clearInterval(live); };
  const startCam = async () => { camStream?.getTracks().forEach((t) => t.stop()); camStream = null; camNote.textContent = ''; if (!o.cameraId) return; try { camStream = await openDevice(app, 'camera', o.cameraId); preview.srcObject = camStream; preview.play().catch(() => {}); devs = await devices(); } catch (e) { camNote.textContent = e.message; if (e.privacy) camNote.append(' ', h('button', { class: 'link', onclick: () => host.call('rec:privacy', { what: 'camera' }) }, 'Open privacy settings')); } };
  const startMic = async () => { micStream?.getTracks().forEach((t) => t.stop()); micStream = null; lv?.close(); lv = null; if (!o.micId || o.micId === 'none') return; try { micStream = await openDevice(app, 'mic', o.micId === 'default' ? '' : o.micId); lv = meter(micStream); devs = await devices(); } catch (e) { app.toast(e.message, true); } };
  const body = h('div', { class: 'recdlg' + (tab ? ' intab' : '') });
  const watch = () => { clearInterval(live); live = setInterval(() => {
    // The tab was replaced by another project or the start screen: let go of the camera and microphone.
    if (tab && !body.isConnected) return stopPreview();
    if (tab && !busy && was !== !!rec) { was = !!rec; draw(); if (!was) start(); }
    const i = level.querySelector('i'); if (i) i.style.width = Math.round(Math.min(1, (lv?.read() || 0) * 1.6) * 100) + '%';
  }, 80); };
  const sel = (k, list, label, then) => h('label', { class: 'row' }, h('span', { class: 'dim grow' }, label), h('select', { onchange: (e) => { const v = e.target.value; o[k] = v !== '' && !isNaN(+v) && !/^[0-9a-f]{20,}$/i.test(v) ? +v : v; then?.(); } }, list.map(([v, l]) => h('option', { value: v, selected: String(o[k]) === String(v) }, l))));
  const chk = (k, label) => h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: !!o[k], onchange: (e) => { o[k] = e.target.checked; } }), label);
  const MODES = [['screen', 'monitor', 'Entire screen'], ['window', 'media', 'Specific window'], ['area', 'crop', 'Custom area'], ['all', 'grid', `All screens (${src.displays.length})`], ...(tab ? [['studio', 'record', 'Screen and camera']] : []), ['camera', 'camera', 'Camera only'], ['voice', 'mic', 'Voice only']];
  const screenMode = () => !['camera', 'voice'].includes(o.kind);
  const studio = () => tab && o.kind === 'screen' && !!o.cameraId, isOn = (k) => (k === 'studio' ? studio() : o.kind === k && !(k === 'screen' && studio()));
  const draw = () => {
    if (tab && (busy || rec)) return fill(body, h('div', { class: 'rec-now' }, h('b', {}, rec ? '● Recording' : 'Starting…'), h('p', { class: 'dim' }, 'Ctrl+Shift+F10 stops the recording.'), rec ? h('button', { class: 'btn bad', onclick: () => app.attempt(() => stopAndPlace(app)) }, icon('stop'), 'Stop recording') : null));
    const modes = h('div', { class: 'rec-modes' }, MODES.map(([k, ic, l]) => h('button', { class: 'rec-mode' + (isOn(k) ? ' on' : ''), onclick: async () => { if (k === 'studio') { o.kind = 'screen'; if (!o.cameraId) { o.cameraId = devs.cams[0]?.deviceId || ''; if (o.cameraId) await startCam(); else camNote.textContent = 'No camera was found.'; } return draw(); } if (tab && k === 'screen' && o.cameraId) { o.cameraId = ''; await startCam(); } o.kind = k; if (k === 'window') lookAround(); if (k === 'camera' && !o.cameraId) { devs = await devices(); if (!devs.cams.length) { try { (await navigator.mediaDevices.getUserMedia({ video: true })).getTracks().forEach((t) => t.stop()); devs = await devices(); } catch {} } o.cameraId = devs.cams[0]?.deviceId || ''; if (!o.cameraId) camNote.textContent = 'No camera was found. Connect one, or allow desktop apps to use the camera in Windows privacy settings.'; else await startCam(); } draw(); } }, icon(ic), h('span', {}, l))));
    const card = (thumb, name, sub, on, pick) => h('button', { class: 'card rec-src' + (on ? ' on' : ''), onclick: pick }, h('div', { class: 'pic', style: thumb ? `background-image:url("${thumb}")` : '' }, thumb ? null : icon('monitor')), h('span', {}, name), sub ? h('em', {}, sub) : null);
    const pickers = o.kind === 'window' ? h('div', { class: 'list rec-list' }, src.windows.length ? src.windows.map((w) => card(w.thumb, w.name, '', o.window === w.sourceId, () => { o.window = w.sourceId; draw(); })) : h('div', { class: 'note' }, looked ? 'No open window was found.' : 'Finding windows…'))
      : o.kind === 'all' ? h('div', { class: 'rec-layout' }, src.layout.screens.map((sc, i) => h('div', { style: `left:${sc.x * 100}%;top:${sc.y * 100}%;width:${sc.w * 100}%;height:${sc.h * 100}%;background-image:url("${src.displays.find((d) => d.id === sc.id)?.thumb}")` }, h('b', {}, String(i + 1)))))
      : screenMode() ? [h('div', { class: 'list rec-list' }, src.displays.map((d) => card(d.thumb, d.name + (d.primary ? ' (main)' : ''), `${d.pixels.width} x ${d.pixels.height}`, o.display === d.id, () => { o.display = d.id; draw(); }))), h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: !!o.always, onchange: (e) => { o.always = e.target.checked; } }), 'Always record from this screen')] : null;
    const camSel = sel('cameraId', [['', 'No camera'], ...devs.cams.map((d, i) => [d.deviceId, d.label || `Camera ${i + 1}`])], 'Camera', async () => { await startCam(); draw(); });
    const micSel = sel('micId', [['none', 'No microphone'], ['default', 'Default microphone'], ...devs.mics.filter((d) => d.deviceId !== 'default').map((d, i) => [d.deviceId, d.label || `Microphone ${i + 1}`])], 'Microphone', async () => { await startMic(); });
    const camBox = (o.cameraId || o.kind === 'camera') ? h('div', { class: 'rec-cam' }, preview, h('div', { class: 'rec-camopts' }, screenMode() ? [sel('cameraCorner', [['bottom-right', 'Bottom right'], ['bottom-left', 'Bottom left'], ['top-right', 'Top right'], ['top-left', 'Top left']], 'Camera position'), sel('cameraSize', [[0.14, 'Small'], [0.2, 'Medium'], [0.28, 'Large']], 'Size'), sel('cameraShape', [['circle', 'Circle'], ['rounded', 'Rounded']], 'Shape'), h('p', { class: 'dim small' }, 'The camera shows on the screen in that corner and is part of the recording. Drag it to move it.')] : chk('cameraPip', 'Place it as a small picture-in-picture'), camNote)) : camNote;
    const more = h('details', { class: 'rec-more', open: !!body.querySelector('.rec-more')?.open }, h('summary', {}, 'More options'), h('div', { class: 'rec-opts' },
      screenMode() ? [chk('system', 'Record the PC sound'), sel('size', [['1080', 'Full HD (1080p)'], ['native', 'Original screen size']], 'Size'), sel('fps', [[24, '24'], [30, '30'], [60, '60'], [120, '120 (this recording only)']], 'Frames a second'), sel('quality', [['good', 'Good (smaller)'], ['high', 'High'], ['best', 'Best (large files)']], 'Quality'), chk('hide', 'Hide VideoScrive while recording'), chk('clickSounds', 'Click sound on each mouse click')] : null,
      sel('countdown', [[0, 'No countdown'], [3, '3 seconds'], [5, '5 seconds']], 'Countdown'), screenMode() ? sel('insert', [['playhead', 'Put it on the timeline at the playhead'], ['replace', 'Replace the selected clip'], ['media', 'Only add it to Media']], 'After recording') : null,
      o.kind === 'area' ? sel('aspect', [['free', 'Any shape'], ['16:9', '16:9'], ['9:16', '9:16'], ['1:1', '1:1'], ['4:3', '4:3']], 'Area shape') : null, o.kind === 'all' ? sel('layout', [['side', 'Side by side'], ['tracks', 'Each on its own track']], 'Several screens') : null));
    const zoomBox = screenMode() && o.kind !== 'all' ? h('div', { class: 'rec-zoom' },
      h('label', { class: 'row' }, h('input', { type: 'checkbox', class: 'rec-follow', checked: !!o.followCursor, onchange: (e) => { o.followCursor = e.target.checked; draw(); } }), h('b', {}, 'Follow cursor')),
      h('div', { class: 'rec-opts' }, o.followCursor ? sel('followBy', [['auto', 'Automatic, the whole recording'], ['keys', 'Keyboard, only while zoomed in']], 'Control', () => draw()) : null, sel('zoomBy', [[1.15, 'Very small (1.15x)'], [1.25, 'Small (1.25x)'], [1.5, 'Medium (1.5x)'], [1.8, 'Large (1.8x)']], 'Zoom amount')),
      h('p', { class: 'dim small' }, !o.followCursor ? 'Off: the full screen stays still. It zooms only when you press Alt+Shift+= , at the pointer, and Alt+Shift+- goes back.' : o.followBy === 'keys' ? 'Press Alt+Shift+= to zoom in and follow the pointer, and Alt+Shift+- to go back to the full screen.' : 'A smooth, small zoom moves with the pointer. Alt+Shift+- goes back to the full screen, Alt+Shift+= zooms in again.')) : null;
    body.replaceChildren(...[modes, pickers, o.kind === 'area' ? h('p', { class: 'dim small' }, 'After you press Start, drag a box on the chosen screen. The box is shown while recording (it is not in the video).') : null,
      h('div', { class: 'rec-devs' }, o.kind !== 'voice' ? camSel : null, micSel, h('div', { class: 'row' }, h('span', { class: 'dim grow' }, 'Mic level'), level)), camBox, zoomBox, more, screenMode() ? encLine : null,
      screenMode() ? h('p', { class: 'dim small' }, 'While recording: Ctrl+Shift+F10 stops, Ctrl+Shift+F11 pauses. The control bar is never in the recording.') : null,
      h('button', { class: 'btn hot rec-start', onclick: () => go() }, icon('video'), 'Start recording')].flat().filter(Boolean));
  };
  const go = () => {
    if (o.kind === 'camera' && !o.cameraId) { camNote.textContent = 'Choose a camera first.'; return; }
    if (o.always) o.alwaysDisplay = o.display; begin?.(); stopPreview(); keep(o); if (tab) { busy = true; draw(); }
    return app.attempt(async () => { if (['camera', 'voice'].includes(o.kind)) return recordLocal(app, o); const r = await startRecording(app, { ...o, mic: o.micId !== 'none', micId: o.micId === 'default' || o.micId === 'none' ? '' : o.micId }); if (r.cancelled) app.toast('Recording cancelled'); }).finally(() => { if (!tab) return; busy = false; was = !!rec; draw(); if (was) watch(); else start(); });
  };
  const lookAround = async () => { try { Object.assign(src, await host.call('rec:sources', { part: 'look' })); looked = true; if (!src.displays.some((d) => d.id === o.display)) o.display = (src.displays.find((d) => d.primary) || src.displays[0])?.id || ''; if (body.isConnected && !busy) draw(); } catch (e) { app.toast(e.message, true); } };
  const start = async () => {
    if (tab && !body.isConnected) return; watch(); draw(); if (tab && rec) return;
    lookAround().then(() => { if (!body.isConnected) return; warmEncoder(); readCaps(); }); // the encoder check is heavy, so after the pictures
    devs = await devices(); if (!body.isConnected || busy) return; if (o.micId === '' && devs.mics.length) o.micId = 'default'; draw(); startMic(); if (o.cameraId || o.kind === 'camera') { if (o.kind === 'camera' && !o.cameraId && devs.cams[0]) o.cameraId = devs.cams[0].deviceId; await startCam(); draw(); }
  };
  return { body, start, stop: stopPreview };
}

export function actions(app, ui, A) {
  host.on('rec:cmd', (c) => {
    if (!rec) return; const go = (f) => Promise.resolve().then(f).catch((e) => app.toast(e.message, true));
    if (c === 'stop') go(() => stopAndPlace(app));
    else if (c === 'pause') go(() => pauseRecording()); else if (c === 'zoomIn') go(() => zoomRecording(rec.level < 1.01 ? rec.o.zoomBy || 1.25 : rec.level + 0.25)); else if (c === 'zoomOut') go(() => zoomRecording(rec.level - 0.25 < (rec.o.zoomBy || 1.25) - 0.01 ? 1 : rec.level - 0.25)); else if (c === 'zoomReset') go(() => zoomRecording(1));
  });
  const clip = () => { const id = [...app.sel][0]; if (!id) throw new Error('Select the clip of a screen recording first'); return id; };
  return {
    screenRecorder: A('Screen recorder…', 'F10', (preset) => app.attempt(() => (rec ? stopAndPlace(app) : dialog(app, preset && typeof preset === 'object' && !(preset instanceof Event) ? preset : {})))),
    smartZoom: A('Smart zoom (screen recording)', '', () => app.attempt(async () => { const id = clip(); const d = await cursorOf(app, id); const r = app.group(() => applyCamera(app, id, d, 'smart')); app.toast(r.note || `Smart zoom added (${r.keyframes} keyframes)`); }), () => app.sel.size === 1),
    followCursor: A('Follow the pointer', '', () => app.attempt(async () => { const id = clip(); const d = await cursorOf(app, id); const r = app.group(() => applyCamera(app, id, d, 'camera', { zoom: recOptions().zoomBy, follow: true, auto: true })); app.toast(r.note || `Following the pointer (${r.keyframes} keyframes)`); }), () => app.sel.size === 1),
  };
}
export const menus = { Tools: ['screenRecorder', 'smartZoom', 'followCursor'] };

export function register(kit) {
  const { def, S, N, B, find } = kit;
  def('list_screens', 'List the screens (displays) and windows that can be recorded, with each screen\'s size and place on the desktop.', {}, [], async () => {
    const s = await host.call('rec:sources'); return { screens: s.displays.map((d) => ({ id: d.id, name: d.name, primary: d.primary, size: `${d.pixels.width}x${d.pixels.height}`, bounds: d.bounds })), windows: s.windows.map((w) => ({ id: w.sourceId, title: w.name })), defaultScreen: recOptions().display || null };
  }, { reads: true });
  def('start_screen_recording', 'Start recording the screen. source: primary, display:<id>, all (every screen at once), window:<title words or id>, or area (the person draws a box, or give rect in 0..1 of that screen). If several screens are connected and no source is given, it answers needsChoice so you can ask the person. The person is asked to allow it. Stop with stop_screen_recording; the recording then goes on the timeline. The picture stays still unless autoZoom is given, the person switched Follow cursor on, or zoom_recording was used. To record a browser you drive with Playwright, use window:<its title words>.', {
    source: S('what to record'), rect: { type: 'object', properties: { x: N('left', 0, 1), y: N('top', 0, 1), w: N('width', 0.01, 1), h: N('height', 0.01, 1) }, required: ['x', 'y', 'w', 'h'], additionalProperties: false },
    mic: B('record the microphone'), systemAudio: B('record the PC sound'), camera: B('record the camera as picture-in-picture'), fps: N('frames a second, normally 60 (120 only when asked)', 10, 120), size: S('"1080" Full HD, the default (bigger screens are scaled down), or "native" for the original screen size'), countdown: N('seconds of countdown', 0, 10),
    insert: S('where it goes', { enum: ['playhead', 'replace', 'media'] }), clickSounds: B('add a click sound on each mouse click (normally yes)'), autoZoom: S('camera after recording: off (still picture), follow (a small smooth zoom that moves with the pointer) or smart (zooms on clicks). Leave it out to use the person\'s own setting, normally off', { enum: ['smart', 'follow', 'off'] }), layout: S('several screens: side or tracks', { enum: ['side', 'tracks'] }), hide: B('hide VideoScrive while recording (normally yes)'),
  }, [], async (a) => {
    const s = await host.call('rec:sources').catch(() => ({ displays: [], windows: [] })); let src = String(a.source || '').trim();
    if (!src && SELF) src = 'test';
    if (!src) { const def = recOptions().display; if (s.displays.length > 1 && !def) return { needsChoice: true, screens: s.displays.map((d) => ({ source: 'display:' + d.id, name: d.name, primary: d.primary, size: `${d.pixels.width}x${d.pixels.height}` })), note: 'Several screens are connected. Ask the person which one (or "all"), then call again with source.' }; src = def ? 'display:' + def : 'primary'; }
    const o = { ...recOptions(), countdown: a.countdown ?? 0, hide: a.hide ?? true };
    if (src === 'test') { if (!SELF) throw new Error('Unknown source'); Object.assign(o, { kind: 'test', system: false, mic: false, camera: false, hide: false }); }
    else if (src === 'all') o.kind = 'all'; else if (src === 'primary') { o.kind = 'screen'; o.display = (s.displays.find((d) => d.primary) || s.displays[0])?.id; }
    else if (src.startsWith('display:')) { o.kind = 'screen'; o.display = src.slice(8); if (!s.displays.some((d) => d.id === o.display)) throw new Error('No screen ' + o.display + '. Use list_screens.'); }
    else if (src.startsWith('window:')) { o.kind = 'window'; o.window = src.slice(7); }
    else if (src === 'area' || src.startsWith('area')) { o.kind = 'area'; o.rect = a.rect || null; const id = src.split(':')[1]; if (id) o.display = id; }
    else throw new Error('source must be primary, display:<id>, all, window:<title> or area');
    for (const [k, v] of [['clickSounds', a.clickSounds], ['mic', a.mic], ['system', a.systemAudio], ['camera', a.camera], ['fps', a.fps], ['insert', a.insert], ['autoZoom', a.autoZoom === 'smart' ? 'smart' : undefined], ['followCursor', a.autoZoom && a.autoZoom === 'follow'], ['followBy', a.autoZoom === 'follow' ? 'auto' : undefined], ['layout', a.layout]]) if (v !== undefined) o[k] = v;
    const what = o.kind === 'all' ? 'all your screens' : o.kind === 'window' ? `the window "${o.window}"` : o.kind === 'area' ? 'an area of your screen' : o.kind === 'test' ? 'a test picture' : 'your screen' + (s.displays.length > 1 ? ` (${s.displays.find((d) => d.id === o.display)?.name || 'main'})` : '');
    if (!(await permit(what))) throw new Error('The person did not allow screen recording');
    return startRecording(app, o);
  });
  def('stop_screen_recording', 'Stop the screen recording and put it in the project as chosen when it started. Answers the new clip and media ids, its length, the clicks seen and the zooms made while recording.', {}, [], async () => stopAndPlace(app));
  def('pause_screen_recording', 'Pause or resume the screen recording.', { pause: B('true to pause, false to resume; toggles if left out') }, [], async (a) => pauseRecording(a.pause));
  def('zoom_recording', 'While recording, zoom in or out where the pointer is now (like the Alt+Shift+= and Alt+Shift+- keys). The zoom is applied to the clip after recording.', { level: N('1 = full view, up to 4', 1, 4) }, ['level'], async (a) => zoomRecording(a.level));
  def('recorder_windows', 'For checks: the recorder windows that are open (countdown overlay, camera bubble, control bar, editor) with their place on the desktop, and optionally a picture of each window\'s own contents.', { pictures: B('include pictures') }, [], async (a) => host.call('rec:windows', { pictures: !!a.pictures }), { reads: true });
  def('recording_status', 'Is a screen recording running, how long, paused, zoom level.', {}, [], async () => (rec ? { recording: true, seconds: r3(elapsed(rec)), paused: !!rec.pausedAt, zoom: rec.level, sources: rec.plan.list.length } : { recording: false }), { reads: true });
  def('auto_zoom', 'Smart zoom on a screen recording made in VideoScrive: zoom in where things happen (clicks, the pointer resting), follow the pointer gently, zoom out when the action moves away. Keyboard zooms made while recording are kept. Makes scale, x and y keyframes on the clip.', {
    clipId: S('clip of the screen recording'), zoom: N('zoom level, normally 1.8', 1.1, 4), onlyClicks: B('zoom only around clicks'), mode: S('smart, or follow to keep the pointer centred at one zoom', { enum: ['smart', 'follow'] }),
  }, ['clipId'], async (a) => { const d = await cursorOf(app, a.clipId); return app.group(() => applyCamera(app, a.clipId, d, a.mode || 'smart', { zoom: a.zoom, onlyClicks: a.onlyClicks })); });
  def('follow_subject', 'Keep something centred in a video: the pointer of a screen recording (target cursor), one person (target person: give point, a spot on their face, 0..1 of the picture; other people are ignored), or a marked box (target marked, uses the newest marked area). Makes scale, x and y keyframes.', {
    clipId: S('clip'), target: S('what to follow', { enum: ['cursor', 'person', 'marked'] }), zoom: N('zoom level, normally 1.6', 1, 4), point: { type: 'object', properties: { x: N('across', 0, 1), y: N('down', 0, 1) }, required: ['x', 'y'], additionalProperties: false },
  }, ['clipId', 'target'], async (a) => {
    const c = find(app.project.clips, a.clipId, 'Clip');
    if (a.target === 'cursor') { const d = await cursorOf(app, a.clipId); return app.group(() => applyCamera(app, c.id, d, 'follow', { zoom: a.zoom || 1.6 })); }
    if (a.target === 'marked') { const mark = [...app.project.marks].reverse().find((q) => q.rect); if (!mark) throw new Error('Mark the subject first (Shift+M and draw a box)'); const { callTool } = await import('./tools.js'); return callTool(app, 'track_subject', { clipId: c.id, rect: mark.rect, zoom: a.zoom || 1.6 }); }
    const m = app.project.media.find((x) => x.id === c.mediaId); if (m?.kind !== 'video') throw new Error('Choose a video clip');
    const pt = a.point || (() => { const mk = [...app.project.marks].reverse().find((q) => q.rect); return mk ? { x: mk.rect.x + mk.rect.w / 2, y: mk.rect.y + mk.rect.h / 2 } : null; })(); if (!pt) throw new Error('Give point (a spot on the person\'s face) or mark the person first');
    const { faceCenters } = await import('./ml.js');
    const frames = await app.busy('Finding the person', (pr) => faceCenters({ m, start: c.in, duration: c.duration * (c.speed || 1), fps: 4, boxes: true, onProgress: pr }));
    const path = pickPerson(frames, pt); if (path.length < 2) throw new Error('No face was found near that point');
    const r = app.group(() => applyCamera(app, c.id, { samples: path }, 'follow', { zoom: a.zoom || 1.6 }));
    return { ...r, followedSeconds: r3(path.at(-1).t - path[0].t) };
  });
  def('polish_recording', 'Make a screen recording look finished: put it on a coloured background with space around it, rounded corners and a soft shadow.', {
    clipId: S('clip'), background: S('#rrggbb background colour, normally #14121c'), padding: N('space around, 0..0.3 of the frame', 0, 0.3), radius: N('corner rounding 0..1', 0, 1),
  }, ['clipId'], async (a) => {
    const c = find(app.project.clips, a.clipId, 'Clip'), pad = a.padding ?? 0.08, k = 1 - pad * 2;
    return app.group(() => { app.exec('update_project', { background: a.background || '#14121c' }); if (c.keyframes?.scale?.length) app.exec('set_keyframes', { clipId: c.id, prop: 'scale', keyframes: c.keyframes.scale.map((q) => ({ ...q, v: r3(q.v * k) })) }); else app.exec('set_clip', { clipIds: [c.id], props: { scale: r3((valueAt(c, 'scale', 0) || 1) * k) } }); app.exec('set_clip', { clipIds: [c.id], props: { radius: a.radius ?? 0.04, shadow: 0.6, shadowSize: 0.5 } }); return { clipId: c.id, padding: pad }; });
  });
}

export async function selftests({ test, ok, fresh, app }) {
  await test('screen recorder: still by default, keyboard zoom, follow cursor, Record tab', async () => {
    if (rec) await stopAndPlace(app).catch(() => {});
    // Options saved by an older version, with smart zoom on, must not bring the zoom back.
    localStorage.setItem('vs.recorder', JSON.stringify({ autoZoom: 'smart', zoom: 1.8 })); ok(!recOptions().followCursor && !('autoZoom' in recOptions()), 'old options still count');
    const { callTool } = await import('./tools.js'), run = (n, a) => callTool(app, n, a), path = () => ({ version: 1, rate: 30, samples: Array.from({ length: 90 }, (_, i) => ({ t: i / 30, x: i < 30 ? 0.5 : 0.1, y: i < 30 ? 0.5 : 0.1 })), clicks: [{ t: 1.2, x: 0.1, y: 0.1 }] });
    const go = async (a, during) => { fresh(); await run('start_screen_recording', a); await wait(1200); await during?.(); await wait(1000); rec.o.testCursor = path(); const r = await run('stop_screen_recording', {}); return app.project.clips.find((x) => x.id === r.clips[0]); };
    const moves = (c) => ['scale', 'x', 'y'].filter((k) => c.keyframes?.[k]?.length), inFrame = (c) => { for (let t = 0; t < c.duration; t += 0.05) { const m = (valueAt(c, 'scale', t) - 1) / 2 + 0.002; if (Math.abs(valueAt(c, 'x', t)) > m || Math.abs(valueAt(c, 'y', t)) > m) return false; } return true; };
    let c = await go({}); ok(!moves(c).length, 'a normal recording moves: ' + moves(c));
    c = await go({}, () => run('zoom_recording', { level: 1.5 })); ok(moves(c).length === 3 && Math.max(...c.keyframes.scale.map((q) => q.v)) > 1.4 && inFrame(c), 'keyboard zoom ' + JSON.stringify(c.keyframes));
    c = await go({ autoZoom: 'follow' }); const top = Math.max(...c.keyframes.scale.map((q) => q.v)); ok(top > 1.2 && top < 1.26 && c.keyframes.x.some((q) => q.v > 0.05) && inFrame(c), 'follow ' + JSON.stringify(c.keyframes));
    let shown = 0; localStorage.removeItem('vs.recorder'); app.tab = 'record'; app.emit('lib'); for (let i = 0; i < 100 && !document.querySelector('.lib .rec-start'); i++) await wait(100);
    { app.tab = 'media'; app.emit('lib'); await host.call('rec:sources'); const t = performance.now(), l = await host.call('rec:sources', { part: 'list' }), ms = performance.now() - t; ok(l.displays.length && ms < 300, `the screen list took ${Math.round(ms)} ms`); app.tab = 'record'; app.emit('lib'); while (!document.querySelector('.lib .rec-src') && performance.now() - t < 3000) await wait(20); const show = performance.now() - t; ok(show < 1000, `the screens took ${Math.round(show)} ms to show`); for (let i = 0; i < 100 && !/url/.test(document.querySelector('.lib .rec-src .pic')?.style.backgroundImage); i++) await wait(100); ok(/url/.test(document.querySelector('.lib .rec-src .pic').style.backgroundImage), 'no picture of the screen'); shown = Math.round(show); }
    const q = (s) => document.querySelector('.lib ' + s); ok(q('.rec-start') && document.querySelectorAll('.lib .rec-mode').length === 7 && !q('.rec-follow').checked, 'Record tab'); await wait(500); await host.call('test:shot', 'record-tab.png').catch(() => {});
    q('.rec-follow').click(); await wait(100); ok(/Automatic/.test(q('.rec-zoom').textContent), 'no control choice'); await host.call('test:shot', 'record-tab-follow.png').catch(() => {});
    app.tab = 'templates'; app.emit('lib'); ok(!q('.recdlg') && q('.tree').offsetWidth > 0, 'Record tab did not close'); app.tab = 'media'; app.emit('lib');
    return `screens shown in ${shown} ms, follow ${top.toFixed(2)}x, ${c.keyframes.scale.length} keys`;
  });
  await test('screen recorder: record, pause, keyboard zoom, place with smart zoom', async () => {
    if (rec) await stopAndPlace(app).catch(() => {});
    // Start from the default options: an earlier, interrupted test may have saved others (for example smart zoom off).
    localStorage.removeItem('vs.recorder');
    const { callTool } = await import('./tools.js'), run = (n, a) => callTool(app, n, a); fresh();
    const need = await run('start_screen_recording', { autoZoom: 'smart' }); ok(need.recording, 'did not start ' + JSON.stringify(need));
    ok((await run('recording_status', {})).recording, 'status');
    await wait(1200); await run('pause_screen_recording', { pause: true }); await wait(500); const p = await run('pause_screen_recording', { pause: false }); ok(!p.paused && p.seconds < 1.6, 'pause time counted ' + JSON.stringify(p));
    await run('zoom_recording', { level: 2 }); await wait(1300); await run('zoom_recording', { level: 1 });
    // A pointer path as if the person clicked near the top-left.
    rec.o.testCursor = { version: 1, rate: 30, samples: Array.from({ length: 120 }, (_, i) => ({ t: i / 30, x: i < 30 ? 0.5 : 0.2, y: i < 30 ? 0.5 : 0.25 })), clicks: [{ t: 1.4, x: 0.2, y: 0.25 }, { t: 2, x: 0.21, y: 0.26 }] };
    await wait(800); const r = await run('stop_screen_recording', {});
    ok(r.clips.length === 1 && r.media.length === 1 && r.seconds > 2, 'placed ' + JSON.stringify(r));
    const c = app.project.clips.find((x) => x.id === r.clips[0]); ok(c && c.keyframes.scale?.length >= 3, 'smart zoom keyframes ' + JSON.stringify(r.autoZoom || r.notes));
    ok(r.clickSounds === 2 || !(app.content?.sounds || []).some((q) => q.id === 'sfx_mouse_click'), 'click sounds ' + r.clickSounds);
    ok(Math.max(...c.keyframes.scale.map((q) => q.v)) >= 1.7 && c.keyframes.x.some((q) => q.v > 0.05), 'zoom goes to the top-left ' + JSON.stringify(c.keyframes.x));
    const top = Math.max(...c.keyframes.scale.map((q) => q.v)); await run('polish_recording', { clipId: c.id, padding: 0.1 }); const c2 = app.project.clips.find((x) => x.id === c.id);
    ok(Math.abs(Math.max(...c2.keyframes.scale.map((q) => q.v)) - top * 0.8) < 0.01 && valueAt(c2, 'radius', 0) > 0 && app.project.background === '#14121c', 'polish ' + JSON.stringify({ top, keys: c2.keyframes.scale, bg: app.project.background }));
    return `${r.seconds} s, ${c.keyframes.scale.length} zoom keys`;
  });
  await test('screen recorder: real screen capture with the pointer path', async () => {
    if (rec) await stopAndPlace(app).catch(() => {});
    // Start from the default options: an earlier, interrupted test may have saved others (for example smart zoom off).
    localStorage.removeItem('vs.recorder');
    const { callTool } = await import('./tools.js'), run = (n, a) => callTool(app, n, a); fresh();
    const list = await run('list_screens', {}); ok(list.screens.length >= 1 && list.screens[0].size, 'screens ' + JSON.stringify(list));
    const st = await run('start_screen_recording', { source: 'primary', mic: false, systemAudio: false, autoZoom: 'off', countdown: 0, hide: false }); ok(st.recording, JSON.stringify(st));
    await wait(3000); const s0 = rec.streams[0], tr = s0.stream?.getVideoTracks()[0], stats = JSON.stringify({ native: !!s0.native, rec: s0.r.state, mime: s0.r.mimeType, sizes: s0.sizes, err: s0.err, w: tr?.getSettings().width }); const r = await run('stop_screen_recording', {}).catch((e) => { throw new Error(e.message + ' ' + stats); }); const m = app.project.media.find((x) => x.id === r.media[0]);
    const [w] = list.screens[0].size.split('x').map(Number); ok(m?.width >= Math.min(w, 1280) * 0.5 && m.duration > 0.8, 'recorded ' + JSON.stringify({ w: m?.width, h: m?.height, d: m?.duration, stats, file: m?.path }));
    const d = await host.call('cursor:load', m.path); ok(d?.samples?.length > 20, 'pointer path saved ' + (d?.samples?.length || 0));
    return `${m.width}x${m.height}, ${d.samples.length} pointer samples`;
  });
  await test('screen recorder: starts at 60 fps and Full HD; a bigger picture is scaled to fit', async () => {
    const was = localStorage.getItem('vs.recorder');
    try {
      localStorage.setItem('vs.recorder', JSON.stringify({ fps: 120, size: '1080' })); ok(recOptions().fps === 60, '120 fps was remembered: ' + recOptions().fps);
      localStorage.setItem('vs.recorder', JSON.stringify({ fps: 30 })); ok(recOptions().fps === 30 && recOptions().size === '1080', 'lower rate or size default: ' + JSON.stringify(recOptions()));
      localStorage.removeItem('vs.recorder'); ok(recOptions().fps === 60 && recOptions().size === '1080', 'defaults: ' + JSON.stringify(recOptions()));
    } finally { if (was == null) localStorage.removeItem('vs.recorder'); else localStorage.setItem('vs.recorder', was); }
    const caps = await host.call('rec:native_caps'); if (!caps.encoder) return 'defaults ok; no hardware encoder here for the scaling check';
    // This PC's screen is already Full HD, so the scaling path is proved with a smaller limit on the test window.
    const { hwnd } = await host.call('test:animwin', true);
    try {
      await wait(800); const { id } = await host.call('rec:native_start', { hwnd, fps: 60, quality: 'high', fit: { w: 640, h: 360 } }); await wait(4000);
      const r = await host.call('rec:native_stop', { id }), m = await host.call('media:fix', r.file), q = await host.call('test:recstats', m.path);
      const say = `${q.width}x${q.height}, ${q.realPerSecond} real/s, freeze ${q.longestFreezeMs} ms, keyframe ${q.keyframeGap} s, ${q.pix} ${q.color}`;
      ok(q.width <= 640 && q.height <= 360 && q.width >= 600 && q.width % 2 === 0 && q.height % 2 === 0, 'not scaled to fit: ' + say);
      ok(q.realPerSecond >= 48 && q.longestFreezeMs <= 250 && q.keyframeGap <= 1.05 && /tv/.test(q.color), 'scaled recording: ' + say);
      return 'defaults 60 fps + Full HD; scaled: ' + say;
    } finally { await host.call('test:animwin', false); }
  });
  await test('screen recorder: native window capture is smooth (no freezes, real frames, seekable)', async () => {
    const caps = await host.call('rec:native_caps'); if (!caps.encoder) return 'no hardware encoder here';
    const { hwnd } = await host.call('test:animwin', true); const out = [], qs = []; let last = null;
    try {
      await wait(800);
      for (const fps of [60, 120]) {
        const { id } = await host.call('rec:native_start', { hwnd, fps, quality: 'high' }); await wait(6000);
        const r = await host.call('rec:native_stop', { id }), m = await host.call('media:fix', r.file), q = await host.call('test:recstats', m.path);
        out.push(`${fps} fps: ${q.realPerSecond} real/s (lowest ${q.minRealPerSecond}), longest freeze ${q.longestFreezeMs} ms, keyframe every ${q.keyframeGap} s, ${q.width}x${q.height} ${q.pix} ${q.color}`); qs.push([fps, q]);
        if (fps === 120) last = m;
      }
      // The recording plays smoothly in the editor and seeks quickly.
      fresh({ width: 1920, height: 1080, fps: 60 });
      const { mediaId } = app.exec('add_media', { media: last }); app.exec('add_clip', { mediaId, start: 0 });
      app.player.seek(0.5); await wait(1200);
      let drawn = 0; const e = app.player.engine, old = e.render; e.render = function (...x) { drawn++; return old.apply(this, x); };
      app.player.play(); await wait(400); const el = [...app.player.items.values()].find((i) => i.el.videoWidth)?.el, q0 = el?.getVideoPlaybackQuality(), d0 = drawn, t0 = performance.now();
      await wait(2000); const q1 = el?.getVideoPlaybackQuality(), pfps = (drawn - d0) / ((performance.now() - t0) / 1000), dropped = el ? q1.droppedVideoFrames - q0.droppedVideoFrames : -1; app.player.pause(); e.render = old;
      let worst = 0; for (const t of [4.5, 1, 3, 5.2]) { const v = [...app.player.items.values()][0]?.el, st = performance.now(); app.player.seek(t); if (v) await new Promise((k) => { v.addEventListener('seeked', k, { once: true }); setTimeout(k, 3000); }); worst = Math.max(worst, performance.now() - st); }
      out.push(`plays at ${pfps.toFixed(0)} fps, ${dropped} dropped, slowest seek ${Math.round(worst)} ms`);
      ok(el, 'the recording shows no picture in the player'); ok(pfps >= 50 && dropped <= 6, 'playback -- ' + out.at(-1)); ok(worst < 600, 'seeking -- ' + out.at(-1));
      for (const [fps, q] of qs) {
        const say = fps + ' fps: ' + out.join(' | ');
        ok(q.keyframeGap !== null && q.keyframeGap <= 1.05, 'keyframes too far apart -- ' + say);
        ok(/tv/.test(q.color) && /bt709/.test(q.color) && !/gbr/.test(q.color) && !/yuvj/.test(q.pix), 'colour tags -- ' + say);
        ok(q.longestFreezeMs <= 250, 'freeze -- ' + say);
        ok(q.realPerSecond >= Math.min(fps, 60) * 0.8, 'too few real frames -- ' + say);
      }
    } finally { await host.call('test:animwin', false); }
    return out.join(' | ');
  });
  await test('screen recorder: native capture at 60 and 120 fps', async () => {
    const caps = await host.call('rec:native_caps'); if (!caps.encoder) return 'native capture is off in this test run (set VS_NATIVE_TEST=1 to test it)';
    const src = await host.call('rec:sources'), d = src.displays.find((x) => x.primary && x.hmonitor) || src.displays.find((x) => x.hmonitor); ok(d, 'no monitor handle for any screen ' + JSON.stringify(caps.monitors)); const out = [];
    for (const fps of [60, 120]) {
      const { id, encoder } = await host.call('rec:native_start', { hmonitor: d.hmonitor, fps, quality: 'high' }); await wait(3000);
      const r = await host.call('rec:native_stop', { id }), m = await host.call('media:fix', r.file), q = await host.call('test:frames', m.path);
      out.push(`${fps} fps with ${encoder}: ${m.width}x${m.height}, ${q.frames} frames over ${q.seconds.toFixed(2)} s = ${q.fps.toFixed(1)} fps`);
      ok(m.width >= 640 && m.height >= 360, 'size ' + out.at(-1) + ' screen ' + JSON.stringify(d.pixels)); ok(q.seconds > 2.7 && q.seconds < 3.6, 'length ' + out.at(-1)); ok(Math.abs(q.fps - fps) < fps * 0.06, 'rate ' + out.at(-1));
    }
    return out.join('; ');
  });
  await test('screen recorder: area crop and side-by-side placement maths in the engine', async () => {
    const { cropTo: ct, placeIn: pi } = await import('../core/screens.js'); const m = { width: 640, height: 360 };
    const a = ct({ x: 0.5, y: 0, w: 0.5, h: 0.5 }, m, 640, 360); ok(a.scale === 2 && a.x === -0.5 && a.y === 0.5, JSON.stringify(a));
    const b = pi({ x: 0.5, y: 0, w: 0.5, h: 1, lw: 1280, lh: 360 }, m, 640, 360); ok(b.scale === 0.5 && b.x === 0.25, JSON.stringify(b));
  });
}
