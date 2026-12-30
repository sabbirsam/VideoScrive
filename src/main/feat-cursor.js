// Feature: cursor, main process side. While a screen recording runs, notes where the mouse pointer is and when a
// button is pressed, as positions 0..1 across the recorded screen or window. Nothing else is read, and only then.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { screen, desktopCapturer } from 'electron';

const RATE = 60, MOST = RATE * 3600 * 4; // four hours

// Electron cannot report mouse buttons or where another program's window is. Windows PowerShell can, without
// native modules: one line per tick, "L R" button states (1 down, 2 pressed since the last tick) and the window box.
const HELPER = `
$ErrorActionPreference = 'Stop'
$t = Add-Type -Name Mouse -Namespace Vs -PassThru -MemberDefinition '
[DllImport("user32.dll")] public static extern short GetAsyncKeyState(int key);
[DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr value);
[DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr hwnd, int attribute, int[] rect, int size);'
try { [void]$t::SetProcessDpiAwarenessContext([IntPtr](-4)) } catch {}
$hwnd = [IntPtr][long]$env:VS_HWND
$rect = New-Object int[] 4
function state($key) { $v = [int]$t::GetAsyncKeyState($key); $s = 0; if ($v -band 0x8000) { $s = 1 }; if ($v -band 1) { $s += 2 }; $s }
while ($true) {
  $line = [string](state 1) + ' ' + [string](state 2)
  if ($hwnd -ne [IntPtr]::Zero -and $t::DwmGetWindowAttribute($hwnd, 9, $rect, 16) -eq 0) { $line += ' ' + ($rect -join ' ') }
  [Console]::Out.WriteLine($line)
  [Console]::Out.Flush()
  Start-Sleep -Milliseconds 20
}`;

let run = null;
const r4 = (v) => Math.round(v * 1e4) / 1e4;

function where() {
  if (!run?.bounds) return null;
  const b = run.bounds, p = screen.getCursorScreenPoint();
  if (run.pausedAt) return null;
  return { t: Math.round((performance.now() - run.t0 - (run.paused || 0))) / 1000, x: r4((p.x - b.x) / b.width), y: r4((p.y - b.y) / b.height) };
}

function helper(hwnd) {
  const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', HELPER], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, VS_HWND: String(hwnd || 0) } });
  let rest = '', down = [false, false]; const me = run;
  child.on('error', () => {});
  child.stdout.on('data', (d) => {
    const lines = (rest + d).split(/\r?\n/); rest = lines.pop();
    for (const line of lines) {
      const n = line.trim().split(/\s+/).map(Number); if (run !== me || n.length < 2 || n.some(Number.isNaN)) continue;
      me.buttons = true;
      if (n.length >= 6 && n[4] > n[2] && n[5] > n[3]) me.bounds = screen.screenToDipRect(null, { x: n[2], y: n[3], width: n[4] - n[2], height: n[5] - n[3] });
      const now = [!!(n[0] & 1), !!(n[1] & 1)];
      // A new press, or one so short that it began and ended between two ticks.
      if ([0, 1].some((i) => !down[i] && (now[i] || n[i] & 2)) && me.ticks++ > 0) { const q = where(); if (q && q.x >= 0 && q.x <= 1 && q.y >= 0 && q.y <= 1) me.clicks.push(q); }
      else me.ticks++;
      down = now;
    }
  });
  return child;
}

function stop() {
  const r = run; run = null; if (!r) return null;
  clearInterval(r.timer); r.child?.kill();
  if (r.samples.length < 2) return null;
  return { version: 1, source: r.kind, rate: RATE, clicksRecorded: r.buttons, samples: r.samples, clicks: r.clicks, ...(r.layout && { layout: r.layout, bounds: r.bounds }) };
}

export function handlers({ app, media, readJson, writeJson }) {
  app.on('will-quit', stop);
  const sidecar = (file) => file + '.cursor.json';
  return {
    // id is a capture source id, or { bounds } for several screens or an area (desktop coordinates in DIPs).
    'cursor:start': async (id) => {
      stop();
      if (id && typeof id === 'object' && id.bounds) { const b = id.bounds, me = (run = { kind: 'screen', t0: performance.now(), samples: [], clicks: [], buttons: false, ticks: 0, bounds: { x: +b.x, y: +b.y, width: +b.width, height: +b.height }, layout: id.layout || null }); me.timer = setInterval(() => { const q = where(); if (q && me.samples.length < MOST) me.samples.push(q); }, 1000 / RATE); me.child = helper(0); return { ok: true }; }
      const kind = String(id).startsWith('window:') ? 'window' : 'screen', me = (run = { kind, t0: performance.now(), samples: [], clicks: [], buttons: false, ticks: 0, bounds: null });
      if (kind === 'screen') {
        const source = (await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } })).find((s) => s.id === id), all = screen.getAllDisplays();
        const display = all.find((d) => String(d.id) === source?.display_id) || (all.length === 1 ? all[0] : null);
        if (run !== me) return { ok: false };
        if (!display) { run = null; return { ok: false, why: 'The recorded screen could not be matched' }; }
        me.bounds = display.bounds;
      }
      me.timer = setInterval(() => { const q = where(); if (q && me.samples.length < MOST) me.samples.push(q); }, 1000 / RATE);
      me.child = helper(kind === 'window' ? String(id).split(':')[1] : 0);
      return { ok: true };
    },
    'cursor:stop': async () => stop(),
    'cursor:now': async () => where(),
    'cursor:pause': async (on) => { if (!run) return false; if (on && !run.pausedAt) run.pausedAt = performance.now(); else if (!on && run.pausedAt) { run.paused = (run.paused || 0) + performance.now() - run.pausedAt; run.pausedAt = 0; } return true; },
    // The path is kept in a small file beside its recording.
    'cursor:save': async ({ file, data }) => {
      if (path.dirname(path.resolve(file)) !== path.resolve(media.dir()) || !fs.existsSync(file)) throw new Error('Not a recording');
      writeJson(sidecar(path.resolve(file)), data); return true;
    },
    'cursor:load': async (file) => { const d = readJson(sidecar(path.resolve(String(file))), null); return Array.isArray(d?.samples) ? d : null; },
  };
}
