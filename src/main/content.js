// Content packs: transitions, fonts, LUTs, reverb rooms, sounds, music, stickers, effects, filters, titles and motion scenes kept in "content" folders.
// Three places are read, later ones win: the installed app's resources, the user's own folder, and the source copy.
// Nothing here runs code from a pack: packs only hold shaders, fonts, pictures, sound and JSON.
import fs from 'node:fs';
import path from 'node:path';

const SKIP = new Set(['.git', 'node_modules', '.github']);
const LIMIT = 20000; // files looked at per kind, so a huge folder cannot stall the app
function walk(dir, test, out = [], depth = 0) {
  let list; try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const d of list) {
    if (out.length >= LIMIT) break;
    const f = path.join(dir, d.name);
    if (d.isDirectory()) { if (!SKIP.has(d.name) && depth < 8) walk(f, test, out, depth + 1); } else if (test(d.name, f)) out.push(f);
  }
  return out;
}
const nice = (s) => s.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/\s+/g, ' ').trim().replace(/^./, (c) => c.toUpperCase());
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
const ext = (re) => (n) => re.test(n);

// gl-transitions files: "// License: MIT", "// Author: x", uniforms with "// = default".
export function parseTransition(text, file) {
  const license = /\/\/\s*License\s*:\s*(.+)/i.exec(text)?.[1].trim() || '', author = /\/\/\s*Author\s*:\s*(.+)/i.exec(text)?.[1].trim() || '';
  if (!/\b(MIT|BSD|Apache|CC0|public domain)\b/i.test(license)) return null;
  if (!/vec4\s+transition\s*\(/.test(text) || /sampler2D|texture2D|\btexture\s*\(/.test(text)) return null; // extra pictures are not supported
  const tags = (/\/\/\s*Tags?\s*:\s*(.+)/i.exec(text)?.[1] || '').split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);
  const name = nice(path.basename(file));
  return { id: 'gl_' + slug(path.basename(file, '.glsl')), name, glsl: text, license, author, tags, category: (/\/\/\s*Category\s*:\s*(.+)/i.exec(text)?.[1] || '').trim().slice(0, 30), file };
}

// Google Fonts folders carry METADATA.pb with the family name and one block per file.
function fontsIn(root) {
  const out = [];
  for (const meta of walk(root, (n) => n === 'METADATA.pb')) {
    const t = fs.readFileSync(meta, 'utf8'), family = /^name:\s*"([^"]+)"/m.exec(t)?.[1]; if (!family) continue;
    const dir = path.dirname(meta), license = /^license:\s*"([^"]+)"/m.exec(t)?.[1] || 'OFL';
    for (const b of t.matchAll(/fonts\s*\{([^}]*)\}/g)) {
      const file = /filename:\s*"([^"]+)"/.exec(b[1])?.[1]; if (!file || !fs.existsSync(path.join(dir, file))) continue;
      const style = /style:\s*"([^"]+)"/.exec(b[1])?.[1] || 'normal', weight = /\[.*wght.*\]/.test(file) ? '100 900' : (/weight:\s*(\d+)/.exec(b[1])?.[1] || '400');
      out.push({ family, file: path.join(dir, file), style, weight, license });
    }
  }
  // Loose font files without metadata use their file name as the family.
  for (const f of walk(root, ext(/\.(ttf|otf|woff2?)$/i))) if (!out.some((x) => x.file === f) && !fs.existsSync(path.join(path.dirname(f), 'METADATA.pb'))) out.push({ family: nice(path.basename(f)).replace(/\s*(Regular|Bold|Italic|Light|Medium)$/i, ''), file: f, style: /italic/i.test(f) ? 'italic' : 'normal', weight: /bold/i.test(f) ? '700' : '400', license: 'see folder' });
  return out;
}

const fileItem = (kind) => (f) => ({ id: kind + '_' + slug(path.basename(f).replace(/\.[^.]+$/, '')), name: nice(path.basename(f)), file: f, folder: nice(path.basename(path.dirname(f))) });

