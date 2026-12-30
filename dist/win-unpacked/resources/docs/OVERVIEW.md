# VideoScrive: what it is and how it works

VideoScrive is a desktop video editor for Windows. You can edit by hand like any timeline editor, by talking to it, or by letting an AI do the work, either the AI built into the editor or any AI app connected over MCP. Every edit, by hand or by AI, goes through the same commands, so everything can be undone and the result is always an editable project (`.wvs`).

- **Version:** 0.2.0. **Licence:** GPL-3.0-or-later. **Made by:** sabbirsam. **Source:** https://github.com/sabbirsam/VideoScrive
- **Installer:** `VideoScrive-Setup-0.2.0.exe` (NSIS; you choose the install folder).

## What you can do with it

- **Edit:** a multi-track timeline (video, audio and text tracks); cut, split and trim; ripple; speed ramps; reverse; freeze frame; picture-in-picture; split screen; multicam; keyframes on every setting; and a timeline zoom down to single frames.
- **Look:** 113 built-in effects, 500+ transitions (36 built in plus the open gl-transitions collection), colour grading with scopes, filters and `.cube` LUTs, masks, chroma key, AI background removal, depth blur, stabilization, upscaling, and hide/blur/mosaic/frosted/erase for private areas.
- **Text and motion:** title styles with letter animations, captions and karaoke, Lottie stickers, and animated motion-graphics scenes (HTML + GSAP) rendered into clips.
- **Sound:** a mixer, noise and echo removal, voice clean-up, a 10-band EQ, reverb rooms, ducking music under speech, loudness levelling, beat detection, and voiceover from text (Gemini, ElevenLabs, any OpenAI-compatible voice, your own programs, or Windows voices).
- **AI:** chat or speak to edit ("cut the silences and add captions"), mark an area and ask, speech to text, automatic captions, edit by text, and short clips made from long videos.
- **Hide things:** blur, mosaic, coloured mosaic, frosted glass, erase (fills from the pixels around, so text on a plain background disappears) or a solid box, for a time or following a moving subject.
  - **Moving targets:** following tracks the subject on every frame (up to 60 a second) with a 15% margin.
  - **Exact path:** an exact path can be given as keyframes at any moment (`censor_area` with `path`, `set_hide_path`, `get_hide_path`).
  - **By hand:** select the hide area, step frame by frame, and drag or resize its box on the preview. Each frame you change gets a keyframe.
  - **One person, everywhere:** `hide_person` remembers one face and hides it in every shot where it appears.
    - **Setup:** you mark the face once, by name. Everyone else stays visible.
    - **How it matches:** MediaPipe finds the faces, and DINOv2-small (Apache 2.0, 24 MB) compares how each one looks. Faces of the same person are joined from frame to frame.
    - **Result:** each appearance gets its own exact keyframed hide area.
    - **Corrections:** a box on another shot of them teaches a new look, and `notRect` on someone hidden by mistake leaves that person alone. Scans are cached, so corrections take seconds.
