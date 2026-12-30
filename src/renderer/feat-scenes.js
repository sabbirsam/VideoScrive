// Feature: motion scenes. HTML + CSS + one paused GSAP timeline, drawn frame by frame into a video clip
// (see docs/MOTION-SCENES.md). The full scene source is kept on the media item (media.scene), so it can be edited later.
// register(kit) adds the AI/MCP tools; actions/menus add the editor; selftests(ctx) proves it.

const KIND = 'Rendering motion scene';
import { TEMPLATES_3D } from './scenes3d.js';
const FIELDS = ['template', 'vars', 'html', 'css', 'js', 'duration', 'transparent', 'assets', 'three'];

// ---- Templates: original designs. Each one is fully driven by vars, so an AI only sends a name and a few values.
// Sizes use --u (1 unit = 1px at 1080p, scales with the frame) and percentages, so they work at any size and shape.
const T = (name, about, duration, transparent, vars, html, css, js) => ({ name, about, duration, transparent, vars, html: html.trim(), css: css.trim(), js: js.trim() });
export const TEMPLATES = [
  T('title_card', 'Full-screen title: letters rise out of blur one by one, accent line, subtitle, soft moving glows.', 4, false,
    { kicker: 'INTRODUCING', title: 'Make something bold', subtitle: 'A new way to tell your story', accent: '#7c5cff', accent2: '#00d4ff', background: '#0b0b14', textColor: '#ffffff', font: 'Montserrat' },
    `<div class="bg"><div class="glow g1"></div><div class="glow g2"></div><div class="grid"></div></div>
<div class="wrap"><div class="kicker"></div><h1 class="title"></h1><div class="bar"></div><p class="sub"></p></div>`,
    `.bg{position:absolute;inset:0;background:var(--background);overflow:hidden}
.glow{position:absolute;width:70vmax;height:70vmax;border-radius:50%;filter:blur(calc(120*var(--u)));opacity:.55}
.g1{left:-20vmax;top:-30vmax;background:var(--accent)}.g2{right:-25vmax;bottom:-35vmax;background:var(--accent2)}
.grid{position:absolute;inset:0;opacity:.18;background-image:linear-gradient(rgba(255,255,255,.12) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.12) 1px,transparent 1px);background-size:calc(80*var(--u)) calc(80*var(--u));-webkit-mask-image:radial-gradient(circle at 50% 50%,#000 10%,transparent 70%)}
.wrap{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:0 10%;color:var(--textColor)}
.kicker{font:700 calc(26*var(--u))/1 Inter,sans-serif;letter-spacing:.35em;color:var(--accent2);margin-bottom:calc(30*var(--u))}
.title{margin:0;font:800 calc(124*var(--u))/1.04 var(--font),Montserrat,sans-serif;letter-spacing:-.02em}
.title .vs-word{overflow:hidden;padding:.06em .02em .1em;margin-bottom:-.1em;vertical-align:top}
.bar{width:calc(220*var(--u));height:calc(8*var(--u));border-radius:99px;margin:calc(34*var(--u)) 0 calc(30*var(--u));background:linear-gradient(90deg,var(--accent),var(--accent2))}
.sub{margin:0;font:500 calc(40*var(--u))/1.3 Inter,sans-serif;opacity:.82;max-width:1400px}`,
    `var V = VS.vars, D = VS.duration, u = VS.u;
VS.text('.kicker', V.kicker); VS.text('.sub', V.subtitle);
var chars = VS.split('.title', V.title);
var tl = VS.timeline({ defaults: { ease: 'power3.out' } });
tl.from('.glow', { scale: 0.5, opacity: 0, duration: 1.6, stagger: 0.25, ease: 'sine.out' }, 0)
  .from('.grid', { opacity: 0, duration: 1.4 }, 0)
  .from('.kicker', { y: 24 * u, opacity: 0, letterSpacing: '0.8em', duration: 0.9, ease: 'expo.out' }, 0.1)
  .from(chars, { yPercent: 115, rotate: 6, opacity: 0, filter: 'blur(10px)', duration: 0.9, ease: 'expo.out', stagger: Math.min(0.04, 0.9 / Math.max(1, chars.length)) }, 0.28)
  .from('.bar', { scaleX: 0, duration: 0.9, ease: 'expo.inOut' }, 0.65)
  .from('.sub', { y: 28 * u, opacity: 0, filter: 'blur(6px)', duration: 0.8 }, 0.85)
  .to('.g1', { x: 90 * u, y: 50 * u, duration: D, ease: 'none' }, 0)
  .to('.g2', { x: -90 * u, y: -40 * u, duration: D, ease: 'none' }, 0)
  .fromTo('.wrap', { scale: 1 }, { scale: 1.035, duration: D, ease: 'none' }, 0)
  .to('.wrap', { opacity: 0, y: -24 * u, filter: 'blur(8px)', duration: 0.45, ease: 'power2.in' }, Math.max(1.6, D - 0.5));`),

  T('lower_third', 'See-through name tag for the lower left: panel wipes in, name rises, accent underline grows, role fades in.', 5, true,
    { name: 'Alex Morgan', role: 'Product Designer', accent: '#ff4d6d', textColor: '#ffffff', panel: 'rgba(14,14,22,0.86)', side: 'left' },
    `<div class="lt"><div class="panel"><div class="name"></div><div class="line"></div><div class="role"></div></div></div>`,
    `.lt{position:absolute;bottom:11%;left:6%;right:auto}
.lt.right{left:auto;right:6%}
.panel{background:var(--panel);color:var(--textColor);padding:calc(26*var(--u)) calc(44*var(--u)) calc(28*var(--u));border-radius:calc(18*var(--u));box-shadow:0 calc(20*var(--u)) calc(60*var(--u)) rgba(0,0,0,.35);min-width:calc(420*var(--u))}
.name{font:800 calc(58*var(--u))/1.05 Montserrat,sans-serif;letter-spacing:-.01em;overflow:hidden;padding-bottom:.08em}
.line{height:calc(6*var(--u));width:calc(120*var(--u));border-radius:99px;background:var(--accent);margin:calc(14*var(--u)) 0 calc(14*var(--u));transform-origin:0 50%}
.role{font:500 calc(30*var(--u))/1.2 Inter,sans-serif;opacity:.8;letter-spacing:.02em}`,
    `var V = VS.vars, D = VS.duration, u = VS.u;
if (V.side === 'right') VS.$('.lt').classList.add('right');
var words = VS.split('.name', V.name, 'words'); VS.text('.role', V.role);
var out = Math.max(1.6, D - 0.7), tl = VS.timeline({ defaults: { ease: 'expo.out' } });
tl.fromTo('.panel', { clipPath: 'inset(0% 100% 0% 0% round 18px)' }, { clipPath: 'inset(0% 0% 0% 0% round 18px)', duration: 0.8, ease: 'expo.inOut' }, 0)
  .from(words, { yPercent: 110, opacity: 0, duration: 0.7, stagger: 0.08 }, 0.35)
  .from('.line', { scaleX: 0, duration: 0.7 }, 0.55)
  .from('.role', { x: -20 * u, opacity: 0, duration: 0.6 }, 0.65)
  .to(['.role', words], { opacity: 0, duration: 0.25, ease: 'power2.in' }, out)
  .to('.panel', { clipPath: 'inset(0% 0% 0% 100% round 18px)', duration: 0.55, ease: 'expo.in' }, out + 0.12);`),

  T('feature_callout', 'See-through card at the side: badge, title and a list where each item gets a drawn check mark in turn.', 6, true,
    { badge: 'NEW', title: 'Why teams love it', items: ['Edit in half the time', 'Works offline', 'Export in 4K'], accent: '#00c2a8', textColor: '#ffffff', panel: 'rgba(14,16,24,0.88)', side: 'right' },
    `<div class="card"><div class="badge"></div><h2 class="title"></h2><ul class="items"></ul></div>`,
    `.card{position:absolute;top:50%;right:7%;width:38%;transform:translateY(-50%);background:var(--panel);color:var(--textColor);border-radius:calc(28*var(--u));padding:calc(48*var(--u)) calc(52*var(--u));box-shadow:0 calc(30*var(--u)) calc(90*var(--u)) rgba(0,0,0,.4);border:1px solid rgba(255,255,255,.08)}
.card.left{right:auto;left:7%}
.badge{display:inline-block;font:800 calc(22*var(--u))/1 Inter,sans-serif;letter-spacing:.2em;color:#0b0b10;background:var(--accent);padding:calc(10*var(--u)) calc(18*var(--u));border-radius:99px}
.title{margin:calc(24*var(--u)) 0 calc(30*var(--u));font:800 calc(56*var(--u))/1.08 Montserrat,sans-serif;letter-spacing:-.01em}
.items{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:calc(22*var(--u))}
.items li{display:flex;align-items:center;gap:calc(22*var(--u));font:500 calc(36*var(--u))/1.2 Inter,sans-serif}
.items svg{flex:none;width:calc(48*var(--u));height:calc(48*var(--u))}
.items circle{fill:none;stroke:var(--accent);stroke-width:3;opacity:.35}.items path{fill:none;stroke:var(--accent);stroke-width:4;stroke-linecap:round;stroke-linejoin:round}`,
    `var V = VS.vars, D = VS.duration, u = VS.u, NS = 'http://www.w3.org/2000/svg';
if (V.side === 'left') VS.$('.card').classList.add('left');
VS.text('.badge', V.badge); if (!V.badge) VS.$('.badge').style.display = 'none';
var tw = VS.split('.title', V.title, 'words'), list = VS.$('.items');
(Array.isArray(V.items) ? V.items : String(V.items || '').split('|')).forEach(function (t) {
  var li = document.createElement('li'), svg = document.createElementNS(NS, 'svg'), c = document.createElementNS(NS, 'circle'), p = document.createElementNS(NS, 'path'), s = document.createElement('span');
  svg.setAttribute('viewBox', '0 0 48 48'); c.setAttribute('cx', 24); c.setAttribute('cy', 24); c.setAttribute('r', 21); p.setAttribute('d', 'M14 25l7 7 13-15');
  p.setAttribute('stroke-dasharray', 40); p.setAttribute('stroke-dashoffset', 40);
  svg.append(c, p); s.textContent = t; li.append(svg, s); list.append(li);
});
var lis = VS.$$('.items li'), out = Math.max(2, D - 0.6), tl = VS.timeline({ defaults: { ease: 'expo.out' } });
var fromX = (V.side === 'left' ? -1 : 1) * 80 * u;
tl.from('.card', { x: fromX, opacity: 0, scale: 0.96, duration: 0.9 }, 0)
  .from('.badge', { scale: 0, duration: 0.6, ease: 'back.out(2.2)' }, 0.3)
  .from(tw, { y: 30 * u, opacity: 0, duration: 0.7, stagger: 0.06 }, 0.35);
lis.forEach(function (li, i) {
  var at = 0.8 + i * Math.min(0.45, (out - 1.4) / Math.max(1, lis.length));
  tl.from(li, { x: fromX * 0.4, opacity: 0, duration: 0.6 }, at)
    .from(li.querySelector('circle'), { scale: 0, transformOrigin: '50% 50%', duration: 0.5, ease: 'back.out(2)' }, at + 0.05)
    .to(li.querySelector('path'), { attr: { 'stroke-dashoffset': 0 }, duration: 0.45, ease: 'power2.out' }, at + 0.2);
});
tl.to('.card', { x: fromX * 0.6, opacity: 0, duration: 0.45, ease: 'power3.in' }, out);`),

  T('stat_counter', 'Full-screen big number that counts up inside a filling ring, with a label. Good for results and metrics.', 4, false,
    { value: 98, prefix: '', suffix: '%', decimals: 0, ring: 0.98, label: 'Customer satisfaction', accent: '#ffb020', accent2: '#ff4d6d', background: '#0d0d14', textColor: '#ffffff' },
    `<div class="bg"></div><div class="box"><svg class="ring" viewBox="0 0 400 400"><defs><linearGradient id="gr" x1="0" y1="0" x2="1" y2="1"><stop offset="0" class="s1"/><stop offset="1" class="s2"/></linearGradient></defs><circle class="track" cx="200" cy="200" r="180"/><circle class="fill" cx="200" cy="200" r="180"/></svg><div class="num"></div></div><div class="label"></div>`,
    `.bg{position:absolute;inset:0;background:radial-gradient(circle at 50% 42%,rgba(255,255,255,.07),transparent 55%),var(--background)}
.box{position:absolute;left:50%;top:44%;width:calc(520*var(--u));height:calc(520*var(--u));transform:translate(-50%,-50%)}
.ring{position:absolute;inset:0;width:100%;height:100%;transform:rotate(-90deg)}
.track{fill:none;stroke:rgba(255,255,255,.08);stroke-width:16}.fill{fill:none;stroke:url(#gr);stroke-width:16;stroke-linecap:round}
.s1{stop-color:var(--accent)}.s2{stop-color:var(--accent2)}
.num{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:var(--textColor);font:800 calc(150*var(--u))/1 Montserrat,sans-serif;letter-spacing:-.03em;font-variant-numeric:tabular-nums}
.label{position:absolute;left:10%;right:10%;top:76%;text-align:center;color:var(--textColor);font:600 calc(46*var(--u))/1.2 Inter,sans-serif;opacity:.85}`,
    `var V = VS.vars, D = VS.duration, u = VS.u, C = 2 * Math.PI * 180, dec = Math.max(0, Math.min(3, +V.decimals || 0));
var fill = VS.$('.fill'), num = VS.$('.num'), ring = V.ring == null ? 1 : Math.max(0, Math.min(1, +V.ring));
fill.setAttribute('stroke-dasharray', C); fill.setAttribute('stroke-dashoffset', C);
VS.text('.label', V.label);
var o = { v: 0 }, show = function () { num.textContent = (V.prefix || '') + o.v.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec }) + (V.suffix || ''); };
show();
var run = Math.min(2.2, Math.max(0.8, D - 1.4)), tl = VS.timeline();
tl.from('.box', { scale: 0.7, opacity: 0, duration: 0.8, ease: 'back.out(1.6)' }, 0)
  .to(fill, { attr: { 'stroke-dashoffset': C * (1 - ring) }, duration: run, ease: 'expo.out' }, 0.25)
  .to(o, { v: +V.value || 0, duration: run, ease: 'expo.out', onUpdate: show }, 0.25)
  .from('.label', { y: 30 * u, opacity: 0, filter: 'blur(6px)', duration: 0.7, ease: 'power3.out' }, 0.6)
  .to('.num', { scale: 1.06, duration: 0.18, ease: 'power2.out', yoyo: true, repeat: 1 }, 0.25 + run * 0.85)
  .to(['.box', '.label'], { opacity: 0, y: -20 * u, duration: 0.4, ease: 'power2.in' }, Math.max(run + 0.6, D - 0.45));`),

  T('end_card', 'Full-screen closing card: title, subtitle, a button that pops in with a light sweep, web address, floating particles.', 5, false,
    { title: 'Thanks for watching', subtitle: 'Start your free trial today', button: 'Get started', url: 'yourwebsite.com', accent: '#7c5cff', accent2: '#ff4dd8', background: '#09090f', textColor: '#ffffff' },
    `<div class="bg"></div><div class="dots"></div><div class="wrap"><h1 class="title"></h1><p class="sub"></p><div class="btn"><span class="lbl"></span><i class="shine"></i></div><div class="url"></div></div>`,
    `.bg{position:absolute;inset:0;background:radial-gradient(60% 60% at 50% 110%,color-mix(in srgb,var(--accent) 45%,transparent),transparent),radial-gradient(40% 40% at 85% 0%,color-mix(in srgb,var(--accent2) 30%,transparent),transparent),var(--background)}
.dots{position:absolute;inset:0;overflow:hidden}.dot{position:absolute;border-radius:50%;background:#fff}
.wrap{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;color:var(--textColor);padding:0 10%}
.title{margin:0;font:800 calc(110*var(--u))/1.05 Montserrat,sans-serif;letter-spacing:-.02em}
.title .vs-word{overflow:hidden;padding:.05em .02em .1em;vertical-align:top}
.sub{margin:calc(26*var(--u)) 0 calc(56*var(--u));font:500 calc(40*var(--u))/1.3 Inter,sans-serif;opacity:.8}
.btn{position:relative;overflow:hidden;padding:calc(28*var(--u)) calc(70*var(--u));border-radius:99px;background:linear-gradient(90deg,var(--accent),var(--accent2));box-shadow:0 calc(20*var(--u)) calc(60*var(--u)) color-mix(in srgb,var(--accent) 50%,transparent);font:800 calc(38*var(--u))/1 Inter,sans-serif;letter-spacing:.02em}
.shine{position:absolute;top:-20%;bottom:-20%;left:0;width:30%;background:linear-gradient(90deg,transparent,rgba(255,255,255,.65),transparent);transform:translateX(-200%) skewX(-20deg)}
.url{margin-top:calc(40*var(--u));font:600 calc(30*var(--u))/1 Inter,sans-serif;letter-spacing:.08em;opacity:.7}`,
    `var V = VS.vars, D = VS.duration, u = VS.u;
var tw = VS.split('.title', V.title, 'words'); VS.text('.sub', V.subtitle); VS.text('.lbl', V.button); VS.text('.url', V.url);
if (!V.button) VS.$('.btn').style.display = 'none';
var box = VS.$('.dots'), dots = [];
for (var i = 0; i < 40; i++) { var d = document.createElement('i'), s = (2 + Math.random() * 6) * u; d.className = 'dot'; d.style.width = d.style.height = s + 'px'; d.style.left = Math.random() * 100 + '%'; d.style.top = (60 + Math.random() * 50) + '%'; d.style.opacity = 0.1 + Math.random() * 0.4; box.append(d); dots.push(d); }
var tl = VS.timeline({ defaults: { ease: 'expo.out' } });
dots.forEach(function (d) { tl.to(d, { y: -(300 + Math.random() * 500) * u, x: (Math.random() - 0.5) * 120 * u, duration: D, ease: 'none' }, 0); });
tl.from('.bg', { opacity: 0, duration: 1 }, 0)
  .from(tw, { yPercent: 110, opacity: 0, duration: 0.9, stagger: 0.07 }, 0.15)
  .from('.sub', { y: 26 * u, opacity: 0, duration: 0.7 }, 0.5)
  .from('.btn', { scale: 0, opacity: 0, duration: 0.8, ease: 'back.out(2)' }, 0.75)
  .to('.shine', { x: '520%', duration: 0.9, ease: 'power2.inOut' }, 1.4)
  .from('.url', { opacity: 0, letterSpacing: '0.4em', duration: 0.9 }, 1.0)
  .to('.btn', { scale: 1.05, duration: 0.25, ease: 'power2.out', yoyo: true, repeat: 1 }, Math.min(D - 0.7, 2.4));`),

  T('kinetic_words', 'Full-screen kinetic typography: each word slams in on its own colour, evenly over the scene. 2 to 6 words.', 3, false,
    { words: ['Create', 'Edit', 'Inspire'], backgrounds: ['#0f0f1a', '#ff3d71', '#00c2a8'], colors: ['#ffffff', '#ffffff', '#0f0f1a'], font: 'Montserrat' },
    `<div class="stage"></div>`,
    `.stage{position:absolute;inset:0;overflow:hidden}
.slide{position:absolute;inset:0;display:flex;align-items:center;justify-content:center}
.word{font:900 calc(230*var(--u))/1 var(--font),Montserrat,sans-serif;letter-spacing:-.03em;text-transform:uppercase;white-space:nowrap}`,
    `var V = VS.vars, D = VS.duration, u = VS.u, stage = VS.$('.stage');
var words = (Array.isArray(V.words) ? V.words : String(V.words || '').split(/\\s+/)).filter(Boolean).slice(0, 8), bg = V.backgrounds || [], fg = V.colors || [];
var each = D / Math.max(1, words.length), tl = VS.timeline();
words.forEach(function (w, i) {
  var s = document.createElement('div'), t = document.createElement('div'); s.className = 'slide'; t.className = 'word'; t.textContent = w;
  s.style.background = bg[i % (bg.length || 1)] || '#111'; t.style.color = fg[i % (fg.length || 1)] || '#fff'; s.append(t); stage.append(s);
  // Fit the width even before the web font has loaded: heavy capitals are about 0.72 em wide, and the word grows 8% while shown.
  var size = Math.min(230 * u, (VS.width * 0.8) / (1.08 * 0.72 * Math.max(1, w.length))); t.style.fontSize = size + 'px';
  var fit = Math.min(1, (VS.width * 0.8) / 1.08 / Math.max(1, t.scrollWidth)); if (fit < 1) t.style.fontSize = (size * fit) + 'px';
  var at = i * each;
  tl.set(s, { autoAlpha: 0 }, 0).set(s, { autoAlpha: 1 }, at);
  if (i) tl.from(s, { clipPath: i % 2 ? 'inset(0 0 100% 0)' : 'inset(100% 0 0 0)', duration: Math.min(0.35, each * 0.4), ease: 'expo.out' }, at);
  tl.from(t, { scale: 2.4, opacity: 0, filter: 'blur(14px)', duration: Math.min(0.5, each * 0.6), ease: 'expo.out' }, at)
    .fromTo(t, { x: -6 * u }, { x: 6 * u, duration: 0.05, repeat: 3, yoyo: true, ease: 'none' }, at + Math.min(0.45, each * 0.5))
    .to(t, { scale: 1.08, duration: each, ease: 'none' }, at);
});`),

  T('wipe_transition', 'See-through transition: three colour panels sweep across, covering the frame in the middle. Put it over a cut.', 1.2, true,
    { colors: ['#7c5cff', '#00d4ff', '#0b0b14'], direction: 'right' },
    `<div class="p"></div><div class="p"></div><div class="p"></div>`,
    `.p{position:absolute;inset:-2%;will-change:transform}`,
    `var V = VS.vars, D = VS.duration, ps = VS.$$('.p'), cols = V.colors || [];
var dir = { right: ['xPercent', -1], left: ['xPercent', 1], down: ['yPercent', -1], up: ['yPercent', 1] }[V.direction] || ['xPercent', -1];
ps.forEach(function (p, i) { p.style.background = cols[i % (cols.length || 1)] || '#000'; });
var half = D / 2, st = Math.min(0.08, D / 12), tl = VS.timeline(), a = {}, b = {}, c = {};
a[dir[0]] = 110 * dir[1]; b[dir[0]] = 0; c[dir[0]] = -110 * dir[1];
ps.forEach(function (p, i) {
  tl.fromTo(p, a, Object.assign({}, b, { duration: half - st * 2, ease: 'expo.inOut' }), i * st)
    .to(p, Object.assign({}, c, { duration: half - st * 2, ease: 'expo.inOut' }), half + (2 - i) * st);
});`),

  T('logo_reveal', 'Full-screen logo reveal: rings burst out, the logo (image path in "image", or a letter badge) pops in, name tracks in.', 4, false,
    { image: '', title: 'Your Brand', tagline: 'Made for makers', accent: '#00d4ff', accent2: '#7c5cff', background: '#08080e', textColor: '#ffffff' },
    `<div class="bg"></div><div class="center"><div class="ring r1"></div><div class="ring r2"></div><div class="ring r3"></div><div class="logo"><img alt=""><span class="mono"></span></div></div><div class="name"></div><div class="tag"></div>`,
    `.bg{position:absolute;inset:0;background:radial-gradient(circle at 50% 40%,color-mix(in srgb,var(--accent2) 22%,transparent),transparent 50%),var(--background)}
.center{position:absolute;left:50%;top:40%;width:0;height:0}
.ring{position:absolute;left:0;top:0;width:calc(300*var(--u));height:calc(300*var(--u));margin:calc(-150*var(--u)) 0 0 calc(-150*var(--u));border-radius:50%;border:calc(4*var(--u)) solid var(--accent)}
.r2{border-color:var(--accent2)}.r3{border-color:rgba(255,255,255,.6);border-width:calc(2*var(--u))}
.logo{position:absolute;left:0;top:0;width:calc(240*var(--u));height:calc(240*var(--u));margin:calc(-120*var(--u)) 0 0 calc(-120*var(--u));border-radius:50%;display:flex;align-items:center;justify-content:center;overflow:hidden;background:linear-gradient(135deg,var(--accent),var(--accent2));box-shadow:0 0 calc(80*var(--u)) color-mix(in srgb,var(--accent) 45%,transparent)}
.logo img{width:100%;height:100%;object-fit:contain;display:none}.logo.has-img{background:none;box-shadow:none;border-radius:0;overflow:visible}.logo.has-img img{display:block}
.mono{font:900 calc(130*var(--u))/1 Montserrat,sans-serif;color:#fff}
.name{position:absolute;left:0;right:0;top:61%;text-align:center;color:var(--textColor);font:800 calc(88*var(--u))/1 Montserrat,sans-serif;letter-spacing:.02em}
.tag{position:absolute;left:0;right:0;top:72%;text-align:center;color:var(--textColor);opacity:.7;font:500 calc(34*var(--u))/1 Inter,sans-serif;letter-spacing:.3em;text-transform:uppercase}`,
    `var V = VS.vars, D = VS.duration, u = VS.u, logo = VS.$('.logo');
if (V.image) { logo.classList.add('has-img'); VS.$('.logo img').src = VS.url(V.image); } else VS.text('.mono', String(V.title || '?').trim().charAt(0).toUpperCase());
VS.text('.tag', V.tagline); var ch = VS.split('.name', V.title);
var tl = VS.timeline({ defaults: { ease: 'expo.out' } });
tl.fromTo('.ring', { scale: 0.2, opacity: 1 }, { scale: function (i) { return 2.2 + i * 0.7; }, opacity: 0, duration: 1.4, stagger: 0.12, ease: 'expo.out' }, 0.25)
  .from(logo, { scale: 0, rotate: -120, duration: 1, ease: 'back.out(1.8)' }, 0.1)
  .from(ch, { opacity: 0, x: function (i) { return (i - ch.length / 2) * 18 * u; }, filter: 'blur(8px)', duration: 0.9, stagger: 0.025 }, 0.7)
  .from('.tag', { opacity: 0, letterSpacing: '0.8em', duration: 1 }, 1.0)
  .to(logo, { y: -10 * u, duration: Math.max(0.5, D - 1.5), ease: 'sine.inOut' }, 1.1)
  .to(['.center', '.name', '.tag'], { opacity: 0, scale: 0.96, duration: 0.4, ease: 'power2.in' }, Math.max(2, D - 0.45));`),

  T('device_frame', 'See-through browser window to frame a screen recording. Put the recording on the track below with scale 0.8 and y 0.0275.', 6, true,
    { address: 'app.example.com', frame: '#1c1c26', accent: '#7c5cff', background: '' },
    `<div class="back"></div><div class="win"><div class="bar"><i></i><i></i><i></i><div class="addr"><span class="lock"></span><span class="txt"></span></div></div><div class="hole"></div></div>`,
    `.back{position:absolute;inset:0;background:var(--background);clip-path:polygon(evenodd,0 0,100% 0,100% 100%,0 100%,0 0,10% 12.75%,90% 12.75%,90% 92.75%,10% 92.75%,10% 12.75%)}
.win{position:absolute;left:10%;width:80%;top:7.25%;height:85.5%}
.bar{position:absolute;left:0;right:0;top:0;height:6.43%;background:var(--frame);border-radius:calc(16*var(--u)) calc(16*var(--u)) 0 0;display:flex;align-items:center;gap:calc(10*var(--u));padding:0 calc(22*var(--u))}
.bar i{width:calc(16*var(--u));height:calc(16*var(--u));border-radius:50%;background:#ff5f57}.bar i:nth-child(2){background:#febc2e}.bar i:nth-child(3){background:#28c840}
.addr{margin:0 auto;display:flex;align-items:center;gap:calc(10*var(--u));background:rgba(255,255,255,.07);color:rgba(255,255,255,.8);border-radius:99px;padding:calc(8*var(--u)) calc(30*var(--u));font:500 calc(22*var(--u))/1 Inter,sans-serif;min-width:40%;justify-content:center}
.lock{width:calc(12*var(--u));height:calc(12*var(--u));border-radius:50%;background:var(--accent)}
.hole{position:absolute;left:0;right:0;top:6.43%;bottom:0;border-radius:0 0 calc(10*var(--u)) calc(10*var(--u));box-shadow:0 0 0 calc(6*var(--u)) var(--frame),0 calc(40*var(--u)) calc(100*var(--u)) rgba(0,0,0,.5)}`,
    `var V = VS.vars, D = VS.duration, u = VS.u;
if (!V.background) VS.$('.back').style.display = 'none';
VS.text('.txt', '');
var o = { n: 0 }, full = String(V.address || ''), txt = VS.$('.txt'), type = function () { txt.textContent = full.slice(0, Math.round(o.n)); };
var tl = VS.timeline({ defaults: { ease: 'expo.out' } });
tl.from('.win', { y: 60 * u, opacity: 0, scale: 0.94, duration: 0.9 }, 0)
  .from('.bar i', { scale: 0, duration: 0.4, stagger: 0.06, ease: 'back.out(3)' }, 0.35)
  .to(o, { n: full.length, duration: Math.min(1.2, full.length * 0.05), ease: 'none', onUpdate: type }, 0.5)
  .to('.win', { opacity: 0, y: 30 * u, duration: 0.45, ease: 'power2.in' }, Math.max(1.8, D - 0.5));`),

  T('captions_bar', 'See-through caption bar near the bottom: words appear in time and the spoken word gets a highlight pill.', 4, true,
    { text: 'Motion scenes make every video feel premium', accent: '#ffd23f', textColor: '#ffffff', activeColor: '#111111', panel: 'rgba(10,10,16,0.78)' },
    `<div class="cap"><div class="line"></div></div>`,
    `.cap{position:absolute;left:8%;right:8%;bottom:9%;display:flex;justify-content:center}
.line{background:var(--panel);border-radius:calc(20*var(--u));padding:calc(18*var(--u)) calc(28*var(--u));font:800 calc(52*var(--u))/1.3 Montserrat,sans-serif;color:var(--textColor);text-align:center;max-width:100%}
.line .vs-word{padding:0 calc(10*var(--u));border-radius:calc(12*var(--u))}`,
    `var V = VS.vars, D = VS.duration, u = VS.u;
var w = VS.split('.line', V.text, 'words'), tl = VS.timeline({ defaults: { ease: 'power3.out' } });
var span = Math.max(0.5, D - 0.7), each = span / Math.max(1, w.length);
tl.from('.line', { y: 30 * u, opacity: 0, scale: 0.96, duration: 0.45 }, 0);
w.forEach(function (x, i) {
  var at = 0.15 + i * each;
  tl.from(x, { opacity: 0, y: 14 * u, duration: 0.3 }, at)
    .to(x, { backgroundColor: V.accent, color: V.activeColor, scale: 1.06, duration: 0.12 }, at)
    .to(x, { backgroundColor: 'rgba(0,0,0,0)', color: V.textColor, scale: 1, duration: 0.2 }, at + each);
});
tl.to('.line', { opacity: 0, y: 16 * u, duration: 0.3, ease: 'power2.in' }, D - 0.35);`),
];

