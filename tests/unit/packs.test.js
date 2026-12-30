import test from 'node:test'; import assert from 'node:assert/strict';
import { writeZip, readZip, crc32 } from '../../src/main/zip.js';
import { safeEntry, inspectPack, sortLoose } from '../../src/main/feat-packs.js';
import { parseEffect, parseFilter, parseTitle, parseScene } from '../../src/main/content.js';

test('zip: what is written reads back the same, stored and deflated', () => {
  const big = Buffer.from('x'.repeat(5000)), small = Buffer.from([1, 2, 3]);
  const back = readZip(writeZip([{ name: 'effects/a.json', data: big }, { name: 'b.bin', data: small }]));
  assert.equal(back.length, 2); assert.deepEqual(back[0].data, big); assert.deepEqual(back[1].data, small); assert.equal(back[0].name, 'effects/a.json');
  assert.equal(crc32(Buffer.from('123456789')), 0xcbf43926);
  assert.throws(() => readZip(Buffer.from('not a zip at all, just text')), /not a zip/);
});

test('pack paths: only known folders and file types, never outside the pack', () => {
  assert.equal(safeEntry('effects/glow.json'), 'effects/glow.json');
  assert.equal(safeEntry('luts\\film\\warm.cube'), 'luts/film/warm.cube');
  assert.equal(safeEntry('pack.json'), 'pack.json');
  for (const bad of ['../evil.json', 'effects/../../x.json', 'C:/Windows/x.json', 'effects/run.exe', 'scripts/a.js', 'evil.json', 'fonts/a.dll']) assert.equal(safeEntry(bad), null, bad);
});

test('pack items are checked: effects need fx(), filters need known values, scenes need html', () => {
  const fx = parseEffect({ name: 'Sepia Pop', glsl: 'vec4 fx(vec2 uv){return T(uv);}', params: [['amount', 'Amount', 0, 1, 0.5], { key: 'bad key!', min: 0 }] }, 'x.json');
  assert.equal(fx.id, 'my_sepia_pop'); assert.equal(fx.params.length, 1); assert.equal(fx.params[0].def, 0.5);
  assert.equal(parseEffect({ glsl: 'void main(){}' }, 'x.json'), null);
  assert.equal(parseEffect({ glsl: '#extension GL_X : enable\nvec4 fx(vec2 uv){return T(uv);}' }, 'x.json'), null);
  const f = parseFilter({ name: 'Warm', props: { temperature: 3, contrast: 0.2, nonsense: 9 } }, 'x.json');
  assert.deepEqual(f.props, { temperature: 1, contrast: 0.2 }); assert.equal(parseFilter({ props: { nonsense: 1 } }, 'x.json'), null);
  assert.deepEqual(parseTitle({ name: 'Gold', style: { color: '#ffd700', size: '90', evil: 'x' } }, 'x.json').style, { color: '#ffd700', size: 90 });
  assert.equal(parseScene({ name: 'No html' }, 'x.json'), null);
});

test('inspecting a pack keeps good files and skips the rest', () => {
  const zip = writeZip([
    { name: 'pack.json', data: JSON.stringify({ name: 'Demo' }) },
    { name: 'effects/ok.json', data: JSON.stringify({ name: 'Ok', glsl: 'vec4 fx(vec2 uv){return T(uv);}' }) },
    { name: 'effects/broken.json', data: '{not json' },
    { name: 'filters/warm.json', data: JSON.stringify({ name: 'Warm', props: { temperature: 0.3 } }) },
    { name: '../escape.json', data: '{}' }, { name: 'tools/run.exe', data: 'MZ' },
  ]);
  const r = inspectPack(zip);
  assert.equal(r.manifest.name, 'Demo'); assert.deepEqual(r.counts, { effects: 1, filters: 1 }); assert.equal(r.skipped.length, 3);
});

test('free asset packs without our folders are sorted by file type', () => {
  const zip = writeZip([
    { name: 'Cinematic LUTs/Teal Orange.cube', data: 'LUT_3D_SIZE 2\n0 0 0\n1 0 0\n0 1 0\n1 1 0\n0 0 1\n1 0 1\n0 1 1\n1 1 1\n' },
    { name: 'SFX/Whoosh 1.wav', data: Buffer.alloc(2000) }, { name: 'Music/Long Track.mp3', data: Buffer.alloc(2e6) },
    { name: 'Stickers/star.png', data: Buffer.from([137, 80, 78, 71]) }, { name: 'Fonts/Cool.ttf', data: Buffer.alloc(10) },
    { name: 'anim/heart.json', data: JSON.stringify({ v: '5', fr: 30, w: 100, h: 100, layers: [] }) },
    { name: '__MACOSX/._star.png', data: 'x' }, { name: 'readme.pdf', data: 'x' }, { name: 'setup.exe', data: 'MZ' },
  ]);
  const r = inspectPack(zip);
  assert.deepEqual(r.counts, { luts: 1, sound_effects: 1, music: 1, stickers: 1, fonts: 1, lottie: 1 });
  assert.ok(r.ok.some((x) => x.rel === 'luts/Cinematic LUTs/Teal Orange.cube'));
  assert.equal(sortLoose('../x.cube', Buffer.alloc(1)), null); assert.equal(r.skipped.length, 3);
});
