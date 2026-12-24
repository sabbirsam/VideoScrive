// Text to speech with the voices installed in Windows. The words travel through a file, never through the command line.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const HEAD = "$ErrorActionPreference='Stop';[Console]::OutputEncoding=[Text.Encoding]::UTF8;Add-Type -AssemblyName System.Speech;$s=New-Object System.Speech.Synthesis.SpeechSynthesizer;";
function ps(script, env = {}) { return new Promise((ok, no) => { const c = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(HEAD + script, 'utf16le').toString('base64')], { windowsHide: true, env: { ...process.env, ...env } }); let o = '', e = ''; c.stdout.on('data', (d) => { o += d; }); c.stderr.on('data', (d) => { e += d; }); c.on('error', no); c.on('close', (n) => (n ? no(new Error('Windows could not speak this text. ' + e.replace(/<[^>]+>|#< CLIXML/g, ' ').trim().slice(0, 200))) : ok(o))); }); }
let list; export const voices = () => (list ??= ps("$s.GetInstalledVoices()|?{$_.Enabled}|%{$_.VoiceInfo.Name+'|'+$_.VoiceInfo.Culture.Name+'|'+$_.VoiceInfo.Gender}").then((o) => o.split(/\r?\n/).filter(Boolean).map((l) => { const [name, language, gender] = l.split('|'); return { name, language, gender }; }), (e) => { list = null; throw e; }));
export async function speak({ text, voice = '', rate = 0 }, dir) {
  text = String(text || '').trim(); if (!text) throw new Error('Type what should be said'); if (text.length > 20000) throw new Error('That text is too long. Use up to 20,000 characters.');
  const id = `voice-${Date.now()}`, txt = path.join(dir, id + '.txt'), out = path.join(dir, id + '.wav'); fs.writeFileSync(txt, text, 'utf8');
  try { await ps('if($env:VS_VOICE){$s.SelectVoice($env:VS_VOICE)};$s.Rate=[int]$env:VS_RATE;$s.SetOutputToWaveFile($env:VS_OUT);$s.Speak([IO.File]::ReadAllText($env:VS_TXT,[Text.Encoding]::UTF8));$s.Dispose()', { VS_VOICE: String(voice), VS_RATE: String(Math.max(-10, Math.min(10, Math.round(rate)))), VS_OUT: out, VS_TXT: txt }); } finally { fs.rmSync(txt, { force: true }); }
  return out;
}
