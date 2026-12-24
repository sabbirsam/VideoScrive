import { app, BrowserWindow, protocol, ipcMain, dialog, shell, safeStorage, session, desktopCapturer, Menu } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import * as media from './media.js';
import * as ai from './ai.js';
import * as stock from './stock.js';
import { voices, speak } from './speak.js';
import * as mcp from './mcp.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SELFTEST = process.argv.includes('--selftest'), PART = /^--part=(\d\/\d)$/.exec(process.argv.find((a) => a.startsWith('--part=')) || '')?.[1] || '1/1', TESTS = 'wvs-selftest' + (PART === '1/1' ? '' : '-' + PART[0]);
const FIX = path.resolve(process.argv.find((a) => a.startsWith('--fixtures='))?.slice(11) || path.join(ROOT, '..', 'tests', 'fixtures'));
if (SELFTEST) { app.commandLine.appendSwitch('use-file-for-fake-video-capture', path.join(FIX, 'camera.mjpeg')); app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion'); app.commandLine.appendSwitch('use-fake-device-for-media-stream'); app.commandLine.appendSwitch('use-file-for-fake-audio-capture', path.join(FIX, 'say.wav')); const d = path.join(app.getPath('temp'), TESTS); fs.mkdirSync(d, { recursive: true }); app.setPath('userData', d); }
protocol.registerSchemesAsPrivileged([{ scheme: 'wvs', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);
if (!SELFTEST && !app.requestSingleInstanceLock()) app.quit();

let win;
const data = (...p) => path.join(app.getPath('userData'), ...p);
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
// Write to a side file first so a crash can never leave a half-written project.
const writeJson = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + '.tmp', JSON.stringify(v)); fs.renameSync(f + '.tmp', f); };
const allowed = new Set(); // media files the page may read
const allow = (f) => { allowed.add(path.resolve(f)); return f; };
const send = (ch, v) => { if (win && !win.isDestroyed()) win.webContents.send(ch, v); };

const MIME = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', wasm: 'application/wasm', cube: 'text/plain', css: 'text/css', svg: 'image/svg+xml', mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/mp4', webm: 'video/webm', mkv: 'video/x-matroska', mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', flac: 'audio/flac', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', bmp: 'image/bmp', avif: 'image/avif' };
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
const DEFAULTS = { active: 'anthropic', mode: 'round_robin', crossProvider: false, providers: [], stock: {}, speechLanguage: 'auto', mcp: false };
let settings;
const loadSettings = () => { settings = { ...DEFAULTS, ...readJson(data('settings.json'), {}) }; for (const [id, p] of Object.entries(ai.PRESETS)) if (!settings.providers.some((x) => x.id === id)) settings.providers.push({ id, model: p.model || '', keys: [] }); };
const saveSettings = () => writeJson(data('settings.json'), settings);
const seal = (v) => { if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows key encryption is not available, so the key was not saved'); return safeStorage.encryptString(v).toString('base64'); };
const unseal = (v) => { try { return safeStorage.decryptString(Buffer.from(v, 'base64')); } catch { return ''; } };
const full = (p) => ({ ...ai.PRESETS[p.id], ...p, name: p.name || ai.PRESETS[p.id]?.name || p.id, baseURL: p.baseURL || ai.PRESETS[p.id]?.baseURL });
const withKeys = (p) => ({ ...full(p), keys: p.keys.filter((k) => !k.off).map((k) => ({ id: k.id, label: k.label, value: unseal(k.sealed) })).filter((k) => k.value) });
const publicSettings = () => ({ ...settings, stock: Object.fromEntries(Object.keys(settings.stock).map((k) => [k, true])), providers: settings.providers.map((p) => ({ ...full(p), keys: p.keys.map(({ sealed, ...k }) => ({ ...k, status: ai.keyStatus(k.id) })) })) });
const provider = (id) => { const p = settings.providers.find((x) => x.id === id); if (!p) throw new Error('Unknown provider'); return p; };

const runs = new Map(), jobs = new Map();
// ---- Other AI apps. Each call goes to the editor window and comes back as mcp:result.
const mcpFile = () => data('mcp.json'), asked = new Map(); let askId = 1;
const askPage = (name, args) => new Promise((ok, no) => { if (!win || win.isDestroyed()) return no(new Error('VideoScrive is closing')); const id = askId++; asked.set(id, { ok, no }); send('mcp:call', { id, name, args }); });
const dropAsked = () => { for (const a of asked.values()) a.no(new Error('The editor window was closed or reloaded')); asked.clear(); };
const mcpStart = () => mcp.startServer({ file: mcpFile(), version: app.getVersion(), call: askPage });
const mcpStatus = () => ({ on: !!mcp.status(), ...mcp.status(), command: process.execPath, args: [path.join(ROOT, 'main', 'mcp-bridge.cjs'), mcpFile()] });
const API = {
  'app:info': async () => ({ version: app.getVersion(), selftest: SELFTEST, nvenc: await media.hasNvenc(), videos: app.getPath('videos') }),
  'settings:get': () => publicSettings(),
  'mcp:tools': (o) => { mcp.setTools(o); if (settings.mcp) return mcpStart().then(() => true, (e) => { console.error('MCP: ' + e.message); return false; }); },
  'mcp:status': mcpStatus,
  'mcp:set': async (on) => { if (on) await mcpStart(); else await mcp.stopServer(mcpFile()); settings.mcp = !!on; saveSettings(); return mcpStatus(); },
  'mcp:result': ({ id, ok, error }) => { const a = asked.get(id); asked.delete(id); if (error) a?.no(new Error(error)); else a?.ok(ok); },
  'settings:set': (v) => { for (const k of ['active', 'mode', 'crossProvider', 'speechLanguage']) if (v[k] !== undefined) settings[k] = v[k]; saveSettings(); return publicSettings(); },
  'provider:set': ({ id, ...v }) => { const p = provider(id); for (const k of ['model', 'baseURL', 'name']) if (v[k] !== undefined) p[k] = String(v[k]).trim(); if (p.baseURL && !/^https?:\/\//.test(p.baseURL)) { p.baseURL = ''; throw new Error('The address must start with http:// or https://'); } saveSettings(); return publicSettings(); },
  'key:add': ({ id, text }) => { const p = provider(id); for (const v of text.split(/[\s,;]+/).filter(Boolean)) p.keys.push({ id: `k${Date.now()}${Math.random().toString(36).slice(2, 7)}`, label: '…' + v.slice(-4), sealed: seal(v) }); saveSettings(); return publicSettings(); },
  'key:remove': ({ id, keyId }) => { const p = provider(id); p.keys = p.keys.filter((k) => k.id !== keyId); saveSettings(); return publicSettings(); },
  'key:toggle': ({ id, keyId }) => { const k = provider(id).keys.find((x) => x.id === keyId); if (k) { k.off = !k.off; ai.resetKey(k.id); } saveSettings(); return publicSettings(); },
  'stock:key': ({ source, text }) => { if (!stock.SOURCES[source]?.key) throw new Error('Unknown source'); if (text.trim()) settings.stock[source] = seal(text.trim()); else delete settings.stock[source]; saveSettings(); return publicSettings(); },
  'stock:search': (o) => stock.search(o, settings.stock[o.source] && unseal(settings.stock[o.source])),
  'stock:get': async (id) => { const { file, credit } = await stock.download(id, media.dir(), (x) => send('job', { kind: 'Downloading', x })), m = await media.probe(file); allow(file); return { ...m, credit }; },
  'speech:voices': () => voices(),
  'speech:speak': async (o) => { const m = await media.probe(await speak(o, media.dir())); allow(m.path); return m; },
  'raw:open': (o) => media.openRaw(o),
  'media:sequence': async ({ file, fps }) => { const m = await media.probe(await media.importSequence(file, fps)); allow(m.path); return m; },
  'text:open': async ({ name, extensions, asFile }) => { const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name, extensions }] }), f = r.filePaths[0]; if (!f) return null; if (fs.statSync(f).size > 5e7) throw new Error('That file is too large'); if (asFile) { const to = path.join(media.dir(), `${Date.now()}-${path.basename(f)}`); fs.copyFileSync(f, to); return { file: allow(to), name: path.basename(f) }; } return { file: f, name: path.basename(f), text: fs.readFileSync(f, 'utf8') }; },
  'text:save': async ({ name, ext, text }) => { const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('documents'), `${name}.${ext}`), filters: [{ name: ext.toUpperCase(), extensions: [ext] }] }); if (!r.filePath) return null; fs.writeFileSync(r.filePath, text, 'utf8'); return r.filePath; },
  'ai:models': (id) => ai.listModels(withKeys(provider(id))),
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
  'media:probe': async (f) => { const m = await media.probe(f); allow(m.path); return m; },
  'media:thumb': ({ file, t, h }) => media.thumb(file, t, h),
  'media:wave': (f) => media.waveform(f),
  'media:silences': ({ file, ...o }) => media.silences(file, o),
  'media:scenes': ({ file, ...o }) => media.scenes(file, o),
  'media:loudness': ({ file, ...o }) => media.loudness(file, o),
  'media:beats': ({ file, ...o }) => media.beats(file, o),
  'media:transcribe': ({ file, ...o }) => media.transcribe(file, o, (x) => send('job', { kind: 'Listening', x })),
  'media:process': async ({ kind, file, ...o }) => { const m = await media.probe(await media.processMedia(kind, file, o, (x) => send('job', { kind, x }))); allow(m.path); return m; },
  'media:sound': async (o) => allow(await media.soundFile(o)),
  'media:temp': (ext) => path.join(media.dir(), `preview-${Date.now()}.${ext === 'mp4' ? 'mp4' : 'bin'}`),
  'media:record': async ({ bytes, ext }) => allow(media.saveRecording(bytes, ext)),
  'media:fix': async (f) => { if (!allowed.has(path.resolve(f))) throw new Error('Not allowed'); const m = await media.fixRecording(f); allow(m.path); return m; },
  'whisper:status': () => ({ models: media.WHISPER, ready: media.whisperReady() }),
  'whisper:download': (size) => { if (!jobs.has(size)) jobs.set(size, media.whisperDownload(size, (x) => send('job', { kind: 'Downloading speech model', x })).finally(() => jobs.delete(size))); return jobs.get(size); },
  'screen:sources': async () => (await desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 240, height: 135 } })).map((s) => ({ id: s.id, name: s.name, thumb: s.thumbnail.toDataURL() })),
  'dec:open': (o) => media.openDecoder(o), 'dec:read': (id) => media.readFrame(id), 'dec:close': (id) => media.closeDecoder(id),
  'enc:open': (o) => media.openEncoder(o), 'enc:write': ({ id, bytes }) => media.writeFrame(id, bytes), 'enc:close': ({ id, cancel }) => media.closeEncoder(id, cancel),
  'export:audio': ({ project, duration, out, format }) => media.renderAudio(project, duration, out, format),
  ...(SELFTEST && {
    // Talks to the editor the way a real AI app does: through the bridge program, and straight over HTTP.
    'test:mcp': async ({ calls, http: direct }) => {
      const { Client } = await import('@modelcontextprotocol/sdk/client/index.js'), s = mcpStatus(), c = new Client({ name: 'test', version: '1' }); let t;
      if (direct) { const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js'); t = new StreamableHTTPClientTransport(new URL(s.url), { requestInit: { headers: { authorization: 'Bearer ' + s.token } } }); }
      else { const { StdioClientTransport, getDefaultEnvironment } = await import('@modelcontextprotocol/sdk/client/stdio.js'); t = new StdioClientTransport({ command: s.command, args: s.args, env: { ...getDefaultEnvironment(), ELECTRON_RUN_AS_NODE: '1' } }); }
      await c.connect(t); try { const out = [(await c.listTools()).tools, c.getInstructions()]; for (const [name, args] of calls) out.push(await c.callTool({ name, arguments: args })); return out; } finally { await c.close(); }
    },
    'test:fetch': async ({ headers, path: p = '' }) => (await fetch(mcp.status().url + p, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...headers }, body: '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' })).status,
    'test:write': ({ name, text }) => { const f = path.join(app.getPath('temp'), TESTS, name); fs.writeFileSync(f, text); return allow(f); },
    'test:make': async (args) => { const f = path.join(app.getPath('temp'), TESTS, args.name); await media.run(['-y', ...args.args.map((a) => a.replace('$FIX', FIX)), f]); return f; },
    'test:done': (r) => { fs.writeFileSync(path.join(app.getPath('temp'), TESTS, 'result.json'), JSON.stringify(r, null, 1)); console.log(r.lines.join('\n')); media.killAll(); setTimeout(() => app.exit(r.failed ? 1 : 0), 200); },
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
  protocol.handle('wvs', serve);
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(['media', 'display-capture', 'local-fonts', 'fullscreen'].includes(perm) && wc.getURL().startsWith('wvs://app/')));
  Menu.setApplicationMenu(null);
  win = new BrowserWindow({ width: 1500, height: 900, minWidth: 1100, minHeight: 680, show: !SELFTEST, backgroundColor: '#15121c', title: 'VideoScrive', webPreferences: { preload: path.join(ROOT, 'main', 'preload.cjs'), contextIsolation: true, sandbox: true, backgroundThrottling: false, offscreen: false } });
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
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.on('window-all-closed', () => { media.killAll(); app.quit(); });
