# VideoScrive

A desktop video editor for Windows in which every edit can be made by mouse, by typed request, by voice, or by another AI app through MCP.

Built with Electron, WebGL2 and FFmpeg. The interface is plain JavaScript with no framework and no bundler.

**Status:** version 0.2.0, early but usable. See [what is proven and what is not](PROGRESS.md), and [what is still missing](docs/FILMORA-GAPS.md).

## Features

**Editing**
- Unlimited video and audio tracks, split, trim, ripple delete, groups, compound clips, markers, undo for everything
- Speed changes, speed ramps, reverse, freeze frame, smooth slow motion
- Keyframes with a curve editor, entrance and exit animations, camera moves
- Autosave and recovery

**Picture**
- 68 effects and 36 transitions, drawn on the graphics card
- Color grading: curves, wheels, HSL, HDR zones, grading layers, LUTs, match color, white balance, scopes
- Masks, track mattes, blend modes, chroma key, motion blur, 3D tilt
- Titles, 3D letters, shapes, stickers, templates
- Motion scenes (HTML + GSAP) and, when turned on, premium 3D motion graphics with Three.js: 3D titles, logo reveals, product turntables, glass cards and particle intros, made by hand or by an AI ([docs](docs/3D-MOTION-GRAPHICS.md))
- Subject tracking, stabilizing, background removal, face blur

**Sound**
- Speech to text and automatic captions, on your own PC
- Text to speech, noise reduction, voice filters, pitch, equalizer, mixer
- Silence removal, beat detection, music ducking, loudness leveling

**AI**
- An AI assistant that edits with the same tools as the buttons, with one Undo per request
- Works with Anthropic, OpenAI, Gemini, OpenRouter, Groq, DeepSeek, Mistral, xAI, Together, Ollama, LM Studio, or any OpenAI-compatible service, using your own keys (or a browser sign-in for Claude Console and OpenRouter)
- Voice commands, and marks you draw on the picture to show the AI what you mean
- An MCP server with 91 tools, so other AI apps can edit for you

**Files**
- Export to H.264, H.265, AV1, WebM, MOV (ProRes), GIF, MP3 and WAV, with hardware encoding where available
- Import and export SRT captions, EDL and XML
- Record the screen, camera and microphone
- Search free stock media: Openverse without a key, Pexels and Pixabay with your free key

## Install

You need 64-bit Windows 10 or 11.

