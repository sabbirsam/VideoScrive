// Started by AI apps. Passes messages between their standard input and output and the running editor.
// Starting an AI app must not pop VideoScrive up, so while it is closed the greeting and the tool list are answered from
// what it saved last time (mcp-cache.json). The first real tool call opens it.
const fs = require('node:fs'), path = require('node:path'), { spawn } = require('node:child_process'), readline = require('node:readline');
const file = process.argv[2], root = path.join(__dirname, '..', '..'), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const json = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } }, read = () => json(file);
const HOW = 'in VideoScrive open AI, "Connect AI apps (MCP)" and switch it on, or run VideoScrive.exe --setup-ai once.';
const post = (c, body) => fetch(c.url, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${c.token}` }, body });
function launch() {
  const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
  // Through Explorer, like a double click: started directly from a Microsoft Store app (Claude Desktop), VideoScrive would get that app's private copy of the settings folder.
  if (/\.asar$/.test(root)) spawn(path.join(process.env.SystemRoot || 'C:\\Windows', 'explorer.exe'), [process.execPath], { detached: true, stdio: 'ignore', env }).unref();
  else spawn(process.execPath, [root], { detached: true, stdio: 'ignore', env }).unref();
}
let opening;
function open() {
  return (opening ||= (async () => {
    launch();
    for (let i = 0; i < 100; i++) { await wait(400); const c = read(); if (c?.off) throw new Error('AI access is switched off: ' + HOW); if (c) try { await fetch(c.url); return; } catch {} }
    throw new Error('VideoScrive did not answer. If AI access is off: ' + HOW);
  })().finally(() => { opening = null; }));
}
function saved(m) {
  const c = json(path.join(path.dirname(file), 'mcp-cache.json'));
  if (m.method === 'ping') return {};
  if (c && m.method === 'initialize') return { protocolVersion: m.params?.protocolVersion || '2025-06-18', ...c.hello };
  if (c && m.method === 'tools/list') return { tools: c.tools };
}
async function send(m, body) {
  let c = read();
  if (c && !c.off) try { const t = await (await post(c, body)).text(); return t && JSON.parse(t); } catch (e) { if (e.cause?.code !== 'ECONNREFUSED') throw e; }
  if (m.id === undefined) return null; // only a notice: nothing to open the editor for
  const known = saved(m); if (known) return { jsonrpc: '2.0', id: m.id, result: known };
  if (c?.off) throw new Error('AI access is switched off: ' + HOW);
  await open(); return JSON.parse(await (await post(read(), body)).text());
}
const busy = new Set(), input = readline.createInterface({ input: process.stdin });
input.on('line', (l) => {
  l = l.replace(/^\uFEFF/, ''); if (!l.trim()) return; let m; try { m = JSON.parse(l); } catch { process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Each line must be one JSON-RPC message' } }) + '\n'); return; }
  const job = (async () => { try { const r = await send(m, l); if (r && m.id !== undefined) process.stdout.write(JSON.stringify(r) + '\n'); } catch (e) { if (m.id !== undefined) process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: m.id, error: { code: -32000, message: e.message } }) + '\n'); } })();
  busy.add(job); job.finally(() => busy.delete(job));
});
input.on('close', async () => { await Promise.allSettled([...busy]); process.exit(0); });
