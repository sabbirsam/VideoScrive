import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import { spawn } from 'node:child_process';
import { connectApps, connectInfo, locationNote } from '../../src/main/connect.js';
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'vs-connect-')), put = (f, t) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); }, json = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const command = 'C:\\My Apps (1)\\VideoScrive.exe', args = ['C:\\My Apps (1)\\bridge.cjs', 'C:\\d\\mcp.json'];

test('connects every AI app found, keeps what was there, and leaves unreadable files alone', async () => {
  const root = tmp(), home = path.join(root, 'home'), roaming = path.join(root, 'roaming'), local = path.join(root, 'local'), ran = [];
  const store = path.join(local, 'Packages', 'Claude_x', 'LocalCache', 'Roaming', 'Claude'); fs.mkdirSync(store, { recursive: true });
  put(path.join(home, '.cursor', 'mcp.json'), '{"mcpServers":{"other":{"command":"x"}}}'); put(path.join(home, '.gemini', 'settings.json'), '{ // note\n}'); put(path.join(home, '.codex', 'config.toml'), 'model = "a"\n\n[mcp_servers.videoscrive]\ncommand = "old"\n\n[mcp_servers.videoscrive.env]\nX = "1"\n\n[other]\nb = 2\n');
  put(path.join(home, '.claude', 'x'), ''); put(path.join(home, '.claude-work', '.claude.json'), '{}'); fs.mkdirSync(path.join(home, '.claude-empty'));
  const go = () => connectApps({ command, args, home, roaming, local, run: async (line, env) => { ran.push([line.split(' ').slice(0, 3).join(' '), env?.CLAUDE_CONFIG_DIR && path.basename(env.CLAUDE_CONFIG_DIR)]); return { code: 0 }; } });
  const by = Object.fromEntries((await go()).map((r) => [r.app, r]));
  assert.equal(json(path.join(store, 'claude_desktop_config.json')).mcpServers.videoscrive.command, command);
  const cur = json(path.join(home, '.cursor', 'mcp.json')); assert.equal(cur.mcpServers.other.command, 'x'); assert.deepEqual(cur.mcpServers.videoscrive.args, args); assert.ok(fs.existsSync(path.join(home, '.cursor', 'mcp.json.before-videoscrive')));
  assert.equal(by['Gemini CLI'].ok, false); assert.equal(fs.readFileSync(path.join(home, '.gemini', 'settings.json'), 'utf8'), '{ // note\n}');
  const toml = fs.readFileSync(path.join(home, '.codex', 'config.toml'), 'utf8'); assert.ok(toml.includes('model = "a"') && toml.includes('[other]\nb = 2') && !toml.includes('old') && !toml.includes('videoscrive.env') && toml.split('[mcp_servers.videoscrive]').length === 2);
  assert.equal(by['VS Code'], undefined); assert.deepEqual(ran.filter((r) => r[0] === 'claude mcp add').map((r) => r[1]), [undefined, '.claude-work']); assert.equal(by['Claude Code'].note, 'connected, 2 accounts');
  assert.equal((await go()).find((r) => r.app === 'Codex').note, 'already connected'); fs.rmSync(root, { recursive: true });
});
test('the place note holds the real paths and no password', () => {
  const t = locationNote({ command, args, version: '1' }); assert.ok(t.includes(`Start-Process "${command}"`) && t.includes(connectInfo(command, args).claudeCode) && !/Bearer|token/.test(t));
});
const talk = (file, lines) => new Promise((ok) => { const p = spawn(process.execPath, [path.join(import.meta.dirname, '../../src/main/mcp-bridge.cjs'), file]); let out = ''; p.stdout.on('data', (d) => (out += d)); p.on('close', () => ok(out.trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)))); p.stdin.end(lines.map((l) => JSON.stringify({ jsonrpc: '2.0', ...l })).join('\n') + '\n'); });
test('bridge: greets while VideoScrive is closed, says when access is off, and passes calls on when it is open', async () => {
  const d = tmp(), f = path.join(d, 'mcp.json'); put(path.join(d, 'mcp-cache.json'), JSON.stringify({ hello: { capabilities: { tools: {} }, serverInfo: { name: 'videoscrive', version: '1' }, instructions: 'hi' }, tools: [{ name: 'get_project' }] })); put(f, '{"off":true}');
  const t0 = Date.now(), r = await talk(f, [{ id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } }, { method: 'notifications/initialized' }, { id: 2, method: 'tools/list' }, { id: 3, method: 'tools/call', params: { name: 'get_project' } }]), by = Object.fromEntries(r.map((x) => [x.id, x]));
  assert.equal(r.length, 3); assert.equal(by[1].result.instructions, 'hi'); assert.equal(by[2].result.tools.length, 1); assert.match(by[3].error.message, /switched off/); assert.ok(Date.now() - t0 < 5000);
  const s = http.createServer(async (q, a) => { let b = ''; for await (const c of q) b += c; a.end(q.headers.authorization === 'Bearer T' ? JSON.stringify({ jsonrpc: '2.0', id: JSON.parse(b).id, result: { live: true } }) : '{}'); }); await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  put(f, JSON.stringify({ url: `http://127.0.0.1:${s.address().port}/mcp`, token: 'T' })); assert.equal((await talk(f, [{ id: 9, method: 'tools/call' }]))[0].result.live, true); s.closeAllConnections(); s.close(); fs.rmSync(d, { recursive: true });
});
