// Feature: voiceovers with any voice tool (Google Gemini, ElevenLabs, OpenAI-compatible servers such as Chatterbox,
// programs the user set up, Windows voices). The AI and MCP pick a tool and a voice by name; each line becomes one
// clip on a voiceover track, and the tool answers where each line starts and ends so visuals can be timed to it.
import { h, modal, field, select, btn } from './ui.js';

// ---- Pure parts (unit tested)
// Lines from the tool arguments: lines [{ text, mood, start }] or text (one line per non-empty line of text).
export function toLines(a) {
  const raw = Array.isArray(a.lines) && a.lines.length ? a.lines : String(a.text || '').split(/\r?\n/).map((text) => ({ text }));
  return raw.map((l) => ({ ...l, text: String(l.text || '').replace(/\s+/g, ' ').trim() })).filter((l) => l.text);
}
// Start of each line: its own start if given, otherwise right after the line before plus the gap.
export function placeLines(lines, durations, { start = 0, gap = 0.3 } = {}) {
  const out = []; let t = Math.max(0, start);
  lines.forEach((l, i) => { const s = Math.max(0, l.start ?? t); out.push(s); t = s + durations[i] + gap; });
  return out;
}
const r3 = (x) => Math.round(x * 1000) / 1000;
const MEDIA_KEYS = ['kind', 'name', 'path', 'duration', 'width', 'height', 'fps', 'hasAudio', 'audioStreams'];
// A track for the voiceover: the newest track named Voiceover where every line fits, or a new one.
function voiceTrack(app, starts, durs) {
  const p = app.project, free = (t) => starts.every((s, i) => p.clips.filter((c) => c.trackId === t.id).every((c) => s + durs[i] <= c.start + 1e-4 || s >= c.start + c.duration - 1e-4));
  const t = [...p.tracks].reverse().find((x) => x.type === 'audio' && !x.locked && /^Voiceover( \d+)?$/.test(x.name || '') && free(x)); if (t) return t.id;
  const { trackId } = app.exec('add_track', { type: 'audio' }), n = p.tracks.filter((x) => /^Voiceover( \d+)?$/.test(x.name || '')).length;
  app.exec('update_track', { trackId, name: n ? `Voiceover ${n + 1}` : 'Voiceover' }); return trackId;
}
// Makes the sound for each line (one at a time, with progress and Stop), then places them all as one undo step.
export async function voiceover(app, a) {
  const lines = toLines(a); if (!lines.length) throw new Error('Give text, or lines with text'); if (lines.length > 300) throw new Error('Up to 300 lines at a time');
  const made = []; let model = a.model;
  await app.busy(`Making the voiceover (${lines.length} line${lines.length > 1 ? 's' : ''})`, async (progress, job) => {
    for (const [i, l] of lines.entries()) {
      if (job.cancelled) throw new Error('Stopped');
      const r = await host.call('voice:make', { provider: a.provider, voice: a.voice, model, text: l.text, mood: l.mood ?? a.mood, speed: a.speed, fresh: a.fresh });
      if (!model && r.model && r.provider === 'gemini') model = r.model; // one model for the whole video keeps the voice the same
      made.push(r); progress((i + 1) / lines.length);
    }
  });
  const durs = made.map((m) => m.duration), starts = placeLines(lines, durs, { start: a.start ?? app.player.time, gap: a.gap ?? 0.3 });
  return app.group(() => {
    const trackId = a.trackId || voiceTrack(app, starts, durs);
    const out = lines.map((l, i) => {
      const m = made[i], { mediaId } = app.exec('add_media', { media: { ...Object.fromEntries(MEDIA_KEYS.filter((k) => m[k] !== undefined).map((k) => [k, m[k]])), name: 'Voice: ' + l.text.slice(0, 40) } });
      const c = app.exec('add_clip', { mediaId, trackId, start: starts[i] }); app.exec('set_clip', { clipIds: [c.id], label: l.text.slice(0, 80) });
      const clip = app.project.clips.find((q) => q.id === c.id); return { clipId: c.id, text: l.text, start: r3(clip.start), end: r3(clip.start + clip.duration), duration: r3(clip.duration), ...(m.cached && { cached: true }), ...(m.warning && { warning: m.warning }) };
    });
    const first = made[0], fresh = made.filter((m) => !m.cached).length;
    return { provider: first.provider, voice: first.voice, model: first.model || undefined, trackId, lines: out, end: out[out.length - 1].end, note: `Voiceover: ${out.length} line${out.length > 1 ? 's' : ''} with ${first.provider}${first.voice ? ' (' + first.voice + ')' : ''}, ${r3(out[out.length - 1].end - out[0].start)} s.${fresh < made.length ? ` ${made.length - fresh} came from the cache.` : ''}` };
  });
}

