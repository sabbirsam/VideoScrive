// Feature: multicam, main process side. Reads the sound of the angles with FFmpeg.
import { envelope, correlate } from '../core/multicam.js';

const RATE = 8000;

export function handlers(ctx) {
  const { media, send } = ctx;
  // Loudness of a part of a file, `per` values a second. Empty when it has no sound.
  async function loud(file, start, duration, per) {
    await media.probe(file);
    const parts = [];
    await media.run(['-ss', String(start), '-t', String(duration), '-i', file, '-map', '0:a:0?', '-vn', '-ac', '1', '-ar', String(RATE), '-f', 's16le', '-'], { raw: (d) => parts.push(d), ok: true });
    const bytes = Buffer.concat(parts), samples = new Int16Array(bytes.length >> 1);
    for (let i = 0; i < samples.length; i++) samples[i] = bytes.readInt16LE(i * 2);
    return envelope(samples, RATE / per);
  }
  return {
    // How many seconds after the first file each of the others started recording.
    'multicam:sync': async ({ files, maxOffset = 60, seconds = 300 }) => {
      const PER = 200, sound = [];
      for (const [i, f] of files.entries()) {
        sound.push(f.hasAudio ? await loud(f.path, f.start || 0, Math.min(seconds, f.duration), PER) : []);
        send('job', { kind: 'Listening to the angles', x: (i + 1) / (files.length + 1) });
      }
      return sound.map((s, i) => {
        if (!i) return { offset: 0, confidence: 1, method: 'reference' };
        if (!sound[0].length || !s.length) return { offset: 0, confidence: 0, method: 'start', why: 'no sound' };
        const c = correlate(sound[0], s, { maxLag: Math.round(maxOffset * PER), minOverlap: Math.max(2 * PER, Math.round(Math.min(sound[0].length, s.length) / 4)), guard: PER });
        const confidence = +c.score.toFixed(3);
        if (confidence < 0.35) return { offset: 0, confidence, method: 'start', why: 'the sound does not match well enough' };
        return { offset: +(c.lag / PER).toFixed(3), confidence, method: 'audio', ...(c.second > c.score * 0.95 && { why: 'the sound repeats, so check this angle by eye' }) };
      });
    },
    // Loudness ten times a second from the start of a file.
    'multicam:levels': async ({ file, duration }) => Array.from(await loud(file, 0, duration, 10)),
  };
}
