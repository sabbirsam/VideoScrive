// Fits a music file to a length: loops it with short crossfades when it is too short, trims it when too long, and fades the end.
import path from 'node:path';
import fs from 'node:fs';

export function handlers({ media, allow }) {
  return {
    'music:fit': async ({ file, seconds, fade = 2 }) => {
      const m = await media.probe(file); if (!m.duration) throw new Error('That file has no length');
      if (!(seconds > 0.5 && seconds <= 3 * 3600)) throw new Error('Give a length between half a second and three hours');
      const out = path.join(media.dir(), `fit-${path.basename(file).replace(/\.[^.]+$/, '').replace(/[^\w-]+/g, '_').slice(0, 40)}-${Math.round(seconds * 10)}.m4a`);
      if (!fs.existsSync(out)) {
        const loops = Math.max(1, Math.ceil(seconds / Math.max(1, m.duration - 1))), x = Math.min(1, m.duration / 4), ins = [], parts = [];
        for (let i = 0; i < loops; i++) { ins.push('-i', file); parts.push(`[${i}:a:0]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo[p${i}]`); }
        let last = 'p0'; for (let i = 1; i < loops; i++) { parts.push(`[${last}][p${i}]acrossfade=d=${x}:c1=tri:c2=tri[q${i}]`); last = `q${i}`; }
        const f = Math.min(fade, seconds / 3); parts.push(`[${last}]atrim=0:${seconds},afade=t=out:st=${Math.max(0, seconds - f)}:d=${f}[o]`);
        await media.run(['-y', ...ins, '-filter_complex', parts.join(';'), '-map', '[o]', '-c:a', 'aac', '-b:a', '192k', out]);
      }
      const r = await media.probe(out); allow(r.path); return r;
    },
  };
}
