// Reads and writes other editors' formats: SRT captions, EDL cut lists and Final Cut XML (xmeml, also read by Premiere and Resolve).
import { clipsOn, endOf, expand } from './model.js';

const pad = (n, w = 2) => String(Math.floor(n)).padStart(w, '0');
const srtTime = (t) => { const ms = Math.round(t * 1000); return `${pad(ms / 3600000)}:${pad((ms / 60000) % 60)}:${pad((ms / 1000) % 60)},${pad(ms % 1000, 3)}`; };
export const toSRT = (p) => p.clips.filter((c) => c.type === 'text' && !c.disabled && c.text.content.trim()).sort((a, b) => a.start - b.start).map((c, i) => `${i + 1}\n${srtTime(c.start)} --> ${srtTime(endOf(c))}\n${c.text.content.replace(/\\n/g, '\n').replace(/\n{2,}/g, '\n').trim()}\n`).join('\n');
export function fromSRT(s) {
  const at = (m, i) => (+m[i] || 0) * 3600 + +m[i + 1] * 60 + +m[i + 2] + +`0.${m[i + 3]}`, out = [];
  for (const b of s.replace(/^\ufeff/, '').replace(/\r/g, '').split(/\n\s*\n/)) {
    const l = b.split('\n'), i = l.findIndex((x) => x.includes('-->')), m = i >= 0 && /(?:(\d+):)?(\d+):(\d+)[,.](\d+)\s*-->\s*(?:(\d+):)?(\d+):(\d+)[,.](\d+)/.exec(l[i]); if (!m) continue;
    const text = l.slice(i + 1).join('\n').replace(/<[^>]+>|\{\\[^}]+\}/g, '').trim(), start = at(m, 1), end = at(m, 5); if (text && end > start) out.push({ start, end, text });
  }
  if (!out.length) throw new Error('No captions were found in that file'); return out;
}
const tc = (t, fps) => { const f = Math.round(t * fps), r = Math.round(fps); return `${pad(f / r / 3600)}:${pad((f / r / 60) % 60)}:${pad((f / r) % 60)}:${pad(f % r)}`; };
const unTc = (s, fps) => { const [h, m, x, f] = s.split(/[:;]/).map(Number); return h * 3600 + m * 60 + x + f / Math.round(fps); };
export function toEDL(p) {
  const x = expand(p), media = new Map(p.media.map((m) => [m.id, m])), out = [`TITLE: ${p.name}`, 'FCM: NON-DROP FRAME', '']; let n = 1;
  for (const t of x.tracks) for (const c of clipsOn(x, t.id)) {
    const m = media.get(c.mediaId); if (!m || c.disabled) continue;
    out.push(`${pad(n++, 3)}  AX       ${t.type === 'video' ? (m.hasAudio && !c.muted ? 'B ' : 'V ') : 'AA'}    C        ${tc(c.in, p.fps)} ${tc(c.in + c.duration * c.speed, p.fps)} ${tc(c.start, p.fps)} ${tc(endOf(c), p.fps)}`, `* FROM CLIP NAME: ${m.name}`);
    if (c.speed !== 1) out.push(`M2   AX       ${(p.fps * c.speed).toFixed(1).padStart(5, '0')}                ${tc(c.in, p.fps)}`); out.push('');
  }
  return out.join('\r\n');
}
// Returns {items: [{name, path, audio, in, start, duration, speed}]}.
export function fromEDL(s, fps) {
  const items = []; let cur = null, hour = null;
  for (const l of s.split(/\r?\n/)) {
    const m = /^\s*\d+\s+(\S+)\s+(\S+)\s+\S+(?:\s+\d+)?\s+(\d\d[:;]\d\d[:;]\d\d[:;]\d\d)\s+(\S+)\s+(\S+)\s+(\S+)/.exec(l);
    if (m) { const [a, b, c, d] = m.slice(3, 7).map((x) => unTc(x, fps)); cur = d > c ? { name: m[1], audio: /^A/i.test(m[2]), in: a, start: c, duration: d - c, speed: Math.max(0.1, Math.min(16, (b - a) / (d - c) || 1)) } : null; if (cur) items.push(cur); continue; }
    const f = /FROM CLIP NAME:\s*(.+)/i.exec(l); if (f && cur) cur.name = f[1].trim();
  }
  if (!items.length) throw new Error('No cuts were found in that file');
  // Many programs start their timelines at one hour.
  hour = Math.floor(Math.min(...items.map((i) => i.start)) / 3600) * 3600; for (const i of items) { i.start -= hour; if (Math.abs(i.speed - 1) < 0.02) i.speed = 1; } return { items };
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const fileUrl = (f) => 'file://localhost/' + f.replace(/\\/g, '/').split('/').map((s, i) => (i ? encodeURIComponent(s) : s)).join('/');
export function toXML(p) {
  const x = expand(p), fps = p.fps, fr = (t) => Math.round(t * fps), rate = `<rate><timebase>${Math.round(fps)}</timebase><ntsc>FALSE</ntsc></rate>`, media = new Map(p.media.map((m) => [m.id, m])), seen = new Set(), total = Math.max(0, ...x.clips.map(endOf));
  const file = (m) => { if (seen.has(m.id)) return `<file id="${m.id}"/>`; seen.add(m.id); return `<file id="${m.id}"><name>${esc(m.name)}</name><pathurl>${esc(fileUrl(m.path))}</pathurl>${rate}<duration>${fr(m.duration || 10)}</duration><media>${m.width ? `<video><samplecharacteristics><width>${m.width}</width><height>${m.height}</height></samplecharacteristics></video>` : ''}${m.hasAudio || m.kind === 'audio' ? '<audio/>' : ''}</media></file>`; };
  const speed = (c) => (c.speed === 1 ? '' : `<filter><effect><name>Time Remap</name><effectid>timeremap</effectid><effecttype>motion</effecttype><parameter><parameterid>speed</parameterid><value>${c.speed * 100}</value></parameter></effect></filter>`);
  const row = (t, snd) => `<track>${clipsOn(x, t.id).filter((c) => media.has(c.mediaId) && (snd !== true || (media.get(c.mediaId).hasAudio && !c.muted))).map((c) => { const m = media.get(c.mediaId); return `<clipitem id="${c.id}${snd === true ? '-sound' : ''}"><name>${esc(m.name)}</name><enabled>${c.disabled ? 'FALSE' : 'TRUE'}</enabled><duration>${fr(m.duration || c.duration)}</duration>${rate}<start>${fr(c.start)}</start><end>${fr(endOf(c))}</end><in>${fr(c.in / c.speed)}</in><out>${fr(c.in / c.speed + c.duration)}</out>${file(m)}${speed(c)}</clipitem>`; }).join('')}</track>`;
  const rows = (k) => x.tracks.filter((t) => t.type === k).map((t) => row(t)).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE xmeml>\n<xmeml version="4"><sequence><name>${esc(p.name)}</name><duration>${fr(total)}</duration>${rate}<media><video><format><samplecharacteristics><width>${p.width}</width><height>${p.height}</height></samplecharacteristics></format>\n${rows('video')}</video><audio>\n${rows('audio')}\n${x.tracks.filter((t) => t.type === 'video').map((t) => row(t, true)).join('\n')}</audio></media></sequence></xmeml>`;
}
// `doc` is a parsed XML document.
export function fromXML(doc) {
  const seq = doc.querySelector('sequence'); if (!seq) throw new Error('That XML file has no Final Cut or Premiere sequence in it');
  const kid = (e, n) => [...(e?.children || [])].find((c) => c.tagName === n), val = (e, n) => kid(e, n)?.textContent?.trim(), num = (e, n) => Number(val(e, n)), fps = num(kid(seq, 'rate'), 'timebase') || 30, files = new Map(), items = [];
  for (const f of doc.querySelectorAll('file')) { const u = val(f, 'pathurl'); if (u) files.set(f.getAttribute('id'), { name: val(f, 'name'), path: decodeURIComponent(u).replace(/^file:\/\/(localhost)?\/*/, '').replace(/\//g, '\\') }); }
  for (const kind of ['video', 'audio']) [...(kid(kid(seq, 'media'), kind)?.children || [])].filter((t) => t.tagName === 'track').forEach((t, layer) => { for (const c of [...t.children].filter((k) => k.tagName === 'clipitem')) {
    const f = files.get(kid(c, 'file')?.getAttribute('id')) || {}, start = num(c, 'start') / fps, duration = num(c, 'end') / fps - start, sp = [...c.querySelectorAll('parameter')].find((q) => val(q, 'parameterid') === 'speed'), speed = Math.max(0.1, Math.min(16, sp ? num(sp, 'value') / 100 : 1)); if (!(start >= 0) || !(duration > 0)) continue;
    items.push({ name: f.name || val(c, 'name'), path: f.path, audio: kind === 'audio', layer, in: (num(c, 'in') / fps) * speed, start, duration, speed, disabled: val(c, 'enabled') === 'FALSE' });
  } });
  if (!items.length) throw new Error('No clips were found in that file'); return { items, fps };
}
