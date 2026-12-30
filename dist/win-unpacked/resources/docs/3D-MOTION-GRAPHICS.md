# 3D motion graphics (Three.js)

VideoScrive can make premium 3D clips: bevelled metal titles, glossy logo coins, product turntables, glass cards and particle intros, lit with studio reflections, soft shadows and glow. They are motion scenes with a 3D engine ([Three.js](https://threejs.org), MIT), drawn frame by frame in an off-screen window at the project size and frame rate, so the same scene always gives the same video. Nothing is downloaded while rendering.

3D is **off by default**, because it uses the graphics card. Normal motion scenes work either way.

## Turn it on

- **In the app:** the **cube button** in the top bar (next to Save; it glows amber while 3D is on), or AI > **3D motion graphics (Three.js)**. Tick *Turn on 3D motion graphics* and choose the defaults: look, quality, glow, soft shadows, depth of field, haze and brightness.
- **From an AI app (MCP) or the in-app AI:** `set_3d_settings { enabled: true }`. Read them with `get_3d_settings`.

## Make a 3D clip by hand (no AI needed)

**Tools > New 3D scene** (also in the AI menu):

1. Pick a template: Title, Logo, Product turntable, Cards or Particles.
2. Fill the fields: texts, colours, a picture (Choose…), list items (one per line), font, material.
3. Pick the look (Studio, Product, Neon, Cinematic, Sunset), quality and length. The preview on the right redraws as you type; move the time slider to see any moment.
4. **Add to timeline.** The clip goes on a free track at the playhead.

To change it later, select the clip and choose **Tools > Edit 3D scene**. *Edit code…* opens the full HTML, CSS and script for anything the fields do not cover.

## Templates

| Template | What it is | Main fields |
| --- | --- | --- |
| `title_3d` | Bevelled 3D letters fly in one by one, the camera glides, a light sweeps across; subtitle below. | `title`, `subtitle`, `material` (gold, chrome, metal, glass, plastic, matte, glow), `color`, `accent`, `font` |
| `logo_3d` | A glossy coin with your logo (or a letter) spins in, light rings burst, the name appears. | `image` (full path), `letter`, `name`, `color`, `accent`, `rim` |
| `product_spin` | A phone, tablet or monitor with your screenshot turns on a pedestal; title and subtitle at the side. | `image` (full path), `device` (phone, tablet, monitor for wide screenshots), `title`, `subtitle`, `color`, `side` |
| `cards_3d` | Floating glass cards, one per item; the camera flies past them under a title. | `title`, `items` (list), `accent`, `accent2`, `font` |
| `particles_3d` | Thousands of glowing points swirl into a spiral galaxy, then the title appears. | `title`, `subtitle`, `color`, `color2`, `count` |
| `logo_particles_3d` | Thousands of glowing particles swirl in and build your logo (or a text) in 3D; it shimmers, then the name appears, as 3D metal letters with `title3d`. | `image` (full path), `text`, `name`, `title3d`, `tagline`, `color`, `color2`, `count` |
| `badges_3d` | A wall of glass tiles (tech stack, partners, features) flips in from deep space while the camera orbits; title on top. | `title`, `items` (list), `columns`, `accent`, `accent2`, `font` |
| `screen_tour_3d` | Your screenshot floats as a big 3D screen; the camera flies to each part you list and a clear caption explains it. | `image` (full path), `aspect`, `title`, `stops` (list of `{ x, y, w, h, label, text }`, 0-1 of the picture), `accent` |
| `dragon_3d` | An original dragon built from 3D shapes flies loops above a 3D metal title: flapping wings, swaying tail, glowing eyes, fire sparks. | `title`, `subtitle`, `body`, `belly`, `wing`, `fire`, `material` |
| `characters_3d` | Two original cartoon characters at a desk (an AI robot helper and an anime-style creator) with your screenshot on the monitor, talking in speech bubbles. | `image` (full path), `lines` (list of `{ who: 0 robot / 1 creator, text }`), `robot`, `hair`, `hoodie`, `title` |

## For AI apps (Claude + Three.js)

Cheapest: a template and a few values.

```json
{ "tool": "add_motion_scene", "args": { "template": "title_3d", "vars": { "title": "LAUNCH DAY", "subtitle": "Built with VideoScrive" }, "three": { "look": "cinematic", "quality": "high" } } }
```

- `motion_scene_templates { engine: "3d" }` lists only the 3D templates.
- `update_motion_scene { clipId, vars }` changes it; `get_motion_scene` reads it back (with its 3D options).
- If 3D is off the tool answers *3D motion graphics are off* and says how to turn it on.

### Writing your own 3D scene

Send `html`, `css`, `js` and `three: {}` (with any options). The script runs after Three.js is ready and gets `window.VS3`:

| `VS3.` | |
| --- | --- |
| `THREE`, `scene`, `camera`, `renderer`, `composer` | The Three.js objects, already set up from the look (camera at (0, 1.6, 8) looking at (0, 1, 0)). |
| `key`, `fill`, `rim` | The look's lights. Move or recolour them in tweens. |
| `material(kind, color)` | `gold`, `chrome`, `metal`, `glass`, `plastic`, `matte`, `glow`. |
| `text3d(text, { size, depth, font, weight, kind, color, material, add })` | Async. Extruded, bevelled text from the installed font packs, centred, added to the scene. Static font files are preferred (Poppins by default). |
| `texture(path)`, `model(path, { fit })` | A local picture as a texture; a local `.glb`/`.gltf` model, scaled to `fit` units and standing on the floor. |
| `floor({ y, shadow })` | An invisible floor that shows soft shadows. |
| `pixels(path, size)` | Async. A local picture fitted into a square canvas (`{ canvas, ctx }`), to build shapes from a logo's pixels. |
| `onFrame(fn)` | `fn(t)` runs every frame after the timeline moved. Use it for the camera (`camera.lookAt`) and for things a tween cannot drive. |
| `RoundedBoxGeometry` | Rounded boxes for devices and cards. |

Rules, the same as for all motion scenes: build one paused timeline with `VS.timeline()` and tween Three.js values directly (`tl.to(mesh.position, { y: 2 })`, `tl.from(mesh.scale, { x: 0, y: 0, z: 0 })`); everything must depend on time only, with no timers, no `Date.now()` and no network. Work that needs to wait (fonts, models) goes in `window.__sceneReady = (async function () { ... })();`. HTML in the scene sits above the 3D picture (give it `position:absolute; z-index:2`), which is the best way to keep small text sharp.

## Options (`three`)

| Option | Values | Default |
| --- | --- | --- |
| `look` | `studio`, `product`, `neon`, `cinematic`, `sunset` | the template's, else the saved default |
| `quality` | `draft` (fastest), `high`, `ultra` (1.5x supersampling) | saved default (`high`) |
| `bloom` | `true`, `false`, or strength 0 to 3 | `true` |
| `shadows`, `dof`, `fog` | `true` / `false` | `true`, `false`, `true` |
| `exposure` | 0.2 to 3 | 1 |
| `background` | a CSS colour | the look's |

The options a scene was made with are saved in the project, so it looks the same when drawn again.

## Speed and limits

- About 30 frames per second of rendering at 1080p on an AMD Radeon laptop GPU at High quality: a 30-second clip at 30 fps takes about half a minute. Ultra, 4K and 60 fps take longer; Draft is quickest for trying ideas.
- "Realistic" means studio-quality 3D graphics (reflections, glass, metal, soft shadows, glow), not footage that passes for real filming.
- 3D clips need a graphics card with WebGL 2 (every recent Windows PC has one).
- Pictures and models you use must be yours or licensed for your video.

## How it works (for developers)

- `src/vendor/three/`: Three.js 0.188.0 core and only the add-ons used, plus opentype.js 1.3.4 (MIT) for the TTF loader (its CDN import was changed to the local copy).
- `src/main/scene3d-boot.js`: copied next to the scene page as `three-boot.js`; builds renderer, camera, lights, environment, bloom and depth of field from the options, exposes `VS3`, then loads the scene script and waits for `__sceneReady`.
- `src/main/feat-scenes.js`: scenes with `three` load Three.js through an import map; the runner waits for `__ready` and calls `__render(t)` after each seek; `VS3.render` calls `gl.finish()` so a capture never gets a frame the graphics card has not finished. 3D pages may read local files only (network still refused). `scenes:render { still }` gives one PNG for previews. `three:get` and `three:set` keep the settings in `settings.json`.
- `src/renderer/scenes3d.js`: the five templates. `src/renderer/feat-three.js`: the settings window, the New/Edit 3D scene window, and their self test.
