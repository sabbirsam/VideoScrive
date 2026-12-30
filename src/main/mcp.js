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
// Lean mode: list only the core tools plus find_tools and call_tool, so an AI app does not carry about 130 tool
// descriptions in every message. Every tool still works; the others are looked up when needed.
let lean = true;
export const setLean = (v) => { lean = !!v; };
export const CORE = ['get_project', 'new_project', 'open_project', 'save_project', 'import_media', 'add_clip', 'add_text', 'set_clip', 'set_text', 'delete_clips', 'delete_ranges', 'set_keyframes', 'view_frame', 'contact_sheet', 'run_batch', 'transcribe', 'generate_voiceover', 'list_voice_providers', 'add_motion_scene', 'update_motion_scene', 'motion_scene_templates', 'add_sound', 'add_background_music', 'set_transition', 'picture_in_picture', 'list_content', 'export_video', 'undo', 'get_videoscrive_skill', 'start_screen_recording', 'stop_screen_recording', 'censor_area'];
const FIND = { name: 'find_tools', description: 'Search VideoScrive\'s other tools (effects, colour, audio clean-up, tracking, AI models, multicam, templates and more). Give words to search, or names to get their full input schemas. Then run one with call_tool.', inputSchema: { type: 'object', properties: { search: { type: 'string', description: 'words, for example "blur face" or "stabilize"' }, names: { type: 'array', items: { type: 'string' }, description: 'tool names to get full schemas for' } }, additionalProperties: false }, annotations: { readOnlyHint: true } };
const CALL = { name: 'call_tool', description: 'Run any VideoScrive tool by name, including ones found with find_tools.', inputSchema: { type: 'object', properties: { name: { type: 'string' }, arguments: { type: 'object' } }, required: ['name'], additionalProperties: false } };
function findTools({ search = '', names } = {}) {
  if (names?.length) return text(JSON.stringify(tools.filter((t) => names.includes(t.name)).map((t) => ({ name: t.name, description: t.description, inputSchema: t.inputSchema }))));
  const words = search.toLowerCase().split(/\W+/).filter(Boolean), score = (t) => words.reduce((n, w) => n + (t.name.includes(w) ? 3 : 0) + (t.description.toLowerCase().includes(w) ? 1 : 0), 0);
  const hit = tools.filter((t) => !CORE.includes(t.name)).map((t) => [score(t), t]).filter(([s]) => !words.length || s > 0).sort((a, b) => b[0] - a[0]).slice(0, words.length ? 15 : 200);
  return text(hit.map(([, t]) => `${t.name}: ${t.description.split(/(?<=\.)\s/)[0].slice(0, 140)}`).join('\n') || 'Nothing matched; try other words.');
}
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
const listed = () => (lean ? [...tools.filter((t) => CORE.includes(t.name)), FIND, CALL, CHECK] : [...tools, CHECK]), INFO = { name: 'videoscrive', title: 'VideoScrive video editor' };
// What the bridge needs to greet an AI app while VideoScrive is closed.
export const snapshot = (version) => ({ hello: { capabilities: { tools: {} }, serverInfo: { ...INFO, version }, instructions }, tools: listed() });
function makeServer(version) {
  const s = new Server({ ...INFO, version }, { capabilities: { tools: {} }, instructions });
  s.setRequestHandler(ListToolsRequestSchema, async () => { await gate; return { tools: listed() }; });
  s.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
    await gate; let { name, arguments: args } = params;
    if (name === 'check_job') return settle(args?.jobId); if (name === 'find_tools') return findTools(args);
    if (name === 'call_tool') { name = args?.name; args = args?.arguments; if (name === 'call_tool' || name === 'find_tools') return text('Call that tool directly', true); }
    if (!tools.some((t) => t.name === name)) return text(`Unknown tool "${name}". Use find_tools to search.`, true); return start(name, args || {});
  });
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
// { off: true } tells the bridge that access is switched off, so it says so instead of opening VideoScrive for nothing.
export async function stopServer(file) { fs.writeFileSync(file, '{"off":true}'); if (!web) return; const w = web; web = info = null; w.closeAllConnections(); await new Promise((r) => w.close(r)); }
export const status = () => info;
