// One list of actions. The menu bar, right-click menu, toolbar and keyboard all use it.
import { projectDuration, endOf, valueAt } from '../core/model.js';
import { renderStill, exportVideo, onlyRange } from './exporter.js';
import { createProject, newClip } from '../core/model.js';
import { ATTRIBUTES } from '../core/commands.js';
import { h, modal, select, field, slider, nice, askText } from './ui.js';
import { featureActions, addMenus } from './features.js';
import { exportFile, openSource, importCaptions, importTimeline, importLut, importSequence, showCredits } from './exchange.js';

export const MARKS = [['Red', '#e5484d'], ['Orange', '#f28c38'], ['Yellow', '#e8cf3a'], ['Green', '#46b34f'], ['Teal', '#35b8c4'], ['Blue', '#3f6fe0'], ['Purple', '#8a55d7'], ['Pink', '#d64fb0']];
// Shortcuts for commands that have none of their own above. Every one can be changed under Help > Keyboard shortcuts.
const MORE_KEYS = {
  keyframe: 'K', cutRange: 'Shift+X', duration: 'Ctrl+Shift+D', reverse: 'Shift+R', smooth: 'Alt+O', stabilize: 'Alt+S', enhance: 'Alt+E', cutout: 'Alt+B', faces: 'Alt+H', censor: 'Shift+H', follow: 'Alt+T', scenes: 'Alt+W', reframe: 'Alt+A',
  adjustAudio: 'Shift+G', denoise: 'Shift+N', silence: 'Alt+Q', level: 'Alt+L', beats: 'Alt+K', vocals: 'Alt+N', mixer: 'Alt+M', voiceover: 'Shift+F9', speech: 'Ctrl+Shift+T', tts: 'Alt+V', translate: 'Alt+Y', separateAudio: 'Alt+D',
  autoColor: 'Alt+J', palette: 'Shift+J', lut: 'Alt+U', compare: 'Shift+B', scopes: 'Shift+S', renderPreview: 'Shift+Enter', stop: '/', adjustment: 'Shift+A', addVideo: 'Ctrl+Alt+T', addAudio: 'Ctrl+Alt+A',
  pickAttrs: 'Ctrl+Shift+V', resetAttrs: 'Ctrl+Alt+R', replace: 'Ctrl+Shift+R', sameMark: 'Ctrl+Shift+A', locate: 'Shift+F', showFile: 'Ctrl+Shift+F', exportSelected: 'Ctrl+Shift+E', exportBatch: 'Ctrl+Alt+E', importSrt: 'Ctrl+Shift+I', exportSrt: 'Ctrl+Alt+I',
  markTime: 'Ctrl+M', suggest: 'Shift+F8', highlights: 'Alt+P', aiSettings: 'Ctrl+,', mcp: 'Ctrl+F8', home: 'Ctrl+Shift+W',
};
const db = (v) => (v <= 0.001 ? -60 : 20 * Math.log10(v)), loud = (d) => Math.min(4, d <= -60 ? 0 : 10 ** (d / 20));

