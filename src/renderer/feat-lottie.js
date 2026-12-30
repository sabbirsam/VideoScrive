// Feature: lottie. Animated stickers: a Lottie file is drawn once to a see-through video, then used like any clip.
// register(kit) adds the add_sticker tool; actions() gives the library its cards; selftests(ctx) proves both.
import { h } from './ui.js';
import { findItem, loadContent } from './content.js';

const SIDE = 720, MAX_FPS = 30, MAX_SECONDS = 30, LOOK = `v1-${SIDE}-${MAX_FPS}`;
let tools; // helpers from register()

// The player is lottie-web's light canvas build: it has no expressions, so it needs no eval.
let loading;
const player = () => (loading ||= new Promise((done, fail) => {
  const s = document.createElement('script');
  s.src = new URL('../vendor/lottie/lottie_light_canvas.min.js', import.meta.url).href;
  s.onload = () => done(window.lottie); s.onerror = () => { loading = null; s.remove(); fail(new Error('The sticker player could not be loaded')); };
  document.head.append(s);
}));

// Opens an animation on its own canvas. draw(n) paints output frame n.
async function open(json, side) {
  const lottie = await player(), k = side / Math.max(json.w, json.h), even = (v) => Math.max(2, Math.round((v * k) / 2) * 2);
  const canvas = document.createElement('canvas'); canvas.width = even(json.w); canvas.height = even(json.h);
  const g = canvas.getContext('2d', { willReadFrequently: true });
  const anim = lottie.loadAnimation({ renderer: 'canvas', loop: false, autoplay: false, animationData: json, rendererSettings: { context: g, clearCanvas: true, preserveAspectRatio: 'xMidYMid meet' } });
  if (!anim.isLoaded) await new Promise((done) => { anim.addEventListener('DOMLoaded', done); setTimeout(done, 5000); });
  const fps = Math.min(MAX_FPS, Math.max(1, Math.round(json.fr))), length = Math.max(1, anim.totalFrames);
  const frames = Math.max(2, Math.min(MAX_SECONDS * fps, Math.round((length / json.fr) * fps)));
  return { canvas, g, fps, frames, width: canvas.width, height: canvas.height, draw: (n) => anim.goToAndStop(Math.min(length - 1, (n * json.fr) / fps), true), close: () => anim.destroy() };
}

// The see-through video of a sticker file, made once per file and look.
const making = new Map();
export function renderSticker(app, file, { fresh = false } = {}) {
  if (!making.has(file)) making.set(file, (async () => {
    const r = await host.call('lottie:read', { file, look: LOOK });
    if (r.made && !fresh) return host.call('media:probe', r.made);
    return app.busy('Drawing the sticker', async (progress, job) => {
      const a = await open(JSON.parse(r.text), SIDE); let enc, good = false, seen = 0;
      try {
        enc = await host.call('raw:open', { width: a.width, height: a.height, fps: a.fps, alpha: true });
        for (let n = 0; n < a.frames; n++) {
          if (job?.cancelled) throw new Error('Stopped');
          a.draw(n); const px = a.g.getImageData(0, 0, a.width, a.height).data;
          if (!seen) for (let i = 3; i < px.length; i += 4) if (px[i]) { seen = 1; break; }
          await host.call('enc:write', { id: enc, bytes: new Uint8Array(px.buffer) }); progress((n + 1) / a.frames);
        }
        if (!seen) throw new Error('That sticker draws nothing. It may need picture files or effects that are not included.');
        const made = await host.call('enc:close', { id: enc }); good = true;
        const media = await host.call('media:probe', made);
        await host.call('lottie:keep', { key: r.key, file: made });
        return media;
      } finally { a.close(); if (enc && !good) await host.call('enc:close', { id: enc, cancel: true }).catch(() => {}); }
    });
  })().finally(() => making.delete(file)));
  return making.get(file);
}

// A small still from the middle of the animation (the first frame of many stickers is empty). One at a time.
const thumbs = new Map(); let queue = Promise.resolve();
export function stickerThumb(file) {
  if (!thumbs.has(file)) thumbs.set(file, (queue = queue.catch(() => {}).then(async () => {
    const r = await host.call('lottie:read', { file, look: LOOK }), a = await open(JSON.parse(r.text), 160);
    try { a.draw(Math.floor(a.frames / 2)); return a.canvas.toDataURL(); } finally { a.close(); }
  })));
  return thumbs.get(file);
}

// The lowest free video track that is above everything showing at that time, so the sticker is on top.
function topTrack(app, start, end) {
  const p = app.project; let best = null;
  for (let i = p.tracks.length - 1; i >= 0; i--) {
    const t = p.tracks[i]; if (t.type !== 'video') continue;
    if (p.clips.some((c) => c.trackId === t.id && c.start < end - 1e-4 && c.start + c.duration > start + 1e-4)) break;
    if (!t.locked) best = t.id;
  }
  return best || app.exec('add_track', { type: 'video' }).trackId;
}

async function addSticker(a, app) {
  if (!app.content) await loadContent(app);
  const given = /[\\/]/.test(a.name) && /\.json$/i.test(a.name), item = given ? null : findItem(app, 'stickers', a.name);
  const file = item?.file || a.name, name = item?.name || file.split(/[\\/]/).pop().replace(/\.json$/i, '');
  const made = await renderSticker(app, file);
  const fps = app.project.fps, length = Math.max(1, Math.floor(made.duration * fps + 0.01)) / fps, start = a.start ?? app.player.time, duration = a.duration ?? length;
  if (duration / length > 60) throw new Error(`That is more than 60 repeats. Use at most ${Math.floor(60 * length)} seconds.`);
  return app.group(() => {
    const { mediaId } = app.exec('add_media', { media: { ...made, name: 'Sticker: ' + name } }), trackId = topTrack(app, start, start + duration), clipIds = [];
    // A sticker asked to stay longer than its animation repeats back to back.
    for (let t = 0; t < duration - 0.5 / fps; t += length) clipIds.push(app.exec('add_clip', { mediaId, trackId, start: start + t, duration: Math.min(length, duration - t) }).id);
    app.exec('set_clip', { clipIds, props: { x: a.x ?? 0, y: a.y ?? 0, scale: a.scale ?? 0.35 }, label: name });
    if (clipIds.length > 1) app.exec('group_clips', { clipIds });
    return { clipId: clipIds[0], clipIds, mediaId, start, duration };
  });
}

