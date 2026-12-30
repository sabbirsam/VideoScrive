// Feature: show and record the editor itself, so an AI can make tutorials and promos of real editing.
// record_editor records VideoScrive's own window; ui_show moves around the interface (tabs, selection, timeline zoom,
// playback, the AI chat) with pauses, so the recording shows each step.
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export function register(kit) {
  const { def, S, N, B, find, projectDuration } = kit;
  def('record_editor', 'Record VideoScrive\'s own window into a video (for tutorials and promos of the editor). start, then do the edits and ui_show steps to show, then stop: the recording is imported into the project media of the project open at that moment.', { action: S('start or stop', { enum: ['start', 'stop', 'status'] }), fps: N('frames a second, normally 30', 10, 60), name: S('file name') }, ['action'], async (a, app) => {
    if (a.action === 'start') return host.call('demo:start', { fps: a.fps || 30, name: a.name || 'editor' });
    if (a.action === 'status') return host.call('demo:status');
    const m = await host.call('demo:stop'), { mediaId } = app.exec('add_media', { media: m }); return { mediaId, file: m.path, seconds: Math.round(m.seconds * 10) / 10 };
  });
  def('ui_show', 'Move around the editor interface so a person or a recording sees it: open library and settings tabs, select clips, move the playhead, play for a while, zoom the timeline, open the AI tab views, mark an area, or send a request to the editor\'s own AI chat. Steps run in order; each can wait afterwards.', { steps: { type: 'array', items: { type: 'object', properties: {
    library: S('library tab', { enum: ['media', 'stock', 'audio', 'text', 'transitions', 'effects', 'looks', 'shapes', 'templates', 'record'] }), side: S('settings tab, for example video, audio, speed, animation, color, ai'), aiView: S('AI tab view', { enum: ['chat', 'prompt', 'mcp', 'skill'] }),
    sub: S('sub-tab of the settings tab, for example basic, mask, tracking, denoise, rooms'), select: { type: 'array', items: S('clip id') }, seek: N('playhead seconds', 0), play: N('play for this many seconds, then pause', 0.1, 120),
    zoom: S('timeline zoom', { enum: ['in', 'out', 'fit'] }), times: N('how many zoom steps, normally 1', 1, 10), mark: { type: 'object', properties: { x: N('left', 0, 1), y: N('top', 0, 1), w: N('width', 0.01, 1), h: N('height', 0.01, 1) }, additionalProperties: false, description: 'draw a marked area on the picture' },
    ask: S('send this text to the editor\'s own AI chat and wait until it finishes'), talk: N('press the voice button, listen this many seconds, then let the AI act on what was said', 1, 30), menu: S('open a menu by name, for example Tools or AI, and close it again'), fullscreen: B('enter (true) or leave (false) full screen preview'), click: S('CSS selector of a button or control to click (for tests and demos)'), choose: { type: 'object', properties: { selector: S('CSS selector of a select box'), value: S('option value') }, required: ['selector', 'value'], additionalProperties: false }, open: S('open a window for a while, then close it', { enum: ['export', 'ai_settings', 'about', 'recorder', 'packs', 'shortcuts', 'home'] }), openFor: N('seconds to keep it open, normally 3; 0 leaves it open', 0, 20), wait: N('seconds to wait after this step, normally 0.8', 0, 30) }, additionalProperties: false } } }, ['steps'], async (a, app) => {
    const done = [];
    for (const s of a.steps) {
      if (s.library) { app.tab = s.library; app.emit('lib'); }
      if (s.side) app.ui.panel(s.side, s.sub); else if (s.sub && app.side) app.ui.panel(app.side, s.sub);
      if (s.aiView) { app.aiView = s.aiView; app.ui.panel('ai'); app.emit('side'); }
      if (s.select) app.select(s.select.filter((id) => app.project.clips.some((c) => c.id === id)));
      if (s.seek != null) app.player.seek(s.seek);
      if (s.zoom) for (let i = 0; i < (s.times || 1); i++) { s.zoom === 'fit' ? app.timeline.fit() : app.timeline.zoom(s.zoom === 'in' ? 1.5 : 1 / 1.5); await wait(120); }
      if (s.mark) app.exec('add_mark', { time: app.player.time, rect: s.mark, note: 'shown' });
      if (s.menu) { const b = [...document.querySelectorAll('.menubar button')].find((x) => x.textContent.trim() === s.menu); b?.click(); await wait(900); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); document.querySelectorAll('.menu').forEach((m) => m.remove()); }
      if (s.fullscreen === true && !document.fullscreenElement) await app.ui.fullscreen(); if (s.fullscreen === false && document.fullscreenElement) await document.exitFullscreen();
      if (s.click) { const el = [...document.querySelectorAll(s.click)].pop(); if (!el) throw new Error('Nothing matches ' + s.click); el.click(); await wait(300); }
      if (s.choose) { const el = [...document.querySelectorAll(s.choose.selector)].pop(); if (!el) throw new Error('Nothing matches ' + s.choose.selector); el.value = /^#\d+$/.test(s.choose.value) ? el.options[+s.choose.value.slice(1)]?.value ?? '' : s.choose.value; el.dispatchEvent(new Event('change', { bubbles: true })); await wait(400); }
      if (s.open) { if (s.open === 'export') app.ui.exportDialog(); else if (s.open === 'about') app.actions.about.run(); else if (s.open === 'recorder') app.actions.screenRecorder.run(); else if (s.open === 'packs') app.actions.managePacks.run(); else if (s.open === 'shortcuts') app.ui.shortcuts(); else if (s.open === 'home') { await app.home(); await wait((s.openFor ?? 3) * 1000); continue; } else app.ui.aiSettings(); if (s.openFor === 0) { await wait(800); } else { await wait((s.openFor ?? 3) * 1000); const sh = [...document.querySelectorAll('.shade')].pop(); sh?.querySelector('header button')?.click(); sh?.remove(); } }
      if (s.play) { app.player.play(); await wait(s.play * 1000); app.player.pause(); }
      if (s.ask) { app.aiView = 'chat'; app.ui.panel('ai'); await wait(300); const box = document.querySelector('.ask textarea'); if (box) { for (const ch of s.ask) { box.value += ch; await wait(18); } } box && (box.value = ''); await app.ask(s.ask); }
      if (s.talk) { app.aiView = 'chat'; app.ui.panel('ai'); await wait(300); await app.talk(); await wait(s.talk * 1000); await app.talk(); for (let i = 0; i < 600 && app.agent.running; i++) await wait(250); }
      await wait((s.wait ?? 0.8) * 1000); done.push(Object.keys(s).filter((k) => k !== 'wait').join('+'));
    }
    // What the AI chat said during these steps, so the caller sees errors or the AI's answer.
    return { done, ...(a.steps.some((x) => x.ask || x.talk) && { chat: (app.chat || []).slice(-6).map((m) => `${m.k}: ${String(m.t).slice(0, 200)}`) }) };
  });
}
export function actions() { return {}; }
export const menus = {};
export async function selftests({ test, ok, fresh, app, callTool, files, wait: w }) {
  await test('record the editor while ui_show moves around it', async () => {
    fresh(); await app.importFiles([files.bars]); const c = app.exec('add_clip', { mediaId: app.project.media[0].id, start: 0 });
    await callTool(app, 'record_editor', { action: 'start', fps: 30, name: 'test' });
    const r = await callTool(app, 'ui_show', { steps: [{ library: 'effects', wait: 0.3 }, { select: [c.id], side: 'video', wait: 0.3 }, { zoom: 'in', times: 2, wait: 0.2 }, { aiView: 'mcp', wait: 0.3 }, { seek: 1, play: 0.6, wait: 0.2 }] });
    const m = await callTool(app, 'record_editor', { action: 'stop' }), media = app.project.media.find((x) => x.id === m.mediaId);
    ok(r.done.length === 5 && media && media.width === 1920 && media.height === 1080 && m.seconds > 2, 'recording ' + JSON.stringify(m)); ok(app.tab === 'effects' && app.side === 'ai', 'ui_show did not move');
    return `${m.seconds}s recorded`;
  });
}
