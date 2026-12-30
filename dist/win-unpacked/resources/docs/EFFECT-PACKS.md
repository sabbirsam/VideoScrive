# Effect packs: make, import and export your own effects

VideoScrive keeps every effect, filter, title style, sticker, transition, motion scene, LUT, font and sound as plain files. You can make them yourself or ask any AI. You can also share them as one **effect pack** (`.vspack`).

- **Import a pack:** File, Import effect pack… (or the **Packs** button in the Effects, Filters, Transitions, Titles or Stickers library).
- **Export a pack:** File, Export effect pack…. This saves everything you made (your content folder) into one `.vspack` file.
- **Manage packs:** File, Effect packs… lists installed packs, removes them, and opens your content folder.
- **With an AI over MCP:** `import_pack`, `export_pack`, `list_packs`, `create_effect`, `create_filter`, `create_title_style`, `save_scene_template`.

A ready example is in `docs/examples/`:
- `VideoScrive-Starter-Pack.vspack`: import this to try it.
- `starter-pack/`: the same pack as plain files to copy from. It has one effect, one filter, one title style, one transition and one motion scene.

> **About other editors' packs:** VideoScrive reads open formats only: GLSL, `.cube` LUTs, Lottie, PNG/WebP/SVG, WAV/MP3, TTF/OTF and its own JSON. It does not import Filmora, Wondershare or other commercial effect packs. Their effects and assets are those companies' property and licensed only for their own apps. To get a similar look, describe it and make your own (see "Make it with AI" below), or use free assets whose licence allows it (CC0, CC-BY, MIT, OFL).

## Where files go

Your own content folder is `%APPDATA%\VideoScrive\content` (File, Effect packs…, Open my content folder). Installed packs go in `content\packs\<pack name>\`. After you add files by hand, use **Packs, Refresh content** in the library.

```
content\
  effects\       *.json   video effects (a GLSL shader + settings)
  filters\       *.json   colour filters (looks)
  luts\          *.cube   colour LUTs (shown under Filters, LUTs)
  titles\        *.json   title styles
  scenes\        *.json   motion scene templates (HTML + CSS + GSAP)
  transitions\   *.glsl   transitions (gl-transitions format)
  stickers\      *.png *.webp *.gif *.svg *.jpg   picture stickers
  lottie\        *.json   animated stickers (Lottie)
  sound_effects\ *.wav *.mp3 *.ogg *.flac *.m4a
  music\         *.wav *.mp3 *.ogg *.flac *.m4a
  audio_ir\      *.wav    reverb rooms (impulse responses)
  fonts\         *.ttf *.otf *.woff2 (Google Fonts folders with METADATA.pb work too)
