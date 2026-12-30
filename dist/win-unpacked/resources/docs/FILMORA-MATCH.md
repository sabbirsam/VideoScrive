# VideoScrive compared with Filmora 16.2.1, feature by feature

The 91 features come from the REA study of the installed Filmora (`..\Filmora-Study\FILMORA_FEATURES_AND_DEV_PLAN.md`). Everything in VideoScrive is our own code or free content; nothing was taken from Filmora.

**Have** = built and proven by a test. **Simpler** = works, with less than Filmora. **Cloud** = needs the user's own API key. **No** = not built, with the reason.

| # | Filmora feature | VideoScrive | How |
|---|---|---|---|
| 1 | Projects, autosave, recovery | Have | `.wvs` files, autosave, recovery on start |
| 2 | Media library, folders, thumbnails | Have | Library tab, folders, smart bins, global media |
| 3 | Multi-track timeline, trim, ripple, roll, slip, snap, markers | Have | Timeline and commands |
| 4 | Undo/redo | Have | One step per action, also for AI and MCP calls |
| 5 | Real-time preview | Have | WebGL engine; 4K60 and 10-bit H.265 tested |
| 6 | Proxies and render cache | Have | Proxies, render preview |
| 7 | Keyframes for transform, opacity and effect settings | Have | Clip keyframes; effect settings animate too (`update_effect` keys) |
| 8 | Speed, reverse, speed ramp presets | Have | `set_speed`, reverse, 6 ramps |
| 9 | AI frame interpolation | Simpler | "Smooth slow motion" with FFmpeg motion interpolation (no neural model) |
| 10 | Pan and zoom | Have | `pan_zoom`, 11 camera moves |
| 11 | Masks, pen, feather, invert | Have | `set_mask`, grading layer masks |
| 12 | Compound clips, nesting, multicam | Have | Compound clips; multicam synced by sound with an angle switcher |
| 13 | Silence and gap removal | Have | `remove_silence`, `close_gaps` |
| 14 | Split screen | Have | Split screen layouts |
| 15 | 360 view | Simpler | "360 Reframe" effect |
| 16 | Object tracking | Have | `track_subject` (pattern tracking) |
| 17 | Camera tracking, auto follow | Have | `track_subject` camera mode, auto reframe following faces |
| 18 | Stabilisation | Have | Stabilize clip |
| 19 | Auto reframe | Have | `auto_reframe` 9:16, 1:1, 4:5, 16:9, 4:3, 21:9 |
| 20 | Scene detection | Have | `find_scenes` |
| 21 | Effects library | Have | 113 original effects |
| 22 | Transitions | Have | 533 (36 own + 497 open-source GL Transitions) |
| 23 | Lottie animated stickers | Have | `add_sticker`, Stickers tab "Animated", 6 of our own; Lottie expressions are not run |
| 24 | Particles and 3D | Simpler | 11 shader particle effects, 3D tilt, 3D text depth |
| 25 | OpenFX plug-ins | No | Needs a native plug-in host; not possible inside the app's web engine |
| 26 | Chroma key | Have | Chroma and luma key |
| 27 | Blend modes, borders, mirror, mosaic, blurred background | Have | Blend modes and effects |
| 28 | Titles and text styles | Have | About 60 text styles, 19 free font families + Windows fonts, 3D text |
| 29 | In and out animations | Have | 31 entrances, 9 loops, 25 text animations incl. 12 per-letter |
| 30 | Cursor effects for screen recordings | Have | `cursor_effects`: highlight, click rings, spotlight, zoom that follows the pointer (real clicks not yet checked by eye) |
| 31 | Animated charts | Have | `add_chart` (bars grow in one after another) |
| 32 | Colour correction, curves, wheels, HSL | Have | Full grading panel |
| 33 | LUTs | Have | Import, plus 17 of our own LUTs in the library |
| 34 | Colour management, HDR, RAW | No | The engine works in standard colour; HDR export not built |
| 35 | Colour match and palette | Have | `match_color`, auto colour, white balance |
| 36 | Scopes | Have | Waveform, vectorscope, histogram |
| 37 | Mixer, volume keyframes, fades, pan | Have | Mixer with meters |
| 38 | Built-in audio tools (EQ, compressor, gate…) | Have | 10-band EQ with 14 presets (same in preview and export), voice clean-up, compressor in chains; choose one of several sound tracks |
| 39 | Voice changer and rooms | Have | Voice filters, characters, 12 reverb rooms |
| 40 | VST plug-ins | No | Needs a native host |
| 41 | Ducking | Have | `duck_music` |
| 42 | Loudness normalisation | Have | `level_volume` |
| 43 | Beat detection and beat sync | Have | `find_beats` |
| 44 | Speech enhance, noise removal | Simpler | FFmpeg noise reduction and voice clean-up (no neural model) |
| 45 | Vocal / music separation | Simpler | Centre-channel vocal remover |
| 46 | Music remix to length | Simpler | `fit_music`: loops with crossfades or trims with a fade |
| 47 | Audio sync across cameras | Have | Multicam sync by sound |
| 48 | Background removal | Have | MediaPipe for people; `remove_background_hq` for any subject (U²-Net, or BiRefNet where the graphics card allows) |
| 49 | Click-to-select object, mask tracking | Have | `cut_out_object` with SlimSAM: click or box, follows the object (slow: several minutes for 20 s) |
| 50 | AI masks | Simpler | Person cut-out, colour masks |
| 51 | Face mosaic, smart mosaic | Have | `hide_faces`, `censor_area` (blur, mosaic, coloured mosaic, solid; follows the subject) |
| 52 | Face beauty | Simpler | Skin Retouch effect |
| 53 | Relight | Simpler | Relight effect (one light); `depth_blur` uses a real depth model for portrait blur |
| 54 | Video denoise, enhance, low light | Simpler | `enhance_video` with FFmpeg filters |
| 55 | Frame interpolation, motion blur | Simpler | Smooth slow motion, motion blur |
| 56 | Object removal, de-logo | Simpler | `erase_area` for a fixed area |
| 57 | Speech to text, voice activity | Have | Whisper on this PC, captions |
| 58 | Face search | No | Not built |
| 59 | Highlights and auto montage | Have | "Let the AI cut the best parts" (needs an AI key), `make_short` |
| 60 | AI copilot | Have | AI chat that edits with all tools; many keys and providers; MCP for other AI apps |
| 61 | Cloud job service and credits | Cloud | Uses the user's own keys instead of credits |
| 62 | Text or image to video | No | No configured provider has a clear video API yet; would need the user's own key |
| 63 | AI images and stickers | Cloud | `generate_image` with the user's OpenAI, Gemini or xAI key; the picture is imported and placed |
| 64 | AI music and sound effects | Simpler | Our own generated music and sound library; no cloud music service |
| 65 | Text to speech, voice clone | Simpler | Windows voices; no voice cloning (on purpose) |
| 66 | Auto captions, animated captions | Have | Captions, karaoke and word-by-word styles |
| 67 | Translation and dubbing | Simpler | Caption translation with AI; no dubbed voice |
| 68 | Long video to Shorts | Have | `make_short` |
| 69 | Script and copywriting | Have | The AI chat writes and edits text |
| 70 | Smart background music | Have | `add_background_music` by mood, fitted and ducked |
| 71 | Upscale, night view, flicker, eye contact | Simpler | `upscale` 2x (Swin2SR) for pictures and short clips; brightness through grading; no eye contact (no open model) |
| 72 | Smart object remover | Simpler | `erase_area` |
| 73 | Text-based editing | Have | "Edit by text", `edit_by_text`, `remove_fillers` (word times estimated) |
| 74 | Media analysis | Have | The AI looks at frames with `view_frame` |
| 75 | Templates | Have | 40 templates, split screens |
| 76 | Effects store with download | Have | Content packs, "Packs" button, `content\` folders, downloader script |
| 77 | Cloud project storage | No | Not needed for one PC; use a shared folder |
| 78 | Screen recorder with webcam and mic | Have | Screen, camera, microphone, all together |
| 79 | Game capture | Simpler | Window or screen capture |
| 80 | Voice-over recording | Have | Record button |
| 81 | Export formats and hardware encoding | Have | H.264, H.265, AV1, WebM, ProRes, GIF, MP3, WAV, NVENC |
| 82 | Device and social presets | Have | Export sizes and auto reframe shapes |
| 83 | Batch export | Have | `export_batch`, "Export several versions" |
| 84 | DVD burning | No | Left out on purpose |
| 85 | Upload to YouTube and TikTok | No | Needs each site's sign-in app; not built |
| 86 | GPU check | Have | NVENC check, hardware choice |
| 87 | Accounts and credits | No | Not needed for an internal tool |
| 88 | Auto-update | Have | From a team folder or https address, checksum checked |
| 89 | Crash reporting | Simpler | Crash dumps kept on this PC, not uploaded |
| 90 | Languages | No | English only |
| 91 | Hardware controllers | No | Not built |

## Screens and menus matched to the user's Filmora screenshots

- Start screen: left menu, shape and frame-rate pickers, a big Create project button, quick tools, local projects with pictures.
- Clip right-click menu in Filmora's order, including Detach audio (Ctrl+Alt+D), AI vocal remover, Speech to text, AI translation, Audio track, Replace, Disable, Export selected, AI color match and Color space.
- "Match the project to this video?" when the first video has another size or frame rate.
- Optional: separate the sound of every video added, linked to the picture.
- Sizes up to 8K and frame rates up to 120 fps, with export presets for YouTube, Shorts, TikTok, Reels, Instagram, Facebook, X, Vimeo and WhatsApp.

## Totals

Of 91 features: about 62 Have, 18 Simpler, 2 Cloud, 9 No (OpenFX and VST plug-in hosting, HDR/RAW colour, face search, text/image to video, cloud storage, DVD, direct upload, languages, hardware controllers, accounts).
