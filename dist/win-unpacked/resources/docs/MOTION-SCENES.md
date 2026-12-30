# Motion scenes

A motion scene is a clip drawn from **HTML + CSS + one paused GSAP timeline**. VideoScrive loads the page in an off-screen window, seeks the timeline to every frame (`tl.seek(i / fps)`), captures the picture and encodes it at the project's size and frame rate. The page cannot reach the network and its random numbers are seeded, so the same scene always gives the same video.

The full source is kept on the media item (`media.scene` in the `.wvs` project), so a scene can be changed and drawn again later, in the app (**Tools > Edit motion scene**) or by an AI.

3D scenes (Three.js) are motion scenes too: see [3D-MOTION-GRAPHICS.md](3D-MOTION-GRAPHICS.md).

## Tools (in-app AI and MCP)

| Tool | Use |
| --- | --- |
| `motion_scene_templates` | Lists the templates: name, one line, duration, see-through or not, and the vars each takes with their defaults. `{ name, full: true }` gives one template's code. |
| `add_motion_scene` | `{ template, vars }` is the cheapest way. Or `{ html, css, js, duration, transparent }`. Optional: `name`, `start` (playhead by default), `trackId` (a free track on top by default), `assets`. Returns `clipId`, `mediaId`, `start`, `duration`, a short note. |
| `update_motion_scene` | `{ clipId or mediaId, ...only what changes }`. `vars` merge with the old ones. Every clip using the scene is updated in place (position, size, effects stay). |
| `get_motion_scene` | `{ clipId }`. For an unedited template scene it returns only the template name and vars; `full: true` adds the code. |

Saving tokens: pick a template and send a few vars. Change it later with `update_motion_scene { clipId, vars: { title: '...' } }`. Write your own html/css/js only for something no template covers, and to adjust one, ask for it once with `full: true` and send back only the field you changed (`css`, for example).

### Templates

`title_card`, `lower_third`, `feature_callout`, `stat_counter`, `end_card`, `kinetic_words`, `wipe_transition`, `logo_reveal`, `device_frame`, `captions_bar`. Colours are any CSS colour; lists (`items`, `words`, `colors`) are arrays. `logo_reveal` takes a picture through `vars.image` (a full file path). `device_frame` is a see-through browser window: put the screen recording on the track below it with scale 0.8 and y 0.0275.

## The scene contract

- `html` is the body content, `css` is a style sheet, `js` runs after the HTML, GSAP and its plugins.
- The script builds **one paused timeline** and registers it. Easiest: `var tl = VS.timeline();` (paused and registered for you). Or by hand: `var tl = gsap.timeline({ paused: true }); window.__timelines = window.__timelines || {}; window.__timelines.main = tl;` (`window.tl = tl` also works). All registered timelines are seeked together. Tweens left outside a timeline are gathered into one, but do not rely on it.
- The video is `duration` seconds long, whatever the timeline length. Land end states before the end.
- Everything visible must be a function of timeline time: no `setTimeout`/`setInterval`, no `Date.now()`, no `repeat: -1`, no `fetch`. `Math.random()` is seeded, so it is safe. CSS animations are paused and moved to the same time as the timeline.
- `transparent: true` gives a see-through video (VP9 with alpha) for overlays; otherwise an H.264 MP4 on black unless the CSS paints a background.
- If the script throws, nothing is placed and the error says what and where, for example `The scene script failed: nope is not defined (scene.js line 3)`. A scene that registers no timeline is refused with a hint.
- Limits: 120 s, 60 fps, 3840x2160, 2 MB of source.

### Helpers (`window.VS`)

| Helper | |
| --- | --- |
| `VS.vars` (also `window.__vars`) | The vars given to the tool. Strings and numbers are also CSS variables on `:root`: `var(--accent)`. |
| `VS.duration`, `VS.width`, `VS.height`, `VS.fps` | The scene's settings (also `window.__scene`). |
| `VS.u` and CSS `--u` | One unit = 1 px at 1080p; scales with the frame (`min(width, height) / 1080`). Size things as `calc(96 * var(--u))` in CSS and `40 * VS.u` in JS so a scene works at 720p, 4K and vertical sizes. |
| `VS.timeline(options)` | A paused timeline registered as main. |
| `VS.$(sel)`, `VS.$$(sel)` | Query one or all. |
| `VS.text(sel, value)` | Sets text safely (no HTML). |
| `VS.split(el, text, 'words')` | Fills `el` with `span.vs-word` > `span.vs-char` and returns the letters (or the words). |
| `VS.url(path)` | A full file path as a URL the page can load (`img.src = VS.url(VS.vars.image)`). |

