import test from 'node:test'; import assert from 'node:assert/strict';
import { renderSound, toWav, SOUND_PRESETS } from '../../src/core/synth.js';

test('every preset makes a short, audible sound without clipping', () => {
  for (const [name, r] of Object.entries(SOUND_PRESETS)) {
    const s = renderSound(r); let peak = 0, sum = 0; for (const v of s) { peak = Math.max(peak, Math.abs(v)); sum += v * v; }
    assert.ok(s.length > 48000 * 0.01 && s.length < 48000 * 5, `${name} length ${s.length}`); assert.ok(peak <= 1 && peak > 0.3, `${name} peak ${peak}`); assert.ok(Math.sqrt(sum / s.length) > 0.01, `${name} is silent`);
  }
});
test('recipes are deterministic, limited to 30 s, and need layers', () => {
  const a = renderSound(SOUND_PRESETS['Keyboard Typing']), b = renderSound(SOUND_PRESETS['Keyboard Typing']); assert.deepEqual(a.slice(0, 2000), b.slice(0, 2000));
  assert.equal(renderSound({ duration: 999, layers: [{ wave: 'sine', freq: 440, hold: 60 }] }).length, 48000 * 30);
  assert.throws(() => renderSound({ layers: [] }), /at least one layer/);
});
test('wav header and size', () => {
  const w = toWav(new Float32Array(480)); assert.equal(String.fromCharCode(...w.slice(0, 4)), 'RIFF'); assert.equal(w.length, 44 + 960);
  assert.equal(new DataView(w.buffer).getUint32(24, true), 48000);
});
