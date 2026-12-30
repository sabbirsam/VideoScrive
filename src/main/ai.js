// Talks to AI providers. History uses one neutral format:
//   {role:'user', text, images:[{mime,data}]}
//   {role:'assistant', text, toolCalls:[{id,name,args}], raw:{provider,model,keyId,...}}
//   {role:'tool', results:[{id,name,text,image,isError}]}
import Anthropic from '@anthropic-ai/sdk';
import { KeyPool, classify } from './keypool.js';
import { MODELS, chatModels } from './models.js';

export const PRESETS = {
  anthropic: { name: 'Anthropic (Claude)', kind: 'anthropic', model: 'claude-opus-5-6' },
  openai: { name: 'OpenAI', baseURL: 'https://api.openai.com/v1' },
  gemini: { name: 'Google Gemini', baseURL: 'https://generativelanguage.googleapis.com/v1beta/openai' },
  openrouter: { name: 'OpenRouter', baseURL: 'https://openrouter.ai/api/v1', openList: true },
  groq: { name: 'Groq', baseURL: 'https://api.groq.com/openai/v1' },
  deepseek: { name: 'DeepSeek', baseURL: 'https://api.deepseek.com/v1' },
  mistral: { name: 'Mistral', baseURL: 'https://api.mistral.ai/v1' },
  xai: { name: 'xAI', baseURL: 'https://api.x.ai/v1' },
  together: { name: 'Together AI', baseURL: 'https://api.together.xyz/v1' },
  ollama: { name: 'Ollama (this PC)', baseURL: 'http://127.0.0.1:11434/v1', keyless: true },
  lmstudio: { name: 'LM Studio (this PC)', baseURL: 'http://127.0.0.1:1234/v1', keyless: true },
  custom: { name: 'Custom (OpenAI-compatible)', baseURL: '' },
};
// Ready to use as soon as a key is there. Local ones stay empty: what runs there depends on what was downloaded.
for (const [id, p] of Object.entries(PRESETS)) if (!p.model && !p.keyless && MODELS[id]) p.model = id === 'gemini' ? 'gemini-3.8-flash' : MODELS[id][0];
// A key is either a pasted one or a browser sign-in, whose settings the SDK reads and renews.
const claude = (p, key, o) => new Anthropic({ ...(key.config ? { config: key.config } : { apiKey: key.value }), ...(p.baseURL && { baseURL: p.baseURL }), ...o });

const pool = new KeyPool();
export const keyStatus = (id) => pool.status(id);
export const resetKey = (id) => pool.reset(id);

// Claude's thinking blocks only work with the account and model that wrote them, and may only be
// dropped from the front. So keep raw content for the unbroken run at the end from this same key.
export function toAnthropic(messages, model, keyId) {
  let from = messages.length;
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.role !== 'assistant') continue;
    if (m.raw?.provider === 'anthropic' && m.raw.model === model && m.raw.keyId === keyId) from = i; else break;
  }
  return messages.map((m, i) => {
    if (m.role === 'user') return { role: 'user', content: [...(m.images || []).map(image), { type: 'text', text: m.text || '(no text)' }] };
    if (m.role === 'tool') return { role: 'user', content: m.results.map((r) => ({ type: 'tool_result', tool_use_id: r.id, ...(r.isError && { is_error: true }), content: [{ type: 'text', text: r.text || 'done' }, ...(r.image ? [image(r.image)] : [])] })) };
    if (i >= from) return { role: 'assistant', content: m.raw.content };
    const content = [...(m.text ? [{ type: 'text', text: m.text }] : []), ...m.toolCalls.map((t) => ({ type: 'tool_use', id: t.id, name: t.name, input: t.args }))];
    return { role: 'assistant', content: content.length ? content : [{ type: 'text', text: '(no reply)' }] };
  });
}
const image = (i) => ({ type: 'image', source: { type: 'base64', media_type: i.mime, data: i.data } });
const dataUrl = (i) => ({ type: 'image_url', image_url: { url: `data:${i.mime};base64,${i.data}` } });

