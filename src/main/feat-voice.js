// Feature: voiceovers with any voice tool, main process side.
// Providers: Google Gemini (prebuilt voices, Puck by default), ElevenLabs (also cloned voices), any OpenAI-compatible
// /audio/speech server (Chatterbox, Kokoro-FastAPI, OpenAI itself ...), command-line programs that ONLY the user sets up
// in Voice settings, and the Windows voices. Keys are sealed with Windows and never reach the page.
// Every result is turned into 48 kHz mono WAV with the silence at both ends cut (60 ms of air kept), and cached by
// (provider, voice, model, text, mood, speed) so asking again costs nothing.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { speak, voices as windowsVoices } from './speak.js';
import { classify } from './keypool.js';

// ---- Pure parts (unit tested)
export const GEMINI_VOICES = ['Puck', 'Achird', 'Zephyr', 'Charon', 'Kore', 'Fenrir', 'Leda', 'Orus', 'Aoede', 'Callirrhoe', 'Autonoe', 'Enceladus', 'Iapetus', 'Umbriel', 'Algieba', 'Despina', 'Erinome', 'Algenib', 'Rasalgethi', 'Laomedeia', 'Achernar', 'Alnilam', 'Schedar', 'Gacrux', 'Pulcherrima', 'Zubenelgenubi', 'Vindemiatrix', 'Sadachbia', 'Sadaltager', 'Sulafat'];
// The first model is tried first; one model per video keeps the voice the same, so the page pins the model that worked.
export const GEMINI_MODELS = ['gemini-2.5-flash-preview-tts', 'gemini-3.1-flash-tts-preview'];
export const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta';
export const ELEVEN_BASE = 'https://api.elevenlabs.io';
export const ELEVEN_MODELS = ['eleven_multilingual_v2', 'eleven_turbo_v2_5', 'eleven_flash_v2_5', 'eleven_v3'];
export const LINKS = { gemini: 'https://aistudio.google.com/apikey', elevenlabs: 'https://elevenlabs.io', chatterbox: 'https://github.com/resemble-ai/chatterbox' };
export const NO_GEMINI_KEY = 'Google Gemini voices need your own Gemini API key (free at aistudio.google.com/apikey). Add it in Voice settings (AI menu, Voice settings) or in AI settings, then try again. Or use another voice tool: list_voice_providers shows what is set up, and the Windows voices always work.';
export const NO_ELEVEN_KEY = 'ElevenLabs needs your ElevenLabs API key (from elevenlabs.io, Profile, API keys). Add it in Voice settings (AI menu, Voice settings), then try again.';
export const PLACEHOLDERS = ['text_file', 'out', 'voice', 'mood'];

