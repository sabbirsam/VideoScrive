// Feature: AI models and generation, main process side.
// - Downloads the local AI models (ONNX, run in the page with Transformers.js) once, from a fixed list only.
// - Makes pictures with the user's own provider keys. Keys are decrypted here and never reach the page.
import fs from 'node:fs';
import path from 'node:path';
import { classify } from './keypool.js';

const HF = 'https://huggingface.co/';
// The only models the page may ask for. Licences checked on each model card (24 Dec 2026).
export const MODELS = {
  depth: { name: 'Depth Anything V2 Small', repo: 'onnx-community/depth-anything-v2-small', licence: 'Apache-2.0', mb: 99, files: ['config.json', 'preprocessor_config.json', 'onnx/model.onnx'] },
  sam: { name: 'SlimSAM 77 (Segment Anything)', repo: 'Xenova/slimsam-77-uniform', licence: 'Apache-2.0', mb: 40, files: ['config.json', 'preprocessor_config.json', 'onnx/vision_encoder.onnx', 'onnx/prompt_encoder_mask_decoder.onnx'] },
  birefnet: { name: 'BiRefNet lite', repo: 'onnx-community/BiRefNet_lite-ONNX', licence: 'MIT', mb: 224, files: ['config.json', 'preprocessor_config.json', 'onnx/model.onnx'] },
  u2net: { name: 'U²-Net', repo: 'BritishWerewolf/U-2-Net', licence: 'Apache-2.0', mb: 176, files: ['config.json', 'preprocessor_config.json', 'onnx/model.onnx'] },
  face: { name: 'DINOv2 small (finds one person again)', repo: 'Xenova/dinov2-small', licence: 'Apache-2.0', mb: 24, files: ['config.json', 'preprocessor_config.json', 'onnx/model_quantized.onnx'] },
  upscale: { name: 'Swin2SR x2', repo: 'Xenova/swin2SR-classical-sr-x2-64', licence: 'Apache-2.0', mb: 54, files: ['config.json', 'preprocessor_config.json', 'onnx/model.onnx'] },
};

