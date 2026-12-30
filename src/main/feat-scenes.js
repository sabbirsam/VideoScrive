// Feature: motion scenes, main process side. A scene is HTML + CSS + one paused GSAP timeline.
// It is drawn in an off-screen window that cannot reach the network, seeked frame by frame, and encoded to a video,
// so the same scene always gives the same picture.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { BrowserWindow, session, dialog } from 'electron';
import * as content from './content.js';
import { threeSettings, threeOptions } from '../core/three-settings.js';

const PLUGINS = ['SplitText', 'MotionPathPlugin', 'DrawSVGPlugin', 'MorphSVGPlugin', 'CustomEase', 'TextPlugin', 'ScrambleTextPlugin'];
const LOOK = 'v2'; // change when the page around a scene changes, so old cached videos are not reused
const LIMITS = { width: 3840, height: 2160, fps: 60, seconds: 120, source: 2e6 };
const KIND = 'Rendering motion scene';

const esc = (s) => String(s).replace(/[\\"]/g, (c) => '\\' + c);
const url = (f) => pathToFileURL(f).href;
const inside = (f, dir) => { const a = path.resolve(f).toLowerCase(), b = path.resolve(dir).toLowerCase(); return a === b || a.startsWith(b + path.sep); };
const timeout = (p, ms, what) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(Object.assign(new Error(what), { hung: true })), ms); })]).finally(() => clearTimeout(t)); };

// One render at a time; `reads` lists the folders and files the scene page may load.
let queue = Promise.resolve(), reads = null, current = null, fontCss = null;

function renderSession() {
  const ses = session.fromPartition('videoscrive-scenes'); // in memory only
  if (!ses.__scenes) {
    ses.__scenes = true;
    // Only local files that belong to this scene, and data:/blob: URLs. Everything else (http, ws, ftp...) is refused.
    ses.webRequest.onBeforeRequest((d, cb) => {
      if (/^(data|blob|devtools):/i.test(d.url)) return cb({});
      if (/^file:/i.test(d.url) && reads) { let f; try { f = fileURLToPath(d.url); } catch { return cb({ cancel: true }); } return cb({ cancel: !reads.some((r) => inside(f, r)) }); }
      cb({ cancel: true });
    });
    ses.setPermissionRequestHandler((wc, perm, cb) => cb(false));
    ses.setPermissionCheckHandler(() => false);
    ses.on('will-download', (e) => e.preventDefault());
  }
  return ses;
}

// @font-face rules for the content-pack fonts, so families like Inter or Montserrat resolve by name.
function fonts(roots) {
  if (fontCss) return fontCss;
  const list = content.scan(roots).fonts || [];
  fontCss = { files: list.map((f) => ({ family: f.family, weight: parseInt(f.weight, 10) || 400, variable: /\s/.test(String(f.weight)), style: f.style || 'normal', url: url(f.file) })), css: list.map((f) => `@font-face{font-family:"${esc(f.family)}";src:url("${url(f.file)}");font-weight:${f.weight};font-style:${f.style};font-display:block}`).join('\n'), families: [...new Set(list.map((f) => f.family))].sort() };
  return fontCss;
}

