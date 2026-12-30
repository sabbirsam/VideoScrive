// Feature: long video to a Short. Picks the stretch with the most speech, cuts to whole sentences,
// reframes to 9:16 with faces in view and adds captions. Runs on this PC.

import { wordsOf } from './feat-textedit.js';
// Pure: speech segments split into sentences at . ! ? with times shared out by letters.
export function sentences(lines) {
  const out = []; let cur = null;
  for (const w of wordsOf(lines)) { if (!cur) cur = { start: w.start, end: w.end, text: '' }; cur.text += (cur.text ? ' ' : '') + w.w; cur.end = w.end; if (/[.!?…]["')\]]?$/.test(w.w)) { out.push(cur); cur = null; } }
  if (cur) out.push(cur); return out;
}
// Pure: the best window of about `len` seconds made of whole sentences. lines: [{ start, end, text }] in timeline seconds.
export function bestWindow(lines, len, total) {
  lines = sentences(lines);
  if (!lines.length) return { start: 0, end: Math.min(total, len), words: 0 };
  let best = null;
  for (let i = 0; i < lines.length; i++) {
    let words = 0, end = lines[i].start;
    for (let j = i; j < lines.length && (j === i || lines[j].end - lines[i].start <= len * 1.15); j++) { words += lines[j].text.split(/\s+/).filter(Boolean).length; end = lines[j].end; }
    const span = Math.max(1, end - lines[i].start), score = words + 2 * Math.min(1, span / len); // fuller windows win, near the wanted length
    if (!best || score > best.score) best = { start: lines[i].start, end, words, score };
  }
  const pad = 0.15; return { start: Math.max(0, +(best.start - pad).toFixed(3)), end: Math.min(total, +(best.end + pad).toFixed(3)), words: best.words };
}

export function register(kit) {
  const { def, S, N, B, clipId, find, projectDuration, r3 } = kit;
  let call; import('./tools.js').then((m) => { call = m.callTool; });
  def('make_short', 'Turn a long video into a Short: keeps the stretch with the most speech (whole sentences, about the given length), cuts everything else, reframes to 9:16 keeping faces in view, and adds captions. Changes the open project, so save a copy first if the long version is still needed.', { clipId: S('the spoken clip to judge by; the first clip with sound if left out'), seconds: N('wanted length in seconds', 5, 180), aspect: S('frame shape', { enum: ['9:16', '1:1', '4:5', 'keep'] }), captions: B('add captions (normally yes)'), captionStyle: S('caption style preset') }, [], async (a, app) => {
    const p = app.project, c = a.clipId ? find(p.clips, a.clipId, 'Clip') : p.clips.find((x) => { const m = p.media.find((q) => q.id === x.mediaId); return m && (m.kind === 'audio' || m.hasAudio); });
    if (!c) throw new Error('There is no clip with speech to judge by');
    const len = a.seconds ?? 45, total = projectDuration(p), t = await call(app, 'transcribe', { clipId: c.id }), w = bestWindow(t.lines || [], len, total);
    const ranges = [...(w.start > 0.05 ? [{ start: 0, end: w.start }] : []), ...(w.end < total - 0.05 ? [{ start: w.end, end: total }] : [])];
    if (ranges.length) app.exec('delete_ranges', { ranges });
    const out = { kept: { from: r3(w.start), to: r3(w.end) }, seconds: r3(projectDuration(app.project)), words: w.words };
    if ((a.aspect || '9:16') !== 'keep') out.reframe = await call(app, 'auto_reframe', { aspect: a.aspect || '9:16' }).catch((e) => ({ error: e.message }));
    if (a.captions !== false && (t.lines || []).length) { const still = app.project.clips.find((x) => x.id === c.id) || app.project.clips.find((x) => x.mediaId === c.mediaId); if (still) out.captions = await call(app, 'transcribe', { clipId: still.id, addCaptions: true, ...(a.captionStyle && { template: a.captionStyle }) }).then((r) => (r.captions ? 'added' : 'none'), (e) => e.message); }
    if (!t.lines?.length) out.note = 'No speech was found, so the first part was kept';
    return out;
  });
}

export function actions(app, ui, A, x) {
  const { h, modal, slider, first } = x;
  const open = () => { const o = { seconds: 45, aspect: '9:16' }; const m = modal('Make a Short', [h('p', { class: 'dim' }, 'Keeps the part with the most speech, cuts the rest, reframes and adds captions. Save a copy first if you still need the long version.'), slider('Length in seconds', 45, 10, 180, 5, (v) => { o.seconds = v; }), h('div', { class: 'row tools' }, [['9:16', 'Vertical 9:16'], ['1:1', 'Square'], ['4:5', 'Portrait 4:5'], ['keep', 'Keep shape']].map(([k, l]) => h('button', { class: 'btn' + (k === o.aspect ? ' on' : ''), onclick: (e) => { o.aspect = k; e.currentTarget.parentNode.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === e.currentTarget)); } }, l))), h('div', { class: 'row' }, h('button', { class: 'btn hot', onclick: () => { m.close(); app.runTool('make_short', { ...o, ...(first() && { clipId: first().id }) }); } }, 'Make the Short'))]); };
  return { makeShort: A('Make a Short from this video', '', open, () => app.project.clips.length > 0) };
}
export const menus = { AI: ['makeShort'], Tools: ['makeShort'] };

export async function selftests({ test, ok, app, mk, fresh, callTool }) {
  await test('long video to a Short', async () => {
    const lines = [{ start: 0, end: 4, text: 'one two.' }, { start: 10, end: 14, text: 'a b c d e f g h.' }, { start: 14, end: 18, text: 'i j k l m n.' }, { start: 30, end: 33, text: 'x y.' }];
    const w = bestWindow(lines, 10, 40); ok(w.start < 10 && w.start > 9.5 && w.end > 17.9 && w.end < 18.5 && w.words === 14, 'window ' + JSON.stringify(w));
    const say = await mk('say-short.wav', '-i', '$FIX/say.wav', '-af', 'apad=pad_dur=6'); fresh(); const [m] = await app.importFiles([say]); app.exec('add_clip', { mediaId: m.id, start: 0 });
    const r = await callTool(app, 'make_short', { seconds: 5, aspect: 'keep' }); ok(r.seconds < m.duration - 1 && r.words > 3 && r.captions === 'added' && app.project.clips.some((c) => c.type === 'text'), 'short ' + JSON.stringify(r));
    return `${r.seconds}s kept, ${r.words} words`;
  });
}
