// Runs the self test in three app windows at once.
// `node tests/app.mjs [path to VideoScrive.exe] [--only=part of a test name]`
import { spawn } from 'node:child_process';
import path from 'node:path';
import { createRequire } from 'node:module';
const args = process.argv.slice(2), only = args.find((a) => a.startsWith('--only=')), exe = args.find((a) => !a.startsWith('--')), N = 3, bin = exe || createRequire(import.meta.url)('electron'), t0 = Date.now();
const one = (n) => new Promise((done) => {
  const c = spawn(bin, [...(exe ? [] : ['.']), '--selftest', `--fixtures=${path.join(import.meta.dirname, 'fixtures')}`, `--part=${n}/${N}`, ...(only ? [only] : [])]); let out = ''; c.stdout.on('data', (d) => (out += d)); c.stderr.on('data', (d) => (out += d));
  const t = setTimeout(() => { out += `\nFAIL part ${n} did not finish in 110 seconds`; c.kill(); }, 110000); c.on('close', (code) => { clearTimeout(t); done({ n, code, lines: out.split(/\r?\n/).filter((l) => /^(PASS|FAIL|SKIP|\[page\])/.test(l)), out }); });
});
const all = await Promise.all(Array.from({ length: N }, (_, i) => one(i + 1))); let bad = 0;
for (const r of all) { console.log(`-- part ${r.n}, exit ${r.code}`); console.log(r.lines.join('\n') || r.out.slice(-1500)); if (r.code || !r.lines.some((l) => l.startsWith('PASS'))) bad++; }
const count = (k) => all.flatMap((r) => r.lines).filter((l) => l.startsWith(k)).length;
console.log(`${count('PASS')} pass (import runs in every part), ${count('FAIL')} fail, ${count('SKIP')} skipped, ${Math.round((Date.now() - t0) / 1000)} seconds`); process.exit(bad ? 1 : 0);