const BOOT = (vars, seed, scene, fontFiles) => `
window.__vars = ${JSON.stringify(vars || {}).replace(/</g, '\\u003c')};
window.__scene = ${JSON.stringify(scene)};
window.__fontFiles = ${JSON.stringify(fontFiles || [])};
window.__timelines = window.__timelines || {};
window.__errors = [];
window.addEventListener('error', function (e) { window.__errors.push((e.message || 'Error') + (e.lineno ? ' (' + String(e.filename || '').split('/').pop() + ' line ' + e.lineno + ')' : '')); });
window.addEventListener('unhandledrejection', function (e) { window.__errors.push('Unhandled promise: ' + (e.reason && e.reason.message || e.reason)); });
// A local file path as a URL the page can load: __url('C:\\\\pics\\\\logo.png').
window.__url = function (p) { p = String(p || ''); if (/^(file|data|blob):/i.test(p) || !p) return p; return 'file:///' + p.replace(/\\\\/g, '/').replace(/^\\/+/, '').split('/').map(encodeURIComponent).join('/').replace(/^([A-Za-z])%3A/, '$1:'); };
// Same random numbers every render.
(function () { var s = ${seed} >>> 0; Math.random = function () { s = (s + 0x6D2B79F5) >>> 0; var t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();
// Small helpers for scene scripts: VS.timeline() makes the paused main timeline and registers it.
window.VS = (function () {
  var S = window.__scene, V = window.__vars, root = document.documentElement;
  Object.keys(V).forEach(function (k) { var v = V[k]; if ((typeof v === 'string' && v.length < 300) || typeof v === 'number') root.style.setProperty('--' + k, String(v)); });
  var vs = { vars: V, duration: S.duration, width: S.width, height: S.height, fps: S.fps, u: Math.min(S.width, S.height) / 1080, url: window.__url,
    $: function (s) { return document.querySelector(s); }, $$: function (s) { return [].slice.call(document.querySelectorAll(s)); },
    text: function (s, v) { var e = typeof s === 'string' ? document.querySelector(s) : s; if (e) e.textContent = v == null ? '' : String(v); return e; },
    timeline: function (o) { var tl = gsap.timeline(Object.assign({ paused: true }, o || {})); window.__timelines.main = tl; return tl; },
    // Puts text into el as words (span.vs-word) of letters (span.vs-char). Returns the letters, or the words with by = 'words'.
    split: function (el, text, by) {
      el = typeof el === 'string' ? document.querySelector(el) : el; if (!el) return [];
      el.textContent = ''; var chars = [], words = [];
      String(text == null ? '' : text).split(/\\s+/).filter(Boolean).forEach(function (w, i) {
        if (i) el.appendChild(document.createTextNode(' '));
        var ws = document.createElement('span'); ws.className = 'vs-word'; ws.style.display = 'inline-block'; ws.style.whiteSpace = 'nowrap';
        if (by === 'words') ws.textContent = w; else Array.from(w).forEach(function (c) { var s = document.createElement('span'); s.className = 'vs-char'; s.style.display = 'inline-block'; s.textContent = c; ws.appendChild(s); chars.push(s); });
        el.appendChild(ws); words.push(ws);
      });
      return by === 'words' ? words : chars;
    },
  };
  return vs;
})();
if (window.gsap) { try { gsap.registerPlugin(${PLUGINS.map((p) => `window.${p}`).join(', ')}); } catch (e) {} gsap.ticker.lagSmoothing(0); }
`;

const RUNNER = `
window.__vs = {
  setup: async function () {
    if (window.__ready) await window.__ready; // 3D scenes: Three.js, fonts and models
    var reg = window.__timelines || {}, tls = Object.keys(reg).map(function (k) { return reg[k]; }).filter(function (t) { return t && typeof t.seek === 'function'; });
    if (!tls.length && window.tl && typeof window.tl.seek === 'function') tls = [window.tl];
    if (!tls.length && window.gsap && gsap.globalTimeline.getChildren(false).length) tls = [gsap.exportRoot()];
    if (!tls.length) return { error: 'The scene registered no timeline. Build one paused GSAP timeline and end the script with: window.__timelines.main = tl;' };
    tls.forEach(function (t) { t.pause(); });
    window.__vs.tls = tls;
    await window.__vs.seek(0);
    await Promise.all([].slice.call(document.images).map(function (i) { return i.decode ? i.decode().catch(function () {}) : 0; }));
    if (document.fonts) await document.fonts.ready;
    return { duration: Math.max.apply(null, tls.map(function (t) { return t.duration(); })) };
  },
  seek: function (t) {
    return new Promise(function (done) {
      (window.__vs.tls || []).forEach(function (x) { x.seek(t, false); });
      if (window.__render) { try { window.__render(t); } catch (e) { window.__errors.push('3D frame failed: ' + (e && e.message || e)); } }
      // CSS animations follow the same clock.
      if (document.getAnimations) document.getAnimations().forEach(function (a) { try { a.pause(); a.currentTime = t * 1000; } catch (e) {} });
      requestAnimationFrame(function () { requestAnimationFrame(function () { done(window.__errors.length ? window.__errors.slice(0, 5) : 0); }); });
    });
  },
};
`;