export function toOpenAI(system, messages, provider, model) {
  const out = [{ role: 'system', content: system }];
  for (const m of messages) {
    if (m.role === 'user') out.push({ role: 'user', content: m.images?.length ? [{ type: 'text', text: m.text || '(no text)' }, ...m.images.map(dataUrl)] : m.text || '(no text)' });
    else if (m.role === 'assistant') {
      if (m.raw?.provider === provider && m.raw.model === model) out.push(m.raw.message);
      else out.push({ role: 'assistant', content: m.text || (m.toolCalls.length ? null : '(no reply)'), ...(m.toolCalls.length && { tool_calls: m.toolCalls.map((t) => ({ id: t.id, type: 'function', function: { name: t.name, arguments: JSON.stringify(t.args) } })) }) });
    } else {
      for (const r of m.results) out.push({ role: 'tool', tool_call_id: r.id, content: (r.isError ? 'ERROR: ' : '') + (r.text || 'done') });
      const pics = m.results.filter((r) => r.image);
      if (pics.length) out.push({ role: 'user', content: [{ type: 'text', text: 'Pictures returned by the tools above.' }, ...pics.map((r) => dataUrl(r.image))] });
    }
  }
  return out;
}

async function callAnthropic({ p, key, model, system, messages, tools, signal, onText, retries }) {
  const client = claude(p, key, { maxRetries: retries });
  const body = { model, max_tokens: 32000, system, cache_control: { type: 'ephemeral' }, tools: tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.schema })), messages: toAnthropic(messages, model, key.id) };
  if (/^claude-(opus-4-[678]|sonnet-4-6)/.test(model)) body.thinking = { type: 'adaptive' };
  // If a safety check declines a request, let the API retry it on another Claude model.
  if (/^claude-(fable-5-[12]|opus-5|sonnet-5-[56])/.test(model) && !p.baseURL) { body.betas = ['server-side-fallback-2026-07-01']; body.fallbacks = 'default'; }
  const stream = client.beta.messages.stream(body, { signal });
  stream.on('text', onText);
  const r = await stream.finalMessage();
  if (r.stop_reason === 'refusal') throw Object.assign(new Error('Claude declined this request. Try wording it differently.'), { final: true });
  if (r.stop_reason === 'max_tokens') throw Object.assign(new Error('The reply was cut off because it was too long. Ask for a smaller step.'), { final: true });
  return {
    text: r.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n'),
    toolCalls: r.stop_reason === 'tool_use' ? r.content.filter((b) => b.type === 'tool_use').map((b) => ({ id: b.id, name: b.name, args: b.input })) : [],
    raw: { provider: 'anthropic', model, keyId: key.id, content: r.content }, usage: { input: r.usage.input_tokens + (r.usage.cache_read_input_tokens || 0) + (r.usage.cache_creation_input_tokens || 0), output: r.usage.output_tokens },
  };
}

async function callOpenAI({ p, key, model, system, messages, tools, signal, onText }) {
  const res = await fetch(p.baseURL.replace(/\/+$/, '') + '/chat/completions', {
    method: 'POST', signal, headers: { 'content-type': 'application/json', ...(key.value && { authorization: `Bearer ${key.value}` }) },
    body: JSON.stringify({ model, messages: toOpenAI(system, messages, p.id, model), ...(tools.length && { tools: tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.schema } })) }) }),
  });
  if (!res.ok) throw await httpError(res);
  const j = await res.json(), choice = j.choices?.[0], msg = choice?.message;
  if (!msg) throw Object.assign(new Error(j.error?.message || 'The provider sent an empty reply'), { status: j.error?.code === 429 ? 429 : 502 });
  if (choice.finish_reason === 'length') throw Object.assign(new Error('The reply was cut off because it was too long. Ask for a smaller step.'), { final: true });
  const toolCalls = (msg.tool_calls || []).map((t, i) => {
    let args = {}, badArgs;
    try { args = t.function.arguments ? JSON.parse(t.function.arguments) : {}; } catch { badArgs = 'The tool input was not valid JSON'; }
    return { id: (t.id ||= `call_${Date.now()}_${i}`), name: t.function.name, args, badArgs };
  });
  if (msg.content) onText(msg.content);
  const message = { role: 'assistant', content: msg.content ?? null, ...(msg.tool_calls?.length && { tool_calls: msg.tool_calls }), ...(msg.reasoning_content && { reasoning_content: msg.reasoning_content }) };
  return { text: msg.content || '', toolCalls, raw: { provider: p.id, model, keyId: key.id, message }, usage: { input: j.usage?.prompt_tokens || 0, output: j.usage?.completion_tokens || 0 } };
}
async function httpError(res) {
  const body = await res.text();
  let message = body.slice(0, 400);
  try { const j = JSON.parse(body); const e = Array.isArray(j) ? j[0]?.error : j.error; message = (e?.message || e || message) + (e?.code ? ` (${e.code})` : ''); } catch { /* plain text body */ }
  return Object.assign(new Error(String(message) || res.statusText), { status: res.status, retryAfter: Number(res.headers.get('retry-after')) || 0 });
}

