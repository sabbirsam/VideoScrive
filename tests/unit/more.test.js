import test from 'node:test'; import assert from 'node:assert/strict';
import { createProject, expand, endOf, valueAt } from '../../src/core/model.js'; import { History, COMMANDS } from '../../src/core/commands.js'; import { audioMix } from '../../src/core/audio.js'; import * as X from '../../src/core/interchange.js';
const near = (a, b, m) => assert.ok(Math.abs(a - b) < 0.05, `${m || ''} ${a} vs ${b}`);
const start = () => { const h = new History(createProject()); h.run('add_media', { media: { kind: 'video', name: 'a & b.mp4', path: 'C:\\my clips\\a & b.mp4', duration: 10, width: 1920, height: 1080, hasAudio: true } }); h.run('add_media', { media: { kind: 'audio', name: 's.wav', path: 'C:\\s.wav', duration: 20, hasAudio: true } }); return [h, h.project.media[0].id, h.project.media[1].id]; };
test('compound clips keep their timing through trim, speed and split', () => {
  const [h, v, s] = start(), a = h.run('add_clip', { mediaId: v, start: 2, duration: 4 }), b = h.run('add_clip', { mediaId: v, start: 6, in: 4, duration: 4 }), m = h.run('add_clip', { mediaId: s, start: 2, duration: 8 });
  const c = h.run('make_compound', { clipIds: [a.id, b.id, m.id] }); assert.equal(h.project.clips.length, 1); near(c.start, 2); near(c.duration, 8);
  let x = expand(h.project); assert.equal(x.clips.length, 3); near(x.clips[1].start, 6); assert.equal(audioMix(h.project, 10).count, 3);
  h.run('trim_clip', { clipId: c.id, start: 4 }); x = expand(h.project); near(x.clips[0].start, 4); near(x.clips[0].in, 2); near(x.clips[1].start, 6);
  h.run('set_speed', { clipId: c.id, speed: 2 }); x = expand(h.project); near(endOf(x.clips[1]), 7); near(x.clips[1].speed, 2);
  h.run('split_clip', { time: 5.5 }); x = expand(h.project); assert.equal(new Set(x.clips.map((k) => k.id)).size, x.clips.length);
  const o = h.run('open_compound', { clipId: c.id }); assert.ok(o.clipIds.length >= 2); h.undo(); h.undo(); h.undo(); h.undo(); h.run('trim_clip', { clipId: c.id, end: 50 }); near(h.project.clips[0].duration, 8, 'cannot grow past its contents');
  const back = h.run('open_compound', { clipId: c.id }); assert.equal(back.clipIds.length, 3); const first = h.project.clips.find((k) => k.id === back.clipIds[0]); near(first.start, 2); near(first.duration, 4); assert.deepEqual(first.keyframes, {});
});
test('compounds can sit inside compounds', () => { const [h, v] = start(), a = h.run('add_clip', { mediaId: v, start: 1, duration: 2 }), c = h.run('make_compound', { clipIds: [a.id] }), d = h.run('add_clip', { mediaId: v, start: 3, duration: 2 }), e = h.run('make_compound', { clipIds: [c.id, d.id] }), x = expand(h.project); assert.equal(x.clips.length, 2); near(x.clips[0].start, 1); assert.equal(x.clips[0].id, `${e.id}/${c.id}/${a.id}`); assert.ok(x.clips.every((k) => x.tracks.some((t) => t.id === k.trackId))); });
test('groups, paste and curved paths', () => {
  const [h, v] = start(), a = h.run('add_clip', { mediaId: v, start: 0, duration: 2 }), b = h.run('add_text', { content: 'x', start: 0 }); h.run('group_clips', { clipIds: [a.id, b.id] }); const g = h.project.clips[0].group; assert.ok(g && g === h.project.clips[1].group);
  const r = h.run('paste_clips', { clips: structuredClone(h.project.clips), time: 20 }), n = h.project.clips.filter((c) => r.clipIds.includes(c.id)); assert.ok(n[0].group === n[1].group && n[0].group !== g); near(n[0].start, 20);
  h.run('set_keyframes', { clipId: a.id, prop: 'x', keyframes: [{ t: 0, v: 0, ease: 'linear' }, { t: 1, v: 1, ease: 'linear' }, { t: 2, v: 0, ease: 'linear' }] }); let c = h.project.clips[0]; near(valueAt(c, 'x', 0.5), 0.5); h.run('set_clip', { clipIds: [a.id], curve: true }); c = h.project.clips[0]; near(valueAt(c, 'x', 0.5), 0.5625); near(valueAt(c, 'x', 1), 1);
});
test('SRT and EDL survive a round trip', () => {
  const [h, v] = start(); h.run('add_captions', { captions: [{ start: 1, end: 2.5, text: 'Hello' }, { start: 3661, end: 3662.25, text: 'Two\nlines' }] }); const s = X.fromSRT(X.toSRT(h.project)); assert.deepEqual(s.map((k) => k.text), ['Hello', 'Two\nlines']); near(s[1].end, 3662.25);
  assert.equal(X.fromSRT('WEBVTT\n\n00:01.000 --> 00:02.000\n<b>Hi</b>')[0].text, 'Hi'); assert.throws(() => X.fromSRT('nothing'));
  const [k, w] = start(); k.run('add_clip', { mediaId: w, start: 2, in: 1, duration: 3 }); const c = k.run('add_clip', { mediaId: w, start: 6, duration: 4 }); k.run('set_speed', { clipId: c.id, speed: 2 }); const { items } = X.fromEDL(X.toEDL(k.project), 30); assert.equal(items.length, 2); near(items[0].in, 1); near(items[0].start, 2); near(items[1].speed, 2); assert.equal(items[0].name, 'a & b.mp4'); assert.match(X.toXML(k.project), /a &amp; b\.mp4/); assert.match(X.toXML(k.project), /my%20clips/);
});
test('hidden commands are not offered to the AI', () => { for (const n of ['set_lut', 'paste_clips', 'add_media']) assert.ok(COMMANDS[n].hidden); });

test('speech lines with quotation marks in them are read', async () => {
  const { speechLine } = await import('../../src/main/media.js');
  assert.deepEqual(speechLine('{"start":0,"end":5560,"text":" the screen says "Sign in".Go"}'), { start: 0, end: 5560, text: ' the screen says "Sign in".Go' });
  assert.equal(speechLine('{"start":1,"end":2,"text":"a"}').text, 'a'); assert.ok(!speechLine(''));
});

test('long speech is divided at pauses and covers everything', async () => {
  const { speechParts } = await import('../../src/main/media.js');
  assert.deepEqual(speechParts(10, []), [[0, 10]]);
  const p = speechParts(100, [{ start: 10, end: 11 }, { start: 24, end: 25 }, { start: 50, end: 50.4 }]);
  assert.deepEqual(p[0], [0, 24.5]); near(p[1][1], 50.2); assert.ok(p.every(([a, b], i) => b - a <= 28 && a === (p[i - 1]?.[1] ?? 0))); assert.equal(p.at(-1)[1], 100);
});
