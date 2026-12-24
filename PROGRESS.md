# VideoScrive progress tracker

Read this first. When the user says "read the progress tracker", read this file, then continue from **Start here next**.

**Last updated:** 2026-12-24, version 0.1.0. The interface matches the user's Filmora 16.2.1 screenshots, other AI apps can control the editor (MCP), and the first real video was made through it.

## Start here next

1. **Try AI editing with a real key.** Only scripted replies have been tested. The user has to add a key in AI settings.
2. **Get the user's review of the first real video**, `..\target\Rankmira demo - new voice + subtitles 60fps.mp4`, and fix what bothers them. Its project is `Documents\VideoScrive\Rankmira demo - new voice.wvs`.
3. **Faster 4K export.** It runs at about 17 to 19 frames a second (1080p: about 70). Per 4K frame: about 20 ms waiting for the decoder, 7 drawing, 10 reading back, 11 sending. FFmpeg alone reaches about 80. Sending frames by `wvs://` fetch was slower and a MessagePort gained about 3%, so do not retry those. Next idea: encode in the page with WebCodecs `VideoEncoder`, so only small compressed data leaves the page.
4. Build what is listed in `docs/FILMORA-GAPS.md`.

## How to run

- Project folder: `VideoScrive`, inside the Filmora download folder. It is being prepared for a public GitHub repository: `README.md`, `.gitignore` and `.gitattributes` (Git LFS) are ready, nothing is committed yet. License: GPL v3 or later. The projects in `content/` are plain copies; `content/VERSIONS.md` has their sources and commits. From source the app uses `build/bin/ffmpeg.exe`.
- Use Node 24; the system Node 18 is too old. PowerShell: `$env:PATH = "C:\Tools\RE\node24;$env:PATH"`. Git Bash: `export PATH="/c/Tools/RE/node24:$PATH"`.
- `npm start` opens the app. `npm test` runs unit tests. `npm run dist` builds the installer in about 2 minutes.
- `npm run test:app` tests the real app in three windows at once, in about 1 minute. For one test: `node tests/app.mjs "--only=part of its name"`. For the packaged app: `node tests/app.mjs dist/win-unpacked/VideoScrive.exe`.
- Results and pictures go to `%TEMP%\wvs-selftest-1`, `-2` and `-3`. The windows are shown on purpose, because a hidden window does not paint.
- The speech tests need `ggml-base.bin` in `%TEMP%\wvs-selftest\models`. It is there now. Without it, they are skipped.
- The tests use a fake microphone and a fake camera fed from `tests/fixtures`, never the user's own. The screen recording test does record the real screen for about 3 seconds, into the temp folder.
- The stock media test needs the internet. It passes with the note "NOT TESTED" when the site does not answer.

## Last test run (2026-12-24)

- Unit tests: 33 pass, 0 fail.
- Self test from source: 43 pass, 0 fail. This was before the change that divides speech at pauses, which is covered by the unit tests, the packaged run and a real 4 minute voice.
- Packaged app (`dist\win-unpacked\VideoScrive.exe`), full run twice: one different test failed each time. First screen recording ("Nothing was recorded"), then the 4K playback test (picture and clock apart after a jump). Each passed when run alone (3 of 3, and 1 of 1). Most likely the three test windows compete for the graphics card, but that is not proven. Look here first if the user sees an empty recording or late picture.

## Status

**done** = proven by a test. **partly** = some of it is proven.

