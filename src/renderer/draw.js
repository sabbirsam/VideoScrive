// Draws text and shape clips onto a 2D canvas the size of the frame.
import { easeFn } from '../core/model.js';
const clamp = (x) => Math.min(1, Math.max(0, x));
const back = (t) => 1 + 2.70158 * (t - 1) ** 3 + 1.70158 * (t - 1) ** 2;

function wrap(ctx, text, max) {
  const lines = [];
  for (const raw of text.replace(/\\n/g, '\n').split('\n')) {
    let line = [];
    for (const w of raw.split(/\s+/).filter(Boolean)) { if (line.length && ctx.measureText([...line, w].join(' ')).width > max) { lines.push(line); line = [w]; } else line.push(w); }
    lines.push(line);
  }
  return lines;
}

// Fixed pseudo-random number in [0, 1) for a letter, so a frame always draws the same.
const rnd = (i, salt) => { const v = Math.sin((i + 1) * 12.9898 + salt * 78.233) * 43758.5453; return v - Math.floor(v); };
const segmenter = new Intl.Segmenter();
// Letters as a reader sees them: accents stay with their letter, and Indic conjuncts stay whole.
function letters(word) {
  const out = [];
  for (const { segment } of segmenter.segment(word)) { if (out.length && /[\u094d\u09cd\u0a4d\u0acd\u0b4d\u0bcd\u0c4d\u0ccd\u0d4d]\u200d?$/.test(out.at(-1))) out[out.length - 1] += segment; else out.push(segment); }
  return out;
}

// Where each letter comes in the queue, from 0 (first) to 1 (last).
function letterDelays(kind, glyphs) {
  const n = glyphs.length, step = (i) => (n > 1 ? i / (n - 1) : 0);
  if (kind === 'letters_random') { const rank = []; glyphs.map((_, i) => i).sort((a, b) => rnd(a, 1) - rnd(b, 1)).forEach((i, r) => { rank[i] = r; }); return glyphs.map((_, i) => step(rank[i])); }
  if (kind === 'letters_center_out') { const far = Math.max(1, ...glyphs.map((g) => g.off)); return glyphs.map((g) => g.off / far); }
  return glyphs.map((_, i) => step(i));
}

// How one letter looks when it is `q` of the way in (0 hidden, 1 at rest).
function letterPose(kind, q, i, size, k) {
  const e = easeFn('ease_out')(q), m = { al: clamp(q * 2), dx: 0, dy: 0, sx: 1, sy: 1, rot: 0, blur: 0 };
  if (kind === 'letters_pop') m.sx = m.sy = Math.max(0.01, back(q));
  if (kind === 'letters_rise' || kind === 'letters_center_out') m.dy = (1 - e) * size * 0.8;
  if (kind === 'letters_drop') m.dy = -(1 - easeFn('bounce')(q)) * size;
  if (kind === 'letters_fade' || kind === 'letters_random') m.al = q;
  if (kind === 'letters_blur') { m.al = q; m.blur = (1 - e) * 24 * k; }
  if (kind === 'letters_spin') { m.rot = (1 - e) * -Math.PI * 2; m.sx = m.sy = Math.max(0.01, e); }
  if (kind === 'letters_flip') m.sy = Math.max(0.01, back(q));
  if (kind === 'letters_scatter') { m.dx = (1 - e) * (rnd(i, 2) - 0.5) * size * 10; m.dy = (1 - e) * (rnd(i, 3) - 0.5) * size * 7; m.rot = (1 - e) * (rnd(i, 4) - 0.5) * Math.PI * 2; }
  if (kind === 'letters_wave_in') m.dy = (1 - q) * Math.cos(q * Math.PI * 3) * size * 0.8;
  return m;
}

function setFont(ctx, s, size, k) {
  ctx.font = `${s.italic ? 'italic ' : ''}${s.bold ? 'bold ' : ''}${size}px "${s.font.replace(/["\\]/g, '')}", "Segoe UI Emoji", sans-serif`;
  ctx.letterSpacing = s.letterSpacing * k + 'px';
}
// Size of a title at scale 1, as parts of the frame, with its background box.
let ruler;
export function textBox(p, c) {
  const s = c.text, H = 1080, W = (H * p.width) / p.height, ctx = (ruler ||= new OffscreenCanvas(8, 8).getContext('2d')); setFont(ctx, s, s.size, 1);
  const lines = wrap(ctx, s.content, W * 0.9), pad = s.background ? s.padding : 6; return { w: (Math.max(s.size * 0.5, ...lines.map((l) => ctx.measureText(l.join(' ')).width)) + pad * 2) / W, h: (s.size * s.lineHeight * lines.length + pad * 1.2) / H };
}

