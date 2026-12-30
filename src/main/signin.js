// Browser sign-in for providers that officially offer it to other apps:
//   Claude      Anthropic's own open source helper (ant, Apache-2.0/MIT) signs in to a Claude Console account.
//               Its files stay in VideoScrive's folder, so other Claude apps on this PC never see this sign-in.
//   OpenRouter  its public sign-in page (OAuth with PKCE), which hands back a normal key.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';

export const SIGN_IN = ['anthropic', 'openrouter'];
const WAIT = 5 * 60e3;
const ANT = { url: 'https://github.com/anthropics/anthropic-cli/releases/download/v2.24.0/ant_2.24.0_windows_amd64.zip', sha256: '5a09a9a1cab197ef3f171223a1534e0812cae797bd0f039f2f06ecb439616377', file: 'ant-2.24.0.exe' };
const stopped = () => new Error('Sign-in stopped');

// ---- Claude
// Settings for the Anthropic SDK, which reads the saved sign-in and renews it by itself.
export function claudeConfig(dir, profile) {
  const c = JSON.parse(fs.readFileSync(path.join(dir, 'configs', `${profile}.json`), 'utf8'));
  return { ...c, authentication: { ...c.authentication, credentials_path: path.join(dir, 'credentials', `${profile}.json`) } };
}
async function helper(tools, onProgress, signal) {
  const exe = path.join(tools, ANT.file); if (fs.existsSync(exe)) return exe;
  fs.mkdirSync(tools, { recursive: true });
  const r = await fetch(ANT.url, { signal }); if (!r.ok) throw new Error(`The Claude sign-in helper could not be downloaded (${r.status})`);
  const total = Number(r.headers.get('content-length')) || 0, parts = []; let got = 0;
  for await (const c of r.body) { parts.push(c); got += c.length; if (total) onProgress(got / total); }
  const zip = Buffer.concat(parts); if (crypto.createHash('sha256').update(zip).digest('hex') !== ANT.sha256) throw new Error('The Claude sign-in helper did not match its checksum, so it was not used');
  const tmp = fs.mkdtempSync(path.join(tools, 'ant-'));
  try {
    fs.writeFileSync(path.join(tmp, 'a.zip'), zip);
    const x = await run(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe'), ['-xf', 'a.zip', 'ant.exe'], { cwd: tmp }); if (x.code) throw new Error('The Claude sign-in helper could not be unpacked');
    fs.renameSync(path.join(tmp, 'ant.exe'), exe);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  return exe;
}
function run(cmd, args, { signal, ...o } = {}) {
  return new Promise((ok, no) => {
    if (signal?.aborted) return no(stopped());
    const p = spawn(cmd, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], ...o }); let out = '';
    p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (out += d)); p.on('error', no); p.on('close', (code) => ok({ code, out }));
    signal?.addEventListener('abort', () => p.kill(), { once: true });
  });
}
// The helper must use only our folder, not keys or profiles set up for other programs.
const antEnv = (dir) => ({ ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^ANTHROPIC_/i.test(k))), ANTHROPIC_CONFIG_DIR: dir });
export async function claudeSignIn({ dir, tools, signal, onProgress = () => {}, onWaiting = () => {}, exe }) {
  exe ||= await helper(tools, onProgress, signal); if (signal?.aborted) throw stopped();
  const profile = 'vs-' + crypto.randomBytes(5).toString('hex'); fs.mkdirSync(dir, { recursive: true }); onWaiting();
  const r = await run(exe, ['auth', 'login', '--profile', profile, '--timeout', '5m'], { env: antEnv(dir), signal });
  const done = !r.code && fs.existsSync(path.join(dir, 'credentials', `${profile}.json`));
  if (!done) { forget(dir, profile); if (signal?.aborted) throw stopped(); throw new Error('Claude sign-in did not finish. ' + (/timed? ?out|deadline/i.test(r.out) ? 'It waited 5 minutes for your browser.' : 'Try again, or add a key instead.')); }
  return { profile };
}
const forget = (dir, profile) => { for (const d of ['configs', 'credentials']) fs.rmSync(path.join(dir, d, `${profile}.json`), { force: true }); };
export async function claudeSignOut({ dir, tools, profile }) {
  const exe = path.join(tools, ANT.file), c = new AbortController(), t = setTimeout(() => c.abort(), 10000);
  try { if (fs.existsSync(exe)) await run(exe, ['auth', 'logout', '--profile', profile], { env: antEnv(dir), signal: c.signal }); } catch { /* offline: the local files still go */ } finally { clearTimeout(t); forget(dir, profile); }
}

// ---- OpenRouter
const page = (t) => `<!doctype html><meta charset="utf-8"><title>VideoScrive</title><body style="font:18px system-ui;background:#14161b;color:#eee;display:grid;place-items:center;height:95vh"><p>${t}</p>`;
export async function openRouterSignIn({ open, signal, onWaiting = () => {}, site = 'https://openrouter.ai', wait = WAIT }) {
  const verifier = crypto.randomBytes(32).toString('base64url'), challenge = crypto.createHash('sha256').update(verifier).digest('base64url'), state = crypto.randomBytes(16).toString('hex');
  const server = http.createServer(); let timer;
  try {
    const code = await new Promise((ok, no) => {
      if (signal?.aborted) return no(stopped());
      signal?.addEventListener('abort', () => no(stopped()), { once: true }); timer = setTimeout(() => no(new Error('Sign-in waited 5 minutes for your browser. Try again.')), wait); server.on('error', no);
      server.on('request', (q, s) => {
        const u = new URL(q.url, 'http://localhost'), c = u.searchParams.get('code'), good = u.pathname === '/callback' && u.searchParams.get('state') === state;
        s.writeHead(good ? 200 : 404, { 'content-type': 'text/html; charset=utf-8', connection: 'close' }); s.end(page(!good ? 'Nothing here.' : c ? 'Done. You can close this tab and go back to VideoScrive.' : 'Sign-in was not finished. Go back to VideoScrive and try again.'));
        if (good) c ? ok(c) : no(new Error('OpenRouter sign-in was not confirmed'));
      });
      server.listen(0, 'localhost', () => {
        const u = new URL('/auth', site); for (const [k, v] of Object.entries({ callback_url: `http://localhost:${server.address().port}/callback`, code_challenge: challenge, code_challenge_method: 'S256', key_label: 'VideoScrive', state })) u.searchParams.set(k, v);
        onWaiting(); Promise.resolve(open(u.href)).catch(no);
      });
    });
    const r = await fetch(new URL('/api/v1/auth/keys', site), { method: 'POST', signal, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code, code_verifier: verifier, code_challenge_method: 'S256' }) }), j = await r.json().catch(() => ({}));
    if (!r.ok || !j.key) throw new Error(`OpenRouter did not give a key (${r.status}). Try again.`);
    return { value: j.key };
  } finally { clearTimeout(timer); server.close(); }
}
