// The VideoScrive skill: a guide that teaches AI agents to make whole videos with VideoScrive.
// It ships inside the app (src/skill/videoscrive) and can be installed into the skill folders agents read.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { shell } from 'electron';
import { claudeFolders } from './connect.js';

const walk = (dir, base = dir, out = []) => { for (const d of fs.readdirSync(dir, { withFileTypes: true })) { const f = path.join(dir, d.name); if (d.isDirectory()) walk(f, base, out); else out.push({ path: path.relative(base, f).replace(/\\/g, '/'), text: fs.readFileSync(f, 'utf8') }); } return out; };
// Claude Code, its extra accounts on this PC (.claude-work and so on), and the folder other agents read.
export const targets = () => Object.fromEntries([['claude', '.claude'], ...claudeFolders(os.homedir()).map((d) => path.basename(d)).filter((n) => n !== '.claude').map((n) => [n.slice(1), n]), ['agents', '.agents']].map(([k, d]) => [k, path.join(os.homedir(), d, 'skills', 'videoscrive')]));

export function handlers({ ROOT, whereNote }) {
  const src = path.join(ROOT, 'skill', 'videoscrive'), files = () => [...walk(src), ...(whereNote ? [{ path: 'LOCATION.md', text: whereNote() }] : [])];
  return {
    'skill:files': () => ({ name: 'videoscrive', files: files() }),
    'skill:status': () => Object.fromEntries(Object.entries(targets()).map(([k, f]) => [k, { path: f, installed: fs.existsSync(path.join(f, 'SKILL.md')) }])),
    // Writes only into the known skill folders, never anywhere a caller names.
    'skill:install': () => {
      const done = {};
      for (const [t, to] of Object.entries(targets())) { for (const f of files()) { const out = path.join(to, f.path); fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, f.text); } done[t] = to; }
      return done;
    },
    // The place note is refreshed at every start, only where the skill is already installed.
    'skill:where': () => { for (const d of Object.values(targets())) { const f = path.join(d, 'LOCATION.md'); try { if (fs.existsSync(path.join(d, 'SKILL.md')) && (!fs.existsSync(f) || fs.readFileSync(f, 'utf8') !== whereNote())) fs.writeFileSync(f, whereNote()); } catch { /* a locked folder is no reason to stop */ } } },
    'skill:open': (t = 'claude') => { const d = targets()[t]; if (!d || !fs.existsSync(d)) throw new Error('Install the skill first'); return shell.openPath(d); },
  };
}
