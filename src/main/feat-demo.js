// Records VideoScrive's own window (for tutorials and promos), straight from the page's paint, at a steady frame rate.
import path from 'node:path';
import { spawn } from 'node:child_process';

export function handlers({ media, allow, win }) {
  let rec = null;
  const stop = async () => {
    const r = rec; if (!r) throw new Error('Not recording'); rec = null; clearInterval(r.timer); r.wc.endFrameSubscription(); r.restore?.();
    r.ff.stdin.end(); await r.done; if (r.code && r.code !== 0) throw new Error('Recording failed: ' + r.err.slice(-300));
    const m = await media.probe(r.out); allow(m.path); return { ...m, seconds: r.frames / r.fps };
  };
  return {
    // Frames come from the window's own paint (no screen grab), are kept at a steady rate and scaled to the size asked for.
    'demo:start': async ({ fps = 30, width = 1920, height = 1080, name = 'editor', fit = true } = {}) => {
      if (rec) throw new Error('Already recording'); const w = win(); if (!w) throw new Error('No editor window');
      // A minimized window has no picture (its size reads 0 x 0): bring it back for the recording and minimize it again at stop.
      const wasMin = w.isMinimized(); if (wasMin) { w.restore(); await new Promise((r) => setTimeout(r, 700)); }
      // Give the window the video's shape so the recording fills the frame; the old size comes back at stop.
      const before = w.getContentSize(); if (fit && !w.isFullScreen()) { if (w.isMaximized()) w.unmaximize(); const k = Math.min(1600 / width, 900 / height); w.setContentSize(Math.round(width * k), Math.round(height * k)); await new Promise((r) => setTimeout(r, 600)); }
      const wc = w.webContents, size = w.getContentSize(), sf = (await wc.executeJavaScript('devicePixelRatio')) || 1, W = Math.round(size[0] * sf), H = Math.round(size[1] * sf);
      if (!W || !H) throw new Error('The editor window has no size to record; show the window and try again');
      const out = path.join(media.dir(), `${String(name).replace(/[^\w-]+/g, '_').slice(0, 40)}-${Date.now()}.mp4`);
      const ff = spawn(media.ffmpegPath(), ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'bgra', '-s', `${W}x${H}`, '-r', String(fps), '-i', 'pipe:0', '-vf', `scale=${width}:${height}:force_original_aspect_ratio=decrease:flags=lanczos,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=0x10151c,format=yuv420p`, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '16', '-movflags', '+faststart', out], { windowsHide: true });
      const r = { ff, wc, out, fps, frames: 0, err: '', last: null, W, H, restore: () => { if (fit) w.setContentSize(before[0], before[1]); if (wasMin) w.minimize(); } }; ff.stderr.on('data', (d) => { r.err = (r.err + d).slice(-2000); }); ff.stdin.on('error', () => {});
      r.done = new Promise((ok) => ff.on('close', (c) => { r.code = c; ok(); }));
      wc.beginFrameSubscription(false, (img) => { const s = img.getSize(); if (s.width === W && s.height === H) r.last = img.toBitmap(); else r.last = img.resize({ width: W, height: H }).toBitmap(); });
      wc.invalidate(); r.last = (await wc.capturePage()).resize({ width: W, height: H }).toBitmap();
      // Write as many frames as real time asks for, so a slow moment (for example full screen) repeats the picture instead of shortening the video.
      r.t0 = Date.now(); r.timer = setInterval(() => { const want = Math.floor(((Date.now() - r.t0) / 1000) * fps); while (r.last && ff.stdin.writable && r.frames < want) { ff.stdin.write(r.last); r.frames++; } }, 1000 / fps / 2);
      rec = r; return { recording: true, size: `${W}x${H}`, fps };
    },
    'demo:stop': stop,
    'demo:status': () => ({ recording: !!rec, seconds: rec ? rec.frames / rec.fps : 0 }),
  };
}
