# Screen recorder: plan

Goal: VideoScrive is a full screen recorder as well as an editor. It can record:
- any screen
- all screens at once
- a window
- an area you draw

It also records the mouse, clicks and keyboard zooms. The recording drops straight onto the timeline you are editing, and the editor can zoom and follow the cursor, or follow a person you mark, by itself. An AI can do all of this over MCP, for example while it drives a browser with Playwright.

Ideas only were taken from **openscreen** (MIT: auto zoom that follows the cursor, cursor smoothing, click effects, webcam as a separate file, backgrounds) and **OpenShot** (GPL: full screen, window and region modes; mic, screen and webcam as separate synced clips). No code is copied.

## What exists today

| Have | Missing |
|---|---|
| Record one screen or one window (`desktopCapturer` picker, up to 8K / 120 fps, VP8 WebM) | Area recording, recording several screens at once, "all screens" |
| Microphone, webcam picture-in-picture ("Studio") | System sound (what the PC plays), pause, countdown |
| Cursor positions (30/s) and left/right clicks, saved next to the file (`.cursor.json`) | Shortcuts that work while another app is in front, zoom-by-keyboard during recording |
| `cursor_effects`: highlight, spotlight, click rings, zoom that follows the cursor (always on, or around every click) | "Zoom only where needed", smooth eases, a mini control bar while recording |
| `track_subject` (follow a marked box), `auto_reframe` (average of all faces) | Follow **one** chosen person, follow the cursor without zooming all the time |
| | MCP tools to list screens and start or stop recordings, with permission asked |

## Design

### 1. Sources (recorder window)

**Pick a source** (`Media, Record, Screen…`; Home, Screen recorder; `F10`):
- **A screen:** each connected display, with its name, size and a live thumbnail. The primary display is marked.
- **All screens:** every display is recorded at the same time, each as its own file (full quality, no stitching loss). In the editor they land as:
  - **Side by side** (default): one clip per screen on its own track, arranged like the real desktop layout and scaled to fit; or
  - **Separate tracks** at full size, so you can cut between screens like a multicam.
- **A window:** any open window, by thumbnail and title.
- **An area:** a see-through overlay covers the chosen screen and you drag a box (aspect presets: free, 16:9, 9:16, 1:1, 4:3). The whole screen is recorded, and the area is applied as a crop on the clip. Nothing is thrown away, so the crop can be changed later.

**Sound:** the microphone (pick the device), plus **system sound**. Windows loopback goes through `setDisplayMediaRequestHandler` with `audio: 'loopback'`, saved as its own track. The camera is optional, as its own file, placed as picture-in-picture.

**Options:**
- frame rate (24 / 30 / 60 / 120)
- quality (Good / High / Lossless-like)
- 3-2-1 countdown
- hide VideoScrive while recording
- show clicks in the recording
- record the cursor (on by default)

**Encoding:** H.264 in MediaRecorder when Chromium supports it (lighter on the CPU), else VP8/VP9. The file is then remuxed with ffmpeg so it seeks properly.

### 2. While recording

- **Mini control bar:** a small always-on-top window showing the timer, Pause/Resume, Stop, Zoom +/− and a mic level meter. It can be dragged and is never in the recording, because the capture leaves it out.
- **Global shortcuts** (work while any app is in front; change them in Settings, Recording):
  - `Ctrl+Shift+F10`: stop
  - `Ctrl+Shift+F11`: pause / resume
  - `Alt+Shift+=`: zoom in here
  - `Alt+Shift+-`: zoom out
  - `Alt+Shift+0`: back to full view

  Zoom keys are saved as events `{t, level, x, y}` at the cursor position. They become zoom keyframes, and they take priority over automatic zoom.
- **Cursor and clicks:** 60 samples a second, left and right clicks, and the screen layout. The same data covers all screens, so it is right when recording "all screens" or an area.

### 3. In the editor: zoom and follow

All of these make ordinary keyframes and clips, so everything stays editable and undoable.

