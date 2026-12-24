// Started by AI apps. Passes messages between their standard input and output and the running editor, and opens the editor if it is closed.
const fs = require('node:fs'), path = require('node:path'), { spawn } = require('node:child_process'), readline = require('node:readline');
const file = process.argv[2], root = path.join(__dirname, '..', '..'), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const read = () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };
const post = (c, body) => fetch(c.url, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${c.token}` }, body });
let opening;
function open() {
  return (opening ||= (async () => {
    const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
    spawn(process.execPath, /\.asar$/.test(root) ? [] : [root], { detached: true, stdio: 'ignore', env }).unref();
    for (let i = 0; i < 100; i++) { await wait(400); const c = read(); if (c) try { await fetch(c.url); return; } catch {} }
    throw new Error('VideoScrive did not open in time');
  })().finally(() => { opening = null; }));
}
async function send(body) {
  let c = read(); if (!c) throw new Error('AI app access is switched off. In VideoScrive, open the AI menu, choose "Connect AI apps (MCP)" and switch it on.');
  try { return await post(c, body); } catch (e) { if (e.cause?.code !== 'ECONNREFUSED') throw e; await open(); return post(read(), body); }
}
const busy = new Set(), input = readline.createInterface({ input: process.stdin });
input.on('line', (l) => {
  if (!l.trim()) return; let id = null; try { id = JSON.parse(l).id ?? null; } catch {}
  const job = (async () => { try { const r = await send(l), t = await r.text(); if (t && id !== null) process.stdout.write(JSON.stringify(JSON.parse(t)) + '\n'); } catch (e) { if (id !== null) process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, error: { code: -32000, message: e.message } }) + '\n'); } })();
  busy.add(job); job.finally(() => busy.delete(job));
});
input.on('close', async () => { await Promise.allSettled([...busy]); process.exit(0); });
