// Feature: edit by text. Speech is turned into words; striking words out cuts them from the timeline.
// Whisper gives times per sentence here, so each word's time is estimated from its share of the letters in the sentence.

// Pure: sentences [{ start, end, text }] to words [{ i, w, start, end }].
export function wordsOf(lines) {
  const out = [];
  for (const l of lines) {
    const ws = l.text.trim().split(/\s+/).filter(Boolean), weight = ws.map((w) => w.length + 1), sum = weight.reduce((a, b) => a + b, 0) || 1; let t = l.start;
    ws.forEach((w, k) => { const d = ((l.end - l.start) * weight[k]) / sum; out.push({ i: out.length, w, start: +t.toFixed(3), end: +(t + d).toFixed(3) }); t += d; });
  }
  return out;
}
const clean = (w) => w.toLowerCase().replace(/[^\p{L}\p{N}']+/gu, '');
// Pure: ranges for the chosen word indexes, joined when they touch, with a small pad so cuts do not clip sounds.
export function rangesFor(words, picked, pad = 0.04) {
  const r = [];
  for (const w of words.filter((x) => picked.has(x.i)).sort((a, b) => a.start - b.start)) { const s = Math.max(0, w.start - pad), e = w.end + pad; const last = r[r.length - 1]; if (last && s <= last.end + 0.05) last.end = Math.max(last.end, e); else r.push({ start: +s.toFixed(3), end: +e.toFixed(3) }); }
  return r;
}
// Pure: indexes of words matching any phrase (case and punctuation ignored).
export function findPhrases(words, phrases) {
  const hit = new Set(), list = words.map((w) => clean(w.w));
  for (const ph of phrases) { const p = ph.split(/\s+/).map(clean).filter(Boolean); if (!p.length) continue; for (let i = 0; i + p.length <= list.length; i++) if (p.every((x, k) => list[i + k] === x)) for (let k = 0; k < p.length; k++) hit.add(words[i + k].i); }
  return hit;
}
export const FILLERS = ['um', 'umm', 'uh', 'uhh', 'erm', 'er', 'ah', 'hmm', 'mm', 'you know', 'i mean', 'sort of', 'kind of'];

async function transcript(app, callTool, clipId) { const r = await callTool(app, 'transcribe', { clipId }); if (!r.lines?.length) throw new Error('No speech was recognised in that clip'); return wordsOf(r.lines); }

export function register(kit) {
  const { def, S, B, clipId } = kit;
  let call; import('./tools.js').then((m) => { call = m.callTool; });
  def('edit_by_text', 'Cut words or phrases out of a spoken clip by their text, for example "remove where I say sorry let me start again". Word times are estimated within each sentence, so check the result.', { clipId, remove: { type: 'array', items: S('a word or phrase to cut, every time it is said'), description: 'phrases to cut' }, dryRun: B('only report what would be cut') }, ['clipId', 'remove'], async (a, app) => {
    const words = await transcript(app, call, a.clipId), hit = findPhrases(words, a.remove), ranges = rangesFor(words, hit);
    if (!ranges.length) return { cut: 0, note: 'None of those words were found' };
    if (a.dryRun) return { wouldCut: ranges, words: words.filter((w) => hit.has(w.i)).map((w) => w.w) };
    return { cut: ranges.length, ...app.exec('delete_ranges', { ranges }), note: 'Word times are estimated; play the cuts to check them' };
  });
  def('remove_fillers', 'Cut filler words such as um, uh, erm, you know and I mean from a spoken clip.', { clipId, words: { type: 'array', items: S('filler word or phrase'), description: 'which fillers; the usual English ones if left out' } }, ['clipId'], async (a, app) => {
    const words = await transcript(app, call, a.clipId), hit = findPhrases(words, a.words?.length ? a.words : FILLERS), ranges = rangesFor(words, hit, 0.02);
    if (!ranges.length) return { cut: 0, note: 'No filler words were found' };
    return { cut: ranges.length, ...app.exec('delete_ranges', { ranges }) };
  });
}

export function actions(app, ui, A, x) {
  const { h, modal, first, media } = x;
  const open = () => app.attempt(async () => {
    const c = first(); if (!c) throw new Error('Select a clip with speech first'); const { callTool } = await import('./tools.js');
    const words = await app.busy('Listening to speech', () => transcript(app, callTool, c.id)), picked = new Set(), spans = [];
    const box = h('div', { class: 'textedit', style: 'max-height:55vh;overflow:auto;line-height:2;user-select:none' }), count = h('span', { class: 'dim' }); let anchor = null;
    const paint = () => { spans.forEach((s, i) => { s.style.textDecoration = picked.has(i) ? 'line-through' : ''; s.style.opacity = picked.has(i) ? '0.45' : '1'; }); count.textContent = picked.size ? `${picked.size} words to cut` : 'Click words to strike them out. Shift-click strikes a run of words.'; };
    words.forEach((w) => { const s = h('span', { style: 'cursor:pointer;padding:2px 3px;border-radius:4px', title: `${w.start.toFixed(2)}s`, onclick: (e) => { if (e.shiftKey && anchor != null) { const [a, b] = [Math.min(anchor, w.i), Math.max(anchor, w.i)]; for (let k = a; k <= b; k++) picked.add(k); } else { picked.has(w.i) ? picked.delete(w.i) : picked.add(w.i); anchor = w.i; } paint(); }, ondblclick: () => { app.player.seek(w.start); } }, w.w + ' '); spans.push(s); box.append(s); });
    const m = modal('Edit by text', [box, h('div', { class: 'row' }, count), h('div', { class: 'row' },
      h('button', { class: 'btn', onclick: () => { for (const i of findPhrases(words, FILLERS)) picked.add(i); paint(); } }, 'Strike filler words'),
      h('button', { class: 'btn hot', onclick: () => { const ranges = rangesFor(words, picked); if (!ranges.length) return; m.close(); app.run('delete_ranges', { ranges }); } }, 'Cut struck words')),
      h('p', { class: 'dim' }, 'Word times are estimated within each sentence. Double-click a word to jump there.')], { wide: true });
    paint();
  });
  return { textEdit: A('Edit by text', '', open, () => ['video', 'audio'].includes(media()?.kind) && (media()?.kind === 'audio' || media()?.hasAudio)) };
}
export const menus = { Tools: ['textEdit'], AI: ['textEdit'] };

export async function selftests({ test, ok, base, id, app, callTool, files, mk, fresh }) {
  await test('edit by text: words, phrases and filler cuts', async () => {
    const w = wordsOf([{ start: 10, end: 12, text: 'Um so this is, you know, fine.' }]); ok(w.length === 7 && w[0].start === 10 && Math.abs(w.at(-1).end - 12) < 1e-6, 'word times ' + JSON.stringify(w));
    const hit = findPhrases(w, ['you know', 'um']); ok(hit.size === 3 && hit.has(0) && hit.has(4) && hit.has(5), 'phrases ' + [...hit]);
    const r = rangesFor(w, hit); ok(r.length === 2 && r[0].start < 10.3 && r[1].start > 10.8, 'ranges ' + JSON.stringify(r));
    // The real clip: the test voice file is spoken English; cutting a word that is not there changes nothing.
    base(); const c = app.exec('add_clip', { mediaId: id(files.talk), start: 0 });
    const before = app.project.clips.length, res = await callTool(app, 'edit_by_text', { clipId: c.id, remove: ['zebra crossing'] }).catch((e) => ({ error: e.message }));
    ok(res.cut === 0 || /No speech/.test(res.error || ''), 'unexpected ' + JSON.stringify(res)); ok(app.project.clips.length === before, 'clips changed');
    // Real speech from the test voice: cutting "everyone" makes the timeline shorter.
    const say = await mk('say-edit.wav', '-i', '$FIX/say.wav'); fresh(); const [m] = await app.importFiles([say]), v = app.exec('add_clip', { mediaId: m.id, start: 0 }), { projectDuration } = await import('../core/model.js'), d0 = projectDuration(app.project);
    const cut = await callTool(app, 'edit_by_text', { clipId: v.id, remove: ['everyone'] }); ok(cut.cut >= 1 && projectDuration(app.project) < d0 - 0.15, 'nothing cut ' + JSON.stringify(cut));
    return `cut ${(d0 - projectDuration(app.project)).toFixed(2)}s for "everyone"`;
  });
}
