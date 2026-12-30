// Feature: lottie, main process side. Reads a sticker file and remembers which video it was already turned into.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export function handlers({ media, allow, data, readJson, writeJson }) {
  const index = () => data('lottie-cache.json');
  return {
    // Only Lottie files come back: anything else is refused, whatever its name.
    'lottie:read': async ({ file, look }) => {
      if (!path.isAbsolute(file) || !/\.json$/i.test(file)) throw new Error('A sticker is a Lottie .json file');
      let st; try { st = fs.statSync(file); } catch { throw new Error('File not found: ' + file); }
      if (st.size > 3e6) throw new Error('That sticker file is too large');
      const text = fs.readFileSync(file, 'utf8'); let j; try { j = JSON.parse(text); } catch {}
      if (!(j?.layers && j.fr > 0 && j.w > 0 && j.h > 0)) throw new Error('That file is not a Lottie animation');
      const key = crypto.createHash('sha1').update([path.resolve(file), st.size, st.mtimeMs, look].join('|')).digest('hex').slice(0, 20);
      const made = readJson(index(), {})[key];
      return { text, key, made: made && fs.existsSync(made) ? allow(made) : null };
    },
    'lottie:keep': async ({ key, file }) => {
      if (path.dirname(path.resolve(file)) !== path.resolve(media.dir()) || !fs.existsSync(file)) throw new Error('Not allowed');
      writeJson(index(), { ...readJson(index(), {}), [key]: file });
      return true;
    },
  };
}
