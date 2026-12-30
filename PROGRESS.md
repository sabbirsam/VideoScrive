# VideoScrive progress tracker

Read this first. When the user says "read the progress tracker", read this file, then continue from **Start here next**.

**Last updated:** 2026-12-28 (3D motion graphics with Three.js), earlier 2026-12-26 22:49 (timeline by hand, transitions as items, titles on the picture, panel sizes, keyframes checked), version 0.2.0. The interface matches the user's Filmora 16.2.1 screenshots, other AI apps can control the editor (MCP), and the first real video was made through it.

## Start here next

**Recording smoothness, media selection, marks for the AI (2026-12-28 evening, newest, start here):**
- **Asked:** (1) recordings stutter and freeze when played; (2) select several files in the media library with a mouse box like Filmora; (3) mark an area on the picture from a tool button (also in full screen), type the request right there, X to close, and let the in-app AI or a connected MCP app "check and fix the marked part".
- **Recording, found by measuring:** with the PC idle the native capture delivers 60/120 real frames a second with no freezes (test window recorded, never the user's screen). The files were the problem: AMD's encoder (AMF) wrote studio-range BT.709 but labelled it full range with an RGB matrix (`yuvj420p pc, gbr`), ignored tag options, and put a keyframe only every 2.5 s (120 fps) or 5 s (60 fps). The user's 15:53 recording also had 23 freezes of 0.25-1.3 s in motion (likely a busy PC).
- **Recording, fixed** (`src/main/feat-recorder.js`, `src/main/media.js`): keyframe every second for every encoder (`-g`, AMF `-header_spacing`); AMF label corrected in the stream with `h264_metadata` (no re-encode); `fixRecording` writes BT.709 studio-range labels into the .mkv; the capture runs at above-normal priority; libx264 gets even size and standard range. A D3D11 or AMF conversion to NV12 cannot create its texture on this AMD card, so hardware encoders take the frames as they are (window captures can keep odd sizes, which players handle).
- **Recording test:** "screen recorder: native window capture is smooth" (needs `VS_NATIVE_TEST=1`): records a test window whose picture changes every frame at 60 and 120 fps, checks real frames per second (frame checksums), longest freeze, keyframe gap, colour labels, then plays the recording in the editor (123 fps, 0 dropped, slowest seek 165 ms). New self-test hooks: `test:animwin`, `test:recstats`.
- **Media selection** (`src/renderer/library.js`, `timeline.js`): click, Ctrl+click, Shift+click, drag a box from an empty spot (Ctrl/Shift adds, edge scroll), Ctrl+A, Esc, Delete (app's own confirm window; files used on the timeline stay). Right-click acts on the selection; dragging a selected card drops every selected file one after another (`media:id1,id2`). Test "media library: click, Ctrl/Shift+click, drag a box...".
- **Marks for the AI** (`src/renderer/feat-marks.js`, `app.js`, `commands.js`): mark tool button in the preview bar and in the full-screen controls; after drawing, a note box opens beside the mark with the cursor in it (saves as you type, Enter keeps), **Ask AI** sends it to the AI tab, **X** removes the mark. New command `update_mark`; new tool `get_marks` (marks with notes plus an outlined picture) for the in-app AI and MCP; skill section "Marks". Test "marks for the AI".
- **Defaults (asked 2026-12-28):** every recording starts at **60 fps and Full HD**. A higher rate is never remembered (`recOptions` caps the saved fps at 60; the menu says "120 (this recording only)"). New **Size** option: Full HD (1080p, default) or Original screen size. Full HD scales only screens bigger than 1920x1080 (`fit` passed to `rec:native_start`, `fitVf` shrinks on the processor because the GPU scalers fail on this AMD card); the browser fallback capture is capped at 1080p too. Tool schema has `size`. Test "screen recorder: starts at 60 fps and Full HD" (scaling proved on the test window with a 640x360 limit: 638x360, 60 real/s).
- **Why the user's recording froze while recording:** 120 fps window capture on a laptop; Windows sends a window frame only when that app redraws, and a busy graphics card skips frames. Advice given: 60 fps, Screen or Area instead of Window for browsers. Offered, not built: a freeze report after each recording.
- **Tests:** unit 190/190. Full source run: 121 pass; the known microphone/voice and two speech-model tests, plus "full-screen preview" which expected 5 buttons (now 6 with the mark tool; test updated, passes). "easy cutting" failed once in a full run (toolbar measured at 1000 px) and passes alone and in the next full run.
- **Installer:** `dist/VideoScrive-Setup-0.2.0.exe` rebuilt 2026-12-28 16:45 (with the 60 fps / Full HD defaults), sha256 4ed522e0ad84…, version 0.2.0. On the built app: recording smoothness, media selection, marks and full-screen tests all pass.
- **Next:** the user installs it and tries a real screen recording (60 fps suggested unless 120 is needed), box selection in Media, and marks with a connected AI app.


**3D motion graphics with Three.js (2026-12-28, newest, start here):**
- **Asked:** full Three.js support so AI and people can make premium 3D motion graphics; a separate setting, **off by default**, switchable in the app and over MCP; usable by hand without AI; its own easy-to-find settings button; a **1-minute** 3D intro video of VideoScrive (changed from 30 s); a new installer. Version stays 0.2.0.
- **Feasibility:** WebGL2 works in the off-screen scene window on the AMD laptop, about 35 ms per 1080p frame.
- **Done and tested:**
  - `src/vendor/three/`: Three.js 0.188.0 (MIT) core plus only the add-ons used; opentype.js 1.3.4 (MIT) so the TTF loader works offline (its CDN import now points at the local copy).
  - `src/core/three-settings.js`: defaults (off) and option checking. `src/main/scene3d-boot.js`: renderer, camera, lights, environment, bloom, depth of field, soft shadows from five looks and three qualities; `window.VS3` helpers; `gl.finish()` after each frame (without it a busy GPU gave captures of the start frame).
  - `src/main/feat-scenes.js`: 3D pages load Three.js by import map, may read local files only (network still refused), wait for `__ready`, call `__render(t)` after each seek; `scenes:render { still }` for previews (seeks twice); `three:get`/`three:set`; `scenes:pick` for pictures and models; cleanup retries (Windows held the temp folder: ENOTEMPTY).
  - `src/renderer/scenes3d.js`: title_3d, logo_3d, product_spin, cards_3d, particles_3d. 3D text defaults to Poppins (static files; the variable Montserrat/Inter files only give their default outlines).
  - `src/renderer/feat-three.js`: AI > **3D motion graphics (Three.js)** settings window; **Tools/AI > New 3D scene** (template cards, fields from the template, look, quality, seconds, live preview with a time slider, Add to timeline); **Tools > Edit 3D scene**; a **cube button in the top bar** (next to Save and the AI gear) that opens the 3D window and glows amber while 3D is on.
  - MCP/AI: `get_3d_settings`, `set_3d_settings`, `add_motion_scene { template, vars, three }`, `motion_scene_templates { engine: '3d' }`.
  - Docs: `docs/3D-MOTION-GRAPHICS.md` (also in the skill as `references/3d-motion-graphics.md`), SKILL.md, README (feature and licence rows), OVERVIEW, MOTION-SCENES.
  - Tests: unit 190/190. App self tests: "3D motion scene" (off refuses, all five templates draw, stored options, moves over time), "3D over MCP (lean mode)" (real MCP server: find, turn on, list, add a 3D clip), "3D windows" (switch, top bar button state, manual scene with preview, add, edit). All pass; 3 runs in a row.
  - Product turntable also has a landscape **monitor** device for wide screenshots.
  - Full app run (2026-12-28): 116 pass, 4 fail, the same four as before this work (edit by text and long video to a Short need the speech model; microphone/voice and start screen Record fail only in full runs).
  - Two more templates the user asked for: `logo_particles_3d` (tens of thousands of glowing particles swirl in and build the logo from its own pixels, or a text; shimmer, flash, name) and `badges_3d` (a wall of glass tiles flipping in, used for the "Built with" tech list). `VS3.pixels(path, size)` loads a local picture into a canvas (templates may not call fetch).
  - Readability fix after the user's screenshot: card and badge labels were white on light glass and the glow smeared them. Now dark frosted panels, outlined text kept under the glow threshold.
- **Demo (2 minutes, asked 2026-12-28):** built by `makeIntro` in `feat-three.js`, run with `electron . --selftest "--fixtures=..." --part=1/1 "--only=make 3D intro video"` (test profile, so the user's settings are untouched). Writes `target/videoscrive-demo/VideoScrive 3D intro.wvs` and `VideoScrive 3D intro 2 min 1080p60.mp4`. 120 s, mostly 3D as the user chose: particle logo with the 3D gold title under it, cartoon robot + creator ("promo by Friday"), 3D tours of the real start screen, editor and AI menu, four short real recordings (edit by hand, mark and ask the AI, voice, export) with captions at the top, "AI apps drive VideoScrive" and "Core features" cards, cartoon "Can it do 3D too?", the dragon over the 3D title (Claude + Three.js), particle galaxy, "Built with" tech wall, logo coin, closing title with the GitHub address; epic music and whooshes. Older versions kept as `v1`, `v2` (60 s) and `v3` (2 min, more recordings).
  - The user asked to use `target/Avengers Doomsday.mp4` (a Marvel trailer) in the promo; declined because the promo is for sharing and the trailer is copyrighted. Offered their own footage or licensed stock instead; they chose more 3D.
  - New templates for this: `dragon_3d` (original dragon from shapes, fire sparks), `characters_3d` (original AI robot and anime-style creator; Claude's own mascot is not copied), `logo_particles_3d { title3d }` (3D letters under the particle logo).
  - New template `screen_tour_3d` (screenshot as a 3D screen; the camera flies to listed parts with captions). The manual window edits its list of stops as JSON.
  - Fixed after review: the logo coin showed the logo turned a quarter (cap UVs; the texture is now rotated back); the last glass card ran off the edge; the "Start in seconds" text overlapped the monitor.
  - The user said "Speakle" by mistake: the intro shows VideoScrive's own settings and timeline, and ends with the VideoScrive 3D logo.
- **Installer:** `dist/VideoScrive-Setup-0.2.0.exe` rebuilt 2026-12-28 11:45, sha256 37f26bba101f…, version 0.2.0.
  - Fixed after the user's fourth check: a tall menu was moved up to fit the window and covered the menu bar (the Tools menu hid "Tools", "View", "AI", "Help"). Menu-bar menus now always open below their button (`menu(..., { below: true })` from `drop` in app.js), the space under the bar decides the columns, and very wide column menus use a tighter layout (`.menu.tight`) so no label is cut. Right-click menus keep the old fit-to-window placement. The user said the wide layout itself is fine.
  - The menu test now also checks: menu top below its button, the button's name still visible, and no label cut off; it saves a picture of every menu at 1280x720 (`menu-<name>-720.png`), which were looked at. Full source run: 117 pass; the known 4 plus "large footage" (passes alone, as before).
  - Fixed after the user's third check (11:19 build): the broken-picture icon still showed while 3D was off, because the img had an inline `display:block` that beat the `hidden` attribute (the test checked `img.hidden`, not what is drawn). Now the preview is shown and hidden with `style.display`, and while 3D is off the box shows a designed card (amber cube, "3D preview is off", the template's description, Turn on 3D), as the user suggested. The test checks the computed style, the card and its button, and saves pictures of the off, on and off-again states (`3d-window-*.png`), which were looked at.
  - Fixed after the user's second check (10:50 build): (1) Edit and Tools menus were taller than a laptop window and scrolled, hiding items (the AI menu hid the 3D settings): `ui.menu` now opens a too-tall menu in columns sized to the window; (2) New 3D scene showed a broken picture while 3D was off: the preview stays hidden until drawn and says "Turn on 3D to see a live preview here"; (3) once on, 3D could not be turned off from the window: a state bar at the top shows on/off with Turn on 3D / Turn off and 3D settings…, Add to timeline waits for 3D, and 3D settings is also in the Tools menu.
  - Earlier fix (10:50): the 3D windows failed from the menu because the menu passes a UI kit without `fill`; they import `ui.js` now and errors show as a message.
  - New tests: "every top menu fits a laptop window" (1280x720 through `test:winsize`, restores maximized), "3D window when off and on"; the 3D window test opens everything through the real menu actions. Harness part limit raised from 300 to 420 s (the suite had grown past 300). Full source run: 118 pass, the same 4 known failures. On the built app: all 3D tests and the menu test pass.
- **Final intro:** `target/videoscrive-demo/VideoScrive 3D intro 2 min 1080p60.mp4` (2:00, 1080p, 60 fps, H.264 + AAC) and `VideoScrive 3D intro.wvs` (editable).
- **Not committed:** all of this is only on this PC.
- **Next:**
  1. The user watches the intro and installs the new build; fix what they find.
  2. Possible later: video textures in 3D scenes (screen recordings playing on the 3D monitor), more characters, a model library for `VS3.model`.

**Stopping point, 2026-12-26 22:49 (newest, start from here):**
- **Installer:** `dist/VideoScrive-Setup-0.2.0.exe` built 2026-12-26 22:49, sha256 5244a3ac…. **Keep version 0.2.0 until the user says to change it.** It was built in a temporary folder and copied, because another program kept `dist/win-unpacked/resources/app.asar` open (EBUSY); `dist/win-unpacked` is incomplete until the next normal build. **Careful:** `../Backup/1 main/dist` has an old setup file with the same name (17:32), and the user installed that one by mistake at 22:35. Help > About now shows the build date. The setup file itself was not run. The user has an earlier 0.2.0 build in C:\Program Files\VideoScrive.
- **Not committed:** all changes since the last commit are only on this PC.
- **Tests:** unit 189/189. Full app run: 112 pass, 5 fail. "Edit by text" and "long video to a Short" need a speech model the test profile does not have. "Microphone, camera and voice", "start screen" and "large footage" (10-bit video at 22 fps while three test windows ran) failed in the full run but pass alone on the built app. In every full run today the recording did not start within 15 s in the microphone test; the cause is not known (probably three test windows at once).
- **Next:**
  1. The user installs the new build and tries the timeline, transitions, titles and keyframes by hand.
  2. Connect my AI apps, browser sign-in (never completed with a real account), one real recording, and the effect packs.
  3. Offered, not built: keyframe dots that can be clicked, dragged and deleted on the clip itself (today: Animation > Keyframes).
  4. Then the older list below.

**Timeline by hand, transitions, titles on the picture (2026-12-26):**
- **Cutting:** the scissors cut every track (`app.cutAt(t, '*')`, Ctrl+Shift+B). Ctrl+B cuts the selection. The right side is selected after a cut.
- **Auto magnet** (`app.ripple`, saved as `magnet`, on by default, off in self tests): `app.remove()` calls `delete_clips {magnet}`, which closes the gap on all tracks unless another track still plays there. Turning it on removes empty columns.
- **Selecting and dragging:** box select from any empty spot, also below the last track (tested with real mouse input, `test:mouse`), moving several clips, edge scrolling (`follow` and `edge` in `timeline.js`), middle-button pan. Linked clips trim together (`app.trim`).
- **New track on top:** `pickTrack` puts pictures, titles and shapes above everything that shows at that time and makes a new track when none is free. Dropping on the ruler, or carrying a clip above the first track, also makes one. The mouse box select test failed once in 12 runs, cause not found.
- **Drop preview:** `landing()` decides the place, and the ghost and the drop both use it. Near a join it goes in between, Ctrl splits the clip there.
- **Transitions:** own items over the cut (`transition()`, `app.tsel`). `transition.lead` = seconds before the cut; `transitionOut` = at the free end of a clip or title. Preview and export both use them. Round corner handles set fades.
- **Titles:** `ui.editText` puts a see-through text box over the picture. `History.live` makes dragging and typing one undo step.
- **Panels:** `--libw`, `--sidew`, `--tlh`; double-click an edge resets it.
- **Keyframes:** K adds a dot for position, size, rotation and opacity. After the first dot, moving the clip on the picture adds the next one. A self test checks middle, corner, middle and zoom in and out, in playback and in rendered frames.
- **Self tests:** a failed test now closes its window, so it no longer blocks the next ones.

**Earlier stopping point, 2026-12-25 (its installer details are replaced by the ones above):**
- **Installer:** `dist/VideoScrive-Setup-0.2.0.exe` (built 2026-12-24 22:41) and `dist/latest.json` (sha256 cf900dc5…). Version stays 0.2.0.
- **Tests for this build:**
  - Unit tests: 172/172.
  - Self tests passed one by one this round: hide one person, updates, MCP lean mode, hide area (exact path), screen recorder, SAM.
  - The last full app run and packaged run were stopped on purpose at the user's request. The full source run before the last changes passed 105/107; its two failures were the AMD WebGPU tests that pass alone.
  - `--setup-ai` checked on the built app: it switched AI access on, installed the skill and wrote `ai-setup.json`.
- **Not tested yet:**
  - **Updates from GitHub:** a real GitHub release, the release workflow (first run on a `v*` tag), and download plus install from GitHub. The repo has no release yet, so the check says "No version has been released on GitHub yet".
  - **Silent install:** `/S`, from the README.
  - **Bridge start-up:** the bridge opening VideoScrive when it has never run.
- **Known limits:**
  - `hide_person` misses faces the MediaPipe short-range detector cannot see (side profiles, very small or far faces). In the trailer it missed the driving shot at 61 s.
  - Wrong matches are fixed with `notRect`.
- **Demo videos** in `target/videoscrive-demo`:
  - `VideoScrive hide one person 1080p60.mp4` (82 s, with `Hide one person demo.wvs`): all six hide styles on one man, everyone else visible.
  - `VideoScrive cinematic intro 2 1080p60.mp4`: the cinematic intro, with corner text only.
- **Next when resuming:**
  1. Fix anything the user finds while testing by hand.
  2. Commit and push, then push a tag (for example `v0.2.1`, only if the user asks for a new version) to try the release workflow and the update notice end to end.
  3. Optional: a full-range face detector for profiles, a UI button for "Hide this person" (it works today from AI and MCP), and handling WebGPU device loss in long runs.

**Easy cutting, timeline tools and shortcuts (2026-12-26):**
- **Scissors on the playhead** (`tl-cut` in `timeline.js`): first cut only the selected clips, now every track (see above). Hidden where nothing can be cut. C then click cuts one clip (with its linked sound), with a line showing where. All cuts go through `app.cutAt`.
- **Bug fixed:** after cutting a clip with linked sound, both sides stayed one group, so deleting one part deleted everything. `split_clip` now links each side separately.
- **Switches at the timeline's top left:** add track, link, auto ripple, snap (moved from the far right of the toolbar, now remembered). Auto ripple is off at first, as before; it also counts for Cut and for trimming to the playhead. The zoom buttons moved next to the zoom bar at the bottom.
- **Toolbar:** 16 more buttons (trim, freeze, background, tracking, stabilize, reverse, rotate and so on). What does not fit the window width moves into More.
- **Audio tracks** have the effects switch too (`plainSound` in `audio.js`, for playback and export).
- **Volume line** on clips with sound: drag for louder or quieter, double-click for 0 dB. Animated volume keeps its shape.
- **Shortcuts:** `MORE_KEYS` in `actions.js` gives keys to the commands that had none; a self test checks that no key is used twice.

**Fixes after the user installed it (2026-12-26):**
- **AI tab:** Chat, Prompt, MCP and Skill have even spacing; the Prompt box no longer shrinks.
- **Record opened slowly (20 s on a laptop, first time):** it waited for pictures of every screen and window, a script that reads Windows screen handles, the device list, and an encoder test running at the same time. Now the screens show at once (25 ms here) and the rest fills in after (`rec:sources` with `part: 'list'` or `'look'`). With one screen the script is not used (`hmonitor: 'only'`).
- **Tested:** recorder, native capture 60 and 120 fps, one-screen capture path. Not timed on the user's laptop.
- **Tip:** the native capture test needs something moving on the main screen, or Windows sends no picture.

**AI settings (2026-12-26):**
- **Models without a key:** `src/main/models.js` has a built-in list per provider (checked 2026-12-26 on each provider's page) and a ready choice. Load models adds newer ones and they are remembered. Update this file when providers release new models.
- **Keys:** a name for each key (rename in place), the same key is not added twice. Round robin or one by one; a key at its limit rests and the next takes over. Google's short limits now rest only as long as Google says, not an hour.
- **Sign in with browser** (`src/main/signin.js`): Claude uses Anthropic's own `ant` helper (downloaded once, fixed version and checksum) with a Claude **Console** account, kept in the app data folder `claude-sign-in`. Anthropic does not allow claude.ai (Pro, Max) login in other apps, so do not add it. OpenRouter uses its public sign-in. The others have Get a key.
- **Gemini:** limits are per Google project, not per key; the window says so.
- **Tested** with pretend servers, the real helper download and OpenRouter's real model list. Not tested: a finished sign-in with a real account, and a chat with each built-in model.

**AI apps find and open VideoScrive (2026-12-26):**
- **Connect my AI apps** button (MCP window and AI tab; `src/main/connect.js`; also `--setup-ai --connect`): adds VideoScrive to Claude Desktop (normal and Store version), every Claude Code account, Cursor, VS Code, Codex and Gemini CLI, after a backup `*.before-videoscrive`, and installs the skill. If VideoScrive moves later, the next start updates the paths.
- **Place notes, refreshed at every start:** `LOCATION.md` next to the installed skill, `%APPDATA%\VideoScrive\ai-setup.json` (`program`), and Windows App Paths (`Start-Process VideoScrive`). The note also has a command that calls any tool without MCP.
- **Bridge:** starting an AI app no longer opens VideoScrive; the first tool call does. With AI access off it says so at once (before: opened a window and waited 40 s).
- **Tested:** built app closed, one command through the bridge opened it and answered in 2 s. The button was tested on made-up folders only, not on this PC's real AI apps.

**Start screen (2026-12-26):** two big buttons side by side, Create project and Record screen (starts a project, opens the Record tab, then the Record window on top; closing it leaves the Record tab). The small Screen recorder card and the second "Check for updates" were removed.

**Our own effect packs (2026-12-26):**
- **Four packs:** 80s Retro, Beauty, Cinematic, Trending. Together 41 effects, 31 filters, 15 titles and 9 transitions, each under its own group in the library.
- **Source:** `tools/make-packs.mjs` writes `content/effects`, `content/filters/our-filters`, `content/titles`, `content/transitions/our-transitions` and `packs/*.vspack`.
- **Also new:** titles and transitions from packs can have their own library group (`category`).
- **Test:** "own packs" draws every effect, filter, title and transition on a picture; all were looked at by eye on one still picture. Motion was not watched, and the Beauty effects were not tried on real video of people.

**Recorder: still picture by default, Follow cursor option, Record tab (2026-12-26):**
- **Cause of the bad recordings:** smart zoom was on for every recording, and at full view the picture was still shifted towards the pointer, which showed black edges. Both fixed (`applyCamera` keeps the picture filling the frame).
- **Now:** nothing moves by default. Old saved options (smart zoom on) are ignored.
- **Zoom keys:** Alt+Shift+= zooms in at the pointer by the chosen Zoom amount (1.25x at first), then 0.25 more each press; Alt+Shift+- goes back.
- **Follow cursor (off by default):** a smooth zoom that moves with the pointer; Control is Automatic (whole recording) or Keyboard (only while zoomed in). Planner: `planCamera` in `src/core/autozoom.js`.
- **Record tab** beside Templates: the recorder settings open in place, plus a Screen and camera card and Open recordings folder. The Record button in Media is unchanged.
- **Tests:** unit 173 pass; recorder and cursor self tests pass from source. Not checked: the full app self test, and a real recording by hand with the zoom keys.

**One person hidden everywhere, GitHub updates, AI setup (2026-12-25):**
- **`hide_person`:**
  - Mark one face once and give a name, and it hides that person in every shot (any of the six styles). Everyone else stays visible.
  - It uses MediaPipe faces plus DINOv2-small likeness (new model `face`, 24 MB, runs on the processor), joins faces into tracks, and makes one exact keyframed hide area per appearance.
  - Another box with the same name teaches a new look; `notRect` + `notTime` marks someone hidden by mistake.
  - Face scans are cached, so teaching again takes about a second.
- **Tested on the first 76 s of the user's trailer:** default threshold 0.7. In that clip every true match scored 0.70 or more, and the wrong ones 0.63–0.67.
- **Updates:**
  - It checks the newest GitHub release of sabbirsam/VideoScrive (tag = version) and shows a notice once per run (`update:notice`).
  - **Check for updates** now sits on the start screen and in Help; the old address box is gone.
  - Download is checked against its sha256 (latest.json or GitHub digest), then installs.
  - `.github/workflows/release.yml` builds and publishes on a `v*` tag; `npm run release` passes `--publish never`.
- **AI setup:**
  - `VideoScrive.exe --setup-ai` (works while VideoScrive is open, too) turns MCP on, installs the skill, and prints and saves `ai-setup.json` with the settings for each app.
  - The bridge now opens VideoScrive when it has never run.
  - The MCP instructions say when and how to use VideoScrive; lean mode also lists the screen recording and `censor_area` tools.
  - The skill's Connect section explains install and setup.
  - The README has a full install, connect, updates and release guide.
- **Tests:**
  - Recorder self tests now start from default options. A leftover "smart zoom off" from an interrupted run had made one fail.
  - The two AI model tests fail only late in a full run, when WebGPU on this AMD card has already failed ("Invalid Buffer"); they pass alone.

**Hide areas that stay on moving things (2026-12-24, night):**
- **Follow:** it now tracks on every frame (up to 60 per second, or 30 for clips over a minute) instead of 15 per second. Smoothing uses only 3 samples, so the box no longer trails fast motion, and it adds a 15% margin (`padding`).
- **Exact path:** `censor_area` takes `path` (one `{ t, x, y, w, h }` per moment, timeline seconds at any precision) and `padding`.
  - New `set_hide_path` adds or replaces keyframes at exact moments on an existing hide area. `replace` starts the path again.
  - New `get_hide_path` reads the box at its keyframes or at given times.
  - The built-in AI, the MCP instructions and the skill describe these.
- **By hand:** a selected hide area shows a dashed box on the preview, solid on a keyframe frame.
  - Dragging or resizing it on a frame adds a keyframe there; Alt adds the first one.
  - The panel has Add keyframe here / Remove this keyframe / Remove all.
  - Animated settings (marked ◆) change only at the playhead.
- **Tests:** new self-test "hide area: exact path at any moment, by AI or by hand". The follow test now checks all four corners of the moving square at four moments.

**Installer rebuilt and new cinematic intro (2026-12-24, late):**
- **Recorder:**
  - Before a new native capture starts, any capture left over from an earlier attempt is stopped. All captures are also stopped when the app quits.
  - A failed capture now shows FFmpeg's last error lines in its message.
- **Cut out object (SAM) fixed:**
  - On a click, the model used to keep its top-scoring guess, often a small part (one colour bar of the test square, or a shirt instead of the person). On the first frame it now takes the largest guess that scores nearly as well.
  - It now looks for the object where it is heading (the point and box move on by the last step, with room for that movement), so the "not this" points around the box no longer land on a moving object.
- **Tests:** unit 172; app 107/107 from source and from the packaged app.
- **Installer:** `dist/VideoScrive-Setup-0.2.0.exe` (rebuilt).
- **New intro:** `target/videoscrive-demo/VideoScrive cinematic intro 2 1080p60.mp4` (83 s), with its project `VideoScrive cinematic intro 2.wvs`.
  - All text sits in the lower-left (chapter labels) or the right side (MCP panel), never centred.
  - Chapters: AI editing, MCP, tokens, screen recording onto the timeline, effects, colour, speed, keyframes, audio, stability and export.
  - Ends on a card with the logo bottom-left and credits bottom-right.
  - Footage was shot in a clean `Intro workspace.wvs`. The second monitor's thumbnail is blurred.

**Record panel, countdown, camera bubble, fixes (2026-12-25, night), tested in the real app with real camera and mic:**
- **One Record panel for every Record choice** (Media, Record menu; Home; Tools; F10), with modes Entire screen, Specific window, Custom area, All screens, Camera only and Voice only.
  - Screen picker plus "Always record from this screen".
  - Camera and microphone pickers, with a live camera preview and a mic level meter.
  - Camera position, size and shape.
  - "More options": fps, quality, PC sound, hide editor, camera after, click sounds, countdown, placement, area shape, several-screen layout.
  - Windows privacy blocks show a clear message plus a button to `ms-settings:privacy-webcam` or `privacy-microphone`.
- **Countdown, highlight and frame:** a 3-2-1 countdown on the recorded screen with an orange edge ("Recording this screen" / "this area"), then a frame around an area while recording.
  - A click-through, content-protected window (`rec-overlay.html`), so it is never in the video.
  - It starts right after Start; the encoder, capture and devices are prepared during it.
- **Camera bubble:** a round (or rounded), draggable, always-on-top window in the chosen corner of the recorded screen (`rec-camera.html`). It is part of the recording, like Loom.
- **Camera only / Voice only:** a recording view with a big live preview or level meter, an in-view countdown, a timer and Stop. One clip goes on a new track at the playhead, then a toast.
- **Full-screen preview controls fixed:** the play icon was replaced every frame and swallowed clicks; it now changes only on play/pause. Tested 4/4.
- **Toasts:** bottom-right, with a close ✕.
- **Test helpers:**
  - `ui_show` gains `click` (CSS selector) and `choose` (select value, or `#n` for the nth option).
  - `recorder_windows` (read-only) lists the overlay, camera, bar and editor windows and can capture each window's own contents. Desktop screenshots are no longer used, because they show the user's other apps.
- **Launchers:** scratchpad `restart-real.sh` starts VideoScrive with the real devices; `restart-vs.sh` uses the fake mic/camera from the voice-command demo.
- **Tests:** unit 172, app 107 pass.

**Look-and-feel round plus AI creation tools (2026-12-25, evening):**
- **Project cards:** they show a frame of the opening, up to 4 s in.
  - The main process makes them from the first picture clip with FFmpeg (`project:thumbs`, cached in `%APPDATA%\VideoScrive\thumbs`).
  - On save, the page also sends a full rendered frame (`project:thumb_save`).
- **.wvs icon:** the installed app registers `.wvs` for the user if it's missing (HKCU, reg.exe), on top of the installer's file association. The icon ships as `resources\wvs.ico`.
- **Keyboard shortcuts window:** new `src/renderer/keys-dialog.js`, with a drawn keyboard (usage counts), categories from the menus, search, key details and click-to-change.
- **First-time tips:** `src/renderer/feat-hints.js`. Each library and settings tab gets a "Got it" bubble once, plus a welcome tip near the timeline. Help, Show tips again. Off in self tests.
- **Library Mine:** every tab except Media and Stock has ★ Favorites (star on cards), Recently used and Custom.
- **AI creation tools:** `create_transition`, `create_sticker` (SVG to PNG with the SVG kept, or Lottie), `create_sound` (synth recipe to WAV; `src/core/synth.js`), `list_sound_presets`, `get_item_source` (exact source of any item to copy or change). Sources are kept under `content\sources`.
- **Default sounds:** "VideoScrive" sound set: Mouse Click, Double Click, Soft Tap, Keyboard Typing, Notification, Success, Error, Whoosh, Pop, Tick, Camera Shutter, Rise. `tools/make-sounds.mjs` writes it into `content\sound_effects\VideoScrive`.
- **Click sounds:** screen recordings get a Mouse Click sound at each recorded click (option, on by default).
- **Tests:** unit 172 (+synth), app 107 pass.

**Native capture and recording fixes (2026-12-25, later):**
- **Native, OBS-style capture:** `src/main/feat-recorder.js` `rec:native_caps/start/stop/join`.
  - FFmpeg `gfxcapture` (Windows Graphics Capture, monitor by HMONITOR from a DPI-aware PowerShell helper, window by HWND) feeds the card's encoder (NVENC, AMF or QSV, else x264).
  - An `fps` filter gives a constant rate; a still tail is held with a same-encoder tail and concat; pause makes pieces that are joined without re-encoding; PC sound is joined at the end.
  - Measured on this AMD iGPU: 60.0 and 120.0 fps exactly at 1080p. `ddagrab` sees only the first adapter (not the LG screen), so `gfxcapture` is used.
  - **WebCodecs path:** in the code, but opt-in only (`o.webcodecs`); unreliable at 4K on this AMD chip (reports support, then fails).
  - **Self tests:** run native capture only with the environment variable `VS_NATIVE_TEST=1` (otherwise the canvas/MediaRecorder path is tested).
- **Recording toasts:** after any recording (voiceover, camera, screen), a toast says what was saved and where on the timeline, with "Show in folder", and Media jumps to the file. Media, Record has "Screen recorder (all options)…" and "Open recordings folder".
- **.wvs icon:** `build/wvs.ico` (document with the logo, sizes 16-256) and `fileAssociations` in package.json. Double-clicking a .wvs opens it (start argument, or `second-instance` → `app:open`).
- **Tests:** unit 169, app 103 pass, native recorder 7 pass.
- **Installer rebuilt:** `dist\\VideoScrive-Setup-0.2.0.exe` (with the .wvs icon, docs and native recorder).
- **Problem → solution promo done:** `..\\target\\videoscrive-demo\\VideoScrive problem solved 1080p60.mp4` (1:19, 1080p60, -13.7 LUFS) and the editable `VideoScrive problem solved.wvs`.
  - **Structure:** a hook, then 6 red "PROBLEM 0N" cards (repetitive edits; flat, stuttering recordings; private details; shaky shots; AI token cost; effects locked in one app), each followed by real VideoScrive footage solving it with a green "SOLUTION" label: AI and voice editing, the native 4K recorder window plus smooth playback, mark-and-mosaic, the stabilization split, the 75% Lean-mode counter, live previews plus the pack manager. Finale: "Problem solved."
  - **Sound:** Gemini Puck voice, 14 lines; Tech Pulse music; glitch hits and chimes.
  - **Scene sources:** scratchpad `ps\\*`; also stored in the .wvs.
- **Next ideas:** try a real recording by hand (editor hidden, area overlay, control bar, global keys); packaged-app test of this build.

**Screen recorder: done (2026-12-25).** Plan and design: `docs/SCREEN-RECORDER-PLAN.md`; how it works: `docs/OVERVIEW.md` ("The screen recorder").
- **Files:**
  - `src/main/feat-recorder.js`: sources with the desktop layout, loopback sound, area overlay, control bar with content protection, global shortcuts, hiding the editor.
  - `src/renderer/feat-recorder.js`: recorder window (F10, Tools, Screen recorder…), capture, pause, keyboard zoom, placing, smart zoom / follow, MCP tools, self tests.
  - `src/renderer/rec-area.*` and `rec-bar.*`.
  - `src/core/autozoom.js`: `planZoom`, `planFollow`, `pickPerson`.
  - `src/core/screens.js`: `layoutOf`, `placeIn`, `cropTo`.
  - `src/main/feat-cursor.js`: 60 samples a second, `{ bounds }` for all screens or an area, pause, `cursor:now`.
- **MCP tools:** `list_screens`, `start_screen_recording` (permission dialog; `needsChoice` with several screens), `stop_screen_recording`, `pause_screen_recording`, `zoom_recording`, `recording_status`, `auto_zoom`, `follow_subject` (cursor / person / marked), `polish_recording`. The skill was updated and reinstalled.
- **Bugs found and fixed while testing real capture:**
  - Windows sends no frames while the screen is still. The capture is drawn on a steady canvas, sized from the first frame (the track settings report the 8K maximum).
  - The first recording after start-up lost its start while Chromium's encoder woke up, so `warmEncoder()` now runs first.
  - An `opus` codec request without a sound track wrote nothing.
  - H.264 recordings are saved as `.mkv` (WebM refuses H.264).
  - Library previews redrawing on your footage stalled editing, so preview drawing now has a 6 ms per-frame budget (edit among 300 clips: 48 ms).
- **Tests:** unit 169 pass; app self tests 102 pass / 0 fail (twice in a row before the last fix, then once more).
- **Not tested by hand:** recording with the editor hidden (minimized), the area overlay drag, the control bar look, and global shortcuts. All of these are skipped or impossible in the hidden self-test window. The user should try one real recording.
- **Installer rebuilt (2026-12-25):** `dist\\VideoScrive-Setup-0.2.0.exe` (version 0.2.0) with the screen recorder; packaged-app self tests 102 pass / 0 fail. The user said to treat testing as done for now and to fix any bugs found later.
- **Cinematic intro done:** `..\\target\\videoscrive-demo\\VideoScrive cinematic intro 1080p60.mp4` (54 s, 1080p60, -12.8 LUFS) and editable `VideoScrive cinematic intro.wvs`.
  - **Picture:** a cold open with drifting dust and an anamorphic flare ("Every story begins with a single frame"); a fast letterboxed montage of VideoScrive editing the movie (teal/amber grade, slow push on each shot, film grain, vignette, flash cuts); the kinetic slam "EDIT. SPEAK. DIRECT."; feature titles (AI, screen recording, hide, motion graphics, 8K); full-screen trailer shots; a finale where light streaks converge into the logo, the name, the tagline and "Made with love by sabbirsam".
  - **Sound:** Gemini voice "Algenib" (deep trailer voice, 6 lines), "Cinematic Rise" music, impacts, risers and whooshes.
  - **Scene sources:** scratchpad `cine\\*.html/css/js`; also stored in the .wvs.
- **Next ideas:** try one real recording by hand (editor hidden, area overlay, control bar, global keys); faster 4K export; remaining FILMORA-MATCH rows.

**Latest (2026-12-24 night):**
- **Demo done:** `..\target\videoscrive-demo\VideoScrive promo v3 1080p60.mp4` (2:10.9, 1080p60, -16.4 LUFS) + editable `VideoScrive promo v3.wvs`. Launch-style intro, movie footage (`Avengers Doomsday.mp4`, the user's file) edited in VideoScrive, gentle zooms only on the AI blur and voice title.
- **Hide area styles:** `censor_area` gains `frosted` (white blur) and `erase` (fills from the pixels around the box so text on a plain background disappears); dialog + AI docs updated; self test "hide area: erase…".
- **Library previews on your own footage:** effects, filters and transitions are drawn on the selected clip (else the first picture/video), with "On my video / On sample" in the library bar; self test "library previews…". (Gemini free tier has no image quota, so no generated sample photos.)
- **Effect packs (.vspack):** `src/main/zip.js`, `src/main/feat-packs.js`, `src/renderer/feat-packs.js`; content kinds effects/filters/titles/scenes/stickers(pictures) besides transitions, LUTs, fonts, sounds, music, Lottie; File, Import/Export effect pack…, Effect packs…; Tools, Save clip colour as a filter…; MCP tools import_pack, export_pack, list_packs, create_effect, create_filter, create_title_style, save_scene_template; free asset zips without pack.json are sorted by file type; tool name lists refresh live (`EFFECT_IDS`, `LOOK_IDS`, `TITLE_IDS` in commands.js). Example `docs/examples/VideoScrive-Starter-Pack.vspack`. Guide `docs/EFFECT-PACKS.md`; overview `docs/OVERVIEW.md`. Installer now ships `docs\`.
- **Not done, on purpose:** importing Filmora/Wondershare effect packs (proprietary, licensed for Filmora only; the user's copy is a "TeamOS" release). Explained to the user; offered render-in-Filmora-then-import, open-format packs, or recreating looks with AI.
- **Tests:** unit 161 pass (+packs), app self tests 99 pass / 0 fail (before the free-asset sorting change, which has unit tests). Installer rebuilt: `dist\\VideoScrive-Setup-0.2.0.exe` (241 MB, version 0.2.0, ships docs + starter pack); packaged app self tests 99 pass / 0 fail.
- **Next ideas (not started):** WebCodecs export for faster 4K; the remaining "No" rows in `docs/FILMORA-MATCH.md`.

**Stopped at a stable point: 2026-12-24, late afternoon, version 0.2.0.** Unit tests 156 pass; every source file passes `node --check`. The last full app self test (92 pass, 0 fail) ran before the newest pieces below; each new piece passed its own self test. The installer in `dist\` (0.2.0) is from before this round, so it must be rebuilt.

### What the user asked in this round (all of it)
1. AI tab with the AI prompt, MCP on/off + setup guides for any AI app, and a Skill view (copy install prompt). **Done.**
2. A VideoScrive skill so any AI agent (Claude, others) can make whole videos from scratch: HyperFrames-style GSAP motion scenes, voiceover with any voice tool (Gemini Puck default, ElevenLabs, Chatterbox, commands), presenter picture-in-picture, captions, music, export and an editable .wvs. Installed globally. **Done.**
3. Low AI token use (Lean mode, run_batch, contact_sheet, short get_project, scene templates). **Done.**
4. Filmora-style timeline zoom (drag the ruler with a ↔ cursor, zoom bar, buttons). **Done.**
5. Full-screen preview controls (play/pause, skip, step, progress, time, X). **Done.**
6. **A demo video about VideoScrive made from scratch over MCP**, showing real editor footage (not text cards): motion graphics, keyframes, zoom, MCP editing, the in-app AI editing, mark an area and ask the AI to blur it, voice command, stabilization, voice clean-up, the AI tab, export; Gemini Puck voice. **In progress (see below).**
7. Then: full test, rebuild the installer.

### Demo: where it stands
- Project with the voice: `..\target\videoscrive-demo\VideoScrive promo.wvs` (1920x1080, 60 fps). Its picture is the first version (animated cards + app screenshots in window frames); the voice track (track `t6`) is already the **Gemini Puck** voice, 9 lines (clips c75-c91, starts 1.2, 7.217, 13.733, 20.267, 28.667, 34.917, 42.233, 47.617, 54.933). First version exported: `VideoScrive promo 1080p60.mp4` (Windows voice; outdated).
- Workspace project: `..\target\videoscrive-demo\Demo workspace.wvs`.
- **Real editor recordings made over MCP** (`record_editor` + `ui_show`), copied to `..\target\videoscrive-demo\recordings\`:
  - `seg-A-timeline-*.mp4` (15.9 s): effects library, vignette added, transitions library, Cross Zoom added, Animation tab, keyframed zoom, timeline zoom in/out, playback.
  - `seg-B-motion-*.mp4` (18.8 s): a lower-third motion scene added over MCP (render progress), then playing over the footage.
  - `seg-C-mark-ai-*.mp4` (73 s, trim the waiting): an area marked on the email, the in-app Gemini AI asked "Hide the marked email with a blue mosaic until the end of this clip", it ran Censor area + View frame and covered the email; playback.
  - `seg-D-voice-*.mp4` (72.6 s, trim the waiting): voice command heard through the fake microphone ("Add a big title that says Hello VideoScrive, and make it pop in"); Whisper wrote "Video Scribe"; the AI added the title with a pop-in; playback.
  - `seg-E-stabilize-*.mp4` (23 s): shaky clip playing, `stabilize_clip` (tripod, fill edges), the steady result playing.
- Recorded too (2026-12-24 evening): `seg-F-audio-*` (11.2 s: Audio tab, Voice clarity EQ preset, Denoise tab with noise/echo/voice clean-up, Reverb tab, playback), `seg-G-aitab-*` (9.9 s: Chat, Prompt, MCP, Skill views), `seg-H-export-*` (12.4 s: File menu, Export window, full-screen preview with controls, playback). `record_editor` now writes frames by real time (a slow moment repeats the picture instead of shortening the video); `ui_show` can `open` the Export or AI settings window. All 8 recordings are in `..\target\videoscrive-demo\recordings\`. Next: assemble demo v2 in a new project `VideoScrive promo v2`.
- **About window (done 2026-12-24 evening):** Help, About VideoScrive and a "Made with ♥ by sabbirsam" link on the start screen; links to https://github.com/sabbirsam and https://github.com/sabbirsam/VideoScrive (open in the browser). `src/renderer/feat-about.js` with a self test; `package.json` author sabbirsam + homepage/repository (version still 0.2.0). Recorded as `seg-I-about-*`.
- **Demo v3 (user change, 2026-12-24 night):** the editor footage must show a movie clip, not a screen recording: `..\target\Avengers Doomsday.mp4` (the user's file). Zooms only where needed, small (about 1.25x) and smooth. New intro in the style of a product launch film (user's example: Apple "Introducing Apple Creator Studio"; original design, no Apple assets): custom scene in scratchpad `intro\scene.html/css/js` (words "Edit by hand." / "By voice." / "With AI.", the editor rising in 3D, logo + name + "The video editor that listens."), vars `shot` (a frame of the editor) and `logo`.
  - Workspace `..\target\videoscrive-demo\Movie workspace.wvs`: c8 Thor lightning (trailer 95.4 s), c9 two people (64.5 s), c10 Cyclops (141 s), c11 title card (164.6 s, Marvel Studios badge is blurred in the AI demo), c12 `assets\shaky-movie.mp4` (Thor shot 110.2 s with shake added by ffmpeg).
  - Voice commands: `app.js` `fixNames` turns "Video Scribe"/"videoscribe" into "VideoScrive" before the AI reads it.
  - Recorded `mv-A` ... `mv-I` (in `..\target\videoscrive-demo\recordings-movie\`, plus `intro-shot.png`, `shaky-movie.mp4`, `stabilized-movie.mp4`). Gemini gave 503 "high demand" once; the blur, voice, AI tab, export and About segments were re-recorded after a restart so no error shows in the chat.
  - Fixes found: `agent.js` `PSEUDO_CALL` (a model writing "call:default_api:view_frame{...}" as text is asked again instead of showing it); `main/feat-demo.js` restores a minimized window before recording (a minimized window reads 0 x 0) and minimizes it again at stop.
  - **Promo v3 built and saved:** `..\target\videoscrive-demo\VideoScrive promo v3.wvs` (130.9 s): launch-style intro 0-12.3, timeline 12.3, motion 27.3, AI blur 35.3, voice 53.3, split-screen stabilization 70.7, audio 76, AI tab 88.5, 75% counter 99.85, export 107.3, About 120.2, end card 124.9. Zooms only on the AI blur result (c51) and the voice title (c53), 1.25x with 1.4 s eases. Exporting `VideoScrive promo v3 1080p60.mp4`. Next: check the export, full tests, installer.
- **Demo v2 assembly in progress:** new project "VideoScrive promo v2" (1920x1080, 60 fps, not saved yet; save to `..\target\videoscrive-demo\VideoScrive promo v2.wvs`). Done: 14 Gemini Puck lines (track t5, cached), recordings on V1 with trims, split-screen stabilization (shaky left c53, stabilized right c58), the real voice-command audio at 47.2 s, keyframed zooms on the AI blur, voice title, audio tab, AI tab, export and About clips. Rendering: logo reveal 0-6.4, stat counter 95.3-102.8 (75% fewer tokens), end card 119.9-125.9, lower-third labels, wipe transitions. Still to do: copy the wipe to each cut, Before/After labels, music + whooshes, contact sheet check, save, export 1080p60.
- Then: full test (`node tests/locked.mjs`), `npm run release` (version stays 0.2.0), packaged-app test (`node tests/locked.mjs dist/win-unpacked/VideoScrive.exe`).

### How to restart the demo work
- Start VideoScrive for the demo with the fake microphone (only needed for voice-command shots): `electron . --fake-mic="J:/Software/Filmora/Wondershare Filmora v15.1.2.17051+Crack (x64) (1)/target/videoscrive-demo/assets/voice-command.wav"` from the VideoScrive folder (Node 24 on PATH). Otherwise any start works; MCP is on (Lean mode).
- Drive it over MCP with a small client that starts `src/main/mcp-bridge.cjs %APPDATA%\VideoScrive\mcp.json` with `ELECTRON_RUN_AS_NODE=1` (the same way Claude Desktop does). The one used today was a scratch script `mcp-call.mjs` (calls a JSON list of `[tool, args]`).
- The in-app AI uses Gemini: `settings.json` `active: gemini`, model `gemini-3.5-flash` (`gemini-2.5-flash` is retired for new users). Gemini keys: 7, imported with `--import-keys=gemini:<file>` from `video-and-doc\API-keys\keys.txt` (encrypted in settings, never printed). The Gemini TTS voice uses the same keys.
- The VideoScrive skill is installed at `~/.claude/skills/videoscrive` and `~/.agents/skills/videoscrive` (source: `src/skill/videoscrive`). If SKILL.md changes, copy it to both again.

### Older open items
- Real ElevenLabs / Chatterbox voices not tried (no keys/servers).
- Faster 4K export (about 17 fps; idea: WebCodecs `VideoEncoder`).
- The "No" rows in `docs/FILMORA-MATCH.md`.

## Enhancement round (2026-12-24)

Plan: `..\Filmora-Study\VideoScrive-enhancement.md`. Nothing comes from Filmora: all content is free (MIT, BSD, OFL) or made by us.

| Piece | Files | Status |
|---|---|---|
| Content packs: `content\` folder next to `src`, `%APPDATA%\VideoScrive\content`, and `resources\content` in the installed app. Scanned once, files allowed for `wvs://` | `src/main/content.js`, `main.js` (`content:list`, `content:open`), `src/renderer/content.js` | done: self test "content packs load" |
| 497 gl-transitions (MIT) wrapped without editing: their settings become fixed values, their y-up coordinates are turned to ours. Each is compiled once per PC; failures are hidden and remembered in localStorage (2 of 499 fail) | `src/core/effects.js` (`addTransitions`, `glBody`, `transitionUniforms`) | done: self tests check all compile, 496/497 start on the old clip, 497/497 end on the new one, and the picture is not upside down |
| Fonts: 19 Google font families (OFL), including Bangla, loaded with FontFace and added to the font list | `src/renderer/content.js` | done: self test draws Bangers and Press Start 2P |
| LUT library: 17 of our own LUTs under Filters, "LUTs"; `apply_lut` tool | `library.js`, `previews.js`, `tools.js` | done: self test |
| Reverb rooms: 12 of our own impulse responses; FFmpeg `afir` in both the preview sound file and the export mix; Audio tab "Reverb"; `set_reverb` tool; a room must be inside a content folder | `src/core/audio.js` (`reverbGraph`), `media.js`, `player.js`, `properties.js` | done: self test renders a mix with reverb |
| Sound effects (24) and music loops (6) made by our generator; Audio tab "Sound effects" and "Music" (click to listen); `add_sound` tool | `library.js`, `tools.js`, `..\Filmora-Study\tools\download_all.py` | done: self test |
| Auto reframe (9:16, 1:1, 4:5, 16:9, 4:3, 21:9): MediaPipe face centres, smoothed, written as x (and optionally y) keyframes; Tools menu | `ml.js` (`faceCenters`), `tools.js` (`auto_reframe`, `reframePath`), `actions.js` | done on a clip without faces and on the path maths; not yet tried on a real talking-head video |
| Batch export: several formats and sizes in one go; File menu "Export several versions" | `tools.js` (`export_batch`), `actions.js` | done: self test exports a GIF and an MP3 |
| 12 per-letter text animations, 41 text styles using the new fonts | `model.js`, `draw.js`, `library.js`, `tests/unit/titles.test.js` | partly: unit tests with a fake canvas, and the full self test still passes; not looked at in the app yet. Joined-up script fonts may show small breaks between letters |
| 44 new effects: Film, Overlay (new groups), Stylize, Light, Color, Distort, Particles, Frame | `src/core/effects.js` | partly: all compile; each checked once on a still picture |
| 32 more templates (40 in all): openers, lower thirds, social, endings, info, overlays | `templates.js`, `tests/unit/templates.test.js` | partly: unit tests run every template; thumbnails checked by eye in a browser |
| MCP: new tools `list_content`, `apply_lut`, `set_reverb`, `add_sound`, `auto_reframe`, `export_batch`, `censor_area`; `update_effect` takes `keys`; `set_transition` takes any of the 533 ids. 98 tools in all | `tools.js`, `commands.js` | done through the self tests, which call the same tools |
| Hide a marked area (user request 2026-12-24): blur, mosaic, coloured mosaic (for example blue) or solid box, round or square, for a time range ("first three minutes") or to the end, optionally following the subject until it leaves the picture. Menu: Tools and AI, "Hide marked area"; tool `censor_area` for the AI and MCP. Builds an adjustment clip with the new `censor` effect | `tools.js` (`censor_area`, `censorKeys`, `trackBox` shared with `track_subject`), `actions.js`, `effects.js` (`censor`) | done: self test checks a blue mosaic inside the box, nothing outside, nothing after the time range, and a solid box following a moving square (45 keyframes) |
| Animated effect settings: `update_effect` takes `keys` (setting to [{ t, v }]); the engine reads them every frame. Used by the following censor box | `commands.js`, `engine.js` (`keyed`) | done: unit tests, including splitting a clip, which cuts effect keyframes at the same place |
| Feature modules: each new feature lives in `src/renderer/feat-*.js` (+ `src/main/feat-*.js`) and registers its tools, menu actions and self tests through `src/renderer/features.js` / `src/main/features.js`. `node tests/locked.mjs "--only=..."` runs self tests one at a time when several people or agents share the PC | `features.js`, `tests/locked.mjs` | done |
| Animated Lottie stickers: drawn once to a see-through VP9 video (cached), "Animated" in the Stickers tab, drag or double-click; 6 of our own stickers in `content\lottie\our-stickers`; `add_sticker` | `feat-lottie.js` (renderer and main), `src/vendor/lottie` (lottie-web light canvas, MIT) | done: self tests. Lottie expressions are not run |
| Cursor effects for screen recordings: recordings save `<file>.cursor.json` (positions; mouse buttons through a small PowerShell helper); `cursor_effects` makes a highlight, click rings, spotlight and a zoom that follows the pointer | `feat-cursor.js` (both), `app.js` `record()` | partly: self tests with made-up and real recorded paths; real clicks and alignment on a real recording not checked by eye; more than one monitor untested |
| Multicam: 2–6 angles synced by sound (FFT cross-correlation), each on its own track, sound from one angle; `create_multicam`, `multicam_switch`, `multicam_auto` (loudest angle or take turns); Tools, "Multicam…" window with angle buttons and keys 1–6 | `src/core/multicam.js`, `feat-multicam.js` (both) | done: self tests (offset 1.5 s found exactly, switching checked by picture colour). No drift correction; sound follows one angle |
| 10-band EQ with 14 presets, same filter in preview and export; `set_eq`. Choose one of several sound tracks in a file (`audioStream`), in export and preview | `audio.js`, `commands.js`, `media.js`, `player.js`, `properties.js`, `feat-audio-tests.js` | done: self tests (125 Hz boost ×3.98 in preview and export; 440/880 Hz tracks). Mono files play about 3 dB louder in the preview than in the export (older difference). Analysis tools still read the first sound track |
| Edit by text (strike words, Tools and AI menus), `edit_by_text`, `remove_fillers` | `feat-textedit.js` | done: self test on real speech ("everyone" cut, 0.87 s). Word times are estimated within each Whisper sentence |
| Long video to a Short: densest speech window of whole sentences, cut, auto reframe, captions; `make_short` | `feat-shorts.js` | done: self test |
| Animated bar charts `add_chart`; `fit_music` (loop with crossfades or trim with fade); `add_background_music` by mood, fitted and ducked under speech | `feat-extras.js` (both) | done: self test |
| Auto-update from a team folder or https address: `latest.json` + installer, SHA-256 checked before install, quiet check after start; Help, "Check for updates"; `npm run release` builds and writes `dist\latest.json` | `feat-update.js` (both), `tools/make-latest.mjs` | done: self test with a pretend installer (wrong checksum refused, older version not offered). Not tried with a real installer yet |
| Crash dumps kept on this PC, never uploaded | `main.js` (`crashReporter`) | done (not tested by crashing) |
| Feature-by-feature comparison with Filmora | `docs/FILMORA-MATCH.md` | done |
| Sizes and frame rates: new projects and project settings offer 720p to 8K (7680x4320), vertical 4K, square, 4:5, 21:9, and 24 to 120 fps. Export: up to 8K and 120 fps, plus "Made for" presets (YouTube 1080p/4K/8K, Shorts, TikTok, Reels, Instagram feed and square, Facebook, X, Vimeo 4K, WhatsApp) that offer auto reframe when the shape differs; `export_video` takes `madeFor`. NVIDIA H.264 cannot go above 4096 px, so 8K H.264 uses the processor with less encoder memory. Screen recording up to 7680x4320 and 120 fps (what the screen gives); camera asks for 4K 60 | `app.js`, `properties.js`, `tools.js` (`MADE_FOR`), `media.js` | done: self test exports 8K (7680x4320), 120 fps and a Shorts preset. 8K recording needs an 8K screen |
| Filmora-style clip right-click menu: cut/copy/paste, split and trims, delete, AI suggestions, rough cut, attributes, crop and zoom, crop to fit, rotate, speed, reverse, adjust audio, detach audio (Ctrl+Alt+D), AI vocal remover (detaches first on a video clip), speech to text, AI translation, audio gain, audio track (choose a sound track), mute, compound, replace, disable, export selected, AI color match, color space (shows what was read from the file; export is always Rec. 709), colour, video tools | `actions.js` | done: self test checks the items, their order and that detach works |
| "Separate audio when adding videos" (Edit menu): videos added from the library or by drag and drop get their sound on its own audio track, linked to the picture, in one undo step. Off by default | `app.js` (`addMedia`, `addLinked`), `library.js`, `timeline.js` | done: self test |
| Match the project to the first video: when the first video differs in size or frame rate, asks "Match" or "Keep" with "Don't ask again" | `app.js` (`askMatch`) | done: self test (choice remembered) |
| New start screen like Filmora's layout (our own look): left menu (create, open, recover, AI settings, MCP, updates), shape and frame rate pickers, big Create project button, 8 quick tools (screen recorder, chart, Short, edit by text, auto reframe, AI enhance, multicam, AI editor), local projects with pictures saved at each save and a search box | `app.js` (`home`), `style.css`, `ui.js` icons | done: self test. Projects saved before this have no picture until saved again |
| On-device AI with transformers.js (Apache-2.0, in `src/vendor/transformers`): `depth_blur` (Depth-Anything V2 small), `cut_out_object` (SlimSAM; click or box, follows the object), `remove_background_hq` (BiRefNet lite or U²-Net), `upscale` 2x (Swin2SR), `list_ai_models`, `download_ai_model`. Models download on first use into `%APPDATA%\VideoScrive\models\hf` (40–224 MB each), shown before download. `generate_image` with the user's OpenAI, Gemini or xAI key | `feat-ai.js` (both), `ml.js` (`rebuildFrames`), `tests/unit/ai-models.test.js` | done: self tests ran every local model for real on this PC (WebGPU and processor). BiRefNet fails on this graphics card ("17 > 16 storage buffers") and runs out of memory on the processor, so U²-Net is used here. SAM is slow (4–7 s a frame). Picture generation only tested for its missing-key message. No video generation |
| Stabilization (vid.stab, two passes): smoothness, edges (zoom in, fill from nearby frames, black) and tripod mode, in the Video panel and `stabilize_clip` | `media.js`, `tools.js`, `properties.js` | done: self test on a shaky clip, shake 20.5 px → 2.7 px |
| Logo: our own round badge with a lens ring (video), play button and AI sparkle. `src/renderer/logo.svg` (menu bar, start screen, page icon), `logo.png` (window and taskbar), `build/icon.png` and `build/icon.ico` (app and installer). The user did not want Electron's default atom icon, which belongs to Electron, so it is not used | `logo.svg`, `logo.png`, `build/icon.*`, `main.js` (window icon, app id), `package.json` (nsis icons) | done |
| Reduce echo (`sound.dereverb` 0..1): evens out speech, lowers the room tail between words with a downward expander, trims boomy low mids, lifts presence. Audio tab, Denoise, "Reduce echo". It reduces echo; it is not a neural de-reverb | `core/audio.js`, `commands.js`, `properties.js` | done: used on the user's recording (speech −37 → −17 LUFS). Judged by levels, not yet by the user's ears |
| Real MCP run (2026-12-24): the user's 5-minute recording edited only through the MCP bridge: 60 fps project, noise + echo + voice clean-up, 97 subtitles (names corrected with set_text), opening title, 7 chapter tags, end card, export 1080p60 in 4.5 minutes. Result: `..\target\Rankmira demo - clean voice + subtitles 60fps.mp4`, project `Documents\VideoScrive\Screen recording - clean voice.wvs` | MCP tools | done |
| Bugs found in that run and fixed: (1) a project opened over MCP right after start-up was covered by the start screen when it finished loading; (2) the player flashed black when a video frame was not ready (seeking under load, for example during an export): the engine now keeps the clip's last picture, and small drift is caught up by playback speed instead of seeking; (3) get_project now shows denoise and voiceEnhance | `app.js` (`home`, `load`), `engine.js`, `player.js`, `tools.js` | done: self test for the held frame; playback tests pass |
| AI tab with four views: Chat, Prompt (the AI's built-in instructions, read only, plus the user's standing instructions saved on this PC and added to every request), MCP (on/off, Lean mode, copy-ready setup for Claude Desktop, Claude Code, Cursor, VS Code, Codex CLI, Gemini CLI and any other app, next steps, token tips), Skill (install on this PC, open folder, copy install prompt for any AI app, example request) | `app.js` (`aiPane`, `aiPrompt`, `aiMcp`, `aiSkill`), `agent.js` (`SYSTEM` exported, `aiExtra`), `style.css` | done: self test opens each view |
| VideoScrive skill for AI agents: `src/skill/videoscrive/SKILL.md` (connect, save tokens, plan, voice first, motion scenes, recordings + presenter, text/captions/music, checks, deliver). Installed by the Skill tab into `~/.claude/skills/videoscrive` and `~/.agents/skills/videoscrive`; any agent can fetch it over MCP with `get_videoscrive_skill` | `src/skill/**`, `feat-skill.js` (both) | done: self test reads it |
| `picture_in_picture`: presenter clip in a corner as a circle, rounded or plain box, with shadow | `feat-skill.js` | done: self test checks place and roundness |
| Fewer AI tokens: MCP Lean mode (on by default: 27 tools listed instead of 122, with `find_tools` and `call_tool` reaching the rest), `run_batch` (up to 300 calls, one Undo step, short results), `contact_sheet` (up to 16 frames in one picture), `get_project` brief / from / to / types, `view_frame` size (default 768) | `main/mcp.js`, `main.js` (`mcp:lean`, `mcpLean`), `feat-lean.js`, `tools.js` | done: self tests |
| Voiceover with any voice tool: `generate_voiceover` (one call for all lines, returns each line's times, one Undo step, cached) and `list_voice_providers`. Providers by name: `gemini` (default, voice Puck; Achird and 28 more; keys from AI settings, rotate on limits), `elevenlabs` (keys in Voice settings, cloned voices by name), `openai:<name>` (OpenAI-compatible servers: Chatterbox, Kokoro, OpenAI; presets), `command:<name>` (programs only the user adds, run without a shell), `windows`. AI menu, "Voice settings" and "Make a voiceover" | `feat-voice.js` (both), `tests/unit/voice.test.js` | done: self tests with fake servers and an FFmpeg "program"; no real paid API called. Voice keys are not sent to the page (`publicSettings` hides `voice`) |
| Timeline zoom like Filmora: −, + and Fit buttons always in the timeline corner; Ctrl or Alt + wheel; Alt + drag on the ruler; a zoom bar under the tracks (drag the middle to scroll, drag an end to zoom); zoom from 0.5 to 1440 px a second (single frames); toolbar slider kept in step | `timeline.js`, `app.js`, `style.css` | done: self test |
| Motion scenes (helper-built): `add_motion_scene` (template + vars, or html/css/js), `update_motion_scene`, `get_motion_scene`, `motion_scene_templates` (10 templates); off-screen renderer with no network; source stored on the media in the .wvs; Tools menu "New / Edit motion scene"; `docs/MOTION-SCENES.md` | `feat-scenes.js` (both), `src/vendor/gsap` | done: self tests |
| Fixes found while making the demo: `kinetic_words` text always fits; `device_frame` no longer paints over the recording under it (self test); an unedited template scene takes the current template code when updated | `feat-scenes.js`, `feat-uitests.js` | done |
| Full-screen preview controls: play/pause, ±5 s, frame step, progress bar, time, close (X), Esc, Space/arrows, auto-hide | `app.js` (`fullControls`), `style.css` | done: self test |
| `record_editor` (records VideoScrive's own window at a steady fps, sets the window to 16:9, imports the video) and `ui_show` (tabs, AI views, select, seek, play, timeline zoom, marks, menus, full screen, `ask` the in-app AI, `talk` a voice command; returns the AI chat lines) | `feat-demo.js` (both) | done: self test; used for the demo recordings |
| Start flags: `--fake-mic=<wav>` (a recorded voice as the microphone, for voice-command demos) and `--import-keys=<provider>:<file>` (encrypts keys from a file into settings and quits; prints only the count) | `main.js` | done: both used today |
| Installer ships transitions, LUTs, rooms, fonts, sounds, music and our stickers (not the AI models or reference shaders) | `package.json` `extraResources` | done: built as 0.2.0; packaged app passes the full self test |

Refresh or add content: `python ..\Filmora-Study\tools\download_all.py --out content --skip-ids demucs` (see the enhancement plan, section 5).

## How to run

- Project folder: `VideoScrive`, inside the Filmora download folder. It is being prepared for a public GitHub repository: `README.md`, `.gitignore` and `.gitattributes` (Git LFS) are ready, nothing is committed yet. License: GPL v3 or later. The projects in `content/` are plain copies; `content/VERSIONS.md` has their sources and commits. From source the app uses `build/bin/ffmpeg.exe`.
- Use Node 24; the system Node 18 is too old. PowerShell: `$env:PATH = "C:\Tools\RE\node24;$env:PATH"`. Git Bash: `export PATH="/c/Tools/RE/node24:$PATH"`.
- `src/vendor/transformers/transformers.min.js` is not in git (GitHub push protection mistakes a model name in it for an API key). `npm install` copies it from `node_modules` with `tools/copy-vendor.mjs` (2026-12-30).
- `npm start` opens the app. `npm test` runs unit tests. `npm run dist` builds the installer in about 2 minutes.
- `npm run test:app` tests the real app in three windows at once, in about 1 minute. For one test: `node tests/app.mjs "--only=part of its name"`. For the packaged app: `node tests/app.mjs dist/win-unpacked/VideoScrive.exe`.
- Results and pictures go to `%TEMP%\wvs-selftest-1`, `-2` and `-3`. The windows are shown on purpose, because a hidden window does not paint.
- The speech tests need `ggml-base.bin` in `%TEMP%\wvs-selftest\models`. It is there now. Without it, they are skipped.
- The tests use a fake microphone and a fake camera fed from `tests/fixtures`, never the user's own. The screen recording test does record the real screen for about 3 seconds, into the temp folder.
- The stock media test needs the internet. It passes with the note "NOT TESTED" when the site does not answer.

## Last test run (2026-12-24, full feature round, version 0.2.0)

- Unit tests: 142 pass, 0 fail.
- Self test from source (`node tests/locked.mjs`): 78 pass, 0 fail, 139 seconds.
- Packaged app (`node tests/locked.mjs dist/win-unpacked/VideoScrive.exe`): 78 pass, 0 fail, 162 seconds.
- Installer: `dist\VideoScrive-Setup-0.2.0.exe` (241 MB, unsigned) and `dist\latest.json`, built with `npm run release`. It ships 92 MB of content packs; AI models download on first use. The installer itself has not been run on this PC yet (ask the user first).

## Earlier test run (2026-12-24, enhancement round)

- Unit tests: 122 pass, 0 fail.
- Self test from source (`npm run test:app`): 49 pass, 0 fail, 97 seconds. The runner's limit was raised from 110 to 180 seconds, because the first full run hit 110 while part 3 alone took 38 seconds.
- Not yet: packaged app and installer with the content packs; a real talking-head video for auto reframe; looking at the new text animations, effects and templates in motion.

## Earlier test run (2026-12-24)

- Unit tests: 33 pass, 0 fail.
- Self test from source: 43 pass, 0 fail. This was before the change that divides speech at pauses, which is covered by the unit tests, the packaged run and a real 4 minute voice.
- Packaged app (`dist\win-unpacked\VideoScrive.exe`), full run twice: one different test failed each time. First screen recording ("Nothing was recorded"), then the 4K playback test (picture and clock apart after a jump). Each passed when run alone (3 of 3, and 1 of 1). Most likely the three test windows compete for the graphics card, but that is not proven. Look here first if the user sees an empty recording or late picture.

## Status

**done** = proven by a test. **partly** = some of it is proven.

| Piece | Files | Status |
|---|---|---|
| Project model, undo, editing commands | `src/core/model.js`, `commands.js` | done |
| 113 effects (68 + 44 new + Hide Area) and 533 transitions (36 own + 497 imported) | `src/core/effects.js` | partly: all compile and run in the self test; the 44 new effects were looked at once on a still picture; the look of each has not been reviewed one by one in motion |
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

- Version stays 0.2.0 (the user's decision, 2026-12-24). Do not change it unless the user asks. Because of this, auto-update only offers a build whose latest.json has a higher version number.

- Use only code, artwork and media whose license allows it.
- Buttons, menus, voice and AI share the same commands. Pure edits go in `commands.js`, file or analysis tools in `tools.js`, and menu actions and shortcuts in `actions.js`.
- Speech to text always uses the CPU (`use_gpu=false`). The GPU mode of this FFmpeg build crashed on this PC.
- Keys take turns between requests, not inside one, because Claude's thinking data is tied to the key that made it.
- API keys are encrypted with Windows and never reach the page.
- If the app is ever made public: the name is very close to an existing product, VideoScribe, and the bundled FFmpeg is a GPL build.
