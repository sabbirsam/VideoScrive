// Feature: marks for the AI. Draw a box on the picture (the mark tool in the preview bar or the full-screen controls,
// AI > Mark an area, or Shift+M), type what should change in the box that opens beside it, and close it with X.
// The in-app AI sees every mark with its note (in the project state and as an outlined picture); AI apps read them
// over MCP with get_marks, so "I marked it, check and fix this part" works from any connected app.
import { h, icon } from './ui.js';
import { renderStill, blobBase64 } from './exporter.js';

const boxes = new Map(); // mark id -> note box, kept across overlay redraws so typing keeps the cursor

// The note boxes for the marks showing at this moment, placed under (or over) their mark. Returns them so the
// overlay keeps them instead of rebuilding them.
export function markNotes(app, over) {
  const p = app.project, t = app.player.time, live = new Set();
  for (const m of p.marks) {
    if (!m.rect || Math.abs(m.time - t) >= 0.5 || app.player.playing) continue;
    let b = boxes.get(m.id); if (!b) { b = build(app, m); boxes.set(m.id, b); }
    const below = m.rect.y + m.rect.h < 0.74;
    Object.assign(b.style, { left: Math.max(0, Math.min(m.rect.x, 0.6)) * 100 + '%', top: (below ? m.rect.y + m.rect.h : m.rect.y) * 100 + '%', transform: below ? 'translateY(6px)' : 'translateY(calc(-100% - 6px))' });
    const ta = b.querySelector('textarea'); if (document.activeElement !== ta && ta.value !== (m.note || '')) ta.value = m.note || '';
    live.add(b);
  }
  for (const [id, b] of boxes) if (!p.marks.some((m) => m.id === id)) { b.remove(); boxes.delete(id); }
  return live;
}

function build(app, m) {
  let timer;
  const save = () => { clearTimeout(timer); const v = ta.value.trim(), now = app.project.marks.find((x) => x.id === m.id); if (now && (now.note || '') !== v) app.exec('update_mark', { markId: m.id, note: v }); };
  const ta = h('textarea', {
    rows: 2, placeholder: 'What should change here? (Enter to save)', 'aria-label': 'Note for mark ' + m.id, spellcheck: 'true',
    oninput: () => { clearTimeout(timer); timer = setTimeout(save, 500); },
    onkeydown: (e) => { e.stopPropagation(); if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); save(); ta.blur(); } else if (e.key === 'Escape') ta.blur(); },
    onblur: save,
  });
  const ask = h('button', { class: 'btn hot', title: 'Send this mark and its note to the AI tab', onclick: () => { save(); const n = ta.value.trim(); app.ui?.panel?.('ai'); app.ask?.(`I marked an area (${m.id})${n ? ': ' + n : ''}. Please check it and fix it.`); } }, icon('spark'), 'Ask AI');
  const close = h('button', { class: 'ib mk-x', title: 'Remove this mark', 'aria-label': 'Remove mark ' + m.id, onclick: () => app.run('remove_mark', { markId: m.id }) }, icon('close'));
  return h('div', { class: 'mk-note', 'data-mark': m.id, onpointerdown: (e) => e.stopPropagation(), ondblclick: (e) => e.stopPropagation() },
    h('div', { class: 'row' }, h('b', {}, 'Mark ' + m.id), h('span', { class: 'grow' }), close), ta, h('div', { class: 'row end' }, ask));
}

// Puts the cursor in a mark's note box (right after the mark is drawn).
export function focusNote(id) { requestAnimationFrame(() => requestAnimationFrame(() => boxes.get(id)?.querySelector('textarea')?.focus())); }

async function outlined(app, t, size) {
  const p = app.project, marks = p.marks.filter((m) => m.rect && Math.abs(m.time - t) < 0.5), blob = await renderStill(p, t, size);
  if (!marks.length) return blob;
  const b = await createImageBitmap(blob), c = new OffscreenCanvas(b.width, b.height), x = c.getContext('2d'); x.drawImage(b, 0, 0);
  x.lineWidth = Math.max(3, b.width / 300); x.strokeStyle = '#ff2fd0'; x.fillStyle = '#ff2fd0'; x.font = `bold ${Math.round(b.width / 40)}px sans-serif`;
  for (const m of marks) { x.strokeRect(m.rect.x * b.width, m.rect.y * b.height, m.rect.w * b.width, m.rect.h * b.height); x.fillText(m.id, m.rect.x * b.width + 6, m.rect.y * b.height + b.width / 36); }
  return c.convertToBlob({ type: 'image/jpeg', quality: 0.85 });
}