// One model turn. Tries this provider's keys, then other providers if that option is on.
export async function chat({ providers, active, mode, crossProvider, stickyKey, system, messages, tools, signal, onText = () => {}, onNotice = () => {} }) {
  const usable = (p) => p && p.model && (p.keyless || p.keys.length);
  const first = providers.find((p) => p.id === active);
  if (!usable(first)) throw new Error('Choose an AI provider, add a key and pick a model in AI settings.');
  const queue = [first, ...(crossProvider ? providers.filter((p) => p !== first && usable(p)) : [])];
  let last, wait = Infinity;
  for (const p of queue) {
    const keys = p.keys.length ? p.keys : [{ id: p.id + ':local', value: '' }];
    const order = pool.order(p.id, keys, mode, stickyKey);
    if (!order.length) wait = Math.min(wait, pool.nextReady(keys));
    for (const key of order) {
      let sent = false;
      try {
        const run = p.kind === 'anthropic' ? callAnthropic : callOpenAI;
        const r = await run({ p, key, model: p.model, system, messages, tools, signal, retries: order.length > 1 ? 0 : 2, onText: (t) => { sent = true; onText(t); } });
        pool.used(p.id, key.id);
        return { ...r, providerId: p.id, keyId: key.id, model: p.model };
      } catch (e) {
        if (signal?.aborted || e.final) throw e;
        const h = e.headers?.get?.('retry-after');
        const info = { status: e.status || 0, message: String(e.message), retryAfter: e.retryAfter || Number(h) || 0 };
        const c = pool.failed(key.id, info);
        last = e;
        if (c.kind === 'request') throw new Error(`${p.name}: ${e.message}`);
        if (sent) onText(null);
        onNotice(`${p.name} key ${key.label || ''} stopped (${c.kind.replace('_', ' ')}). Trying the next one.`);
      }
    }
  }
  if (last) throw new Error(`No key could finish the request. Last error: ${last.message}`);
  throw new Error(wait === Infinity ? 'Every key was rejected. Check them in AI settings.' : `Every key is resting after hitting a limit. The next one is ready at ${new Date(wait).toLocaleTimeString()}.`);
}

// The provider's own list. Any working key will do, so one bad or resting key does not stop it.
export async function listModels(p) {
  if (!p.keys.length && !p.keyless && !p.openList) throw new Error('Add a key or sign in first. The models already in the list can be chosen without one.');
  let last;
  for (const key of p.keys.length ? p.keys : [{ value: '' }]) {
    try {
      if (p.kind === 'anthropic') { const ids = []; for await (const m of claude(p, key).models.list()) ids.push({ id: m.id }); return chatModels(ids); }
      const res = await fetch(p.baseURL.replace(/\/+$/, '') + '/models', { headers: key.value ? { authorization: `Bearer ${key.value}` } : {} });
      if (!res.ok) throw await httpError(res);
      const j = await res.json();
      return chatModels(j.data || j.models || j);
    } catch (e) { last = e; }
  }
  throw last;
}
export { classify };
