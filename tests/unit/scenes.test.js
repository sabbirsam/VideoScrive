import test from 'node:test'; import assert from 'node:assert/strict';
import { TEMPLATES, resolveScene, findTemplate, register, is3d } from '../../src/renderer/feat-scenes.js';
import { threeSettings, threeOptions, THREE_DEFAULTS, THREE_LOOKS } from '../../src/core/three-settings.js';

test('motion scene templates are complete and their scripts parse', () => {
  assert.ok(TEMPLATES.length >= 10);
  const names = new Set();
  for (const t of TEMPLATES) {
    assert.ok(/^[a-z][a-z0-9_]*$/.test(t.name) && !names.has(t.name), t.name); names.add(t.name);
    assert.ok(t.about.length > 20 && t.duration > 0 && typeof t.transparent === 'boolean', t.name);
    assert.ok(t.html && t.css && t.js.includes('VS.timeline('), t.name + ' must register its timeline');
    assert.doesNotThrow(() => new Function(t.js), t.name);
    assert.ok(!/innerHTML|fetch\(|Date\.now|setTimeout|setInterval|repeat:\s*-1/.test(t.js), t.name + ' must stay deterministic and offline');
    assert.ok(!/border-(left|right)\s*:/.test(t.css), t.name + ' has a side bar');
  }
});

test('resolveScene fills from templates, merges vars and marks hand edits', () => {
  const a = resolveScene({ template: 'Lower third', vars: { name: 'Sam' } });
  assert.equal(a.template, 'lower_third'); assert.equal(a.vars.name, 'Sam'); assert.equal(a.vars.role, findTemplate('lower_third').vars.role);
  assert.equal(a.transparent, true); assert.equal(a.edited, undefined);
  const b = resolveScene({ vars: { role: 'Editor' } }, a);
  assert.equal(b.vars.name, 'Sam'); assert.equal(b.vars.role, 'Editor'); assert.equal(b.html, a.html);
  const c = resolveScene({ css: a.css + '.x{}' }, b); assert.equal(c.edited, true);
  const d = resolveScene({ template: 'stat_counter' }, c); assert.equal(d.template, 'stat_counter'); assert.equal(d.vars.name, undefined, 'vars of another template are dropped');
  const raw = resolveScene({ html: '<i></i>', js: 'var tl = VS.timeline();', duration: 2 });
  assert.equal(raw.template, undefined); assert.equal(raw.transparent, false); assert.equal(raw.duration, 2);
  assert.throws(() => resolveScene({}), /template name, or html and js/);
  assert.throws(() => findTemplate('nope'), /title_card/);
});

test('motion scene tools are registered with compact schemas', () => {
  const tools = {};
  register({ def: (name, d, properties, required, run, extra) => { tools[name] = { properties, required, extra }; }, S: (d) => ({ type: 'string', description: d }), N: (d) => ({ type: 'number', description: d }), B: (d) => ({ type: 'boolean', description: d }) });
  assert.deepEqual(Object.keys(tools).sort(), ['add_motion_scene', 'get_3d_settings', 'get_motion_scene', 'motion_scene_templates', 'set_3d_settings', 'update_motion_scene']);
  assert.ok(tools.add_motion_scene.properties.three && tools.get_3d_settings.extra.reads && tools.set_3d_settings.properties.enabled);
  assert.ok(tools.add_motion_scene.properties.template && tools.add_motion_scene.properties.vars);
  assert.ok(tools.get_motion_scene.extra.reads && tools.motion_scene_templates.extra.reads);
});

test('3D scenes: off by default, templates carry their 3D options', () => {
  assert.equal(THREE_DEFAULTS.enabled, false); assert.equal(threeSettings({}).enabled, false); assert.equal(threeSettings({ three: { enabled: true } }).enabled, true);
  const t3 = TEMPLATES.filter(is3d); assert.equal(t3.length, 10);
  for (const t of t3) { assert.ok(THREE_LOOKS.includes(t.three.look), t.name); assert.ok(/VS3\./.test(t.js), t.name + ' uses VS3'); }
  const a = resolveScene({ template: 'title_3d', vars: { title: 'HI' } }); assert.equal(a.three.look, 'studio'); assert.equal(a.vars.title, 'HI');
  const b = resolveScene({ three: { look: 'neon' } }, a); assert.equal(b.three.look, 'neon'); assert.equal(b.vars.title, 'HI');
  const c = resolveScene({ template: 'title_card' }, b); assert.equal(c.three, undefined, 'a 2D template drops the 3D options');
  const raw = resolveScene({ html: '<i></i>', js: 'var tl = VS.timeline();', three: {} }); assert.deepEqual(raw.three, {});
  const o = threeOptions({ look: 'nope', quality: 'max', bloom: 9, exposure: 0 }, THREE_DEFAULTS);
  assert.equal(o.look, 'studio'); assert.equal(o.quality, 'high'); assert.equal(o.bloom, 3); assert.equal(o.exposure, 1); assert.equal(o.enabled, undefined);
});
