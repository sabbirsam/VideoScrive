// Feature: multicam. Angles sit on their own video tracks, lined up by sound, with one separate audio clip.
// Switching cuts the angle clips and disables the ones not shown, so every angle stays recoverable.
import { angleLabel, audioLabel, readLabel, pickLoudest, pickRotating } from '../core/multicam.js';
import { h, fill, modal, select, field, clock } from './ui.js';
import { MIN, quant, endOf, find } from '../core/model.js';

const MAX = 6;
// Every multicam on the timeline: name -> its angle clips.
function multicams(p) {
  const out = new Map();
  for (const c of p.clips) { const k = c.type === 'media' && readLabel(c.label); if (k) (out.get(k.name) || out.set(k.name, []).get(k.name)).push({ c, angle: k.angle }); }
  return out;
}
const span = (list) => [Math.min(...list.map((x) => x.c.start)), Math.max(...list.map((x) => endOf(x.c)))];
const covers = (c, t) => c.start <= t + 1e-6 && endOf(c) > t + 1e-6;
function choose(p, name, at) {
  const all = multicams(p);
  if (name) { if (!all.has(name)) throw new Error(`There is no multicam called "${name}"`); return name; }
  const here = [...all.keys()].filter((n) => at == null || all.get(n).some((x) => covers(x.c, at)));
  if (here.length === 1) return here[0];
  throw new Error(here.length ? `Say which multicam: ${here.join(', ')}` : all.size ? 'No multicam has footage at that time' : 'There is no multicam yet. Use create_multicam first.');
}
const angles = (p, name) => multicams(p).get(name) || [];
// The angle seen at a time: the enabled one on the highest track.
function visible(p, name, t) {
  const order = (x) => p.tracks.findIndex((k) => k.id === x.c.trackId);
  return angles(p, name).filter((x) => !x.c.disabled && covers(x.c, t)).sort((a, b) => order(b) - order(a))[0]?.angle || 0;
}
function cut(app, name, t) {
  for (const { c } of angles(app.project, name)) if (t - c.start >= MIN - 1e-6 && endOf(c) - t >= MIN - 1e-6) app.exec('split_clip', { time: t, clipId: c.id });
}
// Shows one angle between a and b, wherever it has footage.
function show(app, name, a, b, angle) {
  const edges = () => angles(app.project, name).flatMap((x) => [x.c.start, endOf(x.c)]).filter((t) => t > a + 1e-4 && t < b - 1e-4);
  const marks = [a, ...[...new Set(edges().map((t) => +t.toFixed(4)))].sort((x, y) => x - y), b];
  for (const t of marks) cut(app, name, quant(app.project, t));
  for (let i = 0; i + 1 < marks.length; i++) {
    const mid = (marks[i] + marks[i + 1]) / 2, here = angles(app.project, name).filter((x) => covers(x.c, mid));
    if (!here.some((x) => x.angle === angle)) continue;
    for (const x of here) if (!!x.c.disabled !== (x.angle !== angle)) app.exec('set_clip', { clipIds: [x.c.id], disabled: x.angle !== angle });
  }
}
function angleList(p, name) {
  const out = new Map();
  for (const { c, angle } of angles(p, name)) {
    const m = p.media.find((x) => x.id === c.mediaId), [start] = span(angles(p, name).filter((x) => x.angle === angle));
    out.set(angle, { angle, mediaId: c.mediaId, name: m?.name, start: +start.toFixed(3) });
  }
  return [...out.values()].sort((a, b) => a.angle - b.angle);
}