export function drawText(ctx, W, H, c, t) {
  const s = c.text, k = H / 1080, size = s.size * k, dur = Math.min(s.animDuration, c.duration / 2);
  const a = s.animIn === 'none' ? 1 : clamp(t / dur), b = s.animOut === 'none' ? 1 : clamp((c.duration - t) / dur);
  const leaving = b < 1 && a >= 1, kind = leaving ? s.animOut : s.animIn, p = leaving ? b : a, e = easeFn('ease_out')(p);
  ctx.save(); ctx.clearRect(0, 0, W, H);
  setFont(ctx, s, size, k); ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  const lines = wrap(ctx, s.content, W * 0.9), lh = size * s.lineHeight, widths = lines.map((l) => ctx.measureText(l.join(' ')).width);
  const bw = Math.max(1, ...widths), bh = lh * lines.length, pad = s.padding * k, words = lines.flat(), chars = words.join(' ').length;
  let dx = 0, dy = 0, scale = 1, alpha = 1, rot = 0, blur = 0;
  const wordly = ['typewriter', 'word_by_word', 'wave', 'karaoke'].includes(kind);
  const perLetter = String(kind).startsWith('letters_'), glyphs = [];
  if (perLetter) alpha = clamp(p * 4); // the background box; each letter has its own timing
  else if (kind !== 'none' && !(wordly && kind !== 'wave')) alpha = clamp(p * 1.5);
  if (kind === 'rise') dy = (1 - e) * size; if (kind === 'drop') dy = -(1 - e) * size;
  if (kind === 'slide_right') dx = -(1 - e) * W * 0.4; if (kind === 'slide_left') dx = (leaving ? -1 : 1) * (1 - e) * W * 0.4;
  if (kind === 'pop') scale = Math.max(0.01, back(p)); if (kind === 'spin_in') { rot = (1 - e) * -Math.PI; scale = Math.max(0.01, e); } if (kind === 'blur_in') blur = (1 - e) * 24 * k;
  ctx.globalAlpha = alpha; if (blur > 0.3) ctx.filter = `blur(${blur}px)`;
  ctx.translate(W / 2 + dx, H / 2 + dy); ctx.rotate(rot); ctx.scale(scale, scale);
  if (s.background) { ctx.fillStyle = s.background; ctx.beginPath(); ctx.roundRect(-bw / 2 - pad, -bh / 2 - pad * 0.6, bw + pad * 2, bh + pad * 1.2, s.radius * k); ctx.fill(); }
  const space = ctx.measureText(' ').width; let wi = 0, ci = 0;
  const shade = () => { ctx.shadowColor = `rgba(0,0,0,${s.shadow})`; ctx.shadowBlur = size * 0.14; ctx.shadowOffsetY = size * 0.04; };
  const extrude = (str, x, y) => { if (!s.depth) return; const n = Math.ceil(s.depth * k); ctx.fillStyle = s.depthColor || '#333333'; for (let d = n; d > 0; d--) { if (d === n && s.shadow) shade(); ctx.fillText(str, x + d * 0.7, y + d); ctx.shadowColor = 'transparent'; } };
  const outline = (str, x, y) => { if (!s.strokeWidth) return; if (s.shadow && !s.depth) shade(); ctx.strokeStyle = s.stroke; ctx.lineWidth = s.strokeWidth * 2 * k; ctx.strokeText(str, x, y); ctx.shadowColor = 'transparent'; };
  const face = (str, x, y, color) => { if (s.shadow && !s.depth && !s.strokeWidth) shade(); ctx.fillStyle = color; ctx.fillText(str, x, y); ctx.shadowColor = 'transparent'; };
  lines.forEach((line, li) => {
    let x = s.align === 'left' ? -bw / 2 : s.align === 'right' ? bw / 2 - widths[li] : -widths[li] / 2;
    const y = -bh / 2 + lh * (li + 0.5);
    for (const word of line) {
      const ww = ctx.measureText(word).width; let show = word, yy = y, al = alpha, color = s.color;
      if (kind === 'typewriter') show = word.slice(0, Math.max(0, Math.floor(p * chars + 0.001) - ci));
      if (kind === 'word_by_word') al = clamp(p * words.length - wi);
      if (kind === 'wave' || (s.animIn === 'wave' && !leaving)) yy += Math.sin(t * 4 - wi * 0.8) * size * 0.12;
      if (s.animIn === 'karaoke') { const q = s.words?.[wi] || { start: (wi / words.length) * c.duration, end: ((wi + 1) / words.length) * c.duration }; if (t >= q.start && t < q.end) color = s.highlight; }
      ctx.globalAlpha = al; ctx.textAlign = 'left';
      if (perLetter) {
        const parts = letters(word), before = line.slice(0, line.indexOf(word)).reduce((m, w) => m + letters(w).length, 0), mid = (line.reduce((m, w) => m + letters(w).length, 0) - 1) / 2;
        let done = '', from = 0;
        parts.forEach((ch, n) => { done += ch; const to = ctx.measureText(done).width; glyphs.push({ ch, x: x + from, w: to - from, y: yy, color, off: Math.abs(before + n - mid) }); from = to; });
      } else if (show && al > 0) { extrude(show, x, yy); outline(show, x, yy); face(show, x, yy, color); }
      x += ww + space; wi++; ci += word.length + 1;
    }
  });
  if (perLetter) drawLetters();
  ctx.restore();

  // All depths, then all outlines, then all faces, so one letter's outline never covers its neighbour.
  function drawLetters() {
    const typing = kind === 'letters_typeglow', shown = Math.floor(p * glyphs.length + 0.001), delays = letterDelays(kind, glyphs), span = 0.4;
    const poses = glyphs.map((g, i) => (typing ? { al: i < shown ? 1 : 0, dx: 0, dy: 0, sx: 1, sy: 1, rot: 0, blur: 0 } : letterPose(kind, clamp((p - delays[i] * (1 - span)) / span), i, size, k)));
    const newest = typing && p < 1 ? shown - 1 : -1;
    for (const paint of [extrude, outline, face]) glyphs.forEach((g, i) => {
      const m = poses[i];
      if (m.al <= 0) return;
      ctx.save(); ctx.globalAlpha = m.al; if (m.blur > 0.3) ctx.filter = `blur(${m.blur}px)`;
      ctx.translate(g.x + g.w / 2 + m.dx, g.y + m.dy); ctx.rotate(m.rot); ctx.scale(m.sx, m.sy);
      paint(g.ch, -g.w / 2, 0, i === newest ? s.highlight : g.color);
      if (i === newest && paint === face) { ctx.shadowColor = ctx.fillStyle = s.highlight; ctx.shadowBlur = size * 0.45; ctx.shadowOffsetY = 0; ctx.fillText(g.ch, -g.w / 2, 0); ctx.fillRect(g.w / 2 + size * 0.04, -size * 0.45, size * 0.07, size * 0.9); }
      ctx.restore();
    });
  }
}