// ---- Tools for the AI and MCP
export function register(kit) {
  const { def, S, N, B } = kit;
  def('list_voice_providers', 'List the voice tools for generate_voiceover: Google Gemini (prebuilt voices such as Puck, the default, and Achird), ElevenLabs (account and cloned voices), voice servers with an OpenAI-style address (Chatterbox, Kokoro, OpenAI ...), programs the user set up, and the Windows voices. Shows which are ready (have keys), their voices and models, and the default. To use the user\'s own recording instead, import it with import_media.', {}, [], () => host.call('voice:list'), { reads: true });
  const line = { type: 'object', properties: { text: S('the words of this line'), mood: S('a few words of style, for example "warmly" or "with excitement"; keep it short or it may be read aloud'), start: N('timeline seconds for this line; right after the previous line if left out', 0) }, required: ['text'], additionalProperties: false };
  def('generate_voiceover', 'Make a voiceover with any configured voice tool and put it on the timeline: one clip per line on a Voiceover audio track, back to back with gap seconds between lines, or each at its own start. Silence at both ends of each line is cut. Answers each line\'s clipId, start, end and duration so you can time text and visuals to the words. One undo step. Results are cached by provider, voice, model, text and mood, so asking again is free. provider is a name from list_voice_providers (gemini, elevenlabs, windows, openai:<server name>, command:<program name>); it cannot be a program path, and only the user can add programs (Voice settings). Leave provider and voice out for the user\'s default (Gemini, Puck). For the user\'s own recorded voice, use import_media and add_clip instead.', {
    lines: { type: 'array', description: 'the script, one entry per line or sentence', items: line }, text: S('the script as plain text; each non-empty line becomes one clip. Use lines instead to give moods or starts'),
    provider: S('voice tool name from list_voice_providers'), voice: S('voice name (Gemini: Puck, Achird, Kore ...; ElevenLabs: name or id; others: what list_voice_providers shows)'), model: S('model name, to override the default'), mood: S('style for every line that has no mood of its own'),
    start: N('timeline seconds of the first line; the playhead if left out', 0), gap: N('seconds of quiet between lines, default 0.3', 0, 10), trackId: S('audio track id; a Voiceover track is chosen or added if left out'), speed: N('playback speed of the voice, 0.5 to 2; leave out to keep the natural speed', 0.5, 2), fresh: B('make the sound again even if it is in the cache'),
  }, [], (a, app) => voiceover(app, a));
}