- **Library previews:** effect, filter and transition pictures are drawn live on your own clip.
- **Out:** export H.264, H.265, AV1, VP9 (with transparency), ProRes, GIF, MP3 or WAV, up to 8K, with presets for YouTube, Shorts, Reels and TikTok. Projects interchange with SRT, EDL and FCPXML.
- **Record:** a full screen recorder: any screen, all screens at once, a window or an area you draw, with the PC sound, microphone and camera; pause, countdown, a control bar that is never recorded, and keyboard zoom while recording. Recordings go straight onto the timeline with a still picture; Follow cursor (off by default) adds a small, smooth zoom that moves with the pointer, automatically or by keyboard. Or VideoScrive can be used as a recorder on its own.
- **Made by AI, kept for later:** the AI (built in, or any AI app over MCP) can make effects, filters, title styles, scene templates, transitions, stickers (SVG or Lottie) and sound effects. A small built-in synthesizer (`src/core/synth.js`) makes sounds such as clicks, typing, dings and whooshes. Everything lands in the library's **Mine** section. `get_item_source` shows the exact source of any item, so the AI can make one just like it.
- **Quick cutting:** the scissors on the playhead cut every track (Ctrl+Shift+B), Ctrl+B cuts the selected clip, or C and click. The right side is selected after a cut. The switches at the top left of the timeline are add track, linked clips (L), auto magnet (Shift+V: deleting or trimming closes the gap) and snapping (N). Drag the line on a clip up or down to change its volume.
- **Timeline by hand:** drag over empty space to select several clips and move them together. The timeline scrolls when you drag near its edge. Anything dragged from the library shows its length and place first; near a join it goes in between, and Ctrl opens a clip up at that spot.
- **Transitions are their own items:** drop one on a join and it covers the end of one clip and the start of the next. Drag its ends or its middle, drop another on it to swap it, Delete removes it. Titles can have one at each end, and the round handles in a clip's corners fade it in and out.
- **Titles on the picture:** click a title to see it, double-click it (or Shift+T) to type on the picture, drag to move, drag a corner to resize.
- **Panel sizes:** drag the edges of the library, the settings and the timeline. Double-click an edge for the normal size.
- **Keyframes:** press K for a dot, move the playhead, then move or resize the clip on the picture: the next dot is added and it moves smoothly between them.
- **Easy to find your way:**
  - **Start screen:** each project card shows a frame of its opening.
  - **Library:** every tab has a **Mine** section with Favorites (★ on any card), Recently used and Custom.
  - **First-time tips:** "Got it" bubbles explain each panel the first time you open it.
  - **Keyboard shortcuts** (F1): a keyboard map with usage counts, categories, search, and click-to-change.
- **Project files:** `.wvs` files have their own icon in Explorer and open in VideoScrive on double-click.
- **Extend:** effect packs (`.vspack`) with your own effects, filters, titles, scenes, stickers, transitions, LUTs, fonts and sounds. See `docs/EFFECT-PACKS.md`.

## The building blocks

| Part | Technology | What it does |
|---|---|---|
| App shell | **Electron 45** (Chromium + Node.js) | A desktop window, menus and file access. The page runs sandboxed; a small main process does file and ffmpeg work. |
| Editing model | Plain JavaScript (`src/core`) | The project (JSON), about 55 timeline commands with undo and redo, and checks on every command's input. |
| Picture engine | **WebGL 2** shaders (GLSL ES 3.00) on the graphics card | Composites every layer: position, crop, blend modes, masks, colour, LUTs, effects and transitions. |
| Media work | **FFmpeg** (bundled `ffmpeg.exe`) | Decodes every format for export, encodes the output, and handles audio filters, waveforms, loudness, proxies and Whisper speech to text. |
| Preview playback | Chromium's `<video>` and the **Web Audio API** | Plays media in real time; sound passes through EQ, gain and a meter. |
| Motion graphics | **GSAP 3.15** in a hidden window | Animated HTML scenes, stepped frame by frame and captured to video. |
| 3D motion graphics | **Three.js 0.188** in the same hidden window | Off by default (AI > 3D motion graphics). Lit 3D scenes with reflections, glow and soft shadows; see [3D-MOTION-GRAPHICS.md](3D-MOTION-GRAPHICS.md). |
| Stickers | **lottie-web** | Animated Lottie stickers, drawn into the picture. |
| On-device AI | **transformers.js** (ONNX Runtime on WebGPU or WASM), **MediaPipe**, **Whisper** (ggml through FFmpeg) | Background removal, depth, segmentation, upscaling, face detection and speech to text, all running on your PC. |
| Cloud AI (optional) | Anthropic SDK and OpenAI-compatible APIs | The editor's own AI chat. You choose the provider: Claude, Gemini, OpenAI, OpenRouter, Groq, DeepSeek, Mistral, xAI, Together, a custom URL, or local Ollama or LM Studio (no key). |
| AI apps | **Model Context Protocol** (MCP SDK) | Lets Claude Desktop, Claude Code, Cursor, VS Code, Codex, Gemini CLI and others drive the editor. |
| Screen recording | Chromium screen capture, MediaRecorder, Windows loopback audio, Electron `globalShortcut` and `desktopCapturer`, a PowerShell helper for clicks | Records screens, windows and areas with sound, the pointer and clicks |
| Effect packs | A built-in zip reader and writer (Node `zlib`) | `.vspack` import and export, checked file by file |
| Installer | electron-builder (NSIS) | Builds the Windows setup file. |

