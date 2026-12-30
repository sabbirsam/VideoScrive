// Feature: fewer AI tokens. run_batch does many edits in one call; contact_sheet shows several moments in one small picture.
const LIMIT = 300;
export function register(kit) {
  const { def, S, N, B, renderStill, blobBase64, projectDuration } = kit;
  let call; import('./tools.js').then((m) => { call = m.callTool; });
  def('run_batch', 'Run many tool calls in one go (one Undo step), for example 70 caption fixes, a whole set of titles, or several clips. Results come back short. Use it instead of many separate calls to save time and tokens. Not for slow jobs such as export.', { calls: { type: 'array', description: 'in order', items: { type: 'object', properties: { tool: S('tool name'), args: { type: 'object', description: 'its arguments' } }, required: ['tool'], additionalProperties: false } }, stopOnError: B('stop at the first error (normally yes)'), full: B('return full results instead of short ones') }, ['calls'], async (a, app) => {
    if (a.calls.length > LIMIT) throw new Error(`At most ${LIMIT} calls in one batch`);
    const out = []; let failed = 0;
    // One Undo step for the whole batch (an MCP call is already grouped; the in-app AI and tests are not).
    const own = !app.history.group; if (own) app.history.begin();
    try {
      for (const [i, c] of a.calls.entries()) {
        if (['run_batch', 'export_video', 'export_batch', 'new_project', 'open_project'].includes(c.tool)) { out.push({ i, error: `${c.tool} cannot run inside a batch` }); failed++; if (a.stopOnError !== false) break; continue; }
        try { const r = await call(app, c.tool, c.args || {}); out.push(a.full ? { i, ok: r } : { i, ...(r?.id && { id: r.id }), ...(r?.clipId && { id: r.clipId }), ...(r?.mediaId && { mediaId: r.mediaId }), ...(r?.effectIds && { effectIds: r.effectIds }) }); }
        catch (e) { out.push({ i, error: e.message }); failed++; if (a.stopOnError !== false) break; }
      }
    } finally { if (own) { app.history.end(); app.changed?.(); } }
    return { done: out.filter((x) => !x.error).length, failed, results: out.filter((x) => a.full || x.error || Object.keys(x).length > 1) };
  });
  def('contact_sheet', 'Look at several moments in one small picture (a grid with times), to check a whole video or scene with one image instead of many frames.', { times: { type: 'array', items: N('timeline seconds', 0), description: 'up to 16 times; evenly spread over the video if left out' }, count: N('how many evenly spread frames when times is not given, normally 9', 2, 16), size: N('picture width in pixels, normally 1280', 480, 1920) }, [], async (a, app) => {
    const d = projectDuration(app.project); if (!d) throw new Error('The timeline is empty');
    const n = Math.min(16, a.times?.length || a.count || 9), times = (a.times?.length ? a.times.slice(0, 16) : Array.from({ length: n }, (_, i) => ((i + 0.5) * d) / n)).map((t) => Math.min(t, d - 0.01));
    const cols = Math.ceil(Math.sqrt(times.length)), rows = Math.ceil(times.length / cols), W = a.size || 1280, cw = W / cols, ch = (cw * app.project.height) / app.project.width, c = new OffscreenCanvas(W, Math.round(ch * rows)), g = c.getContext('2d');
    g.fillStyle = '#111'; g.fillRect(0, 0, c.width, c.height); g.font = `${Math.max(12, Math.round(cw / 16))}px Segoe UI`;
    for (const [i, t] of times.entries()) { const b = await createImageBitmap(await renderStill(app.project, t, Math.max(cw, ch))), x = (i % cols) * cw, y = Math.floor(i / cols) * ch; g.drawImage(b, x, y, cw, ch); g.fillStyle = '#000a'; g.fillRect(x, y, cw * 0.3, cw / 12); g.fillStyle = '#fff'; g.fillText(`${t.toFixed(1)}s`, x + 6, y + cw / 16); }
    return { image: { mime: 'image/jpeg', data: await blobBase64(await c.convertToBlob({ type: 'image/jpeg', quality: 0.8 })) }, text: `Frames at ${times.map((t) => t.toFixed(1)).join(', ')}s` };
  }, { reads: true });
}
export function actions() { return {}; }
export const menus = {};
export async function selftests({ test, ok, base, id, app, callTool, files }) {
  await test('run_batch, contact_sheet and short project reads', async () => {
    base(); app.exec('add_clip', { mediaId: id(files.bars), start: 0 });
    const calls = Array.from({ length: 30 }, (_, i) => ({ tool: 'add_text', args: { content: `Line ${i}`, start: i * 0.2, duration: 0.2 } }));
    const r = await callTool(app, 'run_batch', { calls }); ok(r.done === 30 && !r.failed && app.project.clips.length === 31, 'batch ' + JSON.stringify(r).slice(0, 200));
    app.history.undo(); ok(app.project.clips.length === 1, 'batch is not one undo step');
    const bad = await callTool(app, 'run_batch', { calls: [{ tool: 'add_text', args: { content: 'ok', start: 0 } }, { tool: 'nope', args: {} }, { tool: 'add_text', args: { content: 'x', start: 1 } }] }); ok(bad.failed === 1 && bad.done === 1, 'stop on error ' + JSON.stringify(bad));
    const s = await callTool(app, 'contact_sheet', { count: 4 }); ok(s.image?.data?.length > 1000, 'no sheet');
    const brief = await callTool(app, 'get_project', { brief: true }), full = await callTool(app, 'get_project', {}); ok(JSON.stringify(brief).length < JSON.stringify(full).length && brief.tracks.some((t) => t.clips), 'brief not shorter');
    const part = await callTool(app, 'get_project', { types: ['text'] }); ok(part.clips.every((c) => c.type === 'text'), 'type filter');
  });
  await test('MCP lean mode lists few tools and still reaches every tool', async () => {
    await host.call('mcp:set', true); await host.call('mcp:lean', true);
    try {
      const [tools, , found, schema, ran] = await host.call('test:mcp', { calls: [['find_tools', { search: 'stabilize shaky' }], ['find_tools', { names: ['stabilize_clip'] }], ['call_tool', { name: 'list_effects', arguments: { category: 'Blur' } }]] });
      ok(tools.length < 40 && tools.some((t) => t.name === 'find_tools') && tools.some((t) => t.name === 'run_batch'), `${tools.length} tools listed`);
      ok(/stabilize_clip/.test(found.content[0].text) && /inputSchema/.test(schema.content[0].text) && !ran.isError, 'find or call failed');
      return `${tools.length} tools listed instead of ${(await host.call('mcp:lean', false), (await host.call('test:mcp', { calls: [] }))[0].length)}`;
    } finally { await host.call('mcp:lean', true); await host.call('mcp:set', false); }
  });
}
