// Free stock media. Openverse needs no key; Pexels and Pixabay use the user's own free key.
import fs from 'node:fs';
import path from 'node:path';

const UA = { 'user-agent': 'DesktopVideoEditor/1.0' }, found = new Map(), cache = new Map(), DAY = 864e5;
export const SOURCES = { openverse: { name: 'Openverse', kinds: ['image', 'audio'] }, pexels: { name: 'Pexels', kinds: ['image', 'video'], key: 'https://www.pexels.com/api/' }, pixabay: { name: 'Pixabay', kinds: ['image', 'video'], key: 'https://pixabay.com/api/docs/' } };
async function get(url, headers = {}) {
  const hit = cache.get(url); if (hit && Date.now() - hit.at < DAY) return hit.v;
  const r = await fetch(url, { headers: { ...UA, ...headers }, signal: AbortSignal.timeout(20000) });
  if (r.status === 401 || r.status === 403) throw new Error('The stock site refused the key. Check it in AI and speech settings.'); if (r.status === 429) throw new Error('The stock site is busy or your limit is used up. Try again later.'); if (!r.ok) throw new Error(`The stock site answered with an error (${r.status})`);
  const v = await r.json(); cache.set(url, { v, at: Date.now() }); if (cache.size > 300) cache.delete(cache.keys().next().value); return v;
}
async function thumb(url) { try { const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(15000) }); if (!r.ok) return null; const b = Buffer.from(await r.arrayBuffer()), t = r.headers.get('content-type') || ''; return /^image\/(jpeg|png|webp)/.test(t) && b.length < 2e6 ? `data:${t.split(';')[0]};base64,${b.toString('base64')}` : null; } catch { return null; } }
export async function search({ source, kind, q, page = 1 }, key) {
  if (!SOURCES[source]?.kinds.includes(kind)) throw new Error('That source does not have this kind of media'); if (SOURCES[source].key && !key) throw new Error(`${SOURCES[source].name} needs your own free key. Add it in AI and speech settings.`);
  const e = encodeURIComponent(q); let list;
  if (source === 'openverse') list = (await get(`https://api.openverse.org/v1/${kind === 'image' ? 'images' : 'audio'}/?q=${e}&license_type=commercial,modification&page_size=20&page=${page}`)).results.map((r) => ({ id: r.id, title: r.title || 'Untitled', urls: [r.url.replace(/_[mnst]\.jpg$/, '_b.jpg'), r.url], thumb: kind === 'image' ? r.thumbnail : null, duration: r.duration ? r.duration / 1000 : 0, credit: `"${r.title}" by ${r.creator || 'unknown'}, ${/^(cc0|pdm)$/.test(r.license) ? 'public domain' : `CC ${r.license.toUpperCase()} ${r.license_version || ''}`.trim()}, ${r.foreign_landing_url}` }));
  else if (source === 'pexels') { const v = kind === 'video', d = await get(`https://api.pexels.com/${v ? 'videos' : 'v1'}/search?query=${e}&per_page=20&page=${page}`, { authorization: key }); list = (v ? d.videos : d.photos).map((r) => ({ id: String(r.id), title: r.alt || r.url.split('/').filter(Boolean).pop().replace(/-?\d+$/, '').replace(/-/g, ' '), urls: v ? [[...r.video_files].filter((f) => f.width <= 1920).sort((a, b) => b.width - a.width)[0]?.link || r.video_files[0].link] : [r.src.large2x], thumb: v ? r.image : r.src.medium, duration: r.duration || 0, credit: `${v ? 'Video' : 'Photo'} by ${v ? r.user.name : r.photographer} on Pexels, ${r.url}` })); }
  else { const v = kind === 'video', d = await get(`https://pixabay.com/api/${v ? 'videos/' : ''}?key=${encodeURIComponent(key)}&q=${e}&per_page=20&page=${page}&safesearch=true`); list = d.hits.map((r) => ({ id: String(r.id), title: r.tags, urls: v ? [(r.videos.large?.url ? r.videos.large : r.videos.medium).url] : [r.largeImageURL], thumb: v ? r.videos.tiny.thumbnail : r.webformatURL, duration: r.duration || 0, credit: `By ${r.user} on Pixabay, ${r.pageURL}` })); }
  return Promise.all(list.map(async ({ urls, thumb: t, ...r }) => { const id = `${source}:${r.id}`; found.set(id, { urls, credit: r.credit, title: r.title, kind }); return { ...r, id, thumb: t ? await thumb(t) : null }; }));
}
// Only things that came from a search can be downloaded, so the page can never ask for any address it likes.
export async function download(id, dir, onProgress) {
  const it = found.get(id); if (!it) throw new Error('Search for it again first'); let r;
  for (const u of it.urls) { if (!/^https:\/\//.test(u)) continue; try { r = await fetch(u, { headers: UA, signal: AbortSignal.timeout(300000) }); if (r.ok) break; } catch (e) { r = null; } } if (!r?.ok) throw new Error('That file could not be downloaded');
  const type = (r.headers.get('content-type') || '').split(';')[0], ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/svg+xml': 'svg', 'video/mp4': 'mp4', 'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/ogg': 'ogg', 'application/ogg': 'ogg', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/flac': 'flac' }[type]; if (!ext) throw new Error(`Unexpected file type (${type || 'unknown'})`);
  const total = Number(r.headers.get('content-length')) || 0, f = path.join(dir, `stock-${it.title.replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 40)}-${Date.now()}.${ext}`), parts = []; let got = 0; for await (const d of r.body) { got += d.length; if (got > 1e9) throw new Error('That file is too large'); parts.push(d); if (total) onProgress?.(got / total); } fs.writeFileSync(f, Buffer.concat(parts)); return { file: f, credit: it.credit };
}