## How a video goes through VideoScrive

### 1. Import

Files are probed with FFmpeg: length, size, frame rate, audio streams, colour and rotation. The app reads only files you pick; each is added to an allow-list before the page may load it. If Chromium can't play a file in the preview (some codecs or containers), VideoScrive makes a 720p H.264 proxy for preview only. Export still reads the original.

### 2. Preview (decode for playback)

Each media item plays in a hidden `<video>` or `<audio>` element, using Chromium's own decoders (hardware-accelerated where Windows offers it). Every frame:
- The **WebGL 2 engine** takes the current picture of each visible clip as a texture.
- It runs that clip's chain on the graphics card: position, crop and mask, colour grade and LUT, effects in order, then the blend mode onto the layers below.
- Transitions mix two clips with their own shader.

Clips stay in sync with small playback-rate nudges instead of jumps, and the last good frame is held while seeking, so the picture never flashes black. Sound goes through Web Audio (per-clip EQ, volume, pan and a level meter).

### 3. Export (decode, render, encode)

Export doesn't use the preview players; it reads every frame exactly:

1. **Decode:** for each clip, an FFmpeg process decodes just the needed part and sends raw frames through a pipe. The format is **NV12**, the same YUV layout cameras and encoders use, in BT.709 colour. Clips with transparency come as RGBA instead.
2. **Render:** the frames go to the GPU as textures. A shader converts NV12 to RGB, the same WebGL engine as the preview composites the frame, and another shader packs the result back into NV12. NV12 is 1.5 bytes a pixel, so far less data travels back from the GPU than RGBA (4 bytes).
3. **Encode:** the packed frames are piped into another FFmpeg process. Encoders:
   - **H.264:** `libx264`, or **NVIDIA NVENC** (`h264_nvenc`) when a capable card is found by a quick test encode.
   - **H.265:** `libx265` or `hevc_nvenc`.
   - **AV1:** SVT-AV1 or `av1_nvenc`.
   - **Others:** VP9 for WebM (with alpha), ProRes 422 HQ (10-bit) and a palette-optimised GIF.

   Quality presets map to CRF/CQ 30, 21 and 16 (Small file, Good, Best). Files are tagged BT.709 with `+faststart` so they start playing at once online.
4. **Audio:** the full mix is rendered to WAV first with an FFmpeg filter graph (levels, fades, EQ, compressor, de-esser, denoise, de-echo, reverb by convolution, speed with pitch kept), then muxed as AAC 256k (Opus for WebM, PCM for ProRes/WAV, MP3 for audio-only).
5. **8K and high frame rates:** above 4096 px, H.264 hardware encoding is skipped, because NVENC's H.264 limit is 4096 px. Very large frames use a smaller x264 look-ahead so memory stays bounded. Frame rates up to 120 fps are supported for projects and export.

### 4. Save

The project is a readable JSON `.wvs` file. It holds the media list (paths), clips, tracks, keyframes, effects, text, captions, marks, markers and motion-scene source code, so scenes stay editable. Autosave writes a recovery copy, and after a crash VideoScrive offers to restore it.

## The screen recorder

How it works (`src/renderer/feat-recorder.js`, `src/main/feat-recorder.js`, `src/main/feat-cursor.js`, `src/core/autozoom.js`, `src/core/screens.js`):

0. **The Record panel:** every Record choice opens one panel, and the Record tab beside Templates shows the same settings in the library.
   - **Modes:** entire screen, window, custom area, all screens, camera only, voice only.
   - **Devices:** camera and microphone pickers, with a live preview and a level meter. If Windows privacy settings block the camera or microphone, the panel says so and opens the right settings page.
   - **After Start:** a 3-2-1 countdown appears on the recorded screen. It's a click-through overlay window that screen capture leaves out.
   - **Camera bubble:** a draggable, always-on-top window in the chosen corner, captured with the screen.
