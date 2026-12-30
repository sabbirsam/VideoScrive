import test from 'node:test'; import assert from 'node:assert/strict';
import { createProject, endOf } from '../../src/core/model.js'; import { History } from '../../src/core/commands.js'; import { TEMPLATES } from '../../src/renderer/templates.js';

test('template ids and names are unique', () => {
  for (const key of ['id', 'name']) assert.equal(new Set(TEMPLATES.map((t) => t[key])).size, TEMPLATES.length, key);
});

for (const spec of TEMPLATES) for (const [width, height, at] of [[1920, 1080, 0], [1080, 1920, 12.5]]) test(`template ${spec.id} at ${width}x${height}`, () => {
  const hist = new History(createProject({ width, height })), made = [];
  spec.run((name, args) => {
    const r = hist.run(name, args);
    // A clip that lands somewhere else than asked means two layers fought for the same spot.
    if (name === 'add_text' || name === 'add_shape') { assert.ok(Math.abs(r.start - (args.start)) < 0.02, `${name} moved from ${args.start} to ${r.start}`); made.push(r.id); }
    return r;
  }, at);
  const p = hist.project, level = (c) => p.tracks.findIndex((k) => k.id === c.trackId), clips = made.map((id) => p.clips.find((c) => c.id === id));
  assert.ok(clips.length > 0, 'adds clips');
  assert.equal(p.clips.length, made.length);
  // Layers are added bottom first, so a later one must draw above every earlier one it shares time with.
  clips.forEach((b, i) => clips.slice(0, i).forEach((a) => { if (a.start < endOf(b) - 0.02 && b.start < endOf(a) - 0.02) assert.ok(level(b) > level(a), `${b.text?.content || b.shape.emoji || b.shape.shape} is under an earlier layer`); }));
  // The library picture is taken at spec.at, so something has to be on screen then.
  assert.ok(clips.some((c) => c.start - at <= spec.at && endOf(c) - at > spec.at), 'thumbnail time is empty');
  for (const c of clips) for (const [prop, keys] of Object.entries(c.keyframes)) assert.ok(keys.every((k) => k.t >= 0 && k.t <= c.duration + 1e-6), `${prop} keyframes outside the clip`);
});