export function makeActions(app, ui) {
  const p = () => app.project, ids = () => [...app.sel], t = () => app.player.time, any = () => app.sel.size > 0;
  const first = () => p().clips.find((c) => app.sel.has(c.id)), under = () => { const c = first(); return !!c && t() > c.start && t() < endOf(c); };
  const media = (c = first()) => c && p().media.find((m) => m.id === c.mediaId), onVideo = () => { const c = first(); return !!c && p().tracks.find((k) => k.id === c.trackId).type === 'video'; };
  const moving = () => ['video', 'audio'].includes(media()?.kind), film = () => onVideo() && media()?.kind === 'video', sound = () => { const m = media(); return !!m && (m.kind === 'audio' || m.hasAudio); }, picture = () => onVideo() && !!media()?.width;
  const tool = (n, a) => () => app.runTool(n, { clipId: first().id, ...a }), step = (d) => { app.player.pause(); app.player.seek(t() + d); };
  const jump = (d) => { const e = 0.5 / p().fps, l = [0, ...p().clips.flatMap((c) => [c.start, endOf(c)])].filter((x) => (x - t()) * d > e); app.player.pause(); if (l.length) app.player.seek(d > 0 ? Math.min(...l) : Math.max(...l)); };
  const nudge = (d) => { const l = p().clips.filter((c) => app.sel.has(c.id)).sort((a, b) => (b.start - a.start) * d), by = d / p().fps; if (l.some((c) => c.start + by < -1e-6)) return; app.attempt(() => app.group(() => l.forEach((c) => app.exec('move_clip', { clipId: c.id, start: Math.max(0, c.start + by) })))); };
  const copy = () => { app.clipboard = structuredClone(p().clips.filter((c) => app.sel.has(c.id))); };
  const A = (label, keys, run, on, hint) => ({ label, keys, run, hint, on: on || (() => true) });
  const isAudio = () => !!first() && !onVideo(), compound = () => first()?.type === 'compound', out = (k) => () => app.attempt(() => exportFile(app, k)), captions = () => p().clips.some((c) => c.type === 'text');
  // Auto reframe and batch export open small choosers, then call the same tools the AI uses.
  const reframe = () => { const m = modal('Auto reframe', [h('p', { class: 'dim' }, 'Changes the frame shape and moves each video clip so faces stay in view.'), h('div', { class: 'row tools' }, [['9:16', 'Vertical 9:16 (Shorts, Reels, TikTok)'], ['1:1', 'Square 1:1'], ['4:5', 'Portrait 4:5'], ['16:9', 'Wide 16:9']].map(([k, l]) => h('button', { class: 'btn', onclick: () => { m.close(); app.runTool('auto_reframe', { aspect: k }); } }, l)))]); };
  const BATCH = [['mp4 1080p', { format: 'mp4_h264', height: 1080 }], ['mp4 720p', { format: 'mp4_h264', height: 720 }], ['mp4 4K (H.265)', { format: 'mp4_h265', height: 2160 }], ['WebM 1080p', { format: 'webm', height: 1080 }], ['GIF 480p', { format: 'gif', height: 480 }], ['MP3 sound only', { format: 'mp3' }], ['WAV sound only', { format: 'wav' }]];
  const batch = () => { const on = new Set([0, 1]), boxes = BATCH.map(([l], i) => h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: on.has(i), onchange: (e) => (e.target.checked ? on.add(i) : on.delete(i)) }), l)); const m = modal('Export several versions', [h('p', { class: 'dim' }, 'They are saved one after another in Videos\\VideoScrive.'), ...boxes, h('div', { class: 'row' }, h('button', { class: 'btn hot', onclick: () => { if (!on.size) return; m.close(); app.runTool('export_batch', { jobs: [...on].sort().map((i) => BATCH[i][1]) }); } }, 'Export'))]); };
  // Hide the marked area: style, colour, how long, and whether to follow it.
  const censor = () => {
    const mark = [...p().marks].reverse().find((q) => q.rect); if (!mark) { ui.setMarking(true); return app.toast('Draw a box around what to hide, then choose Hide marked area again'); }
    const o = { style: 'blur', color: '#2060ff', strength: 0.5, when: 'all', minutes: 3, follow: false, shape: 'rect' }, from = mark.time ?? 0;
    const pickRow = (key, list) => h('div', { class: 'row tools' }, list.map(([v, l]) => { const b = h('button', { class: 'btn' + (o[key] === v ? ' on' : ''), onclick: () => { o[key] = v; b.parentNode.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); } }, l); return b; }));
    const m = modal('Hide marked area', [
      field('Style', pickRow('style', [['blur', 'Blur'], ['mosaic', 'Mosaic'], ['color_mosaic', 'Coloured mosaic'], ['frosted', 'Frosted glass'], ['erase', 'Erase (fill from around)'], ['solid', 'Solid box']])),
      field('Colour', h('input', { type: 'color', value: o.color, oninput: (e) => { o.color = e.target.value; } })), field('Shape', pickRow('shape', [['rect', 'Box'], ['ellipse', 'Oval']])),
      slider('Strength %', 50, 5, 100, 1, (v) => { o.strength = v / 100; }),
      field('How long', pickRow('when', [['all', 'To the end'], ['first', 'First minutes'], ['mark', 'From the mark to the end']])), slider('Minutes', 3, 0.1, 60, 0.1, (v) => { o.minutes = v; }),
      h('label', { class: 'row' }, h('input', { type: 'checkbox', onchange: (e) => { o.follow = e.target.checked; } }), 'Follow it, and stop when it leaves the picture'),
      h('div', { class: 'row' }, h('button', { class: 'btn hot', onclick: () => { m.close(); app.runTool('censor_area', { rect: mark.rect, style: o.style, color: o.color, strength: o.strength, shape: o.shape, follow: o.follow, ...(o.when === 'first' ? { start: 0, duration: o.minutes * 60 } : o.when === 'mark' ? { start: from } : { start: 0 }) }); } }, 'Hide it')),
    ]);
  };
  const all = {
    censor: A('Hide marked area (blur, mosaic, frosted or erase)', '', censor),
    separateAudio: A('Separate audio when adding videos', '', () => { const on = localStorage.getItem('separateAudio') !== '1'; localStorage.setItem('separateAudio', on ? '1' : '0'); app.toast(on ? 'Videos you add get their sound on its own audio track, linked to the picture' : 'Videos you add keep their sound inside the clip'); }),
    reframe: A('Auto reframe', '', reframe, () => p().clips.some((c) => media(c)?.kind === 'video')), exportBatch: A('Export several versions', '', batch, () => p().clips.length > 0),
    new: A('New project', 'Ctrl+N', ui.newProject), open: A('Open project', 'Ctrl+O', () => ui.open()), save: A('Save', 'Ctrl+S', () => app.attempt(() => ui.save())), saveAs: A('Save as', 'Ctrl+Shift+S', () => app.attempt(() => ui.save(true))),
    import: A('Import media', 'Ctrl+I', ui.importMedia), export: A('Export', 'Ctrl+E', () => ui.exportDialog()), home: A('Close project', '', ui.goHome),
    undo: A('Undo', 'Ctrl+Z', () => app.undo(), () => app.history.undoStack.length > 0), redo: A('Redo', 'Ctrl+Y', () => app.redo(), () => app.history.redoStack.length > 0),
    cut: A('Cut', 'Ctrl+X', () => { copy(); app.remove(); }, any), copy: A('Copy', 'Ctrl+C', copy, any),
    paste: A('Paste', 'Ctrl+V', () => { const r = app.run('paste_clips', { clips: structuredClone(app.clipboard), time: t() }); if (r) app.select(r.clipIds); }, () => !!app.clipboard?.length),
    duplicate: A('Duplicate', 'Ctrl+D', () => app.attempt(() => app.group(() => ids().forEach((i) => app.exec('duplicate_clip', { clipId: i })))), any), selectAll: A('Select all', 'Ctrl+A', () => app.select(p().clips.map((c) => c.id))),
    split: A('Split', 'Ctrl+B', () => app.cutAt(t()), () => app.cuttable(t()).length > 0, 'Move the playhead over a clip first'), splitAll: A('Split every track at the playhead', 'Ctrl+Shift+B', () => app.cutAt(t(), '*'), () => app.cuttable(t(), '*').length > 0, 'Move the playhead over a clip first'),
    editText: A('Edit the text on the picture', 'Shift+T', () => ui.editText(first().id), () => first()?.type === 'text', 'Select a text clip first'),
    ripple: A('Auto magnet on or off (deleting closes the gap)', 'Shift+V', () => app.setMode('ripple')), snap: A('Snapping on or off', 'N', () => app.setMode('snap')), link: A('Linked clips on or off', 'L', () => app.setMode('link')),
    prevCut: A('Go to the previous cut', 'Up', () => jump(-1)), nextCut: A('Go to the next cut', 'Down', () => jump(1)), nudgeLeft: A('Move clip one frame left', 'Alt+Left', () => nudge(-1), any), nudgeRight: A('Move clip one frame right', 'Alt+Right', () => nudge(1), any),
    speed: A('Speed', 'Ctrl+R', () => ui.panel('speed'), () => moving() || compound()),
    trimStart: A('Trim start to playhead', 'Alt+[', () => app.trim(first().id, 'start', t(), !!app.ripple), under), trimEnd: A('Trim end to playhead', 'Alt+]', () => app.trim(first().id, 'end', t(), !!app.ripple), under),
    rippleDelete: A('Ripple delete', 'Shift+Del', () => app.run('delete_clips', { clipIds: ids(), ripple: true }), any), delete: A('Delete', 'Del', () => app.remove(), () => any() || !!app.tsel),
    cropZoom: A('Crop and zoom', 'Alt+C', () => ui.panel('video', 'crop'), picture), cropFit: A('Crop to fit', 'Ctrl+F', () => app.runTool('fill_frame', { clipIds: ids() }), picture),
    rotate: A('Rotate 90° clockwise', 'Ctrl+Alt+Right', () => { const c = first(); app.run('set_clip', { clipIds: [c.id], props: { rotation: (valueAt(c, 'rotation', 0) + 90) % 360 } }); }, onVideo),
    reverse: A('Reverse', '', tool('reverse_clip'), moving), freeze: A('Freeze frame', 'Alt+F', () => app.runTool('freeze_frame', { clipId: first().id, time: t() }), () => film() && under()), smooth: A('Smooth slow motion', '', tool('smooth_slow_motion'), film), stabilize: A('Stabilize', '', tool('stabilize_clip'), film),
    adjustAudio: A('Adjust audio', '', () => ui.panel('audio'), sound), detach: A('Detach audio', 'Ctrl+Alt+D', () => app.run('detach_audio', { clipId: first().id }), () => sound() && onVideo()),
    denoise: A('Reduce noise', '', () => { const on = !first().denoise; if (app.run('set_clip', { clipIds: ids(), denoise: on })) app.toast(on ? 'Noise reduction on' : 'Noise reduction off'); }, sound),
    speech: A('Speech to text', '', tool('transcribe', { addCaptions: true }), sound), silence: A('Remove silence', '', tool('remove_silence'), sound), level: A('Even out volume', '', tool('level_volume'), sound), beats: A('Mark beats', '', tool('find_beats', { addMarkers: true }), sound),
    gain: A('Audio gain', 'G', () => gainDialog(), sound),
    copyAttrs: A('Copy attributes', 'Ctrl+Alt+C', () => { app.attrFrom = first().id; app.toast('Attributes copied. Select other clips, then paste them.'); }, any), pasteAttrs: A('Paste attributes', 'Ctrl+Alt+V', () => app.run('copy_attributes', { from: app.attrFrom, clipIds: ids() }), () => any() && p().clips.some((c) => c.id === app.attrFrom)),
    pickAttrs: A('Paste chosen attributes', '', () => pickAttributes(), () => any() && p().clips.some((c) => c.id === app.attrFrom)), resetAttrs: A('Reset attributes', '', () => app.run('reset_attributes', { clipIds: ids() }), any),
    rename: A('Rename', 'F2', async () => { const c = first(), n = await askText('Rename clip', 'Name', c.label || media()?.name || ''); if (n != null) app.run('set_clip', { clipIds: [c.id], label: n }); }, any), sameMark: A('Select all with this color', '', () => app.select(p().clips.filter((c) => (c.mark || '') === (first().mark || '')).map((c) => c.id)), () => !!first()?.mark),
    duration: A('Duration', '', async () => { const c = first(), n = parseFloat(await askText(moving() ? 'Duration in seconds (changes the speed)' : 'Duration in seconds', 'Seconds', c.duration.toFixed(2))); if (!(n > 0)) return; moving() || compound() ? app.run('set_speed', { clipId: c.id, speed: Math.min(16, Math.max(0.1, (c.duration * c.speed) / n)) }) : app.run('trim_clip', { clipId: c.id, end: c.start + n }); }, any),
    keyframe: A('Add keyframes at the playhead', '', () => { const c = first(), lt = +(t() - c.start).toFixed(4); app.attempt(() => app.group(() => ['x', 'y', 'scale', 'rotation', 'opacity'].forEach((k) => app.exec('set_keyframes', { clipId: c.id, prop: k, keyframes: [...(c.keyframes[k] || []).filter((f) => Math.abs(f.t - lt) > 0.5 / p().fps), { t: lt, v: valueAt({ ...c, off: null }, k, lt), ease: 'ease' }] })))); }, () => under() && onVideo()),
    palette: A('AI color match', '', () => matchDialog(), () => picture() && p().clips.some((c) => c.id !== first().id && media(c)?.width)), matchFrame: A('Match frame', 'F', () => { const c = first(); openSource(app, media(), c.in + Math.max(0, Math.min(c.duration, t() - c.start)) * c.speed); }, () => !!media()), locate: A('Show in the library', '', () => ui.locate(first().mediaId), () => !!media()), showFile: A('Show the file in its folder', '', () => host.call('shell:show', media().path), () => !!media()),
    suggest: A('Smart editing suggestions (AI)', '', () => { ui.panel('ai'); app.ask('Look at a few frames of the selected clip and suggest three edits that would improve it. Do not change anything yet.'); }, any), highlights: A('Let the AI cut the best parts', '', () => { ui.panel('ai'); app.ask('Make a rough cut of the selected clip: transcribe it if it has speech, look at a few frames, then keep only the best parts and close the gaps.'); }, moving),
    setIn: A('Set in point', 'I', () => app.run('set_range', { start: t() })), setOut: A('Set out point', 'O', () => app.run('set_range', { end: t() }), () => t() > 0), selectRange: A('Set in and out around the clip', 'X', () => { const l = p().clips.filter((c) => app.sel.has(c.id)); app.run('set_range', { start: Math.min(...l.map((c) => c.start)), end: Math.max(...l.map(endOf)) }); }, any), clearRange: A('Clear in and out points', 'Alt+X', () => app.run('set_range', {}), () => !!p().range),
    cutRange: A('Cut out the in-out range and close the gap', '', () => { const r = p().range; app.attempt(() => app.group(() => { app.exec('delete_ranges', { ranges: [r] }); app.exec('set_range', {}); })); app.player.seek(r.start); }, () => !!p().range), playRange: A('Play from in to out', 'Ctrl+Space', () => app.player.playRange(), () => !!p().range),
    renderPreview: A('Render a smooth preview', '', () => app.attempt(renderPreview), () => projectDuration(p()) > 0), mixer: A('Audio mixer', '', () => ui.mixer()), compare: A('Show before and after', '', () => { app.compare = !app.compare; app.player.invalidate(); app.emit('side'); }),
    select: A('Select tool', 'V', () => ui.setTool('select')), blade: A('Quick split tool', 'C', () => ui.setTool(app.tool === 'blade' ? 'select' : 'blade')), rangeTool: A('Range tool', 'R', () => ui.setTool(app.tool === 'range' ? 'select' : 'range')), mcp: A('Connect AI apps (MCP)', '', () => ui.mcp()), mute: A('Mute', 'Ctrl+Shift+M', () => app.run('set_clip', { clipIds: ids(), muted: !first().muted }), sound),
    replace: A('Replace clip', '', ui.replaceClip, () => !!media()), disable: A('Disable clip', 'E', () => app.run('set_clip', { clipIds: ids(), disabled: !first().disabled }), any), exportSelected: A('Export selected clips', '', () => ui.exportDialog(ids()), any),
    autoColor: A('Auto color', '', tool('auto_color'), film), scenes: A('Split at scene cuts', '', tool('find_scenes', { split: true }), film),
    follow: A('Track the marked subject', '', () => { const c = first(), k = [...p().marks].reverse().find((q) => q.rect); if (!k) return app.toast('First press Mark area under the preview and draw a box around the subject', true); app.runTool('track_subject', { clipId: c.id, rect: k.rect, start: Math.max(c.start, k.time) }); }, film),
    vocals: A('AI vocal remover', '', () => { if (!onVideo()) return tool('remove_vocals')(); const d = app.run('detach_audio', { clipId: first().id }); if (d) app.runTool('remove_vocals', { clipId: d.id }); }, sound), enhance: A('Enhance video', '', tool('enhance_video'), film), cutout: A('Remove background', '', tool('remove_background'), picture), faces: A('Hide faces with mosaic', '', tool('hide_faces'), picture), lut: A('Import LUT', '', () => app.attempt(() => importLut(app)), onVideo),
    compound: A('Create compound clip', 'Alt+G', () => { const r = app.run('make_compound', { clipIds: ids() }); if (r) app.select([r.id]); }, any), openCompound: A('Break apart compound clip', 'Alt+Shift+G', () => { const r = app.run('open_compound', { clipId: first().id }); if (r) app.select(r.clipIds); }, compound),
    group: A('Group clips', 'Ctrl+G', () => app.run('group_clips', { clipIds: ids() }), () => app.sel.size > 1), ungroup: A('Ungroup clips', 'Ctrl+Shift+G', () => app.run('group_clips', { clipIds: ids(), off: true }), () => !!first()?.group),
    tts: A('Text to speech', '', () => { app.tab = 'audio'; app.emit('lib'); document.querySelector('.tts textarea')?.focus(); }), translate: A('AI translation of captions', '', () => ui.translate(), captions),
    importSrt: A('Import captions (SRT, VTT)', '', () => app.attempt(() => importCaptions(app))), importEdl: A('Import timeline (EDL, XML)', '', () => app.attempt(() => importTimeline(app))), sequence: A('Import numbered pictures', '', () => app.attempt(() => importSequence(app))), exportSrt: A('Save captions (SRT)', '', out('srt'), captions), exportEdl: A('Save cut list (EDL)', '', out('edl')), exportXml: A('Save timeline (XML)', '', out('xml')), credits: A('Stock media credits', '', () => showCredits(app)),
    scopes: A('Video scopes', '', () => ui.toggleScopes()),
    text: A('Add text', 'Ctrl+T', () => app.run('add_text', { content: 'Your text', start: t() })), adjustment: A('Add adjustment layer', '', () => app.run('add_adjustment', { start: t(), duration: 5 })), addVideo: A('Add video track', '', () => app.run('add_track', { type: 'video' })), addAudio: A('Add audio track', '', () => app.run('add_track', { type: 'audio' })),
    marker: A('Add marker', 'M', () => app.run('add_marker', { time: t() })), markArea: A('Mark an area for the AI', 'Shift+M', () => ui.setMarking(!app.marking)),
    markTime: A('Mark a time range for the AI', '', () => { const c = first(); app.run('add_mark', c ? { time: c.start, end: endOf(c) } : { time: t(), end: t() + 2 }); }),
    voice: A('Talk to the AI', 'F9', () => ui.talk()), ai: A('AI editor', 'F8', () => ui.panel('ai')), aiSettings: A('AI and speech settings', '', () => ui.aiSettings()), keys: A('Keyboard shortcuts', 'F1', ui.shortcuts), voiceover: A('Record voiceover', '', () => ui.record('voice')),
    play: A('Play or pause', 'Space', () => app.player.toggle()), stop: A('Stop', '', () => { app.player.pause(); app.player.seek(0); }), prev: A('Previous frame', 'Left', () => step(-1 / p().fps)), next: A('Next frame', 'Right', () => step(1 / p().fps)), back: A('Back one second', 'Shift+Left', () => step(-1)), ahead: A('Forward one second', 'Shift+Right', () => step(1)), start: A('Go to start', 'Home', () => app.player.seek(0)), end: A('Go to end', 'End', () => app.player.seek(projectDuration(p()))),
    zoomIn: A('Zoom timeline in', 'Ctrl+=', () => app.timeline.zoom(1.4)), zoomOut: A('Zoom timeline out', 'Ctrl+-', () => app.timeline.zoom(1 / 1.4)), fit: A('Fit timeline to window', 'Shift+Z', () => app.timeline.fit()), full: A('Full screen preview', 'Alt+Enter', ui.fullscreen),
    snapshot: A('Take a snapshot', 'Ctrl+Alt+S', () => app.attempt(async () => { const b = await renderStill(p(), t(), Math.max(p().width, p().height)), f = await host.call('media:record', { bytes: new Uint8Array(await b.arrayBuffer()), ext: 'jpg' }); await app.importFiles([f]); app.toast('Snapshot added to your media'); }), () => projectDuration(p()) > 0),
    deselect: A('Clear selection', 'Escape', () => { if (app.marking) ui.setMarking(false); app.select([]); }),
  };
  function gainDialog() {
    const c = first(), l = ids().filter((i) => { const m = media(p().clips.find((x) => x.id === i)); return m && (m.kind === 'audio' || m.hasAudio); }); let how = 'add', v = 0;
    const m = modal('Audio gain', [h('p', { class: 'dim' }, `Now ${db(c.props.volume ?? 1).toFixed(1)} dB`), field('Do this', select([['add', 'Raise or lower by'], ['set', 'Set to']], how, (x) => { how = x; })), slider('dB', 0, -60, 12, 0.5, (x) => { v = x; }), h('div', { class: 'row end' }, h('button', { class: 'btn', onclick: () => { m.close(); app.runTool('level_volume', { clipId: c.id }); } }, 'Even out to -16 LUFS'), h('button', { class: 'btn hot', onclick: () => { m.close(); app.attempt(() => app.group(() => l.forEach((i) => app.exec('set_clip', { clipIds: [i], props: { volume: loud(how === 'set' ? v : db(p().clips.find((x) => x.id === i).props.volume ?? 1) + v) } })))); } }, 'OK'))]);
  }
  function pickAttributes() {
    const on = new Set(Object.keys(ATTRIBUTES)), m = modal('Paste chosen attributes', [...on].map((k) => h('label', { class: 'row check' }, h('input', { type: 'checkbox', checked: true, onchange: (e) => (e.target.checked ? on.add(k) : on.delete(k)) }), { transform: 'Position, size, crop and mask', compositing: 'Opacity and blend mode', color: 'Color', audio: 'Sound', effects: 'Effects', animation: 'Animation' }[k])).concat(h('div', { class: 'row end' }, h('button', { class: 'btn hot', onclick: () => { m.close(); if (on.size) app.run('copy_attributes', { from: app.attrFrom, clipIds: ids(), what: [...on] }); } }, 'Paste'))));
  }
  function matchDialog() {
    const c = first(), l = p().clips.filter((x) => x.id !== c.id && media(x)?.width); let to = (l.find((x) => app.sel.has(x.id)) || l[0]).id, k = 1;
    const m = modal('Match the color of another clip', [field('Copy from', select(l.map((x) => [x.id, `${x.label || media(x).name} at ${x.start.toFixed(1)}s`]), to, (v) => { to = v; })), slider('Strength %', 100, 0, 100, 1, (v) => { k = v / 100; }), h('div', { class: 'row end' }, h('button', { class: 'btn hot', onclick: () => { m.close(); app.runTool('match_color', { clipId: c.id, referenceClipId: to, strength: k }); } }, 'Match'))]);
  }
  // Makes one video file of the timeline, so heavy effects play smoothly. The next edit goes back to live playback.
  async function renderPreview() {
    const of = p(), out = await host.call('media:temp', 'mp4'), file = await app.busy('Rendering preview', (pr, job) => exportVideo(of, { format: 'mp4_h264', quality: 'good', height: Math.min(720, of.height), out, hardware: true }, pr, job)); if (!file) return;
    const m = { ...(await host.call('media:probe', file)), id: 'rendered' }, q = createProject({ width: of.width, height: of.height, fps: of.fps }); q.media = [m]; q.clips = [newClip(q, { trackId: 't1', mediaId: m.id, start: 0, duration: projectDuration(of) })];
    if (of !== p()) return app.toast('The project changed while rendering, so the preview was not used'); app.rendered = { of, project: q }; app.player.invalidate(); app.toast('Smooth preview is ready');
  }
  // The user's own shortcuts replace the built-in ones.
  Object.assign(all, featureActions(app, ui, A, { h, modal, select, field, slider, nice, askText, p, ids, first, media, any, t }));
  for (const [k, v] of Object.entries(all)) v.normal = v.keys ||= MORE_KEYS[k] || '';
  // A key the user gave to one command is taken away from the command that has it by default.
  try { const own = Object.entries(JSON.parse(localStorage.getItem('shortcuts') || '{}')).filter(([k]) => all[k]); for (const [, v] of own) if (v) for (const a of Object.values(all)) if (a.keys === v) a.keys = ''; for (const [k, v] of own) all[k].keys = v; } catch {} return all;
}
const SPEEDS = [0.25, 0.5, 1, 1.5, 2, 4, 8];
export const speedMenu = (app) => SPEEDS.map((s) => [s === 1 ? 'Normal' : `${s}x`, () => app.run('set_speed', { clipId: [...app.sel][0], speed: s })]);
// Same order as the clip menu people know from other editors: edit, AI, crop, speed, sound, clip, colour.
export const CLIP_MENU = ['cut', 'copy', 'paste', 'duplicate', 'editText', null, 'split', 'trimStart', 'trimEnd', 'rippleDelete', 'delete', null, 'suggest', 'ROUGH', 'ATTRS', null, 'cropZoom', 'cropFit', 'rotate', null, 'SPEED', 'reverse', null, 'adjustAudio', 'detach', 'vocals', 'speech', 'translate', 'gain', 'TRACK', 'mute', null, 'compound', 'openCompound', 'group', 'ungroup', 'replace', 'disable', 'exportSelected', null, 'palette', 'CSPACE', 'COLORS', 'VIDEO', null, 'keyframe', 'selectRange', 'matchFrame', 'rename', 'MARK', 'sameMark', 'locate', 'showFile'];
export const MENUS = {
  File: ['new', 'open', 'save', 'saveAs', null, 'import', 'sequence', 'importSrt', 'importEdl', null, 'export', 'exportBatch', 'exportSrt', 'exportEdl', 'exportXml', null, 'credits', 'home'],
  Edit: ['undo', 'redo', null, 'separateAudio', null, 'cut', 'copy', 'paste', 'duplicate', 'selectAll', 'ATTRS', null, 'split', 'splitAll', 'trimStart', 'trimEnd', 'delete', 'rippleDelete', 'nudgeLeft', 'nudgeRight', null, 'ripple', 'snap', 'link', null, 'setIn', 'setOut', 'selectRange', 'clearRange', 'cutRange', null, 'compound', 'openCompound', 'group', 'ungroup', 'disable', 'replace'],
  Tools: ['text', 'adjustment', 'addVideo', 'addAudio', null, 'cropZoom', 'cropFit', 'autoColor', 'stabilize', 'enhance', 'cutout', 'faces', 'lut', 'palette', 'follow', 'censor', 'reframe', 'scenes', null, 'select', 'blade', 'rangeTool', null, 'tts', 'speech', 'detach', 'denoise', 'silence', 'level', 'beats', 'vocals', 'gain', 'mixer', 'voiceover'],
  View: ['play', 'playRange', 'prev', 'next', 'prevCut', 'nextCut', 'start', 'end', null, 'zoomIn', 'zoomOut', 'fit', null, 'renderPreview', 'compare', 'snapshot', 'scopes', 'full'],
  AI: ['ai', 'voice', 'markArea', 'censor', 'markTime', 'translate', 'suggest', 'highlights', null, 'mcp', 'aiSettings'],
  Help: ['keys'],
};
addMenus(MENUS);
const SUBMENUS = {
  SPEED: ['Speed', (app) => [...speedMenu(app), null, ...menuItems(app, ['duration', 'reverse', 'freeze', 'smooth'])]], ROUGH: ['Rough cut', ['silence', 'scenes', 'highlights']], ATTRS: ['Attributes', ['copyAttrs', 'pasteAttrs', 'pickAttrs', 'resetAttrs']], VIDEO: ['Video tools', ['stabilize', 'enhance', 'cutout', 'faces', 'follow']],
  AUDIO: ['Audio', ['adjustAudio', 'gain', 'mute', null, 'detach', 'denoise', 'vocals', 'level', 'beats', 'speech', 'translate']], COLORS: ['Color', ['autoColor', 'palette', 'lut']],
  // Which sound track of the file the clip plays, for files with more than one.
  // Colour space: read from each file automatically; the finished video is always Rec. 709 (standard HD).
  CSPACE: ['Color space', (app) => { const c = app.project.clips.find((x) => app.sel.has(x.id)), m = c && app.project.media.find((q) => q.id === c.mediaId), guess = !m?.width ? 'none (no picture)' : m.height >= 720 ? 'Rec. 709 (HD)' : 'Rec. 601 (SD)', say = () => app.toast(`This file is read as ${guess}, chosen automatically from the file. Export is always Rec. 709 (standard HD), so player and export match.`); return [[`✓ Automatic: ${guess}`, say], ['Export: Rec. 709 (SDR)', say]]; }],
  TRACK: ['Audio track', (app) => { const c = app.project.clips.find((x) => app.sel.has(x.id)), m = c && app.project.media.find((q) => q.id === c.mediaId), l = m?.audioStreams || []; return l.length > 1 ? l.map((s, i) => [`${i === (c.audioStream || 0) ? '✓ ' : ''}Track ${i + 1}${s.language ? ' (' + s.language + ')' : ''}${s.title ? ' ' + s.title : ''}`, () => app.run('set_clip', { clipIds: [c.id], audioStream: i })]) : [['Only one sound track', () => {}, false]]; }],
  MARK: ['Color mark', (app) => [...MARKS.map(([l, v]) => [l, () => app.run('set_clip', { clipIds: [...app.sel], mark: v }), true, '', v]), null, ['No color', () => app.run('set_clip', { clipIds: [...app.sel], mark: '' })]]],
};
export function menuItems(app, names) { return names.map((n) => { if (!n) return null; const deep = SUBMENUS[n]; if (deep) { const l = Array.isArray(deep[1]) ? menuItems(app, deep[1]) : deep[1](app); return [deep[0], l, app.sel.size > 0 && l.some((i) => i && i[2] !== false)]; } const a = app.actions[n]; return [a.label, a.run, a.on(), a.keys]; }); }
export function combo(e) {
  const k = { ' ': 'Space', ArrowLeft: 'Left', ArrowRight: 'Right', ArrowUp: 'Up', ArrowDown: 'Down', Delete: 'Del', Backspace: 'Del', '+': '=' }[e.key] || (e.key.length === 1 ? e.key.toUpperCase() : e.key);
  return `${e.ctrlKey ? 'Ctrl+' : ''}${e.altKey ? 'Alt+' : ''}${e.shiftKey && e.key !== '+' ? 'Shift+' : ''}${k}`;
}