1. **Choosing what to record:**
   - Electron's `desktopCapturer` lists every screen and window. `screen.getAllDisplays()` gives each screen's size, scale and place on the desktop, so "All screens" knows the real layout.
   - **Area:** a see-through window covers the chosen screen so you can drag a box (`rec-area.html`). The whole screen is recorded and the box becomes a crop on the clip, so it can be changed later.
2. **Capture, OBS-style:** each screen or window is captured on the graphics card through FFmpeg.
   - **Capture method:** Windows Graphics Capture (`gfxcapture`). The monitor is picked by its Windows handle (`HMONITOR`), read by a small DPI-aware PowerShell helper and matched to Electron's screens by position. A window is picked by its `HWND`.
   - **Encoding:** the frames go straight to the card's own H.264 encoder: NVIDIA NVENC, AMD AMF or Intel Quick Sync, detected once with a test encode, with x264 on the processor as the fallback.
   - **Frame rate:** an `fps` filter keeps a constant 24/30/60/120 fps. Measured on this PC (AMD AMF): exactly 60.0 and 120.0 fps at 1920x1080, and 4K works the same way on a 4K screen. True 120 fps needs a 120 Hz screen.
   - **Area:** cropped on the GPU.
   - **Pause:** ends one piece, and Resume starts the next. The pieces are joined without re-encoding.
   - **Still screen at the end:** Windows sends no pictures, so the last picture is held to the real end. Only that short tail is encoded, with the same encoder, and joined on.
   - **Sound:** the PC sound (Windows loopback) and the microphone are recorded alongside by Chromium. The PC sound is joined to the screen file at the end.
   - **Fallback:** without a usable encoder, the screen is drawn onto a steady canvas and recorded with `MediaRecorder` (H.264 or VP9), after waking the encoder with a one-second test recording.
3. **Files:** everything is saved as `.mkv` in the recordings folder (Media, Record, Open recordings folder), then remuxed with FFmpeg so it seeks well.
4. **Pointer, clicks and zoom keys:**
   - **Pointer:** the main process samples the pointer 60 times a second (`screen.getCursorScreenPoint`), relative to the recorded screen, all screens or area.
   - **Clicks:** a small PowerShell helper reads the mouse buttons with Windows' `GetAsyncKeyState`; no native modules are needed.
   - **Shortcuts:** global shortcuts (Electron `globalShortcut`) work while another app is in front: stop, pause, zoom in, zoom out, full view.
   - **Saving:** each zoom key is stored with the pointer position. Everything goes in a `.cursor.json` file next to the recording.
