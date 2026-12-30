// Runs tests/app.mjs while holding a lock, so several workers never run the self test at the same time.
// node tests/locked.mjs [same arguments as tests/app.mjs]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
const lock = path.join(os.tmpdir(), 'wvs-selftest.lock');
const t0 = Date.now();
for (;;) {
  try { fs.mkdirSync(lock); break; } catch {
    try { if (Date.now() - fs.statSync(lock).mtimeMs > 15 * 60e3) { fs.rmSync(lock, { recursive: true, force: true }); continue; } } catch {}
    if (Date.now() - t0 > 60 * 60e3) { console.error('Waited an hour for the self test lock'); process.exit(2); }
    await new Promise((r) => setTimeout(r, 3000));
  }
}
let code = 1;
try { code = spawnSync(process.execPath, [path.join(import.meta.dirname, 'app.mjs'), ...process.argv.slice(2)], { stdio: 'inherit' }).status ?? 1; }
finally { fs.rmSync(lock, { recursive: true, force: true }); }
process.exit(code);