// JSON items made by people or AI. Each is checked and trimmed to the fields VideoScrive understands; nothing in them runs as program code
// except effect shaders (run on the graphics card, with no access to files or the network) and scene scripts (run in the sandboxed scene window).
function jsonIn(dir, parse) { return walk(dir, (n, f) => /\.json$/i.test(n) && fs.statSync(f).size < 600e3).map((f) => { try { const x = parse(JSON.parse(fs.readFileSync(f, 'utf8')), f); return x && { ...x, file: f }; } catch { return null; } }).filter(Boolean); }
const num = (v, d) => (Number.isFinite(+v) ? +v : d);
const KEY = /^[a-z][a-z0-9_]{0,30}$/i;
export function parseEffect(j, f) {
  if (!j || typeof j.glsl !== 'string' || !/vec4\s+fx\s*\(\s*vec2/.test(j.glsl) || /#\s*(include|extension|version)/.test(j.glsl) || j.glsl.length > 60000) return null;
  const name = String(j.name || nice(path.basename(f))).slice(0, 60), params = (Array.isArray(j.params) ? j.params : []).slice(0, 16).map((p) => (Array.isArray(p) ? { key: p[0], label: p[1], min: p[2], max: p[3], def: p[4] } : p)).filter((p) => p && KEY.test(p.key)).map((p) => ({ key: p.key, label: String(p.label || p.key).slice(0, 40), min: num(p.min, 0), max: num(p.max, 1), def: num(p.def ?? p.default, 0) }));
  return { id: 'my_' + slug(j.id || name), name, cat: String(j.category || j.cat || 'My effects').slice(0, 30), params, glsl: j.glsl, author: String(j.author || '').slice(0, 80), license: String(j.license || '').slice(0, 40) };
}
export const LOOK_KEYS = ['exposure', 'contrast', 'saturation', 'vibrance', 'temperature', 'tint', 'hue', 'highlights', 'shadows', 'sharpen', 'vignette', 'brightness', 'whites', 'blacks'];
export function parseFilter(j, f) {
  if (!j || typeof j !== 'object') return null; const props = {};
  for (const k of LOOK_KEYS) if (j.props?.[k] != null) props[k] = Math.max(k === 'hue' ? -180 : k === 'sharpen' || k === 'vignette' ? 0 : -1, Math.min(k === 'hue' ? 180 : 1, num(j.props[k], 0)));
  if (!Object.keys(props).length) return null; const name = String(j.name || nice(path.basename(f))).slice(0, 60);
  return { id: 'my_' + slug(j.id || name), name, category: String(j.category || 'My filters').slice(0, 30), props };
}
const TITLE_KEYS = { font: 's', size: 'n', color: 's', bold: 'b', italic: 'b', align: 's', stroke: 's', strokeWidth: 'n', shadow: 'n', background: 's', padding: 'n', radius: 'n', depth: 'n', depthColor: 's', letterSpacing: 'n', lineHeight: 'n', highlight: 's', animIn: 's', animOut: 's', animDuration: 'n' };
export function parseTitle(j, f) {
  if (!j || typeof j !== 'object') return null; const style = {}, src = j.style || j;
  for (const [k, t] of Object.entries(TITLE_KEYS)) if (src[k] != null) style[k] = t === 'n' ? num(src[k], 0) : t === 'b' ? !!src[k] : String(src[k]).slice(0, 60);
  const name = String(j.name || nice(path.basename(f))).slice(0, 60); return { id: 'my_' + slug(j.id || name), name, category: String(j.category || 'My titles').slice(0, 30), style, sample: String(j.sample || name).slice(0, 40) };
}
export function parseScene(j, f) {
  if (!j || typeof j.html !== 'string') return null; const name = String(j.name || nice(path.basename(f))).slice(0, 60);
  return { id: 'my_' + slug(j.id || name), name, about: String(j.about || '').slice(0, 200), html: j.html, css: String(j.css || ''), js: String(j.js || ''), vars: j.vars && typeof j.vars === 'object' ? j.vars : {}, duration: Math.max(0.5, Math.min(60, num(j.duration, 5))), transparent: !!j.transparent };
}

export function scan(roots) {
  const by = { transitions: new Map(), fonts: new Map(), luts: new Map(), rooms: new Map(), sounds: new Map(), music: new Map(), stickers: new Map(), effects: new Map(), filters: new Map(), titles: new Map(), images: new Map(), scenes: new Map() };
  const put = (kind, items, key = (x) => x.id) => { for (const x of items) by[kind].set(key(x), x); };
  for (const root of roots.filter((r) => r && fs.existsSync(r))) {
    const sub = (n) => path.join(root, n);
    put('transitions', walk(sub('transitions'), ext(/\.glsl$/i)).map((f) => { try { return parseTransition(fs.readFileSync(f, 'utf8'), f); } catch { return null; } }).filter(Boolean));
    put('fonts', fontsIn(sub('fonts')), (x) => x.family + '|' + x.style + '|' + x.weight);
    put('luts', walk(sub('luts'), ext(/\.cube$/i)).map(fileItem('lut')));
    put('rooms', walk(sub('audio_ir'), ext(/\.wav$/i)).map(fileItem('room')));
    put('sounds', walk(sub('sound_effects'), ext(/\.(wav|mp3|ogg|flac|m4a)$/i)).map(fileItem('sfx')));
    put('music', walk(sub('music'), ext(/\.(wav|mp3|ogg|flac|m4a)$/i)).map(fileItem('music')));
    // Lottie files are JSON with frames and layers. Only small files, read as text by the page.
    put('stickers', walk(sub('lottie'), (n, f) => /\.json$/i.test(n) && fs.statSync(f).size < 3e6).filter((f) => { try { const j = JSON.parse(fs.readFileSync(f, 'utf8')); return j && j.layers && j.fr && j.w && j.h; } catch { return false; } }).map(fileItem('lottie')));
    put('effects', jsonIn(sub('effects'), parseEffect));
    put('filters', jsonIn(sub('filters'), parseFilter));
    put('titles', jsonIn(sub('titles'), parseTitle));
    put('images', walk(sub('stickers'), ext(/\.(png|webp|gif|svg|jpe?g)$/i)).map(fileItem('img')));
    put('scenes', jsonIn(sub('scenes'), parseScene));
  }
  return Object.fromEntries(Object.entries(by).map(([k, m]) => [k, [...m.values()].sort((a, b) => (a.name || a.family).localeCompare(b.name || b.family))]));
}
export const files = (c) => Object.values(c).flat().map((x) => x.file);