async function create(app, a) {
  const p = app.project, ids = a.clipIds || a.mediaIds;
  if (!!a.clipIds === !!a.mediaIds) throw new Error('Give either mediaIds or clipIds');
  if (ids.length < 2 || ids.length > MAX) throw new Error(`A multicam needs 2 to ${MAX} angles`);
  if (new Set(a.clipIds || []).size !== (a.clipIds || []).length) throw new Error('A clip is listed twice');
  const list = ids.map((id) => {
    const c = a.clipIds ? find(p.clips, id, 'Clip') : null, m = find(p.media, c ? c.mediaId : id, 'Media');
    if (m.kind !== 'video' || (c && (c.type !== 'media' || p.tracks.find((k) => k.id === c.trackId).type !== 'video'))) throw new Error('Every angle must be a video');
    if (c && c.speed !== 1) throw new Error('Set the speed of the clips back to normal first');
    if (c && readLabel(c.label)) throw new Error('That clip is already part of a multicam');
    return { c, m, start: c ? c.in : 0, duration: c ? c.duration : m.duration };
  });
  const wanted = a.audio ?? list.findIndex((x) => x.m.hasAudio) + 1;
  if (a.audio && !list[a.audio - 1]?.m.hasAudio) throw new Error('That angle has no sound');
  const sync = a.sync === 'start' ? list.map(() => ({ offset: 0, confidence: 0, method: 'start' }))
    : await host.call('multicam:sync', { files: list.map((x) => ({ path: x.m.path, start: x.start, duration: x.duration, hasAudio: x.m.hasAudio })), maxOffset: a.maxOffset ?? 60, seconds: (a.minutes ?? 5) * 60 });
  if (app.project !== p) throw new Error('The project changed while listening to the angles. Try again.');
  const used = multicams(p), base = a.clipIds ? Math.min(...list.map((x) => x.c.start)) : a.start ?? p.clips.reduce((m, c) => Math.max(m, endOf(c)), 0), first = Math.min(...sync.map((s) => s.offset));
  let name = (a.name || '').trim() || 'Multicam 1';
  for (let n = 2; used.has(name); n++) name = `${(a.name || '').trim() || 'Multicam'} ${n}`;
  app.group(() => {
    const made = list.map((x, i) => {
      const { trackId } = app.exec('add_track', { type: 'video' }), start = base + sync[i].offset - first;
      const id = x.c ? app.exec('move_clip', { clipId: x.c.id, trackId, start }).id : app.exec('add_clip', { mediaId: x.m.id, trackId, start }).id;
      app.exec('set_clip', { clipIds: [id], label: angleLabel(name, i + 1), disabled: false });
      return id;
    });
    const all = [...made];
    if (wanted) {
      const sound = app.exec('detach_audio', { clipId: made[wanted - 1] }).id;
      app.exec('set_clip', { clipIds: [sound], label: audioLabel(name), muted: false }); all.push(sound);
    }
    app.exec('set_clip', { clipIds: made, muted: true });
    app.exec('group_clips', { clipIds: all });
    // Start with the first angle wherever it has footage, then the next one.
    const [from, to] = span(angles(app.project, name));
    for (let i = list.length; i >= 1; i--) show(app, name, from, to, i);
  });
  return {
    name, audioAngle: wanted || null,
    angles: angleList(app.project, name).map((x) => ({ ...x, offset: sync[x.angle - 1].offset, confidence: sync[x.angle - 1].confidence, method: sync[x.angle - 1].method, ...(sync[x.angle - 1].why && { warning: sync[x.angle - 1].why }) })),
  };
}

function switchTo(app, a) {
  const at = quant(app.project, a.at), name = choose(app.project, a.multicam, at), list = angles(app.project, name);
  if (!list.some((x) => x.angle === a.angle && covers(x.c, at))) throw new Error(`Angle ${a.angle} has no footage at ${at.toFixed(2)} s`);
  const old = visible(app.project, name, at), to = span(list)[1];
  let end = at;
  app.group(() => {
    // Up to the next place where another angle was already chosen.
    while (end < to - 1e-4) {
      const next = Math.min(to, ...angles(app.project, name).flatMap((x) => [x.c.start, endOf(x.c)]).filter((t) => t > end + 1e-4));
      const mid = (end + next) / 2;
      if (end > at && visible(app.project, name, mid) !== old) break;
      if (!angles(app.project, name).some((x) => x.angle === a.angle && covers(x.c, mid))) break;
      show(app, name, end, next, a.angle); end = next;
    }
  });
  return { multicam: name, angle: a.angle, from: +at.toFixed(3), to: +end.toFixed(3) };
}

