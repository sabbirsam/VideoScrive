import test from 'node:test'; import assert from 'node:assert/strict';
import { fillArgs, pcmToWav, parseWav, trimSilence, tooLong, shortMood, cacheKey, geminiRequest, geminiAudio, openaiRequest, elevenRequest, resolveProvider, checkCommand, defaults, GEMINI_VOICES, NO_GEMINI_KEY } from '../../src/main/feat-voice.js';
import { placeLines, toLines } from '../../src/renderer/feat-voice.js';

test('command arguments: placeholders filled in one pass, text never on the command line', () => {
  const args = ['speak.py', '--text-file', '{text_file}', '--out', '{out}', '--voice', '{voice}', 'mood={mood}', '{unknown}'];
  const out = fillArgs(args, { text_file: 'C:\\t\\a.txt', out: 'C:\\t\\a.wav', voice: 'Ann {out}', mood: 'calm' });
  assert.deepEqual(out, ['speak.py', '--text-file', 'C:\\t\\a.txt', '--out', 'C:\\t\\a.wav', '--voice', 'Ann {out}', 'mood=calm', '{unknown}']);
  assert.equal(out.length, args.length, 'a value with spaces stays one argument');
  assert.ok(!out.some((a) => a.includes('Hello world')));
  assert.deepEqual(fillArgs(['{voice}'], {}), ['']);
  assert.throws(() => fillArgs('--out {out}', {}), /list/);
});
test('only valid programs are saved', () => {
  assert.throws(() => checkCommand({ name: 'x', command: 'py', args: ['a'] }), /\{out\}/);
  assert.throws(() => checkCommand({ name: '', command: 'py', args: ['{out}'] }), /name/);
  assert.throws(() => checkCommand({ name: 'x', command: 'py', args: '{out}' }), /list/);
  assert.throws(() => checkCommand({ name: 'x', command: 'py', args: ['{out}'], output: 'exe' }), /output/);
  const c = checkCommand({ name: 'My: TTS', command: 'C:\\py.exe', args: ['{out}'], timeout: 99999 }); assert.equal(c.name, 'My TTS'); assert.equal(c.timeout, 1800); assert.equal(c.output, 'wav');
});
test('PCM to WAV and back', () => {
  const pcm = Buffer.alloc(4800); for (let i = 0; i < 2400; i++) pcm.writeInt16LE(i % 200 - 100, i * 2);
  const w = pcmToWav(pcm, 24000); assert.equal(w.length, 44 + 4800); assert.equal(w.toString('ascii', 0, 4), 'RIFF'); assert.equal(w.readUInt32LE(24), 24000); assert.equal(w.readUInt32LE(28), 48000); assert.equal(w.readUInt16LE(34), 16);
  const r = parseWav(w); assert.equal(r.rate, 24000); assert.equal(r.channels, 1); assert.ok(r.data.equals(pcm));
  // A LIST chunk before the data, as FFmpeg sometimes writes.
  const list = Buffer.concat([Buffer.from('LIST'), Buffer.from([5, 0, 0, 0]), Buffer.from('INFOx'), Buffer.from([0])]), w2 = Buffer.concat([w.subarray(0, 36), list, w.subarray(36)]); w2.writeUInt32LE(w2.length - 8, 4);
  assert.ok(parseWav(w2).data.equals(pcm)); assert.throws(() => parseWav(Buffer.from('nope')), /WAV/);
});
test('silence trim keeps 60 ms of air', () => {
  const rate = 24000, s = new Int16Array(rate * 2); for (let i = rate * 0.5; i < rate * 1.5; i++) s[i] = Math.round(8000 * Math.sin(i / 3)) || 1000;
  const t = trimSilence(s, rate); assert.ok(Math.abs(t.from / rate - 0.44) < 0.003, 'start ' + t.from / rate); assert.ok(Math.abs(t.to / rate - 1.56) < 0.003, 'end ' + t.to / rate);
  assert.ok(trimSilence(new Int16Array(1000), rate).silent);
  const edge = new Int16Array(100).fill(5000), e = trimSilence(edge, rate); assert.equal(e.from, 0); assert.equal(e.to, 100);
});
test('takes far longer than their words are caught', () => { assert.ok(!tooLong(2, 'hello there friend')); assert.ok(tooLong(9, 'hello there friend')); assert.ok(!tooLong(1, '')); });
test('mood stays a few words', () => { assert.equal(shortMood('warmly'), 'warmly'); assert.equal(shortMood('in a very calm and slow and friendly voice please now'), 'in a very calm and slow'); assert.equal(shortMood('x:\ny'), 'x y'); assert.equal(shortMood(), ''); });
test('cache key covers provider, voice, model, text, mood and speed', () => {
  const a = { provider: 'gemini', voice: 'Puck', model: '', text: 'Hi', mood: '', speed: 1 }, k = cacheKey(a);
  assert.equal(k, cacheKey({ ...a })); for (const [x, v] of Object.entries({ provider: 'windows', voice: 'Achird', model: 'm', text: 'Hi!', mood: 'calm', speed: 0.9 })) assert.notEqual(cacheKey({ ...a, [x]: v }), k, x);
});
test('provider requests put keys only in headers', () => {
  const g = geminiRequest({ model: 'gemini-2.5-flash-preview-tts', key: 'AIza-secret', voice: 'Achird', mood: 'warmly', text: 'Hello' });
  assert.equal(g.url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent'); assert.equal(g.headers['x-goog-api-key'], 'AIza-secret'); assert.ok(!JSON.stringify(g.body).includes('secret'));
  assert.equal(g.body.contents[0].parts[0].text, 'Say warmly: Hello'); assert.equal(g.body.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName, 'Achird'); assert.deepEqual(g.body.generationConfig.responseModalities, ['AUDIO']);
  assert.equal(geminiRequest({ model: 'm', key: 'k', text: 'Plain' }).body.contents[0].parts[0].text, 'Plain');
  const o = openaiRequest({ baseURL: 'http://127.0.0.1:8004/v1/', model: 'chatterbox', voice: 'default' }, 'sk-1', { text: 'Hi' }); assert.equal(o.url, 'http://127.0.0.1:8004/v1/audio/speech'); assert.equal(o.headers.authorization, 'Bearer sk-1'); assert.deepEqual(o.body, { model: 'chatterbox', voice: 'default', input: 'Hi', response_format: 'wav' });
  assert.equal(openaiRequest({ baseURL: 'http://x/v1' }, '', { text: 'Hi' }).headers.authorization, undefined);
  const e = elevenRequest('https://api.elevenlabs.io', 'xi-secret', 'abc', { text: 'Hi' }); assert.equal(e.url, 'https://api.elevenlabs.io/v1/text-to-speech/abc?output_format=mp3_44100_128'); assert.equal(e.headers['xi-api-key'], 'xi-secret'); assert.equal(e.body.model_id, 'eleven_multilingual_v2');
});
test('Gemini sound is found in the reply', () => {
  const a = geminiAudio({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/L16;codec=pcm;rate=24000', data: 'AAAA' } }] } }] }); assert.equal(a.rate, 24000); assert.equal(a.b64, 'AAAA'); assert.equal(a.wav, false);
  assert.throws(() => geminiAudio({ candidates: [{ finishReason: 'OTHER' }] }), /OTHER/); assert.throws(() => geminiAudio({}), /no sound/);
});
test('voice tools are found by name only, never by path', () => {
  const v = defaults({ providers: { openai_compatible: [{ name: 'Chatterbox', baseURL: 'http://127.0.0.1:8004/v1' }], commands: [{ name: 'Tone', command: 'ffmpeg', args: ['{out}'] }] } });
  assert.equal(v.default.provider, 'gemini'); assert.equal(v.default.voice, 'Puck'); assert.ok(GEMINI_VOICES.includes('Achird'));
  assert.equal(resolveProvider(v).kind, 'gemini'); assert.equal(resolveProvider(v, 'ElevenLabs').kind, 'elevenlabs'); assert.equal(resolveProvider(v, 'windows').kind, 'windows');
  assert.equal(resolveProvider(v, 'openai:chatterbox').id, 'openai:Chatterbox'); assert.equal(resolveProvider(v, 'Chatterbox').kind, 'openai'); assert.equal(resolveProvider(v, 'command:Tone').kind, 'command'); assert.equal(resolveProvider(v, 'tone').kind, 'command');
  for (const bad of ['command:calc.exe', 'C:\\Windows\\System32\\calc.exe', 'openai:Tone', 'command:Chatterbox']) assert.throws(() => resolveProvider(v, bad), /no voice tool named/);
  assert.match(NO_GEMINI_KEY, /aistudio\.google\.com\/apikey/);
});
test('lines are placed back to back with the gap, or at their own start', () => {
  assert.deepEqual(placeLines([{}, {}, {}], [1, 2, 0.5], { start: 3, gap: 0.5 }), [3, 4.5, 7]);
  assert.deepEqual(placeLines([{}, { start: 10 }, {}], [1, 2, 1], { start: 0, gap: 0.25 }), [0, 10, 12.25]);
  assert.deepEqual(placeLines([{ start: -2 }], [1]), [0]);
  assert.deepEqual(toLines({ text: 'One\n\n  Two   words \n' }).map((l) => l.text), ['One', 'Two words']);
  assert.deepEqual(toLines({ lines: [{ text: 'A', mood: 'calm' }, { text: ' ' }], text: 'ignored' }), [{ text: 'A', mood: 'calm' }]);
});