1. Open the [newest release](https://github.com/sabbirsam/VideoScrive/releases/latest) and download
   **`VideoScrive-Setup-<version>.exe`**. That is the only file you need. `latest.json` next to it is for the
   update check.
2. Run it. It installs for your user only, into `%LOCALAPPDATA%\Programs\VideoScrive`, and adds Desktop and Start menu
   shortcuts. It is not code-signed yet, so Windows SmartScreen may say "Windows protected your PC": choose
   **More info**, then **Run anyway**.
3. For captions and voice commands, open the AI settings and download a speech model (142 MB for the smallest).

A silent install, for scripts and AI agents: `VideoScrive-Setup-<version>.exe /S`. Add `/D=C:\Path` (last, without
quotes) to install somewhere else.

### Updates

VideoScrive checks GitHub for a newer release a few seconds after it starts. When there is one, a notice appears once.
Close it or choose Later, and it stays away until VideoScrive is started again. **Update now** downloads the
installer, checks its SHA-256, and installs it after you agree. Your projects and settings stay.

You can check at any time with **Check for updates** on the start screen, or **Help > Check for updates**. It compares
your version with the newest release. To stop the check after start-up, untick it in that window.

## Set up for development

You need:

- 64-bit Windows
- [Node.js 24](https://nodejs.org)
- [Git](https://git-scm.com) with [Git LFS](https://git-lfs.com). Large files such as FFmpeg are stored in LFS, and without it you only get small placeholder files.

To get only the source and FFmpeg, without the large AI models and built apps (PowerShell):

```powershell
git lfs install
$env:GIT_LFS_SKIP_SMUDGE = "1"
git clone <repository address> VideoScrive
cd VideoScrive
Remove-Item Env:GIT_LFS_SKIP_SMUDGE
git lfs pull --include "build/bin/*"
npm ci
npm start
```

To get everything, use a plain `git clone`, or run `git lfs pull` later.

| Command | What it does |
|---|---|
| `npm start` | Opens the app from source |
| `npm test` | Unit tests, a few seconds |
| `npm run test:app` | Tests the real app in three windows, a minute or two |
| `node tests/app.mjs "--only=part of a name"` | Runs matching app tests only |
| `npm run dist` | Builds the installer into `dist/` |

About the app tests:

- They open windows on purpose and record your screen for about 3 seconds, into your temp folder. The camera and microphone are fake.
- Some need an NVIDIA graphics card, because they make their 4K samples with its encoder.
- Speech tests are skipped unless the model is in place. To include them, copy `content/ai_models/whisper-ggml-base/ggml-base.bin` to `%TEMP%\wvs-selftest\models\`.
- Timing tests can fail on a busy PC. Run a failed test alone before looking for a bug.

## How it is built

```
src/core/      Project model, editing commands, effects, color and sound math. No DOM or Node.
src/main/      Electron main process: files, FFmpeg jobs, AI providers, MCP server
src/renderer/  Interface, timeline, WebGL engine, player, export, AI assistant
src/vendor/    MediaPipe, for faces and background removal
tests/         Unit tests, and the starter for the app tests
docs/          Plan and missing features
build/         FFmpeg and the app icon, used by the installer
content/       Open AI models, fonts, LUTs and effect references for future features
dist/          Built app and installer
```

`content/` is not used by the app yet. It is there to build on.

The idea that matters most: **every edit is one command.** A command has a name, a description and a schema, and the buttons, shortcuts, voice, AI assistant and MCP all call it. Add a command once and it works everywhere.

### Add an editing command

Add it to `src/core/commands.js`. This is a complete example:

```js
def('mute_all_audio', 'Mute or unmute every audio track.', { muted: bool('true to mute, false to unmute') }, ['muted'], (p, a) => {
  const list = p.tracks.filter((t) => t.type === 'audio' && !t.locked);
  for (const t of list) t.muted = a.muted;
  return { changed: list.length };
});
```

| To add | Edit |
|---|---|
| An edit to the project | `src/core/commands.js` |
| A tool that reads files or analyzes media | `src/renderer/tools.js` |
| An effect or transition | `src/core/effects.js` |
| A menu item or shortcut | `src/renderer/actions.js` |
| An FFmpeg job | `src/main/media.js` |

## Connect an AI app (MCP)

Any AI app that supports MCP can drive VideoScrive with every tool the editor has: Claude Code, Claude Desktop,
Cursor, VS Code, Codex, Gemini CLI and others. It can make whole videos, record the screen, edit, hide things and export.

**One click:** in VideoScrive open **AI > Connect AI apps (MCP)** and press **Connect my AI apps**. It finds Claude Desktop, Claude
Code (every account), Cursor, VS Code, Codex and Gemini CLI, adds VideoScrive to their settings (each file is backed up
first as `*.before-videoscrive`) and installs the skill. Restart those apps once.

**Or from PowerShell:** after installing, run this once (add `--connect` to connect every app too):

```powershell
& "$env:LOCALAPPDATA\Programs\VideoScrive\VideoScrive.exe" --setup-ai | Out-String
```

It does three things:
- switches AI access on
- installs the VideoScrive skill (a guide for AI agents) into the skills folder of every Claude Code account and `~/.agents/skills`
- prints the exact settings for each app, also saved in `%APPDATA%\VideoScrive\ai-setup.json`

| App | What to do with `ai-setup.json` |
|---|---|
| Claude Code | Run the command in `connect.claudeCode` (`claude mcp add videoscrive ...`). |
| Claude Desktop | Settings, Developer, Edit Config: add `connect.mcpServers` to `claude_desktop_config.json`, then restart. |
| Cursor | Add `connect.mcpServers` to `%USERPROFILE%\.cursor\mcp.json`. |
| Gemini CLI | Add `connect.mcpServers` to `%USERPROFILE%\.gemini\settings.json`. |
| VS Code | "MCP: Open User Configuration", then add `connect.vscode`. |
| Codex | Add `connect.codex` to `%USERPROFILE%\.codex\config.toml`. |

Or do the same by hand: in VideoScrive open **AI > Connect AI apps (MCP)**, switch it on, choose your app and copy the
settings shown.

Then ask, for example: "Make a 60 second promo for my app from C:\clips\demo.mp4 with a voiceover and music", or
"Import C:\clips\talk.mp4, cut the silent parts and add captions."

How it works:
- **Opens by itself:** the AI app starts a small bridge (`VideoScrive.exe` running `mcp-bridge.cjs`). It opens
  VideoScrive at the first tool call (not when the AI app starts) and talks to it on `127.0.0.1` only, with a random password that never leaves your PC.
- **Off by default:** AI access stays off until you switch it on (or run `--setup-ai`).
- **Local only:** chat websites cannot reach it.
- **What a connected app can do:** import files you name, edit, record, save and export.
- **Small tool list:** only the core tools are listed at first. The AI finds the others with `find_tools`, which keeps
  token use low.

### For AI agents: install and connect VideoScrive

When asked to make or edit a video on Windows and the VideoScrive tools are missing:

1. Read `program` in `%APPDATA%\VideoScrive\ai-setup.json` (written at every start), or check
   `%LOCALAPPDATA%\Programs\VideoScrive\VideoScrive.exe`. If both are missing, ask the person first. Then download
   the `.exe` asset of `https://api.github.com/repos/sabbirsam/VideoScrive/releases/latest` and run it with `/S`.
2. Run `VideoScrive.exe --setup-ai` and read `%APPDATA%\VideoScrive\ai-setup.json`.
3. Register the server with your own app. For Claude Code, run `connect.claudeCode`. Then ask the person to restart the
   app.
4. Call `get_project`, read the `videoscrive` skill (`get_videoscrive_skill`), and follow it.

## Releasing a new version

Push a tag: `git tag v0.3.0 && git push origin v0.3.0`. The **Release** workflow (`.github/workflows/release.yml`)
builds the installer on Windows, using the tag as the version. It then publishes a GitHub release with
`VideoScrive-Setup-0.3.0.exe` and `latest.json` (its SHA-256). Every installed copy older than the tag then offers
the update. To build locally instead, run `npm run release` and upload both files from `dist/` to a release.

## Privacy

Editing, export and speech to text run on your PC. The internet is used only for AI services you add a key for, stock search and model downloads. API keys are encrypted by Windows. A Claude sign-in is kept in the VideoScrive data folder on your PC.

## Contributing

1. Read [AGENTS.md](AGENTS.md) for the rules and [PROGRESS.md](PROGRESS.md) for the current state. They also guide AI coding tools.
2. Pick something from [the missing list](docs/FILMORA-GAPS.md) or open an issue.
3. Add a test for what you change, and run `npm test` and `npm run test:app`.
4. Open a pull request that says what changed and how you tested it.

Use only code and media whose license allows it.

## License

VideoScrive is free software under the [GNU General Public License](LICENSE), version 3 or any later version. You may use, change and share it. If you share a changed version, share its source under the same license. It comes with no warranty.

### Included parts

| Part | License |
|---|---|
| FFmpeg (`build/bin`, and inside the built app) | GPL v3, see [its license](build/bin/ffmpeg-LICENSE.txt). Build and source: [gyan.dev](https://www.gyan.dev/ffmpeg/builds/) |
| MediaPipe | Apache 2.0, see [its license](src/vendor/mediapipe/LICENSE) |
| Three.js 0.188 (3D motion graphics) | MIT, see [its license](src/vendor/three/LICENSE) |
| opentype.js 1.3.4 (3D text from font files) | MIT, see [its license](src/vendor/three/addons/libs/opentype.LICENSE) |
| Everything in `content/` | Different for each part, see [the list](content/LICENSES.csv) and [notices](content/THIRD_PARTY_NOTICES.md) |