5. **Control bar:** a small always-on-top window with the timer, mic level, pause, stop and zoom buttons. `setContentProtection(true)` keeps it out of every screen capture.
6. **On the timeline:** after Stop, the recording goes in at the playhead on a new track, replaces the selected clip, or only goes to Media. Several screens are placed side by side in their real layout (or each on its own track). An area becomes a crop. The camera becomes a round picture-in-picture. All of this is one Undo step.
7. **Zoom while recording and Follow cursor** (`planCamera`): off by default, so the picture stays still. A keyboard zoom goes to the pointer and stays there; with Follow cursor on, the picture glides after the pointer, for the whole recording (Automatic) or only while zoomed in (Keyboard).
   **Smart zoom** (`planZoom`, only when asked for: Tools, Smart zoom, or `auto_zoom`), all of it plain maths on the pointer data:
   - **Finds activity:** clicks, and the pointer resting after it moved.
   - **Groups it:** activity close in time and place becomes one zoomed stretch.
   - **Moves the camera smoothly:** it eases in, follows the pointer only when it leaves the middle of the view (a dead zone, so small moves don't shake the picture), and eases out when the action moves far away or stops.
   - **Keeps keyboard zooms:** zooms made while recording are kept as they are.
   - **The result:** ordinary scale, x and y keyframes on the clip, which you can edit.
8. **Follow:**
   - **Pointer:** keeps the pointer centred at one zoom.
   - **One person:** MediaPipe BlazeFace finds every face 4 times a second. The face nearest the chosen spot is followed from frame to frame, other people are ignored, and the last place is held while the face is hidden.
   - **A marked box:** a template tracker on the pixels.
9. **Polish:** a coloured background, space around the clip, rounded corners and a soft shadow.
10. **For AI apps:**
    - **Tools:** `list_screens`, `start_screen_recording`, `stop_screen_recording`, `pause_screen_recording`, `zoom_recording`, `recording_status`, `auto_zoom`, `follow_subject`, `polish_recording`.
    - **Permission:** the person must allow each AI recording, with "Allow once", "Always allow" or "Don't allow".
    - **Several screens:** if more than one is connected and the AI didn't say which, it gets the list back to ask the person.
    - **With Playwright:** an AI can drive a browser with Playwright and record that window, and the clicks are logged like a person's.

## The AI parts

- **Editor AI (chat and voice):** you type, or press the mic and speak. Speech becomes text with Whisper on your PC. The request, a short description of the project and, if you marked an area, a picture of that frame go to the AI provider you chose. The AI answers with tool calls, the same commands as the buttons, and the editor runs them as one undo step.
- **MCP for other AI apps:**
  - **Connection:** VideoScrive runs an MCP server on `127.0.0.1` (port 47821 or the next free one), protected by a random 32-byte token. AI apps start a small bridge (`mcp-bridge.cjs`) that talks stdio to the app and opens the editor if it is closed.
  - **Lean mode** (on by default) lists only the core tools plus `find_tools` and `call_tool`, about 75% fewer tool descriptions in the AI's context.
  - **Token savers:** `run_batch` (up to 300 edits in one call), `contact_sheet` (a whole video in one picture), short project summaries, and motion-scene templates (a name and a few values instead of code).
- **The VideoScrive skill:** a guide any AI agent can install (AI tab, Skill). It teaches it to make whole videos from scratch: plan, voice first, motion scenes, recordings with a presenter, captions, music, checks and delivery as an MP4 plus an editable `.wvs`.
- **On-device models:** these are downloaded once, from Hugging Face, on first use. They are kept on an allow-list with their licences recorded.
  - Whisper base, small and large-v3-turbo for speech to text.
  - Depth Anything V2 for depth blur.
  - SlimSAM for selecting objects.
  - BiRefNet lite and U²-Net for background removal.
  - Swin2SR for 2x upscaling.
  - MediaPipe selfie segmentation and BlazeFace for faces.

  They run on the GPU through WebGPU when available, otherwise on the CPU through WASM.
- **Voices:**
  - Google Gemini TTS: Puck by default, Achird and others.
  - ElevenLabs, including cloned voices.
  - Any OpenAI-compatible speech server, such as Chatterbox, Kokoro or OpenAI.
  - Programs you add yourself.
  - Windows voices, offline.

  Results are cached, so asking for the same line again costs nothing.

## Security and privacy

- **Sandboxed page:** the page runs with context isolation and the Chromium sandbox. It is served from a private `wvs://` scheme and can't navigate away; links open in your browser, `https` only.
- **Files:** the page reads only files you chose. Requests for app internals are refused.
- **IPC:** messages to the main process are accepted only from the app's own page.
- **Keys:** API keys are encrypted with Windows (DPAPI through Electron `safeStorage`) and never sent to the page. A Claude browser sign-in is stored by Anthropic's `ant` helper as files in the VideoScrive data folder (`claude-sign-in`), not encrypted, and the SDK renews it.
- **AI can't run programs:** it can only use editor commands. Voice programs run only if you added them yourself, and they're started without a shell.
- **Effect packs are data:** each file is checked on import, and unknown or unsafe files are skipped.
- **Local first:** editing, rendering, speech to text and the on-device models all run on your PC. Only the cloud AI or voice you choose gets your request text, or a frame if you send one.

## Files and folders

| Where | What |
|---|---|
| `src/core` | Project model, commands, effects and transition shaders, audio filter building, colour grading maths |
| `src/renderer` | The page: interface, WebGL engine, player, exporter, library, AI agent, MCP tool list, feature modules (`feat-*.js`), self tests |
| `src/main` | Main process: windows, files, FFmpeg (`media.js`), AI providers (`ai.js`), MCP server (`mcp.js`), content packs, voices, motion scenes |
| `src/vendor` | GSAP, lottie-web, transformers.js, MediaPipe, Three.js with opentype.js |
| `src/skill/videoscrive` | The VideoScrive skill for AI agents |
| `content/` | Free bundled transitions, LUTs, fonts, sounds, music, reverb rooms, Lottie stickers |
| `%APPDATA%\VideoScrive` | Your settings (keys encrypted), content folder and packs, generated files, models, recovery copy |
| `docs/` | Guides: `EFFECT-PACKS.md`, `MOTION-SCENES.md`, `FILMORA-MATCH.md`, this overview |

## How it is tested

- **Unit tests** (`npm test`): 160 tests with Node's test runner. They cover commands, effects, audio filters, titles, templates, voices, scenes and packs.
- **App self tests** (`node tests/locked.mjs`): these start the real app on generated media, in three parts. They check every shader, editing command, playback, export (including 8K), AI tool loops, MCP, motion scenes, voices, timeline zoom, hide-area styles and effect packs, comparing actual pixels and sound.
- **Packaged-app test:** the same self tests run against the installed `VideoScrive.exe` before a release.

## Modern techniques in one list

- **GPU compositing:** every frame is drawn with WebGL 2 shaders, and NV12 packing on the GPU keeps export memory traffic low.
- **Real colour handling:** BT.709 tagging end to end, 3D LUTs, and grading maths shared by preview and export.
- **Hardware encoding:** NVENC for H.264, H.265 and AV1 when available, and modern codecs (AV1, HEVC).
- **On-device AI:** ONNX models on WebGPU, Whisper speech to text, MediaPipe vision. No upload is needed for any of these.
- **Agentic editing:** an AI uses the same undoable commands as a person, through the built-in chat, voice, or the Model Context Protocol for any AI app.
- **Token-efficient AI:** lean tool lists, batching, contact sheets and templates keep AI costs low.
- **Code-based motion graphics:** HTML, CSS and GSAP, rendered deterministically frame by frame, with the source kept editable in the project.
- **Open, shareable content:** effect packs made of open formats (GLSL, `.cube`, Lottie, JSON), made by hand or by AI.

## Updates

- **Source:** VideoScrive compares its version with the newest GitHub release of `sabbirsam/VideoScrive`, read through the GitHub API.
- **Notice:** a notice shows once per run, a few seconds after start-up.
  - Closing it hides it until the next start.
  - The start screen and Help keep a **Check for updates** window.
- **Install:** the installer (`VideoScrive-Setup-<version>.exe`) is downloaded and checked against the SHA-256 in the release's `latest.json`, or GitHub's own digest. It runs only after you agree.
- **Publishing:** pushing a tag `vX.Y.Z` runs `.github/workflows/release.yml`, which builds and publishes the release.

## Connecting AI apps

`VideoScrive.exe --setup-ai`:
- switches MCP access on
- installs the skill into the skills folder of every Claude Code account and `~/.agents/skills`, with `LOCATION.md` (where VideoScrive is, how to open it, how to call a tool without MCP), which the app refreshes at every start
- with `--connect`, also adds VideoScrive to every AI app found (same as the **Connect my AI apps** button, `src/main/connect.js`)
- prints the settings for Claude Code, Claude Desktop, Cursor, VS Code, Codex and Gemini CLI, also saved in `%APPDATA%\VideoScrive\ai-setup.json`

AI apps start the bridge. While VideoScrive is closed it answers the greeting and tool list from `mcp-cache.json`, and opens VideoScrive at the first tool call. The MCP instructions tell connected AIs:
- when to use VideoScrive
- the order to make a video in
- how to record the screen
- how to keep token use low

