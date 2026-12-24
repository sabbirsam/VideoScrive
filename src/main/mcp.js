// Lets AI apps on this PC (Claude, Cursor, VS Code, Codex, Gemini and others) use every editing tool, through the Model Context Protocol.
import http from 'node:http';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { ListToolsRequestSchema, CallToolRequestSchema } from '@modelcontextprotocol/sdk/types.js';

const PORT = 47821, WAIT = 40000; // AI apps usually give up on a call after 60 seconds
let web, info, ask, tools, toolsReady, instructions = '', nextJob = 1, line = Promise.resolve();
const jobs = new Map(), gate = new Promise((r) => { toolsReady = r; });
export const setTools = (o) => { tools = o.tools; instructions = o.instructions; toolsReady(); };
const CHECK = { name: 'check_job', description: 'Get the result of a slow task that answered with a jobId. Waits up to 40 seconds, so call it again while the status is running.', inputSchema: { type: 'object', properties: { jobId: { type: 'string', description: 'the jobId you were given' } }, required: ['jobId'], additionalProperties: false }, annotations: { readOnlyHint: true } };

const text = (s, isError) => ({ content: [{ type: 'text', text: s }], ...(isError && { isError: true }) });
async function settle(id) {
  const j = jobs.get(id); if (!j) return text(`There is no job "${id}"`, true);
  let timer; const late = new Promise((r) => { timer = setTimeout(() => r(null), WAIT); }), v = await Promise.race([j.done, late]); clearTimeout(timer);
  if (!v) return text(JSON.stringify({ status: 'running', jobId: id, tool: j.name, note: 'Call check_job with this jobId to get the result.' }));
  jobs.delete(id); return v;
}
function start(name, args) {
  // One call at a time, in order, so two AI apps cannot mix up each other's edits.
  const id = `job${nextJob++}`, done = line.then(() => ask(name, args)).then((v) => { const { image, text: note, ...rest } = v || {}; return { content: [...(image ? [{ type: 'image', data: image.data, mimeType: image.mime }] : []), { type: 'text', text: note || JSON.stringify(rest) }] }; }, (e) => text(e.message, true));
  line = done; jobs.set(id, { name, done }); if (jobs.size > 50) jobs.delete(jobs.keys().next().value); return settle(id);
}
function makeServer(version) {
  const s = new Server({ name: 'videoscrive', title: 'VideoScrive video editor', version }, { capabilities: { tools: {} }, instructions });
  s.setRequestHandler(ListToolsRequestSchema, async () => { await gate; return { tools: [...tools, CHECK] }; });
  s.setRequestHandler(CallToolRequestSchema, async ({ params }) => { await gate; if (params.name === 'check_job') return settle(params.arguments?.jobId); if (!tools.some((t) => t.name === params.name)) return text(`Unknown tool "${params.name}"`, true); return start(params.name, params.arguments || {}); });
  return s;
}
const same = (a, b) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && crypto.timingSafeEqual(x, y); };

// `call(name, args)` runs a tool in the editor window. The address and password are kept in `file` for the bridge.
export async function startServer({ file, version, call }) {
  if (web) return info; ask = call; await gate;
  let token; try { token = JSON.parse(fs.readFileSync(file, 'utf8')).token; } catch {} token ||= crypto.randomBytes(32).toString('base64url');
  const server = http.createServer(async (req, res) => {
    const no = (code, m) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify({ jsonrpc: '2.0', error: { code: -32000, message: m }, id: null })); };
    // A web page must never be able to reach the editor, even through a trick domain name.
    if (req.headers.origin || !/^(127\.0\.0\.1|localhost):\d+$/.test(req.headers.host || '')) return no(403, 'Not allowed');
    if (!same(req.headers.authorization || '', `Bearer ${token}`)) return no(401, 'Wrong or missing password');
    if (new URL(req.url, 'http://x').pathname !== '/mcp') return no(404, 'Not found'); if (req.method !== 'POST') return no(405, 'Use POST');
    const s = makeServer(version), t = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true }); res.on('close', () => { t.close(); s.close(); });
    try { await s.connect(t); await t.handleRequest(req, res); } catch (e) { if (!res.headersSent) no(500, e.message); }
  });
  let port = PORT; for (; ; port++) { const err = await new Promise((r) => { server.once('error', r); server.listen(port, '127.0.0.1', () => { server.off('error', r); r(null); }); }); if (!err) break; if (!['EADDRINUSE', 'EACCES'].includes(err.code) || port > PORT + 30) throw err; }
  web = server; info = { url: `http://127.0.0.1:${port}/mcp`, token }; fs.writeFileSync(file, JSON.stringify(info), { mode: 0o600 }); return info;
}
export async function stopServer(file) { fs.rmSync(file, { force: true }); if (!web) return; const w = web; web = info = null; w.closeAllConnections(); await new Promise((r) => w.close(r)); }
export const status = () => info;
