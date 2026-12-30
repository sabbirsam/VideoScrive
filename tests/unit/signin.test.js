import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import crypto from 'node:crypto';
import { PRESETS, chat, listModels } from '../../src/main/ai.js';
import { MODELS, KEY_PAGES, modelList, chatModels, newKeys } from '../../src/main/models.js';
import { SIGN_IN, claudeConfig, openRouterSignIn } from '../../src/main/signin.js';

test('every provider with a key page has models and a ready choice before a key is added', () => {
  for (const id of Object.keys(KEY_PAGES)) { assert.ok(MODELS[id].length > 1, id); assert.ok(MODELS[id].includes(PRESETS[id].model), id); }
  assert.equal(PRESETS.ollama.model, undefined); assert.ok(SIGN_IN.every((id) => PRESETS[id]));
  assert.deepEqual(modelList('deepseek', ['new-one', 'deepseek-flash']), ['deepseek-flash', 'deepseek-v4-pro', 'new-one']);
  assert.deepEqual(chatModels([{ id: 'models/gemini-9' }, { id: 'text-embedding-3' }, { id: 'a:batch' }, { id: 'no-tools', supported_parameters: [] }]), ['gemini-9']);
});
test('new keys get names, and a key already there is not added twice', () => {
  assert.deepEqual(newKeys('abc1111, abc2222', 'Studio').map((k) => k.label), ['Studio 1', 'Studio 2']);
  assert.deepEqual(newKeys('abc1111 abc1111 abc2222', '', ['abc2222']), [{ value: 'abc1111', tail: '…1111', label: '…1111' }]);
});
test('load models moves on from a bad key', async () => {
  const real = globalThis.fetch; globalThis.fetch = async (u, o) => (o.headers.authorization === 'Bearer bad' ? new Response('{}', { status: 401 }) : Response.json({ data: [{ id: 'm9' }] }));
  try { assert.deepEqual(await listModels({ id: 'x', baseURL: 'http://x', keys: [{ value: 'bad' }, { value: 'good' }] }), ['m9']); } finally { globalThis.fetch = real; }
  await assert.rejects(listModels({ id: 'x', baseURL: 'http://x', keys: [] }), /Add a key or sign in/);
});
const serve = async (fn) => { const s = http.createServer(async (q, r) => { let b = ''; for await (const d of q) b += d; fn(q, r, b); }); await new Promise((ok) => s.listen(0, '127.0.0.1', ok)); return { url: `http://127.0.0.1:${s.address().port}`, close: () => { s.closeAllConnections(); s.close(); } }; };
const json = (r, o, code = 200) => { r.writeHead(code, { 'content-type': 'application/json' }); r.end(JSON.stringify(o)); };
test('OpenRouter sign-in checks the state, proves itself and gets a key', async () => {
  let sent, asked; const s = await serve((q, r, b) => { sent = JSON.parse(b); json(r, { key: 'or-key' }); });
  try {
    const got = await openRouterSignIn({ site: s.url, open: async (u) => { asked = new URL(u).searchParams; const cb = asked.get('callback_url'); assert.equal((await fetch(cb + '?code=evil&state=wrong')).status, 404); setTimeout(() => fetch(`${cb}?code=c1&state=${asked.get('state')}`), 10); } });
    assert.equal(got.value, 'or-key'); assert.equal(sent.code, 'c1'); assert.equal(crypto.createHash('sha256').update(sent.code_verifier).digest('base64url'), asked.get('code_challenge')); assert.match(asked.get('callback_url'), /^http:\/\/localhost:\d+\/callback$/);
  } finally { s.close(); }
  const c = new AbortController(); await assert.rejects(openRouterSignIn({ open: () => c.abort(), signal: c.signal }), /stopped/);
});
test('a Claude sign-in is used, renewed when old, and gives way to a key when it hits a limit', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vs-signin-')), seen = []; let limit = false;
  const s = await serve((q, r) => {
    seen.push(`${q.url.split('?')[0]} ${q.headers.authorization || q.headers['x-api-key'] || ''}`.trim());
    if (q.url.startsWith('/v1/oauth/token')) return json(r, { access_token: 'fresh', refresh_token: 'r2', expires_in: 3600, token_type: 'Bearer' });
    if (q.url.startsWith('/v1/models')) return json(r, { data: [{ id: 'claude-x', type: 'model' }], has_more: false });
    if (limit && q.headers.authorization === 'Bearer fresh') return json(r, { type: 'error', error: { type: 'rate_limit_error', message: 'slow down' } }, 429);
    r.writeHead(200, { 'content-type': 'text/event-stream' }); const ev = (type, o) => r.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...o })}\n\n`);
    ev('message_start', { message: { id: 'm', type: 'message', role: 'assistant', model: 'claude-x', content: [], stop_reason: null, usage: { input_tokens: 1, output_tokens: 1 } } }); ev('content_block_start', { index: 0, content_block: { type: 'text', text: '' } }); ev('content_block_delta', { index: 0, delta: { type: 'text_delta', text: 'hello' } }); ev('content_block_stop', { index: 0 }); ev('message_delta', { delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 2 } }); ev('message_stop', {}); r.end();
  });
  try {
    for (const d of ['configs', 'credentials']) fs.mkdirSync(path.join(dir, d));
    fs.writeFileSync(path.join(dir, 'configs', 'vs-a.json'), JSON.stringify({ version: '1.0', base_url: s.url, authentication: { type: 'user_oauth', client_id: 'c' } })); fs.writeFileSync(path.join(dir, 'credentials', 'vs-a.json'), JSON.stringify({ version: '1.0', type: 'oauth_token', access_token: 'old', refresh_token: 'r1', expires_at: 1 }));
    const p = { id: 'anthropic', name: 'Claude', kind: 'anthropic', model: 'claude-x', baseURL: s.url, keys: [{ id: 'sa', label: 'Me', config: claudeConfig(dir, 'vs-a') }, { id: 'kb', label: 'B', value: 'sk-b' }] };
    assert.deepEqual(await listModels(p), ['claude-x']); assert.deepEqual(seen, ['/v1/oauth/token', '/v1/models Bearer fresh']);
    const ask = () => chat({ providers: [p], active: 'anthropic', mode: 'in_order', system: 's', messages: [{ role: 'user', text: 'hi' }], tools: [], onNotice: (t) => notes.push(t) }), notes = [];
    let r = await ask(); assert.equal(r.text, 'hello'); assert.equal(r.keyId, 'sa');
    limit = true; r = await ask(); assert.equal(r.text, 'hello'); assert.equal(r.keyId, 'kb'); assert.match(notes[0], /Me stopped/); assert.match(seen.at(-1), /sk-b$/);
  } finally { s.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