GSAP plugins loaded and registered: SplitText, MotionPathPlugin, DrawSVGPlugin, MorphSVGPlugin, CustomEase, TextPlugin, ScrambleTextPlugin (GSAP 3.15.1, free Standard licence).

### Fonts

Every family in the content packs works by name: Inter, Montserrat, Poppins, Roboto, Oswald, Anton, Bebas Neue, Archivo Black, Playfair Display, Abril Fatface, Righteous, Bangers, Lobster, Pacifico, Caveat, Dancing Script, Press Start 2P, Hind Siliguri, Noto Sans Bengali (and any fonts the user added). Windows fonts work too. The page waits for fonts and pictures before the first frame.

### Pictures and other files

- `assets: { "logo.png": "C:\\full\\path\\logo.png" }` copies the file next to the page; use `assets/logo.png` in HTML or CSS.
- A full file path in `vars` may be loaded with `VS.url(path)`.
- Only these files, the content packs and data: URLs load. Web addresses are blocked.

## Making it look great

- **Ease out to arrive, ease in to leave.** Entrances: `expo.out`, `power3.out`, `back.out(1.7)` for a pop. Exits: `power2.in`, short (0.3 to 0.5 s). Avoid `linear` except for slow drifts.
- **Stagger and overlap.** Letters 0.02 to 0.05 s apart, words 0.06 to 0.1, list items 0.3 to 0.5. Start the next element before the previous one finishes (position parameters like `0.3` or `'<0.2'`).
- **Timing.** A title needs about 0.6 to 1 s to arrive and 1.5 s to be read; one line of text about 2 s; 3 to 5 s for a full card. Hold the important frame longer than the motion.
- **Keep something moving.** A slow drift or scale (1.00 to 1.04 over the whole scene, `ease: 'none'`) keeps a still card alive.
- **Reveal with masks.** Letters rising out of a word with `overflow: hidden`, `clip-path: inset()` wipes, `scaleX` lines from `transform-origin: 0 50%`. Blur (`filter: blur(8px)` to `0`) softens arrivals.
- **Animate transforms and opacity** (`x`, `y`, `scale`, `rotate`, `opacity`), not `left`/`top`/`width`. Do not put a CSS `transform` on an element GSAP also moves.
- **Safe areas.** Keep content inside 90% of the frame (5% margins) and text inside 80% (10%). Lower thirds sit about 10% up from the bottom and 6% in from the side.
- **Sizes at 1920x1080 (multiply by `--u`).** Big title 110 to 140, heading 56 to 72, body 32 to 40, small labels 22 to 28 with letter-spacing 0.2em. Lines 6 to 8 thick, corners 16 to 28.
- **Contrast.** Light text on a dark panel at 80 to 90% opacity reads over any footage. Two accent colours at most.
- Count numbers up with a tween of a plain object and `onUpdate` that writes the text (see `stat_counter`).

## Example

```js
// html: <h1 class="t"></h1>   css: .t{position:absolute;inset:0;display:grid;place-items:center;margin:0;color:#fff;font:800 calc(120*var(--u)) Montserrat}
var chars = VS.split('.t', VS.vars.title || 'Hello');
var tl = VS.timeline();
tl.from(chars, { yPercent: 100, opacity: 0, filter: 'blur(8px)', duration: 0.8, ease: 'expo.out', stagger: 0.04 })
  .to('.t', { opacity: 0, duration: 0.4, ease: 'power2.in' }, VS.duration - 0.45);
```

## Speed

About 14 to 18 frames a second at 1920x1080 on the development PC (measured while other tests ran), so a 5 s scene at 30 fps takes about 10 s. A scene with the same source, size and fps is drawn once and then reused.