```

## The pack file (.vspack)

A `.vspack` is a normal zip with the folders above at its top level, plus `pack.json`:

```json
{
  "format": "videoscrive-pack",
  "version": 1,
  "name": "Neon Nights",
  "author": "Your name",
  "license": "CC-BY-4.0",
  "description": "Neon glows, a pink filter and a glitch transition."
}
```

Optional top-level files: `README.md`, `LICENSE.txt`, `preview.png`. On import, VideoScrive checks every file. Unknown folders, other file types (`.exe`, `.js`, `.dll` …), paths that try to leave the pack, encrypted zips and oversized files are skipped. Broken effects are hidden. Packs never run programs.

**Free asset packs from other places import too.** A zip with no `pack.json` and its own folders (a LUT pack, a sound-effect bundle, a sticker set, a font family, Lottie animations, gl-transitions) is sorted by file type:
- `.cube` → Filters, LUTs
- PNG, WebP, SVG and GIF → Stickers, Pictures
- fonts → Fonts
- sounds under 1.5 MB → Sound effects; longer ones → Music
- Lottie JSON → animated Stickers
- GLSL with a free licence line → Transitions

Each file's own folder name becomes its group in the library. Check the asset's licence before you share it again.

To make a pack by hand, zip the folders (not their parent folder) and rename `.zip` to `.vspack`. A plain `.zip` also imports.

## Effects (`effects/*.json`)

An effect is a small GLSL ES 3.00 function that gets the picture and returns the new colour for each pixel. It runs on the graphics card for every frame.

```json
{
  "name": "Duotone",
  "category": "My effects",
  "author": "You",
  "license": "CC0-1.0",
  "params": [
    { "key": "amount", "label": "Amount", "min": 0, "max": 1, "def": 1 },
    { "key": "shadowHue", "label": "Shadow hue", "min": 0, "max": 1, "def": 0.62 }
  ],
  "glsl": "vec4 fx(vec2 uv){ vec4 c = T(uv); c.rgb = mix(c.rgb, vec3(L(c.rgb)), u_amount); return c; }"
}
```

Rules:
- `glsl` must define `vec4 fx(vec2 uv)`. `uv` runs from (0,0) top-left to (1,1) bottom-right. You may add helper functions above it.
- Each param becomes a uniform `u_<key>`. Keys use letters, digits and `_`, and there are at most 16 params.
- Ready helpers:
  - `T(uv)`: reads the picture.
  - `res`: the frame size in pixels.
  - `S`: one pixel at 1080p (multiply pixel sizes by `S/res`).
  - `time`: seconds.
  - `L(rgb)`: brightness.
  - `H(vec2)`: hash, 0..1.
  - `N(vec2)`: smooth noise.
  - `R(angle)`: 2D rotation matrix.
  - `asp`: width / height.
- Not allowed: `#include`, `#extension` and `#version`. A shader that doesn't compile is hidden, and the console says why.
- The id becomes `my_<name>`. For example, "Duotone" becomes `my_duotone`, which `add_effect` uses.

Tips: keep loops under about 64 samples. Use `S/res` so sizes look the same at 720p and 8K. Use `time` for animation.

## Filters (`filters/*.json`)

A filter is a set of colour values, the same ones as the Color tab:

```json
{ "name": "Moody Teal", "category": "My filters",
  "props": { "temperature": -0.18, "tint": -0.06, "contrast": 0.22, "saturation": -0.12, "shadows": -0.12, "highlights": -0.1, "vignette": 0.25 } }
```

- **Keys:** exposure, contrast, saturation, vibrance, temperature, tint, highlights, shadows, brightness, whites and blacks run from −1 to 1. hue runs from −180 to 180. sharpen and vignette run from 0 to 1.
- **Quickest way:** grade a clip in the Color tab, then use **Tools, Save clip colour as a filter…**.
- **For a full film look:** put a `.cube` LUT in `luts\`. It shows under Filters, LUTs.

## Title styles (`titles/*.json`)

```json
{ "name": "Gold Headline", "sample": "Gold Headline",
  "style": { "font": "Montserrat", "size": 120, "bold": true, "color": "#ffd36b", "stroke": "#3a2400", "strokeWidth": 6,
             "shadow": 0.6, "letterSpacing": 2, "animIn": "letters_rise", "animOut": "fade", "animDuration": 0.8 } }
```

- **Style keys:** font, size, color, bold, italic, align, stroke, strokeWidth, shadow, background (#rrggbbaa), padding, radius, depth, depthColor, letterSpacing, lineHeight, highlight, animIn, animOut, animDuration.
- **Animations:** the same names `add_text` lists, for example `pop`, `rise`, `typewriter`, `letters_rise` or `letters_typeglow`.
- **From a clip:** style a text clip, then ask the AI to "save this title as a style", which runs `create_title_style { clipId }`.
- **Fonts:** a font you name must be installed or in `fonts\`.

## Motion scenes (`scenes/*.json`)

Animated HTML + CSS + GSAP, rendered frame by frame. See `docs/MOTION-SCENES.md` for the full contract.

```json
{ "name": "Simple Lower Third", "about": "Name tag that slides in.", "duration": 5, "transparent": true,
  "vars": { "name": "Your Name", "role": "What you do", "accent": "#ffb020" },
  "html": "<div class=\"lt\">…</div>", "css": ".lt{…}", "js": "const tl = VS.timeline(); tl.from('.lt', {x: -400, duration: .6});" }
```

Use it with `add_motion_scene { "template": "my_simple_lower_third", "vars": { … } }`. To turn any scene you made into a template, use `save_scene_template { clipId, name }`.

## Transitions (`transitions/*.glsl`)

Transitions use the open gl-transitions format, so many free MIT transitions work as they are.

```glsl
// Author: You
// License: MIT
// Tags: shape, circle
uniform float softness; // = 0.08
vec4 transition(vec2 uv) {
  vec2 p = (uv - 0.5) * vec2(ratio, 1.0);
  float r = progress * length(vec2(ratio, 1.0)) * 0.55;
  return mix(getFromColor(uv), getToColor(uv), smoothstep(r, r - softness, length(p)));
}
```

- **Required:** a `// License:` line that says MIT, BSD, Apache, CC0 or public domain.
- **Helpers:** `progress` runs 0..1, `ratio` is width/height, and `getFromColor` and `getToColor` read the two shots.
- **Extra pictures:** not supported (no `sampler2D` uniforms).
- **Naming:** the id becomes `gl_<file name>`, for example `gl_circle_reveal`.
- **Library group:** the `Tags:` words pick it (glitch, 3d, zoom, blur, light, organic, shape …).

## Stickers

- **Pictures:** PNG, WebP (with transparency), GIF, SVG or JPG in `stickers\`. They show under Stickers, Pictures.
- **Animated:** Lottie `.json` in `lottie\`, under 3 MB. They show under Stickers, Animated and work with `add_sticker`.

## Audio

- **Sound effects and music:** put them in `sound_effects\` and `music\`. Sub-folder names become groups. They show in the Audio library and work with `add_sound` and `add_background_music { name }`.
- **Reverb rooms:** mono or stereo WAV impulse responses in `audio_ir\` join the room list in a clip's Audio tab (Reverb) and work with `set_reverb`.

## Make it with AI

Any AI app connected over MCP (Claude Desktop, Claude Code, Cursor, Codex, Gemini CLI …) or the editor's own AI chat can make items directly. Example requests:

- "Make an effect called **Frosted Edges**. It blurs the edges of the frame and keeps the middle sharp, with a strength setting." → the AI writes GLSL and calls `create_effect`. If it doesn't compile, the AI gets the error and fixes it.
- "Make a filter like a **cold winter morning**, light and slightly blue." → `create_filter { props }`.
- "Grade this clip like a 70s film, then **save it as a filter** called Seventies." → grading tools, then `create_filter { clipId }`.
- "Style this title in **neon pink with a glow**, then save the style as Neon Pink." → `set_text`, then `create_title_style { clipId }`.
- "Make an **animated subscribe button** scene and save it as a template." → `add_motion_scene` with custom code, then `save_scene_template`.
- "Export everything I made as a pack called **Neon Nights** to my Desktop." → `export_pack`.

To make a pack with an AI that is **not** connected (for example a chat website), give it this prompt and then put the files it writes into the folders above:

```
Write files for a VideoScrive effect pack (docs/EFFECT-PACKS.md format):
- effects/<name>.json: {"name","category","params":[{"key","label","min","max","def"}],"glsl":"vec4 fx(vec2 uv){...}"}
  GLSL ES 3.00. Helpers: T(uv) picture, res, S (px at 1080p), time, L(rgb), H(vec2), N(vec2), R(angle), asp. Params are uniforms u_<key>.
- filters/<name>.json: {"name","props":{temperature,tint,contrast,saturation,vibrance,exposure,highlights,shadows,vignette,...}} values -1..1
- titles/<name>.json: {"name","style":{font,size,color,stroke,strokeWidth,shadow,background,animIn,animOut}}
- transitions/<name>.glsl: gl-transitions format with "// License: MIT" and vec4 transition(vec2 uv)
Make: <describe what you want>
```

## More things AI can make

- **Transitions:** `create_transition { name, glsl, tags }` uses the gl-transitions format. A licence line is added if missing, and if it doesn't compile you get the error back.
- **Stickers:**
  - **Pictures:** `create_sticker { name, svg }` draws the SVG into a transparent PNG for Stickers, Pictures. The SVG is kept, so the sticker can be changed later.
  - **Animated:** `create_sticker { name, lottie }` adds an animated sticker.
  - **Not accepted in SVG:** scripts, event handlers, `foreignObject` and outside links.
- **Sounds:** `create_sound { name, preset, recipe }` synthesizes a sound into Audio, My sounds. The recipe is kept beside it (`content\sources\sounds`).
  - **Recipe layers:** each layer has a wave (sine, square, saw, triangle or noise), a pitch with an optional sweep, an envelope, an optional sweeping filter, and repeats with jitter (for typing or ticks).
  - **Presets** (`list_sound_presets`): Mouse Click, Double Click, Soft Tap, Keyboard Typing, Notification, Success, Error, Whoosh, Pop, Tick, Camera Shutter and Rise. The same set ships in Audio, VideoScrive.
- **Making something exactly like an existing item:** `get_item_source { kind, name }` returns the real source of any effect, transition, title style, filter, scene template, sound recipe or sticker SVG. Ask "make one like *Soft Blur*, but stronger at the edges" and the AI starts from the original code.

## Sharing and licences

- Put a licence in `pack.json`. Only include assets you made or whose licence allows sharing (CC0, CC-BY with credit, MIT, OFL for fonts).
- Export leaves out installed packs by default. Tick "Also include packs I installed" only for packs you made or whose licence allows it.
- A pack from someone else is data, not a program. VideoScrive still checks it, but a shader can look ugly or slow. Remove a pack in File, Effect packs….

## The packs that come with VideoScrive

**80s Retro**, **Beauty**, **Cinematic** and **Trending** are made by `node tools/make-packs.mjs`. It writes the items into `content/` (they are built into the app) and one `.vspack` file for each into `packs/`, to share or to use as an example. Change an effect in that file, run it again, and check the result with `node tests/app.mjs "--only=own packs"`, which also draws every item on a picture.

Items may carry a `category` (effects, filters, titles) and transitions a `// Category: name` line; the library groups them by it.
