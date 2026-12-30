// Feature: the VideoScrive skill for AI agents, and the presenter picture-in-picture helper.
export const INSTALL_PROMPT = `Install the VideoScrive skill so you can make whole videos with the VideoScrive editor.
1. Make sure the VideoScrive MCP server is connected (in VideoScrive: AI tab, MCP, switch it on, and add the shown settings to this app).
2. Call the VideoScrive tool get_videoscrive_skill. It returns the skill files.
3. Save every returned file under your skills folder in a folder named "videoscrive" (for Claude Code: ~/.claude/skills/videoscrive/, keeping the same sub-folders, SKILL.md at the top).
4. Read SKILL.md, then tell me it is installed. From now on, when I ask for a video, follow that skill.`;

const CORNERS = { bottom_right: [1, 1], bottom_left: [-1, 1], top_right: [1, -1], top_left: [-1, -1], bottom_center: [0, 1], top_center: [0, -1] };
export function pipPlacement({ corner = 'bottom_right', size = 0.26, margin = 0.035, mw, mh, pw, ph, shape = 'circle' }) {
  // scale 1 = the clip fits the frame. Make its shown height size * frame height (circle and rounded crop to a square first).
  const fit = Math.min(pw / mw, ph / mh), square = shape === 'circle' || shape === 'square', crop = square && mw > mh ? (1 - mh / mw) / 2 : 0, cropV = square && mh > mw ? (1 - mw / mh) / 2 : 0;
  const shownH = size, shownW = square ? (size * ph) / pw : (size * ph * (mw / mh)) / pw, scale = (size * ph) / (mh * (1 - 2 * cropV) * fit) * (1 - 2 * cropV);
  const [cx, cy] = CORNERS[corner] || CORNERS.bottom_right, mx = margin * (ph / pw);
  return { scale: +scale.toFixed(4), x: +(cx * (0.5 - mx - shownW / 2)).toFixed(4), y: +(cy * (0.5 - margin - shownH / 2)).toFixed(4), cropL: +crop.toFixed(4), cropR: +crop.toFixed(4), cropT: +cropV.toFixed(4), cropB: +cropV.toFixed(4), radius: shape === 'circle' ? 1 : shape === 'rounded' ? 0.18 : 0 };
}

export function register(kit) {
  const { def, S, N, B, find } = kit;
  def('get_videoscrive_skill', 'Get the VideoScrive skill (a guide for AI agents to make complete videos from scratch with these tools). Save the files under your skills folder in "videoscrive" to install it.', {}, [], async () => ({ ...(await host.call('skill:files')), install: 'Save each file under <your skills folder>/videoscrive/ keeping sub-folders; SKILL.md goes at the top.' }), { reads: true });
  def('picture_in_picture', 'Put a clip (a presenter camera video or photo) small in a corner over the rest, as a circle, rounded box or plain box, like a video explained by that person.', { clipId: S('the presenter clip, on a track above the main video'), corner: S('where', { enum: Object.keys(CORNERS) }), size: N('height as part of the frame, normally 0.26', 0.08, 0.8), shape: S('shape', { enum: ['circle', 'rounded', 'rect'] }), shadow: B('soft shadow, normally yes') }, ['clipId'], (a, app) => {
    const p = app.project, c = find(p.clips, a.clipId, 'Clip'), m = p.media.find((x) => x.id === c.mediaId); if (!m?.width) throw new Error('That clip has no picture');
    const r = pipPlacement({ corner: a.corner, size: a.size ?? 0.26, shape: a.shape || 'circle', mw: m.width, mh: m.height, pw: p.width, ph: p.height });
    return app.exec('set_clip', { clipIds: [c.id], props: { scale: r.scale, x: r.x, y: r.y, cropL: r.cropL, cropR: r.cropR, cropT: r.cropT, cropB: r.cropB, radius: r.radius, ...(a.shadow !== false && { shadow: 0.5, shadowSize: 0.3 }) } });
  });
}
export function actions() { return {}; }
export const menus = {};

export async function selftests({ test, ok, base, id, app, callTool, files, pix, fresh }) {
  await test('skill files and presenter picture-in-picture', async () => {
    const s = await callTool(app, 'get_videoscrive_skill', {}); ok(s.files.some((f) => f.path === 'LOCATION.md' && /Start-Process/.test(f.text)), 'no place note'); ok(s.files.some((f) => f.path === 'SKILL.md' && /name: videoscrive/.test(f.text)), 'skill missing');
    fresh({ width: 640, height: 360 }); const [bg, cam] = await app.importFiles([files.bars, files.red]); app.exec('add_clip', { mediaId: bg.id, start: 0 }); const c = app.exec('add_clip', { mediaId: cam.id, start: 0, trackId: 't2' });
    await callTool(app, 'picture_in_picture', { clipId: c.id, corner: 'bottom_right', size: 0.3, shape: 'circle' });
    const g = await pix(app.project, 1), x = 1 - 0.035 * 360 / 640 - (0.3 * 360 / 640) / 2, y = 1 - 0.035 - 0.15;
    ok(g(x, y)[0] > 200 && g(x, y)[1] < 60, 'presenter not in the corner ' + g(x, y)); const corner = g(x + (0.3 * 360 / 640) * 0.48, y - 0.14); ok(!(corner[0] > 200 && corner[1] < 60), 'not round ' + corner);
    ok(!(g(0.3, 0.3)[0] > 200 && g(0.3, 0.3)[1] < 60), 'covers the frame');
  });
  await test('AI tab shows chat, prompt, MCP setup and skill install', async () => {
    fresh(); app.side = 'ai'; app.emit('side'); await new Promise((r) => setTimeout(r, 150));
    const show = async (label) => { [...document.querySelectorAll('.aitabs button')].find((b) => b.textContent === label).click(); await new Promise((r) => setTimeout(r, 250)); await host.call('test:shot', 'ai-tab-' + label.toLowerCase() + '.png'); return document.querySelector('.side').textContent; };
    ok(/Prompt/.test(document.querySelector('.aitabs')?.textContent || ''), 'no AI tab views');
    ok(/built-in instructions/.test(await show('Prompt')) && /You are the editor inside VideoScrive/.test(document.querySelector('.prompt').textContent), 'prompt view');
    const m = await show('MCP'); ok(/Allow AI apps/.test(m) && /Claude Desktop/.test(m) && /Lean mode/.test(m) && /Codex CLI/.test(m), 'MCP view'); document.querySelector('.side .connectall').click(); await new Promise((r) => setTimeout(r, 700)); ok(/Test app/.test(document.querySelector('.side').textContent), 'connect button'); await host.call('mcp:set', false);
    const k = await show('Skill'); ok(/VideoScrive skill/.test(k) && /get_videoscrive_skill/.test(k), 'skill view');
    await show('Chat'); ok(document.querySelector('.chat'), 'chat view'); app.aiView = 'chat';
  });
}
