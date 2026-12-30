// Self tests for the clip menu, separate audio, matching the project to the first video, and the start screen.
// actions.js is loaded inside the test: importing it here would make a loop with features.js.

export async function selftests({ app, test, ok, fresh, mk, wait, files, pix }) {
  await test('media library: click, Ctrl/Shift+click, drag a box, Ctrl+A, Esc, Delete, multi drop on the timeline', async () => {
    fresh({ width: 640, height: 360, fps: 30 });
    const vids = []; for (let i = 0; i < 5; i++) vids.push(await mk(`pick${i}.mp4`, '-f', 'lavfi', '-i', `testsrc2=s=640x360:r=30:d=${1 + i}`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p'));
    const got = await app.importFiles(vids); app.tab = 'media'; app.emit('lib'); await wait(300);
    const list = document.querySelector('.lib .list'), card = (id) => list.querySelector(`.card[data-media="${id}"]`), selected = () => [...list.querySelectorAll('.card.sel')].map((c) => c.dataset.media);
    const click = (el, o = {}) => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...o }));
    const pe = (type, el, x, y, o = {}) => el.dispatchEvent(new PointerEvent(type, { button: 0, clientX: x, clientY: y, bubbles: true, cancelable: true, ...o }));
    const ids = [...list.querySelectorAll('.card[data-media]')].map((c) => c.dataset.media); ok(ids.length === 5, 'cards: ' + ids.length);
    click(card(ids[0])); ok(selected().length === 1 && selected()[0] === ids[0], 'click did not select one: ' + selected());
    click(card(ids[2]), { ctrlKey: true }); ok(selected().length === 2, 'Ctrl+click did not add: ' + selected());
    click(card(ids[4]), { shiftKey: true }); ok(selected().length === 3 && selected().includes(ids[3]) && selected().includes(ids[4]) && selected().includes(ids[2]), 'Shift+click range from the last pick: ' + selected());
    // A box from an empty spot over the first cards.
    const lr = list.getBoundingClientRect(), c0 = card(ids[0]).getBoundingClientRect(), c1 = card(ids[1]).getBoundingClientRect();
    let sx = 0, sy = 0; find: for (let y = lr.bottom - 10; y > lr.top + 10; y -= 12) for (let x = lr.right - 24; x > lr.left + 10; x -= 16) { const el = document.elementFromPoint(x, y); if (el && list.contains(el) && !el.closest('.card, button')) { sx = x; sy = y; break find; } }
    const startOn = document.elementFromPoint(sx, sy); ok(startOn && list.contains(startOn) && !startOn.closest('.card'), 'no empty spot to start a box: ' + (startOn?.className || startOn?.tagName));
    pe('pointerdown', startOn, sx, sy); pe('pointermove', window, (c0.left + c1.right) / 2, sy + 5); pe('pointermove', window, c0.left + 12, (c0.top + c0.bottom) / 2); await wait(60);
    ok(document.querySelector('.lib-box'), 'no box drawn while dragging'); await host.call('test:shot', 'media-box.png'); pe('pointerup', window, c0.left + 5, (c0.top + c0.bottom) / 2); await wait(60);
    ok(!document.querySelector('.lib-box'), 'box left behind'); ok(selected().includes(ids[0]) && selected().includes(ids[1]), 'box did not select the cards it touched: ' + selected());
    const boxed = selected().length;
    // A click on empty space clears; Ctrl+A selects all; Esc clears.
    pe('pointerdown', startOn, sx, sy); pe('pointerup', window, sx, sy); await wait(30); ok(selected().length === 0, 'empty click did not clear');
    list.focus(); list.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', ctrlKey: true, bubbles: true, cancelable: true })); ok(selected().length === 5, 'Ctrl+A: ' + selected().length);
    list.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); ok(selected().length === 0, 'Esc did not clear');
    // Right-click on a selected card offers the whole selection.
    app.selectMedia([ids[1], ids[3]]); card(ids[1]).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 300, clientY: 300 })); await wait(50);
    const mt = document.querySelector('.menu')?.textContent || ''; document.querySelector('.menu')?.close?.(); ok(/Add 2 files to the end/.test(mt) && /Remove 2 files/.test(mt), 'menu for the selection: ' + mt.slice(0, 120));
    // Dragging two selected files onto the timeline places both, one after the other.
    const vt = app.project.tracks.find((t) => t.type === 'video').id, row = document.querySelector(`.track[data-track="${vt}"]`).getBoundingClientRect(), T = app.timeline;
    const dx = T.inner.getBoundingClientRect().left + 128 + 1 * T.pps, dy = row.top + row.height / 2;
    const d = new DataTransfer(); d.setData('text/vs', 'media:' + ids[1] + ',' + ids[3]); app.dragging = { kind: 'media', id: ids[1], name: '2 files' };
    document.elementFromPoint(dx, dy).dispatchEvent(new DragEvent('dragover', { clientX: dx, clientY: dy, bubbles: true, cancelable: true, dataTransfer: d }));
    document.elementFromPoint(dx, dy).dispatchEvent(new DragEvent('drop', { clientX: dx, clientY: dy, bubbles: true, cancelable: true, dataTransfer: d }));
    for (let i = 0; i < 40 && app.project.clips.filter((c) => c.mediaId === ids[1] || c.mediaId === ids[3]).length < 2; i++) await wait(100);
    const placed = app.project.clips.filter((c) => c.mediaId === ids[1] || c.mediaId === ids[3]).sort((a, b) => a.start - b.start);
    ok(placed.length === 2 && Math.abs(placed[1].start - (placed[0].start + placed[0].duration)) < 0.05, 'multi drop: ' + JSON.stringify(placed.map((c) => [c.mediaId, c.start, c.duration])));
    // Delete removes the selected files that are not on the timeline, after asking in the app's own window.
    app.selectMedia([ids[0], ids[1], ids[2]]); list.focus(); list.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true })); await wait(100);
    const m = document.querySelector('.modal[aria-label="Remove from project"]'); ok(m && /Remove 2 files/.test(m.textContent) && /1 used on the timeline will stay/.test(m.textContent), 'confirm window: ' + (m?.textContent || 'none'));
    [...m.querySelectorAll('button')].find((b) => b.textContent === 'Remove').click(); await wait(100);
    const left = app.project.media.map((x) => x.id); ok(!left.includes(ids[0]) && !left.includes(ids[2]) && left.includes(ids[1]), 'Delete removed the wrong files: ' + left);
    await host.call('test:shot', 'media-select.png');
    return `box selected ${boxed}, multi drop placed 2, Delete removed 2 and kept the used one`;
  });
  await test('AI settings: models without a key, named keys, rename', async () => {
    const q = (s) => document.querySelector('.modal ' + s), all = (s) => [...document.querySelectorAll('.modal ' + s)], errs = [];
    const until = async (f, what) => { for (let i = 0; i < 60; i++) { if (f()) return; await wait(50); } ok(false, what); }, press = (t) => all('button').find((b) => b.textContent === t).click();
    app.ui.aiSettings(); await until(() => q('select'), 'window did not open');
    const pick = async (id) => { const s = q('select'); s.value = id; s.dispatchEvent(new Event('change')); await until(() => q('select') !== s, id + ' did not show'); }, models = () => [...all('select')[1].options].map((o) => o.value);
    for (const id of ['anthropic', 'openai', 'gemini', 'openrouter', 'groq', 'deepseek', 'mistral', 'xai', 'together']) { await pick(id); ok(models().length > 2, id + ' shows no models'); ok(all('select')[1].value && all('select')[1].value !== '*', id + ' has no model chosen'); ok(all('button').some((b) => b.textContent === 'Get a key'), id + ' has no key page'); ok(!!q('.signin') === ['anthropic', 'openrouter'].includes(id), id + ' sign in button'); }
    await pick('gemini'); q('input[aria-label="Key name"]').value = 'Studio'; q('input[type=password]').value = 'AAAAtest1111 AAAAtest2222'; press('Add key'); await until(() => all('.keyrow').length === 2, 'keys were not added');
    ok(all('.kname').map((e) => e.value).join() === 'Studio 1,Studio 2', all('.kname').map((e) => e.value).join()); const n = q('.kname'); n.value = 'Work'; n.dispatchEvent(new Event('change')); await until(() => q('.kname').value === 'Work' && q('.kname') !== n, 'rename'); await host.call('test:shot', 'ai-settings-gemini.png');
    const s = await host.call('settings:get'); ok(!JSON.stringify(s).includes('AAAAtest'), 'a key reached the page');
    for (let i = 2; i > 0; i--) { q('.keyrow button[title="Remove key"]').click(); await until(() => all('.keyrow').length === i - 1, 'remove'); }
    await pick('anthropic'); await host.call('test:shot', 'ai-settings-claude.png'); document.querySelector('.modal header button').click();
  });
  await test('clip menu has the familiar items, and detach audio works', async () => {
    const f = await mk('menu.mp4', '-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=30:d=2', '-f', 'lavfi', '-i', 'sine=440:d=2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac');
    const { CLIP_MENU, menuItems } = await import('./actions.js');
    fresh({ width: 640, height: 360 }); const [m] = await app.importFiles([f]), c = app.exec('add_clip', { mediaId: m.id, start: 0 }); app.select([c.id]);
    const items = menuItems(app, CLIP_MENU).filter(Boolean), labels = items.map((i) => i[0]), want = ['Split', 'Ripple delete', 'Crop and zoom', 'Speed', 'Reverse', 'Adjust audio', 'Detach audio', 'AI vocal remover', 'Speech to text', 'AI translation of captions', 'Audio gain', 'Audio track', 'Mute', 'Replace clip', 'Disable clip', 'Export selected clips', 'AI color match', 'Color space'];
    const miss = want.filter((w) => !labels.some((l) => l.toLowerCase().startsWith(w.toLowerCase()))); ok(!miss.length, 'missing: ' + miss.join(', ') + ' | have: ' + labels.join(', '));
    const d = items.find((i) => i[0] === 'Detach audio'); ok(d && d[2] === true && d[3] === 'Ctrl+Alt+D', 'detach not usable ' + JSON.stringify(d?.slice(2)));
    const order = want.map((w) => labels.findIndex((l) => l.toLowerCase().startsWith(w.toLowerCase()))); ok(order.every((x, i) => !i || x > order[i - 1]), 'order ' + order);
    d[1](); ok(app.project.clips.length === 2 && app.project.clips.find((x) => x.id === c.id).muted, 'detach did not separate the sound');
  });
  await test('separate audio when adding videos, and match the project to the first video', async () => {
    const f = await mk('sixty.mp4', '-f', 'lavfi', '-i', 'testsrc2=s=1280x720:r=60:d=1', '-f', 'lavfi', '-i', 'sine=300:d=1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac');
    const was = [localStorage.getItem('separateAudio'), localStorage.getItem('mediaMatch')];
    try {
      localStorage.setItem('separateAudio', '1'); localStorage.setItem('mediaMatch', 'match');
      fresh({ width: 1920, height: 1080, fps: 30 }); const [m] = await app.importFiles([f]); const c = await app.addMedia({ mediaId: m.id });
      const v = app.project.clips.find((x) => x.id === c.id), a = app.project.clips.find((x) => x.id !== c.id);
      ok(v.muted && a && a.group && a.group === v.group && app.project.tracks.find((t) => t.id === a.trackId).type === 'audio', 'sound not separated and linked');
      ok(app.project.width === 1280 && app.project.height === 720 && app.project.fps === 60, `project not matched: ${app.project.width}x${app.project.height} ${app.project.fps}`);
      app.history.undo(); ok(app.project.clips.length === 0, 'adding is not one undo step');
      localStorage.setItem('separateAudio', '0'); localStorage.setItem('mediaMatch', 'keep'); fresh({ width: 1920, height: 1080, fps: 30 }); await app.importFiles([f]); await app.addMedia({ mediaId: app.project.media[0].id });
      ok(app.project.clips.length === 1 && app.project.width === 1920 && app.project.fps === 30, 'keep settings / no separation failed');
    } finally { was.forEach((v, i) => { const k = ['separateAudio', 'mediaMatch'][i]; if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); }); }
  });
  await test('start screen: create project, quick tools and local projects', async () => {
    await app.home(); await wait(50); const create = document.querySelector('.hcreate'), quick = document.querySelectorAll('.hquick button');
    await host.call('test:shot', 'home.png'); ok(create && document.querySelector('.hcreate.rec') && [...document.querySelectorAll('.hnav')].filter((b) => /updates/i.test(b.textContent)).length === 1 && quick.length === 7 && document.querySelector('.hgrid') && document.querySelectorAll('.hside .hnav').length >= 4, 'start screen parts missing');
    localStorage.setItem('newShape', '9:16'); localStorage.setItem('newFps', '60'); create.click(); await wait(50);
    ok(app.project.width === 1080 && app.project.height === 1920 && app.project.fps === 60 && document.querySelector('.ed'), `new project ${app.project.width}x${app.project.height} ${app.project.fps}`);
    localStorage.removeItem('newShape'); localStorage.removeItem('newFps');
    await app.home(); await wait(50); document.querySelector('.hcreate.rec').click(); for (let i = 0; i < 80 && !(document.querySelector('.lib .rec-start') && document.querySelector('.shade .rec-start')); i++) await wait(100); ok(document.querySelector('.ed') && document.querySelector('.lib .rec-start') && document.querySelectorAll('.shade .rec-start').length === 1, 'Record screen must open the Record tab and the Record window'); await wait(600); await host.call('test:shot', 'start-record-popup.png'); document.querySelector('.shade header button').click(); await wait(100); ok(!document.querySelector('.shade') && document.querySelector('.lib .rec-start'), 'closing the window must leave the Record tab'); await host.call('test:shot', 'start-record-tab.png'); await app.home(); await wait(50); ok(app.tab === 'media', 'the Record tab stayed open behind the start screen'); document.querySelector('.hcreate:not(.rec)').click(); await wait(100);
  });
  await test('a frame that is not ready keeps the last picture instead of black', async () => {
    const { Engine } = await import('./engine.js'), { createProject, newClip } = await import('../core/model.js');
    const p = createProject({ width: 64, height: 36 }); p.media = [{ id: 'm', kind: 'video', width: 64, height: 36, duration: 5 }]; p.clips.push(newClip(p, { trackId: 't1', mediaId: 'm', start: 0, duration: 5 }));
    const e = new Engine(new OffscreenCanvas(64, 36), 64, 36), data = new Uint8Array(64 * 36 * 4); for (let i = 0; i < data.length; i += 4) { data[i] = 230; data[i + 1] = 40; data[i + 2] = 40; data[i + 3] = 255; }
    const px = () => { const c = new OffscreenCanvas(64, 36), g = c.getContext('2d'); g.drawImage(e.canvas, 0, 0); return [...g.getImageData(32, 18, 1, 1).data]; };
    e.render(p, 1, () => ({ data, width: 64, height: 36, key: 'a' })); const first = px(); e.render(p, 1.1, () => null); const held = px();
    ok(first[0] > 200 && held[0] > 200 && held[1] < 80, `went black: ${first} then ${held}`);
  });
  await test('easy cutting: scissors, C tool, auto ripple, volume line, shortcuts', async () => {
    const f = await mk('cutting.mp4', '-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=30:d=9', '-f', 'lavfi', '-i', 'sine=300:d=9', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac'), was = ['separateAudio', 'magnet', 'snap', 'link', 'mediaMatch'].map((k) => [k, localStorage.getItem(k)]);
    const q = (s) => document.querySelector(s), key = (k, o) => q('.ed').dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...o })), clips = () => [...app.project.clips].sort((a, b) => a.start - b.start || a.trackId.localeCompare(b.trackId));
    try {
      localStorage.setItem('separateAudio', '1'); localStorage.setItem('mediaMatch', 'keep'); app.ripple = false; fresh({ width: 640, height: 360 }); const [m] = await app.importFiles([f]); await app.addMedia({ mediaId: m.id }); app.select([]); app.player.seek(3); await wait(150);
      const cut = q('.tl-cut'), line = q('.tl-line').getBoundingClientRect(), r = cut.getBoundingClientRect(); ok(!cut.hidden && Math.abs(r.left + r.width / 2 - line.left - 1) < 2, 'scissors are not on the playhead'); await wait(250); await host.call('test:shot', 'timeline-scissors.png');
      cut.click(); ok(clips().length === 4, 'scissors did not cut picture and sound'); await wait(50); ok(cut.hidden, 'scissors shown where nothing can be cut');
      // C, then a click on the clip at 6 s.
      key('c'); ok(app.tool === 'blade', 'C'); const el = q(`[data-clip="${clips().find((c) => c.start > 2).id}"]`), b = el.getBoundingClientRect(), x = b.left + 3 * app.timeline.pps; el.dispatchEvent(new PointerEvent('pointermove', { clientX: x, bubbles: true })); ok(app.timeline.guide.style.display === 'block', 'no cutting line');
      el.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: x, clientY: b.top + 8, bubbles: true })); ok(clips().length === 6, 'C and click did not cut the pair'); key('v'); ok(app.tool === 'select', 'V');
      const mid = clips().find((c) => c.start > 2 && c.start < 4); app.select([mid.id]); ok(app.sel.size === 2, 'only the middle part and its sound must be selected: ' + app.sel.size);
      key('Delete'); ok(clips().length === 4 && clips()[3].start > 5.9, 'gap must stay with auto ripple off'); app.undo(); await wait(50); q('[data-mode=ripple]').click(); ok(app.ripple && localStorage.getItem('magnet') === '1' && q('[data-mode=ripple]').classList.contains('on'), 'ripple switch');
      app.select([mid.id]); key('Delete'); const l = clips(); ok(l.length === 4 && Math.abs(l[2].start - 3) < 0.05 && Math.abs(l[3].start - 3) < 0.05, 'gap did not close: ' + l.map((c) => c.start)); await wait(50);
      // The volume line on the sound clip.
      const snd = l.find((c) => !c.muted), s = q(`[data-clip="${snd.id}"] .vol`), sr = s.getBoundingClientRect(), drag = (dy) => { const y = sr.top + 4; s.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: sr.left + 30, clientY: y, bubbles: true, cancelable: true })); dispatchEvent(new PointerEvent('pointermove', { clientX: sr.left + 30, clientY: y + dy })); }; drag(10);
      ok(/-\d.* dB/.test(q('.voltip')?.textContent), 'no dB label: ' + q('.voltip')?.textContent); await wait(200); await host.call('test:shot', 'timeline-cutting.png'); dispatchEvent(new PointerEvent('pointerup')); const v = app.project.clips.find((c) => c.id === snd.id).props.volume; ok(v > 0.2 && v < 0.9 && !q('.voltip'), 'volume ' + v); app.undo(); ok((app.project.clips.find((c) => c.id === snd.id).props.volume ?? 1) === 1, 'volume is not one undo step');
      key('ArrowDown'); ok(app.player.time > 0, 'next cut'); key('n'); ok(!app.timeline.snap, 'N'); key('n'); key('L'.toLowerCase()); ok(app.unlinked, 'L'); key('l');
      // Every shortcut is used once, and the toolbar never spills over.
      const seen = {}; for (const [k, a] of Object.entries(app.actions)) if (a.normal) { ok(!seen[a.normal], `${a.normal} is on ${seen[a.normal]} and ${k}`); seen[a.normal] = k; }
      const { menuItems } = await import('./actions.js'), bar = q('.tbar'), before = bar.style.width; bar.style.width = '1000px'; await wait(80); const folded = [...bar.querySelectorAll('[data-act]')].filter((x) => x.hidden).length; ok(folded > 3 && bar.scrollWidth <= bar.clientWidth, `toolbar spills: ${bar.scrollWidth} in ${bar.clientWidth}, ${folded} folded`); await host.call('test:shot', 'timeline-narrow.png');
      bar.querySelector('[title="More tools"]').click(); ok(document.querySelectorAll('.menu button').length >= folded + 8, 'folded buttons are not in More'); document.querySelector('.menu').close(); bar.style.width = before; await wait(80); return `${Object.keys(seen).length} shortcuts, ${[...bar.querySelectorAll('[data-act]')].filter((x) => x.hidden).length} buttons folded at ${innerWidth} px`;
    } finally { for (const [k, v] of was) if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); app.ripple = false; app.unlinked = localStorage.getItem('link') === '0'; app.timeline.snap = true; app.ui.setTool('select'); }
  });
  await test('timeline by hand: cut all, box select, magnet, edge scroll, drop preview, transitions', async () => {
    const f = await mk('hand.mp4', '-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=30:d=8', '-f', 'lavfi', '-i', 'sine=300:d=8', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac'), g = await mk('red.mp4', '-f', 'lavfi', '-i', 'color=red:s=640x360:r=30:d=2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p'), was = ['separateAudio', 'mediaMatch', 'magnet'].map((k) => [k, localStorage.getItem(k)]);
    const q = (s) => document.querySelector(s), key = (k, o) => q('.ed').dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...o })), T = () => app.timeline, sorted = (t) => app.project.clips.filter((c) => !t || c.trackId === t).sort((a, b) => a.start - b.start);
    const pe = (type, el, x, y, o) => el.dispatchEvent(new PointerEvent(type, { button: 0, clientX: x, clientY: y, bubbles: true, cancelable: true, ...o })), X = (t) => T().inner.getBoundingClientRect().left + 128 + t * T().pps, row = (id) => q(`.track[data-track="${id}"]`).getBoundingClientRect(), drag = async (el, x0, y0, x1, y1) => { pe('pointerdown', el, x0, y0); pe('pointermove', window, (x0 + x1) / 2, (y0 + y1) / 2); pe('pointermove', window, x1, y1); await wait(30); pe('pointerup', window, x1, y1); await wait(60); };
    try {
      localStorage.setItem('separateAudio', '1'); localStorage.setItem('mediaMatch', 'keep'); app.ripple = false; fresh({ width: 640, height: 360 }); const [m] = await app.importFiles([f]); await app.addMedia({ mediaId: m.id }); const title = app.exec('add_text', { content: 'Hello', start: 1, duration: 5 }); T().fit(); await wait(100);
      const vt = sorted().find((c) => c.mediaId && app.project.tracks.find((t) => t.id === c.trackId).type === 'video').trackId;
      // One clip is selected, the scissors still cut the whole column, and the right side is selected.
      app.select([title.id]); app.player.seek(3); await wait(100); q('.tl-cut').click(); ok(app.project.clips.length === 6, 'scissors must cut every track: ' + app.project.clips.length); ok(app.sel.size === 3 && [...app.sel].every((i) => app.project.clips.find((c) => c.id === i).start > 2.9), 'the right side is not selected');
      key('Delete'); ok(app.project.clips.length === 3, 'one Delete must remove the right side'); app.undo(); await wait(50);
      // Drag a box over empty space below: everything it touches.
      app.select([]); await wait(50); const inner = T().inner.getBoundingClientRect(), rows = [...document.querySelectorAll('.track')].map((r) => r.getBoundingClientRect()), low = Math.max(...rows.map((r) => r.bottom)), top = Math.min(...rows.map((r) => r.top));
      const right = X(8) + 40; pe('pointerdown', T().body, right, low - 3); pe('pointermove', window, right - 40, low - 20); pe('pointermove', window, X(4), top + 4); await wait(30); await host.call('test:shot', 'hand-box.png'); ok(q('.tl-marq'), 'no box'); pe('pointerup', window, X(4), top + 4); await wait(50); ok(app.sel.size === 3 && !q('.tl-marq'), 'box select: ' + app.sel.size);
      // Drag all of them right together.
      const pic = sorted(vt)[1]; let el = q(`[data-clip="${pic.id}"]`), r = el.getBoundingClientRect(); T().snap = false; await drag(el, r.left + 40, r.top + 20, r.left + 40 + T().pps, r.top + 20); T().snap = true; ok(app.project.clips.filter((c) => c.start > 3.9).length === 3, 'selected clips did not move together: ' + sorted().map((c) => c.start.toFixed(2))); app.undo(); await wait(50);
      // A click on one of them selects only that one (and what is linked to it).
      app.select(sorted().filter((c) => c.start > 2).map((c) => c.id), true); await wait(30); el = q(`[data-clip="${sorted().find((c) => c.type === 'text' && c.start > 2).id}"]`); r = el.getBoundingClientRect(); pe('pointerdown', el, r.left + 30, r.top + 20); pe('pointerup', window, r.left + 30, r.top + 20); ok(app.sel.size === 1, 'a click must pick one clip: ' + app.sel.size);
      // Magnet: delete the middle column, the rest joins. Turning it on also closes gaps that are there.
      app.undo(); await wait(30); app.cutAt(3, '*'); app.cutAt(5, '*'); app.select(sorted().filter((c) => c.start > 2.9 && c.start < 4).map((c) => c.id), true); key('Delete'); await wait(30); ok(sorted(vt)[1].start > 4.9, 'the gap must stay with the magnet off'); q('[data-mode=ripple]').click(); await wait(30); ok(app.ripple && sorted(vt).length === 2 && Math.abs(sorted(vt)[1].start - 3) < 0.05, 'turning the magnet on must close the gap: ' + sorted(vt).map((c) => c.start)); app.undo(); app.undo(); await wait(30);
      app.select(sorted().filter((c) => c.start > 2.9 && c.start < 4).map((c) => c.id), true); key('Delete'); ok(sorted().filter((c) => c.start > 0).every((c) => c.start === 1 || Math.abs(c.start - 3) < 0.05), 'magnet delete: ' + sorted().map((c) => c.start)); await wait(50);
      // Dragging an end trims the picture and its linked sound together.
      { const v = sorted(vt).at(-1), was = v.duration; el = q(`[data-clip="${v.id}"]`); r = el.getBoundingClientRect(); T().snap = false; await drag(el.querySelector('.grip.r'), r.right - 3, r.top + 30, r.right - 3 - T().pps, r.top + 30); T().snap = true; const now = app.project.clips.find((c) => c.id === v.id), snd = app.project.clips.find((c) => c.group === v.group && c.id !== v.id); ok(Math.abs(was - 1 - now.duration) < 0.05 && snd && Math.abs(snd.duration - now.duration) < 0.05, `trim: ${was} -> ${now.duration}, sound ${snd?.duration}`); app.undo(); await wait(50); }
      // Edge scrolling while a clip is dragged.
      T().zoom(6); T().scroll.scrollLeft = 0; await wait(60); el = q(`[data-clip="${sorted(vt)[0].id}"]`); r = el.getBoundingClientRect(); const box = T().scroll.getBoundingClientRect(); pe('pointerdown', el, box.left + 300, r.top + 20); pe('pointermove', window, box.right - 200, r.top + 20); pe('pointermove', window, box.right - 5, r.top + 20); await wait(300); const went = T().scroll.scrollLeft; ok(went > 60, 'the timeline did not scroll: ' + went); pe('pointermove', window, box.left + 132, r.top + 20); await wait(400); ok(T().scroll.scrollLeft < went, 'did not scroll back'); pe('pointerup', window, box.left + 300, r.top + 20); await wait(50); while (sorted(vt)[0].start > 0) if (!app.undo()) break; T().fit(); await wait(60);
      // The ghost shows length and place, and the drop lands exactly there: free place, then in between.
      const [red] = await app.importFiles([g]); await wait(50); const over = (x, y, o) => { const t = document.elementFromPoint(x, y); t.dispatchEvent(new DragEvent('dragover', { clientX: x, clientY: y, bubbles: true, cancelable: true, ...o })); return t; }, drop = (x, y, id, o) => { const d = new DataTransfer(); d.setData('text/vs', id); document.elementFromPoint(x, y).dispatchEvent(new DragEvent('drop', { clientX: x, clientY: y, bubbles: true, cancelable: true, dataTransfer: d, ...o })); };
      app.dragging = { kind: 'media', id: red.id, name: 'red' }; let y = row(vt).top + 25; const n0 = app.project.clips.length; over(X(3) + 4, y); ok(!T().ghost.hidden && T().ghost.classList.contains('ins') && Math.abs(T().ghost.offsetWidth - 2 * T().pps) < 6, 'ghost ' + T().ghost.className + T().ghost.offsetWidth); await wait(200); await host.call('test:shot', 'hand-ghost.png');
      drop(X(3) + 4, y, 'media:' + red.id); for (let i = 0; i < 40 && app.project.clips.length === n0; i++) await wait(50); await wait(60); let l = sorted(vt); ok(l.length === 3 && Math.abs(l[1].start - 3) < 0.05 && Math.abs(l[2].start - 5) < 0.05 && T().ghost.hidden, 'insert: ' + l.map((c) => c.start.toFixed(2)));
      // A transition dropped on the join: over both clips, selected, longer, moved, swapped, deleted.
      app.dragging = { kind: 'transition', id: 'dissolve', name: 'Dissolve' }; y = row(vt).top + 25; over(X(3) - 10, y); ok(T().ghost.classList.contains('joint') && Math.abs(T().ghost.offsetLeft - 128 - 2.5 * T().pps) < 4, 'transition ghost'); drop(X(3) - 10, y, 'transition:dissolve'); await wait(100);
      const at = () => app.project.clips.find((c) => c.id === l[1].id).transition, tr = () => q(`[data-trans="${l[1].id}:start"]`); ok(at()?.type === 'dissolve' && Math.abs(at().lead - 0.5) < 0.02 && app.tsel?.id === l[1].id && tr().classList.contains('sel') && app.side === 'transition', 'not placed on the join: ' + JSON.stringify(at()));
      await wait(500); await host.call('test:shot', 'hand-transition.png'); r = tr().getBoundingClientRect(); await drag(tr().querySelector('.grip.r'), r.right - 3, r.top + 8, r.right - 3 + 0.6 * T().pps, r.top + 8); ok(Math.abs(at().duration - 1.6) < 0.06 && Math.abs(at().lead - 0.5) < 0.02, 'right end: ' + JSON.stringify(at())); r = tr().getBoundingClientRect(); await drag(tr().querySelector('.grip.l'), r.left + 3, r.top + 8, r.left + 3 - 0.5 * T().pps, r.top + 8); ok(Math.abs(at().lead - 1) < 0.06 && Math.abs(at().duration - 2.1) < 0.08, 'left end: ' + JSON.stringify(at()));
      const count = app.project.clips.length; app.attempt(() => app.addTransition('wipe_left', l[1].id)); ok(at().type === 'wipe_left' && Math.abs(at().duration - 2.1) < 0.08, 'swap: ' + JSON.stringify(at())); key('Delete'); ok(!at() && !app.tsel && app.project.clips.length === count, 'Delete must remove only the transition'); app.undo(); ok(at(), 'undo');
      // It really shows before the cut, in the preview and in the finished picture.
      app.exec('set_transition', { clipId: l[1].id, transition: 'dissolve', duration: 1, lead: 0.5 }); const see = async (t) => { const g = await pix(app.project, t), l = [0.15, 0.3, 0.45, 0.6, 0.75].map((x) => g(x, 0.3)); return [0, 1, 2].map((k) => Math.round(l.reduce((n, c) => n + c[k], 0) / 5)); }, before = await see(2.4), early = await see(2.9), after = await see(3.7), red1 = (c) => c[0] - c[1] - c[2]; ok(red1(after) > 200 && red1(early) > red1(before) + 20 && red1(early) < 200, `transition is not in the finished picture: ${before} / ${early} / ${after}`);
      return 'ok';
    } finally { app.dragging = null; for (const [k, v] of was) if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); app.ripple = false; T().snap = true; }
  });
  await test('titles on the picture: click shows it, type live, move, resize, fades, panel sizes', async () => {
    const q = (s) => document.querySelector(s), pe = (type, el, x, y) => el.dispatchEvent(new PointerEvent(type, { button: 0, clientX: x, clientY: y, bubbles: true, cancelable: true })), get = (id) => app.project.clips.find((c) => c.id === id);
    fresh({ width: 640, height: 360 }); await app.importFiles([files.bars]); app.exec('add_clip', { mediaId: app.project.media[0].id, start: 0 }); const t = app.exec('add_text', { content: 'Hello', start: 1, duration: 3 }); app.player.seek(0); app.timeline.fit(); await wait(100);
    const el = q(`[data-clip="${t.id}"]`), r = el.getBoundingClientRect(); pe('pointerdown', el, r.left + 30, r.top + 25); pe('pointerup', window, r.left + 30, r.top + 25); await wait(150); ok(app.player.time > 1.4 && app.side === 'text' && q('.edtext') && q('.over .box'), `clicking the title must show it: ${app.player.time} ${app.side}`);
    q('.edtext').click(); await wait(100); const ta = q('.ontext'); ok(ta && document.activeElement === ta && ta.selectionEnd === 5, 'no typing on the picture'); const steps = app.history.undoStack.length; for (const w of ['H', 'Hi', 'Hi the', 'Hi there']) { ta.value = w; ta.dispatchEvent(new Event('input', { bubbles: true })); await wait(30); ok(get(t.id).text.content === w && q('.ontext') === ta && document.activeElement === ta, 'not live at ' + w); }
    await wait(250); await host.call('test:shot', 'title-typing.png'); const a = ta.getBoundingClientRect(), o = q('.over .box').getBoundingClientRect(); ok(Math.abs(a.left + a.width / 2 - o.left - o.width / 2) < 4 && Math.abs(a.width - o.width) < 40, `typing box is off: ${a.width} ${o.width}`);
    ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); ok(!q('.ontext') && app.history.undoStack.length === steps + 1, 'typing must be one undo step: ' + (app.history.undoStack.length - steps)); await wait(50);
    // Drag it, then a corner.
    let b = q('.over .box').getBoundingClientRect(), n = app.history.undoStack.length; pe('pointerdown', q('.over .box'), b.left + b.width / 2, b.top + b.height / 2); for (const d of [10, 25, 40]) { pe('pointermove', window, b.left + b.width / 2 + d, b.top + b.height / 2 + d); await wait(40); } ok(get(t.id).props.x > 0.02, 'does not move while dragging'); pe('pointerup', window, b.left + b.width / 2 + 40, b.top + b.height / 2 + 40); await wait(60); ok(app.history.undoStack.length === n + 1 && get(t.id).props.y > 0.02, 'move must be one undo step');
    b = q('.over .box').getBoundingClientRect(); pe('pointerdown', q('.over .box b.se'), b.right, b.bottom); pe('pointermove', window, b.right + 40, b.bottom + 20); await wait(40); pe('pointerup', window, b.right + 40, b.bottom + 20); await wait(300); ok(get(t.id).props.scale > 1.1, 'corner did not resize'); await host.call('test:shot', 'title-moved.png');
    // Typing in the panel is live too.
    const pt = [...document.querySelectorAll('.pane textarea')][0]; ok(pt, 'no text box in the panel'); pt.focus(); pt.value = 'Panel words'; pt.dispatchEvent(new Event('input', { bubbles: true })); await wait(60); ok(get(t.id).text.content === 'Panel words' && pt.isConnected, 'panel text is not live'); pt.dispatchEvent(new Event('change', { bubbles: true })); await wait(60);
    // Out transition on the title, and the fade handle.
    app.exec('set_transition', { clipId: t.id, side: 'end', transition: 'dissolve', duration: 1 }); await wait(60); ok(q(`[data-trans="${t.id}:end"]`), 'no transition at the end of the title'); const f = q(`[data-clip="${t.id}"] .fade.l`), fr = f.getBoundingClientRect(); pe('pointerdown', f, fr.left + 5, fr.top + 5); pe('pointermove', window, fr.left + 5 + app.timeline.pps, fr.top + 5); await wait(30); pe('pointerup', window, fr.left + 5 + app.timeline.pps, fr.top + 5); await wait(200); ok(Math.abs(get(t.id).fadeIn - 1) < 0.05, 'fade handle: ' + get(t.id).fadeIn); await host.call('test:shot', 'title-fades.png');
    // Every panel can be dragged, a double-click brings the normal size back.
    const size = { v: '.left', l: '.side', hz: '.tl' }, out = []; for (const [k, sel] of Object.entries(size)) { const s = q(k === 'v' ? '.left .split' : k === 'l' ? '.side .split' : '.tl .split'), axis = k === 'hz' ? 'height' : 'width', a0 = q(sel).getBoundingClientRect()[axis], sr = s.getBoundingClientRect(), go = -40 * (k === 'v' ? 1 : -1); pe('pointerdown', s, sr.left + 4, sr.top + 4); pe('pointermove', window, sr.left + 4 + (k === 'hz' ? 0 : go), sr.top + 4 + (k === 'hz' ? go : 0)); pe('pointerup', window, 0, 0); const a1 = q(sel).getBoundingClientRect()[axis]; out.push(Math.round(a1 - a0)); ok(Math.abs(Math.abs(a1 - a0) - 40) < 3, `${sel} ${a0} -> ${a1}`); s.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); ok(Math.abs(q(sel).getBoundingClientRect()[axis] - a0) < 3, sel + ' did not go back'); } return out.join();
  });
  await test('box select with the real mouse: beside, between and below the tracks', async () => {
    fresh({ width: 640, height: 360 }); app.exec('add_text', { content: 'one', start: 1, duration: 5 }); app.exec('add_text', { content: 'two', start: 2.6, duration: 5 }); app.exec('add_text', { content: 'far', start: 40, duration: 5 }); const root = document.documentElement.style, T = app.timeline; root.setProperty('--tlh', '640px'); await wait(150); T.zoom(28 / T.pps); T.scroll.scrollLeft = 0; await wait(100);
    try {
      const el = (n) => document.querySelector(`[data-clip="${app.project.clips.find((c) => c.text.content === n).id}"]`).getBoundingClientRect(), a = el('one'), b = el('two'), rows = [...document.querySelectorAll('.track')].map((r) => r.getBoundingClientRect()), low = Math.max(...rows.map((r) => r.bottom)), floor = T.scroll.getBoundingClientRect().bottom - 20, top = Math.min(a.top, b.top), bottom = Math.max(a.bottom, b.bottom), right = Math.max(a.right, b.right);
      ok(floor > low + 20, 'no empty space below the tracks to test'); const starts = { below: [right + 40, floor, a.left + 10, top + 10], beside: [right + 40, bottom - 5, a.left + 10, top + 5], left: [a.left - 12, top + 5, b.left + 30, bottom - 5] };
      for (const [n, [x0, y0, x1, y1]] of Object.entries(starts)) { app.select([]); await wait(40); await host.call('test:mouse', [['mouseDown', x0, y0], ['mouseMove', (x0 + x1) / 2, (y0 + y1) / 2], ['mouseMove', x1, y1]]); if (n === 'below') await host.call('test:shot', 'box-real-mouse.png'); await host.call('test:mouse', [['mouseUp', x1, y1]]); await wait(60); ok(app.sel.size === 2, `${n}: ${app.sel.size} selected, box ${x0},${y0} to ${x1},${y1}, on ${document.elementFromPoint(x0, y0)?.className}, scrolled ${T.scroll.scrollLeft},${T.scroll.scrollTop}`); }
      return Object.keys(starts).join(', ');
    } finally { root.removeProperty('--tlh'); }
  });
  await test('full tracks: a title, a picture or a moved clip gets a new track on top', async () => {
    fresh({ width: 640, height: 360 }); await app.importFiles([files.bars]); const media = app.project.media[0].id, T = app.timeline, vids = () => app.project.tracks.filter((t) => t.type === 'video'), of = (id) => vids().findIndex((t) => t.id === app.project.clips.find((c) => c.id === id).trackId), rect = (i) => document.querySelector(`.track[data-track="${vids()[i].id}"]`).getBoundingClientRect();
    // As in the user's project: the two upper tracks are used, the lowest one is empty.
    const n = vids().length; for (let i = 1; i < n; i++) app.exec('add_clip', { mediaId: media, start: 1, trackId: vids()[i].id }); T.fit(); await wait(100); const X = (t) => T.inner.getBoundingClientRect().left + 128 + t * T.pps;
    const send = (type, x, y, id) => { const d = new DataTransfer(); if (id) d.setData('text/vs', id); document.elementFromPoint(x, y).dispatchEvent(new DragEvent(type, { clientX: x, clientY: y, bubbles: true, cancelable: true, dataTransfer: d })); };
    app.dragging = { kind: 'text', id: 'plain_title', name: 'Title' }; T.scroll.scrollTop = 0; await wait(40); let r = rect(n - 1); send('dragover', X(1.1), r.top + 25); ok(/new track/.test(T.ghost.textContent), 'ghost: ' + T.ghost.textContent); await host.call('test:shot', 'new-track.png'); send('drop', X(1.1), r.top + 25, 'text:plain_title'); await wait(150);
    let c = app.project.clips.find((x) => x.type === 'text'); ok(c && vids().length === n + 1 && of(c.id) === n && app.project.clips.filter((x) => x.mediaId).every((x) => x.start === 1), `title: ${vids().length} tracks, on ${c && of(c.id)}`); ok(rect(n).top >= T.scroll.getBoundingClientRect().top - 1, 'the new track is not in view');
    // The + button and the AI do the same, also with an empty track further down.
    const s = app.exec('add_shape', { shape: 'rect', start: 1.5 }); ok(vids().length === n + 2 && of(s.id) === n + 1, 'shape must go on top: ' + of(s.id)); const far = app.exec('add_text', { content: 'later', start: 30 }); ok(vids().length === n + 2 && of(far.id) === 0, 'an empty time needs no new track');
    // Dropped on the ruler, and a clip carried above the first track.
    app.dragging = { kind: 'media', id: media, name: 'bars' }; T.fit(); await wait(100); const rb = T.ruler.getBoundingClientRect(); send('dragover', X(12), rb.top + 14); ok(!T.ghost.hidden, 'no ghost on the ruler'); send('drop', X(12), rb.top + 14, 'media:' + media); await wait(200); ok(vids().length === n + 3 && app.project.clips.some((x) => x.mediaId && of(x.id) === n + 2), 'ruler drop: ' + vids().length); app.dragging = null;
    T.scroll.scrollTop = 0; await wait(60); const top = app.project.clips.find((x) => of(x.id) === n + 2), e = document.querySelector(`[data-clip="${top.id}"]`).getBoundingClientRect(); await host.call('test:mouse', [['mouseDown', e.left + 40, e.top + 25], ['mouseMove', e.left + 44, e.top + 5], ['mouseMove', e.left + 44, rb.top + 14], ['mouseUp', e.left + 44, rb.top + 14]]); await wait(100); ok(vids().length === n + 4 && of(top.id) === n + 3, 'carried up: ' + vids().length); app.undo(); ok(vids().length === n + 3, 'must be one undo step');
  });
  await test('keyframes by hand: a title goes to a corner and back, a picture zooms in and out', async () => {
    const q = (x) => document.querySelector(x), pe = (type, el, x, y) => el.dispatchEvent(new PointerEvent(type, { button: 0, clientX: x, clientY: y, bubbles: true, cancelable: true })), key = (k) => q('.ed').dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })), get = (id) => app.project.clips.find((c) => c.id === id);
    const go = async (t) => { app.player.seek(t); await wait(120); }, grab = async (sel, dx, dy) => { const b = q(sel).getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2; pe('pointerdown', q(sel), x, y); pe('pointermove', window, x + dx / 2, y + dy / 2); await wait(30); pe('pointermove', window, x + dx, y + dy); await wait(40); pe('pointerup', window, x + dx, y + dy); await wait(80); };
    // The middle and width of everything bright in a picture, as parts of the frame.
    const spot = (src) => { const w = 160, h = 90, g = new OffscreenCanvas(w, h).getContext('2d'); g.drawImage(src, 0, 0, w, h); const d = g.getImageData(0, 0, w, h).data; let n = 0, sx = 0, sy = 0, lo = w, hi = 0; for (let i = 0; i < w * h; i++) if (d[i * 4] > 120) { const x = i % w; n++; sx += x; sy += Math.floor(i / w); lo = Math.min(lo, x); hi = Math.max(hi, x); } return n ? { x: sx / n / w - 0.5, y: sy / n / h - 0.5, w: (hi - lo + 1) / w } : null; };
    const { renderStill } = await import('./exporter.js'), still = async (t) => spot(await createImageBitmap(await renderStill(app.project, t, 480)));
    fresh({ width: 640, height: 360 }); const t = app.exec('add_text', { content: 'MOVE', start: 0, duration: 6 }); app.exec('set_text', { clipIds: [t.id], animIn: 'none', animOut: 'none', shadow: 0 }); app.select([t.id]); await wait(80);
    // Dot at 1 s in the middle, dot at 3 s in the corner, dot at 5 s back in the middle.
    const W = q('.over').clientWidth, H = q('.over').clientHeight; await go(1); key('k'); await go(3); key('k'); await grab('.over .box', -0.3 * W, -0.35 * H); await go(5); key('k'); await grab('.over .box', 0.3 * W, 0.35 * H);
    const xs = get(t.id).keyframes.x.map((k) => [k.t, +k.v.toFixed(2)]); ok(JSON.stringify(xs) === '[[1,0],[3,-0.3],[5,0]]', 'dots: ' + JSON.stringify(xs)); ok(document.querySelectorAll(`[data-clip="${t.id}"] .key`).length === 3, 'three dots must show on the clip'); await host.call('test:shot', 'keyframes-title.png');
    const near = (p, x, y, what) => ok(p && Math.abs(p.x - x) < 0.02 && Math.abs(p.y - y) < 0.03, `${what}: ${JSON.stringify(p)}, expected ${x}, ${y}`); near(await still(0.5), 0, 0, 'before'); near(await still(3), -0.3, -0.35, 'in the corner'); near(await still(5.5), 0, 0, 'back'); near(await still(2), -0.15, -0.175, 'half way there'); near(await still(4), -0.15, -0.175, 'half way back');
    // The same while it plays.
    await go(0.9); const seen = []; app.player.play(); const end = performance.now() + 6000; while (app.player.time < 5.1 && performance.now() < end) { await new Promise(requestAnimationFrame); const p = spot(app.canvas); if (p) seen.push([app.player.time, p.x]); } app.player.pause(); const lo = Math.min(...seen.map((v) => v[1])), jump = Math.max(...seen.slice(1).map((v, i) => Math.abs(v[1] - seen[i][1]) / Math.max(0.03, v[0] - seen[i][0]))); ok(seen.length > 30 && Math.abs(lo + 0.3) < 0.02 && Math.abs(seen.at(-1)[1]) < 0.03, `playing: ${seen.length} pictures, far left ${lo}, end ${seen.at(-1)}`); ok(jump < 1, 'it jumps instead of moving: ' + jump);
    // Zoom: a shape grows between two dots and shrinks again.
    fresh({ width: 640, height: 360 }); const z = app.exec('add_shape', { shape: 'rect', color: '#ffffff', start: 0, duration: 6, w: 0.2, h: 0.2 }); app.select([z.id]); await wait(80); await go(1); key('k'); await go(3); key('k'); let b = q('.over .box').getBoundingClientRect(); const cx = b.left + b.width / 2, cy = b.top + b.height / 2; pe('pointerdown', q('.over .box b.se'), b.right, b.bottom); pe('pointermove', window, cx + b.width, cy + b.height); await wait(40); pe('pointerup', window, cx + b.width, cy + b.height); await wait(80); await go(5); key('k'); b = q('.over .box').getBoundingClientRect(); pe('pointerdown', q('.over .box b.se'), b.right, b.bottom); pe('pointermove', window, cx + b.width / 4, cy + b.height / 4); await wait(40); pe('pointerup', window, cx + b.width / 4, cy + b.height / 4); await wait(80);
    const w = []; for (const at of [0.5, 2, 3, 4, 5.5]) w.push(+(await still(at)).w.toFixed(2)); ok([0.2, 0.3, 0.4, 0.3, 0.2].every((v, i) => Math.abs(v - w[i]) < 0.03), 'zoom widths: ' + w); return `${seen.length} pictures while playing, zoom ${w.join(' ')}`;
  });
  await test('timeline zoom buttons, wheel and fit change the time scale', async () => {
    fresh(); await app.importFiles([files.bars]); app.exec('add_clip', { mediaId: app.project.media[0].id, start: 0 }); await wait(100);
    const tl = app.timeline, z = document.querySelector('.tl-zoom'); ok(z && z.querySelectorAll('button').length === 3, 'no zoom buttons');
    const a = tl.pps; z.querySelectorAll('button')[1].click(); ok(tl.pps > a * 1.3, 'zoom in'); z.querySelectorAll('button')[0].click(); z.querySelectorAll('button')[0].click(); ok(tl.pps < a, 'zoom out');
    tl.scroll.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, altKey: true, clientX: 400, bubbles: true, cancelable: true })); const b = tl.pps; ok(b > a / 1.5, 'alt wheel');
    for (let i = 0; i < 30; i++) tl.zoom(1.4); ok(tl.pps >= app.project.fps * 20, `frame-level zoom ${tl.pps}`); const sl = document.querySelector('input.zoom'); ok(!sl || Math.abs(Math.exp(+sl.value) - tl.pps) < 1, 'toolbar slider out of step');
    z.querySelectorAll('button')[2].click(); ok(tl.pps <= 200, 'fit');
    // Zoom bar: dragging its right end to the left zooms in; dragging the middle scrolls.
    await wait(50); const th = document.querySelector('.tl-zbar .thumb'), r = th.querySelector('.r').getBoundingClientRect(), p0 = tl.pps, ev = (type, x, el) => el.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: r.top + 3, bubbles: true, cancelable: true, pointerId: 1 }));
    ev('pointerdown', r.left + 3, th.querySelector('.r')); ev('pointermove', r.left - 120, window); ev('pointerup', r.left - 120, window); ok(tl.pps > p0 * 1.2, `zoom bar did not zoom ${p0} -> ${tl.pps}`);
    const s0 = tl.scroll.scrollLeft, m = th.getBoundingClientRect(); ev('pointerdown', m.left + m.width / 2, th); ev('pointermove', m.left + m.width / 2 + 60, window); ev('pointerup', m.left + m.width / 2 + 60, window); ok(tl.scroll.scrollLeft > s0, 'zoom bar did not scroll');
    // Dragging the ruler zooms (↔ cursor); a click on it moves the playhead.
    app.player.seek(0); const p1 = tl.pps, rb = tl.ruler.getBoundingClientRect(), rd = (type, x, el = window) => el.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: rb.top + 5, bubbles: true, cancelable: true }));
    rd('pointermove', rb.left + 400, tl.ruler); ok(tl.ruler.style.cursor === 'ew-resize', 'no ↔ cursor on the ruler: ' + tl.ruler.style.cursor);
    rd('pointerdown', rb.left + 400, tl.ruler); rd('pointermove', rb.left + 300); rd('pointerup', rb.left + 300); ok(tl.pps < p1, 'dragging the ruler did not zoom');
    rd('pointerdown', rb.left + 350, tl.ruler); rd('pointerup', rb.left + 350); await wait(50); ok(app.player.time > 0, 'a click on the ruler did not move the playhead');
  });
  await test('window frame scene shows the recording under it', async () => {
    const { callTool } = await import('./tools.js'); fresh({ width: 640, height: 360 }); const [m] = await app.importFiles([files.red]); app.exec('add_clip', { mediaId: m.id, start: 0, duration: 2, trackId: 't1' });
    await callTool(app, 'add_motion_scene', { template: 'device_frame', start: 0, duration: 2, vars: { address: 'test', background: '#203040' } });
    const g = await pix(app.project, 1.2), mid = g(0.5, 0.55), edge = g(0.03, 0.5); ok(mid[0] > 180 && mid[2] < 80, 'recording hidden under the frame ' + mid); ok(Math.abs(edge[0] - 0x20) < 30 && Math.abs(edge[2] - 0x40) < 30, 'background missing around the window ' + edge);
  });
  await test('full-screen preview has play, skip, step, progress, time and close', async () => {
    fresh(); await app.importFiles([files.bars]); app.exec('add_clip', { mediaId: app.project.media[0].id, start: 0 }); app.player.seek(0);
    await app.ui.fullscreen(); await wait(400); const st = document.querySelector('.stage'), bar = st.querySelector('.fsbar');
    ok(bar && st.querySelector('.fsclose') && bar.querySelectorAll('button').length === 6, 'controls missing');
    const mk = bar.querySelector('.markb'); ok(mk, 'no mark tool in full screen'); mk.click(); await wait(30); ok(app.marking, 'the full-screen mark tool did not start marking'); app.ui.setMarking(false);
    const r = bar.querySelector('input[type=range]'); r.value = 0.5; r.dispatchEvent(new Event('input')); await wait(50); ok(Math.abs(app.player.time - 3) < 0.1, 'progress bar did not seek ' + app.player.time);
    bar.querySelectorAll('button')[4].click(); ok(Math.abs(app.player.time - 6) < 0.1 || app.player.time > 5.5, 'forward 5 s');
    bar.querySelectorAll('button')[0].click(); ok(app.player.time < 1.1, 'back 5 s ' + app.player.time);
    bar.querySelectorAll('button')[2].click(); await wait(200); ok(app.player.playing, 'play'); bar.querySelectorAll('button')[2].click(); ok(!app.player.playing, 'pause');
    ok(/\d/.test(bar.querySelector('.fstime').textContent), 'no time');
    if (document.fullscreenElement) { st.querySelector('.fsclose').click(); await wait(400); ok(!document.fullscreenElement && !st.querySelector('.fsbar'), 'close did not leave full screen'); }
    else return 'controls checked; the test window could not enter real full screen';
  });
}
