import test from 'node:test';
import assert from 'node:assert/strict';
import { createProject, expand } from '../../src/core/model.js';
import { History } from '../../src/core/commands.js';
import { audioMix, clipFilters, bandFilters, streamOf, EQ_BANDS, EQ_PRESETS } from '../../src/core/audio.js';
import { parseProbe } from '../../src/main/media.js';

const start = (media = {}) => { const h = new History(createProject({})), { mediaId } = h.run('add_media', { media: { kind: 'video', name: 'a.mp4', path: '/a.mp4', duration: 10, width: 640, height: 360, fps: 30, hasAudio: true, ...media } }), { id } = h.run('add_clip', { mediaId, start: 0 }); return [h, id, () => h.project.clips.find((c) => c.id === id)]; };

test('bands become one peaking filter per non-zero band', () => {
  const bands = [0, 0, 12, 0, 0, 0, 0, -3.5, 0, 0];
  assert.deepEqual(bandFilters({ bands }), ['equalizer=f=125:t=q:w=1.41:g=12', 'equalizer=f=4000:t=q:w=1.41:g=-3.5']);
  assert.deepEqual(bandFilters({ low: 0 }), []);
  assert.equal(EQ_BANDS.length, 10);
  for (const [k, v] of Object.entries(EQ_PRESETS)) assert.ok(v.length === 10 && v.every((g) => g >= -12 && g <= 12), k);
});

test('a project without bands or a chosen track gives the same filters as before', () => {
  const [h, , clip] = start(), c = clip();
  assert.equal(c.eq.bands, undefined);
  const old = { ...c, eq: { low: 3, mid: -2, high: 1 } };
  assert.match(clipFilters(old), /bass=g=3:f=200,equalizer=f=1000:t=q:w=0\.8:g=-2,treble=g=1:f=4000,volume=/);
  assert.equal(clipFilters({ ...c, eq: { low: 0, mid: 0, high: 0, bands: Array(10).fill(0) } }), clipFilters(c));
  assert.ok(audioMix(h.project, 5).filter.includes('[0:a:0]'));
});

test('set_eq applies presets and bands, and refuses bad input', () => {
  const [h, id, clip] = start();
  h.run('set_clip', { clipIds: [id], eq: { low: 4 } });
  h.run('set_eq', { clipIds: [id], bands: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0] });
  assert.equal(clip().eq.low, 4);
  h.run('set_eq', { clipIds: [id], preset: 'Telephone' });
  assert.deepEqual(clip().eq, { low: 0, mid: 0, high: 0, bands: EQ_PRESETS.Telephone });
  assert.ok(audioMix(h.project, 5).filter.includes('equalizer=f=31:t=q:w=1.41:g=-12'));
  h.run('set_clip', { clipIds: [id], eq: { bands: Array(10).fill(2) } });
  assert.deepEqual(clip().eq.bands, Array(10).fill(2));
  for (const a of [{ clipIds: [id] }, { clipIds: [id], bands: [1, 2] }, { clipIds: [id], bands: Array(10).fill(13) }, { clipIds: [id], preset: 'Nope' }]) assert.throws(() => h.run('set_eq', a));
  assert.throws(() => h.run('set_clip', { clipIds: [id], eq: { bands: [1] } }));
});

test('the chosen sound track is used by the mix and kept when detaching', () => {
  const [h, id, clip] = start({ audioStreams: [{ index: 0, channels: 1 }, { index: 1, channels: 2 }] });
  h.run('set_clip', { clipIds: [id], audioStream: 1 });
  assert.ok(audioMix(h.project, 5).filter.includes('[0:a:1]'));
  for (const audioStream of [2, 0.5, -1]) assert.throws(() => h.run('set_clip', { clipIds: [id], audioStream }));
  const d = h.run('detach_audio', { clipId: id });
  assert.equal(h.project.clips.find((c) => c.id === d.id).audioStream, 1);
  assert.equal(streamOf(clip(), { audioStreams: [{}] }), 0); // the file behind the clip was swapped
});

test('a compound clip keeps the bands', () => {
  const [h, id] = start();
  h.run('set_eq', { clipIds: [id], preset: 'Rock' });
  h.run('make_compound', { clipIds: [id] });
  const flat = expand(h.project).clips.find((c) => c.mediaId);
  assert.deepEqual(flat.eq.bands, EQ_PRESETS.Rock);
});

test('probe lists every sound track with channels, language and title', () => {
  const m = parseProbe(`Input #0, mov, from 'a.mp4':
  Duration: 00:00:03.00, start: 0.000000, bitrate: 100 kb/s
  Stream #0:0[0x1](und): Video: h264 (High), yuv420p(progressive), 320x180 [SAR 1:1 DAR 16:9], 30 fps (default)
  Stream #0:1[0x2](eng): Audio: aac (LC) (mp4a / 0x6134706D), 44100 Hz, mono, fltp, 69 kb/s (default)
    Metadata:
      handler_name    : SoundHandler
  Stream #0:2[0x3](fra): Audio: ac3, 48000 Hz, 5.1(side), fltp, 448 kb/s
    Metadata:
      title           : Commentary
  Stream #0:3: Audio: pcm_s16le, 48000 Hz, stereo, s16, 1536 kb/s
`, '/a.mp4');
  assert.deepEqual(m.audioStreams, [{ index: 0, channels: 1, language: 'eng' }, { index: 1, channels: 6, language: 'fra', title: 'Commentary' }, { index: 2, channels: 2 }]);
});
