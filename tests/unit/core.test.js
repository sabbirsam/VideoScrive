import test from 'node:test';
import assert from 'node:assert/strict';
import { createProject, endOf, valueAt, projectDuration, clipsOn } from '../../src/core/model.js';
import { History, runCommand, COMMANDS } from '../../src/core/commands.js';
import { EFFECTS, TRANSITIONS } from '../../src/core/effects.js';
import { KeyPool, classify } from '../../src/main/keypool.js';
import { toAnthropic, toOpenAI, chat } from '../../src/main/ai.js';

const setup = () => {
  const p = createProject();
  p.media.push({ id: 'm1', kind: 'video', duration: 10, hasAudio: true }, { id: 'm2', kind: 'image', duration: 0 }, { id: 'm3', kind: 'audio', duration: 8 });
  return new History(p);
};
const near = (a, b) => assert.ok(Math.abs(a - b) < 0.02, `${a} is not near ${b}`);

test('clips append, split, ripple delete and undo', () => {
  const h = setup();
  const a = h.run('add_clip', { mediaId: 'm1' }), b = h.run('add_clip', { mediaId: 'm1' });
  near(b.start, 10);
  h.run('split_clip', { time: 4, clipId: a.id });
  const cut = h.project.clips.find((c) => c.start === 4);
  near(cut.in, 4); near(cut.duration, 6);
  h.run('delete_clips', { clipIds: [cut.id], ripple: true });
  near(h.project.clips.find((c) => c.id === b.id).start, 4);
  h.undo(); assert.equal(h.project.clips.length, 3);
  h.redo(); assert.equal(h.project.clips.length, 2);
});
test('delete_ranges cuts every track and merges overlaps', () => {
  const h = setup();
  h.run('add_clip', { mediaId: 'm1' }); h.run('add_clip', { mediaId: 'm3', start: 0 });
  h.run('delete_ranges', { ranges: [{ start: 5, end: 6 }, { start: 1, end: 2 }, { start: 1.5, end: 3 }] });
  near(projectDuration(h.project), 7);
  const v = clipsOn(h.project, 't1');
  assert.equal(v.length, 3); near(v[1].in, 3); near(v[2].in, 6);
});
test('locked tracks are protected', () => {
  const h = setup(); const a = h.run('add_clip', { mediaId: 'm1' });
  h.run('update_track', { trackId: 't1', locked: true });
  assert.throws(() => h.run('delete_clips', { clipIds: [a.id] }), /locked/);
  h.run('delete_ranges', { ranges: [{ start: 0, end: 5 }] });
  near(h.project.clips[0].duration, 10);
});
test('speed changes length and shifts later clips', () => {
  const h = setup(); const a = h.run('add_clip', { mediaId: 'm1' }), b = h.run('add_clip', { mediaId: 'm1' });
  h.run('set_speed', { clipId: a.id, speed: 2 });
  near(h.project.clips.find((c) => c.id === b.id).start, 5);
  h.run('set_speed', { clipId: a.id, speed: 0.5 });
  near(h.project.clips.find((c) => c.id === b.id).start, 20);
});
test('trim respects source limits and neighbours', () => {
  const h = setup(); const a = h.run('add_clip', { mediaId: 'm1', in: 2, duration: 4, start: 5 });
  near(h.run('trim_clip', { clipId: a.id, start: 0 }).start, 3);
  near(h.run('trim_clip', { clipId: a.id, end: 99 }).duration, 10);
  h.run('trim_clip', { clipId: a.id, start: 5, ripple: true });
  near(h.project.clips[0].start, 3);
});
test('moves never overlap', () => {
  const h = setup(); h.run('add_clip', { mediaId: 'm1' }); const t = h.run('add_clip', { mediaId: 'm2', start: 20, trackId: 't1' });
  near(h.run('move_clip', { clipId: t.id, start: 8 }).start, 10);
});
test('keyframes interpolate and survive a split', () => {
  const h = setup(); const a = h.run('add_clip', { mediaId: 'm1' });
  h.run('set_keyframes', { clipId: a.id, prop: 'opacity', keyframes: [{ t: 0, v: 0, ease: 'linear' }, { t: 10, v: 1 }] });
  near(valueAt(h.project.clips[0], 'opacity', 5), 0.5);
  h.run('split_clip', { time: 5 });
  near(valueAt(h.project.clips[1], 'opacity', 0), 0.5); near(valueAt(h.project.clips[1], 'opacity', 5), 1);
});
test('pan_zoom puts the focus point in the middle', () => {
  const h = setup(); const a = h.run('add_clip', { mediaId: 'm1' });
  h.run('pan_zoom', { clipId: a.id, from: { zoom: 1 }, to: { zoom: 2, fx: 0.75, fy: 0.5 } });
  near(valueAt(h.project.clips[0], 'x', 10), -0.5);
});
test('bad input is refused and changes nothing', () => {
  const h = setup(); const a = h.run('add_clip', { mediaId: 'm1' }); const before = JSON.stringify(h.project);
  for (const [n, i] of [['set_speed', { clipId: a.id, speed: 900 }], ['set_clip', { clipIds: [a.id], props: { nope: 1 } }], ['add_effect', { clipIds: [a.id], effect: 'glow', params: { zzz: 1 } }], ['move_clip', { clipId: 'c999' }], ['set_clip', { clipIds: [a.id, 'c999'], props: { opacity: 0 } }]]) assert.throws(() => h.run(n, i));
  assert.equal(JSON.stringify(h.project), before);
});
test('grouped edits undo together', () => {
  const h = setup(); h.begin(); h.run('add_clip', { mediaId: 'm1' }); h.run('add_text', { content: 'Hi', start: 0 }); h.end();
  assert.equal(h.project.clips.length, 2); h.undo(); assert.equal(h.project.clips.length, 0);
});
test('captions, adjustment layers and text', () => {
  const h = setup(); h.run('add_clip', { mediaId: 'm1' });
  assert.equal(h.run('add_captions', { captions: [{ start: 0, end: 1, text: 'a' }, { start: 0.9, end: 2, text: 'b' }] }).count, 2);
  const adj = h.run('add_adjustment', { start: 0, duration: 5 });
  assert.equal(h.project.tracks.filter((t) => t.type === 'video').at(-1).id, adj.trackId);
});
test('catalogue ids are unique and commands are documented', () => {
  assert.equal(new Set(EFFECTS.map((e) => e.id)).size, EFFECTS.length); assert.equal(new Set(TRANSITIONS.map((e) => e.id)).size, TRANSITIONS.length);
  for (const c of Object.values(COMMANDS)) { assert.ok(c.description.length > 10); assert.match(c.name, /^[a-z_]{1,64}$/); }
  assert.throws(() => runCommand(createProject(), 'nope'));
});

