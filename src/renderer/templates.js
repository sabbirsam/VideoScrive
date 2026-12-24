// Ready-made scenes and split screens, built from the ordinary editing commands.
import { endOf } from '../core/model.js';

// run(ex, t): ex(name, args) runs one command, t is the start time. Layers are added bottom first.
const back = (ex, t, d, color) => ex('add_shape', { shape: 'rect', color, start: t, duration: d, w: 1, h: 1 });
export const TEMPLATES = [
  { id: 'countdown', name: 'Countdown', cat: 'Openers', at: 0.6, run(ex, t) { back(ex, t, 3, '#1c2430'); ex('add_shape', { shape: 'ring', color: '#ffb020', start: t, duration: 3, w: 0.32, h: 0.57 }); let trackId; ['3', '2', '1'].forEach((content, i) => { trackId = ex('add_text', { content, start: t + i, duration: 1, size: 300, animIn: 'pop', animDuration: 0.25, ...(trackId && { trackId }) }).trackId; }); } },
  { id: 'title_card', name: 'Title Card', cat: 'Openers', at: 2, run(ex, t) { back(ex, t, 4, '#20143a'); ex('add_shape', { shape: 'rect', color: '#ffb020', start: t, duration: 4, w: 0.18, h: 0.01, y: 0.1 }); ex('add_text', { content: 'YOUR TITLE', start: t, duration: 4, size: 150, letterSpacing: 8, animIn: 'blur_in' }); ex('add_text', { content: 'A short line about it', start: t, duration: 4, y: 0.18, size: 52, bold: false, animIn: 'rise' }); } },
  { id: 'chapter', name: 'Chapter Break', cat: 'Openers', at: 1.5, run(ex, t) { back(ex, t, 3, '#ff6b5e'); ex('add_text', { content: '01', start: t, duration: 3, y: -0.12, size: 260, color: '#2a0f16', animIn: 'drop' }); ex('add_text', { content: 'Chapter name', start: t, duration: 3, y: 0.16, size: 80, animIn: 'rise' }); } },
  { id: 'subscribe', name: 'Subscribe', cat: 'Calls to action', at: 2, run(ex, t) { ex('add_shape', { shape: 'round_rect', color: '#e5322d', start: t, duration: 4, y: 0.34, w: 0.3, h: 0.13 }); ex('add_text', { content: 'SUBSCRIBE', start: t, duration: 4, x: -0.02, y: 0.34, size: 64, shadow: 0, animIn: 'pop' }); ex('add_shape', { emoji: '🔔', start: t, duration: 4, x: 0.12, y: 0.34, w: 0.05, h: 0.08 }); } },
  { id: 'follow', name: 'Like and Follow', cat: 'Calls to action', at: 2, run(ex, t) { ex('add_shape', { emoji: '👍', start: t, duration: 4, x: -0.18, y: 0.34, w: 0.08, h: 0.13 }); ex('add_text', { content: 'Like and follow', start: t, duration: 4, x: 0.03, y: 0.34, size: 60, background: '#20143aee', animIn: 'slide_right' }); } },
  { id: 'name_tag', name: 'Name Tag', cat: 'Lower thirds', at: 2, run(ex, t) { ex('add_shape', { shape: 'rect', color: '#ffb020', start: t, duration: 5, x: -0.42, y: 0.32, w: 0.01, h: 0.16 }); ex('add_text', { content: 'Full Name', start: t, duration: 5, x: -0.26, y: 0.29, size: 64, animIn: 'slide_right' }); ex('add_text', { content: 'What they do', start: t, duration: 5, x: -0.26, y: 0.36, size: 38, bold: false, animIn: 'slide_right' }); } },
  { id: 'end_card', name: 'End Screen', cat: 'Endings', at: 3, run(ex, t) { back(ex, t, 6, '#101820'); ex('add_shape', { shape: 'round_rect', color: '#2c3a48', start: t, duration: 6, x: -0.24, y: 0.14, w: 0.36, h: 0.36 }); ex('add_shape', { shape: 'round_rect', color: '#2c3a48', start: t, duration: 6, x: 0.24, y: 0.14, w: 0.36, h: 0.36 }); ex('add_text', { content: 'Thanks for watching', start: t, duration: 6, y: -0.26, size: 100, animIn: 'rise' }); } },
  { id: 'credits', name: 'Rolling Credits', cat: 'Endings', at: 4, run(ex, t) { back(ex, t, 8, '#000000'); const c = ex('add_text', { content: 'Directed by\nYour Name\n\nEdited by\nYour Name\n\nMusic\nArtist Name', start: t, duration: 8, size: 56, bold: false, lineHeight: 1.6, animIn: 'none', animOut: 'none' }); ex('set_keyframes', { clipId: c.id, prop: 'y', keyframes: [{ t: 0, v: 0.95, ease: 'linear' }, { t: 8, v: -0.95, ease: 'linear' }] }); } },
];
// Cells are [centre x, centre y, width, height] as parts of the frame.
export const SPLITS = {
  side_by_side: [[0.25, 0.5, 0.5, 1], [0.75, 0.5, 0.5, 1]], top_and_bottom: [[0.5, 0.25, 1, 0.5], [0.5, 0.75, 1, 0.5]],
  three_columns: [1, 3, 5].map((i) => [i / 6, 0.5, 1 / 3, 1]), big_and_two: [[1 / 3, 0.5, 2 / 3, 1], [5 / 6, 0.25, 1 / 3, 0.5], [5 / 6, 0.75, 1 / 3, 0.5]],
  four_grid: [[0.25, 0.25, 0.5, 0.5], [0.75, 0.25, 0.5, 0.5], [0.25, 0.75, 0.5, 0.5], [0.75, 0.75, 0.5, 0.5]], corner_window: [[0.5, 0.5, 1, 1], [0.83, 0.8, 0.28, 0.28]],
};
export function applySplit(app, id) {
  const cells = SPLITS[id], picks = [...app.sel].map((i) => app.project.clips.find((c) => c.id === i)).filter((c) => app.project.media.find((m) => m.id === c?.mediaId)?.width && app.project.tracks.find((k) => k.id === c.trackId).type === 'video');
  if (picks.length !== cells.length) throw new Error(`Select ${cells.length} picture or video clips first (hold Ctrl and click them)`);
  return app.group(() => {
    const t0 = Math.min(...picks.map((c) => c.start)); let floor = -1;
    picks.forEach((c, i) => {
      const free = (k) => k.type === 'video' && !k.locked && app.project.clips.every((x) => x.trackId !== k.id || picks.some((q) => q.id === x.id) || x.start >= t0 + c.duration - 1e-4 || endOf(x) <= t0 + 1e-4);
      let at = app.project.tracks.findIndex((k, n) => n > floor && free(k)); if (at < 0) { app.exec('add_track', { type: 'video' }); at = app.project.tracks.map((k) => k.type).lastIndexOf('video'); } floor = at;
      // Park the others out of the way first so moving into place never collides with a clip still waiting its turn.
      if (!i) picks.forEach((q, n) => app.exec('move_clip', { clipId: q.id, start: 1e5 + n * 1e4 }));
      app.exec('move_clip', { clipId: c.id, trackId: app.project.tracks[at].id, start: t0 });
      const p = app.project, m = p.media.find((x) => x.id === c.mediaId), fit = Math.min(p.width / m.width, p.height / m.height), fw = (m.width * fit) / p.width, fh = (m.height * fit) / p.height, [x, y, w, h] = cells[i], s = Math.max(w / fw, h / fh), cx = Math.max(0, (1 - w / (fw * s)) / 2), cy = Math.max(0, (1 - h / (fh * s)) / 2);
      app.exec('set_clip', { clipIds: [c.id], props: { scale: s, x: x - 0.5, y: y - 0.5, cropL: cx, cropR: cx, cropT: cy, cropB: cy } });
    });
  });
}