const r3 = (v) => Math.round(v * 1000) / 1000;
export function register({ def, N, B }) {
  def('get_marks', 'Read the areas and times the user marked for you, each with the note they typed (what to check or fix). Use it whenever the user says they marked something. Rect is 0..1 of the picture from the top-left. Includes a picture of the newest marked moment with the marks outlined, unless picture is false. After fixing, remove a mark with remove_mark.',
    { picture: B('include a picture with the marked areas outlined (default true)'), size: N('picture width in pixels, normally 960', 240, 1920) }, [], async (a, app) => {
      const p = app.project, list = p.marks.map((m) => ({ id: m.id, time: r3(m.time), ...(m.end != null && { end: r3(m.end) }), ...(m.rect && { rect: { x: r3(m.rect.x), y: r3(m.rect.y), w: r3(m.rect.w), h: r3(m.rect.h) } }), note: m.note || '' }));
      if (!list.length) return { marks: [], note: 'Nothing is marked. Ask the user to click the mark tool under the preview (or press Shift+M) and draw a box.' };
      const area = [...p.marks].reverse().find((m) => m.rect);
      if (a.picture === false || !area || !p.clips.length) return { marks: list };
      return { image: { mime: 'image/jpeg', data: await blobBase64(await outlined(app, area.time, a.size || 960)) }, text: JSON.stringify({ marks: list, picture: `frame at ${r3(area.time)}s with marks outlined` }) };
    }, { reads: true });
}

export async function selftests({ app, test, ok, fresh, mk, callTool, wait }) {
  await test('marks for the AI: mark tool, note box beside the mark, X, Ask AI, get_marks for AI apps', async () => {
    fresh({ width: 640, height: 360, fps: 30 });
    const f = await mk('marks.mp4', '-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=30:d=4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p');
    const [m] = await app.importFiles([f]); app.exec('add_clip', { mediaId: m.id, start: 0 }); app.player.seek(1); await wait(200);
    const btn = document.querySelector('.play .markb'); ok(btn, 'no mark tool in the preview bar'); btn.click(); await wait(50); ok(app.marking && btn.classList.contains('on'), 'the mark tool did not start marking');
    const over = document.querySelector('.over'), r = over.getBoundingClientRect(), pe = (type, el, x, y) => el.dispatchEvent(new PointerEvent(type, { button: 0, clientX: x, clientY: y, bubbles: true, cancelable: true }));
    pe('pointerdown', over, r.left + r.width * 0.2, r.top + r.height * 0.2); pe('pointermove', window, r.left + r.width * 0.45, r.top + r.height * 0.5); pe('pointerup', window, r.left + r.width * 0.45, r.top + r.height * 0.5); await wait(150);
    const mark = app.project.marks.at(-1); ok(mark?.rect && Math.abs(mark.rect.x - 0.2) < 0.03 && Math.abs(mark.rect.w - 0.25) < 0.03, 'mark not drawn: ' + JSON.stringify(mark));
    const box = document.querySelector(`.mk-note[data-mark="${mark.id}"]`); ok(box, 'no note box beside the mark');
    const ta = box.querySelector('textarea'); await wait(100); ok(document.activeElement === ta, 'the note box did not get the cursor');
    const br = box.getBoundingClientRect(); ok(br.top >= r.top + r.height * 0.5 - 2 && br.left >= r.left + r.width * 0.2 - 4, 'note box is not beside the mark');
    ta.value = 'Make this logo bigger'; ta.dispatchEvent(new Event('input', { bubbles: true })); ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); await wait(50);
    ok(app.project.marks.find((x) => x.id === mark.id)?.note === 'Make this logo bigger', 'note not saved: ' + JSON.stringify(app.project.marks));
    app.emit('project'); await wait(100); ok(document.querySelector(`.mk-note[data-mark="${mark.id}"] textarea`)?.value === 'Make this logo bigger', 'note box lost its text on redraw');
    ok([...box.querySelectorAll('button')].some((b) => /Ask AI/.test(b.textContent)), 'no Ask AI button');
    await host.call('test:shot', 'mark-note.png');
    // AI apps read the marks with their notes and an outlined picture.
    const g = await callTool(app, 'get_marks', {}); const j = JSON.parse(g.text || '{}');
    ok(g.image?.data && j.marks?.[0]?.note === 'Make this logo bigger' && j.marks[0].rect, 'get_marks: ' + JSON.stringify(g).slice(0, 200));
    // X removes the mark and its box.
    box.querySelector('.mk-x').click(); await wait(100);
    ok(!app.project.marks.some((x) => x.id === mark.id) && !document.querySelector(`.mk-note[data-mark="${mark.id}"]`), 'X did not remove the mark');
    const none = await callTool(app, 'get_marks', {}); ok(Array.isArray(none.marks) && !none.marks.length, 'get_marks after removal');
    return 'ok';
  });
}
