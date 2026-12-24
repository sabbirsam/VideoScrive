# VideoScrive development plan

Goal: an open-source Windows video editor where every tool works by mouse, by typed prompt, or by voice.

## Ground rules

- Original code, name, look, icons, effects, titles and templates. The workflow is familiar (media, preview, properties, timeline).
- Every editing tool is one command in `src/core/commands.js`. Buttons, shortcuts, voice and AI all call that command, so nothing is ever mouse-only.
- Preview and export use the same renderer, so the exported video matches the preview.
- Editing works offline. Only cloud AI models and stock searches need the internet.
- A feature is marked done in `PROGRESS.md` only after a test or a real run proves it.

## What the research found

| Area in Filmora 15 | How it is built | Our version |
|---|---|---|
| Interface | Qt 5 widgets, embedded Chromium | Electron 45 |
| Effects and compositing | OpenGL and OpenCL plug-ins | Our own WebGL2 shaders |
| Decoding and encoding | Many codec plug-ins, NVIDIA/Intel/AMD | FFmpeg 9 with NVENC, QSV and AMF |
| Tracking, planar tracking | OpenCV 4.12 | Template tracking in a worker, later OpenCV.js |
| On-device AI | ONNX Runtime, OpenVINO, MNN | Whisper inside FFmpeg, later ONNX Runtime Web |
| Audio tools | EQ, compressor, ducker, denoise, reverb, pitch and others | FFmpeg audio filters and Web Audio |
| Cloud AI and stock | Built-in credits and stock library | Your own API keys, Pexels and Pixabay |

Licence notes:

- VideoScrive is GPL v3 or later. The included FFmpeg is a GPL v3 build, so its terms apply whenever the app is shared.
- Whisper models are published under MIT. Downloaded once, on request, from the whisper.cpp model page.
- BRIA RMBG background-removal models are non-commercial only, so they are not used. Check the licence of each replacement model before adding it.
- Freesound's API is free for non-commercial use only. Pexels and Pixabay need a free key each. Pixabay asks apps to cache searches for 24 hours.

## Structure

```
src/core/      project model, commands, effects, audio mix (pure code, unit tested)
src/main/      Electron main: files, FFmpeg jobs, AI providers, key pool, settings
src/renderer/  screens, timeline, WebGL engine, export, AI agent, voice
tests/         unit tests, plus an in-app self test that renders and exports
```

## Phases

1. **Foundation**: project model, undo, commands, tracks, cutting, keyframes, key pool.
2. **Engine and export**: compositor, effects, transitions, text, shapes, masks, blend modes, audio mix, export to file.
3. **Editor screens**: home, library, preview, properties, timeline, shortcuts, autosave.
4. **AI and voice**: any provider, many keys, tool-using agent, marks on the picture, push-to-talk, speech-to-text.
5. **Audio and speech tools**: detach audio, noise reduction, voice clean-up, silence and filler removal, ducking, beat markers.
6. **Installer**: Windows setup with FFmpeg included.
7. **Interchange and formats**: EDL and FCP 7 XML in and out, SVG, image sequences, 3D titles, credits.
8. **Advanced picture tools**: motion tracking, background removal, stabilising, auto reframe, scopes, LUTs, proxies, nested sequences, multicam.
9. **Generation and stock**: images, video, music and voice through your own keys; Pexels and Pixabay search.
10. **Polish**: more templates and effects, hardware decoding, long-project testing, updater.

## Newer editor features to cover

These are common features in current editors, including Filmora 16. Each gets our own implementation.

| Feature | Our approach | Phase |
|---|---|---|
| Subject and camera tracking | Pattern tracking that writes normal keyframes | 4 |
| Colour mask | "Color Range Adjust" effect | 2 |
| 360 reframing | "360 Reframe" effect | 2 |
| Auto colour | Measure frames, then set the normal colour controls | 4 |
| Combined animations | `animate_clip` command: entrance, exit and loop | 1 |
| Batch export | Export queue with several formats and sizes | 3 |
| Media analysis and smart bins | AI looks at frames and tags media | 8 |
| Text correction for captions | AI rewrites caption text through `set_text` | 4 |
| Screen, camera and mic recording together | Desktop capture with separate files | 5 |
| Custom shortcuts and property panels | Settings screen | 10 |

## Requested features

| Request | Phase |
|---|---|
| Many formats, drag and drop, unlimited tracks | 2, 3 |
| Resize, scale, trim, snap, rotate, cut | 1, 3 |
| Curve-based keyframes | 1 (easing presets), 10 (free curve editor) |
| Transitions with real-time preview | 2 |
| Compositing, overlays, watermarks | 2 |
| Titles, subtitles, scrolling credits | 2, 7 (scrolling credits) |
| SVG, image sequences (2D animation) | 7 |
| 3D animated titles | 7 |
| Frame stepping, speed, reverse | 1, 3 |
| Audio mixing, separate audio, noise reduction | 5 |
| Brightness, gamma, hue, greyscale, chroma key | 2 |
| Hardware encoding | 2 |
| Hardware decoding | 10 |
| EDL and XML import and export | 7 |
| AI for every tool, any provider, many keys | 4 |
| Voice control, text from voice | 4 |
| Mark a place in the video and ask AI | 4 |
| Windows installer | 6 |
