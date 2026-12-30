import test from 'node:test';
import assert from 'node:assert/strict';
import { History } from '../../src/core/commands.js';
import { createProject } from '../../src/core/model.js';
import { audioMix } from '../../src/core/audio.js';
import { parseTransition } from '../../src/main/content.js';
import { glBody } from '../../src/core/effects.js';

const setup = () => { const h = new History(createProject({ width: 640, height: 360 })), a = h.run('add_adjustment', { start: 0, duration: 4 }), { effectIds: [e] } = h.run('add_effect', { clipIds: [a.id], effect: 'region_blur' }); return { h, a, e }; };

test('effect settings can be animated, clamped and removed', () => {
  const { h, a, e } = setup();
  h.run('update_effect', { clipId: a.id, effectId: e, keys: { x: [{ t: 3, v: 2 }, { t: 0, v: 0 }] } });
  assert.deepEqual(h.project.clips[0].effects[0].keys.x, [{ t: 0, v: 0 }, { t: 3, v: 1 }]);
  assert.throws(() => h.run('update_effect', { clipId: a.id, effectId: e, keys: { nope: [{ t: 0, v: 0 }] } }), /no setting/);
  h.run('update_effect', { clipId: a.id, effectId: e, keys: { x: [] } });
  assert.equal(h.project.clips[0].effects[0].keys, undefined);
});

test('splitting a clip cuts effect keyframes at the same place', () => {
  const { h, a, e } = setup();
  h.run('update_effect', { clipId: a.id, effectId: e, keys: { x: [{ t: 0, v: 0 }, { t: 4, v: 0.8 }] } });
  h.run('split_clip', { time: 1, clipId: a.id });
  const [l, r] = h.project.clips.map((c) => c.effects[0].keys.x);
  assert.deepEqual(l, [{ t: 0, v: 0 }, { t: 1, v: 0.2 }]);
  assert.deepEqual(r.map((k) => [k.t, +k.v.toFixed(3)]), [[0, 0.2], [3, 0.8]]);
});

test('reverb adds the room as an extra input after the clips', () => {
  const p = createProject({ width: 64, height: 36 }); p.media = [{ id: 'm', kind: 'audio', path: 'a.wav', duration: 2 }];
  const h = new History(p), t = h.project.tracks.find((x) => x.type === 'audio') || h.project.tracks[0], c = h.run('add_clip', { mediaId: 'm', start: 0, trackId: t.id });
  h.run('set_clip', { clipIds: [c.id], sound: { reverb: { path: 'room.wav', name: 'Room', mix: 0.4 } } });
  const mix = audioMix(h.project, 2);
  assert.deepEqual(mix.inputs.filter((x) => x.endsWith('.wav')), ['a.wav', 'room.wav']);
  assert.match(mix.filter, /\[1:a\]aresample.*afir.*weights='0\.6 0\.4'/);
  h.run('set_clip', { clipIds: [c.id], sound: { reverb: { path: '' } } });
  assert.equal(h.project.clips[0].sound.reverb, undefined);
});

test('gl-transition files are read and their settings become fixed values', () => {
  const src = '// Author: a\n// License: MIT\n// Tags: wipe\nuniform float smoothness; // = 1\nuniform vec2 dir; // = vec2(1.0, -1.0)\nuniform int count; // = 4.0\nuniform bool on;\nvec4 transition(vec2 uv){return mix(getFromColor(uv),getToColor(uv),progress);}';
  const t = parseTransition(src, 'C:/x/MyWipe.glsl');
  assert.equal(t.id, 'gl_mywipe'); assert.equal(t.name, 'My Wipe'); assert.deepEqual(t.tags, ['wipe']);
  const body = glBody(t.glsl);
  assert.match(body, /float smoothness = 1\.0;/); assert.match(body, /vec2 dir = vec2\(1\.0, -1\.0\);/); assert.match(body, /int count = 4;/); assert.match(body, /bool on = false;/);
  assert.equal(parseTransition(src.replace('MIT', 'GPL'), 'x.glsl'), null);
  assert.equal(parseTransition(src.replace('progress', 'texture2D(img,uv).r'), 'x.glsl'), null);
});
