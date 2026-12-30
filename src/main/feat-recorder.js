// Feature: screen recorder, main process side. Lists screens and windows with their desktop layout, gives the page the
// PC's sound (loopback), draws the area picker over a screen, shows the small control bar that is never recorded,
// and owns the shortcuts that work while another program is in front.
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { BrowserWindow, desktopCapturer, screen, session, globalShortcut, shell } from 'electron';
import { layoutOf } from '../core/screens.js';
import { mkvHead, mkvFrames } from '../core/mkv.js';

export const SHORTCUTS = { stop: 'Ctrl+Shift+F10', pause: 'Ctrl+Shift+F11', zoomIn: 'Alt+Shift+=', zoomOut: 'Alt+Shift+-', zoomReset: 'Alt+Shift+0' };

// Monitors with their Windows handles (HMONITOR) and pixel rectangles, read by Windows PowerShell (no native modules).
const MONITORS = `Add-Type @'
using System; using System.Runtime.InteropServices; using System.Collections.Generic;
public class VSMon { [StructLayout(LayoutKind.Sequential)] public struct R { public int l, t, r, b; }
 public delegate bool P(IntPtr h, IntPtr dc, ref R rc, IntPtr d);
 [DllImport("user32.dll")] public static extern bool EnumDisplayMonitors(IntPtr dc, IntPtr clip, P cb, IntPtr d);
 [DllImport("user32.dll")] public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr c);
 public static List<string> All() { SetThreadDpiAwarenessContext(new IntPtr(-4)); var o = new List<string>(); EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, (IntPtr h, IntPtr dc, ref R rc, IntPtr d) => { o.Add(h.ToInt64() + " " + rc.l + " " + rc.t + " " + (rc.r - rc.l) + " " + (rc.b - rc.t)); return true; }, IntPtr.Zero); return o; } }
'@
[VSMon]::All()`;
export function readMonitors() {
  return new Promise((ok) => { const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', MONITORS], { windowsHide: true }); let out = ''; p.stdout.on('data', (d) => { out += d; }); p.on('error', () => ok([])); p.on('close', () => ok(out.split(/\r?\n/).map((l) => l.trim().split(/\s+/).map(Number)).filter((n) => n.length === 5 && n.every(Number.isFinite)).map(([h, x, y, w, hh]) => ({ hmonitor: h, x, y, width: w, height: hh })))); });
}
// Encoder settings for each hardware encoder (constant quality, fast, low delay) and the software fallback.
// Every recording: a keyframe each second (smooth seeking and playback in the editor and any player) and standard
// BT.709 colour tags (without them some players read the picture as RGB or full range and stutter or show wrong colours).
const STANDARD = (fps) => ['-g', String(Math.max(1, Math.round(fps || 60))), '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv'];
export function encoderArgs(name, quality, fps = 60) {
  const q = { good: 26, high: 21, best: 17 }[quality] || 21;
  if (name === 'h264_nvenc') return ['-c:v', 'h264_nvenc', '-preset', 'p4', '-tune', 'll', '-rc', 'vbr', '-cq', String(q), '-b:v', '0', ...STANDARD(fps)];
  // AMF writes studio-range BT.709 pictures but labels them full range with an RGB matrix, and ignores the tag options,
  // so the label is corrected in the stream itself (no re-encode). Measured on an AMD Radeon: white 234, black 16.
  if (name === 'h264_amf') return ['-c:v', 'h264_amf', '-usage', 'lowlatency', '-quality', 'speed', '-rc', 'cqp', '-qp_i', String(q - 1), '-qp_p', String(q + 1), '-header_spacing', String(Math.max(1, Math.round(fps || 60))), ...STANDARD(fps), '-bsf:v', 'h264_metadata=video_full_range_flag=0:colour_primaries=1:transfer_characteristics=1:matrix_coefficients=1'];
  if (name === 'h264_qsv') return ['-c:v', 'h264_qsv', '-preset', 'veryfast', '-global_quality', String(q), ...STANDARD(fps)];
  return ['-c:v', 'libx264', '-preset', 'ultrafast', '-tune', 'zerolatency', '-crf', String(q), '-pix_fmt', 'yuv420p', ...STANDARD(fps)];
}
// Frames from the capture, made ready for each encoder. The hardware encoders take the card frames as they are
// (a D3D11 conversion to NV12 cannot create its texture on some AMD cards); software gets even, standard 4:2:0 video.
// Full HD from a bigger screen: shrink to fit w x h (keeping the shape, even sizes, standard range) before encoding.
// The frames are scaled on the processor because the graphics-card scalers cannot create their textures on some AMD cards.
export function fitVf(enc, fps, fit) {
  const w = Math.max(16, Math.round(+fit.w || 1920)), h = Math.max(16, Math.round(+fit.h || 1080));
  return `fps=${fps},hwdownload,format=bgra,scale=w=${w}:h=${h}:force_original_aspect_ratio=decrease:force_divisible_by=2:flags=bicubic:out_range=tv:out_color_matrix=bt709,format=${enc === 'libx264' ? 'yuv420p' : 'nv12'}`;
}
export function captureVf(enc, fps) {
  if (enc === 'h264_qsv') return `fps=${fps},hwmap=derive_device=qsv,format=qsv`;
  if (enc === 'libx264') return `fps=${fps},hwdownload,format=bgra,scale=trunc(iw/2)*2:trunc(ih/2)*2:out_range=tv:out_color_matrix=bt709,format=yuv420p`;
  return `fps=${fps}`;
}
export function captureFilter({ hmonitor, hwnd, fps, crop }) {
  const src = hwnd ? `hwnd=${hwnd}` : hmonitor === 'only' ? 'monitor_idx=0' : `hmonitor=${hmonitor}`, c = crop ? `:crop_left=${crop.l}:crop_top=${crop.t}:crop_right=${crop.r}:crop_bottom=${crop.b}` : '';
  return `gfxcapture=${src}:max_framerate=${fps}:capture_cursor=1${c}`;
}

// Removing a temporary file must never fail a recording (Windows can keep a file locked for a moment).
const rm = (f, o) => { try { fs.rmSync(f, { force: true, ...o }); } catch {} };
export function handlers({ ROOT, win, send, SELFTEST, media, allow, app }) {
  // Native capture (like OBS): Windows Graphics Capture on the GPU into the graphics card's own encoder, through FFmpeg.
  let encoder = null, monCache = null, looking = null; const natives = new Map(); let natN = 0;
  app.on('will-quit', () => { for (const n of natives.values()) try { n.p.kill(); } catch {} });
  const findEncoder = () => (encoder ||= (async () => {
    for (const name of ['h264_nvenc', 'h264_amf', 'h264_qsv', 'libx264']) {
      const vf = name === 'h264_qsv' ? ['-vf', 'hwmap=derive_device=qsv,format=qsv'] : name === 'libx264' ? ['-vf', 'hwdownload,format=bgra'] : [];
      try { await ffq(['-f', 'lavfi', '-i', 'gfxcapture=monitor_idx=0:max_framerate=30', '-frames:v', '1', ...vf, ...encoderArgs(name, 'good'), '-f', 'null', '-'], 15000); return name; } catch {}
    }
    return null;
  })());
  // Reading the Windows handles starts a script, slow the first time on a new PC. So: never for a single screen, kept
  // until the screens change, and nobody waits for it before a recording starts.
  const monitors = () => (monCache ||= readMonitors().then((l) => { if (!l.length) monCache = null; return l; }));
  app.whenReady().then(() => { for (const e of ['display-added', 'display-removed', 'display-metrics-changed']) screen.on(e, () => { monCache = null; }); });
  // What Windows knows at once, without capturing anything.
  const listScreens = () => {
    const all = screen.getAllDisplays(), primary = screen.getPrimaryDisplay().id;
    return { displays: all.map((d, i) => { const r = screen.dipToScreenRect(null, d.bounds); return { id: String(d.id), sourceId: null, name: d.label || `Screen ${i + 1}`, primary: d.id === primary, bounds: d.bounds, scale: d.scaleFactor, pixels: { width: r.width, height: r.height }, thumb: '', ...(all.length === 1 && { hmonitor: 'only' }) }; }), windows: [], layout: layoutOf(all) };
  };
  // The same with a picture of every screen and window. The Record tab and window can ask together; it runs once.
  const look = () => (looking ||= (async () => {
    const l = listScreens(), src = await desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 320, height: 180 }, fetchWindowIcons: false });
    for (const d of l.displays) { const s = src.find((x) => x.id.startsWith('screen:') && x.display_id === d.id) || (l.displays.length === 1 ? src.find((x) => x.id.startsWith('screen:')) : null); if (s) { d.sourceId = s.id; d.thumb = s.thumbnail.toDataURL(); } }
    const displays = l.displays.filter((d) => d.sourceId), own = new Set(BrowserWindow.getAllWindows().map((w) => w.getMediaSourceId?.()).filter(Boolean));
    return { displays, windows: src.filter((x) => x.id.startsWith('window:') && x.name && !own.has(x.id)).map((x) => ({ sourceId: x.id, name: x.name, thumb: x.thumbnail.toDataURL() })), layout: layoutOf(screen.getAllDisplays().filter((d) => displays.some((x) => x.id === String(d.id)))) };
  })().finally(() => { looking = null; }));
  const ffq = (args, ms) => new Promise((ok, no) => { const p = spawn(media.ffmpegPath(), ['-hide_banner', '-loglevel', 'error', '-y', ...args], { windowsHide: true }); let err = ''; const t = setTimeout(() => { p.kill(); no(new Error('timeout')); }, ms); p.stderr.on('data', (d) => { err += d; }); p.on('error', no); p.on('close', (c) => { clearTimeout(t); c ? no(new Error(err.trim().slice(-300))) : ok(); }); });
  // Hardware-encoded H.264 from the page (WebCodecs) is written straight into a Matroska file by FFmpeg, no re-encoding.
  const encs = new Map(); let encN = 0;
  const ff = (args) => new Promise((ok, no) => { const p = spawn(media.ffmpegPath(), ['-hide_banner', '-loglevel', 'error', '-y', ...args], { windowsHide: true }); let err = ''; p.stderr.on('data', (d) => { err = (err + d).slice(-3000); }); p.on('error', no); p.on('close', (c) => (c ? no(new Error('FFmpeg: ' + err.trim())) : ok())); });
  let loopback = null, area = null, bar = null, keys = null, overlay = null, bubble = null;
  const pageUrl = (f) => 'wvs://app/renderer/' + f;
  const small = (opts, file) => {
    const w = new BrowserWindow({ frame: false, transparent: true, resizable: false, skipTaskbar: true, alwaysOnTop: true, show: false, hasShadow: false, webPreferences: { preload: path.join(ROOT, 'main', 'preload.cjs'), contextIsolation: true, sandbox: true }, ...opts });
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); w.webContents.on('will-navigate', (e) => e.preventDefault()); w.loadURL(pageUrl(file)); return w;
  };
  // getDisplayMedia from the page gets the chosen screen plus the PC's sound (Windows loopback).
  let hooked = false; const hook = () => { if (hooked) return; hooked = true; session.defaultSession.setDisplayMediaRequestHandler(async (req, cb) => {
    try { const s = (await desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 0, height: 0 } })).find((x) => x.id === loopback) || (await desktopCapturer.getSources({ types: ['screen'] }))[0]; cb(s ? { video: s, audio: 'loopback' } : {}); } catch { cb({}); }
  }); };
  const unkeys = () => { if (keys) { for (const k of Object.values(keys)) try { globalShortcut.unregister(k); } catch {} keys = null; } };
  return {
    // part 'list': the screens at once, no pictures. part 'look': with pictures. Otherwise also the Windows handles recording needs.
    'rec:sources': async ({ part } = {}) => {
      if (part === 'list') return listScreens();
      const seen = look(); if (part === 'look') return seen;
      const l = await seen; if (l.displays.every((d) => d.hmonitor)) return l; const mons = await monitors();
      return { ...l, displays: l.displays.map((d) => { const r = screen.dipToScreenRect(null, d.bounds), m = mons.find((q) => Math.abs(q.x - r.x) < 3 && Math.abs(q.y - r.y) < 3 && Math.abs(q.width - r.width) < 3) || mons.find((q) => q.x === r.x && q.y === r.y); return m ? { ...d, hmonitor: m.hmonitor, pixels: { width: m.width, height: m.height } } : d; }) };
    },
    'rec:loopback': (sourceId) => { hook(); loopback = sourceId || null; return true; },
    // A see-through cover over one screen to drag a box; answers the box in 0..1 of that screen, or null.
    'rec:area': ({ displayId, aspect } = {}) => new Promise((resolve) => {
      const d = screen.getAllDisplays().find((x) => String(x.id) === String(displayId)) || screen.getPrimaryDisplay();
      area?.w?.close(); const w = small({ x: d.bounds.x, y: d.bounds.y, width: d.bounds.width, height: d.bounds.height, focusable: true, fullscreenable: false, enableLargerThanScreen: true }, 'rec-area.html?aspect=' + encodeURIComponent(aspect || 'free'));
      area = { w, resolve }; w.once('ready-to-show', () => { w.setBounds(d.bounds); w.show(); w.focus(); }); w.on('closed', () => { if (area?.w === w) { area = null; resolve(null); } });
    }),
    'rec:area_done': (rect) => { const a = area; area = null; if (!a) return false; a.resolve(rect && rect.w > 0.01 && rect.h > 0.01 ? { x: +rect.x, y: +rect.y, w: +rect.w, h: +rect.h } : null); a.w.close(); return true; },
    // The control bar: never in the recording (content protection hides it from screen capture).
    'rec:bar': ({ show } = {}) => {
      if (!show) { bar?.close(); bar = null; return true; }
      if (bar) return true; const d = screen.getPrimaryDisplay().workArea;
      bar = small({ width: 360, height: 56, x: Math.round(d.x + d.width / 2 - 180), y: d.y + 12, movable: true, focusable: false }, 'rec-bar.html');
      bar.setContentProtection(true); bar.setAlwaysOnTop(true, 'screen-saver'); bar.once('ready-to-show', () => bar?.showInactive()); bar.on('closed', () => { bar = null; }); return true;
    },
    'rec:state': (st) => { if (bar && !bar.isDestroyed()) bar.webContents.send('rec:state', st); return true; },
    // Buttons on the bar come back to the editor page as commands.
    'rec:cmd': (cmd) => { send('rec:cmd', String(cmd)); return true; },
    'rec:keys': ({ on } = {}) => {
      unkeys(); if (!on || SELFTEST) return { keys: SHORTCUTS, active: false };
      keys = {}; for (const [cmd, acc] of Object.entries(SHORTCUTS)) { try { if (globalShortcut.register(acc, () => send('rec:cmd', cmd))) keys[cmd] = acc; } catch {} }
      return { keys: SHORTCUTS, active: Object.keys(keys) };
    },
    // The page sends the encoder's avcC and then frames with their own times; they are written as Matroska.
    'rec:enc_open': ({ width, height, avcC }) => {
      const id = ++encN, out = path.join(media.dir(), `rec-${Date.now()}-${id}.mkv`); fs.mkdirSync(media.dir(), { recursive: true });
      const fd = fs.openSync(out, 'w'); fs.writeSync(fd, mkvHead({ width, height, avcC: new Uint8Array(avcC) })); encs.set(id, { fd, out, state: {}, frames: 0 }); return { id };
    },
    'rec:enc_write': ({ id, frames }) => { const e = encs.get(id); if (!e) throw new Error('Not recording'); fs.writeSync(e.fd, mkvFrames(frames.map((f) => ({ t: f.t, key: f.key, data: new Uint8Array(f.data) })), e.state)); e.frames += frames.length; return true; },
    // Ends the video file; with audio (a recorded sound file) the two are joined into one file, the picture copied as it is.
    'rec:enc_close': async ({ id, audio }) => {
      const e = encs.get(id); if (!e) throw new Error('Not recording'); encs.delete(id); fs.closeSync(e.fd);
      if (!e.frames) { rm(e.out, { force: true }); throw new Error('Nothing was recorded'); }
      let file = e.out;
      if (audio && fs.existsSync(audio)) { const joined = e.out.replace(/\.mkv$/, '-av.mkv'); await ff(['-i', e.out, '-i', audio, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', joined]); rm(e.out, { force: true }); rm(audio, { force: true }); file = joined; }
      allow(file); return file;
    },
    // What native capture can do here: the encoder found and the monitors with their handles.
    'rec:native_caps': async () => ({ encoder: SELFTEST && !process.env.VS_NATIVE_TEST ? null : await findEncoder(), monitors: await monitors() }),
    // Starts one capture; answers when the first picture has been encoded (so sound and pointer can start with it).
    'rec:native_start': ({ hmonitor, hwnd, fps = 60, crop, quality = 'high', fit }) => new Promise(async (resolve, reject) => {
      const enc = await findEncoder(); if (!enc) return reject(new Error('No video encoder for native capture'));
      // A capture left from an earlier attempt would make Windows refuse this one; end any that are still running.
      for (const [k, old] of natives) { try { old.p.kill(); } catch {} natives.delete(k); }
      const id = ++natN, out = path.join(media.dir(), `rec-${Date.now()}-${id}.mkv`); fs.mkdirSync(media.dir(), { recursive: true });
      const p = spawn(media.ffmpegPath(), ['-hide_banner', '-loglevel', 'info', '-nostats', '-y', '-f', 'lavfi', '-i', captureFilter({ hmonitor, hwnd, fps, crop }), '-vf', fit ? fitVf(enc, fps, fit) : captureVf(enc, fps), ...encoderArgs(enc, quality, fps), out], { windowsHide: true });
      // Above-normal priority, so a busy PC does not make the capture miss frames (freezes in the recording).
      try { os.setPriority(p.pid, os.constants.priority.PRIORITY_ABOVE_NORMAL); } catch {}
      const n = { p, out, err: '', fps, enc, started: 0, frames: 0, done: new Promise((k) => p.on('close', k)) }; natives.set(id, n); let answered = false;
      const t = setTimeout(() => { if (!answered) { answered = true; p.kill(); natives.delete(id); reject(new Error('The capture did not start' + (n.err ? ': ' + n.err.trim().slice(-200) : ''))); } }, 8000);
      p.stderr.on('data', (d) => { const s = String(d); n.err = (n.err + s).slice(-4000); if (/Output #0|Press \[q\]/.test(n.err)) { if (!answered) { answered = true; clearTimeout(t); n.started = Date.now(); resolve({ id, encoder: enc }); } } });
      p.on('error', (e) => { if (!answered) { answered = true; clearTimeout(t); reject(e); } });
    }),
    // Stops a capture. A still screen at the end sends no pictures, so the last one is held to the real end (only that
    // short tail is encoded and joined on, without re-encoding the rest). With audio, the two are joined.
    'rec:native_stop': async ({ id, audio, raw }) => {
      const n = natives.get(id); if (!n) throw new Error('Not recording'); natives.delete(id); const real = (Date.now() - n.started) / 1000;
      try { n.p.stdin.write('q'); } catch {} await Promise.race([n.done, new Promise((k) => setTimeout(k, 10000))]); if (n.p.exitCode === null) { n.p.kill(); await Promise.race([n.done, new Promise((k) => setTimeout(k, 3000))]); }
      await new Promise((k) => setTimeout(k, 150)); // Windows releases the file a moment after the process ends
      if (!fs.existsSync(n.out) || fs.statSync(n.out).size < 1000) { rm(n.out, { force: true }); throw new Error('Windows sent no picture of this screen yet. Record for a few seconds, or move something on that screen.' + (n.err ? ' (FFmpeg: ' + n.err.trim().split(/\r?\n/).filter((l) => !/^\s*(Stream|Input|Output|Metadata|encoder|Duration|Press|\[out|frame=)/.test(l)).slice(-4).join(' | ').slice(0, 400) + ')' : '')); }
      let file = n.out;
      try {
        const got = await media.probe(file), gap = real - (got.duration || 0);
        if (gap > 0.15) {
          const last = file.replace(/\.mkv$/, '-last.png'), tail = file.replace(/\.mkv$/, '-tail.mkv'), list = file.replace(/\.mkv$/, '-list.txt'), joined = file.replace(/\.mkv$/, '-full.mkv');
          await ff(['-sseof', '-0.2', '-i', file, '-frames:v', '1', '-update', '1', last]);
          await ff(['-loop', '1', '-framerate', String(n.fps), '-i', last, '-t', gap.toFixed(3), '-vf', n.enc === 'libx264' ? 'format=yuv420p' : 'format=nv12', ...encoderArgs(n.enc, 'high', n.fps), '-r', String(n.fps), tail]);
          fs.writeFileSync(list, `file '${file.replace(/'/g, "'\\''")}'\nfile '${tail.replace(/'/g, "'\\''")}'\n`);
          await ff(['-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', joined]); for (const f of [last, tail, list, file]) rm(f, { force: true }); file = joined;
        }
      } catch {}
      if (raw) return { file, seconds: real, encoder: n.enc };
      if (audio && fs.existsSync(audio)) { const av = file.replace(/\.mkv$/, '-av.mkv'); await ff(['-i', file, '-i', audio, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', '-shortest', av]); rm(file, { force: true }); rm(audio, { force: true }); file = av; }
      allow(file); return { file, seconds: real, encoder: n.enc };
    },
    // Joins the pieces of a paused recording (same encoder, so no re-encoding) and adds the sound.
    'rec:native_join': async ({ files, audio }) => {
      let file = files[0];
      if (files.length > 1) { const list = file.replace(/\.mkv$/, '-parts.txt'), joined = file.replace(/\.mkv$/, '-joined.mkv'); fs.writeFileSync(list, files.map((f) => `file '${f.replace(/'/g, "'\\''")}'`).join('\n') + '\n'); await ff(['-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', joined]); for (const f of [...files, list]) rm(f, { force: true }); file = joined; }
      if (audio && fs.existsSync(audio)) { const av = file.replace(/\.mkv$/, '-av.mkv'); await ff(['-i', file, '-i', audio, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', '-shortest', av]); rm(file, { force: true }); rm(audio, { force: true }); file = av; }
      allow(file); return file;
    },
    // A see-through, click-through window over one screen: the 3-2-1 countdown and a highlight of what is recorded,
    // then (for an area) a thin frame while recording. Hidden from screen capture, so it is never in the video.
    'rec:overlay': async ({ displayId, mode = 'off', rect = null, seconds = 3 } = {}) => {
      if (mode === 'off') { overlay?.close(); overlay = null; return true; }
      const d = screen.getAllDisplays().find((x) => String(x.id) === String(displayId)) || screen.getPrimaryDisplay();
      if (!overlay || overlay.isDestroyed()) { overlay = small({ x: d.bounds.x, y: d.bounds.y, width: d.bounds.width, height: d.bounds.height, focusable: false, enableLargerThanScreen: true }, 'rec-overlay.html'); overlay.setIgnoreMouseEvents(true); overlay.setContentProtection(true); overlay.setAlwaysOnTop(true, 'screen-saver'); overlay.on('closed', () => { overlay = null; }); await new Promise((k) => overlay.once('ready-to-show', k)); overlay.setBounds(d.bounds); overlay.showInactive(); }
      overlay.webContents.send('rec:state', { overlay: mode, rect, seconds }); if (mode === 'countdown') await new Promise((k) => setTimeout(k, seconds * 1000 + 150)); return true;
    },
    // The camera bubble: an always-on-top round window in a corner of the recorded screen. It is part of the recording.
    'rec:camera': async ({ show, displayId, corner = 'bottom-right', size = 0.18, shape = 'circle', deviceId = '' } = {}) => {
      if (!show) { bubble?.close(); bubble = null; return true; }
      const d = screen.getAllDisplays().find((x) => String(x.id) === String(displayId)) || screen.getPrimaryDisplay(), wa = d.workArea, px = Math.round(Math.min(wa.width, wa.height) * Math.max(0.08, Math.min(0.5, size))), m = 24;
      const x = corner.includes('left') ? wa.x + m : wa.x + wa.width - px - m, y = corner.includes('top') ? wa.y + m : wa.y + wa.height - px - m;
      bubble?.close(); bubble = small({ x, y, width: px, height: px, movable: true, focusable: false }, `rec-camera.html?device=${encodeURIComponent(deviceId)}&shape=${shape}`); bubble.setAlwaysOnTop(true, 'screen-saver'); bubble.on('closed', () => { bubble = null; });
      await new Promise((k) => bubble.once('ready-to-show', k)); bubble.showInactive(); return { width: px, height: px };
    },
    // Opens the Windows privacy page when Windows blocks the camera or microphone for desktop apps.
    'rec:privacy': ({ what }) => shell.openExternal(what === 'camera' ? 'ms-settings:privacy-webcam' : 'ms-settings:privacy-microphone'),
    // For tests: which recorder windows are open, where, and a picture of each window's own contents (never the desktop).
    'rec:windows': async ({ pictures = false } = {}) => {
      const one = async (w, name) => { if (!w || w.isDestroyed()) return null; const b = w.getBounds(), o = { name, visible: w.isVisible(), bounds: b, top: w.isAlwaysOnTop() };
        if (pictures) { const img = await w.webContents.capturePage(); o.picture = img.resize({ width: Math.min(640, img.getSize().width) }).toJPEG(80).toString('base64'); } return o; };
      return (await Promise.all([one(overlay, 'overlay'), one(bubble, 'camera'), one(bar, 'bar'), one(win(), 'editor')])).filter(Boolean);
    },
    'rec:hide': ({ hide } = {}) => { const w = win(); if (!w || SELFTEST) return false; if (hide) w.minimize(); else { w.restore(); w.focus(); } return true; },
  };
}
