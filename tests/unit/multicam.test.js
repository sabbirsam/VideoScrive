import test from 'node:test'; import assert from 'node:assert/strict';
import { envelope, correlate, angleLabel, readLabel, pickLoudest, pickRotating } from '../../src/core/multicam.js';

// Repeatable random numbers.
const noise = (n, seed = 1) => { let s = seed; return Float64Array.from({ length: n }, () => (s = (s * 48271) % 2147483647) / 2147483647); };

test('finds how much later a recording started', () => {
  const room = noise(5000), late = correlate(room, room.slice(730, 4000));
  assert.ok(Math.abs(late.lag - 730) < 0.01, `${late.lag}`); assert.ok(late.score > 0.99); assert.ok(late.second < 0.3);
  const early = correlate(room.slice(412), room);
  assert.ok(Math.abs(early.lag + 412) < 0.01, `${early.lag}`);
});
test('still finds it with another microphone level and extra noise', () => {
  const room = noise(4000), hiss = noise(3000, 9), other = Float64Array.from(hiss, (v, i) => 0.3 * room[i + 250] + 0.1 * v + 0.2);
  const r = correlate(room, other);
  assert.ok(Math.abs(r.lag - 250) < 0.1, `${r.lag}`); assert.ok(r.score > 0.8 && r.score <= 1);
});
test('gives no confidence for unrelated, flat or missing sound, and respects the search limit', () => {
  assert.ok(correlate(noise(3000), noise(3000, 7), { minOverlap: 750 }).score < 0.2);
  assert.equal(correlate(new Float64Array(500), noise(500)).score, 0);
  assert.equal(correlate([], noise(500)).score, 0);
  const room = noise(3000);
  assert.ok(Math.abs(correlate(room, room.slice(900), { maxLag: 100 }).lag) <= 101);
});
test('loudness envelope', () => {
  const e = envelope(Int16Array.from([16384, -16384, 0, 0, 5]), 2);
  assert.deepEqual([...e], [0.5, 0]);
});
test('labels and angle choice', () => {
  assert.deepEqual(readLabel(angleLabel('Talk · 2', 3)), { name: 'Talk · 2', angle: 3 });
  assert.equal(readLabel('Intro'), null); assert.equal(readLabel(undefined), null);
  // A slightly louder angle does not take over; a clearly louder one does; missing footage is skipped.
  assert.deepEqual(pickLoudest([[0.5, 0.1], [0.5, 0.52], [0.1, 0.6], [0.4, null]]), [1, 1, 2, 1]);
  assert.deepEqual(pickRotating([[true, true, true], [true, true, true], [true, true, false], [false, true, true]]), [1, 2, 1, 2]);
});