// ---- Voice settings window
const A_ = (href, text) => h('a', { href, target: '_blank', rel: 'noopener' }, text);
export function voiceSettings(app) {
  const body = h('div'), m = modal('Voice settings', body, { wide: true });
  let s = null, voices = null;
  const call = (ch, v) => app.attempt(async () => { s = await host.call(ch, v); draw(); });
  const play = (provider, voice) => app.attempt(async () => {
    app.toast('Making a test phrase…'); const r = await host.call('voice:make', { provider, voice: voice || undefined, text: 'Hello! This is how this voice sounds in VideoScrive.', fresh: true });
    const au = new Audio('wvs://app/__media?path=' + encodeURIComponent(r.path)); await au.play(); app.toast(`${r.provider}${r.voice ? ', ' + r.voice : ''}: ${r.duration.toFixed(1)} s`);
  });
  const pw = (ph) => h('input', { type: 'password', class: 'grow', autocomplete: 'off', placeholder: ph });
  const keyRows = (provider, keys) => keys.map((k) => h('div', { class: 'keyrow' }, h('span', {}, k.label), h('span', { class: 'st ' + (k.off ? '' : 'ready') }, k.off ? 'Off' : 'Saved'), h('span'), btn('trash', 'Remove key', () => call('voice:key:remove', { provider, keyId: k.id }))));
  const addKey = (provider, ph) => { const i = pw(ph); return h('div', { class: 'row' }, i, h('button', { class: 'btn', onclick: () => i.value.trim() && call('voice:key:add', { provider, text: i.value }) }, 'Add key')); };
  async function draw() {
    if (!s) s = await host.call('voice:settings');
    const ids = [['gemini', 'Google Gemini'], ['elevenlabs', 'ElevenLabs'], ['windows', 'Windows voices'], ...s.openai_compatible.map((e) => ['openai:' + e.name, e.name + ' (voice server)']), ...s.commands.map((c) => ['command:' + c.name, c.name + ' (program)'])];
    const d = { ...s.default }, voiceIn = h('input', { class: 'grow', list: 'vs-voices', value: d.voice || '', placeholder: 'Voice name, for example Puck', 'aria-label': 'Default voice', onchange: (e) => { d.voice = e.target.value; } });
    const list = h('datalist', { id: 'vs-voices' }, (d.provider === 'gemini' ? s.geminiVoices : (voices?.providers.find((p) => p.id === d.provider)?.voices || [])).map((v) => h('option', { value: v })));
    const modelIn = h('input', { class: 'grow', value: d.model || '', placeholder: 'Model (leave empty for the usual one)', 'aria-label': 'Default model', onchange: (e) => { d.model = e.target.value; } });
    // Voice server form, with presets.
    const ep = { name: h('input', { placeholder: 'Name, for example Chatterbox', 'aria-label': 'Server name' }), baseURL: h('input', { class: 'grow', placeholder: 'http://127.0.0.1:8004/v1', 'aria-label': 'Server address' }), model: h('input', { placeholder: 'Model', 'aria-label': 'Server model' }), voice: h('input', { placeholder: 'Voice', 'aria-label': 'Server voice' }), key: pw('Key (only if the server needs one)') };
    const preset = (o) => { for (const [k, v] of Object.entries(o)) ep[k].value = v; };
    // Program form.
    const cm = { name: h('input', { placeholder: 'Name, for example My Chatterbox', 'aria-label': 'Program name' }), command: h('input', { class: 'grow', placeholder: 'C:\\Python312\\python.exe', 'aria-label': 'Program path' }), args: h('textarea', { rows: 4, placeholder: 'One argument per line, for example:\nC:\\tts\\speak.py\n--text-file\n{text_file}\n--out\n{out}\n--voice\n{voice}', 'aria-label': 'Arguments' }), output: select(['wav', 'mp3', 'flac', 'ogg'].map((x) => [x, x.toUpperCase()]), 'wav', () => {}), voice: h('input', { placeholder: 'Default voice (optional)', 'aria-label': 'Program voice' }) };
    body.replaceChildren(
      h('h3', {}, 'Default voice'), h('p', { class: 'dim' }, 'Used when an AI or you make a voiceover without naming a voice tool.'),
      field('Voice tool', select(ids, d.provider, (v) => { d.provider = v; d.voice = v === 'gemini' ? 'Puck' : ''; s.default = d; draw(); })), field('Voice', h('div', { class: 'row' }, voiceIn, list)), field('Model', modelIn),
      h('div', { class: 'row' }, h('button', { class: 'btn hot', onclick: () => call('voice:default', d) }, 'Save default'), h('button', { class: 'btn', onclick: () => play(d.provider, voiceIn.value) }, 'Test')),
      h('h3', {}, 'Google Gemini'), h('p', { class: 'dim' }, ['30 natural voices such as Puck and Achird, with a mood (warm, excited, calm). Uses your Gemini keys, the same ones as in AI settings. Free keys: ', A_(s.links.gemini, 'aistudio.google.com/apikey'), '. Several keys take turns; a key that hits its daily limit rests until tomorrow.']),
      keyRows('gemini', s.gemini.keys), addKey('gemini', 'Paste one or more Gemini keys'), h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => play('gemini', d.provider === 'gemini' ? voiceIn.value : 'Puck') }, 'Test Gemini')),
      h('h3', {}, 'ElevenLabs'), h('p', { class: 'dim' }, ['Your ElevenLabs voices, including cloned ones. Key from ', A_(s.links.elevenlabs, 'elevenlabs.io'), ' (Profile, API keys).']),
      keyRows('elevenlabs', s.elevenlabs.keys), addKey('elevenlabs', 'Paste an ElevenLabs key'), field('Model', select(s.elevenModels.map((x) => [x, x]), s.elevenlabs.model, (v) => call('voice:eleven:model', v))), h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => play('elevenlabs') }, 'Test ElevenLabs')),
      h('h3', {}, 'Voice servers (OpenAI-compatible)'), h('p', { class: 'dim' }, ['Any server with an OpenAI-style /audio/speech address: Chatterbox (', A_(s.links.chatterbox, 'github.com/resemble-ai/chatterbox'), '; a Chatterbox TTS server usually listens on http://127.0.0.1:8004/v1 and can clone a voice from a short sample), Kokoro-FastAPI, or OpenAI itself. Start the server first, then add it here.']),
      s.openai_compatible.map((e) => h('div', { class: 'keyrow' }, h('span', {}, `${e.name}: ${e.baseURL}`), h('span', { class: 'dim' }, [e.model, e.voice].filter(Boolean).join(', ') + (e.hasKey ? ', key saved' : '')), h('button', { onclick: () => play('openai:' + e.name) }, 'Test'), btn('trash', 'Remove', () => call('voice:endpoint:remove', e.name)))),
      h('div', { class: 'row tools' }, h('span', { class: 'dim' }, 'Presets:'), h('button', { class: 'btn', onclick: () => preset({ name: 'Chatterbox', baseURL: 'http://127.0.0.1:8004/v1', model: 'chatterbox', voice: 'default' }) }, 'Chatterbox server'), h('button', { class: 'btn', onclick: () => preset({ name: 'Kokoro', baseURL: 'http://127.0.0.1:8880/v1', model: 'kokoro', voice: 'af_bella' }) }, 'Kokoro-FastAPI'), h('button', { class: 'btn', onclick: () => preset({ name: 'OpenAI', baseURL: 'https://api.openai.com/v1', model: 'gpt-4o-mini-tts', voice: 'alloy' }) }, 'OpenAI')),
      h('div', { class: 'row' }, ep.name, ep.baseURL), h('div', { class: 'row' }, ep.model, ep.voice, ep.key, h('button', { class: 'btn', onclick: () => call('voice:endpoint:save', Object.fromEntries(Object.entries(ep).map(([k, v]) => [k, v.value.trim()]))) }, 'Save server')),
      h('h3', {}, 'Programs on this PC'), h('p', { class: 'dim' }, 'For any other voice tool, for example a Python script that runs Chatterbox. Only you can add programs here, and Windows asks you to allow each one; AI apps can use them by name but can never change them. No command shell is used: the program gets the arguments below as they are. The text is written to a file; these are filled in: {text_file} (that file), {out} (where to write the sound), {voice}, {mood}.'),
      s.commands.map((c) => h('div', { class: 'keyrow' }, h('span', {}, c.name), h('span', { class: 'dim', title: [c.command, ...c.args].join(' ') }, `${c.command} ${c.args.join(' ')}`.slice(0, 70)), h('button', { onclick: () => play('command:' + c.name) }, 'Test'), btn('trash', 'Remove', () => call('voice:command:remove', c.name)))),
      h('div', { class: 'row' }, cm.name, cm.command), field('Arguments', cm.args), h('div', { class: 'row' }, h('span', { class: 'dim' }, 'Writes'), cm.output, cm.voice, h('button', { class: 'btn', onclick: () => call('voice:command:save', { name: cm.name.value, command: cm.command.value, args: cm.args.value.split(/\r?\n/).map((x) => x.trim()).filter(Boolean), output: cm.output.value, voice: cm.voice.value.trim() || undefined }) }, 'Add program')),
      h('h3', {}, 'Windows voices'), h('p', { class: 'dim' }, 'Always available, offline and free, but plain sounding.'), h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => play('windows') }, 'Test Windows voice')),
      h('p', { class: 'dim' }, 'Keys are encrypted by Windows and stay on this PC. The words you turn into speech go to the voice tool you pick.'));
  }
  app.attempt(async () => { await draw(); voices = await host.call('voice:list').catch(() => null); if (voices && document.body.contains(m.el)) draw(); });
  return m;
}
// A simple window to make a voiceover by hand.
function makeDialog(app) {
  const text = h('textarea', { rows: 6, placeholder: 'One line per sentence or paragraph. Each line becomes its own clip.', 'aria-label': 'Script' }), o = { provider: '', voice: '', mood: '' };
  const prov = h('div'), m = modal('Make a voiceover', [h('p', { class: 'dim' }, 'Placed at the playhead on a Voiceover track. Set up voice tools and keys in Voice settings.'), field('Script', text), prov,
    field('Mood', h('input', { placeholder: 'Optional, a few words: warmly, calm, excited', 'aria-label': 'Mood', onchange: (e) => { o.mood = e.target.value.trim(); } })),
    h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => { m.close(); voiceSettings(app); } }, 'Voice settings'), h('span', { class: 'grow' }), h('button', { class: 'btn hot', onclick: () => { if (!text.value.trim()) return text.focus(); m.close(); app.runTool('generate_voiceover', { text: text.value, ...(o.provider && { provider: o.provider }), ...(o.voice && { voice: o.voice }), ...(o.mood && { mood: o.mood }) }); } }, 'Make it'))]);
  host.call('voice:list').then((l) => { const voiceIn = h('input', { list: 'vo-voices', placeholder: l.default.voice || 'Voice', 'aria-label': 'Voice', onchange: (e) => { o.voice = e.target.value.trim(); } }), dl = h('datalist', { id: 'vo-voices' }), fillV = (id) => dl.replaceChildren(...(l.providers.find((p) => p.id === id)?.voices || []).map((v) => h('option', { value: v })));
    fillV(l.default.provider); prov.replaceChildren(field('Voice tool', select([['', `Default (${l.default.provider}${l.default.voice ? ', ' + l.default.voice : ''})`], ...l.providers.map((p) => [p.id, p.name + (p.ready ? '' : ' (not set up)')])], '', (v) => { o.provider = v; fillV(v || l.default.provider); })), field('Voice', h('div', { class: 'row' }, voiceIn, dl))); }, (e) => prov.replaceChildren(h('p', {}, e.message)));
  return m;
}
export function actions(app, ui, A) {
  return { voiceSettings: A('Voice settings', '', () => voiceSettings(app)), voMake: A('Make a voiceover (any voice)', '', () => makeDialog(app)) };
}
export const menus = { AI: ['voMake', 'voiceSettings'] };

