// Magnet delete, closing gaps, transitions across a cut, and live edits as one undo step.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createProject, transitionAt, emptyColumns } from '../../src/core/model.js';
import { History } from '../../src/core/commands.js';

function base() {
  const h = new History(createProject({ width: 640, height: 360, fps: 30 })), run = (n, a) => h.run(n, a);
  const { mediaId } = run('add_media', { media: { name: 'a.mp4', path: 'a.mp4', kind: 'video', duration: 20, width: 640, height: 360, fps: 30, hasAudio: false } });
  const ids = [0, 2, 4].map((start) => run('add_clip', { mediaId, start, in: start, duration: 2 }).id);
  return { h, run, ids, at: (id) => h.project.clips.find((c) => c.id === id) };
}
test('magnet delete closes the gap on every track, and keeps tracks in step', () => {
  const { run, ids, at } = base(), title = run('add_text', { content: 'x', start: 4.5, duration: 1 }).id;
  run('delete_clips', { clipIds: [ids[1]], magnet: true }); assert.equal(at(ids[2]).start, 2); assert.ok(Math.abs(at(title).start - 2.5) < 1e-6);
});
test('without the magnet the gap stays, and close_gaps removes it', () => {
  const { h, run, ids, at } = base(); run('delete_clips', { clipIds: [ids[1]] }); assert.equal(at(ids[2]).start, 4); assert.equal(emptyColumns(h.project).length, 1);
  run('close_gaps', {}); assert.equal(at(ids[2]).start, 2); assert.equal(emptyColumns(h.project).length, 0);
});
test('a title over a running video is deleted without moving anything', () => {
  const { run, ids, at } = base(), t = run('add_text', { content: 'x', start: 0.5, duration: 1 }).id; run('delete_clips', { clipIds: [t], magnet: true }); assert.deepEqual(ids.map((i) => at(i).start), [0, 2, 4]);
});
test('a transition covers both sides of the cut', () => {
  const { h, run, ids, at } = base(); run('set_transition', { clipId: ids[1], transition: 'dissolve', duration: 1, lead: 0.5 });
  const on = (id, t) => transitionAt(h.project, at(id), t); assert.ok(on(ids[1], 1.75) || on(ids[0], 1.75)); assert.ok(on(ids[1], 2.25)); assert.ok(!on(ids[1], 2.75)); assert.ok(!on(ids[0], 1.25));
  run('set_transition', { clipId: ids[1], transition: 'wipe_left', duration: 1, lead: 0.5 }); assert.equal(at(ids[1]).transition.type, 'wipe_left'); run('set_transition', { clipId: ids[1], transition: 'none' }); assert.ok(!at(ids[1]).transition);
});
test('live edits are one undo step', () => {
  const { h, run, ids, at } = base(), n = h.undoStack.length, key = {}; for (const x of [0.1, 0.2, 0.3]) h.live(key, () => run('set_clip', { clipIds: [ids[0]], props: { x } }));
  assert.equal(at(ids[0]).props.x, 0.3); assert.equal(h.undoStack.length, n + 1); h.undo(); assert.equal(at(ids[0]).props.x ?? 0, 0);
});