| Piece | Files | Status |
|---|---|---|
| Project model, undo, editing commands | `src/core/model.js`, `commands.js` | done |
| 68 effects and 36 transitions | `src/core/effects.js` | partly: all run; the look of each has not been reviewed one by one |
| Picture engine, transform, 3D tilt, shadow, corners, masks, LUT | `src/renderer/engine.js`, `draw.js` | done |
| Preview playback | `src/renderer/player.js` | done, also with a 10 minute 4K60 file and 10-bit H.265 |
| Export: H.264, H.265, AV1, WebM, MOV, GIF, MP3, WAV | `src/renderer/exporter.js`, `src/core/audio.js` | done. Frames travel as NV12, except GIF and MOV, which use RGBA |
| Same colors in player, still and export | `engine.js`, `looks()` in `src/main/media.js` | done |
| Compound clips, groups | `commands.js`, `expand` and `insideOf` in `model.js` | done |
| Silence, scenes, beats, volume, tracking, reverse, freeze, stabilize, auto color, vocal remover, enhance | `src/renderer/tools.js`, `src/main/media.js` | done on generated clips. The vocal remover only cancels sound in the middle of a stereo mix |
| Background removal, face mosaic | `src/renderer/ml.js`, `src/vendor/mediapipe` | done on one painting; not tried on moving people |
| Speech to text, captions, text to speech | `src/main/media.js`, `speak.js` | done in English, also on a real 4 minute voice; other languages not tried. Sound is divided at pauses, 28 seconds at most. The small model misspells product names |
| Colour grading: curves, wheels, HSL, HDR zones, layers, match, white balance | `src/core/grade.js`, `src/renderer/grading.js` | done |
| Entrance, exit, loop and camera moves, speed ramps, motion blur, matte | `src/core/moves.js`, `commands.js`, `engine.js` | done |
| Voice filters and characters, pitch, balance, mixer | `src/core/audio.js`, `player.js`, `app.js` | done |
| Other AI apps control the editor (MCP) | `src/main/mcp.js`, `mcp-bridge.cjs`, `src/renderer/mcp.js` | done: each of the 91 tools was called once through the bridge on a scratch project and worked, plus the self test and a real 5 minute video. That run checks that tools answer, not every result. Tried with our own MCP client, not yet from Claude Desktop, Cursor or others |
| Voice command, voiceover, camera, screen, all together | `agent.js`, `app.js` | done with fake devices |
| Stock media | `src/main/stock.js`, `library.js` | Openverse done; Pexels and Pixabay need the user's free keys and are not tried |
| Captions, EDL and XML files, numbered pictures | `src/core/interchange.js`, `src/renderer/exchange.js` | partly: XML round trip, SRT import and picture sequences done in the app; the rest in unit tests. Not opened in other editors |
| Source preview, scopes, curve editor, own shortcuts, marking an area | `exchange.js`, `app.js` | done |
| Save, reopen, autosave, recovery | `src/main/main.js`, `app.js` | done |
| AI agent loop, one undo per request | `src/renderer/agent.js` | partly: scripted replies only |
| Several keys, taking turns, switching at limits | `src/main/keypool.js`, `ai.js` | partly: unit tested, no real keys |
| Installer | `package.json`, `build/` | partly: `dist\VideoScrive-Setup-0.1.0.exe`, unsigned. The packaged app is tested; the installer itself has not been run. Ask the user first |

## MCP (other AI apps)

- Off by default. AI menu, "Connect AI apps (MCP)" switches it on and shows the settings to copy for Claude Desktop, Claude Code, Cursor, VS Code, Codex and Gemini CLI.
- The editor listens on `127.0.0.1` only, with a password kept in `%APPDATA%\VideoScrive\mcp.json`. AI apps start `mcp-bridge.cjs`, which passes messages on and opens the editor if it is closed.
- Slow tools answer "running" with a `jobId` after 40 seconds; `check_job` gives the result.
- `export_video` takes `fps`, `folder` and `name`, and never replaces a file.
- Chat websites that run only in a browser cannot reach it.

## Layout the user wants

The user knows Filmora and sent screenshots, so keep its arrangement:

- Menu bar on top, with the project name in the middle and Export on the right.
- Library tabs across the top left, with a category list on the left and cards beside it.
- Player in the middle. Settings on the right with tabs: Video, Audio, Speed, Animation, Color. Video has Basic and Mask sub-tabs.
- Tool row above the timeline. Tracks are named Video 1 and Audio 1.
- Filmora's right-click menu and shortcuts, such as Ctrl+B to split, Alt+[ and Alt+] to trim, Shift+Del for ripple delete, and E to disable.
- Our addition: an AI tab in the settings panel.

## Missing

See `docs/FILMORA-GAPS.md`: the full comparison with the user's Filmora 16.2.1 screenshots.

## Decisions

- Use only code, artwork and media whose license allows it.
- Buttons, menus, voice and AI share the same commands. Pure edits go in `commands.js`, file or analysis tools in `tools.js`, and menu actions and shortcuts in `actions.js`.
- Speech to text always uses the CPU (`use_gpu=false`). The GPU mode of this FFmpeg build crashed on this PC.
- Keys take turns between requests, not inside one, because Claude's thinking data is tied to the key that made it.
- API keys are encrypted with Windows and never reach the page.
- If the app is ever made public: the name is very close to an existing product, VideoScribe, and the bundled FFmpeg is a GPL build.