TEMPLATES.push(...TEMPLATES_3D);
export const is3d = (t) => t?.engine === 'three';

const key = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
export function findTemplate(name) {
  const t = TEMPLATES.find((x) => x.name === key(name));
  if (!t) throw new Error(`No motion scene template "${name}". Templates: ${TEMPLATES.map((x) => x.name).join(', ')}`);
  return t;
}

// The full scene from what a tool was given, on top of an earlier scene (for updates).
export function resolveScene(a, old = {}) {
  let s = { ...old, vars: { ...(old.vars || {}) } };
  // A scene that still matches its template (never hand-edited) takes the template's current code, so template fixes reach it.
  if (old.template && !old.edited && a.html === undefined && a.css === undefined && a.js === undefined) { const t = findTemplate(old.template); if (t) Object.assign(s, { html: t.html, css: t.css, js: t.js }); }
  if (a.template) {
    const t = findTemplate(a.template);
    if (t.name !== old.template || !old.html) s = { template: t.name, html: t.html, css: t.css, js: t.js, duration: t.duration, transparent: t.transparent, vars: { ...t.vars, ...(t.name === old.template ? old.vars : {}) }, ...(is3d(t) && { three: { ...(t.name === old.template && old.three || t.three || {}) } }) };
  }
  for (const k of ['html', 'css', 'js', 'duration', 'transparent', 'assets']) if (a[k] !== undefined) s[k] = a[k];
  if (a.vars) s.vars = { ...s.vars, ...a.vars };
  if (a.three !== undefined) s.three = a.three === false ? undefined : { ...(s.three || {}), ...(typeof a.three === 'object' ? a.three : {}) };
  if (s.template && is3d(findTemplate(s.template)) && !s.three) s.three = { ...(findTemplate(s.template).three || {}) };
  delete s.edited; if (s.template) { const t = findTemplate(s.template); if (['html', 'css', 'js'].some((k) => (s[k] || '') !== t[k])) s.edited = true; }
  if (!s.html && !s.js) throw new Error('Give a template name, or html and js for the scene');
  s.duration = +s.duration || 4; s.transparent = !!s.transparent;
  return Object.fromEntries(Object.entries(s).filter(([k, v]) => v !== undefined && (FIELDS.includes(k) || k === 'edited')));
}