async function auto(app, a) {
  const p = app.project, name = choose(p, a.multicam), list = angles(p, name), count = Math.max(...list.map((x) => x.angle)), by = a.by || 'loudness', every = a.every ?? (by === 'interval' ? 4 : 2);
  const [start, stop] = span(list), from = quant(p, Math.max(start, a.from ?? start)), to = quant(p, Math.min(stop, a.to ?? stop));
  if (to - from < MIN) throw new Error('There is nothing to switch in that range');
  const sections = []; for (let t = from; t < to - 1e-4; t += every) sections.push([quant(p, t), quant(p, Math.min(to, t + every))]);
  // Where a timeline time of an angle is inside its file.
  const source = (angle, t) => { const x = list.find((q) => q.angle === angle && covers(q.c, t)); return x && x.c.in + (t - x.c.start) * x.c.speed; };
  const present = sections.map(([s, e]) => Array.from({ length: count }, (_, i) => source(i + 1, (s + e) / 2) != null));
  let picks;
  if (by === 'interval') picks = pickRotating(present);
  else {
    const levels = [];
    for (let i = 0; i < count; i++) {
      const own = list.filter((x) => x.angle === i + 1), m = p.media.find((x) => x.id === own[0]?.c.mediaId);
      levels.push(m?.hasAudio ? await host.call('multicam:levels', { file: m.path, duration: Math.max(...own.map((x) => x.c.in + x.c.duration * x.c.speed)) }) : []);
    }
    if (app.project !== p) throw new Error('The project changed while measuring the sound. Try again.');
    if (levels.every((l) => !l.length)) throw new Error('None of the angles has sound. Use by: interval.');
    picks = pickLoudest(sections.map(([s, e]) => Array.from({ length: count }, (_, i) => {
      let sum = 0, n = 0;
      for (let t = s + 0.05; t < e; t += 0.1) { const at = source(i + 1, t), v = at == null ? null : levels[i][Math.floor(at * 10)]; if (v != null) { sum += v; n++; } }
      return n ? sum / n : source(i + 1, (s + e) / 2) != null ? 0 : null;
    })));
  }
  const runs = [];
  picks.forEach((angle, i) => { const last = runs.at(-1); if (last && last.angle === angle) last.to = sections[i][1]; else runs.push({ angle, from: sections[i][0], to: sections[i][1] }); });
  app.group(() => { for (const r of runs) if (r.angle) show(app, name, r.from, r.to, r.angle); });
  return { multicam: name, by, every, switches: runs.filter((r) => r.angle).map((r) => ({ from: +r.from.toFixed(3), to: +r.to.toFixed(3), angle: r.angle })) };
}

export function register(kit) {
  const { def, S, N } = kit, ids = (description) => ({ type: 'array', items: S('id'), description });
  def('create_multicam', 'Make a multicam clip from 2 to 6 videos of the same event: they are lined up by their sound, each put on its own video track, and grouped. The sound of one angle plays from its own audio track. Give mediaIds (imported files) or clipIds (clips on the timeline). Angles are numbered from 1 in the order given.', {
    mediaIds: ids('videos in the library'), clipIds: ids('clips on the timeline'), name: S('name of the multicam'), audio: N('number of the angle whose sound is used', 1, MAX),
    sync: S('audio lines the angles up by sound; start lines up their beginnings', { enum: ['audio', 'start'] }), maxOffset: N('largest time difference to search, seconds', 1, 600), minutes: N('how much of each recording to listen to', 0.5, 20), start: N('timeline seconds to place it when using mediaIds', 0),
  }, [], (a, app) => create(app, a));
  def('multicam_switch', 'Show another camera angle from a timeline time until the next switch. Nothing is deleted: the other angles are only switched off there.', { at: N('timeline seconds', 0), angle: N('angle number, from 1', 1, MAX), multicam: S('multicam name; needed only when there are several') }, ['at', 'angle'], (a, app) => switchTo(app, a));
  def('multicam_auto', 'Switch camera angles automatically, either to the angle whose own microphone is loudest in each section (who is speaking) or by taking turns at an interval.', { by: S('how to choose', { enum: ['loudness', 'interval'] }), every: N('length of a section in seconds', 0.5, 600), from: N('timeline seconds', 0), to: N('timeline seconds', 0), multicam: S('multicam name; needed only when there are several') }, [], (a, app) => auto(app, a));
}

