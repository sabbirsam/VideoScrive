# VideoScrive

A desktop video editor for Windows in which every edit can be made by mouse, by typed request, by voice, or by another AI app through MCP.

Built with Electron, WebGL2 and FFmpeg. The interface is plain JavaScript with no framework and no bundler.

> VideoScrive is an independent project. It is not connected to or endorsed by Wondershare or Filmora. The layout will feel familiar to Filmora users; the application code, icons and effects are our own.

**Status:** version 0.3.0, early but usable. See [what is proven and what is not](PROGRESS.md), and [what is still missing](docs/FILMORA-GAPS.md).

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
- Subject tracking, stabilizing, background removal, face blur

**Sound**
- Speech to text and automatic captions, on your own PC
- Text to speech, noise reduction, voice filters, pitch, equalizer, mixer
- Silence removal, beat detection, music ducking, loudness leveling

**AI**
- An AI assistant that edits with the same tools as the buttons, with one Undo per request
- Works with Anthropic, OpenAI, Gemini, OpenRouter, Groq, DeepSeek, Mistral, xAI, Together, Ollama, LM Studio, or any OpenAI-compatible service, using your own keys
- Voice commands, and marks you draw on the picture to show the AI what you mean
- An MCP server with 91 tools, so other AI apps can edit for you

**Files**
- Export to H.264, H.265, AV1, WebM, MOV (ProRes), GIF, MP3 and WAV, with hardware encoding where available
- Import and export SRT captions, EDL and XML
- Record the screen, camera and microphone
- Search free stock media: Openverse without a key, Pexels and Pixabay with your free key

## Install

You need 64-bit Windows.

1. Get `VideoScrive-Setup-0.3.0.exe` from the [`dist`](dist) folder.
2. Run it. It is not signed, so Windows may show a warning.
3. For captions and voice commands, open the AI settings and download a speech model (142 MB for the smallest).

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

1. In VideoScrive, open **AI > Connect AI apps (MCP)** and switch it on.
2. Choose your app and copy the settings shown: Claude Desktop, Claude Code, Cursor, VS Code, Codex or Gemini CLI.
3. Ask it to edit, for example: "Import C:\clips\talk.mp4, cut the silent parts and add captions."

It is off by default. The server listens only on your own PC and asks for a password, which the copied settings handle for you. A connected app can import files you name, edit, save and export. Chat websites cannot reach it.

## Privacy

Editing, export and speech to text run on your PC. The internet is used only for AI services you add a key for, stock search and model downloads. API keys are encrypted by Windows.

## Contributing

1. Read [AGENTS.md](AGENTS.md) for the rules and [PROGRESS.md](PROGRESS.md) for the current state. They also guide AI coding tools.
2. Pick something from [the missing list](docs/FILMORA-GAPS.md) or open an issue.
3. Add a test for what you change, and run `npm test` and `npm run test:app`.
4. Open a pull request that says what changed and how you tested it.

Use only code and media whose license allows it. Do not copy code, artwork or effect packs from Filmora or other closed-source editors. OpenShot is GPL, so do not copy its code either.

## Licenses of included parts

| Part | License |
|---|---|
| FFmpeg (`build/bin`, and inside the built app) | GPL v3, see [its license](build/bin/ffmpeg-LICENSE.txt). Build and source: [gyan.dev](https://www.gyan.dev/ffmpeg/builds/) |
| MediaPipe | Apache 2.0, see [its license](src/vendor/mediapipe/LICENSE) |
| Everything in `content/` | Different for each part, see [the list](content/LICENSES.csv) and [notices](content/THIRD_PARTY_NOTICES.md) |
# VideoScrive