- **Smart zoom** (`auto_zoom`, Tools, Auto zoom):
  - **Finds busy moments:** groups of clicks, the pointer resting, typing near the pointer.
  - **Zooms in** (default 1.8x, adjustable) on the area of activity, with a smooth ease in and out (0.6 s).
  - **Pans gently** with the pointer, with a dead zone, so small movements don't shake the picture.
  - **Zooms out** when the pointer travels far or nothing happens for a while.
  - **Keyboard zooms** made while recording are used as they are.
  - **Choices:** strength, how often, maximum zoom, and "only around clicks".
- **Follow cursor** (no zoom in and out): keeps the pointer near the centre at a fixed zoom, with smoothing. This is good for vertical clips made from a wide recording.
- **Follow a subject** (`follow_subject`):
  - **cursor:** as above.
  - **marked:** a box you drew, followed with the template tracker.
  - **person:** click one face. It is followed frame to frame by matching the nearest face (MediaPipe BlazeFace) and stays centred, even with other people in the picture.
  - Each mode has zoom, smoothness and dead-zone settings.
- **Cursor looks** (existing `cursor_effects`): highlight, spotlight, click rings. The eases become smooth instead of linear.
- **Presentation:** put the recording on a background (colour, gradient or picture) with padding, rounded corners and a shadow, as one action ("Make it look polished").

### 4. Straight into the timeline

When recording starts from the editor, choose where it goes:
- **Insert at the playhead** (new track on top): default.
- **Replace the selected clip**, keeping the same start and length.
- **Only add to Media.**

After Stop, the clip appears with the chosen auto zoom and cursor looks already applied (the presets are remembered). One Undo removes it all.

As a recorder on its own: the Home page, Screen recorder records into a new project. After Stop it offers:
- **Edit**
- **Quick export:** auto zoom + background, then MP4
- **Save raw file**

### 5. AI and MCP

New tools:
- `list_screens`: displays (id, name, size, position, primary) and windows (id, title).
- `start_screen_recording { source, region, mic, systemAudio, camera, fps, countdown, insert, autoZoom, cursorLooks }`. `source` is `primary`, `display:<id>`, `all`, `window:<title words>` or `area`.
- `stop_screen_recording`: returns the media and clip ids, the length, the click count and the zoom events.
- `recording_status`, `pause_screen_recording`, `zoom_recording { level }` (the same as the zoom keys).
- `auto_zoom { clipId, … }`, `follow_subject { clipId, target: cursor|marked|person, … }`, `polish_recording { clipId, background, padding, radius }`.

**Permission:**
- Recording the screen is private. The first time an AI asks, VideoScrive shows a dialog naming the screen or window: **Allow once / Always allow / Don't allow**. "Always allow" can be turned off in Settings, Recording.
- If more than one screen is connected and the AI didn't say which, `start_screen_recording` returns `needsChoice` with the list (or uses the default screen saved in Settings), so the AI asks the person.

**With Playwright:** the AI drives a browser with its own Playwright MCP and records it with `start_screen_recording { source: "window:Chromium" }`. VideoScrive itself never runs programs. Clicks made by Playwright are real mouse events, so they are logged like a person's clicks.

### 6. Build order

1. Recorder core: display list with layout; capture of screen, all screens, window and area; system sound; pause; countdown; H.264 (`feat-recorder` main + renderer).
2. Mini control bar window, global shortcuts, zoom events, cursor at 60/s with screen layout.
3. Placing recordings: insert / replace / media; multi-screen layouts; area crop; camera picture-in-picture.
4. Smart zoom (`autoZoomPlan`, a pure function with unit tests), follow cursor, follow person, polish.
5. MCP tools + the permission dialog + the skill and docs.
6. Self tests: fake capture source, cursor data fixtures, zoom planning, permission flow, multi-screen placement. Then rebuild the installer.

### Limits

- Capture uses Chromium's screen capture, the same as today. A native Windows Graphics Capture helper (as openscreen has) could come later for lower CPU use.
- On Windows, system sound is the whole PC's output (loopback). Recording only one app's sound isn't possible.
- Following a person uses face detection. Someone turned fully away is followed by position until their face is found again.
