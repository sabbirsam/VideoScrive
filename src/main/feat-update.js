// Updates from the GitHub releases of sabbirsam/VideoScrive: the newest release's tag (v0.3.0) is its version, and it
// carries VideoScrive-Setup-<version>.exe plus latest.json with the installer's sha256 (both made by the release build).
// A team folder or https address holding latest.json can still be set in settings (updateFeed) instead.
// Nothing is installed without the user pressing Install, and the installer is checked against its sha256 first.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { shell } from 'electron';

export const newer = (a, b) => { const x = String(a).split(/[.-]/).map((n) => parseInt(n, 10) || 0), y = String(b).split(/[.-]/).map((n) => parseInt(n, 10) || 0); for (let i = 0; i < Math.max(x.length, y.length); i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
const isUrl = (f) => /^https:\/\//i.test(f);
export const REPO = 'sabbirsam/VideoScrive';
const GH = { accept: 'application/vnd.github+json', 'user-agent': 'VideoScrive-updater' };
// The newest GitHub release as { version, file, url, sha256, notes, page }.
export async function readGithub(repo = REPO) {
  const r = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, { headers: GH, cache: 'no-store' });
  if (r.status === 404) return null; if (!r.ok) throw new Error(`GitHub answered ${r.status}. Try again later.`);
  const rel = await r.json(), exe = (rel.assets || []).find((a) => /^VideoScrive-Setup-.*\.exe$/i.test(a.name)), meta = (rel.assets || []).find((a) => a.name === 'latest.json');
  let sha256 = /^sha256:([0-9a-f]{64})$/i.exec(exe?.digest || '')?.[1] || '';
  if (meta) try { const j = await (await fetch(meta.browser_download_url, { headers: { 'user-agent': GH['user-agent'] } })).json(); if (!exe || j.file === exe.name) sha256 = j.sha256 || sha256; } catch {}
  return { version: String(rel.tag_name || '').replace(/^v/i, ''), file: exe?.name || '', url: exe?.browser_download_url || '', sha256, notes: String(rel.body || ''), page: rel.html_url || `https://github.com/${repo}/releases` };
}
async function readFeed(feed) {
  if (isUrl(feed)) { const r = await fetch(feed.replace(/\/?$/, '/') + 'latest.json', { cache: 'no-store' }); if (!r.ok) throw new Error(`The update address answered ${r.status}`); return r.json(); }
  if (!path.isAbsolute(feed)) throw new Error('Give the full path of the update folder, or an https address');
  return JSON.parse(fs.readFileSync(path.join(feed, 'latest.json'), 'utf8'));
}
const sha = (f) => new Promise((ok, no) => { const h = crypto.createHash('sha256'); fs.createReadStream(f).on('data', (d) => h.update(d)).on('end', () => ok(h.digest('hex'))).on('error', no); });

export function handlers(ctx) {
  const { app, send, settings, saveSettings, data } = ctx; let ready = null, noticed = false, last = null;
  const feed = () => (settings().updateFeed || '').trim();
  // The newest version: from the team feed when one is set, otherwise from GitHub releases.
  const latest = async () => { if (feed()) return { ...(await readFeed(feed())), source: 'feed' }; const g = await readGithub(); return g && { ...g, source: 'github' }; };
  return {
    'update:get': () => ({ feed: feed(), version: app.getVersion(), auto: settings().updateAuto !== false, repo: REPO }),
    'update:set': ({ feed: f, auto }) => { if (f != null) { f = String(f).trim(); if (f && !isUrl(f) && !path.isAbsolute(f)) throw new Error('Give the full path of the update folder, or an https address'); settings().updateFeed = f; } if (auto != null) settings().updateAuto = !!auto; saveSettings(); return { feed: feed(), auto: settings().updateAuto !== false }; },
    'update:check': async () => {
      const l = await latest(); if (!l?.version) return { status: 'none', version: app.getVersion(), page: `https://github.com/${REPO}/releases` };
      if (l.source === 'feed' && (!l.file || /[\\/]/.test(l.file))) throw new Error('latest.json needs "version" and a plain "file" name');
      last = l; const status = newer(l.version, app.getVersion()) ? (l.file ? 'available' : 'no_installer') : 'current';
      return { status, version: app.getVersion(), latest: l.version, notes: String(l.notes || '').slice(0, 2000), page: l.page || null, source: l.source };
    },
    // The start-up notice shows once per run: the first ask says yes, every later ask says no until VideoScrive starts again.
    'update:notice': () => { const first = !noticed; noticed = true; return first; },
    'update:page': () => { const u = last?.page || `https://github.com/${REPO}/releases`; if (!/^https:\/\/github\.com\//.test(u)) throw new Error('Not a GitHub page'); return shell.openExternal(u); },
    // Copies or downloads the installer into our own folder and checks it before anything runs it.
    'update:download': async () => {
      const l = await latest(); if (!l || !newer(l.version, app.getVersion())) throw new Error('There is no newer version');
      if (!/^[0-9a-f]{64}$/i.test(l.sha256 || '')) throw new Error('The release has no sha256 for its installer, so it cannot be checked. Download it from the GitHub page instead.');
      const dir = data('updates'); fs.mkdirSync(dir, { recursive: true }); const out = path.join(dir, path.basename(l.file)), part = out + '.part';
      const src = l.source === 'github' ? l.url : isUrl(feed()) ? feed().replace(/\/?$/, '/') + encodeURIComponent(l.file) : null;
      if (src) {
        if (!/^https:\/\//.test(src)) throw new Error('The download address is not https');
        const r = await fetch(src, { headers: { 'user-agent': GH['user-agent'] } }); if (!r.ok || !r.body) throw new Error(`Download failed (${r.status})`);
        const total = +r.headers.get('content-length') || 0, w = fs.createWriteStream(part); let got = 0;
        for await (const chunk of r.body) { w.write(chunk); got += chunk.length; if (total) send('job', { kind: 'Downloading update', x: got / total }); }
        await new Promise((ok) => w.end(ok));
      } else fs.copyFileSync(path.join(feed(), l.file), part);
      if ((await sha(part)) !== l.sha256.toLowerCase()) { fs.rmSync(part, { force: true }); throw new Error('The downloaded installer does not match its checksum, so it was deleted'); }
      fs.renameSync(part, out); ready = out; return { file: out, version: l.version };
    },
    'update:install': async () => { if (!ready || !fs.existsSync(ready)) throw new Error('Download the update first'); const err = await shell.openPath(ready); if (err) throw new Error(err); setTimeout(() => app.quit(), 1500); return { started: true }; },
  };
}