const K = [{ id: 'a', value: '1' }, { id: 'b', value: '2' }, { id: 'c', value: '3' }];
test('round robin rotates, in-order stays, sticky holds', () => {
  const p = new KeyPool(); const seen = [];
  for (let i = 0; i < 4; i++) { const k = p.order('x', K, 'round_robin')[0]; seen.push(k.id); p.used('x', k.id); }
  assert.deepEqual(seen, ['a', 'b', 'c', 'a']);
  assert.equal(p.order('x', K, 'in_order')[0].id, 'a'); assert.equal(p.order('x', K, 'round_robin', 'c')[0].id, 'c');
});
test('limited keys rest and come back', () => {
  let now = 0; const p = new KeyPool(() => now);
  p.failed('a', { status: 429, retryAfter: 5 }); assert.deepEqual(p.available(K).map((k) => k.id), ['b', 'c']);
  now = 6000; assert.equal(p.available(K).length, 3);
  p.failed('b', { status: 401 }); now = 1e12; assert.equal(p.available(K).length, 2);
  assert.equal(classify({ status: 429, message: 'You exceeded your current quota' }).kind, 'quota'); assert.equal(classify({ status: 400, message: 'bad field' }).kind, 'request');
});
test('Claude thinking is kept only for the key that wrote it', () => {
  const as = (keyId) => ({ role: 'assistant', text: 'x', toolCalls: [], raw: { provider: 'anthropic', model: 'm', keyId, content: [{ type: 'thinking', signature: keyId }] } });
  const u = { role: 'user', text: 'hi' };
  const r = toAnthropic([u, as('a'), u, as('b'), u, as('a')], 'm', 'a').filter((m) => m.role === 'assistant').map((m) => m.content[0].type);
  assert.deepEqual(r, ['text', 'text', 'thinking']);
});
test('requests fail over to the next key, and history converts', async () => {
  const real = globalThis.fetch, used = [];
  globalThis.fetch = async (url, o) => { const k = o.headers.authorization.slice(7); used.push(k); return k === '1' ? new Response('{"error":{"message":"slow down"}}', { status: 429 }) : Response.json({ choices: [{ message: { content: null, tool_calls: [{ id: 't', function: { name: 'undo', arguments: '{}' } }] }, finish_reason: 'tool_calls' }] }); };
  try {
    const r = await chat({ providers: [{ id: 'zz', name: 'Z', baseURL: 'http://x', model: 'm', keys: K }], active: 'zz', mode: 'in_order', system: 's', messages: [{ role: 'user', text: 'hi' }], tools: [] });
    assert.deepEqual(used, ['1', '2']); assert.equal(r.toolCalls[0].name, 'undo'); assert.equal(r.keyId, 'b');
    const o = toOpenAI('s', [{ role: 'user', text: 'hi' }, { role: 'assistant', text: '', toolCalls: r.toolCalls, raw: r.raw }, { role: 'tool', results: [{ id: 't', text: 'ok', image: { mime: 'image/jpeg', data: 'AA' } }] }], 'zz', 'm');
    assert.deepEqual(o.map((m) => m.role), ['system', 'user', 'assistant', 'tool', 'user']);
  } finally { globalThis.fetch = real; }
});
test('Google short limits rest only as long as asked, and an ended sign-in asks to sign in again', () => {
  assert.deepEqual(classify({ status: 429, message: 'You exceeded your current quota. Please retry in 23.4s.' }), { kind: 'rate_limit', rest: 23400 });
  assert.equal(classify({ message: 'User OAuth refresh failed (HTTP 400): invalid_grant' }).kind, 'sign_in_again'); assert.equal(classify({ message: 'fetch failed' }).kind, 'temporary');
});
test('end helper', () => assert.equal(endOf({ start: 1, duration: 2 }), 3));
test('cutting linked clips makes two linked pairs, so one part can go and the gap closes on both tracks', () => {
  const h = setup(), v = h.run('add_clip', { mediaId: 'm1' }), a = h.run('add_clip', { mediaId: 'm3', start: 0, duration: 10 }); h.run('group_clips', { clipIds: [v.id, a.id] });
  const half = (id) => h.project.clips.find((c) => c.id === id).group;
  const one = h.run('split_clip', { time: 4, clipIds: [v.id, a.id] }).newClips; assert.equal(one.length, 2);
  assert.equal(half(v.id), half(a.id)); assert.equal(half(one[0].id), half(one[1].id)); assert.notEqual(half(v.id), half(one[0].id));
  const two = h.run('split_clip', { time: 6, clipIds: one.map((c) => c.id) }).newClips;
  h.run('delete_clips', { clipIds: one.map((c) => c.id), ripple: true }); for (const c of two) near(h.project.clips.find((x) => x.id === c.id).start, 4);
});
test('switching off effects on an audio track plays the sound as recorded', async () => {
  const { plainSound, clipFilters } = await import('../../src/core/audio.js'), h = setup(), a = h.run('add_clip', { mediaId: 'm3', start: 0 }); h.run('set_clip', { clipIds: [a.id], denoise: true });
  const c = h.project.clips.find((x) => x.id === a.id); assert.match(clipFilters(plainSound(c, { type: 'audio' })), /afftdn/); assert.doesNotMatch(clipFilters(plainSound(c, { type: 'audio', effectsOff: true })), /afftdn/); assert.match(clipFilters(plainSound(c, { type: 'video', effectsOff: true })), /afftdn/);
});
