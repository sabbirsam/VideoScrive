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

export function drawText(ctx, W, H, c, t) {
  const s = c.text, k = H / 1080, size = s.size * k, dur = Math.min(s.animDuration, c.duration / 2);
  const a = s.animIn === 'none' ? 1 : clamp(t / dur), b = s.animOut === 'none' ? 1 : clamp((c.duration - t) / dur);
  const leaving = b < 1 && a >= 1, kind = leaving ? s.animOut : s.animIn, p = leaving ? b : a, e = easeFn('ease_out')(p);
  ctx.save(); ctx.clearRect(0, 0, W, H);
  ctx.font = `${s.italic ? 'italic ' : ''}${s.bold ? 'bold ' : ''}${size}px "${s.font.replace(/["\\]/g, '')}", "Segoe UI Emoji", sans-serif`;
  ctx.letterSpacing = s.letterSpacing * k + 'px'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  const lines = wrap(ctx, s.content, W * 0.9), lh = size * s.lineHeight, widths = lines.map((l) => ctx.measureText(l.join(' ')).width);
  const bw = Math.max(1, ...widths), bh = lh * lines.length, pad = s.padding * k, words = lines.flat(), chars = words.join(' ').length;
  let dx = 0, dy = 0, scale = 1, alpha = 1, rot = 0, blur = 0;
  const wordly = ['typewriter', 'word_by_word', 'wave', 'karaoke'].includes(kind);
  if (kind !== 'none' && !(wordly && kind !== 'wave')) alpha = clamp(p * 1.5);
  if (kind === 'rise') dy = (1 - e) * size; if (kind === 'drop') dy = -(1 - e) * size;
  if (kind === 'slide_right') dx = -(1 - e) * W * 0.4; if (kind === 'slide_left') dx = (leaving ? -1 : 1) * (1 - e) * W * 0.4;
  if (kind === 'pop') scale = Math.max(0.01, back(p)); if (kind === 'spin_in') { rot = (1 - e) * -Math.PI; scale = Math.max(0.01, e); } if (kind === 'blur_in') blur = (1 - e) * 24 * k;
  ctx.globalAlpha = alpha; if (blur > 0.3) ctx.filter = `blur(${blur}px)`;
  ctx.translate(W / 2 + dx, H / 2 + dy); ctx.rotate(rot); ctx.scale(scale, scale);
  if (s.background) { ctx.fillStyle = s.background; ctx.beginPath(); ctx.roundRect(-bw / 2 - pad, -bh / 2 - pad * 0.6, bw + pad * 2, bh + pad * 1.2, s.radius * k); ctx.fill(); }
  const space = ctx.measureText(' ').width; let wi = 0, ci = 0;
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
      if (show && al > 0) {
        if (s.depth) { const n = Math.ceil(s.depth * k), sh = s.shadow; ctx.fillStyle = s.depthColor || '#333333'; for (let d = n; d > 0; d--) { if (d === n && sh) { ctx.shadowColor = `rgba(0,0,0,${sh})`; ctx.shadowBlur = size * 0.14; ctx.shadowOffsetY = size * 0.04; } ctx.fillText(show, x + d * 0.7, yy + d); ctx.shadowColor = 'transparent'; } }
        if (s.shadow && !s.depth) { ctx.shadowColor = `rgba(0,0,0,${s.shadow})`; ctx.shadowBlur = size * 0.14; ctx.shadowOffsetY = size * 0.04; }
        if (s.strokeWidth) { ctx.strokeStyle = s.stroke; ctx.lineWidth = s.strokeWidth * 2 * k; ctx.strokeText(show, x, yy); ctx.shadowColor = 'transparent'; }
        ctx.fillStyle = color; ctx.fillText(show, x, yy); ctx.shadowColor = 'transparent';
      }
      x += ww + space; wi++; ci += word.length + 1;
    }
  });
  ctx.restore();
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
