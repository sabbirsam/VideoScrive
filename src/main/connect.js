// Helps AI apps on this PC find VideoScrive: the settings each app needs, writing them into the apps that are here,
// and the note (LOCATION.md) that tells an AI agent where VideoScrive is and how to open and call it.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const NAME = 'videoscrive', ENV = { ELECTRON_RUN_AS_NODE: '1' };
// command = VideoScrive.exe, args = [bridge, address file]
export function connectInfo(command, args) {
  const server = { command, args, env: ENV };
  return { command, args, env: ENV, claudeCode: `claude mcp add ${NAME} --scope user --env ELECTRON_RUN_AS_NODE=1 -- ${[command, ...args].map((x) => `"${x}"`).join(' ')}`, mcpServers: { [NAME]: server }, vscode: { servers: { [NAME]: { type: 'stdio', ...server } } },
    codex: `[mcp_servers.${NAME}]\ncommand = '${command}'\nargs = [${args.map((x) => `'${x}'`).join(', ')}]\nenv = { ELECTRON_RUN_AS_NODE = "1" }` };
}

const isDir = (d) => fs.statSync(d, { throwIfNoEntry: false })?.isDirectory(), list = (d) => { try { return fs.readdirSync(d); } catch { return []; } };
// Claude Code can keep several accounts, each in its own .claude... folder.
export const claudeFolders = (home) => list(home).filter((n) => /^\.claude(-[\w-]+)?$/.test(n) && isDir(path.join(home, n)) && (n === '.claude' || fs.existsSync(path.join(home, n, '.claude.json')))).map((n) => path.join(home, n));

function save(file, text) {
  if (fs.existsSync(file) && !fs.existsSync(file + '.before-videoscrive')) fs.copyFileSync(file, file + '.before-videoscrive');
  const tmp = `${file}.${process.pid}.tmp`; fs.writeFileSync(tmp, text); fs.renameSync(tmp, file);
}
// Adds only our own entry. A file that is not plain JSON is left alone, never rewritten.
export function putJson(file, key, entry) {
  let all = {}; const text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '') : '';
  if (text.trim()) { try { all = JSON.parse(text); } catch { throw new Error('its settings file could not be read, so it was left alone'); } if (!all || typeof all !== 'object' || Array.isArray(all) || (all[key] && typeof all[key] !== 'object')) throw new Error('its settings file has an unknown shape, so it was left alone'); }
  if (JSON.stringify(all[key]?.[NAME]) === JSON.stringify(entry)) return false;
  (all[key] ||= {})[NAME] = entry; save(file, JSON.stringify(all, null, 2) + '\n'); return true;
}
export function putToml(file, block) {
  const text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '', out = []; let ours = false;
  for (const l of text.split(/\r?\n/)) { if (/^\s*\[/.test(l)) ours = new RegExp(`^\\s*\\[mcp_servers\\.${NAME}(\\.|\\])`).test(l); if (!ours) out.push(l); }
  const next = `${out.join('\n').trimEnd()}\n\n${block}\n`.trimStart(); if (next === text) return false; save(file, next); return true;
}
const shell = (line, env) => new Promise((ok) => { const p = spawn('cmd.exe', ['/d', '/s', '/c', `"${line}"`], { windowsHide: true, windowsVerbatimArguments: true, env: { ...process.env, ...env } }); let out = ''; const t = setTimeout(() => p.kill(), 60000); p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (out += d)); p.on('error', () => ok({ code: 1, out })); p.on('close', (code) => { clearTimeout(t); ok({ code, out }); }); });

// Connects every AI app found. Each result: { app, ok, note }. Nothing is created for apps that are not on this PC.
export async function connectApps({ command, args, home, roaming, local, run = shell }) {
  const info = connectInfo(command, args), server = info.mcpServers[NAME], out = [];
  const put = (app, fn) => { try { out.push({ app, ok: true, note: fn() ? 'connected' : 'already connected' }); } catch (e) { out.push({ app, ok: false, note: e.message }); } };
  const store = list(path.join(local, 'Packages')).filter((n) => /^Claude_/.test(n)).map((n) => path.join(local, 'Packages', n, 'LocalCache', 'Roaming', 'Claude')); // the Microsoft Store version keeps its settings here
  const desktop = [path.join(roaming, 'Claude'), ...store].filter(isDir);
  if (desktop.length) put('Claude Desktop', () => desktop.map((d) => putJson(path.join(d, 'claude_desktop_config.json'), 'mcpServers', server)).some(Boolean));
  if (isDir(path.join(home, '.cursor'))) put('Cursor', () => putJson(path.join(home, '.cursor', 'mcp.json'), 'mcpServers', server));
  if (isDir(path.join(home, '.gemini'))) put('Gemini CLI', () => putJson(path.join(home, '.gemini', 'settings.json'), 'mcpServers', server));
  if (isDir(path.join(roaming, 'Code', 'User'))) put('VS Code', () => putJson(path.join(roaming, 'Code', 'User', 'mcp.json'), 'servers', info.vscode.servers[NAME]));
  if (isDir(path.join(home, '.codex'))) put('Codex', () => putToml(path.join(home, '.codex', 'config.toml'), info.codex));
  const claude = claudeFolders(home);
  if (claude.length) {
    if ((await run('where claude')).code) out.push({ app: 'Claude Code', ok: false, note: 'the claude command was not found' });
    else {
      // Claude Code changes its own settings; the plain run is the normal account, the others are extra accounts.
      const accounts = [undefined, ...claude.filter((d) => fs.existsSync(path.join(d, '.claude.json')))];
      const done = await Promise.all(accounts.map(async (d) => { const env = { CLAUDE_CONFIG_DIR: d }; await run(`claude mcp remove ${NAME} --scope user`, env); return run(info.claudeCode, env); })), bad = done.filter((r) => r.code).length;
      out.push({ app: 'Claude Code', ok: !bad, note: bad ? `${bad} of ${accounts.length} accounts could not be connected` : accounts.length > 1 ? `connected, ${accounts.length} accounts` : 'connected' });
    }
  }
  return out;
}

// For AI agents. Kept next to the skill and refreshed at every start, so it is right even after VideoScrive moved.
export function locationNote({ command, args, version }) {
  return `# Where VideoScrive is on this PC

Written by VideoScrive ${version} itself each time it starts. Do not search the disk; use these.

- Program: \`${command}\`
- Open it (PowerShell): \`Start-Process "${command}"\`
- First time only, switches AI access on: \`& "${command}" --setup-ai | Out-String\`
- Same, and connects every AI app on this PC (ask the person first, it edits those apps' MCP settings): \`& "${command}" --setup-ai --connect | Out-String\`

## Use it now, without MCP tools in this session

If you can run commands but have no VideoScrive tools yet, call any tool through the bridge. It opens VideoScrive if needed and prints one JSON reply.

\`\`\`powershell
$env:ELECTRON_RUN_AS_NODE = '1'
'{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"get_project","arguments":{"brief":true}}}' | & "${command}" ${args.map((a) => `"${a}"`).join(' ')} | Out-String
Remove-Item Env:ELECTRON_RUN_AS_NODE
\`\`\`

Use \`"method":"tools/list"\` (no params) to see the tools. Remove the variable before opening the program itself.

## Connect this AI app for good

Claude Code:

\`\`\`
${connectInfo(command, args).claudeCode}
\`\`\`

Settings for other apps: \`connect\` in \`%APPDATA%\\VideoScrive\\ai-setup.json\`. Restart the AI app afterwards.
`;
}
