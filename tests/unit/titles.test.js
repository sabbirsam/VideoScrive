import test from 'node:test'; import assert from 'node:assert/strict';
import { TEXT_ANIMS, TEXT_DEFAULT, TEXT_TEMPLATES } from '../../src/core/model.js';
import { drawText } from '../../src/renderer/draw.js';

// A stand-in 2D context that records what would be painted and how visibly.
function canvas() {
  const painted = [], stack = [];
  const ctx = {
    painted, globalAlpha: 1, depthOfSaves: () => stack.length,
    save() { stack.push(this.globalAlpha); }, restore() { this.globalAlpha = stack.pop(); },
    measureText: (s) => ({ width: [...s].length * 20 }),
    fillText(s, x, y) { painted.push({ s, x, y, alpha: this.globalAlpha }); },
  };
  for (const n of ['clearRect', 'translate', 'rotate', 'scale', 'beginPath', 'roundRect', 'fill', 'fillRect', 'strokeText']) ctx[n] = () => {};
  return ctx;
}
const draw = (text, t) => { const ctx = canvas(); drawText(ctx, 1920, 1080, { duration: 4, text: { ...TEXT_DEFAULT, ...text } }, t); assert.equal(ctx.depthOfSaves(), 0, 'unbalanced save/restore'); return ctx.painted.filter((p) => p.alpha > 0); };
const letterAnims = TEXT_ANIMS.filter((a) => a.startsWith('letters_'));

test('text styles use only known settings and animations', () => {
  for (const [key, style] of Object.entries(TEXT_TEMPLATES)) {
    assert.match(key, /^[a-z0-9_]+$/);
    for (const [k, v] of Object.entries(style)) {
      assert.ok(k in TEXT_DEFAULT, `${key}: unknown setting ${k}`);
      assert.equal(typeof v, typeof TEXT_DEFAULT[k], `${key}.${k}`);
      if (k === 'animIn' || k === 'animOut') assert.ok(TEXT_ANIMS.includes(v), `${key}: unknown animation ${v}`);
    }
  }
});

test('per-letter animations start hidden, stagger, and end with every letter at rest', () => {
  assert.equal(letterAnims.length, 12);
  for (const kind of letterAnims) {
    const text = { content: 'ab cd\nef', animIn: kind, animOut: kind, animDuration: 1, shadow: 0 };
    assert.equal(draw(text, 0).length, 0, `${kind} at the start`);
    const part = draw(text, 0.5); assert.ok(part.length && (part.length < 6 || part.some((p) => p.alpha < 1)), `${kind} half way`);
    const rest = draw(text, 2);
    assert.deepEqual(rest.map((p) => p.s), ['a', 'b', 'c', 'd', 'e', 'f'], `${kind} at rest`);
    assert.ok(rest.every((p) => p.alpha === 1), kind);
    assert.equal(draw(text, 4).length, 0, `${kind} at the end`);
  }
});

test('letters keep Bangla conjuncts and vowel signs together', () => {
  const rest = draw({ content: 'ক্ষমা', animIn: 'letters_pop' }, 2);
  assert.deepEqual(rest.map((p) => p.s), ['ক্ষ', 'মা']);
});

test('every text style and animation draws', () => {
  for (const style of Object.values(TEXT_TEMPLATES)) for (const t of [0, 0.2, 2, 3.9]) draw({ ...style, content: 'Hello there' }, t);
  for (const kind of TEXT_ANIMS) for (const t of [0.1, 2, 3.9]) draw({ animIn: kind, animOut: kind }, t);
});
