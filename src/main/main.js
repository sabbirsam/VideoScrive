import { app, BrowserWindow, protocol, ipcMain, dialog, shell, safeStorage, session, desktopCapturer, Menu, crashReporter } from 'electron';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import * as media from './media.js';
import * as ai from './ai.js';
import { KEY_PAGES, modelList, newKeys, cleanName } from './models.js';
import * as signin from './signin.js';
import * as stock from './stock.js';
import { voices, speak } from './speak.js';
import * as mcp from './mcp.js';
import { handlers as skillHandlers } from './feat-skill.js';
import { connectInfo, connectApps, locationNote } from './connect.js';
import * as content from './content.js';
import * as features from './features.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SELFTEST = process.argv.includes('--selftest'), PART = /^--part=(\d\/\d)$/.exec(process.argv.find((a) => a.startsWith('--part=')) || '')?.[1] || '1/1', TESTS = 'wvs-selftest' + (PART === '1/1' ? '' : '-' + PART[0]);
const FIX = path.resolve(process.argv.find((a) => a.startsWith('--fixtures='))?.slice(11) || path.join(ROOT, '..', 'tests', 'fixtures'));
// `--fake-mic=<file.wav>` feeds a recorded voice in as the microphone (for demos of voice commands).
const FAKE_MIC = process.argv.find((a) => a.startsWith('--fake-mic='))?.slice(11); if (FAKE_MIC && !SELFTEST) { app.commandLine.appendSwitch('use-fake-device-for-media-stream'); app.commandLine.appendSwitch('use-file-for-fake-audio-capture', path.resolve(FAKE_MIC)); app.commandLine.appendSwitch('use-fake-ui-for-media-stream'); }
// A test run prints a start-up error and ends, instead of showing an error window on the user's screen.
if (SELFTEST) for (const e of ['uncaughtException', 'unhandledRejection']) process.on(e, (x) => { console.log('FAIL main process: ' + (x?.stack || x)); if (!app.isReady() || !win) app.exit(1); });
if (SELFTEST) { app.commandLine.appendSwitch('use-file-for-fake-video-capture', path.join(FIX, 'camera.mjpeg')); app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion'); app.commandLine.appendSwitch('use-fake-device-for-media-stream'); app.commandLine.appendSwitch('use-file-for-fake-audio-capture', path.join(FIX, 'say.wav')); const d = path.join(app.getPath('temp'), TESTS); fs.mkdirSync(d, { recursive: true }); app.setPath('userData', d); }
// Crash dumps stay on this PC (in the app's Crashpad folder); nothing is uploaded.
crashReporter.start({ uploadToServer: false, compress: true });
if (process.platform === 'win32') app.setAppUserModelId('local.videoscrive.app'); // taskbar shows our icon, also when run from source
protocol.registerSchemesAsPrivileged([{ scheme: 'wvs', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);
// `--setup-ai` (see aiSetup below) also runs while VideoScrive is open: then the open copy switches AI access on.
const SETUP_AI = process.argv.includes('--setup-ai'), LOCKED = SELFTEST || app.requestSingleInstanceLock();
if (!LOCKED && !SETUP_AI) app.quit();

let win;
const data = (...p) => path.join(app.getPath('userData'), ...p);
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
// Write to a side file first so a crash can never leave a half-written project.
const writeJson = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + '.tmp', JSON.stringify(v)); fs.renameSync(f + '.tmp', f); };
const allowed = new Set(); // media files the page may read
const allow = (f) => { allowed.add(path.resolve(f)); return f; };
const send = (ch, v) => { if (win && !win.isDestroyed()) win.webContents.send(ch, v); };

const MIME = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', wasm: 'application/wasm', cube: 'text/plain', css: 'text/css', svg: 'image/svg+xml', mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/mp4', webm: 'video/webm', mkv: 'video/x-matroska', mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', flac: 'audio/flac', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', bmp: 'image/bmp', avif: 'image/avif', ttf: 'font/ttf', otf: 'font/otf', woff: 'font/woff', woff2: 'font/woff2', json: 'application/json', glsl: 'text/plain' };
function serve(req) {
  const u = new URL(req.url);
  let file;
  if (u.hostname === 'media' || u.pathname === '/__media') { file = path.resolve(u.searchParams.get('path') || ''); if (!allowed.has(file)) return new Response('Not allowed', { status: 403 }); }
  else { file = path.normalize(path.join(ROOT, decodeURIComponent(u.pathname))); if (!file.startsWith(ROOT + path.sep) || file.startsWith(path.join(ROOT, 'main') + path.sep)) return new Response('Not allowed', { status: 403 }); }
  let st; try { st = fs.statSync(file); } catch { return new Response('Not found', { status: 404 }); }
  const type = MIME[path.extname(file).slice(1).toLowerCase()] || 'application/octet-stream', r = /bytes=(\d*)-(\d*)/.exec(req.headers.get('range') || '');
  let a = 0, b = st.size - 1;
  if (r) { if (r[1]) { a = +r[1]; if (r[2]) b = Math.min(b, +r[2]); } else a = Math.max(0, st.size - +r[2]); if (a > b) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${st.size}` } }); }
  const headers = { 'content-type': type, 'accept-ranges': 'bytes', 'content-length': String(st.size ? b - a + 1 : 0), 'cache-control': 'no-cache', ...(r && { 'content-range': `bytes ${a}-${b}/${st.size}` }) };
  return new Response(st.size ? Readable.toWeb(fs.createReadStream(file, { start: a, end: b })) : null, { status: r ? 206 : 200, headers });
}

// ---- Settings. Keys are encrypted with Windows and never sent to the page.
const DEFAULTS = { active: 'anthropic', mode: 'round_robin', crossProvider: false, providers: [], stock: {}, speechLanguage: 'auto', mcp: false, mcpLean: true };
let settings;
const loadSettings = () => { settings = { ...DEFAULTS, ...readJson(data('settings.json'), {}) }; for (const [id, p] of Object.entries(ai.PRESETS)) if (!settings.providers.some((x) => x.id === id)) settings.providers.push({ id, model: p.model || '', keys: [] }); };
const saveSettings = () => writeJson(data('settings.json'), settings);
const seal = (v) => { if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows key encryption is not available, so the key was not saved'); return safeStorage.encryptString(v).toString('base64'); };
const unseal = (v) => { try { return safeStorage.decryptString(Buffer.from(v, 'base64')); } catch { return ''; } };
const full = (p) => ({ ...ai.PRESETS[p.id], ...p, name: p.name || ai.PRESETS[p.id]?.name || p.id, baseURL: p.baseURL || ai.PRESETS[p.id]?.baseURL, model: p.model || ai.PRESETS[p.id]?.model || '' });
const claudeDir = () => data('claude-sign-in'), toolsDir = () => data('tools'), claudeConfig = (k) => { try { return k.profile && signin.claudeConfig(claudeDir(), k.profile); } catch { return null; } };
const withKeys = (p) => ({ ...full(p), keys: p.keys.filter((k) => !k.off).map((k) => ({ id: k.id, label: k.label, value: k.sealed ? unseal(k.sealed) : '', config: claudeConfig(k) })).filter((k) => k.value || k.config) });
const publicSettings = () => ({ ...settings, voice: undefined, stock: Object.fromEntries(Object.keys(settings.stock).map((k) => [k, true])), providers: settings.providers.map((p) => ({ ...full(p), models: modelList(p.id, p.loaded), keyPage: KEY_PAGES[p.id] || '', signIn: signin.SIGN_IN.includes(p.id), keys: p.keys.map(({ sealed, ...k }) => ({ ...k, status: ai.keyStatus(k.id) })) })) });
const provider = (id) => { const p = settings.providers.find((x) => x.id === id); if (!p) throw new Error('Unknown provider'); return p; };

const runs = new Map(), jobs = new Map();
// ---- Content packs (free transitions, fonts, LUTs, reverb rooms, sounds, music, stickers).
// Installed effect packs live in the user's content folder under packs\<name>, each read like a content folder of its own.
const packRoots = () => { const d = path.join(data('content'), 'packs'); try { return fs.readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => path.join(d, e.name)); } catch { return []; } };
const contentRoots = () => [path.join(process.resourcesPath || '', 'content'), ...packRoots(), data('content'), path.join(ROOT, '..', 'content')];
let catalog = null;
const loadContent = (fresh) => { if (!catalog || fresh) { catalog = content.scan(contentRoots()); content.files(catalog).forEach(allow); } return catalog; };
const inContent = (f) => { const r = path.resolve(f); return contentRoots().some((d) => r.startsWith(path.resolve(d) + path.sep)); };
// ---- Other AI apps. Each call goes to the editor window and comes back as mcp:result.
const mcpFile = () => data('mcp.json'), asked = new Map(); let askId = 1;
const askPage = (name, args) => new Promise((ok, no) => { if (!win || win.isDestroyed()) return no(new Error('VideoScrive is closing')); const id = askId++; asked.set(id, { ok, no }); send('mcp:call', { id, name, args }); });
const dropAsked = () => { for (const a of asked.values()) a.no(new Error('The editor window was closed or reloaded')); asked.clear(); };
const mcpStart = () => mcp.startServer({ file: mcpFile(), version: app.getVersion(), call: askPage });
const bridge = () => ({ command: process.execPath, args: [path.join(ROOT, 'main', 'mcp-bridge.cjs'), mcpFile()] });
const whereNote = () => locationNote({ ...bridge(), version: app.getVersion() });
const mcpStatus = () => ({ on: !!mcp.status(), lean: settings.mcpLean !== false, ...mcp.status(), ...bridge() });
// Lets the bridge greet AI apps while VideoScrive is closed.
const mcpCache = () => writeJson(data('mcp-cache.json'), mcp.snapshot(app.getVersion()));
const keyId = () => `k${Date.now()}${Math.random().toString(36).slice(2, 7)}`; let signingIn = null;
const API = {
  'app:info': async () => ({ version: app.getVersion(), built: app.isPackaged ? fs.statSync(process.execPath).mtimeMs : null, selftest: SELFTEST, nvenc: await media.hasNvenc(), videos: app.getPath('videos') }),
  'settings:get': () => publicSettings(),
  'mcp:lean': (on) => { settings.mcpLean = !!on; mcp.setLean(settings.mcpLean); saveSettings(); mcpCache(); return mcpStatus(); },
  'mcp:tools': (o) => { mcp.setLean(settings.mcpLean !== false); mcp.setTools(o); mcpCache(); if (settings.mcp) return mcpStart().then(() => true, (e) => { console.error('MCP: ' + e.message); return false; }); },
  'mcp:status': mcpStatus,
  'mcp:set': async (on) => { if (on) await mcpStart(); else await mcp.stopServer(mcpFile()); settings.mcp = !!on; saveSettings(); return mcpStatus(); },
  'ai:connect': async () => { await mcpStart(); const skill = SELFTEST ? {} : enableAI(), apps = SELFTEST ? [{ app: 'Test app', ok: true, note: 'connected' }] : await connectAll(); if (!SELFTEST) settings.aiConnected = process.execPath; saveSettings(); if (!SELFTEST) writeSetup({ connected: apps }); return { apps, skill: Object.keys(skill), status: mcpStatus() }; },
  'mcp:result': ({ id, ok, error }) => { const a = asked.get(id); asked.delete(id); if (error) a?.no(new Error(error)); else a?.ok(ok); },
  'settings:set': (v) => { for (const k of ['active', 'mode', 'crossProvider', 'speechLanguage']) if (v[k] !== undefined) settings[k] = v[k]; saveSettings(); return publicSettings(); },
  'provider:set': ({ id, ...v }) => { const p = provider(id); for (const k of ['model', 'baseURL', 'name']) if (v[k] !== undefined) p[k] = String(v[k]).trim(); if (p.baseURL && !/^https?:\/\//.test(p.baseURL)) { p.baseURL = ''; throw new Error('The address must start with http:// or https://'); } saveSettings(); return publicSettings(); },
  'key:add': ({ id, text, name }) => { const p = provider(id), list = newKeys(text, name, p.keys.map((k) => k.sealed && unseal(k.sealed))); if (!list.length) throw new Error('That key is already in the list'); for (const { value, ...k } of list) p.keys.push({ id: keyId(), ...k, sealed: seal(value) }); saveSettings(); return publicSettings(); },
  'key:rename': ({ id, keyId, name }) => { const k = provider(id).keys.find((x) => x.id === keyId); if (k) { k.tail ||= k.label; k.label = cleanName(name) || k.tail; } saveSettings(); return publicSettings(); },
  'key:page': (id) => KEY_PAGES[id] && shell.openExternal(KEY_PAGES[id]),
  // Opens the browser and waits until the user confirms there. One at a time; key:signin:stop ends the wait.
  'key:signin': async ({ id, name }) => {
    const p = provider(id); signingIn?.abort(); const c = (signingIn = new AbortController()), o = { signal: c.signal, onWaiting: () => send('job', { kind: 'signin', x: 1 }), onProgress: (x) => send('job', { kind: 'signin', x: x * 0.99 }) };
    try {
      let k; if (id === 'anthropic') k = { profile: (await signin.claudeSignIn({ dir: claudeDir(), tools: toolsDir(), ...o })).profile }; else if (id === 'openrouter') k = { sealed: seal((await signin.openRouterSignIn({ open: (u) => shell.openExternal(u), ...o })).value) }; else throw new Error('This provider has no browser sign-in for other apps. Use a key.');
      p.keys.push({ id: keyId(), label: cleanName(name) || 'My account', tail: 'Signed in', ...k }); saveSettings(); win?.focus(); return publicSettings();
    } finally { if (signingIn === c) signingIn = null; }
  },
  'key:signin:stop': () => signingIn?.abort(),
  'key:remove': async ({ id, keyId }) => { const p = provider(id), k = p.keys.find((x) => x.id === keyId); p.keys = p.keys.filter((x) => x !== k); saveSettings(); if (k?.profile) await signin.claudeSignOut({ dir: claudeDir(), tools: toolsDir(), profile: k.profile }); return publicSettings(); },
  'key:toggle': ({ id, keyId }) => { const k = provider(id).keys.find((x) => x.id === keyId); if (k) { k.off = !k.off; ai.resetKey(k.id); } saveSettings(); return publicSettings(); },
  'stock:key': ({ source, text }) => { if (!stock.SOURCES[source]?.key) throw new Error('Unknown source'); if (text.trim()) settings.stock[source] = seal(text.trim()); else delete settings.stock[source]; saveSettings(); return publicSettings(); },
  'stock:search': (o) => stock.search(o, settings.stock[o.source] && unseal(settings.stock[o.source])),
  'stock:get': async (id) => { const { file, credit } = await stock.download(id, media.dir(), (x) => send('job', { kind: 'Downloading', x })), m = await media.probe(file); allow(file); return { ...m, credit }; },
  'content:list': (o) => ({ ...loadContent(o?.fresh), folders: contentRoots().filter((d) => fs.existsSync(d)) }),
  'content:open': () => { const d = data('content'); fs.mkdirSync(d, { recursive: true }); return shell.openPath(d); },
  'speech:voices': () => voices(),
  'speech:speak': async (o) => { const m = await media.probe(await speak(o, media.dir())); allow(m.path); return m; },
  'raw:open': (o) => media.openRaw(o),
  'media:sequence': async ({ file, fps }) => { const m = await media.probe(await media.importSequence(file, fps)); allow(m.path); return m; },
  'text:open': async ({ name, extensions, asFile }) => { const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name, extensions }] }), f = r.filePaths[0]; if (!f) return null; if (fs.statSync(f).size > 5e7) throw new Error('That file is too large'); if (asFile) { const to = path.join(media.dir(), `${Date.now()}-${path.basename(f)}`); fs.copyFileSync(f, to); return { file: allow(to), name: path.basename(f) }; } return { file: f, name: path.basename(f), text: fs.readFileSync(f, 'utf8') }; },
  'text:save': async ({ name, ext, text }) => { const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('documents'), `${name}.${ext}`), filters: [{ name: ext.toUpperCase(), extensions: [ext] }] }); if (!r.filePath) return null; fs.writeFileSync(r.filePath, text, 'utf8'); return r.filePath; },
  'ai:models': async (id) => { const p = provider(id), had = modelList(id, p.loaded), got = await ai.listModels(withKeys(p)); p.loaded = got; saveSettings(); return { found: got.length, added: got.filter((m) => !had.includes(m)).length }; },
  'ai:chat': async ({ runId, ...o }) => {
    const c = new AbortController(); runs.set(runId, c);
    try { return await ai.chat({ ...o, providers: settings.providers.map(withKeys), active: settings.active, mode: settings.mode, crossProvider: settings.crossProvider, signal: c.signal, onText: (t) => send('ai:text', { runId, t }), onNotice: (t) => send('ai:notice', { runId, t }) }); }
    finally { runs.delete(runId); }
  },
  'ai:stop': (runId) => runs.get(runId)?.abort(),
  'dialog:media': async () => { const r = await dialog.showOpenDialog(win, { properties: ['openFile', 'multiSelections'], filters: [{ name: 'Media', extensions: ['mp4', 'mov', 'mkv', 'webm', 'avi', 'wmv', 'm4v', 'mpg', 'mpeg', 'ts', 'mts', 'flv', '3gp', 'gif', 'mp3', 'wav', 'm4a', 'aac', 'ogg', 'flac', 'wma', 'opus', 'png', 'jpg', 'jpeg', 'webp', 'bmp', 'tif', 'tiff', 'avif', 'svg'] }, { name: 'All files', extensions: ['*'] }] }); return r.filePaths; },
  'dialog:export': async ({ name, ext }) => { const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('videos'), `${name}.${ext}`), filters: [{ name: ext.toUpperCase(), extensions: [ext] }] }); return r.filePath || null; },
  'export:autoname': ({ name, format, folder }) => { if (folder && !(path.isAbsolute(folder) && fs.statSync(folder, { throwIfNoEntry: false })?.isDirectory())) throw new Error('That folder does not exist. Give the full path of an existing folder.'); const dir = folder || path.join(app.getPath('videos'), 'VideoScrive'), ext = media.FORMATS[format], safe = name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 80) || 'video'; fs.mkdirSync(dir, { recursive: true }); let f = path.join(dir, `${safe}.${ext}`); for (let i = 2; fs.existsSync(f); i++) f = path.join(dir, `${safe} (${i}).${ext}`); return f; },
  'shell:show': (f) => shell.showItemInFolder(path.resolve(f)),
  'app:pending': () => { const f = pendingOpen; pendingOpen = null; return f ? path.resolve(f) : null; },
  'shell:recordings': () => { fs.mkdirSync(media.dir(), { recursive: true }); return shell.openPath(media.dir()); },
  'project:save': async ({ project, file, as }) => {
    if (!file || as) { const r = await dialog.showSaveDialog(win, { defaultPath: file || path.join(app.getPath('documents'), `${project.name}.wvs`), filters: [{ name: 'VideoScrive project', extensions: ['wvs'] }] }); if (!r.filePath) return null; file = r.filePath; }
    writeJson(file, project); remember(file, project); fs.rmSync(data('recovery.json'), { force: true }); return file;
  },
  // Saves without a window, for AI apps. It never replaces a file other than the open project's own.
  'project:saveAt': ({ project, file, path: to }) => {
    if (to) { if (!path.isAbsolute(to) || !/\.wvs$/i.test(to)) throw new Error('Give a full path that ends in .wvs'); if (path.resolve(to) !== path.resolve(file || '.') && fs.existsSync(to)) throw new Error('A file with that name already exists'); }
    else if (file) to = file; else { const dir = path.join(app.getPath('documents'), 'VideoScrive'), safe = project.name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 80) || 'Untitled'; to = path.join(dir, `${safe}.wvs`); for (let i = 2; fs.existsSync(to); i++) to = path.join(dir, `${safe} (${i}).wvs`); }
    writeJson(to, project); remember(to, project); fs.rmSync(data('recovery.json'), { force: true }); return to;
  },
  'project:open': async (file) => {
    if (!file) { const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'VideoScrive project', extensions: ['wvs'] }] }); file = r.filePaths[0]; if (!file) return null; }
    const project = JSON.parse(fs.readFileSync(file, 'utf8')); return { file, ...openMedia(project) };
  },
  'project:autosave': ({ project, file }) => writeJson(data('recovery.json'), { project, file, time: Date.now() }),
  'project:recovery': () => { const r = readJson(data('recovery.json'), null); return r && { ...r, ...openMedia(r.project) }; },
  'project:discard': () => fs.rmSync(data('recovery.json'), { force: true }),
  'project:recent': () => readJson(data('recent.json'), []).filter((r) => fs.existsSync(r.file)),
  // A picture for each project card: the one saved with the project, else a frame of its first picture clip.
  'project:thumbs': async (files) => {
    const dir = data('thumbs'); fs.mkdirSync(dir, { recursive: true }); const out = {};
    for (const file of (files || []).slice(0, 60)) {
      try {
        const key = path.join(dir, crypto.createHash('sha1').update('v2|' + path.resolve(file)).digest('hex') + '.jpg'), mt = fs.statSync(file).mtimeMs;
        if (fs.existsSync(key) && fs.statSync(key).mtimeMs >= mt - 2000) { out[file] = 'data:image/jpeg;base64,' + fs.readFileSync(key).toString('base64'); continue; }
        const p = JSON.parse(fs.readFileSync(file, 'utf8')), byId = new Map((p.media || []).map((m) => [m.id, m])), tracks = (p.tracks || []).filter((t) => t.type === 'video').map((t) => t.id);
        const first = (p.clips || []).filter((c) => { const m = byId.get(c.mediaId); return m && ['video', 'image'].includes(m.kind) && fs.existsSync(m.path) && tracks.includes(c.trackId); }).sort((a, b) => a.start - b.start || tracks.indexOf(b.trackId) - tracks.indexOf(a.trackId))[0];
        if (!first) continue; const m = byId.get(first.mediaId), url = await media.thumb(m.path, m.kind === 'image' ? 0 : (first.in || 0) + Math.min(4, (first.duration || 1) / 2), 270);
        if (url) { fs.writeFileSync(key, Buffer.from(url.split(',')[1], 'base64')); out[file] = url; }
      } catch {}
    }
    return out;
  },
  'project:thumb_save': ({ file, url }) => { if (!/^data:image\/jpeg;base64,/.test(url || '') || !fs.existsSync(file)) return false; const dir = data('thumbs'); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, crypto.createHash('sha1').update('v2|' + path.resolve(file)).digest('hex') + '.jpg'), Buffer.from(url.split(',')[1], 'base64')); return true; },
  'media:probe': async (f) => { const m = await media.probe(f); allow(m.path); return m; },
  'media:thumb': ({ file, t, h }) => media.thumb(file, t, h),
  'media:wave': (f) => media.waveform(f),
  'media:silences': ({ file, ...o }) => media.silences(file, o),
  'media:scenes': ({ file, ...o }) => media.scenes(file, o),
  'media:loudness': ({ file, ...o }) => media.loudness(file, o),
  'media:beats': ({ file, ...o }) => media.beats(file, o),
  'media:transcribe': ({ file, ...o }) => media.transcribe(file, o, (x) => send('job', { kind: 'Listening', x })),
  'media:process': async ({ kind, file, ...o }) => { const m = await media.probe(await media.processMedia(kind, file, o, (x) => send('job', { kind, x }))); allow(m.path); return m; },
  'media:sound': async (o) => { if (o.sound?.reverb && !inContent(o.sound.reverb.path)) throw new Error('Unknown reverb room'); return allow(await media.soundFile(o)); },
  'media:temp': (ext) => path.join(media.dir(), `preview-${Date.now()}.${ext === 'mp4' ? 'mp4' : 'bin'}`),
  'media:record': async ({ bytes, ext }) => allow(media.saveRecording(bytes, ext)),
  'media:fix': async (f) => { if (!allowed.has(path.resolve(f))) throw new Error('Not allowed'); const m = await media.fixRecording(f); allow(m.path); return m; },
  'whisper:status': () => ({ models: media.WHISPER, ready: media.whisperReady() }),
  'whisper:download': (size) => { if (!jobs.has(size)) jobs.set(size, media.whisperDownload(size, (x) => send('job', { kind: 'Downloading speech model', x })).finally(() => jobs.delete(size))); return jobs.get(size); },
  'screen:sources': async () => (await desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 240, height: 135 } })).map((s) => ({ id: s.id, name: s.name, thumb: s.thumbnail.toDataURL() })),
  'dec:open': (o) => media.openDecoder(o), 'dec:read': (id) => media.readFrame(id), 'dec:close': (id) => media.closeDecoder(id),
  'enc:open': (o) => media.openEncoder(o), 'enc:write': ({ id, bytes }) => media.writeFrame(id, bytes), 'enc:close': ({ id, cancel }) => media.closeEncoder(id, cancel),
  'export:audio': ({ project, duration, out, format }) => media.renderAudio(project, duration, out, format),
  // Feature modules (multicam, AI models, cursor, Lottie, updates).
  ...features.handlers({ app, media, allow, data, send, readJson, writeJson, ROOT, SELFTEST, win: () => win, settings: () => settings, saveSettings, seal, unseal, inContent, contentRoots, whereNote }),
  ...(SELFTEST && {
    // Talks to the editor the way a real AI app does: through the bridge program, and straight over HTTP.
    'test:mcp': async ({ calls, http: direct }) => {
      const { Client } = await import('@modelcontextprotocol/sdk/client/index.js'), s = mcpStatus(), c = new Client({ name: 'test', version: '1' }); let t;
      if (direct) { const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js'); t = new StreamableHTTPClientTransport(new URL(s.url), { requestInit: { headers: { authorization: 'Bearer ' + s.token } } }); }
      else { const { StdioClientTransport, getDefaultEnvironment } = await import('@modelcontextprotocol/sdk/client/stdio.js'); t = new StdioClientTransport({ command: s.command, args: s.args, env: { ...getDefaultEnvironment(), ELECTRON_RUN_AS_NODE: '1' } }); }
      await c.connect(t); try { const out = [(await c.listTools()).tools, c.getInstructions()]; for (const [name, args] of calls) out.push(await c.callTool({ name, arguments: args })); return out; } finally { await c.close(); }
    },
    'test:fetch': async ({ headers, path: p = '' }) => (await fetch(mcp.status().url + p, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...headers }, body: '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' })).status,
    // Counts the frames really stored in a video and its frame rate over the video's own length.
    'test:frames': (file) => new Promise((resolve, reject) => { const p = spawn(media.ffmpegPath(), ['-hide_banner', '-i', path.resolve(file), '-map', '0:v:0', '-f', 'null', '-'], { windowsHide: true }); let err = ''; p.stderr.on('data', (d) => { err = (err + d).slice(-6000); }); p.on('error', reject); p.on('close', () => { const frames = +([...err.matchAll(/frame=\s*(\d+)/g)].pop()?.[1] || 0), t = [...err.matchAll(/time=(\d+):(\d+):([\d.]+)/g)].pop(), secs = t ? +t[1] * 3600 + +t[2] * 60 + +t[3] : 0; resolve({ frames, seconds: secs, fps: secs ? frames / secs : 0 }); }); }),
    'test:write': ({ name, text }) => { const f = path.join(app.getPath('temp'), TESTS, name); fs.writeFileSync(f, text); return allow(f); },
    'test:make': async (args) => { const f = path.join(app.getPath('temp'), TESTS, args.name); await media.run(['-y', ...args.args.map((a) => a.replace('$FIX', FIX)), f]); return f; },
    'test:done': (r) => { fs.writeFileSync(path.join(app.getPath('temp'), TESTS, 'result.json'), JSON.stringify(r, null, 1)); console.log(r.lines.join('\n')); media.killAll(); setTimeout(() => app.exit(r.failed ? 1 : 0), 200); },
    'test:picture': () => path.join(FIX, 'painting.jpg'),
    'test:mouse': async (steps) => { for (const [type, x, y] of steps) { win.webContents.sendInputEvent({ type, x: Math.round(x), y: Math.round(y), button: 'left', clickCount: 1, modifiers: type === 'mouseMove' ? ['leftButtonDown'] : [] }); await new Promise((r) => setTimeout(r, 40)); } },
    // Recording smoothness test: a window whose picture changes on every frame, so any repeated frame in a recording is a drop.
    'test:animwin': async (open = true) => {
      if (!open) { if (global.__animWin && !global.__animWin.isDestroyed()) global.__animWin.destroy(); global.__animWin = null; return true; }
      const w = new BrowserWindow({ width: 960, height: 540, show: true, frame: false, backgroundColor: '#101018', webPreferences: { sandbox: true, contextIsolation: true } }); global.__animWin = w;
      await w.loadURL('data:text/html,' + encodeURIComponent('<body style="margin:0;background:#101018;overflow:hidden"><div id=b style="position:absolute;top:200px;width:120px;height:120px;background:#f5a524"></div><div id=n style="position:absolute;left:20px;top:20px;font:700 60px sans-serif;color:#fff"></div><script>let i=0;(function f(){i++;b.style.left=(i*7%820)+"px";b.style.background="hsl("+(i*11%360)+",80%,55%)";n.textContent=i;requestAnimationFrame(f)})()</script></body>'));
      const h = w.getNativeWindowHandle(); return { hwnd: (h.length >= 8 ? h.readBigUInt64LE(0) : BigInt(h.readUInt32LE(0))).toString() };
    },
    // Frame statistics of a recording: real (changed) frames per second, longest freeze, keyframe spacing, size and colour tags.
    'test:recstats': async (file) => {
      const run = (args) => new Promise((ok) => { const c = spawn(media.ffmpegPath(), args, { windowsHide: true }); let out = '', err = ''; c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { err += d; }); c.on('close', () => ok({ out, err })); });
      const info = (await run(['-hide_banner', '-i', file])).err;
      const v = /Video: (\w+)[^\n]*?, (\w+)(\([^)]*\))?, (\d+)x(\d+)[^\n]*?([\d.]+) fps/.exec(info) || [];
      // A checksum of every decoded frame: a frame equal to the one before is a repeat (the picture changes on every frame).
      const md = (await run(['-hide_banner', '-loglevel', 'error', '-i', file, '-map', '0:v', '-f', 'framemd5', '-'])).out.split('\n').filter((l) => l && l[0] !== '#').map((l) => l.split(',').map((x) => x.trim()));
      const tbm = /#tb 0: (\d+)\/(\d+)/.exec((await run(['-hide_banner', '-loglevel', 'error', '-i', file, '-map', '0:v', '-frames:v', '1', '-f', 'framemd5', '-'])).out) || [0, 1, 1000];
      const pts = md.map((r) => +r[2] * (+tbm[1]) / (+tbm[2])), tb = 1;
      const real = md.map((r, i) => i === 0 || r[5] !== md[i - 1][5]), secs = {}; pts.forEach((t, i) => { const k = Math.floor(t / tb); secs[k] = (secs[k] || 0) + (real[i] ? 1 : 0); });
      const mid = Object.keys(secs).map(Number).sort((a, b) => a - b).slice(1, -1).map((k) => secs[k]);
      let run1 = 0, worst = 0; real.forEach((r) => { run1 = r ? 0 : run1 + 1; worst = Math.max(worst, run1); });
      const keys = (await run(['-hide_banner', '-skip_frame', 'nokey', '-i', file, '-map', '0:v', '-vf', 'showinfo', '-f', 'null', '-'])).err.match(/pts_time:[\d.]+/g) || [];
      const kt = keys.map((x) => +x.slice(9)), gaps = kt.slice(1).map((t, i) => t - kt[i]);
      const fps = +v[6] || 0;
      return { codec: v[1], pix: v[2], color: (v[3] || '').replace(/[()]/g, ''), width: +v[4], height: +v[5], fps, frames: pts.length, realPerSecond: mid.length ? Math.round(mid.reduce((a, b) => a + b, 0) / mid.length) : 0, minRealPerSecond: mid.length ? Math.min(...mid) : 0, longestFreezeMs: fps ? Math.round(worst / fps * 1000) : 0, keyframeGap: gaps.length ? Math.max(...gaps) : null };
    },
    'test:winsize': ({ width, height, maximized } = {}) => { if (maximized) win.maximize(); else if (width && height) { if (win.isMaximized()) win.unmaximize(); win.setContentSize(width, height); } const [w, h] = win.getContentSize(); return { width: w, height: h, maximized: win.isMaximized() }; },
    'test:shot': async (name) => { const f = path.join(app.getPath('temp'), TESTS, name); fs.writeFileSync(f, (await win.webContents.capturePage()).toPNG()); return f; },
  }),
};
function openMedia(project) { const missing = []; for (const m of project.media || []) { if (fs.existsSync(m.path)) allow(m.path); else missing.push(m.id); if (m.proxy && fs.existsSync(m.proxy)) allow(m.proxy); else delete m.proxy; } for (const c of project.clips || []) if (c.lut?.path && /\.cube$/i.test(c.lut.path) && fs.existsSync(c.lut.path)) allow(c.lut.path); return { project, missing }; }
function remember(file, project) { const l = readJson(data('recent.json'), []).filter((r) => r.file !== file); l.unshift({ file, name: project.name, time: Date.now(), width: project.width, height: project.height }); writeJson(data('recent.json'), l.slice(0, 20)); }
for (const [ch, fn] of Object.entries(API)) ipcMain.handle(ch, async (e, v) => {
  if (!e.senderFrame?.url.startsWith('wvs://app/')) throw new Error('Not allowed');
  try { return { ok: await fn(v) }; } catch (x) { return { error: x?.message || String(x) }; }
});

app.whenReady().then(() => {
  // The installed app keeps FFmpeg in its resources; a copy of the source has it in build/bin.
  const packed = [path.join(process.resourcesPath, 'bin', 'ffmpeg.exe'), path.join(ROOT, '..', 'build', 'bin', 'ffmpeg.exe')].find((f) => fs.existsSync(f));
  media.setup({ ffmpeg: packed || 'ffmpeg', dataDir: app.getPath('userData'), models: SELFTEST ? path.join(app.getPath('temp'), 'wvs-selftest', 'models') : undefined });
  loadSettings();
  // `--import-keys=<provider>:<file>` adds API keys from a text file (one per line) to the encrypted key store and quits.
  // Only the number of keys is printed; the keys themselves are never shown or written anywhere else.
  registerWvs();
  const imp = process.argv.find((x) => x.startsWith('--import-keys='));
  if (imp) {
    const [, id, file] = /^--import-keys=([a-z0-9_]+):(.+)$/i.exec(imp) || []; let n = 0;
    try { const p = provider(id), have = new Set(p.keys.map((k) => unseal(k.sealed))); for (const v of fs.readFileSync(file, 'utf8').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))) { if (have.has(v)) continue; p.keys.push({ id: `k${Date.now()}${Math.random().toString(36).slice(2, 7)}`, label: '…' + v.slice(-4), sealed: seal(v) }); have.add(v); n++; } saveSettings(); console.log(`Added ${n} ${id} key(s).`); }
    catch (e) { console.log('Could not import keys: ' + e.message); }
    return app.exit(0);
  }
  if (SETUP_AI) return aiSetup();
  tellAgents();
  protocol.handle('wvs', serve);
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(['media', 'display-capture', 'local-fonts', 'fullscreen'].includes(perm) && wc.getURL().startsWith('wvs://app/')));
  Menu.setApplicationMenu(null);
  win = new BrowserWindow({ width: 1500, height: 900, minWidth: 1100, minHeight: 680, show: !SELFTEST, backgroundColor: '#15121c', title: 'VideoScrive', icon: path.join(ROOT, 'renderer', 'logo.png'), webPreferences: { preload: path.join(ROOT, 'main', 'preload.cjs'), contextIsolation: true, sandbox: true, backgroundThrottling: false, offscreen: false } });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.on('before-input-event', (e, i) => { if (i.type === 'keyDown' && i.key === 'F12') win.webContents.toggleDevTools(); });
  if (SELFTEST) win.webContents.on('console-message', (e) => { if (!/willReadFrequently/.test(e.message) && (e.level === 'error' || e.level === 'warning')) console.log('[page]', e.message); });
  if (SELFTEST) win.showInactive(); // a hidden window does not paint, so playback cannot be tested
  win.on('close', (e) => { if (SELFTEST || win.closing || win.webContents.isCrashed()) return; e.preventDefault(); send('app:closing'); });
  ipcMain.handle('app:close', () => { win.closing = true; win.close(); });
  win.webContents.on('render-process-gone', dropAsked); win.webContents.on('did-start-navigation', (e) => { if (e.isMainFrame && !e.isSameDocument) dropAsked(); }); win.on('closed', dropAsked);
  win.loadURL('wvs://app/renderer/index.html' + (SELFTEST ? '?selftest=' + PART + '&only=' + encodeURIComponent((process.argv.find((a) => a.startsWith('--only=')) || '').slice(7)) : ''));
});
// A .wvs file double-clicked in Explorer arrives as a start argument, or in the running copy as a second start.
const wvsArg = (argv) => (SELFTEST ? null : argv.slice(1).find((x) => /\.wvs$/i.test(x) && fs.existsSync(x)) || null);
let pendingOpen = wvsArg(process.argv);
// The installer registers .wvs files; the installed app also checks at start and registers them for this user if
// missing (icon and double-click), so project files never show as blank pages in Explorer.
function registerWvs() {
  if (!app.isPackaged || SELFTEST || process.platform !== 'win32') return;
  const reg = (args) => new Promise((ok) => { const p = spawn('reg.exe', args, { windowsHide: true }); let out = ''; p.stdout.on('data', (d) => { out += d; }); p.on('error', () => ok(null)); p.on('close', (c) => ok(c === 0 ? out : null)); });
  (async () => {
    const icon = path.join(process.resourcesPath, 'wvs.ico'), exe = process.execPath, K = 'HKCU\\Software\\Classes';
    const cur = await reg(['query', `${K}\\VideoScrive.Project\\DefaultIcon`, '/ve']); if (cur && cur.includes(icon) && (await reg(['query', `${K}\\.wvs`, '/ve']))?.includes('VideoScrive.Project')) return;
    await reg(['add', `${K}\\.wvs`, '/ve', '/d', 'VideoScrive.Project', '/f']);
    await reg(['add', `${K}\\VideoScrive.Project`, '/ve', '/d', 'VideoScrive project', '/f']);
    await reg(['add', `${K}\\VideoScrive.Project\\DefaultIcon`, '/ve', '/d', `"${icon}"`, '/f']);
    await reg(['add', `${K}\\VideoScrive.Project\\shell\\open\\command`, '/ve', '/d', `"${exe}" "%1"`, '/f']);
    spawn('ie4uinit.exe', ['-show'], { windowsHide: true }).on('error', () => {});
  })().catch(() => {});
}
// `VideoScrive.exe --setup-ai`: makes VideoScrive ready for AI apps in one step and quits, for people and AI agents alike.
// It switches AI access (MCP) on, installs the VideoScrive skill for Claude and other agents, and prints (and saves in
// ai-setup.json in the app data folder) the exact settings each AI app needs. The access token is never printed:
// AI apps start the bridge below, which reads it from this PC.
function enableAI() { settings.mcp = true; saveSettings(); if (readJson(mcpFile(), {}).off) fs.rmSync(mcpFile(), { force: true }); let skill = {}; try { skill = skillHandlers({ ROOT, whereNote })['skill:install'](); } catch (e) { skill = { error: e.message }; } return skill; }
// Puts VideoScrive into the settings of the AI apps on this PC. Only when the user asked for it.
async function connectAll() { return connectApps({ ...bridge(), home: app.getPath('home'), roaming: app.getPath('appData'), local: process.env.LOCALAPPDATA || path.join(app.getPath('home'), 'AppData', 'Local') }); }
// ai-setup.json: where VideoScrive is and what each AI app needs. No password inside.
function writeSetup(extra) {
  const c = connectInfo(bridge().command, bridge().args), file = data('ai-setup.json');
  const out = { ok: true, version: app.getVersion(), program: process.execPath, open: `Start-Process "${process.execPath}"`, aiAccess: settings.mcp ? 'on' : 'off', ...extra, connect: c,
    next: ['Add the server to your AI app (Claude Code: run connect.claudeCode; Claude Desktop, Cursor, Gemini CLI: put connect.mcpServers in their MCP config; VS Code: connect.vscode; Codex: connect.codex), or run this again with --setup-ai --connect to do it for every AI app on this PC.', 'Restart the AI app, then ask it to call get_project. VideoScrive opens by itself when the AI app needs it.'] };
  try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(out, null, 2)); out.savedTo = file; } catch {}
  return out;
}
async function aiSetup() {
  let skill; if (LOCKED) skill = enableAI(); else skill = { note: 'VideoScrive is open, so the open copy switched AI access on and installed the skill.' };
  const connected = process.argv.includes('--connect') ? await connectAll() : undefined; if (connected && LOCKED) { settings.aiConnected = process.execPath; saveSettings(); }
  const out = writeSetup({ aiAccess: 'on', skill, ...(connected && { connected }) });
  try { process.stdout.write(JSON.stringify(out, null, 2) + '\n'); } catch {}
  setTimeout(() => app.exit(0), 300);
}
// At every start of the installed app: keep the notes AI agents read up to date with where this copy is. If the user
// connected their AI apps before and VideoScrive has moved since (for example, now installed), point them here.
function tellAgents() {
  if (!app.isPackaged || SELFTEST) return; writeSetup(); skillHandlers({ ROOT, whereNote })['skill:where']();
  if (!settings.mcp && !fs.existsSync(mcpFile())) fs.writeFileSync(mcpFile(), '{"off":true}');
  // "Start-Process VideoScrive" and Win+R work from anywhere.
  const K = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\App Paths\\VideoScrive.exe'; spawn('reg.exe', ['add', K, '/ve', '/d', process.execPath, '/f'], { windowsHide: true, stdio: 'ignore' }).on('error', () => {});
  if (settings.aiConnected && settings.aiConnected !== process.execPath) connectAll().then(() => { settings.aiConnected = process.execPath; saveSettings(); }, () => {});
}
app.on('second-instance', (e, argv) => { if (argv.includes('--setup-ai')) { enableAI(); if (argv.includes('--connect')) { settings.aiConnected = process.execPath; saveSettings(); } if (!mcp.status()) mcpStart().catch(() => {}); return; } });
app.on('second-instance', (e, argv) => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); const f = wvsArg(argv); if (f) send('app:open', path.resolve(f)); } });
app.on('window-all-closed', () => { media.killAll(); app.quit(); });