export function register(kit) {
  tools = kit;
  const { def, S, N } = kit;
  def('add_sticker', 'Add an animated sticker (Lottie) on top of the picture. See list_content kind stickers for the names. It repeats if duration is longer than the animation.', { name: S('sticker name or id, or the full path of a Lottie .json file the user gave'), start: N('timeline seconds; the playhead if left out', 0), duration: N('seconds to show it; one run of the animation if left out', 0.1, 600), x: N('offset from centre, 1 = frame width', -1, 1), y: N('offset from centre, 1 = frame height, positive is down', -1, 1), scale: N('size, 1 = as large as fits the frame, normally 0.35', 0.02, 4) }, ['name'], addSticker);
}

export function actions(app) {
  // The sticker library asks for these cards.
  app.stickerEntries = (card) => (app.content?.stickers || []).map((s) => ['Animated', s.name, () => {
    const img = h('img', { alt: '', style: 'position:absolute;inset:0;width:100%;height:100%;object-fit:contain' });
    stickerThumb(s.file).then((url) => { img.src = url; }).catch(() => img.replaceWith(h('i', { class: 'emo' }, '✳')));
    const c = card('sticker', s.id, s.name, img, () => app.runTool('add_sticker', { name: s.id, start: app.player.time }));
    c.title = `${s.name}. Drag to the timeline, or double-click to add it at the playhead.`; return c;
  }]);
  return {};
}
export const menus = {};

export async function selftests({ app, test, ok, near, base, pix, callTool }) {
  const content = async () => { if (!app.content?.stickers?.length) await loadContent(app, { fresh: true }); return app.content.stickers; };
  const painted = (c) => { const px = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < px.length; i += 4) if (px[i] > 20) n++; return n / (px.length / 4); };

  await test('sticker: every one of our animations draws something', async () => {
    const ours = (await content()).filter((s) => /our-stickers/.test(s.file)); ok(ours.length >= 6, `only ${ours.length} found`);
    for (const s of ours) {
      const r = await host.call('lottie:read', { file: s.file, look: LOOK }), a = await open(JSON.parse(r.text), 160);
      a.draw(Math.floor(a.frames / 2)); const part = painted(a.canvas); a.close(); ok(part > 0.02 && part < 0.95, `${s.name} covers ${part.toFixed(3)} of its picture`);
      ok((await stickerThumb(s.file)).length > 500, 'no thumbnail for ' + s.name);
    }
    return `${ours.length} stickers`;
  });

  await test('sticker is added as a see-through clip and drawn once', async () => {
    const heart = (await content()).find((s) => s.name === 'Pulsing heart'); ok(heart, 'the heart is missing');
    base(); app.exec('add_shape', { shape: 'rect', color: '#0000ff', start: 0, duration: 5, w: 1, h: 1 });
    await renderSticker(app, heart.file, { fresh: true });
    const r = await callTool(app, 'add_sticker', { name: 'pulsing heart', start: 0, scale: 1 }), c = app.project.clips.find((x) => x.id === r.clipId), m = app.project.media.find((x) => x.id === r.mediaId);
    near(m.duration, 2, 0.15, 'length of the made video'); ok(m.width === 720 && m.height === 720, `size ${m.width}x${m.height}`);
    ok(app.project.tracks.findIndex((t) => t.id === c.trackId) > 0, 'sticker is not above the background');
    const g = await pix(app.project, 1), mid = g(0.5, 0.5), corner = g(0.05, 0.1);
    ok(mid[0] > 180 && mid[2] < 140, 'no heart in the middle: ' + mid); ok(corner[2] > 180 && corner[0] < 80, 'background is hidden, so no transparency: ' + corner);
    const again = await callTool(app, 'add_sticker', { name: heart.id, start: 3, duration: 5, x: 0.2 });
    ok(again.mediaId === r.mediaId, 'drawn a second time'); ok(again.clipIds.length === 3, `${again.clipIds.length} repeats`);
    const last = app.project.clips.find((x) => x.id === again.clipIds.at(-1)); near(last.start + last.duration, 8, 0.1, 'end of the repeats');
    let refused = false; try { await callTool(app, 'add_sticker', { name: 'C:\\Windows\\no-such-sticker.json' }); } catch { refused = true; } ok(refused, 'a missing file was accepted');
  });

  await test('sticker cards are in the library', async () => {
    await content(); app.tab = 'shapes'; app.emit('lib'); await new Promise((r) => setTimeout(r, 200));
    const cards = [...document.querySelectorAll('.lib .card')].filter((c) => /double-click to add it at the playhead/i.test(c.title)); ok(cards.length >= 6, `${cards.length} cards`);
    await new Promise((r) => setTimeout(r, 1200)); const pic = cards[0].querySelector('.pic'), box = pic.getBoundingClientRect(), img = pic.querySelector('img').getBoundingClientRect(); ok(img.height <= box.height + 1 && img.width <= box.width + 1 && img.height > 20, 'the thumbnail does not fit its card'); await host.call('test:shot', 'stickers-lib.png');
    app.tab = 'media'; app.emit('lib');
  });
}