export function defaults(v = {}) {
  const p = v.providers || {};
  return {
    default: { provider: 'gemini', voice: 'Puck', model: '', ...v.default },
    providers: { elevenlabs: { keys: [], model: 'eleven_multilingual_v2', ...p.elevenlabs }, openai_compatible: Array.isArray(p.openai_compatible) ? p.openai_compatible : [], commands: Array.isArray(p.commands) ? p.commands : [] },
  };
}
// Puts values into a user's argument list. One pass, so a value that itself contains {out} is not replaced again.
// The text never goes on the command line: only the path of a file holding it ({text_file}).
export function fillArgs(args, vals) {
  if (!Array.isArray(args)) throw new Error('The arguments must be a list');
  return args.map((a) => String(a).replace(/\{(text_file|out|voice|mood)\}/g, (_, k) => String(vals[k] ?? '')));
}
// A WAV file around 16-bit PCM.
export function pcmToWav(pcm, rate, channels = 1) {
  const h = Buffer.alloc(44), n = pcm.length;
  h.write('RIFF', 0); h.writeUInt32LE(36 + n, 4); h.write('WAVE', 8); h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(channels, 22);
  h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * channels * 2, 28); h.writeUInt16LE(channels * 2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(n, 40);
  return Buffer.concat([h, pcm]);
}
// Reads a 16-bit PCM WAV, walking its chunks (FFmpeg may add a LIST chunk).
export function parseWav(buf) {
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') throw new Error('Not a WAV file');
  let at = 12, fmt = null;
  while (at + 8 <= buf.length) {
    const id = buf.toString('ascii', at, at + 4); let size = buf.readUInt32LE(at + 4); const body = at + 8;
    if (id === 'fmt ') fmt = { format: buf.readUInt16LE(body), channels: buf.readUInt16LE(body + 2), rate: buf.readUInt32LE(body + 4), bits: buf.readUInt16LE(body + 14) };
    if (id === 'data') { if (!fmt) throw new Error('WAV without format'); if (fmt.bits !== 16 || ![1, 0xfffe].includes(fmt.format)) throw new Error('Only 16-bit PCM WAV is read here'); if (size > buf.length - body || size === 0xffffffff) size = buf.length - body; size -= size % (2 * fmt.channels); return { rate: fmt.rate, channels: fmt.channels, data: buf.subarray(body, body + size) }; }
    at = body + size + (size & 1);
  }
  throw new Error('WAV without sound data');
}
// Where the sound starts and ends (sample indices, mono): the first and last loud samples, with `keep` seconds of air.
export function trimSilence(samples, rate, { keep = 0.06, level = 400, step = 40 } = {}) {
  let a = -1, b = -1;
  for (let i = 0; i < samples.length; i += step) if (Math.abs(samples[i]) > level) { a = i; break; }
  if (a < 0) return { from: 0, to: samples.length, silent: true };
  for (let i = samples.length - 1 - ((samples.length - 1) % step); i >= 0; i -= step) if (Math.abs(samples[i]) > level) { b = i; break; }
  const pad = Math.round(rate * keep); return { from: Math.max(0, a - pad), to: Math.min(samples.length, b + pad) };
}
// A take far longer than its words means the model read the direction aloud or added speech.
export const tooLong = (seconds, text) => seconds > 1.2 + 0.62 * String(text).trim().split(/\s+/).filter(Boolean).length;
// Style direction stays a few words, or Gemini reads it aloud.
export const shortMood = (m) => String(m || '').replace(/[\r\n:]+/g, ' ').trim().split(/\s+/).filter(Boolean).slice(0, 6).join(' ').slice(0, 60);
export const cacheKey = (o) => crypto.createHash('sha256').update(JSON.stringify([o.provider, o.voice || '', o.model || '', o.text, o.mood || '', o.speed || 1])).digest('hex').slice(0, 32);
export function geminiRequest({ base = GEMINI_BASE, model, key, voice = 'Puck', mood, text }) {
  const m = shortMood(mood);
  return { url: `${base.replace(/\/+$/, '')}/models/${encodeURIComponent(model)}:generateContent`, headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: { contents: [{ parts: [{ text: m ? `Say ${m}: ${text}` : text }] }], generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } } } } };
}
export function geminiAudio(j) {
  const part = j?.candidates?.[0]?.content?.parts?.find((x) => x.inlineData || x.inline_data), d = part?.inlineData || part?.inline_data;
  if (!d?.data) throw new Error(j?.candidates?.[0]?.finishReason ? `Gemini made no sound (${j.candidates[0].finishReason})` : j?.promptFeedback?.blockReason ? `Gemini refused this text (${j.promptFeedback.blockReason})` : 'Gemini sent no sound');
  const mime = d.mimeType || d.mime_type || '', rate = Number(/rate=(\d+)/.exec(mime)?.[1]) || 24000;
  return { b64: d.data, rate, wav: /wav/i.test(mime) };
}
export const openaiRequest = (ep, key, { voice, text, mood, speed }) => ({ url: `${String(ep.baseURL).replace(/\/+$/, '')}/audio/speech`, headers: { 'content-type': 'application/json', ...(key && { authorization: `Bearer ${key}` }) }, body: { model: ep.model || 'tts-1', voice: voice || ep.voice || 'alloy', input: text, response_format: 'wav', ...(mood && /gpt-4o/.test(ep.model || '') && { instructions: `Speak ${shortMood(mood)}.` }), ...(speed && speed !== 1 && { speed }) } });
export const elevenRequest = (base, key, voiceId, { text, model, mood }) => ({ url: `${base.replace(/\/+$/, '')}/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`, headers: { 'content-type': 'application/json', 'xi-api-key': key, accept: 'audio/mpeg' }, body: { text: mood && /v3/.test(model) ? `[${shortMood(mood)}] ${text}` : text, model_id: model || 'eleven_multilingual_v2' } });
// Finds a voice tool by the name an AI gives: gemini, elevenlabs, windows, openai:<name> or command:<name> (the prefix may be left out).
export function resolveProvider(v, name) {
  const n = String(name || v.default.provider || 'gemini').trim(), low = n.toLowerCase();
  if (['gemini', 'google', 'google gemini'].includes(low)) return { kind: 'gemini', id: 'gemini', name: 'Google Gemini' };
  if (['elevenlabs', 'eleven labs', '11labs'].includes(low)) return { kind: 'elevenlabs', id: 'elevenlabs', name: 'ElevenLabs' };
  if (['windows', 'system', 'sapi'].includes(low)) return { kind: 'windows', id: 'windows', name: 'Windows voices' };
  const [pre, rest] = /^(openai|command):(.*)$/i.test(n) ? [low.split(':')[0], n.slice(n.indexOf(':') + 1).trim().toLowerCase()] : ['', low];
  const ep = pre !== 'command' && v.providers.openai_compatible.find((e) => e.name.toLowerCase() === rest);
  if (ep) return { kind: 'openai', id: 'openai:' + ep.name, name: ep.name, cfg: ep };
  const c = pre !== 'openai' && v.providers.commands.find((e) => e.name.toLowerCase() === rest);
  if (c) return { kind: 'command', id: 'command:' + c.name, name: c.name, cfg: c };
  throw new Error(`There is no voice tool named "${n}". Use one from list_voice_providers (gemini, elevenlabs, windows, or a server or program the user set up in Voice settings). Only the user can add programs.`);
}
const cleanName = (s) => String(s || '').replace(/[\x00-\x1f:]/g, '').trim().slice(0, 40);
export function checkCommand(c) {
  const name = cleanName(c.name), command = String(c.command || '').trim(), args = Array.isArray(c.args) ? c.args.map(String) : null, output = String(c.output || 'wav').toLowerCase();
  if (!name) throw new Error('Give the program a name'); if (!command) throw new Error('Give the program to run (full path, for example C:\\Python312\\python.exe)');
  if (!args) throw new Error('The arguments must be a list'); if (!args.some((a) => a.includes('{out}'))) throw new Error('One argument must contain {out}: where the program writes the sound');
  if (!/^(wav|mp3|flac|ogg|m4a|opus)$/.test(output)) throw new Error('The output must be wav, mp3, flac, ogg, m4a or opus');
  return { name, command, args, output, timeout: Math.min(1800, Math.max(5, Number(c.timeout) || 300)), ...(c.voice && { voice: String(c.voice).slice(0, 80) }) };
}