// Draws a scene through the main process, with a progress bar that can be stopped.
// 3D scenes keep the options they were drawn with, so they look the same when drawn again.
export async function with3d(s) {
  if (!s.three) return s;
  const saved = await host.call('three:get');
  if (!saved.enabled) throw new Error('3D motion graphics are off. Turn them on in AI > 3D motion graphics (Three.js), or with set_3d_settings { enabled: true }.');
  const { enabled, ...defaults } = saved;
  s.three = { ...defaults, ...s.three };
  return s;
}
export async function draw(app, s, size) {
  await with3d(s);
  return app.busy(KIND, async (progress, job) => {
    const before = app.on.job; let asked = false;
    app.on.job = (j) => { if (j?.kind === KIND) { progress(j.x); if (job.cancelled && !asked) { asked = true; host.call('scenes:cancel').catch(() => {}); } } else before?.(j); };
    try { return await host.call('scenes:render', { ...s, ...size }); }
    catch (e) { throw new Error(String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')); }
    finally { app.on.job = before; }
  });
}
const sizeOf = (app) => ({ width: app.project.width, height: app.project.height, fps: Math.min(60, Math.round(app.project.fps || 30)) });

// The lowest free video track above everything showing at that time.
function topTrack(app, start, end) {
  const p = app.project; let best = null;
  for (let i = p.tracks.length - 1; i >= 0; i--) {
    const t = p.tracks[i]; if (t.type !== 'video') continue;
    if (p.clips.some((c) => c.trackId === t.id && c.start < end - 1e-4 && c.start + c.duration > start + 1e-4)) break;
    if (!t.locked) best = t.id;
  }
  return best || app.exec('add_track', { type: 'video' }).trackId;
}
const r3 = (x) => Math.round(x * 1000) / 1000;
const mediaOf = (app, a) => {
  const p = app.project, c = a.clipId && p.clips.find((x) => x.id === a.clipId), m = p.media.find((x) => x.id === (a.mediaId || c?.mediaId));
  if (a.clipId && !c) throw new Error('No clip ' + a.clipId);
  if (!m?.scene) throw new Error('That clip is not a motion scene');
  return m;
};
const stored = (s, size, made) => ({ ...s, ...size, duration: r3(made.duration || s.duration) });

async function addScene(a, app) {
  const s = resolveScene(a), size = sizeOf(app), made = await draw(app, s, size);
  const name = a.name || (s.template ? s.template.replace(/_/g, ' ') : 'Motion scene');
  const start = a.start ?? app.player.time, duration = Math.max(1 / size.fps, Math.min(s.duration, made.duration || s.duration));
  return app.group(() => {
    const { consoleErrors, renderFps, frames, cached, ...m } = made;
    const { mediaId } = app.exec('add_media', { media: { ...m, name: 'Scene: ' + name, scene: stored(s, size, made) } });
    const trackId = a.trackId || topTrack(app, start, start + duration);
    const c = app.exec('add_clip', { mediaId, trackId, start, duration });
    app.exec('set_clip', { clipIds: [c.id], props: {}, label: name });
    return { clipId: c.id, mediaId, start: r3(start), duration: r3(duration), note: `Motion scene "${name}" added${cached ? ' (reused an earlier render)' : ''}.` + (consoleErrors ? ' Console errors: ' + consoleErrors.join(' | ') : '') };
  });
}

async function updateScene(a, app) {
  const old = mediaOf(app, a), s = resolveScene(a, old.scene), size = sizeOf(app), made = await draw(app, s, size);
  return app.group(() => {
    const { consoleErrors, renderFps, frames, cached, ...m } = made;
    const { mediaId } = app.exec('add_media', { media: { ...m, name: old.name, ...(old.folder && { folder: old.folder }), scene: stored(s, size, made) } });
    const clips = app.project.clips.filter((c) => c.mediaId === old.id), ids = [];
    for (const c of clips) {
      const end = c.start + c.duration, wasFull = Math.abs(c.duration - (old.duration || 0)) < 0.02;
      app.exec('replace_media', { clipId: c.id, mediaId, in: Math.min(c.in, Math.max(0, made.duration - 0.05)) });
      const n = app.project.clips.find((k) => k.id === c.id);
      // A clip that showed the whole scene follows its new length.
      if (wasFull && Math.abs(made.duration - n.duration) > 1e-3) app.exec('trim_clip', { clipId: c.id, end: n.start + made.duration - n.in });
      else if (end > n.start + n.duration + 1e-3) app.exec('trim_clip', { clipId: c.id, end: Math.min(end, n.start + made.duration - n.in) });
      ids.push(c.id);
    }
    if (mediaId !== old.id && !app.project.clips.some((c) => c.mediaId === old.id)) app.exec('remove_media', { mediaIds: [old.id] });
    return { mediaId, clipIds: ids, duration: r3(made.duration), note: `Scene drawn again${ids.length ? ` for ${ids.length} clip${ids.length > 1 ? 's' : ''}` : ''}.` + (consoleErrors ? ' Console errors: ' + consoleErrors.join(' | ') : '') };
  });
}

function getScene(a, app) {
  const m = mediaOf(app, a), s = m.scene, t = s.template && !s.edited && TEMPLATES.find((x) => x.name === s.template);
  const head = { mediaId: m.id, duration: s.duration, transparent: s.transparent, size: `${s.width}x${s.height}`, fps: s.fps, ...(s.three && { three: s.three }) };
  // A template scene that was never hand-edited is fully described by its name and vars.
  if (t && !a.full) return { ...head, template: s.template, vars: s.vars, note: 'Change it with update_motion_scene { vars }. Pass full: true to see the code.' };
  return { ...head, ...(s.template && { template: s.template }), vars: s.vars, html: s.html, css: s.css, js: s.js, ...(s.assets && { assets: s.assets }) };
}

function listTemplates(a) {
  if (a.name) { const t = findTemplate(a.name); return a.full ? { ...t } : { name: t.name, about: t.about, duration: t.duration, transparent: t.transparent, vars: t.vars, ...(is3d(t) && { engine: '3d', three: t.three }) }; }
  return { templates: TEMPLATES.filter((t) => a.engine !== '3d' || is3d(t)).map((t) => ({ name: t.name, about: t.about, duration: t.duration, transparent: t.transparent, vars: t.vars, ...(is3d(t) && { engine: '3d' }) })), note: 'Use add_motion_scene { template, vars }. 3D templates (engine 3d) need 3D motion graphics turned on (get_3d_settings). Ask with { name, full: true } for the code to adapt.' };
}

export function register(kit) {
  const { def, S, N, B } = kit;
  const src = {
    template: S('template name from motion_scene_templates; then only vars are needed'),
    vars: { type: 'object', description: 'values the scene reads as VS.vars (texts, colours, lists, numbers, image paths); strings and numbers are also CSS variables --name', additionalProperties: true },
    html: S('scene markup (body content)'), css: S('scene styles'), js: S('scene script: build ONE paused timeline, e.g. var tl = VS.timeline(); tl.from(...). See docs/MOTION-SCENES.md'),
    duration: N('seconds', 0.1, 120), transparent: B('see-through background (overlay); default false, templates set their own'),
    assets: { type: 'object', description: 'files copied next to the page: { "logo.png": "C:\\\\full\\\\path.png" }, used as assets/logo.png', additionalProperties: { type: 'string' } },
    three: { type: 'object', description: '3D scene (Three.js; 3D must be turned on, see get_3d_settings). Options: look (studio, product, neon, cinematic, sunset), quality (draft, high, ultra), bloom (true/false or 0-3), shadows, dof (depth of field), fog, exposure, background. 3D templates set this for you. With your own js, VS3 gives THREE, scene, camera, lights, material(kind,color), text3d(text,o), texture(path), model(path,{fit}), floor(), onFrame(fn). See docs/3D-MOTION-GRAPHICS.md', additionalProperties: true },
  };
  def('add_motion_scene', 'Create an animated motion-graphics clip (HTML + CSS + GSAP timeline, drawn frame by frame at the project size and fps) and put it on the timeline. Cheapest: { template, vars }. Or write html/css/js.', { name: S('clip label'), ...src, start: N('timeline seconds; the playhead if left out', 0), trackId: S('video track id; a free track on top if left out') }, [], addScene);
  def('update_motion_scene', 'Change a motion scene (only send what changes: vars merge with the old ones) and draw it again; every clip using it is updated in place.', { clipId: S('clip id'), mediaId: S('media id'), ...src }, [], updateScene);
  def('get_motion_scene', 'Read the stored source of a motion scene clip so it can be changed.', { clipId: S('clip id'), mediaId: S('media id'), full: B('include html/css/js even for an unedited template scene') }, [], getScene, { reads: true });
  def('motion_scene_templates', 'List ready motion scene templates (name, what it is, the vars it takes). 3D ones are marked engine 3d. With name + full: true, the code to adapt.', { name: S('one template'), full: B('include html/css/js'), engine: S('"3d" for only the 3D templates') }, [], listTemplates, { reads: true });
  def('get_3d_settings', 'Read the 3D motion graphics (Three.js) settings: enabled, look, quality, bloom, shadows, dof, fog, exposure.', {}, [], () => host.call('three:get'), { reads: true });
  def('set_3d_settings', 'Turn 3D motion graphics (Three.js) on or off and set the defaults new 3D scenes use. Only send what changes.', { enabled: B('turn 3D scenes on or off'), look: S('studio, product, neon, cinematic or sunset'), quality: S('draft (fast), high or ultra (sharpest, slower)'), bloom: B('glow on bright parts'), shadows: B('soft shadows'), dof: B('depth of field (blurred background)'), fog: B('distance fog'), exposure: N('brightness, 1 is normal', 0.2, 3) }, [], async (a, app) => { const r = await host.call('three:set', a); app.emit?.('three'); window.dispatchEvent(new Event('vs-three')); return r; });
}

// ---- The scene editor.
function editor(app, x, { media, template }) {
  const { h, modal, field } = x;
  const t0 = template ? findTemplate(template) : null, s = media?.scene || resolveScene({ template: t0?.name || 'title_card' });
  const area = (v, rows) => h('textarea', { rows, spellcheck: 'false', style: 'font-family:Consolas,monospace;font-size:12px;white-space:pre' }, v || '');
  const pick = h('select', { 'aria-label': 'Template' }, TEMPLATES.map((t) => h('option', { value: t.name, selected: t.name === s.template }, t.name.replace(/_/g, ' '))));
  const about = h('p', { class: 'dim' }, TEMPLATES.find((t) => t.name === s.template)?.about || '');
  const vars = area(JSON.stringify(s.vars || {}, null, 2), 6), html = area(s.html, 5), css = area(s.css, 6), js = area(s.js, 9);
  const dur = h('input', { type: 'number', min: 0.1, max: 120, step: 0.1, value: s.duration, style: 'width:90px' }), clear = h('input', { type: 'checkbox', checked: !!s.transparent });
  const err = h('p', { class: 'dim', role: 'alert' });
  const fill = (name) => { const r = resolveScene({ template: name }); vars.value = JSON.stringify(r.vars, null, 2); html.value = r.html; css.value = r.css; js.value = r.js; dur.value = r.duration; clear.checked = r.transparent; about.textContent = findTemplate(name).about; };
  pick.onchange = () => fill(pick.value);
  const go = async () => {
    let v; try { v = JSON.parse(vars.value || '{}'); } catch (e) { err.textContent = 'Variables are not valid JSON: ' + e.message; return; }
    const args = { vars: v, duration: +dur.value || 4, transparent: clear.checked, html: html.value, css: css.value, js: js.value };
    if (pick.value !== s.template) args.template = pick.value;
    m.close();
    if (media) { await app.runTool('update_motion_scene', { mediaId: media.id, ...args }); }
    else await app.runTool('add_motion_scene', { ...args, start: app.player.time });
  };
  const m = modal(media ? 'Edit motion scene' : 'New motion scene', [
    h('div', { class: 'row' }, field('Template', pick), field('Seconds', dur), h('label', { class: 'row' }, clear, ' See-through')), about,
    field('Variables (JSON)', vars), field('HTML', html), field('CSS', css), field('Script (GSAP timeline)', js), err,
    h('div', { class: 'row end' }, h('button', { class: 'btn hot', onclick: go }, media ? 'Render again' : 'Add scene')),
  ], { wide: true });
  return m;
}

export function actions(app, ui, A, x) {
  const selected = () => { const id = [...app.sel][0], c = id && app.project.clips.find((k) => k.id === id); return c && app.project.media.find((m) => m.id === c.mediaId && m.scene); };
  return {
    sceneNew: A('New motion scene', '', () => editor(app, x, {})),
    sceneEdit: A('Edit motion scene', '', () => { const m = selected(); if (m) editor(app, x, { media: m }); }, () => !!selected()),
  };
}
export const menus = { Tools: ['sceneNew', 'sceneEdit'], AI: ['sceneNew'] };

export async function selftests({ app, test, ok, near, fresh, pix, callTool }) {
  const run = Date.now(); // in every scene, so each test run really draws instead of reusing an earlier video
  const BOX = (color) => ({ html: '<div id="b"></div>', css: `#b{position:absolute;left:0;top:40%;width:20%;height:20%;background:${color}}`, js: `// run ${run}\nvar tl = gsap.timeline({ paused: true }); tl.to('#b', { x: VS.width * 0.8, duration: 1, ease: 'none' }); window.__timelines.main = tl;` });
  await test('motion scene: see-through box moves, edit, errors, saved source', async () => {
    fresh({ width: 640, height: 360, fps: 30 });
    app.exec('add_shape', { shape: 'rect', color: '#0000ff', start: 0, duration: 3, w: 1, h: 1 });
    const r = await callTool(app, 'add_motion_scene', { name: 'box', ...BOX('#ff0000'), duration: 1, transparent: true, start: 0 });
    near(r.duration, 1, 0.05, 'scene length');
    let g = await pix(app.project, 0.1), a = g(0.1, 0.5), b = g(0.9, 0.5), bg = g(0.5, 0.1);
    ok(a[0] > 180 && a[2] < 90, 'no red box on the left at the start: ' + a); ok(b[2] > 180 && b[0] < 80, 'right side not see-through at the start: ' + b); ok(bg[2] > 180 && bg[0] < 80, 'not see-through: ' + bg);
    g = await pix(app.project, 0.9); a = g(0.1, 0.5); b = g(0.85, 0.5);
    ok(b[0] > 180 && b[2] < 90, 'box did not move right: ' + b); ok(a[2] > 180 && a[0] < 80, 'left side not cleared after the move: ' + a);
    const got = await callTool(app, 'get_motion_scene', { clipId: r.clipId }); ok(got.js.includes('__timelines') && got.html.includes('id="b"') && got.transparent === true, 'get_motion_scene lost the source');
    const u = await callTool(app, 'update_motion_scene', { clipId: r.clipId, css: BOX('#00ff00').css }); ok(u.clipIds[0] === r.clipId, 'clip was not updated in place');
    g = await pix(app.project, 0.1); a = g(0.1, 0.5); ok(a[1] > 180 && a[0] < 90, 'colour did not change: ' + a);
    const m = app.project.media.find((x) => x.id === app.project.clips.find((c) => c.id === r.clipId).mediaId);
    ok(m.scene?.css.includes('#00ff00') && m.scene.js && m.scene.width === 640 && m.scene.fps === 30, 'scene source not in the project media');
    ok(JSON.parse(JSON.stringify(app.project)).media.some((x) => x.scene?.html === BOX('#ff0000').html), 'scene not in the saved project JSON');
    ok(!app.project.media.some((x) => x.scene?.css.includes('#ff0000')), 'old scene media was left behind');
    let msg = ''; try { await callTool(app, 'add_motion_scene', { html: '<div></div>', js: 'var tl = gsap.timeline({paused:true}); nope.go(); window.__timelines.main = tl;', duration: 0.5 }); } catch (e) { msg = e.message; }
    ok(/nope is not defined/.test(msg) && /line 1/.test(msg), 'JS error not reported clearly: ' + msg);
    msg = ''; try { await callTool(app, 'add_motion_scene', { html: '<div></div>', js: 'var x = 1;', duration: 0.5 }); } catch (e) { msg = e.message; }
    ok(/no timeline/i.test(msg), 'missing timeline not reported: ' + msg);
    // The scene window cannot reach the network: the page turns green when the request fails.
    fresh({ width: 320, height: 180, fps: 30 });
    await callTool(app, 'add_motion_scene', { html: '<div id="b"></div>', css: 'body{background:#808080 !important}', js: "fetch('https://example.com/').then(function () { document.body.style.setProperty('background', '#ff0000', 'important'); }, function () { document.body.style.setProperty('background', '#00ff00', 'important'); }); var tl = VS.timeline(); tl.to('#b', { x: 1, duration: 1 }); // " + run, duration: 1, start: 0 });
    g = await pix(app.project, 0.9); a = g(0.5, 0.5); ok(a[1] > 200 && a[0] < 60, 'network request was not refused: ' + a);
    return 'ok';
  });
  await test('3D motion scene: off by default, every 3D template draws, settings over MCP', async () => {
    const before = await host.call('three:get');
    try {
      await host.call('three:set', { enabled: false });
      fresh({ width: 640, height: 360, fps: 10 });
      let msg = ''; try { await callTool(app, 'add_motion_scene', { template: 'title_3d', duration: 1 }); } catch (e) { msg = e.message; }
      ok(/3D motion graphics are off/.test(msg), '3D was not refused while off: ' + msg);
      const on = await callTool(app, 'set_3d_settings', { enabled: true, quality: 'draft' }); ok(on.enabled === true && on.quality === 'draft', 'set_3d_settings did not save');
      const got = await callTool(app, 'get_3d_settings', {}); ok(got.enabled && got.look, 'get_3d_settings');
      // A still of each 3D template must not be blank: many different colours, not one flat background.
      const bad = [], notes = [];
      for (const t of TEMPLATES.filter(is3d)) {
        try {
          const s = await with3d(resolveScene({ template: t.name, vars: { title: 'Test ' + run } }));
          const r = await host.call('scenes:render', { ...s, width: 640, height: 360, fps: 10, still: Math.min(t.duration - 0.6, 2.4) });
          await host.call('test:write', { name: '3d-' + t.name + '.b64', text: r.png });
          const im = new Image(); im.src = r.png; await im.decode(); const b = await createImageBitmap(im), c = new OffscreenCanvas(b.width, b.height), g = c.getContext('2d'); g.drawImage(b, 0, 0);
          const d = g.getImageData(0, 0, b.width, b.height).data, seen = new Set(); for (let i = 0; i < d.length; i += 4 * 97) seen.add((d[i] >> 4) + ',' + (d[i + 1] >> 4) + ',' + (d[i + 2] >> 4));
          notes.push(t.name + ' ' + seen.size); if (seen.size < 25) bad.push(t.name + ': looks blank (' + seen.size + ' colours)');
        } catch (e) { bad.push(t.name + ': ' + e.message.slice(0, 300)); }
      }
      ok(!bad.length, bad.join(' || '));
      // A real clip: drawn, placed, stored with its 3D options, and it moves.
      const r = await callTool(app, 'add_motion_scene', { template: 'title_3d', vars: { title: 'GO ' + run }, duration: 1.5, start: 0 });
      const m = app.project.media.find((x) => x.id === r.mediaId); ok(m.scene.three && m.scene.three.look === 'studio' && m.scene.three.quality === 'draft', '3D options not stored: ' + JSON.stringify(m.scene.three));
      const a = await pix(app.project, 0.05), z = await pix(app.project, 1.3); let moved = 0; for (const [x, y] of [[0.3, 0.45], [0.5, 0.45], [0.7, 0.45], [0.5, 0.8]]) { const p = a(x, y), q = z(x, y); moved += Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.abs(p[2] - q[2]); }
      ok(moved > 60, '3D scene did not change over time: ' + moved);
      return notes.join(', ');
    } finally { await host.call('three:set', before); }
  });
  await test('motion scene: opaque 1080p speed and templates', async () => {
    fresh({ width: 1920, height: 1080, fps: 30 });
    const t0 = performance.now(), r = await host.call('scenes:render', { ...resolveScene({ template: 'title_card', vars: { title: 'Speed test ' + Date.now() } }), width: 1920, height: 1080, fps: 30, duration: 2, fresh: true });
    ok(r.width === 1920 && r.height === 1080, `size ${r.width}x${r.height}`); near(r.duration, 2, 0.1, 'length');
    const speed = `${r.renderFps} frames/s at 1080p (${Math.round(performance.now() - t0)} ms for 60 frames)`;
    fresh({ width: 640, height: 360, fps: 30 });
    const c = await callTool(app, 'add_motion_scene', { template: 'stat_counter', vars: { value: 42, label: 'Test ' + run }, start: 0 });
    const g = await pix(app.project, 3), mid = g(0.5, 0.06); ok(mid[3] === undefined || mid[0] < 60, 'stat background not dark: ' + mid);
    const got = await callTool(app, 'get_motion_scene', { clipId: c.clipId }); ok(got.template === 'stat_counter' && got.vars.value === 42 && !got.js, 'compact template answer expected');
    await callTool(app, 'update_motion_scene', { clipId: c.clipId, vars: { value: 7 } }); const again = await callTool(app, 'get_motion_scene', { clipId: c.clipId }); ok(again.vars.value === 7 && again.vars.label === 'Test ' + run && !again.js, 'vars did not merge');
    const list = await callTool(app, 'motion_scene_templates', {}); ok(list.templates.length >= 15 && !list.templates[0].js, 'template list should be compact');
    const bad = [];
    for (const t of TEMPLATES.filter((x) => !is3d(x))) { try { await host.call('scenes:render', { ...resolveScene({ template: t.name }), width: 640, height: 360, fps: 10, fresh: true }); } catch (e) { bad.push(t.name + ': ' + e.message.slice(0, 200)); } }
    ok(!bad.length, bad.join(' || '));
    // The editor opens with the scene's code and switches templates.
    const ui = await import('./ui.js'), med = app.project.media.find((m) => m.id === app.project.clips.find((k) => k.id === c.clipId).mediaId);
    const ed = editor(app, ui, { media: med }), areas = ed.el.querySelectorAll('textarea');
    ok(areas.length === 4 && areas[3].value.includes('VS.timeline') && JSON.parse(areas[0].value).value === 7, 'editor did not show the scene');
    const sel = ed.el.querySelector('select'); sel.value = 'captions_bar'; sel.onchange(); ok(areas[1].value.includes('cap'), 'template switch did not fill the code'); ed.close();
    return speed;
  });
}