function dialog(app, x) {
  let name = null, off = () => {};
  const box = h('div', {});
  const m = modal('Multicam', box, { onclose: () => off() });
  // The timeline and the preview stay usable behind this window, so the playhead can be moved while switching.
  Object.assign(m.el.style, { background: 'transparent', pointerEvents: 'none', alignItems: 'flex-end', justifyContent: 'flex-end' });
  m.el.firstElementChild.style.pointerEvents = 'auto';
  const call = async (tool, args, label) => { try { const { callTool } = await import('./tools.js'), run = () => callTool(app, tool, args); return await (label ? app.busy(label, run) : run()); } catch (e) { app.toast(e.message, true); } };
  const at = () => clock(app.player.time, app.project.fps);
  const cutTo = async (angle) => { await call('multicam_switch', { at: app.player.time, angle, ...(name && { multicam: name }) }); };
  const key = (e) => {
    if (!name || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('input,select,textarea')) return;
    const n = +e.key; if (n >= 1 && n <= angles(app.project, name).reduce((q, a) => Math.max(q, a.angle), 0)) { e.preventDefault(); e.stopPropagation(); cutTo(n); }
  };
  addEventListener('keydown', key, true);
  off = () => removeEventListener('keydown', key, true);
  const switcher = () => {
    const names = [...multicams(app.project).keys()], list = angleList(app.project, name), o = { by: 'loudness', every: 2 };
    fill(box,
      names.length > 1 && field('Multicam', select(names.map((n) => [n, n]), name, (v) => { name = v; switcher(); })),
      h('p', { class: 'dim' }, 'Move the playhead, then press an angle (or its number key) to show it from there.'),
      h('div', { class: 'row tools' }, list.map((a) => h('button', { class: 'btn', title: a.name, onclick: () => cutTo(a.angle) }, `Angle ${a.angle}`))),
      h('div', { class: 'row tools' }, h('button', { class: 'btn', onclick: () => app.player.toggle() }, 'Play or pause'), h('button', { class: 'btn', onclick: () => app.undo() }, 'Undo')),
      field('Automatic', select([['loudness', 'Loudest microphone'], ['interval', 'Take turns']], o.by, (v) => { o.by = v; })),
      field('Seconds per section', h('input', { type: 'number', min: 0.5, max: 600, step: 0.5, value: o.every, onchange: (e) => { o.every = Math.min(600, Math.max(0.5, +e.target.value || 2)); } })),
      h('div', { class: 'row end' }, h('button', { class: 'btn', onclick: () => { name = null; setup(); } }, 'New multicam'), h('button', { class: 'btn hot', onclick: async () => { const r = await call('multicam_auto', { multicam: name, by: o.by, every: o.every }, 'Switching angles'); if (r) app.toast(`${r.switches.length} sections set`); } }, 'Switch automatically')),
    );
  };
  const setup = () => {
    const p = app.project, video = (id) => p.media.find((q) => q.id === id)?.kind === 'video';
    const picked = p.clips.filter((c) => app.sel.has(c.id) && c.type === 'media' && video(c.mediaId) && !readLabel(c.label) && p.tracks.find((k) => k.id === c.trackId).type === 'video');
    const fromClips = picked.length >= 2, items = fromClips ? picked.map((c) => [c.id, `${p.media.find((q) => q.id === c.mediaId).name} at ${clock(c.start, p.fps)}`]) : p.media.filter((q) => q.kind === 'video').map((q) => [q.id, q.name]);
    const on = new Set(fromClips ? items.slice(0, MAX).map((q) => q[0]) : []);
    let sync = 'audio';
    fill(box,
      h('p', { class: 'dim' }, fromClips ? 'The selected clips become the angles.' : 'Tick 2 to 6 videos of the same event, or select clips on the timeline first.'),
      items.map(([id, label]) => h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: on.has(id), onchange: (e) => (e.target.checked ? on.add(id) : on.delete(id)) }), label)),
      field('Line up by', select([['audio', 'Sound'], ['start', 'Start of each clip']], sync, (v) => { sync = v; })),
      h('div', { class: 'row end' }, multicams(p).size > 0 && h('button', { class: 'btn', onclick: () => { name = [...multicams(app.project).keys()].at(-1); switcher(); } }, 'Back to switching'),
        h('button', { class: 'btn hot', onclick: async (e) => {
          const b = e.currentTarget, chosen = items.map((q) => q[0]).filter((id) => on.has(id)); b.disabled = true;
          const r = await call('create_multicam', { [fromClips ? 'clipIds' : 'mediaIds']: chosen, sync }, 'Lining up the angles'); b.disabled = false; if (!r) return;
          const bad = r.angles.filter((a) => a.warning); if (bad.length) app.toast(bad.map((a) => `Angle ${a.angle}: ${a.warning}`).join('. '), true);
          name = r.name; app.select([]); switcher();
        } }, 'Sync')),
    );
  };
  const have = [...multicams(app.project).keys()];
  if (have.length && [...app.sel].length < 2) { name = have.at(-1); switcher(); } else if (have.length && app.project.clips.some((c) => app.sel.has(c.id) && readLabel(c.label))) { name = readLabel(app.project.clips.find((c) => app.sel.has(c.id) && readLabel(c.label)).label).name; switcher(); } else setup();
  return m;
}

export function actions(app, ui, A, x) {
  return { multicam: A('Multicam…', '', () => dialog(app, x), () => app.project.media.some((m) => m.kind === 'video')) };
}
export const menus = { Tools: ['multicam'] };