// ---- Self tests. No paid or real service is called: fake servers in the main process and FFmpeg as a "program".
export async function selftests({ app, test, ok, near, base, callTool }) {
  const clip = (id) => app.project.clips.find((c) => c.id === id), uniq = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const setup = (o) => host.call('voice:test:setup', o);
  await test('voiceover: a program the user set up, lines back to back', async () => {
    const { ffmpeg } = await setup({ reset: true });
    // A "voice program": FFmpeg makes 0.3 s of quiet, then a tone as long as {mood} seconds, then quiet.
    await setup({ command: { name: 'Tone', command: ffmpeg, args: ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', "aevalsrc='if(between(t,0.3,0.3+{mood}),0.5*sin(2*PI*440*t),0)':d=2.5:s=24000", '{out}'], output: 'wav' } });
    base(); const tag = uniq(), r = await callTool(app, 'generate_voiceover', { provider: 'command:Tone', lines: [{ text: 'First line ' + tag, mood: '0.8' }, { text: 'Second line ' + tag, mood: '1.2' }], start: 1, gap: 0.5 });
    ok(r.lines.length === 2, 'two clips expected'); const [a, b] = r.lines, f = 1 / app.project.fps;
    near(a.start, 1, f, 'first line start'); near(a.duration, 0.92, 0.05, 'first line length after trimming (0.8 s + 2 x 60 ms)'); near(b.duration, 1.32, 0.05, 'second line length'); near(b.start, a.end + 0.5, f + 0.01, 'second line should start one gap after the first');
    ok(clip(a.clipId).trackId === r.trackId && clip(b.clipId).trackId === r.trackId, 'not on one track'); ok(app.project.tracks.find((t) => t.id === r.trackId).name === 'Voiceover', 'track not named Voiceover'); ok(clip(a.clipId).label === 'First line ' + tag, 'clip label is not the line text');
    const n = app.project.clips.length; app.undo(); ok(app.project.clips.length === n - 2, 'one undo should remove both lines');
    const again = await callTool(app, 'generate_voiceover', { provider: 'Tone', lines: [{ text: 'First line ' + tag, mood: '0.8' }] }); ok(again.lines[0].cached, 'the same line was not taken from the cache');
    return `${a.duration} s + gap + ${b.duration} s; cache works`;
  });
  await test('voiceover: OpenAI-compatible server gets the key', async () => {
    const { url } = await host.call('voice:test:mock'); await setup({ reset: true }); await setup({ endpoint: { name: 'Mock Chatterbox', baseURL: url + '/v1', model: 'chatterbox', voice: 'default', key: 'test-secret-123' } }); await host.call('voice:test:log');
    base(); const r = await callTool(app, 'generate_voiceover', { provider: 'openai:Mock Chatterbox', text: 'Hello from the server ' + uniq(), start: 0 }), log = await host.call('voice:test:log');
    ok(log.length === 1 && log[0].path === '/v1/audio/speech', 'wrong request: ' + JSON.stringify(log.map((x) => x.path))); ok(log[0].auth === 'Bearer test-secret-123', 'the key was not sent as Bearer'); const body = JSON.parse(log[0].body); ok(body.model === 'chatterbox' && body.voice === 'default' && body.response_format === 'wav' && /Hello/.test(body.input), 'wrong body ' + log[0].body);
    near(r.lines[0].duration, 0.92, 0.05, 'length after trimming'); const s = await host.call('voice:settings'); ok(!JSON.stringify(s).includes('test-secret') && s.openai_compatible[0].hasKey, 'the key reached the page'); return `${r.lines[0].duration} s`;
  });
  await test('voiceover: Gemini PCM, trimming, key rotation and limits', async () => {
    const { url } = await host.call('voice:test:mock'); await setup({ reset: true }); await setup({ geminiBase: url + '/gemini', geminiKeys: ['limited', 'good-key'] }); await host.call('voice:test:log');
    base(); const tag = uniq(), r = await callTool(app, 'generate_voiceover', { lines: [{ text: 'Welcome to the show ' + tag, mood: 'warmly' }, { text: 'Here is how it works ' + tag }] }), log = await host.call('voice:test:log');
    ok(r.provider === 'gemini' && r.voice === 'Puck', 'default should be Gemini with Puck: ' + r.provider + ' ' + r.voice); ok(r.model === 'gemini-2.5-flash-preview-tts', 'first model not used: ' + r.model);
    near(r.lines[0].duration, 1.12, 0.05, '24 kHz PCM became the wrong length (1 s tone + 2 x 60 ms)'); const m = app.project.media.find((x) => x.id === clip(r.lines[0].clipId).mediaId); ok(m.kind === 'audio' && m.duration > 1, 'not a sound file');
    const b0 = JSON.parse(log.find((x) => x.gkey === 'good-key').body); ok(b0.contents[0].parts[0].text === `Say warmly: Welcome to the show ${tag}`, 'wrong prompt ' + b0.contents[0].parts[0].text); ok(b0.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName === 'Puck' && b0.generationConfig.responseModalities[0] === 'AUDIO', 'wrong config');
    ok(log.filter((x) => x.gkey === 'limited').length <= 1, 'a key over its daily limit was tried again: ' + log.filter((x) => x.gkey === 'limited').length);
    await setup({ geminiKeys: ['limited'] }); let err; try { await callTool(app, 'generate_voiceover', { text: 'Out of quota ' + uniq() }); } catch (e) { err = e; } ok(err && /limit/.test(err.message) && /Add more Gemini keys/.test(err.message), 'no clear limit message: ' + err?.message);
    return `${r.lines[0].duration} s; ${err.message.slice(0, 80)}`;
  });
  await test('voiceover: Gemini without a key asks for one', async () => {
    await setup({ reset: true }); const s = await host.call('settings:get'); if (s.providers.find((p) => p.id === 'gemini')?.keys.length) return 'NOT TESTED: a Gemini key is set, and tests never call a paid service';
    base(); const n = app.project.clips.length; let err; try { await callTool(app, 'generate_voiceover', { text: 'Hello ' + uniq() }); } catch (e) { err = e; }
    ok(err && /aistudio\.google\.com\/apikey/.test(err.message) && /Voice settings/.test(err.message), 'no clear message: ' + err?.message); ok(app.project.clips.length === n, 'something was added'); return err.message.slice(0, 90);
  });
  await test('voiceover: the AI cannot run a program', async () => {
    await setup({ reset: true }); base(); const tries = [{ text: 'hi', command: 'calc.exe' }, { text: 'hi', provider: 'command:calc.exe' }, { text: 'hi', provider: 'C:\\Windows\\System32\\calc.exe' }, { text: 'hi', provider: 'command:Tone', args: ['{out}'] }], bad = [];
    for (const a of tries) { try { await callTool(app, 'generate_voiceover', a); bad.push(JSON.stringify(a)); } catch (e) { if (!/not a known option|no voice tool named/.test(e.message)) bad.push(e.message); } }
    ok(!bad.length, 'accepted or wrong error: ' + bad.join(' | ')); const l = await callTool(app, 'list_voice_providers', {}); ok(l.providers.some((p) => p.id === 'gemini') && l.default.voice === 'Puck', 'list_voice_providers is wrong');
    for (const n of ['voice_command_save', 'voice:command:save', 'voice:test:setup']) { let reached = true; try { await callTool(app, n, { name: 'x', command: 'calc.exe', args: ['{out}'] }); } catch { reached = false; } ok(!reached, n + ' is reachable as a tool'); }
  });
  await test('voiceover: settings window opens and closes', async () => {
    const q = (k) => document.querySelectorAll(k); app.actions.voiceSettings.run(); for (let i = 0; i < 40 && !/Chatterbox/.test(q('.modal')[0]?.textContent || ''); i++) await new Promise((r) => setTimeout(r, 100));
    const t = q('.modal')[0]?.textContent || ''; ok(/Puck/.test(document.querySelector('.modal input[aria-label="Default voice"]')?.value || '') && /Chatterbox server/.test(t) && /aistudio/.test(t) && /elevenlabs\.io/.test(t), 'settings window content: ' + t.slice(0, 200)); ok(!/undefined|\[object/.test(t), 'raw values shown');
    [...q('.modal button')].find((b) => b.textContent === 'Chatterbox server').click(); ok(document.querySelector('.modal input[aria-label="Server address"]').value === 'http://127.0.0.1:8004/v1', 'preset did not fill the address');
    q('.modal header button')[0].click(); ok(!q('.shade').length, 'did not close'); app.actions.voMake.run(); ok(q('.shade').length === 1, 'voiceover window did not open'); q('.modal header button')[0].click(); await setup({ reset: true });
  });
}