// ---- Main process side
export function handlers(ctx) {
  const { app, media, allow, data, settings, saveSettings, seal, unseal, SELFTEST, ROOT } = ctx;
  const T = { geminiBase: null, geminiKeys: null, elevenBase: null }; // self test overrides, only set when SELFTEST
  const V = () => { const s = settings(); s.voice = defaults(s.voice); return s.voice; };
  const wait = (ms) => new Promise((r) => setTimeout(r, SELFTEST ? Math.min(ms, 30) : ms));
  const newKey = (v) => ({ id: `k${Date.now()}${Math.random().toString(36).slice(2, 7)}`, label: '…' + v.slice(-4), tail: '…' + v.slice(-4), sealed: seal(v) });
  const gem = () => { const s = settings(); let p = s.providers.find((x) => x.id === 'gemini'); if (!p) { p = { id: 'gemini', model: '', keys: [] }; s.providers.push(p); } return p; };
  const geminiKeys = () => (SELFTEST && T.geminiKeys) || gem().keys.filter((k) => !k.off).map((k) => ({ id: k.id, value: unseal(k.sealed) })).filter((k) => k.value);
  const elevenKeys = () => V().providers.elevenlabs.keys.filter((k) => !k.off).map((k) => ({ id: k.id, value: unseal(k.sealed) })).filter((k) => k.value);
  const pub = () => { const v = V(); return { default: v.default, links: LINKS, geminiVoices: GEMINI_VOICES, geminiModels: GEMINI_MODELS, elevenModels: ELEVEN_MODELS, gemini: { keys: gem().keys.map((k) => ({ id: k.id, label: k.label, off: !!k.off })) }, elevenlabs: { model: v.providers.elevenlabs.model, keys: v.providers.elevenlabs.keys.map((k) => ({ id: k.id, label: k.label })) }, openai_compatible: v.providers.openai_compatible.map(({ key, ...e }) => ({ ...e, hasKey: !!key })), commands: v.providers.commands }; };
  const save = () => { saveSettings(); return pub(); };
  const ffmpegPath = () => [path.join(process.resourcesPath || '', 'bin', 'ffmpeg.exe'), path.join(ROOT, '..', 'build', 'bin', 'ffmpeg.exe')].find((f) => fs.existsSync(f)) || 'ffmpeg';

  // Keys that hit a daily limit stay resting until the next day, also after a restart.
  const limitsFile = () => data('voice-limits.json'), today = () => new Date().toISOString().slice(0, 10), hits = new Map();
  const limits = () => { let l; try { l = JSON.parse(fs.readFileSync(limitsFile(), 'utf8')); } catch {} return l?.day === today() ? l : { day: today(), dead: {} }; };
  const isDead = (id, m) => !!limits().dead[`${id}|${m}`];
  const markDead = (id, m) => { const l = limits(); l.dead[`${id}|${m}`] = true; try { fs.writeFileSync(limitsFile(), JSON.stringify(l)); } catch {} };
  const errText = (t) => { try { const j = JSON.parse(t), e = Array.isArray(j) ? j[0]?.error : j.error || j.detail; return (typeof e === 'string' ? e : e?.message || e?.status || JSON.stringify(e)) || t.slice(0, 300); } catch { return t.slice(0, 300); } };
  const net = (e) => (e.name === 'TimeoutError' ? 'it did not answer in time' : e.cause?.code || e.message);
  let gCursor = 0, eCursor = 0;

  // Any sound file -> 48 kHz mono 16-bit WAV, with optional speed, and the silence at both ends cut.
  async function finish(src, out, { speed = 1 } = {}) {
    const tmp = out + '.norm.wav';
    try {
      await media.run(['-y', '-i', src, '-map', '0:a:0', '-ac', '1', '-ar', '48000', ...(speed !== 1 ? ['-af', `atempo=${speed}`] : []), '-c:a', 'pcm_s16le', '-map_metadata', '-1', '-fflags', '+bitexact', tmp]);
      const w = parseWav(fs.readFileSync(tmp)), s = new Int16Array(w.data.buffer.slice(w.data.byteOffset, w.data.byteOffset + w.data.length)), cut = trimSilence(s, w.rate);
      if (cut.silent) throw new Error('The voice tool made a silent file');
      fs.writeFileSync(out, pcmToWav(Buffer.from(s.buffer, cut.from * 2, (cut.to - cut.from) * 2), w.rate));
      return { duration: (cut.to - cut.from) / w.rate, cutStart: cut.from / w.rate, cutEnd: (s.length - cut.to) / w.rate };
    } finally { fs.rmSync(tmp, { force: true }); if (src !== out) fs.rmSync(src, { force: true }); }
  }
  const magicExt = (b) => (b.toString('ascii', 0, 4) === 'RIFF' ? 'wav' : b.toString('ascii', 0, 4) === 'OggS' ? 'ogg' : b.toString('ascii', 0, 4) === 'fLaC' ? 'flac' : b.toString('ascii', 0, 3) === 'ID3' || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0) ? 'mp3' : null);
  async function fetchAudio(q, who) {
    let r; try { r = await fetch(q.url, { method: 'POST', headers: q.headers, body: JSON.stringify(q.body), signal: AbortSignal.timeout(180000) }); } catch (e) { throw Object.assign(new Error(`${who} could not be reached: ${net(e)}`), { offline: true }); }
    const b = Buffer.from(await r.arrayBuffer());
    if (!r.ok) throw Object.assign(new Error(`${who}: ${errText(b.toString('utf8'))}`), { status: r.status, msg: errText(b.toString('utf8')), retryAfter: Number(r.headers.get('retry-after')) || 0 });
    if (!magicExt(b)) throw new Error(`${who} sent something that is not sound: ${b.toString('utf8', 0, 200)}`);
    return b;
  }

  async function makeGemini({ voice, model, text, mood, speed, out }) {
    const keys = geminiKeys(); if (!keys.length) throw new Error(NO_GEMINI_KEY);
    if (voice && !GEMINI_VOICES.some((x) => x.toLowerCase() === voice.toLowerCase())) throw new Error(`Gemini has no voice "${voice}". Use one of: ${GEMINI_VOICES.join(', ')}`);
    voice = GEMINI_VOICES.find((x) => x.toLowerCase() === (voice || 'Puck').toLowerCase());
    const models = model ? [model] : GEMINI_MODELS, base = (SELFTEST && T.geminiBase) || GEMINI_BASE; let last, limited = 0, takes = 0, keep = null;
    for (const m of models) {
      for (let i = 0; i < keys.length * 2; i++) {
        const k = keys[gCursor++ % keys.length]; if (isDead(k.id, m)) { limited++; continue; }
        const q = geminiRequest({ base, model: m, key: k.value, voice, mood, text }); let r, t;
        try { r = await fetch(q.url, { method: 'POST', headers: q.headers, body: JSON.stringify(q.body), signal: AbortSignal.timeout(120000) }); t = await r.text(); } catch (e) { last = new Error('Google Gemini could not be reached: ' + net(e)); await wait(2000); continue; }
        if (!r.ok) {
          const msg = errText(t).split(k.value).join('<key>'), c = classify({ status: r.status, message: msg }); last = new Error(`Google Gemini (${m}): ${msg}`);
          if (r.status === 429 || c.kind === 'quota') { limited++; const n = (hits.get(k.id + m) || 0) + 1; hits.set(k.id + m, n); if (/PerDay|per day|daily/i.test(msg) || c.kind === 'quota' || n >= 3) markDead(k.id, m); else await wait(4000); continue; }
          if (c.kind === 'bad_key') { markDead(k.id, m); continue; }
          if (r.status === 404 && !model) break; // this model is not offered: try the next one
          throw last;
        }
        const a = geminiAudio(JSON.parse(t)), raw = Buffer.from(a.b64, 'base64'), src = out + '.gemini.wav';
        fs.writeFileSync(src, a.wav ? raw : pcmToWav(raw.subarray(0, raw.length - (raw.length % 2)), a.rate));
        const res = await finish(src, out, { speed });
        if (tooLong(res.duration * speed, text) && takes < 2) { takes++; keep = { ...res, model: m, sourceRate: a.rate }; continue; }
        return { ...res, model: m, sourceRate: a.rate, ...(takes && tooLong(res.duration * speed, text) && { warning: 'This take is longer than its words; listen to it.' }) };
      }
      if (keep) return { ...keep, warning: 'Gemini kept making a take longer than its words; listen to it.' };
    }
    if (limited && !last?.message?.match(/could not be reached/)) throw new Error(`Every Google Gemini key${keys.length > 1 ? ` (${keys.length})` : ''} has hit its limit for now${last ? ` (${last.message.slice(0, 160)})` : ''}. Add more Gemini keys in Voice settings (AI menu), wait and try again, or use another voice tool such as windows.`);
    throw last || new Error(NO_GEMINI_KEY);
  }

  let elevenVoices = null; // { at, list }
  async function listEleven() {
    if (elevenVoices && Date.now() - elevenVoices.at < 600e3) return elevenVoices.list;
    const k = elevenKeys()[0]; if (!k) throw new Error(NO_ELEVEN_KEY);
    const r = await fetch(`${(SELFTEST && T.elevenBase) || ELEVEN_BASE}/v1/voices`, { headers: { 'xi-api-key': k.value }, signal: AbortSignal.timeout(30000) }), t = await r.text();
    if (!r.ok) throw new Error('ElevenLabs: ' + errText(t)); const list = (JSON.parse(t).voices || []).map((x) => ({ id: x.voice_id, name: x.name, kind: x.category })); elevenVoices = { at: Date.now(), list }; return list;
  }
  async function makeEleven({ voice, model, text, mood, speed, out }) {
    const keys = elevenKeys(); if (!keys.length) throw new Error(NO_ELEVEN_KEY);
    let id = voice && /^[A-Za-z0-9]{18,24}$/.test(voice) ? voice : null;
    if (!id) { const l = await listEleven(), w = voice ? l.find((x) => x.name.toLowerCase() === voice.toLowerCase()) || l.find((x) => x.name.toLowerCase().startsWith(voice.toLowerCase())) : l[0]; if (!w) throw new Error(`ElevenLabs has no voice "${voice}" on this account. Voices: ${l.map((x) => x.name).join(', ')}`); id = w.id; }
    model = model || V().providers.elevenlabs.model || ELEVEN_MODELS[0]; let last, limited = 0;
    for (let i = 0; i < keys.length; i++) {
      const k = keys[eCursor++ % keys.length]; if (isDead(k.id, 'eleven')) { limited++; continue; }
      try { const b = await fetchAudio(elevenRequest((SELFTEST && T.elevenBase) || ELEVEN_BASE, k.value, id, { text, model, mood }), 'ElevenLabs'); const src = `${out}.src.${magicExt(b)}`; fs.writeFileSync(src, b); return { ...(await finish(src, out, { speed })), model }; }
      catch (e) { last = e; if (!e.status) throw e; const c = classify({ status: e.status, message: e.msg }); if (['bad_key', 'quota', 'rate_limit'].includes(c.kind)) { limited++; if (c.kind !== 'rate_limit') markDead(k.id, 'eleven'); continue; } throw e; }
    }
    throw new Error(limited ? `Every ElevenLabs key has hit its limit or was refused (${last?.message?.slice(0, 160) || 'resting until tomorrow'}). Add another key in Voice settings (AI menu) or use another voice tool.` : last?.message || NO_ELEVEN_KEY);
  }
  async function makeOpenai(cfg, { voice, text, mood, speed, out }) {
    const key = cfg.key ? unseal(cfg.key) : '', b = await fetchAudio(openaiRequest(cfg, key, { voice, text, mood, speed }), cfg.name), src = `${out}.src.${magicExt(b)}`;
    fs.writeFileSync(src, b); return { ...(await finish(src, out, {})), model: cfg.model || '' };
  }
  // A program the user set up. No shell: the program gets its arguments as a list, and the text only through a file.
  async function makeCommand(cfg, { voice, text, mood, speed, out }) {
    const c = checkCommand(cfg), stamp = `vo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, textFile = path.join(media.dir(), stamp + '.txt'), made = path.join(media.dir(), `${stamp}.${c.output}`);
    fs.writeFileSync(textFile, text, 'utf8');
    try {
      await new Promise((ok, no) => {
        let err = '', done = false; const p = spawn(c.command, fillArgs(c.args, { text_file: textFile, out: made, voice: voice || c.voice || '', mood: shortMood(mood) }), { shell: false, windowsHide: true, cwd: path.isAbsolute(c.command) ? path.dirname(c.command) : media.dir(), stdio: ['ignore', 'pipe', 'pipe'] });
        const t = setTimeout(() => { if (!done) { p.kill(); no(new Error(`${c.name} took longer than ${c.timeout} seconds and was stopped`)); done = true; } }, c.timeout * 1000);
        p.stdout.on('data', () => {}); p.stderr.on('data', (d) => { err = (err + d).slice(-4000); });
        p.on('error', (e) => { clearTimeout(t); if (!done) { done = true; no(new Error(`${c.name} could not start (${e.code || e.message}). Check the program path in Voice settings.`)); } });
        p.on('close', (code) => { clearTimeout(t); if (done) return; done = true; code === 0 ? ok() : no(new Error(`${c.name} stopped with code ${code}: ${err.trim().split(/\r?\n/).slice(-3).join(' ').slice(0, 300)}`)); });
      });
      if (!fs.existsSync(made) || !fs.statSync(made).size) throw new Error(`${c.name} finished but wrote no sound to {out}`);
      return { ...(await finish(made, out, { speed })), model: '' };
    } finally { fs.rmSync(textFile, { force: true }); fs.rmSync(made, { force: true }); }
  }
  async function makeWindows({ voice, text, speed, out }) { const f = await speak({ text, voice: voice || '', rate: 0 }, media.dir()); return { ...(await finish(f, out, { speed })), model: '' }; }

  async function make(o) {
    const text = String(o.text || '').replace(/\s+/g, ' ').trim(); if (!text) throw new Error('Give the words to say'); if (text.length > 5000) throw new Error('One line can have up to 5,000 characters. Split longer text into lines.');
    const speed = o.speed == null ? 1 : Number(o.speed); if (!(speed >= 0.5 && speed <= 2)) throw new Error('speed must be between 0.5 and 2');
    const v = V(), p = resolveProvider(v, o.provider), useDefault = !o.provider || p.id === resolveProvider(v, v.default.provider).id;
    const voice = String(o.voice || (useDefault ? v.default.voice : '') || '').trim(), model = String(o.model || (useDefault ? v.default.model : '') || '').trim(), mood = shortMood(o.mood);
    const dir = data('voice-cache'); fs.mkdirSync(dir, { recursive: true });
    const key = cacheKey({ provider: p.id, voice, model, text, mood, speed }), out = path.join(dir, key + '.wav'), meta = out.replace(/\.wav$/, '.json');
    let info;
    if (!o.fresh && fs.existsSync(out) && fs.existsSync(meta)) { try { info = { ...JSON.parse(fs.readFileSync(meta, 'utf8')), cached: true }; } catch {} }
    if (!info) {
      const args = { voice, model, text, mood, speed, out };
      const r = p.kind === 'gemini' ? await makeGemini(args) : p.kind === 'elevenlabs' ? await makeEleven(args) : p.kind === 'openai' ? await makeOpenai(p.cfg, args) : p.kind === 'command' ? await makeCommand(p.cfg, args) : await makeWindows(args);
      info = { provider: p.id, voice: p.kind === 'gemini' ? GEMINI_VOICES.find((x) => x.toLowerCase() === (voice || 'Puck').toLowerCase()) : voice || p.cfg?.voice || '', ...r, cached: false };
      fs.writeFileSync(meta, JSON.stringify(info));
    }
    const m = await media.probe(out); allow(m.path); return { ...m, ...info, duration: m.duration };
  }

  async function list() {
    const v = V(), out = [], gk = geminiKeys().length, ek = elevenKeys().length;
    out.push({ id: 'gemini', name: 'Google Gemini', ready: gk > 0, keys: gk, voices: GEMINI_VOICES, models: GEMINI_MODELS, moods: true, note: gk ? 'Prebuilt voices. Puck is the default; Achird is calm. mood is a short style such as "warmly" or "excited".' : 'No key yet: ' + NO_GEMINI_KEY });
    let ev = []; let enote = ek ? '' : 'No key yet: ' + NO_ELEVEN_KEY; if (ek) try { ev = (await listEleven()).map((x) => x.name); } catch (e) { enote = e.message; }
    out.push({ id: 'elevenlabs', name: 'ElevenLabs', ready: ek > 0, keys: ek, voices: ev, models: ELEVEN_MODELS, model: v.providers.elevenlabs.model, note: enote || 'Voices on the account, including cloned voices. Give voice by name or id.' });
    for (const e of v.providers.openai_compatible) out.push({ id: 'openai:' + e.name, name: e.name, kind: 'openai_compatible', ready: true, baseURL: e.baseURL, voices: e.voice ? [e.voice] : [], model: e.model, note: 'A voice server with an OpenAI-style /audio/speech address (for example Chatterbox, Kokoro or OpenAI). Other voice names the server knows also work.' });
    for (const c of v.providers.commands) out.push({ id: 'command:' + c.name, name: c.name, kind: 'command', ready: true, voices: c.voice ? [c.voice] : [], note: 'A program on this PC that the user set up. Pass voice and mood; the program decides what they mean.' });
    let wv = []; try { wv = (await windowsVoices()).map((x) => x.name); } catch {}
    out.push({ id: 'windows', name: 'Windows voices', ready: wv.length > 0, voices: wv, note: 'Built in, offline, free. Plain sounding.' });
    return { default: v.default, providers: out, ownRecording: 'To use the user\'s own recorded voice, import the file with import_media and place it with add_clip.' };
  }

  const API = {
    'voice:settings': () => pub(),
    'voice:list': () => list(),
    'voice:make': (o) => make(o || {}),
    'voice:default': ({ provider, voice, model }) => { const v = V(), p = resolveProvider(v, provider); v.default = { provider: p.id, voice: String(voice || '').trim().slice(0, 100), model: String(model || '').trim().slice(0, 100) }; return save(); },
    'voice:key:add': ({ provider, text }) => {
      const list = String(text || '').split(/[\s,;]+/).filter(Boolean); if (!list.length) throw new Error('Paste a key');
      if (provider === 'gemini') gem().keys.push(...list.map(newKey)); else if (provider === 'elevenlabs') { V().providers.elevenlabs.keys.push(...list.map(newKey)); elevenVoices = null; } else throw new Error('Unknown voice provider');
      return save();
    },
    'voice:key:remove': ({ provider, keyId }) => { if (provider === 'gemini') { const p = gem(); p.keys = p.keys.filter((k) => k.id !== keyId); } else if (provider === 'elevenlabs') { const p = V().providers.elevenlabs; p.keys = p.keys.filter((k) => k.id !== keyId); elevenVoices = null; } else throw new Error('Unknown voice provider'); return save(); },
    'voice:eleven:model': (model) => { V().providers.elevenlabs.model = String(model || '').trim() || ELEVEN_MODELS[0]; return save(); },
    'voice:endpoint:save': ({ name, baseURL, model, voice, key, removeKey }) => {
      const n = cleanName(name), url = String(baseURL || '').trim().replace(/\/+$/, ''); if (!n) throw new Error('Give the voice server a name'); if (!/^https?:\/\/[^\s]+$/.test(url)) throw new Error('The address must start with http:// or https://');
      const l = V().providers.openai_compatible, old = l.find((e) => e.name.toLowerCase() === n.toLowerCase()), e = { name: n, baseURL: url, model: String(model || '').trim(), voice: String(voice || '').trim(), ...(old?.key && !removeKey && { key: old.key }), ...(String(key || '').trim() && { key: seal(String(key).trim()) }) };
      if (old) l.splice(l.indexOf(old), 1, e); else l.push(e); return save();
    },
    'voice:endpoint:remove': (name) => { const p = V().providers; p.openai_compatible = p.openai_compatible.filter((e) => e.name !== name); return save(); },
    // Only from Voice settings, and Windows asks the user first, so nothing else can make the app run a program.
    'voice:command:save': async (c) => {
      const x = checkCommand(c), l = V().providers.commands;
      if (!SELFTEST) { const { dialog } = await import('electron'), r = await dialog.showMessageBox(ctx.win?.(), { type: 'warning', buttons: ['Allow', 'Cancel'], defaultId: 1, cancelId: 1, title: 'Voice program', message: `Let VideoScrive run this program to make voiceovers?`, detail: `${x.command}\n${x.args.join(' ')}\n\nAI apps can then use "${x.name}" by name, but they can never change the program or its arguments.` }); if (r.response !== 0) throw new Error('Not saved'); }
      const old = l.findIndex((e) => e.name.toLowerCase() === x.name.toLowerCase()); if (old >= 0) l.splice(old, 1, x); else l.push(x); return save();
    },
    'voice:command:remove': (name) => { const p = V().providers; p.commands = p.commands.filter((e) => e.name !== name); return save(); },
  };
  if (SELFTEST) {
    let server = null; const log = [];
    const tone = (rate, lead, len, tail) => { const n = Math.round(rate * (lead + len + tail)), b = Buffer.alloc(n * 2); for (let i = Math.round(rate * lead); i < Math.round(rate * (lead + len)); i++) b.writeInt16LE(Math.round(9000 * Math.sin((2 * Math.PI * 330 * i) / rate)), i * 2); return b; };
    Object.assign(API, {
      'voice:test:setup': (o = {}) => {
        const v = V();
        if (o.reset) { v.providers.openai_compatible = []; v.providers.commands = []; T.geminiBase = T.geminiKeys = T.elevenBase = null; v.default = defaults().default; try { fs.rmSync(limitsFile(), { force: true }); } catch {} hits.clear(); }
        if (o.command) { const x = checkCommand(o.command); v.providers.commands = v.providers.commands.filter((e) => e.name !== x.name).concat(x); }
        if (o.endpoint) API['voice:endpoint:save'](o.endpoint);
        if ('geminiBase' in o) T.geminiBase = o.geminiBase; if ('geminiKeys' in o) T.geminiKeys = o.geminiKeys && o.geminiKeys.map((value, i) => ({ id: 'test' + i + value, value }));
        saveSettings(); return { ffmpeg: ffmpegPath() };
      },
      // A fake voice server: /v1/audio/speech answers a WAV (24 kHz, 0.3 s air, 0.8 s tone, 0.3 s air);
      // /gemini/models/...:generateContent answers base64 PCM (24 kHz, 0.5 s air, 1 s tone, 0.5 s air), or 429 for the key "limited".
      'voice:test:mock': async () => {
        if (server) return { url: `http://127.0.0.1:${server.address().port}` };
        server = http.createServer((req, res) => {
          let body = ''; req.on('data', (d) => { body += d; }); req.on('end', () => {
            log.push({ path: req.url, auth: req.headers.authorization || '', gkey: req.headers['x-goog-api-key'] || '', body });
            if (req.url.startsWith('/v1/audio/speech')) { res.writeHead(200, { 'content-type': 'audio/wav' }); return res.end(pcmToWav(tone(24000, 0.3, 0.8, 0.3), 24000)); }
            if (/^\/gemini\/models\/[^/]+:generateContent/.test(req.url)) {
              if (req.headers['x-goog-api-key'] === 'limited') { res.writeHead(429, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ error: { code: 429, message: 'Quota exceeded for metric generate_requests_per_model_per_day, limit GenerateRequestsPerDayPerProjectPerModel', status: 'RESOURCE_EXHAUSTED' } })); }
              res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/L16;codec=pcm;rate=24000', data: tone(24000, 0.5, 1, 0.5).toString('base64') } }] } }] }));
            }
            res.writeHead(404); res.end('{"error":"not found"}');
          });
        });
        await new Promise((ok) => server.listen(0, '127.0.0.1', ok)); return { url: `http://127.0.0.1:${server.address().port}` };
      },
      'voice:test:log': () => log.splice(0),
    });
  }
  return API;
}