// ---- Picture generation. Pure parts are exported for the unit tests.
export const IMAGE_PROVIDERS = {
  openai: { name: 'OpenAI', model: 'gpt-image-1', kind: 'openai' },
  xai: { name: 'xAI', model: 'grok-2-image', kind: 'openai', noSize: true },
  gemini: { name: 'Google Gemini', model: 'gemini-2.5-flash-image', kind: 'gemini' },
  custom: { name: 'Custom (OpenAI-compatible)', kind: 'openai', needsModel: true },
};
export const NO_IMAGE_KEY = 'Making pictures needs your own OpenAI, Google Gemini or xAI key. Add one in AI settings (AI menu, AI settings), then try again.';
// Picks the provider to use: the one asked for, else the active one if it can make pictures, else the first with a key.
export function pickImageProvider(providers, { want, active, model } = {}) {
  const has = (p) => p && IMAGE_PROVIDERS[p.id] && p.keys?.some((k) => !k.off) && (!IMAGE_PROVIDERS[p.id].needsModel || model) && (p.id !== 'custom' || p.baseURL);
  if (want) { const p = providers.find((x) => x.id === want); if (!IMAGE_PROVIDERS[want]) throw new Error(`${want} cannot make pictures here. Use openai, gemini or xai.`); if (!has(p)) throw new Error(`There is no ${IMAGE_PROVIDERS[want].name} key${IMAGE_PROVIDERS[want].needsModel ? ' or model' : ''}. ${NO_IMAGE_KEY}`); return p; }
  const a = providers.find((x) => x.id === active); if (has(a)) return a;
  const p = ['openai', 'gemini', 'xai', 'custom'].map((id) => providers.find((x) => x.id === id)).find(has); if (!p) throw new Error(NO_IMAGE_KEY); return p;
}
export const SIZES = { square: ['1024x1024', '1:1'], wide: ['1536x1024', '16:9'], tall: ['1024x1536', '9:16'] };
// The HTTP request for one picture. key is the plain key; it only goes into a header.
export function imageRequest(p, key, { prompt, size = 'square', model }) {
  const kind = IMAGE_PROVIDERS[p.id].kind, m = model || IMAGE_PROVIDERS[p.id].model, [px, ratio] = SIZES[size] || SIZES.square;
  if (kind === 'gemini') {
    const base = (p.baseURL || 'https://generativelanguage.googleapis.com/v1beta/openai').replace(/\/openai\/?$/, '').replace(/\/+$/, '');
    return { url: `${base}/models/${encodeURIComponent(m)}:generateContent`, headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: { contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: ratio } } } };
  }
  const base = (p.baseURL || (p.id === 'xai' ? 'https://api.x.ai/v1' : 'https://api.openai.com/v1')).replace(/\/+$/, '');
  return { url: `${base}/images/generations`, headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` }, body: { model: m, prompt, n: 1, ...(!IMAGE_PROVIDERS[p.id].noSize && { size: px }), ...(p.id !== 'openai' && { response_format: 'b64_json' }) } };
}
// The picture bytes in a provider reply, or a URL to fetch them from.
export function imageFromReply(p, j) {
  if (IMAGE_PROVIDERS[p.id].kind === 'gemini') { const part = j.candidates?.[0]?.content?.parts?.find((x) => x.inlineData || x.inline_data), d = part?.inlineData || part?.inline_data; if (!d?.data) throw new Error(j.candidates?.[0]?.finishReason ? `Gemini made no picture (${j.candidates[0].finishReason})` : 'Gemini sent no picture'); return { b64: d.data }; }
  const d = j.data?.[0]; if (d?.b64_json) return { b64: d.b64_json }; if (d?.url && /^https:\/\//.test(d.url)) return { url: d.url }; throw new Error('The provider sent no picture');
}
const extOf = (b) => (b[0] === 0x89 && b[1] === 0x50 ? 'png' : b[0] === 0xff && b[1] === 0xd8 ? 'jpg' : b[0] === 0x52 && b[8] === 0x57 ? 'webp' : null);

export function handlers({ app, media, allow, data, send, settings, unseal, SELFTEST }) {
  const root = () => (SELFTEST ? path.join(app.getPath('temp'), 'wvs-selftest', 'models', 'hf') : data('models', 'hf'));
  const fileOf = (id, f) => path.join(root(), ...MODELS[id].repo.split('/'), ...f.split('/'));
  const ready = (id) => MODELS[id].files.every((f) => fs.existsSync(fileOf(id, f)));
  const spec = (id) => { if (!MODELS[id]) throw new Error('Unknown AI model'); return MODELS[id]; };
  const running = new Map();
  async function download(id) {
    const m = spec(id), c = new AbortController(); running.set(id, c);
    try {
      const todo = m.files.filter((f) => !fs.existsSync(fileOf(id, f))), sizes = [];
      for (const f of todo) { const r = await fetch(`${HF}${m.repo}/resolve/main/${f}`, { method: 'HEAD', redirect: 'follow', signal: c.signal }); sizes.push(Number(r.headers.get('content-length')) || 0); }
      const total = sizes.reduce((a, b) => a + b, 0) || 1; let got = 0;
      for (const f of todo) {
        const to = fileOf(id, f), part = to + '.part'; fs.mkdirSync(path.dirname(to), { recursive: true });
        const r = await fetch(`${HF}${m.repo}/resolve/main/${f}`, { signal: c.signal }); if (!r.ok) throw new Error(`The model file ${f} could not be downloaded (${r.status})`);
        const out = fs.createWriteStream(part); let last = 0;
        try { for await (const d of r.body) { if (!out.write(d)) await new Promise((ok) => out.once('drain', ok)); got += d.length; if (Date.now() - last > 250) { last = Date.now(); send('job', { kind: 'Downloading ' + m.name, x: Math.min(1, got / total) }); } } }
        finally { await new Promise((ok) => out.end(ok)); }
        fs.renameSync(part, to);
      }
      return { ready: true };
    } catch (e) { if (c.signal.aborted) throw new Error('Stopped'); throw new Error(/fetch failed|ENOTFOUND|ECONN|ETIMEDOUT|network/i.test(String(e.message) + String(e.cause?.code)) ? `No internet: the AI model could not be downloaded (${e.cause?.code || e.message})` : e.message); }
    finally { running.delete(id); }
  }
  return {
    'ai2:models': () => ({ root: root(), list: Object.entries(MODELS).map(([id, m]) => ({ id, ...m, ready: ready(id) })) }),
    'ai2:download': (id) => { spec(id); if (ready(id)) return { ready: true }; return download(id); },
    'ai2:cancel': (id) => { running.get(id)?.abort(); return true; },
    // Lets the page read this model's files through wvs://app/__media.
    'ai2:open': (id) => { const m = spec(id); if (!ready(id)) throw new Error(`${m.name} is not downloaded yet`); m.files.forEach((f) => allow(fileOf(id, f))); return { root: root(), files: m.files.map((f) => fileOf(id, f)) }; },
    'ai2:remove': (id) => { spec(id); fs.rmSync(path.join(root(), ...MODELS[id].repo.split('/')), { recursive: true, force: true }); return true; },
    'ai2:image': async ({ prompt, size, provider, model }) => {
      if (!String(prompt || '').trim()) throw new Error('Say what the picture should show');
      const s = settings(), p = pickImageProvider(s.providers, { want: provider, active: s.active, model }); let last;
      for (const k of p.keys.filter((x) => !x.off)) {
        const key = unseal(k.sealed); if (!key) continue; const q = imageRequest(p, key, { prompt: String(prompt).slice(0, 4000), size, model });
        try {
          const r = await fetch(q.url, { method: 'POST', headers: q.headers, body: JSON.stringify(q.body), signal: AbortSignal.timeout(180000) }), text = await r.text();
          if (!r.ok) { let msg = text.slice(0, 300); try { const j = JSON.parse(text), e = Array.isArray(j) ? j[0]?.error : j.error; msg = e?.message || msg; } catch {} const c = classify({ status: r.status, message: msg }); last = new Error(`${IMAGE_PROVIDERS[p.id].name}: ${msg}`); if (c.kind === 'request') throw last; continue; }
          let got = imageFromReply(p, JSON.parse(text)), bytes;
          if (got.url) { const d = await fetch(got.url, { signal: AbortSignal.timeout(120000) }); if (!d.ok) throw new Error('The picture could not be fetched'); bytes = Buffer.from(await d.arrayBuffer()); } else bytes = Buffer.from(got.b64, 'base64');
          const ext = extOf(bytes); if (!ext) throw new Error('The provider sent something that is not a picture');
          const f = path.join(media.dir(), `generated-image-${Date.now()}.${ext}`); fs.writeFileSync(f, bytes); const m = await media.probe(f); allow(m.path); return { ...m, provider: p.id, model: model || IMAGE_PROVIDERS[p.id].model };
        } catch (e) { if (e === last || /declined|safety|policy/i.test(e.message)) throw e; last = e; if (e.name === 'TimeoutError') break; }
      }
      throw last || new Error(NO_IMAGE_KEY);
    },
  };
}
