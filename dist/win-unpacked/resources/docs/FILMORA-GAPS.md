# Filmora 16.2.1 compared with VideoScrive

Made from the user's 12 screenshots of Filmora 16.2.1. "Have" means it is in the app and a test runs it. "Simpler" means it works, with less than Filmora's version.

## Missing

| Filmora feature | Why it is missing, or what it needs |
|---|---|
| AI music | Needs a paid online service or a large local model |
| AI sound effects | Same |
| Eye contact correction | Needs a face model that redraws the eyes |
| AI removal of moving objects | Erasing a fixed area works. Following and refilling a moving object needs a video model |
| 3D camera tracking and planar tracking | Tracking one subject works. This needs a camera solver |
| Searching media by what is in the picture | Needs an image and text model |
| Multicam editing | Not built |
| Picking one of several sound tracks inside one file | Not built; the first is used |
| HDR and wide colour export | The picture engine works in standard colour |
| Thousands of templates, titles and stickers | Filmora's come from its own servers. Ours: 40 templates, about 60 text styles, emoji and shapes. Animated (Lottie) stickers are not built yet |

## Simpler than Filmora

| Feature | Difference |
|---|---|
| Relight | One movable light on a flat picture. It does not know the shape of the scene |
| Colour palette | Works as "match the color of another clip" |
| Background removal | People only, tried on one painting |
| Vocal remover | Cancels the middle of a stereo mix |
| Voice changer | Pitch, filter and echo settings, not a cloned voice |
| Speech to text | The small model misspells product names. Read captions through before export |

## Added from the screenshots

- Video: retouch, crop panel, AI matting panel, tracking panel, motion blur, track matte, linked width and height, curved paths, background fill.
- Colour: HSL by colour, curves for each channel, colour wheels, HDR zones, grading layers with masks, before and after, saved presets, white balance picker, match colour.
- Audio: pitch, balance, channel choice, voice filters and characters, track volume and pan, mixer with meters.
- Animation: in, out and combo sets, camera moves, keyframe panel. Speed ramping.
- Timeline: play, export and render only a range, colour marks, copy and paste chosen attributes, track height, effects off for a track.
- Library: folders, shared media, sorting, card size, right-click menu.
- Player: safe areas and quality choice.
- Connect AI apps (MCP): 91 tools. Filmora has nothing like it in the screenshots.

## A guess to confirm

The wand icon on Filmora's track heads: we made it switch off the effects on that track. The screenshots do not show what it does.

## Added in the enhancement round (2026-12-24)

See `PROGRESS.md`, "Enhancement round", and `..\Filmora-Study\VideoScrive-enhancement.md`.

- Content packs (free and our own, nothing from Filmora): 497 more transitions, 19 font families, 17 LUTs, 12 reverb rooms, 24 sound effects, 6 music loops.
- 44 more effects (113 in all), 12 per-letter text animations, 41 text styles, 32 more templates.
- Auto reframe to 9:16, 1:1, 4:5 and others, following faces. Batch export.
- Hide a marked area with blur, mosaic, a coloured mosaic or a solid box, for a time range, following the subject until it leaves. Also for the AI and MCP (`censor_area`).

Still missing from the plan: Lottie stickers, multicam, choosing one of several sound tracks, cursor effects for screen recordings, a 10-band EQ, ONNX AI models (better background removal, click-to-select objects, smooth slow motion, upscaling, speech clean-up), auto-update.