function page({ html, css, transparent, fontRules, three }) {
  const tags = ['gsap', ...PLUGINS].map((p) => `<script src="gsap/${p}.min.js"></script>`).join('');
  // 3D scenes load Three.js as modules; three-boot.js then loads scene.js once VS3 is ready.
  const map = three ? '<script type="importmap">{"imports":{"three":"./three/three.module.js","three/addons/":"./three/addons/"}}</script>' : '';
  const run = three ? '<script src="runner.js"></script><script type="module" src="three-boot.js"></script>' : '<script src="scene.js"></script><script src="runner.js"></script>';
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src file: data: blob: 'unsafe-inline' 'unsafe-eval'; connect-src ${three ? 'file: data: blob:' : "'none'"}">
<style>${fontRules}</style>${map}
<style>:root{--u:calc(min(100vw,100vh) / 1080);--w:100vw;--h:100vh}html,body{margin:0;padding:0;width:100vw;height:100vh;overflow:hidden;position:relative;background:${transparent ? 'transparent' : '#000'};font-family:Inter,"Segoe UI",sans-serif;-webkit-font-smoothing:antialiased}*{box-sizing:border-box}</style>
<style>${css || ''}</style></head><body>
${html || ''}
${tags}<script src="boot.js"></script>${run}</body></html>`;
}

// File by file, because the installed app reads these from its asar archive (no recursive copy there).
function copyTree(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const e of fs.readdirSync(from, { withFileTypes: true })) { const a = path.join(from, e.name), b = path.join(to, e.name); if (e.isDirectory()) copyTree(a, b); else fs.copyFileSync(a, b); }
}

// Draws a scene to a video file. Returns the probed media.
async function render(ctx, o, onProgress) {
  const { media, allow, contentRoots, ROOT } = ctx;
  const width = Math.round(o.width || 1920), height = Math.round(o.height || 1080), fps = Math.round(o.fps || 30), duration = +o.duration || 0, transparent = !!o.transparent;
  if (!(width >= 16 && height >= 16 && width <= LIMITS.width && height <= LIMITS.height)) throw new Error(`Scene size must be between 16x16 and ${LIMITS.width}x${LIMITS.height}`);
  if (!(fps >= 1 && fps <= LIMITS.fps)) throw new Error('Scene fps must be 1 to 60');
  if (!(duration > 0 && duration <= LIMITS.seconds)) throw new Error('Scene duration must be more than 0 and at most 120 seconds');
  const size = (o.html || '').length + (o.css || '').length + (o.js || '').length;
  if (size > LIMITS.source) throw new Error('The scene source is too large (2 MB at most)');
  const even = (v) => v + (v % 2); const W = even(width), H = even(height);
  const three = o.three ? threeOptions(o.three, threeSettings(ctx.settings?.())) : null;
  if (three && !threeSettings(ctx.settings?.()).enabled) throw new Error('3D motion graphics are off. Turn them on in AI > 3D motion graphics (Three.js), or with set_3d_settings { enabled: true }.');

  // Assets: { "logo.png": "C:\\...\\logo.png" } or a list of paths, copied next to the page as assets/<name>.
  const assets = Array.isArray(o.assets) ? Object.fromEntries(o.assets.map((f) => [path.basename(f), f])) : o.assets || {};
  for (const [n, f] of Object.entries(assets)) if (!/^[\w .()-]+$/.test(n) || !path.isAbsolute(f) || !fs.existsSync(f) || !fs.statSync(f).isFile()) throw new Error('Asset not found or bad name: ' + n);
  // Files named in vars (absolute paths) may be read too, through __url().
  const varFiles = []; const look = (v) => { if (typeof v === 'string') { if (path.isAbsolute(v) && /^[A-Za-z]:[\\/]|^\\\\/.test(v) && fs.existsSync(v) && fs.statSync(v).isFile()) varFiles.push(path.resolve(v)); } else if (v && typeof v === 'object') Object.values(v).forEach(look); }; look(o.vars);

  const stamp = (f) => { try { const s = fs.statSync(f); return s.size + ':' + s.mtimeMs; } catch { return ''; } };
  const key = crypto.createHash('sha1').update(JSON.stringify([LOOK, W, H, fps, duration, transparent, three, o.html, o.css, o.js, o.vars, Object.entries(assets).map(([n, f]) => [n, f, stamp(f)]), varFiles.map(stamp)])).digest('hex').slice(0, 16);
  const out = path.join(media.dir(), `scene-${key}.${transparent ? 'webm' : 'mp4'}`);
  const still = o.still !== undefined ? Math.max(0, Math.min(duration, +o.still || 0)) : null; // preview: one picture, nothing saved
  if (still === null && fs.existsSync(out) && !o.fresh) { const m = await media.probe(out); allow(m.path); return { ...m, cached: true }; }

  const dir = path.join(media.dir(), 'scenes', key + '-' + Date.now().toString(36));
  fs.mkdirSync(path.join(dir, 'gsap'), { recursive: true });
  for (const p of ['gsap', ...PLUGINS]) fs.copyFileSync(path.join(ROOT, 'vendor', 'gsap', p + '.min.js'), path.join(dir, 'gsap', p + '.min.js'));
  if (three) { copyTree(path.join(ROOT, 'vendor', 'three'), path.join(dir, 'three')); fs.copyFileSync(path.join(ROOT, 'main', 'scene3d-boot.js'), path.join(dir, 'three-boot.js')); }
  if (Object.keys(assets).length) { fs.mkdirSync(path.join(dir, 'assets')); for (const [n, f] of Object.entries(assets)) fs.copyFileSync(f, path.join(dir, 'assets', n)); }
  const roots = contentRoots().filter((d) => fs.existsSync(d));
  fs.writeFileSync(path.join(dir, 'index.html'), page({ html: o.html, css: o.css, transparent, fontRules: fonts(roots).css, three: !!three }));
  fs.writeFileSync(path.join(dir, 'boot.js'), BOOT(o.vars, parseInt(key.slice(0, 8), 16), { duration, width: W, height: H, fps, transparent, ...(three && { three }) }, three ? fonts(roots).files : []));
  fs.writeFileSync(path.join(dir, 'scene.js'), o.js || '');
  fs.writeFileSync(path.join(dir, 'runner.js'), RUNNER);

  const consoleErrors = [];
  let w, enc, good = false, hung = false;
  reads = [dir, ...roots, ...varFiles];
  const job = { cancelled: false }; current = job;
  try {
    w = new BrowserWindow({ show: false, width: W, height: H, useContentSize: true, frame: false, transparent, backgroundColor: transparent ? '#00000000' : '#000000', enableLargerThanScreen: true, paintWhenInitiallyHidden: true, webPreferences: { offscreen: true, sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: true, webSecurity: true, backgroundThrottling: false, session: renderSession(), spellcheck: false, devTools: false } });
    w.setContentSize(W, H); // windows are kept inside the screen on creation; this sets the real size
    const wc = w.webContents;
    wc.setWindowOpenHandler(() => ({ action: 'deny' }));
    wc.on('will-navigate', (e) => e.preventDefault()); wc.on('will-redirect', (e) => e.preventDefault());
    wc.on('console-message', (e) => { if (e.level === 'error' && consoleErrors.length < 10) consoleErrors.push(String(e.message).slice(0, 300)); });
    wc.setFrameRate(240); wc.setZoomFactor(1);
    // 3D frames wait for the graphics card in the page (gl.finish); a fresh paint is asked for before each capture.
    const grab = (what) => { if (three) wc.invalidate(); return timeout(wc.capturePage(), 15000, what); };
    await timeout(wc.loadFile(path.join(dir, 'index.html')), 30000, 'The scene page did not load in 30 seconds');
    const run = (code, ms, what) => timeout(wc.executeJavaScript(code, true), ms, what);
    const fail = (list) => { throw new Error('The scene script failed: ' + [...new Set(list)].slice(0, 5).join(' | ')); };
    const first = await run('window.__errors.slice(0, 5)', 10000, 'The scene script did not finish in 10 seconds (endless loop?)');
    if (first.length) fail(first);
    const s = await run('window.__vs.setup()', 30000, 'The scene did not get ready in 30 seconds');
    if (s.error) throw new Error(s.error);
    if (still !== null) {
      // Seek twice: a preview is one frame, so a capture that comes before the first draw would show the start.
      for (let k = 0; k < 2; k++) { const errs = await run(`window.__vs.seek(${still.toFixed(6)})`, 15000, 'The preview frame did not draw in 15 seconds'); if (errs) fail(errs); }
      await new Promise((r) => setTimeout(r, three ? 120 : 0)); // let a busy graphics card finish the frame
      const img = await grab('The preview frame could not be captured');
      good = true;
      return { png: img.toDataURL(), width: W, height: H, at: still, consoleErrors: consoleErrors.length ? consoleErrors : undefined };
    }
    const frames = Math.max(1, Math.round(duration * fps));
    enc = media.openRaw({ width: W, height: H, fps, alpha: transparent });
    const t0 = Date.now(), rgba = Buffer.alloc(W * H * 4);
    for (let i = 0; i < frames; i++) {
      if (job.cancelled) throw new Error('Stopped');
      const errs = await run(`window.__vs.seek(${(i / fps).toFixed(6)})`, 15000, `Frame ${i} did not draw in 15 seconds`);
      if (errs) fail(errs);
      let img = await grab(`Frame ${i} could not be captured`);
      const sz = img.getSize(); if (sz.width !== W || sz.height !== H) img = img.resize({ width: W, height: H, quality: 'best' });
      const b = img.toBitmap(); // BGRA, alpha premultiplied
      if (b.length !== rgba.length) throw new Error('Captured frame has the wrong size');
      for (let p = 0; p < b.length; p += 4) {
        const a = transparent ? b[p + 3] : 255;
        if (a === 255 || a === 0) { rgba[p] = b[p + 2]; rgba[p + 1] = b[p + 1]; rgba[p + 2] = b[p]; }
        else { const k = 255 / a; rgba[p] = Math.min(255, b[p + 2] * k + 0.5); rgba[p + 1] = Math.min(255, b[p + 1] * k + 0.5); rgba[p + 2] = Math.min(255, b[p] * k + 0.5); }
        rgba[p + 3] = a;
      }
      await media.writeFrame(enc, rgba);
      onProgress((i + 1) / frames);
    }
    const made = await media.closeEncoder(enc); enc = null;
    fs.renameSync(made, out); good = true;
    const m = await media.probe(out); allow(m.path);
    return { ...m, frames, renderFps: Math.round((frames / ((Date.now() - t0) / 1000)) * 10) / 10, consoleErrors: consoleErrors.length ? consoleErrors : undefined };
  } catch (e) {
    hung = !!e.hung;
    if (consoleErrors.length && !/Console:/.test(e.message)) e.message += ' Console: ' + consoleErrors.slice(0, 3).join(' | ');
    throw e;
  } finally {
    reads = null; current = null;
    if (enc && !good) await media.closeEncoder(enc, true).catch(() => {});
    if (w && !w.isDestroyed()) { if (hung) try { w.webContents.forcefullyCrashRenderer(); } catch {} w.destroy(); }
    // Windows can hold the page's files a moment after the window closes: retry, and never fail a finished render over it.
    try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 }); } catch { setTimeout(() => fs.rm(dir, { recursive: true, force: true }, () => {}), 3000); }
  }
}

export function handlers(ctx) {
  return {
    'scenes:render': (o) => {
      const p = queue.then(() => render(ctx, o || {}, (x) => ctx.send('job', { kind: KIND, x })));
      queue = p.catch(() => {});
      return p;
    },
    'scenes:cancel': () => { if (current) current.cancelled = true; return true; },
    // 3D motion graphics settings (saved with the app settings).
    'three:get': () => threeSettings(ctx.settings()),
    'three:set': (v) => {
      const all = ctx.settings(), cur = threeSettings(all), next = { ...cur };
      if (v && typeof v === 'object') {
        if (v.enabled !== undefined) next.enabled = !!v.enabled;
        Object.assign(next, threeOptions({ ...cur, ...v }, {}), { enabled: next.enabled });
      }
      all.three = next; ctx.saveSettings(); return next;
    },
    // A picture or 3D model for a 3D scene field. Gives its full path (read by the scene through __url).
    'scenes:pick': async ({ kind } = {}) => {
      const filters = kind === 'model' ? [{ name: '3D model', extensions: ['glb', 'gltf'] }] : [{ name: 'Picture', extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif', 'avif'] }];
      const r = await dialog.showOpenDialog(ctx.win(), { properties: ['openFile'], filters }); const f = r.filePaths[0];
      return f ? ctx.allow(f) : null;
    },
    'scenes:fonts': () => fonts(ctx.contentRoots().filter((d) => fs.existsSync(d))).families,
  };
}
