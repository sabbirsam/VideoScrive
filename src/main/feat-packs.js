// Effect packs (.vspack): a zip with pack.json and folders of effects, filters, titles, stickers, scenes, transitions, LUTs, fonts and sounds.
// Import unpacks into the user's content folder under packs\<name>; export zips the user's own content (or items made in the app).
import fs from 'node:fs';
import path from 'node:path';
import { readZip, writeZip } from './zip.js';
import { parseEffect, parseFilter, parseTitle, parseScene, parseTransition } from './content.js';

// Folder in a pack -> file endings it may hold.
export const KINDS = {
  effects: /\.json$/i, filters: /\.json$/i, titles: /\.json$/i, scenes: /\.json$/i, stickers: /\.(png|webp|gif|svg|jpe?g)$/i, lottie: /\.json$/i,
  transitions: /\.glsl$/i, luts: /\.cube$/i, fonts: /\.(ttf|otf|woff2?|pb|txt)$/i, sound_effects: /\.(wav|mp3|ogg|flac|m4a)$/i, music: /\.(wav|mp3|ogg|flac|m4a)$/i, audio_ir: /\.wav$/i,
};
const slug = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'pack';

// Checks one file of a pack. Returns the clean relative path or null.
export function safeEntry(name) {
  const parts = String(name).replace(/\\/g, '/').split('/').filter(Boolean);
  if (!parts.length || parts.some((p) => p === '..' || p === '.' || /[:*?"<>|]/.test(p))) return null;
  if (parts.length === 1) return /^(pack\.json|readme\.(md|txt)|license(\.txt|\.md)?|preview\.(png|jpe?g|webp))$/i.test(parts[0]) ? parts[0] : null;
  const re = KINDS[parts[0].toLowerCase()]; return re && re.test(parts.at(-1)) ? parts.join('/') : null;
}
// Content checks for files whose format VideoScrive reads itself.
function valid(rel, data) {
  const kind = rel.split('/')[0].toLowerCase(), text = () => data.toString('utf8');
  try {
    if (kind === 'effects') return !!parseEffect(JSON.parse(text()), rel);
    if (kind === 'filters') return !!parseFilter(JSON.parse(text()), rel);
    if (kind === 'titles') return !!parseTitle(JSON.parse(text()), rel);
    if (kind === 'scenes') return !!parseScene(JSON.parse(text()), rel);
    if (kind === 'lottie') { const j = JSON.parse(text()); return !!(j.layers && j.fr && j.w && j.h); }
    if (kind === 'transitions') return !!parseTransition(text(), rel);
  } catch { return false; }
  return true;
}

// Free asset packs from elsewhere (LUT packs, sound bundles, sticker sets, fonts, Lottie or gl-transitions downloads) rarely use our folders.
// A file outside the known folders is sorted by its type; its own sub-folder name is kept as the library group.
export function sortLoose(name, data) {
  const parts = String(name).replace(/\\/g, '/').split('/').filter(Boolean); if (!parts.length || parts.some((p) => p === '..' || p === '.' || /[:*?"<>|]/.test(p))) return null;
  const file = parts.at(-1), group = parts.length > 1 ? parts.at(-2) : 'Imported', ext = (file.split('.').pop() || '').toLowerCase(), at = (k) => `${k}/${group}/${file}`;
  if (/^__macosx$/i.test(parts[0]) || file.startsWith('._')) return null;
  if (ext === 'cube') return at('luts');
  if (['png', 'webp', 'svg', 'gif'].includes(ext)) return at('stickers');
  if (['ttf', 'otf', 'woff', 'woff2'].includes(ext)) return at('fonts');
  if (['wav', 'mp3', 'ogg', 'flac', 'm4a'].includes(ext)) return at(data.length > 1.5e6 ? 'music' : 'sound_effects');
  if (ext === 'glsl') return at('transitions');
  if (ext === 'json') { try { const j = JSON.parse(data.toString('utf8')); if (j.layers && j.fr && j.w && j.h) return at('lottie'); if (typeof j.glsl === 'string') return at('effects'); if (j.props) return at('filters'); if (typeof j.html === 'string') return at('scenes'); } catch {} }
  return null;
}
export function inspectPack(buf) {
  const files = readZip(buf), ok = [], skipped = [];
  for (const f of files) { const rel = safeEntry(f.name) || sortLoose(f.name, f.data); if (rel && valid(rel, f.data)) ok.push({ rel, data: f.data }); else skipped.push(f.name); }
  let manifest = {}; const m = ok.find((x) => x.rel.toLowerCase() === 'pack.json'); if (m) { try { manifest = JSON.parse(m.data.toString('utf8')); } catch {} }
  const counts = {}; for (const x of ok) { const k = x.rel.includes('/') ? x.rel.split('/')[0].toLowerCase() : null; if (k) counts[k] = (counts[k] || 0) + 1; }
  return { manifest, ok, skipped, counts };
}

export function handlers({ data, contentRoots, win }) {
  const packsDir = () => path.join(data('content'), 'packs');
  const own = () => data('content');
  const install = (file) => {
    const st = fs.statSync(file); if (st.size > 1.2e9) throw new Error('The pack is larger than 1.2 GB');
    const { manifest, ok, skipped, counts } = inspectPack(fs.readFileSync(file));
    if (!Object.keys(counts).length) throw new Error('This pack has nothing VideoScrive can use. See docs/EFFECT-PACKS.md for the layout.');
    const name = String(manifest.name || path.basename(file).replace(/\.[^.]+$/, '')).slice(0, 80), dir = path.join(packsDir(), slug(name));
    fs.rmSync(dir, { recursive: true, force: true });
    for (const x of ok) { const to = path.join(dir, ...x.rel.split('/')); if (!to.startsWith(dir + path.sep)) continue; fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, x.data); }
    if (!ok.some((x) => x.rel.toLowerCase() === 'pack.json')) fs.writeFileSync(path.join(dir, 'pack.json'), JSON.stringify({ format: 'videoscrive-pack', version: 1, name }, null, 2));
    return { name, folder: dir, counts, skipped: skipped.slice(0, 50), skippedCount: skipped.length };
  };
  // Files the user may export: everything in their own content folder except installed packs (unless asked).
  const collect = (kinds, withPacks) => {
    const out = [], root = own(), add = (base, prefix = '') => {
      for (const k of Object.keys(KINDS)) {
        if (kinds && !kinds.includes(k)) continue; const d = path.join(base, k); if (!fs.existsSync(d)) continue;
        const walk = (p, rel) => { for (const e of fs.readdirSync(p, { withFileTypes: true })) { const f = path.join(p, e.name), r = rel + '/' + e.name; if (e.isDirectory()) walk(f, r); else if (KINDS[k].test(e.name) && fs.statSync(f).size < 2e8) out.push({ rel: prefix + k + r, file: f }); } };
        walk(d, '');
      }
    };
    add(root);
    if (withPacks && fs.existsSync(packsDir())) for (const p of fs.readdirSync(packsDir())) add(path.join(packsDir(), p));
    return out;
  };
  return {
    'pack:import': async ({ file } = {}) => {
      if (!file) { const { dialog } = await import('electron'); const r = await dialog.showOpenDialog(win(), { title: 'Import an effect pack', properties: ['openFile'], filters: [{ name: 'VideoScrive pack', extensions: ['vspack', 'zip'] }] }); file = r.filePaths[0]; if (!file) return null; }
      if (!path.isAbsolute(file) || !fs.existsSync(file)) throw new Error('Give the full path of a .vspack or .zip file');
      return install(file);
    },
    'pack:list': () => {
      const d = packsDir(); if (!fs.existsSync(d)) return { packs: [], folder: own() };
      return { folder: own(), packs: fs.readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => { let m = {}; try { m = JSON.parse(fs.readFileSync(path.join(d, e.name, 'pack.json'), 'utf8')); } catch {} return { id: e.name, name: m.name || e.name, author: m.author || '', version: m.version || '', license: m.license || '', description: m.description || '' }; }) };
    },
    'pack:remove': ({ id }) => { const dir = path.join(packsDir(), slug(id)); if (!fs.existsSync(dir)) throw new Error('No pack called ' + id); fs.rmSync(dir, { recursive: true, force: true }); return { removed: id }; },
    // Writes one item made in the app (by hand or by AI) into the user's content folder.
    'pack:save_item': ({ kind, name, json }) => {
      const k = { effect: 'effects', filter: 'filters', title: 'titles', scene: 'scenes' }[kind]; if (!k) throw new Error('kind is effect, filter, title or scene');
      const text = JSON.stringify({ ...json, name }, null, 2); if (!valid(k + '/x.json', Buffer.from(text))) throw new Error(`This ${kind} is not valid. See docs/EFFECT-PACKS.md.`);
      const dir = path.join(own(), k); fs.mkdirSync(dir, { recursive: true }); const file = path.join(dir, slug(name) + '.json'); fs.writeFileSync(file, text); return { saved: file };
    },
    'pack:export': async ({ file, name = 'My VideoScrive pack', author = '', license = 'CC-BY-4.0', description = '', kinds, includePacks = false, items = [] } = {}) => {
      const files = collect(kinds, includePacks).map((x) => ({ name: x.rel, data: fs.readFileSync(x.file) }));
      for (const it of items) { const rel = safeEntry(it.path); if (rel && valid(rel, Buffer.from(it.text))) files.push({ name: rel, data: Buffer.from(it.text) }); }
      if (!files.length) throw new Error('Nothing to export yet: make or import effects, filters, titles, stickers or sounds first');
      const manifest = { format: 'videoscrive-pack', version: 1, name, author, license, description, made: new Date().toISOString().slice(0, 10), counts: {} };
      for (const f of files) { const k = f.name.split('/')[0]; manifest.counts[k] = (manifest.counts[k] || 0) + 1; }
      files.unshift({ name: 'pack.json', data: Buffer.from(JSON.stringify(manifest, null, 2)) });
      if (!file) { const { dialog } = await import('electron'); const r = await dialog.showSaveDialog(win(), { title: 'Export an effect pack', defaultPath: slug(name) + '.vspack', filters: [{ name: 'VideoScrive pack', extensions: ['vspack'] }] }); file = r.filePath; if (!file) return null; }
      if (!path.isAbsolute(file)) throw new Error('Give a full path to save the pack');
      fs.writeFileSync(file, writeZip(files)); return { file, counts: manifest.counts, files: files.length };
    },
    // Deletes one item the user made (only inside their own effects, filters, titles or scenes folders).
    'pack:delete_item': ({ file }) => {
      const f = path.resolve(String(file || '')), ok = ['effects', 'filters', 'titles', 'scenes'].some((k) => f.startsWith(path.join(own(), k) + path.sep));
      if (!ok || !/\.json$/i.test(f)) throw new Error('Only items you made can be deleted here'); fs.rmSync(f, { force: true }); return { deleted: f };
    },
    // Saves a transition, sticker or sound made in the app (by hand or AI). The source (SVG or sound recipe) is kept
    // under sources\ so the exact item can be shown to an AI again and changed.
    'pack:save_file': ({ kind, name, text, bytes, source }) => {
      const base = String(name || '').trim(); if (!base) throw new Error('Give a name'); const file = base.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 60) || 'item';
      const put = (rel, data) => { const f = path.join(own(), ...rel.split('/')); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data); return f; };
      if (kind === 'transition') {
        let glsl = String(text || ''); if (!/\/\/\s*License\s*:/i.test(glsl)) glsl = `// Author: ${base} (made in VideoScrive)\n// License: MIT\n` + glsl;
        if (!parseTransition(glsl, file + '.glsl')) throw new Error('A transition needs vec4 transition(vec2 uv) using getFromColor/getToColor/progress, and no extra textures');
        return { saved: put(`transitions/My transitions/${file}.glsl`, glsl), id: 'gl_' + file };
      }
      if (kind === 'sticker') { if (!bytes?.length) throw new Error('No picture'); const f = put(`stickers/My stickers/${file}.png`, Buffer.from(bytes)); if (source) put(`sources/stickers/${file}.svg`, String(source)); return { saved: f, id: 'img_' + file }; }
      if (kind === 'lottie') { const j = JSON.parse(String(text || '{}')); if (!(j.layers && j.fr && j.w && j.h)) throw new Error('Not a Lottie animation (needs layers, fr, w, h)'); return { saved: put(`lottie/My stickers/${file}.json`, JSON.stringify(j)), id: 'lottie_' + file }; }
      if (kind === 'sound') { if (!bytes?.length || bytes.length > 12e6) throw new Error('The sound is empty or longer than 30 seconds'); const f = put(`sound_effects/My sounds/${file}.wav`, Buffer.from(bytes)); if (source) put(`sources/sounds/${file}.json`, JSON.stringify(source, null, 2)); return { saved: f, id: 'sfx_' + file }; }
      throw new Error('kind is transition, sticker, lottie or sound');
    },
    'pack:source': ({ kind, file }) => { const f = path.join(own(), 'sources', kind === 'sound' ? 'sounds' : 'stickers', String(file).replace(/[^a-z0-9_]/gi, '') + (kind === 'sound' ? '.json' : '.svg')); return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null; },
    'pack:roots': () => contentRoots(),
  };
}