export function drawShape(ctx, W, H, c) {
  const s = c.shape, w = s.w * W, h = s.h * H, k = H / 1080;
  ctx.save(); ctx.clearRect(0, 0, W, H); ctx.translate(W / 2, H / 2);
  if (s.emoji) { ctx.font = `${Math.min(w, h)}px "Segoe UI Emoji"`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(s.emoji, 0, 0); ctx.restore(); return; }
  ctx.fillStyle = ctx.strokeStyle = s.color; ctx.lineWidth = Math.max(2, 8 * k); ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.beginPath();
  const poly = (n, f) => { for (let i = 0; i < n; i++) { const [x, y] = f(i); ctx[i ? 'lineTo' : 'moveTo'](x, y); } ctx.closePath(); };
  switch (s.shape) {
    case 'round_rect': ctx.roundRect(-w / 2, -h / 2, w, h, Math.min(w, h) * 0.18); break;
    case 'ellipse': ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, 7); break;
    case 'triangle': poly(3, (i) => [[0, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]][i]); break;
    case 'star': poly(10, (i) => { const r = i % 2 ? 0.42 : 1, a = (i * Math.PI) / 5 - Math.PI / 2; return [(Math.cos(a) * r * w) / 2, (Math.sin(a) * r * h) / 2]; }); break;
    case 'burst': poly(32, (i) => { const r = i % 2 ? 0.78 : 1, a = (i * Math.PI) / 16; return [(Math.cos(a) * r * w) / 2, (Math.sin(a) * r * h) / 2]; }); break;
    case 'heart': ctx.moveTo(0, h * 0.45); ctx.bezierCurveTo(-w * 0.75, -h * 0.05, -w * 0.4, -h * 0.62, 0, -h * 0.22); ctx.bezierCurveTo(w * 0.4, -h * 0.62, w * 0.75, -h * 0.05, 0, h * 0.45); break;
    case 'arrow': poly(7, (i) => [[-w / 2, -h * 0.16], [w * 0.1, -h * 0.16], [w * 0.1, -h / 2], [w / 2, 0], [w * 0.1, h / 2], [w * 0.1, h * 0.16], [-w / 2, h * 0.16]][i]); break;
    case 'line': ctx.moveTo(-w / 2, 0); ctx.lineTo(w / 2, 0); ctx.stroke(); ctx.restore(); return;
    case 'bubble': ctx.roundRect(-w / 2, -h / 2, w, h * 0.78, Math.min(w, h) * 0.16); ctx.moveTo(-w * 0.25, h * 0.26); ctx.lineTo(-w * 0.32, h / 2); ctx.lineTo(-w * 0.05, h * 0.26); break;
    case 'ring': ctx.lineWidth = Math.min(w, h) * 0.08; ctx.ellipse(0, 0, w * 0.46, h * 0.46, 0, 0, 7); ctx.stroke(); ctx.restore(); return;
    default: ctx.rect(-w / 2, -h / 2, w, h);
  }
  if (s.filled) ctx.fill(); else ctx.stroke();
  ctx.restore();
}