export async function selftests(ctx) {
  const { app, test, ok, near, fresh, mk, pix, wait, callTool } = ctx;
  const video = (name, color, seconds, sound) => mk(name, '-f', 'lavfi', '-i', `color=${color}:s=640x360:r=30:d=${seconds}`, '-f', 'lavfi', '-i', `aevalsrc='${sound}':d=${seconds}`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac');
  const load = async (paths) => { fresh(); return (await app.importFiles(paths)).map((q) => q.id); };
  const beeps = (t) => `0.6*sin(2*PI*700*${t})*(between(${t},0.3,0.5)+between(${t},1.1,1.2)+between(${t},1.9,2.4)+between(${t},3.3,3.45)+between(${t},4.6,5.0)+between(${t},5.7,5.8)+between(${t},6.9,7.3))`;
  const color = async (t) => { const [r, g, b] = (await pix(app.project, t))(0.5, 0.5); return r > 180 && g > 180 && b < 90 ? 'yellow' : r > 180 && g < 90 && b < 90 ? 'red' : g > 90 && r < 90 && b < 90 ? 'green' : b > 180 && r < 90 ? 'blue' : `${r},${g},${b}`; };
  const shows = async (list) => { for (const [t, c] of list) { const got = await color(t); ok(got === c, `at ${t} s expected ${c}, got ${got}`); } };
  await test('multicam lines angles up by sound and switches without deleting', async () => {
    const ids = await load([await video('mc-a.mp4', 'red', 8, beeps('t')), await video('mc-b.mp4', 'green', 6.5, beeps('(t+1.5)'))]);
    const r = await callTool(app, 'create_multicam', { mediaIds: ids }), b = r.angles[1];
    ok(b.method === 'audio', 'not synced by sound: ' + JSON.stringify(b)); near(b.offset, 1.5, 0.05, 'offset'); near(b.start - r.angles[0].start, 1.5, 0.05, 'position');
    const sound = () => app.project.clips.filter((c) => !c.muted && !c.disabled);
    ok(sound().length === 1 && app.project.tracks.find((k) => k.id === sound()[0].trackId).type === 'audio', 'only the separate sound should play');
    await shows([[1, 'red'], [2.5, 'red'], [6, 'red']]);
    await callTool(app, 'multicam_switch', { at: 3, angle: 2 }); await shows([[2.8, 'red'], [3.2, 'green'], [7, 'green']]);
    await callTool(app, 'multicam_switch', { at: 5, angle: 1 }); await shows([[4.5, 'green'], [5.5, 'red'], [7.8, 'red']]);
    // A new switch stops at the next one, and the angles switched off are still there.
    const s = await callTool(app, 'multicam_switch', { at: 2, angle: 2 }); near(s.to, 3, 0.04, 'switch end'); await shows([[1.8, 'red'], [2.5, 'green'], [5.5, 'red']]);
    let refused = false; try { await callTool(app, 'multicam_switch', { at: 0.5, angle: 2 }); } catch { refused = true; } ok(refused, 'an angle without footage was accepted');
    ok(sound().length === 1, 'switching changed the sound');
    app.undo(); await shows([[2.5, 'red'], [3.5, 'green']]);
    app.select([]); app.actions.multicam.run(); app.player.seek(6); await wait(100);
    const button = [...document.querySelectorAll('.modal button')].find((q) => q.textContent === 'Angle 2'); ok(button, 'no angle buttons'); button.click(); await wait(300);
    await shows([[6.5, 'green']]); document.querySelector('.modal header button').click(); ok(!document.querySelector('.modal'), 'window did not close');
    return `offset ${b.offset} s, confidence ${b.confidence}`;
  });
  await test('multicam switches to the loudest angle and takes turns', async () => {
    const level = (first, then) => `sin(2*PI*500*t)*(${first}*lt(t,3)+${then}*gte(t,3))`;
    const ids = await load([await video('mc-loud-a.mp4', 'blue', 6, level(0.7, 0.05)), await video('mc-loud-b.mp4', 'yellow', 6, level(0.05, 0.7))]);
    // Made from clips already on the timeline, which are moved instead of added again.
    const clipIds = ids.map((mediaId) => app.exec('add_clip', { mediaId, start: 0 }).id);
    await callTool(app, 'create_multicam', { clipIds, sync: 'start', name: 'Talk' });
    ok(clipIds.every((q) => app.project.clips.some((c) => c.id === q && c.label.startsWith('Talk · Cam '))), 'the clips were not reused');
    const r = await callTool(app, 'multicam_auto', { by: 'loudness', every: 1.5 });
    ok(r.switches.length === 2 && r.switches[0].angle === 1 && r.switches[1].angle === 2, JSON.stringify(r.switches)); await shows([[1.5, 'blue'], [4.5, 'yellow']]);
    await callTool(app, 'multicam_auto', { by: 'interval', every: 2 }); await shows([[1, 'blue'], [3, 'yellow'], [5, 'blue']]);
  });
}
