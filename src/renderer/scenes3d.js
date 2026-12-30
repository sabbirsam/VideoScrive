// 3D motion scene templates (Three.js). Original designs, fully driven by vars, so a person fills a few fields
// and an AI only sends a template name and values. They run on the VS3 helpers from src/main/scene3d-boot.js:
// a lit scene with camera, environment reflections, bloom and soft shadows already set up from the 3D look.
// Text that should stay crisp (subtitles, labels) is HTML on top of the 3D canvas; titles can be real 3D text.

const T3 = (name, about, duration, three, vars, html, css, js) => ({ name, about, duration, transparent: false, engine: 'three', three, vars, html: html.trim(), css: css.trim(), js: js.trim() });

// Shared page styles: HTML text sits above the canvas.
const TOP = `.ov{position:absolute;z-index:2;left:0;right:0;text-align:center;color:var(--textColor,#fff);pointer-events:none}`;

export const TEMPLATES_3D = [
  T3('title_3d', '3D title: bevelled metal letters fly in one by one, the camera glides and a light sweeps across. Subtitle below.', 5, { look: 'studio' },
    { title: 'VIDEOSCRIVE', subtitle: 'Premium 3D motion graphics', material: 'gold', color: '#e8b04f', accent: '#4fd1c5', font: 'Poppins', textColor: '#ffffff' },
    `<div class="ov sub"></div>`,
    `${TOP}
.sub{bottom:15%;font:600 calc(44*var(--u))/1.2 Inter,sans-serif;letter-spacing:.06em;opacity:.9;text-shadow:0 calc(4*var(--u)) calc(30*var(--u)) rgba(0,0,0,.6)}`,
    `var V = VS.vars, D = VS.duration, u = VS.u, THREE = VS3.THREE;
VS.text('.sub', V.subtitle);
VS3.floor({ y: 0 });
window.__sceneReady = (async function () {
  var chars = Array.from(String(V.title || 'VIDEOSCRIVE')), size = 1, gap = 0.08, meshes = [], widths = [], total = 0;
  var mat = VS3.material(V.material || 'gold', V.color);
  for (var i = 0; i < chars.length; i++) {
    if (chars[i] === ' ') { meshes.push(null); widths.push(size * 0.45); total += size * 0.45; continue; }
    var m = await VS3.text3d(chars[i], { font: V.font, weight: 800, size: size, material: mat, add: false });
    m.geometry.computeBoundingBox(); var bw = m.geometry.boundingBox.max.x - m.geometry.boundingBox.min.x;
    meshes.push(m); widths.push(bw); total += bw + gap;
  }
  var group = new THREE.Group(), x = -total / 2, fit = Math.min(1, 9.5 / total); group.scale.setScalar(fit); group.position.y = 1.15; VS3.scene.add(group);
  meshes.forEach(function (m, i) { if (m) { m.position.x = x + widths[i] / 2; group.add(m); } x += widths[i] + (m ? gap : 0); });
  var cam = VS3.camera, c = { z: 12.5, x: -1.2, y: 2.4 }, sweep = VS3.rim; sweep.color.set(V.accent); sweep.intensity = 26;
  var tl = VS.timeline({ defaults: { ease: 'expo.out' } });
  var live = meshes.filter(Boolean);
  live.forEach(function (m, i) {
    var at = 0.15 + i * Math.min(0.09, 1.2 / live.length);
    tl.from(m.position, { y: 3.2, z: -3, duration: 1.1 }, at)
      .from(m.rotation, { x: -1.6, y: (i % 2 ? 0.8 : -0.8), duration: 1.2 }, at)
      .from(m.scale, { x: 0.01, y: 0.01, z: 0.01, duration: 0.8, ease: 'back.out(1.6)' }, at);
  });
  tl.to(c, { z: 9, x: 0.6, y: 1.7, duration: D, ease: 'sine.inOut' }, 0)
    .fromTo(sweep.position, { x: -7 }, { x: 7, duration: D * 0.8, ease: 'sine.inOut' }, 0.2)
    .from('.sub', { y: 30 * u, opacity: 0, filter: 'blur(8px)', duration: 0.9, ease: 'power3.out' }, Math.min(1.6, D * 0.35))
    .to(group.rotation, { y: 0.12, duration: D, ease: 'sine.inOut' }, 0)
    .to('.sub', { opacity: 0, duration: 0.4, ease: 'power2.in' }, Math.max(2, D - 0.45));
  VS3.onFrame(function () { cam.position.set(c.x, c.y, c.z); cam.lookAt(0, 1.1, 0); });
})();`),

  T3('logo_3d', '3D logo reveal: a glossy coin with your logo (image path in "image", or a letter) spins in, light rings burst, name below.', 4, { look: 'cinematic' },
    { image: '', letter: 'V', name: 'Your Brand', color: '#7c5cff', accent: '#4fd1c5', rim: 'gold', textColor: '#ffffff' },
    `<div class="ov name"></div>`,
    `${TOP}
.name{bottom:7%;font:800 calc(64*var(--u))/1.1 Montserrat,Inter,sans-serif;letter-spacing:.04em;text-shadow:0 calc(6*var(--u)) calc(40*var(--u)) rgba(0,0,0,.6)}`,
    `var V = VS.vars, D = VS.duration, u = VS.u, THREE = VS3.THREE;
VS.text('.name', V.name);
window.__sceneReady = (async function () {
  var coin = new THREE.Group(); coin.position.y = 1.45; VS3.scene.add(coin);
  var face = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(V.image ? '#ffffff' : V.color), metalness: V.image ? 0.1 : 0.6, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.05 });
  if (V.image) { face.map = VS3.texture(V.image).clone(); face.map.center.set(0.5, 0.5); face.map.rotation = Math.PI / 2; face.map.needsUpdate = true; }
  var edge = VS3.material(V.rim || 'gold'), back = VS3.material('metal', '#2a2d35');
  var body = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.45, 0.26, 128, 1), [edge, face, back]);
  body.rotation.x = Math.PI / 2; body.castShadow = true; coin.add(body);
  var bezel = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.07, 24, 160), edge); bezel.position.z = 0.13; coin.add(bezel);
  if (!V.image) { var l = await VS3.text3d(String(V.letter || 'V').slice(0, 2), { size: 1.25, depth: 0.18, kind: 'chrome', add: false, weight: 800 }); l.position.z = 0.22; coin.add(l); }
  var rings = [0, 1, 2].map(function (i) { var m = new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.025, 16, 160), new THREE.MeshBasicMaterial({ color: new THREE.Color(i % 2 ? V.accent : V.color), transparent: true, opacity: 0 })); m.position.copy(coin.position); VS3.scene.add(m); return m; });
  VS3.floor({ y: 0 });
  var cam = VS3.camera; cam.position.set(0, 1.7, 9); cam.lookAt(0, 1.35, 0);
  var tl = VS.timeline({ defaults: { ease: 'expo.out' } });
  tl.from(coin.position, { y: 4.5, duration: 1.2, ease: 'bounce.out' }, 0)
    .from(coin.rotation, { y: -Math.PI * 4, duration: 1.8, ease: 'power4.out' }, 0)
    .from(coin.scale, { x: 0.2, y: 0.2, z: 0.2, duration: 1.0, ease: 'back.out(1.5)' }, 0);
  rings.forEach(function (r, i) {
    tl.fromTo(r.scale, { x: 0.6, y: 0.6, z: 0.6 }, { x: 2.6 + i * 0.4, y: 2.6 + i * 0.4, z: 1, duration: 1.4, ease: 'expo.out' }, 0.9 + i * 0.12)
      .fromTo(r.material, { opacity: 0.9 }, { opacity: 0, duration: 1.4, ease: 'power2.out' }, 0.9 + i * 0.12);
  });
  tl.to(coin.rotation, { y: 0.35, duration: D - 1.8, ease: 'sine.inOut' }, 1.8)
    .fromTo(cam.position, { z: 9 }, { z: 8.1, duration: D, ease: 'sine.inOut' }, 0)
    .from('.name', { y: 30 * u, opacity: 0, letterSpacing: '.4em', duration: 0.9, ease: 'expo.out' }, 1.2)
    .to('.name', { opacity: 0, duration: 0.35 }, Math.max(2, D - 0.4));
  VS3.onFrame(function () { cam.lookAt(0, 1.35, 0); });
})();`),

  T3('product_spin', 'Product turntable: a phone, tablet or monitor with your screenshot (image path in "image") turns on a pedestal; title and subtitle at the side.', 6, { look: 'product' },
    { image: '', device: 'phone', title: 'Meet the app', subtitle: 'Fast. Simple. Yours.', color: '#16181d', accent: '#7c5cff', textColor: '#16181d', side: 'left' },
    `<div class="ov copy"><h1 class="t"></h1><p class="s"></p></div>`,
    `${TOP}
.copy{top:50%;left:6%;right:auto;width:34%;text-align:left;transform:translateY(-50%)}
.copy.right{left:auto;right:5%}
.t{margin:0;font:800 calc(96*var(--u))/1.02 Montserrat,Inter,sans-serif;letter-spacing:-.02em}
.s{margin:calc(24*var(--u)) 0 0;font:500 calc(40*var(--u))/1.3 Inter,sans-serif;opacity:.72}`,
    `var V = VS.vars, D = VS.duration, u = VS.u, THREE = VS3.THREE, right = V.side === 'right';
VS.text('.t', V.title); VS.text('.s', V.subtitle); if (right) VS.$('.copy').classList.add('right');
var tab = V.device === 'tablet', mon = V.device === 'monitor', w = mon ? 4.3 : tab ? 2.6 : 1.55, h = mon ? 2.55 : tab ? 3.4 : 3.2, d = mon ? 0.12 : 0.17, x = (right ? -1 : 1) * (mon ? (right ? 2.15 : 1.75) : 2.2);
var dev = new THREE.Group(); dev.position.set(x, (mon ? 0.95 : 0.55) + h / 2, 0); VS3.scene.add(dev);
if (mon) { var neck = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.5, 24), VS3.material('chrome')); neck.position.set(0, -h / 2 - 0.2, -0.05); dev.add(neck); }
var body = new THREE.Mesh(new VS3.RoundedBoxGeometry(w, h, d, 6, 0.14), VS3.material('metal', V.color)); body.castShadow = true; dev.add(body);
var scr = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
if (V.image) scr.map = VS3.texture(V.image);
else { var cv = document.createElement('canvas'); cv.width = 512; cv.height = 1024; var g = cv.getContext('2d'), gr = g.createLinearGradient(0, 0, 512, 1024); gr.addColorStop(0, V.accent); gr.addColorStop(1, '#00d4ff'); g.fillStyle = gr; g.fillRect(0, 0, 512, 1024); scr.map = new THREE.CanvasTexture(cv); scr.map.colorSpace = THREE.SRGBColorSpace; }
var screen = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.9, h * 0.93), scr); screen.position.z = d / 2 + 0.002; dev.add(screen);
var ped = new THREE.Mesh(new THREE.CylinderGeometry(mon ? 1.2 : 1.6, mon ? 1.3 : 1.75, mon ? 0.5 : 0.5, 96), VS3.material('matte', '#f4f5f8')); ped.position.set(x, 0.25, 0); ped.receiveShadow = ped.castShadow = true; VS3.scene.add(ped);
VS3.floor({ y: 0 });
var cam = VS3.camera; cam.position.set(0, 2.4, 8.6);
var tl = VS.timeline({ defaults: { ease: 'expo.out' } });
tl.from(dev.position, { y: dev.position.y + 3, duration: 1.3 }, 0.1)
  .from(dev.rotation, { x: -0.6, duration: 1.4 }, 0.1)
  .fromTo(dev.rotation, { y: right ? 0.9 : -0.9 }, { y: right ? -0.5 : 0.5, duration: D, ease: 'sine.inOut' }, 0)
  .from(ped.scale, { x: 0.3, z: 0.3, duration: 0.9, ease: 'back.out(1.6)' }, 0)
  .fromTo(cam.position, { z: 8.6 }, { z: 7.4, duration: D, ease: 'sine.inOut' }, 0)
  .from('.t', { x: (right ? 1 : -1) * 60 * u, opacity: 0, duration: 0.9 }, 0.6)
  .from('.s', { y: 24 * u, opacity: 0, duration: 0.8 }, 0.9)
  .to('.copy', { opacity: 0, duration: 0.4, ease: 'power2.in' }, Math.max(2, D - 0.45));
VS3.onFrame(function () { cam.lookAt(0, 2.1, 0); });`),

  T3('cards_3d', 'Floating glass cards in 3D space, one per item (list in "items"); the camera flies past each while a title sits on top.', 6, { look: 'neon' },
    { title: 'Everything you need', items: ['Record in 4K', 'AI editing', 'MCP control', 'Export in 8K'], accent: '#7c5cff', accent2: '#22d3ff', textColor: '#ffffff', font: 'Poppins' },
    `<div class="ov head"></div>`,
    `${TOP}
.head{top:9%;font:800 calc(70*var(--u))/1.1 Montserrat,Inter,sans-serif;letter-spacing:-.01em;text-shadow:0 0 calc(40*var(--u)) rgba(124,92,255,.6)}`,
    `var V = VS.vars, D = VS.duration, u = VS.u, THREE = VS3.THREE;
VS.text('.head', V.title);
var items = Array.isArray(V.items) ? V.items : String(V.items || '').split('|'), cards = [];
function label(text, i) {
  var cv = document.createElement('canvas'); cv.width = 1024; cv.height = 640; var g = cv.getContext('2d');
  // Dark frosted panel and outlined text, so labels stay readable over bright lights and glow.
  var gr = g.createLinearGradient(0, 0, 1024, 640); gr.addColorStop(0, 'rgba(14,16,28,0.86)'); gr.addColorStop(1, 'rgba(8,9,16,0.78)');
  g.fillStyle = gr; g.beginPath(); g.roundRect(8, 8, 1008, 624, 56); g.fill(); g.lineWidth = 6; g.strokeStyle = i % 2 ? V.accent2 : V.accent; g.stroke();
  g.fillStyle = i % 2 ? V.accent2 : V.accent; g.font = '800 64px ' + (V.font || 'Poppins') + ', Inter, sans-serif'; g.fillText('0' + (i + 1), 70, 140);
  g.font = '800 96px ' + (V.font || 'Poppins') + ', Inter, sans-serif'; g.lineJoin = 'round'; g.lineWidth = 10; g.strokeStyle = 'rgba(0,0,0,0.75)'; g.fillStyle = '#f2f4f8';
  var lines = [], words = String(text).split(' '), line = ''; words.forEach(function (w) { var t = line ? line + ' ' + w : w; if (g.measureText(t).width > 880 && line) { lines.push(line); line = w; } else line = t; }); lines.push(line);
  lines.forEach(function (l, k) { var y = 330 + k * 112; g.strokeText(l, 70, y); g.fillText(l, 70, y); });
  var tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8; return tx;
}
window.__sceneReady = (async function () {
  if (document.fonts) { try { await document.fonts.load('800 92px ' + (V.font || 'Montserrat')); } catch (e) {} }
  items.forEach(function (t, i) {
    var grp = new THREE.Group(), side = i % 2 ? 1 : -1;
    var glass = new THREE.Mesh(new VS3.RoundedBoxGeometry(3.2, 2, 0.08, 4, 0.1), new THREE.MeshPhysicalMaterial({ color: 0x0c0e18, metalness: 0.2, roughness: 0.3, transparent: true, opacity: 0.55, clearcoat: 1, depthWrite: false }));
    var face = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 2), new THREE.MeshBasicMaterial({ map: label(t, i), transparent: true, color: 0xd6d6d6, depthWrite: false }));
    face.position.z = 0.05; face.renderOrder = 2; grp.add(glass, face);
    grp.position.set(side * 2.3, 1.4 + (i % 3) * 0.35, -i * 4.2 - 2); grp.rotation.y = -side * 0.35; VS3.scene.add(grp); cards.push(grp);
  });
  var glow = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshBasicMaterial({ color: new THREE.Color(V.accent), transparent: true, opacity: 0.08 })); glow.position.set(0, 2, -40); VS3.scene.add(glow);
  var cam = VS3.camera, c = { z: 7.5 }, end = -(items.length - 1) * 4.2 - 2 + 6.2;
  var tl = VS.timeline({ defaults: { ease: 'expo.out' } });
  tl.to(c, { z: end, duration: D, ease: 'power1.inOut' }, 0)
    .from('.head', { y: -30 * u, opacity: 0, filter: 'blur(8px)', duration: 0.9 }, 0.2)
    .to('.head', { opacity: 0, duration: 0.4 }, Math.max(2, D - 0.45));
  cards.forEach(function (g, i) { tl.from(g.rotation, { x: 0.7, duration: 1.4 }, i * (D / Math.max(1, items.length)) * 0.8).from(g.scale, { x: 0.6, y: 0.6, z: 0.6, duration: 1.2, ease: 'back.out(1.4)' }, i * (D / Math.max(1, items.length)) * 0.8); });
  VS3.onFrame(function (t) { var k = Math.min(1, Math.max(0, (7.5 - c.z) / (7.5 - end))), lx = (items.length % 2 ? -1 : 1) * 2.3 * k * k * 0.6; cam.position.set(Math.sin(t * 0.6) * 0.4 + lx * 0.5, 1.7, c.z); cam.lookAt(lx, 1.6, c.z - 6); cards.forEach(function (g, i) { g.position.y = 1.4 + (i % 3) * 0.35 + Math.sin(t * 1.3 + i) * 0.08; }); });
})();`),

  T3('particles_3d', 'Particle galaxy intro: thousands of glowing points swirl from chaos into a spiral galaxy, then the title appears.', 5, { look: 'neon', shadows: false },
    { title: 'A new era', subtitle: 'Made with VideoScrive', color: '#7c5cff', color2: '#22d3ff', count: 9000, textColor: '#ffffff' },
    `<div class="ov box"><h1 class="t"></h1><p class="s"></p></div>`,
    `${TOP}
.box{top:50%;transform:translateY(-50%)}
.t{margin:0;font:800 calc(130*var(--u))/1 Montserrat,Inter,sans-serif;letter-spacing:-.02em;text-shadow:0 0 calc(50*var(--u)) rgba(124,92,255,.9)}
.s{margin:calc(26*var(--u)) 0 0;font:600 calc(40*var(--u))/1.2 Inter,sans-serif;letter-spacing:.12em;opacity:.85}`,
    `var V = VS.vars, D = VS.duration, u = VS.u, THREE = VS3.THREE;
VS.text('.t', V.title); VS.text('.s', V.subtitle);
var N = Math.max(500, Math.min(30000, +V.count || 9000)), from = new Float32Array(N * 3), to = new Float32Array(N * 3), pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
var a = new THREE.Color(V.color), b = new THREE.Color(V.color2);
for (var i = 0; i < N; i++) {
  var r = Math.pow(Math.random(), 0.7) * 6, arm = (i % 3) * (Math.PI * 2 / 3), ang = r * 0.9 + arm + (Math.random() - 0.5) * 0.5;
  to[i * 3] = Math.cos(ang) * r; to[i * 3 + 1] = (Math.random() - 0.5) * 0.35 * (1 - r / 7); to[i * 3 + 2] = Math.sin(ang) * r;
  var th = Math.random() * Math.PI * 2, ph = Math.acos(2 * Math.random() - 1), R = 14 + Math.random() * 10;
  from[i * 3] = R * Math.sin(ph) * Math.cos(th); from[i * 3 + 1] = R * Math.cos(ph); from[i * 3 + 2] = R * Math.sin(ph) * Math.sin(th);
  var c = a.clone().lerp(b, r / 6); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
}
var geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
var dot = document.createElement('canvas'); dot.width = dot.height = 64; var g = dot.getContext('2d'), rg = g.createRadialGradient(32, 32, 0, 32, 32, 32); rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(0.3, 'rgba(255,255,255,.6)'); rg.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = rg; g.fillRect(0, 0, 64, 64);
var pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.09, map: new THREE.CanvasTexture(dot), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
var galaxy = new THREE.Group(); galaxy.add(pts); galaxy.position.y = 1; galaxy.rotation.x = 0.42; VS3.scene.add(galaxy);
var st = { p: 0 }, cam = VS3.camera;
var tl = VS.timeline();
tl.to(st, { p: 1, duration: Math.min(3, D * 0.6), ease: 'power3.inOut' }, 0)
  .from('.t', { scale: 1.3, opacity: 0, filter: 'blur(14px)', duration: 1.1, ease: 'expo.out' }, Math.min(2.2, D * 0.45))
  .from('.s', { y: 20 * u, opacity: 0, duration: 0.8, ease: 'power3.out' }, Math.min(2.6, D * 0.55))
  .to('.box', { opacity: 0, duration: 0.4 }, Math.max(2, D - 0.45));
VS3.onFrame(function (t) {
  var p = st.p;
  for (var i = 0; i < N * 3; i++) pos[i] = from[i] + (to[i] - from[i]) * p;
  geo.attributes.position.needsUpdate = true;
  galaxy.rotation.y = t * 0.35;
  cam.position.set(Math.sin(t * 0.15) * 1.5, 3.2 - p * 0.8, 11 - p * 2.5); cam.lookAt(0, 1, 0);
});`),
  T3('logo_particles_3d', 'Particle logo: thousands of glowing particles swirl in from all sides and build your logo (image path in "image", or the "text") in 3D, it shimmers, then the name appears (as real 3D metal letters when "title3d" is set).', 8, { look: 'neon', shadows: false },
    { image: '', text: 'VideoScrive', name: 'VideoScrive', tagline: 'The AI-first video editor', title3d: '', material: 'gold', titleColor: '#f0b24a', color: '#7c5cff', color2: '#22d3ff', count: 22000, textColor: '#ffffff', font: 'Poppins' },
    `<div class="ov box"><h1 class="n"></h1><p class="t"></p></div>`,
    `${TOP}
.box{bottom:9%}
.n{margin:0;font:800 calc(84*var(--u))/1 Poppins,Montserrat,sans-serif;letter-spacing:.02em;text-shadow:0 0 calc(40*var(--u)) rgba(124,92,255,.9)}
.t{margin:calc(18*var(--u)) 0 0;font:600 calc(34*var(--u))/1.2 Inter,sans-serif;letter-spacing:.14em;opacity:.85}`,
    `var V = VS.vars, D = VS.duration, u = VS.u, THREE = VS3.THREE;
VS.text('.n', V.name); VS.text('.t', V.tagline);
var N = Math.max(2000, Math.min(60000, +V.count || 22000)), from = new Float32Array(N * 3), to = new Float32Array(N * 3), pos = new Float32Array(N * 3), col = new Float32Array(N * 3), delay = new Float32Array(N), spin = new Float32Array(N);
var geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
var dot = document.createElement('canvas'); dot.width = dot.height = 64; var dg = dot.getContext('2d'), rg = dg.createRadialGradient(32, 32, 0, 32, 32, 32); rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(0.25, 'rgba(255,255,255,.7)'); rg.addColorStop(1, 'rgba(255,255,255,0)'); dg.fillStyle = rg; dg.fillRect(0, 0, 64, 64);
var mat = new THREE.PointsMaterial({ size: 0.055, map: new THREE.CanvasTexture(dot), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
var logo = new THREE.Group(); logo.position.y = V.title3d ? 2.35 : 1.55; logo.add(new THREE.Points(geo, mat)); VS3.scene.add(logo);
if (V.title3d) { VS.$('.n').style.display = 'none'; VS.$('.box').style.bottom = '6%'; }
// Where each particle ends: the bright, solid pixels of the logo picture (or the text), 4 units wide, with a little depth.
async function shape() {
  var S = 320, drawn = false, pic = await VS3.pixels('', S), g = pic.ctx;
  if (V.image) { try { pic = await VS3.pixels(V.image, S); g = pic.ctx; drawn = true; } catch (e) { drawn = false; } }
  if (!drawn) {
    if (document.fonts) { try { await document.fonts.load('800 120px ' + (V.font || 'Poppins')); } catch (e) {} }
    var txt = String(V.text || V.name || 'VS'), fs = 200; g.font = '800 ' + fs + 'px ' + (V.font || 'Poppins') + ', sans-serif';
    while (g.measureText(txt).width > S * 0.94 && fs > 20) { fs -= 6; g.font = '800 ' + fs + 'px ' + (V.font || 'Poppins') + ', sans-serif'; }
    var gr = g.createLinearGradient(0, 0, S, 0); gr.addColorStop(0, V.color); gr.addColorStop(1, V.color2); g.fillStyle = gr; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, S / 2, S / 2);
  }
  var d = g.getImageData(0, 0, S, S).data, pts = [];
  for (var y = 0; y < S; y++) for (var x = 0; x < S; x++) { var i = (y * S + x) * 4; if (d[i + 3] > 120 && d[i] + d[i + 1] + d[i + 2] > 60) pts.push(x, y, d[i], d[i + 1], d[i + 2]); }
  return { pts: pts, S: S };
}
window.__sceneReady = (async function () {
  var sh = await shape(), P = sh.pts, M = P.length / 5, a = new THREE.Color(V.color), b2 = new THREE.Color(V.color2), c = new THREE.Color();
  for (var i = 0; i < N; i++) {
    var j = M ? Math.floor(Math.random() * M) * 5 : 0, jx = (Math.random() - 0.5) * 0.9, jy = (Math.random() - 0.5) * 0.9;
    to[i * 3] = M ? ((P[j] + jx) / sh.S - 0.5) * 4 : 0; to[i * 3 + 1] = M ? -((P[j + 1] + jy) / sh.S - 0.5) * 4 : 0; to[i * 3 + 2] = (Math.random() - 0.5) * 0.22;
    var th = Math.random() * Math.PI * 2, ph = Math.acos(2 * Math.random() - 1), R = 9 + Math.random() * 12;
    from[i * 3] = R * Math.sin(ph) * Math.cos(th); from[i * 3 + 1] = R * Math.cos(ph) * 0.6; from[i * 3 + 2] = R * Math.sin(ph) * Math.sin(th) - 4;
    if (M) c.setRGB(P[j + 2] / 255, P[j + 3] / 255, P[j + 4] / 255, THREE.SRGBColorSpace).lerp(b2, 0.12); else c.copy(a).lerp(b2, Math.random());
    col[i * 3] = c.r * 1.25; col[i * 3 + 1] = c.g * 1.25; col[i * 3 + 2] = c.b * 1.25;
    delay[i] = Math.random() * 0.45; spin[i] = (Math.random() - 0.5) * 6;
  }
  var cam = VS3.camera, st = { p: 0, shimmer: 0, flash: 0 }, build = Math.min(4, D * 0.5), word = null;
  if (V.title3d) {
    word = await VS3.text3d(V.title3d, { size: 0.62, depth: 0.2, weight: 800, font: V.font, kind: V.material || 'gold', color: V.titleColor });
    word.geometry.computeBoundingBox(); var ww = word.geometry.boundingBox.max.x - word.geometry.boundingBox.min.x; word.scale.setScalar(Math.min(1, 6.4 / ww)); word.position.set(0, 0.62, 0.3);
    VS3.floor({ y: 0 }); VS3.key.intensity *= 1.4;
  }
  var flash = new THREE.PointLight(V.color2, 0, 20); flash.position.set(0, 1.6, 2); VS3.scene.add(flash);
  var tl = VS.timeline();
  tl.to(st, { p: 1, duration: build, ease: 'power2.inOut' }, 0.2)
    .to(st, { flash: 1, duration: 0.25, ease: 'power2.out' }, build + 0.1).to(st, { flash: 0, duration: 0.9, ease: 'power2.in' }, build + 0.35)
    .to(st, { shimmer: 1, duration: 0.8 }, build + 0.2)
    .from('.n', { y: 30 * u, opacity: 0, letterSpacing: '.35em', filter: 'blur(10px)', duration: 1, ease: 'expo.out' }, build + 0.35)
    .from('.t', { y: 20 * u, opacity: 0, duration: 0.8, ease: 'power3.out' }, build + 0.75)
    .add(function () {}, 0);
  if (word) tl.from(word.position, { y: -1.4, z: -2, duration: 1.1, ease: 'expo.out' }, build + 0.15).from(word.rotation, { x: -1.3, duration: 1.2, ease: 'expo.out' }, build + 0.15).from(word.scale, { x: 0.01, y: 0.01, z: 0.01, duration: 0.9, ease: 'back.out(1.5)' }, build + 0.15);
  tl
    .to('.box', { opacity: 0, duration: 0.4 }, Math.max(build + 1.5, D - 0.45));
  VS3.onFrame(function (t) {
    for (var i = 0; i < N; i++) {
      var q = Math.min(1, Math.max(0, (st.p - delay[i]) / (1 - 0.45))), e = q * q * (3 - 2 * q), sw = (1 - e) * spin[i];
      var fx = from[i * 3], fz = from[i * 3 + 2], cs = Math.cos(sw), sn = Math.sin(sw);
      var x = (fx * cs - fz * sn) * (1 - e) + to[i * 3] * e, z = (fx * sn + fz * cs) * (1 - e) + to[i * 3 + 2] * e, y = from[i * 3 + 1] * (1 - e) + to[i * 3 + 1] * e;
      var w = st.shimmer * 0.035 * Math.sin(t * 3 + to[i * 3] * 2.5 + to[i * 3 + 1] * 1.7);
      pos[i * 3] = x; pos[i * 3 + 1] = y + w; pos[i * 3 + 2] = z + w * 2;
    }
    geo.attributes.position.needsUpdate = true;
    mat.size = 0.055 + st.flash * 0.03; flash.intensity = st.flash * 60;
    logo.rotation.y = Math.sin(t * 0.5) * 0.18 * (0.3 + st.p);
    if (word) { cam.position.set(Math.sin(t * 0.2) * 0.8, 2.0, 11 - st.p * 2.4); cam.lookAt(0, 1.55, 0); word.rotation.y = Math.sin(t * 0.6) * 0.06; }
    else { cam.position.set(Math.sin(t * 0.2) * 0.8, 1.9, 9.5 - st.p * 2.2); cam.lookAt(0, 1.4, 0); }
  });
})();`),
  T3('badges_3d', 'Wall of glass tiles, one per item (list in "items", for example a tech stack, partners or features): they flip in from deep space one by one while the camera orbits; title on top.', 8, { look: 'neon', shadows: false },
    { title: 'Built with', items: ['Electron', 'WebGL 2', 'Three.js', 'GSAP', 'FFmpeg', 'Whisper', 'transformers.js', 'ONNX + WebGPU', 'MediaPipe', 'Web Audio', 'MCP', 'Claude'], accent: '#7c5cff', accent2: '#22d3ff', textColor: '#ffffff', font: 'Poppins', columns: 4 },
    `<div class="ov head"></div>`,
    `${TOP}
.head{top:7%;font:800 calc(76*var(--u))/1.1 Poppins,Montserrat,sans-serif;letter-spacing:.02em;text-shadow:0 0 calc(40*var(--u)) rgba(124,92,255,.7)}`,
    `var V = VS.vars, D = VS.duration, u = VS.u, THREE = VS3.THREE;
VS.text('.head', V.title);
var items = Array.isArray(V.items) ? V.items : String(V.items || '').split('|'), cols = Math.max(1, Math.min(6, +V.columns || 4)), rows = Math.ceil(items.length / cols), tiles = [];
function face(text, i) {
  var cv = document.createElement('canvas'); cv.width = 768; cv.height = 384; var g = cv.getContext('2d'), c1 = i % 2 ? V.accent2 : V.accent;
  var gr = g.createLinearGradient(0, 0, 768, 384); gr.addColorStop(0, 'rgba(16,18,30,0.86)'); gr.addColorStop(1, 'rgba(8,9,16,0.8)');
  g.fillStyle = gr; g.beginPath(); g.roundRect(6, 6, 756, 372, 48); g.fill(); g.lineWidth = 5; g.strokeStyle = c1; g.stroke();
  g.fillStyle = c1; g.beginPath(); g.arc(78, 192, 18, 0, Math.PI * 2); g.fill();
  var fs = 96; g.font = '800 ' + fs + 'px ' + (V.font || 'Poppins') + ', sans-serif'; while (g.measureText(text).width > 600 && fs > 30) { fs -= 4; g.font = '800 ' + fs + 'px ' + (V.font || 'Poppins') + ', sans-serif'; }
  g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 9; g.strokeStyle = 'rgba(0,0,0,0.75)'; g.strokeText(text, 124, 196); g.fillStyle = '#f2f4f8'; g.fillText(text, 124, 196);
  var tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8; return tx;
}
window.__sceneReady = (async function () {
  if (document.fonts) { try { await document.fonts.load('800 96px ' + (V.font || 'Poppins')); } catch (e) {} }
  var W = 2.3, H = 1.15, gx = 0.28, gy = 0.3, wall = new THREE.Group(); wall.position.y = 1.35; VS3.scene.add(wall);
  items.forEach(function (t, i) {
    var r = Math.floor(i / cols), c = i % cols, inRow = Math.min(cols, items.length - r * cols), grp = new THREE.Group();
    var glass = new THREE.Mesh(new VS3.RoundedBoxGeometry(W, H, 0.07, 4, 0.08), new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0, roughness: 0.25, transparent: true, opacity: 0.18, clearcoat: 1, depthWrite: false }));
    var f = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({ map: face(t, i), transparent: true, color: 0xd6d6d6, depthWrite: false })); f.position.z = 0.045; f.renderOrder = 2;
    grp.add(glass, f); grp.position.set((c - (inRow - 1) / 2) * (W + gx), ((rows - 1) / 2 - r) * (H + gy), 0); wall.add(grp); tiles.push(grp);
  });
  var cam = VS3.camera, st = { z: 13, a: -0.35 }, step = Math.min(0.22, (D * 0.45) / Math.max(1, items.length));
  var tl = VS.timeline({ defaults: { ease: 'expo.out' } });
  tl.to(st, { z: 9.6, a: 0.3, duration: D, ease: 'sine.inOut' }, 0).from('.head', { y: -30 * u, opacity: 0, filter: 'blur(8px)', duration: 0.9 }, 0.15);
  tiles.forEach(function (g, i) {
    var at = 0.35 + i * step;
    tl.from(g.position, { z: -14, duration: 1.3 }, at).from(g.rotation, { y: Math.PI * (i % 2 ? 1 : -1), x: 0.6, duration: 1.4 }, at).from(g.scale, { x: 0.3, y: 0.3, z: 0.3, duration: 1.0, ease: 'back.out(1.4)' }, at);
  });
  tl.to('.head', { opacity: 0, duration: 0.4 }, Math.max(2, D - 0.45));
  VS3.onFrame(function (t) { cam.position.set(Math.sin(st.a) * st.z, 1.9 + Math.sin(t * 0.4) * 0.15, Math.cos(st.a) * st.z); cam.lookAt(0, 1.25, 0); tiles.forEach(function (g, i) { g.children[0].rotation.y = Math.sin(t * 0.8 + i) * 0.04; }); });
})();`),
  T3('screen_tour_3d', 'Screen tour: your screenshot (image path in "image") floats as a big 3D screen and the camera flies to each part in "stops" ({ x, y, w, h } as 0-1 of the picture, label, text), with a clear caption explaining it.', 12, { look: 'studio', shadows: false },
    { image: '', aspect: 1.9, title: 'A quick tour', stops: [{ x: 0, y: 0, w: 0.5, h: 0.5, label: 'Top left', text: 'Explain this part here.' }, { x: 0.5, y: 0.5, w: 0.5, h: 0.5, label: 'Bottom right', text: 'And this one.' }], accent: '#f5a524', textColor: '#ffffff' },
    `<div class="ov head"></div><div class="ov cap"><div class="box"><b class="lb"></b><span class="tx"></span></div></div>`,
    `${TOP}
.head{top:6%;font:800 calc(60*var(--u))/1.1 Poppins,Montserrat,sans-serif;text-shadow:0 calc(4*var(--u)) calc(30*var(--u)) rgba(0,0,0,.7)}
.cap{bottom:6%}
.box{display:inline-flex;flex-direction:column;gap:calc(8*var(--u));align-items:center;max-width:72%;padding:calc(22*var(--u)) calc(40*var(--u));border-radius:calc(22*var(--u));background:rgba(10,11,18,.86);border:1px solid rgba(255,255,255,.14);box-shadow:0 calc(20*var(--u)) calc(60*var(--u)) rgba(0,0,0,.5)}
.lb{font:800 calc(46*var(--u))/1.1 Poppins,Montserrat,sans-serif;color:var(--accent)}
.tx{font:500 calc(32*var(--u))/1.35 Inter,sans-serif;color:#f2f4f8}`,
    `var V = VS.vars, D = VS.duration, u = VS.u, THREE = VS3.THREE;
VS.text('.head', V.title); if (!V.title) VS.$('.head').style.display = 'none';
var stops = Array.isArray(V.stops) ? V.stops : [], A = +V.aspect || 1.9, SW = 7.2, SH = SW / A, Y0 = 1.6;
var screen = new THREE.Group(); screen.position.set(0, Y0, 0); VS3.scene.add(screen);
var bez = new THREE.Mesh(new VS3.RoundedBoxGeometry(SW + 0.22, SH + 0.22, 0.12, 4, 0.08), VS3.material('metal', '#1a1c22')); bez.position.z = -0.07; screen.add(bez);
var pic = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }); if (V.image) pic.map = VS3.texture(V.image);
var plane = new THREE.Mesh(new THREE.PlaneGeometry(SW, SH), pic); screen.add(plane);
var ring = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(V.accent), transparent: true, opacity: 0, wireframe: false })); 
var frame = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(1, 1)), new THREE.LineBasicMaterial({ color: new THREE.Color(V.accent), transparent: true, opacity: 0 })); frame.position.z = 0.02; screen.add(frame);
var cam = VS3.camera, fov = cam.fov * Math.PI / 180, ca = VS.width / VS.height;
function view(s) { // camera spot that frames part s of the screen, with room for the caption
  var w = (s ? s.w : 1) * SW, h = (s ? s.h : 1) * SH, cx = s ? (s.x + s.w / 2 - 0.5) * SW : 0, cy = s ? (0.5 - (s.y + s.h / 2)) * SH : 0;
  var d = Math.max(h / (2 * Math.tan(fov / 2)) * 1.45, w / (2 * Math.tan(fov / 2) * ca) * 1.2);
  return { x: cx, y: cy - h * 0.12, z: Math.max(1.2, d), fx: cx, fy: cy - h * 0.12, fw: w, fh: h, fcx: cx, fcy: cy };
}
var c = view(null); c.z *= 1.25; var st = { x: c.x, y: c.y, z: c.z + 3, tx: 0, ty: 0, rot: -0.35, fo: 0, fx: 0, fy: 0, fw: SW, fh: SH };
var tl = VS.timeline({ defaults: { ease: 'power3.inOut' } });
tl.to(st, { z: c.z, rot: 0, duration: 1.2, ease: 'expo.out' }, 0).from('.head', { y: -24 * u, opacity: 0, duration: 0.8, ease: 'expo.out' }, 0.2);
var slot = (D - 1.6) / Math.max(1, stops.length);
stops.forEach(function (s, i) {
  var v = view(s), at = 1.1 + i * slot, cap = VS.$('.cap');
  tl.to(st, { x: v.x, y: v.y, z: v.z, tx: v.fx, ty: v.fy, duration: Math.min(1.1, slot * 0.4) }, at)
    .to(st, { fx: v.fcx, fy: v.fcy, fw: v.fw, fh: v.fh, fo: 1, duration: Math.min(0.8, slot * 0.3) }, at + 0.2)
    .call(function () { VS.text('.lb', s.label || ''); VS.text('.tx', s.text || ''); }, null, at + 0.45)
    .fromTo('.cap', { opacity: 0, y: 24 * u }, { opacity: 1, y: 0, duration: 0.45, ease: 'power3.out', immediateRender: false }, at + 0.45)
    .to('.cap', { opacity: 0, duration: 0.3, ease: 'power2.in' }, at + slot - 0.3)
    .to(st, { fo: 0, duration: 0.3 }, at + slot - 0.3);
  if (i === 0) tl.to('.head', { opacity: 0, duration: 0.4 }, at);
});
tl.set('.cap', { opacity: 0 }, 0);
VS3.onFrame(function (t) {
  cam.position.set(st.x + Math.sin(t * 0.5) * 0.05, Y0 + st.y, st.z); cam.lookAt(st.tx, Y0 + st.ty, 0);
  screen.rotation.y = st.rot;
  frame.position.set(st.fx, st.fy, 0.02); frame.scale.set(st.fw * 1.02, st.fh * 1.04, 1); frame.material.opacity = st.fo;
});`),
  T3('dragon_3d', 'A dragon (original design, built from 3D shapes) flies loops above a 3D metal title: flapping wings, swaying tail, glowing eyes, a stream of fire sparks. Subtitle below.', 7, { look: 'cinematic' },
    { title: 'VIDEOSCRIVE', subtitle: 'Claude + Three.js: premium 3D motion graphics', body: '#1f7a5a', belly: '#e8c26a', wing: '#7c2d3a', fire: '#ff8a3d', material: 'gold', titleColor: '#f0b24a', font: 'Poppins', textColor: '#ffffff' },
    `<div class="ov sub"></div>`,
    `${TOP}
.sub{bottom:8%;font:600 calc(38*var(--u))/1.2 Inter,sans-serif;letter-spacing:.06em;text-shadow:0 calc(4*var(--u)) calc(30*var(--u)) rgba(0,0,0,.7)}`,
    `var V = VS.vars, D = VS.duration, u = VS.u, THREE = VS3.THREE;
VS.text('.sub', V.subtitle);
VS3.floor({ y: 0 });
var skin = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(V.body), metalness: 0.35, roughness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.2 });
var gold = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(V.belly), metalness: 0.9, roughness: 0.3 });
var memb = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(V.wing), metalness: 0.1, roughness: 0.55, side: THREE.DoubleSide, transparent: true, opacity: 0.92, emissive: new THREE.Color(V.wing), emissiveIntensity: 0.15 });
var eyeM = VS3.material('glow', V.fire);
// Flight path: a figure-eight loop above the title. Pure function of the path parameter, so every frame is repeatable.
function path(a, out) { out.set(Math.sin(a) * 4.2, 2.9 + Math.sin(a * 2) * 0.55 + Math.cos(a * 0.5) * 0.2, Math.sin(a * 2) * 1.6 - 0.6); return out; }
var SEG = 16, segs = [], dragon = new THREE.Group(); VS3.scene.add(dragon);
for (var i = 0; i < SEG; i++) { var r = i < 2 ? 0.34 : 0.36 * Math.pow(1 - (i - 1) / SEG, 1.25) + 0.035; var m = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 16), i % 3 === 1 ? gold : skin); m.castShadow = true; dragon.add(m); segs.push(m);
  if (i > 1 && i < SEG - 2) { var sp = new THREE.Mesh(new THREE.ConeGeometry(r * 0.35, r * 0.9, 8), gold); sp.position.y = r * 0.95; m.add(sp); } }
var tip = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.34, 4), gold); tip.rotation.x = Math.PI / 2; segs[SEG - 1].add(tip);
// Head: skull, snout, jaw, horns, glowing eyes.
var head = new THREE.Group(); dragon.add(head);
var skull = new THREE.Mesh(new THREE.SphereGeometry(0.36, 32, 24), skin); skull.scale.set(1, 0.85, 1.15); head.add(skull);
var snout = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.62, 24), skin); snout.rotation.x = Math.PI / 2; snout.position.z = 0.48; snout.scale.set(1, 0.7, 1); head.add(snout);
var jaw = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.5, 16), gold); jaw.rotation.x = Math.PI / 2; jaw.position.set(0, -0.14, 0.4); head.add(jaw);
[-1, 1].forEach(function (k) {
  var horn = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.5, 12), gold); horn.position.set(k * 0.2, 0.32, -0.15); horn.rotation.set(-0.9, 0, k * -0.35); head.add(horn);
  var eye = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 12), eyeM); eye.position.set(k * 0.19, 0.1, 0.26); head.add(eye);
});
// Wings: bat-like membranes on shoulder pivots.
function wingShape(k) { var sh = new THREE.Shape(); sh.moveTo(0, 0); sh.bezierCurveTo(0.6 * k, 0.9, 1.6 * k, 1.1, 2.4 * k, 0.7); sh.lineTo(2.0 * k, 0.2); sh.quadraticCurveTo(1.7 * k, -0.1, 1.5 * k, 0.15); sh.quadraticCurveTo(1.2 * k, -0.25, 0.95 * k, 0.05); sh.quadraticCurveTo(0.6 * k, -0.3, 0.35 * k, -0.05); sh.lineTo(0, 0); return sh; }
var wings = [-1, 1].map(function (k) { var pv = new THREE.Group(), w = new THREE.Mesh(new THREE.ShapeGeometry(wingShape(k), 24), memb); w.rotation.x = -Math.PI / 2; w.castShadow = true; pv.add(w);
  var bone = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.02, 2.4, 8), gold); bone.rotation.z = Math.PI / 2; bone.position.set(1.2 * k, 0, -0.45); bone.rotation.y = k * 0.35; pv.add(bone); dragon.add(pv); return pv; });
// Fire: sparks born along the flight, each a function of its birth time.
var FN = 900, fpos = new Float32Array(FN * 3), fcol = new Float32Array(FN * 3), fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.BufferAttribute(fpos, 3)); fg.setAttribute('color', new THREE.BufferAttribute(fcol, 3));
var dot = document.createElement('canvas'); dot.width = dot.height = 64; var dg = dot.getContext('2d'), rg = dg.createRadialGradient(32, 32, 0, 32, 32, 32); rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(0.35, 'rgba(255,255,255,.6)'); rg.addColorStop(1, 'rgba(255,255,255,0)'); dg.fillStyle = rg; dg.fillRect(0, 0, 64, 64);
var fire = new THREE.Points(fg, new THREE.PointsMaterial({ size: 0.16, map: new THREE.CanvasTexture(dot), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); VS3.scene.add(fire);
var seeds = []; for (var f = 0; f < FN; f++) seeds.push([Math.random(), Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5]);
var fc1 = new THREE.Color(V.fire), fc2 = new THREE.Color('#fff2a8');
var st = { a0: -2.2, speed: 1, rise: 0 }, cam = VS3.camera, P = new THREE.Vector3(), Q = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
window.__sceneReady = (async function () {
  var word = await VS3.text3d(V.title, { size: 0.78, depth: 0.24, weight: 800, font: V.font, kind: V.material || 'gold', color: V.titleColor });
  word.geometry.computeBoundingBox(); var ww = word.geometry.boundingBox.max.x - word.geometry.boundingBox.min.x; word.scale.setScalar(Math.min(1, 7 / ww)); word.position.set(0, 0.75, 0.6);
  var tl = VS.timeline({ defaults: { ease: 'expo.out' } });
  tl.from(word.position, { y: -1.2, duration: 1.2 }, 0.2).from(word.rotation, { x: -1.2, duration: 1.3 }, 0.2)
    .from('.sub', { y: 24 * u, opacity: 0, filter: 'blur(8px)', duration: 0.9, ease: 'power3.out' }, 1.0)
    .to('.sub', { opacity: 0, duration: 0.4, ease: 'power2.in' }, Math.max(2, D - 0.45));
  var aAt = function (t) { return st.a0 + t * 0.95; };
  VS3.onFrame(function (t) {
    var a = aAt(t);
    for (var i = 0; i < SEG; i++) { path(a - 0.11 - i * 0.075, segs[i].position); segs[i].position.y += Math.sin(t * 6 - i * 0.6) * 0.04; }
    path(a, P); path(a + 0.02, Q); head.position.copy(P); head.lookAt(Q.add(Q.clone().sub(P).multiplyScalar(3)));
    var flap = Math.sin(t * 7.5);
    path(a - 0.2, P); path(a - 0.18, Q);
    wings.forEach(function (w, k) { w.position.copy(P); w.lookAt(Q); w.rotateZ((k ? -1 : 1) * (0.2 + flap * 0.95)); w.scale.setScalar(1.25); });
    for (var f = 0; f < FN; f++) {
      var sd = seeds[f], life = 0.7, born = (Math.floor((t - sd[0] * life) / life) + sd[0]) * life, age = t - born;
      var on = born > 1.2 && born < D - 1.2 && Math.sin(born * 1.7) > -0.2;
      path(aAt(born), P); path(aAt(born) + 0.02, Q); var dir = Q.sub(P).normalize();
      var k = age * 3.2; fpos[f * 3] = P.x + dir.x * (0.75 + k) + sd[1] * k * 0.5; fpos[f * 3 + 1] = P.y + dir.y * (0.75 + k) + sd[2] * k * 0.5 - age * 0.4; fpos[f * 3 + 2] = P.z + dir.z * (0.75 + k) + sd[3] * k * 0.5;
      var heat = on ? Math.max(0, 1 - age / life) : 0, c = fc2.clone().lerp(fc1, Math.min(1, age / life * 1.6)); fcol[f * 3] = c.r * heat * 1.6; fcol[f * 3 + 1] = c.g * heat * 1.6; fcol[f * 3 + 2] = c.b * heat * 1.6;
    }
    fg.attributes.position.needsUpdate = true; fg.attributes.color.needsUpdate = true;
    cam.position.set(Math.sin(t * 0.25) * 1.2, 4.6, 10 - Math.min(1, t / D) * 1.5); cam.lookAt(0, 1.8, 0);
  });
})();`),
  T3('characters_3d', 'Two original 3D cartoon characters at a desk: a friendly AI robot helper and an anime-style creator, with your screenshot (image path in "image") on the monitor. They talk in speech bubbles ("lines": who 0 or 1, text).', 8, { look: 'studio' },
    { image: '', lines: [{ who: 1, text: 'I need a promo by Friday!' }, { who: 0, text: 'On it. Opening VideoScrive.' }, { who: 1, text: 'Wow, it is already done!' }], robot: '#f5a524', hair: '#5b4bd6', hoodie: '#22b8a6', title: '', textColor: '#ffffff' },
    `<div class="ov head"></div><div class="bub b0"></div><div class="bub b1"></div>`,
    `${TOP}
.head{top:6%;font:800 calc(58*var(--u))/1.1 Poppins,Montserrat,sans-serif;text-shadow:0 calc(4*var(--u)) calc(30*var(--u)) rgba(0,0,0,.6)}
.bub{position:absolute;z-index:3;top:16%;max-width:34%;padding:calc(20*var(--u)) calc(30*var(--u));border-radius:calc(26*var(--u));background:#fff;color:#14161c;font:700 calc(38*var(--u))/1.25 Poppins,Inter,sans-serif;box-shadow:0 calc(14*var(--u)) calc(40*var(--u)) rgba(0,0,0,.45);opacity:0}
.b0{left:9%}.b1{right:9%}
.b0:after,.b1:after{content:'';position:absolute;bottom:calc(-22*var(--u));border:calc(14*var(--u)) solid transparent;border-top:calc(14*var(--u)) solid #fff}
.b0:after{left:calc(50*var(--u))}.b1:after{right:calc(50*var(--u))}`,
    `var V = VS.vars, D = VS.duration, u = VS.u, THREE = VS3.THREE;
VS.text('.head', V.title); if (!V.title) VS.$('.head').style.display = 'none';
VS3.floor({ y: 0 });
var M = function (c, o) { return new THREE.MeshPhysicalMaterial(Object.assign({ color: new THREE.Color(c), roughness: 0.42, metalness: 0.05, clearcoat: 0.5, clearcoatRoughness: 0.3 }, o || {})); };
var add = function (parent, geo, mat, x, y, z) { var m = new THREE.Mesh(geo, mat); m.position.set(x || 0, y || 0, z || 0); m.castShadow = m.receiveShadow = true; parent.add(m); return m; };
// Desk and monitor with the screenshot.
var wood = M('#3a2c24', { roughness: 0.6 }), dark = M('#16181d', { metalness: 0.4 });
add(VS3.scene, new VS3.RoundedBoxGeometry(5.6, 0.14, 1.9, 4, 0.05), wood, 0, 1.05, 0);
[-2.5, 2.5].forEach(function (x) { add(VS3.scene, new THREE.CylinderGeometry(0.06, 0.06, 1.05, 12), dark, x, 0.52, 0.6); add(VS3.scene, new THREE.CylinderGeometry(0.06, 0.06, 1.05, 12), dark, x, 0.52, -0.6); });
var mon = new THREE.Group(); mon.position.set(0, 1.95, -0.45); VS3.scene.add(mon);
add(mon, new VS3.RoundedBoxGeometry(2.7, 1.55, 0.08, 4, 0.05), dark, 0, 0, -0.04);
var scrM = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }); if (V.image) scrM.map = VS3.texture(V.image);
add(mon, new THREE.PlaneGeometry(2.55, 1.4), scrM, 0, 0, 0.005);
add(mon, new THREE.CylinderGeometry(0.05, 0.05, 0.55, 12), VS3.material('chrome'), 0, -0.95, -0.06);
// Robot helper (left): rounded body, screen face with glowing eyes, antenna, waving arm.
var bot = new THREE.Group(); bot.position.set(-2.0, 1.12, 0.45); bot.rotation.y = 0.5; VS3.scene.add(bot);
var shell = M('#f4f4f6', { clearcoat: 1 }), accent = M(V.robot, { metalness: 0.3 }), glow = VS3.material('glow', '#5ef0ff');
add(bot, new VS3.RoundedBoxGeometry(0.75, 0.7, 0.55, 6, 0.2), shell, 0, 0.42, 0);
add(bot, new THREE.CylinderGeometry(0.16, 0.16, 0.03, 32), accent, 0, 0.5, 0.28).rotation.x = Math.PI / 2;
var bhead = new THREE.Group(); bhead.position.y = 1.08; bot.add(bhead);
add(bhead, new VS3.RoundedBoxGeometry(0.95, 0.72, 0.7, 6, 0.24), shell, 0, 0, 0);
add(bhead, new VS3.RoundedBoxGeometry(0.76, 0.5, 0.05, 4, 0.14), dark, 0, 0, 0.34);
var beyes = [-0.16, 0.16].map(function (x) { return add(bhead, new THREE.SphereGeometry(0.075, 16, 12), glow, x, 0.03, 0.37); });
var smile = add(bhead, new THREE.TorusGeometry(0.1, 0.018, 8, 24, Math.PI), glow, 0, -0.07, 0.37); smile.rotation.z = Math.PI;
add(bhead, new THREE.CylinderGeometry(0.02, 0.02, 0.28, 8), dark, 0, 0.5, 0);
var bulb = add(bhead, new THREE.SphereGeometry(0.07, 16, 12), VS3.material('glow', V.robot), 0, 0.66, 0);
var armL = new THREE.Group(), armR = new THREE.Group(); armL.position.set(-0.45, 0.62, 0); armR.position.set(0.45, 0.62, 0); bot.add(armL, armR);
[armL, armR].forEach(function (a, k) { add(a, new THREE.CylinderGeometry(0.06, 0.06, 0.5, 12), accent, 0, -0.25, 0); add(a, new THREE.SphereGeometry(0.1, 16, 12), shell, 0, -0.52, 0); });
// Creator (right): big anime eyes, spiky hair, hoodie, typing.
var kid = new THREE.Group(); kid.position.set(2.0, 1.12, 0.5); kid.rotation.y = -0.55; VS3.scene.add(kid);
var skinM = M('#f5c9a8', { clearcoat: 0.2 }), hoodie = M(V.hoodie), hairM = M(V.hair, { clearcoat: 0.8 }), white = M('#ffffff', { roughness: 0.2 }), iris = M('#2a1f5c', { roughness: 0.15 });
add(kid, new THREE.CylinderGeometry(0.32, 0.42, 0.75, 24), hoodie, 0, 0.38, 0);
var khead = new THREE.Group(); khead.position.y = 1.18; kid.add(khead);
add(khead, new THREE.SphereGeometry(0.46, 32, 24), skinM, 0, 0, 0).scale.set(1, 1.05, 0.95);
for (var i = 0; i < 9; i++) { var sp = add(khead, new THREE.ConeGeometry(0.17, 0.55, 12), hairM, Math.sin(i * 0.7 - 2.8) * 0.36, 0.3 + Math.cos(i * 0.7 - 2.8) * 0.05, -0.12 + (i % 2) * 0.08); sp.rotation.set(-0.5, 0, -Math.sin(i * 0.7 - 2.8) * 0.9); }
add(khead, new THREE.SphereGeometry(0.47, 32, 16, 0, Math.PI * 2, 0, 1.25), hairM, 0, 0.05, -0.04).rotation.x = -0.35;
var keyes = [-0.16, 0.16].map(function (x) { var e = new THREE.Group(); e.position.set(x, -0.02, 0.4); khead.add(e); add(e, new THREE.SphereGeometry(0.14, 24, 16), white, 0, 0, 0).scale.set(0.85, 1.2, 0.35); add(e, new THREE.SphereGeometry(0.1, 24, 16), iris, 0, -0.01, 0.03).scale.set(0.85, 1.2, 0.4); add(e, new THREE.SphereGeometry(0.025, 12, 8), white, 0.025, 0.04, 0.06); return e; });
add(khead, new THREE.TorusGeometry(0.06, 0.014, 8, 16, Math.PI), M('#c0563f'), 0, -0.22, 0.4).rotation.z = Math.PI;
var hands = [-0.24, 0.24].map(function (x) { return add(kid, new THREE.SphereGeometry(0.09, 16, 12), skinM, x, 0.05, 0.42); });
var cam = VS3.camera, lines = Array.isArray(V.lines) ? V.lines : [], slot = (D - 0.8) / Math.max(1, lines.length);
var tl = VS.timeline({ defaults: { ease: 'back.out(1.8)' } });
tl.fromTo(cam.position, { x: 0, y: 2.6, z: 9.5 }, { x: 0.3, y: 2.3, z: 7.6, duration: D, ease: 'sine.inOut' }, 0)
  .from(bot.position, { y: 3.5, duration: 0.9, ease: 'bounce.out' }, 0.1).from(kid.scale, { x: 0.01, y: 0.01, z: 0.01, duration: 0.7 }, 0.2);
lines.forEach(function (l, i) {
  var el = VS.$(l.who ? '.b1' : '.b0'), at = 0.6 + i * slot;
  tl.call(function () { VS.text(el, l.text); }, null, at)
    .fromTo(el, { opacity: 0, scale: 0.6, y: 20 * u }, { opacity: 1, scale: 1, y: 0, duration: 0.45, immediateRender: false }, at)
    .to(el, { opacity: 0, duration: 0.25, ease: 'power2.in' }, at + slot - 0.3);
});
VS3.onFrame(function (t) {
  cam.lookAt(0, 1.75, 0);
  var talk0 = 0, talk1 = 0; lines.forEach(function (l, i) { var at = 0.6 + i * slot; if (t > at && t < at + slot - 0.3) { if (l.who) talk1 = 1; else talk0 = 1; } });
  armR.rotation.z = 2.4 + Math.sin(t * 9) * 0.35 * (0.4 + talk0); armL.rotation.z = -0.25 + Math.sin(t * 2) * 0.08;
  bhead.rotation.y = Math.sin(t * 1.3) * 0.15; bhead.rotation.x = talk0 * Math.sin(t * 14) * 0.05; bulb.scale.setScalar(1 + 0.3 * Math.sin(t * 6));
  var blink = (t % 2.6) < 0.12 ? 0.15 : 1; beyes.forEach(function (e) { e.scale.y = blink; }); keyes.forEach(function (e) { e.scale.y = (t % 3.1) < 0.12 ? 0.15 : 1; });
  hands.forEach(function (h, k) { h.position.y = 0.05 + Math.abs(Math.sin(t * 12 + k * 1.7)) * 0.05 * (1 - talk1); });
  khead.rotation.z = Math.sin(t * 1.1) * 0.06; khead.rotation.x = talk1 * Math.sin(t * 12) * 0.05 - 0.05; kid.position.y = 1.12 + talk1 * Math.abs(Math.sin(t * 6)) * 0.05;
});`),
];
