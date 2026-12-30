// 3D motion scenes (Three.js). Copied next to a scene page as three-boot.js and loaded as a module.
// It sets up a renderer, camera, lights and post effects from the look settings, exposes them as window.VS3,
// then loads the scene script. Every frame VideoScrive seeks the GSAP timeline and calls VS3.render(t),
// so the picture depends only on time and the same scene always gives the same video. No network.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';
import { TTFLoader } from 'three/addons/loaders/TTFLoader.js';
import { Font } from 'three/addons/loaders/FontLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const S = window.__scene, O = Object.assign({ look: 'studio', quality: 'high', bloom: true, shadows: true, dof: false, fog: true, exposure: 1 }, S.three || {});
const W = S.width, H = S.height;

// Looks: background, environment strength, key/fill/rim lights, bloom, fog. Colours are scene-linear after conversion.
const LOOKS = {
  studio:    { bg: '#0e1016', env: 0.55, key: ['#fff1de', 2.4, [4, 6, 5]], fill: ['#9fb4ff', 0.6, [-5, 3, 2]], rim: ['#4fd1c5', 18, [-3, 3, -4]], bloom: [0.22, 0.5, 0.86], fog: 0.035, floor: '#0e1016', exposure: 0.95 },
  product:   { bg: '#e7e9ee', env: 0.9, key: ['#ffffff', 2.2, [3, 7, 4]], fill: ['#ffffff', 0.8, [-4, 4, 3]], rim: ['#ffffff', 8, [0, 3, -5]], bloom: [0.05, 0.3, 0.95], fog: 0, floor: '#e7e9ee', exposure: 1.0 },
  neon:      { bg: '#05060b', env: 0.18, key: ['#ff3fd8', 26, [3, 3, 3], 'point'], fill: ['#22d3ff', 26, [-3, 2, 2], 'point'], rim: ['#7c5cff', 30, [0, 4, -4]], bloom: [0.85, 0.55, 0.6], fog: 0.06, floor: '#05060b', exposure: 1.05 },
  cinematic: { bg: '#0a0806', env: 0.35, key: ['#ffc68a', 2.8, [5, 4, 3]], fill: ['#5d7bb8', 0.35, [-5, 2, 2]], rim: ['#ffe2b8', 22, [-2, 3, -5]], bloom: [0.32, 0.6, 0.8], fog: 0.05, floor: '#0a0806', exposure: 0.9 },
  sunset:    { bg: '#261428', env: 0.4, key: ['#ff9a4d', 2.6, [6, 2.5, 3]], fill: ['#8a5cff', 0.7, [-5, 3, 2]], rim: ['#ffd27a', 20, [-2, 3, -5]], bloom: [0.4, 0.6, 0.78], fog: 0.045, floor: '#261428', exposure: 0.95 },
};
const L = LOOKS[O.look] || LOOKS.studio;
const Q = { draft: { ratio: 0.6, shadow: 1024, samples: 0 }, high: { ratio: 1, shadow: 2048, samples: 4 }, ultra: { ratio: 1.5, shadow: 4096, samples: 4 } }[O.quality] || { ratio: 1, shadow: 2048, samples: 4 };

const renderer = new THREE.WebGLRenderer({ antialias: Q.samples > 0, alpha: !!S.transparent, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Q.ratio); renderer.setSize(W, H, true);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = L.exposure * (+O.exposure || 1);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = !!O.shadows; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.domElement.className = 'vs3-canvas';
Object.assign(renderer.domElement.style, { position: 'absolute', left: '0', top: '0', width: '100vw', height: '100vh', zIndex: '0' });
document.body.prepend(renderer.domElement);
if (S.transparent) renderer.setClearColor(0x000000, 0);

const scene = new THREE.Scene();
if (!S.transparent) scene.background = new THREE.Color(O.background || L.bg);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = L.env;
if (O.fog && L.fog && !S.transparent) scene.fog = new THREE.FogExp2(scene.background, L.fog);

const camera = new THREE.PerspectiveCamera(35, W / H, 0.1, 200);
camera.position.set(0, 1.6, 8); camera.lookAt(0, 1, 0);

const light = ([color, power, pos, kind]) => {
  const l = kind === 'point' ? new THREE.PointLight(color, power, 30, 2) : new THREE.DirectionalLight(color, power);
  l.position.set(...pos); scene.add(l); return l;
};
const key = light(L.key), fill = light(L.fill);
const rim = new THREE.PointLight(L.rim[0], L.rim[1], 30, 2); rim.position.set(...L.rim[2]); scene.add(rim);
if (key.isDirectionalLight) {
  key.castShadow = !!O.shadows; key.shadow.mapSize.set(Q.shadow, Q.shadow); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02;
  Object.assign(key.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 0.5, far: 40 }); key.shadow.radius = 4;
}

// Post effects: multisampled HDR target, bloom, optional depth of field, output (tone mapping + sRGB).
const target = new THREE.WebGLRenderTarget(W * Q.ratio, H * Q.ratio, { type: THREE.HalfFloatType, samples: Q.samples });
const composer = new EffectComposer(renderer, target); composer.setPixelRatio(Q.ratio); composer.setSize(W, H);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(W, H), ...L.bloom);
const bloomOn = O.bloom === true ? 1 : +O.bloom || 0; bloom.strength = L.bloom[0] * bloomOn;
if (bloomOn > 0 && !S.transparent) composer.addPass(bloom);
let dof = null;
if (O.dof) { dof = new BokehPass(scene, camera, { focus: 8, aperture: 0.002, maxblur: 0.008 }); composer.addPass(dof); }
composer.addPass(new OutputPass());

// ---- Helpers for scene scripts.
const C = (c) => new THREE.Color(c);
const MATERIALS = {
  gold: (c) => new THREE.MeshPhysicalMaterial({ color: C(c || '#e8b04f'), metalness: 1, roughness: 0.22, clearcoat: 0.6, clearcoatRoughness: 0.1 }),
  chrome: (c) => new THREE.MeshPhysicalMaterial({ color: C(c || '#dfe3ea'), metalness: 1, roughness: 0.08 }),
  metal: (c) => new THREE.MeshPhysicalMaterial({ color: C(c || '#b8c0cc'), metalness: 1, roughness: 0.3 }),
  glass: (c) => new THREE.MeshPhysicalMaterial({ color: C(c || '#ffffff'), metalness: 0, roughness: 0.04, transmission: 1, thickness: 0.8, ior: 1.45, clearcoat: 1 }),
  plastic: (c) => new THREE.MeshPhysicalMaterial({ color: C(c || '#4fd1c5'), metalness: 0, roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.15 }),
  matte: (c) => new THREE.MeshStandardMaterial({ color: C(c || '#cccccc'), metalness: 0, roughness: 0.85 }),
  glow: (c) => new THREE.MeshStandardMaterial({ color: C('#000000'), emissive: C(c || '#7c5cff'), emissiveIntensity: 2.2 }),
};
const material = (kind, color) => (MATERIALS[kind] || MATERIALS.plastic)(color);

const fontCache = {};
// A content-pack font as a Three.js Font, for 3D text: VS3.font('Montserrat', 800).
// Static font files are preferred: the font parser draws a variable font only at its default weight.
async function font(family = 'Poppins', weight = 800) {
  const files = (window.__fontFiles || []).filter((f) => f.style !== 'italic');
  const of = (name) => { const l = files.filter((f) => f.family.toLowerCase() === String(name).toLowerCase()); return l.some((f) => !f.variable) ? l.filter((f) => !f.variable) : l; };
  const list = of(family);
  const all = list.length ? list : of('Poppins').length ? of('Poppins') : files;
  if (!all.length) throw new Error('No font file for 3D text. Install a font pack or use VS3 with HTML text.');
  const pick = all.slice().sort((a, b) => Math.abs(a.weight - weight) - Math.abs(b.weight - weight))[0];
  if (!fontCache[pick.url]) fontCache[pick.url] = new TTFLoader().loadAsync(pick.url).then((json) => new Font(json));
  return fontCache[pick.url];
}
// Extruded, bevelled 3D text, centred on the origin. Returns the mesh (already added to the scene unless add: false).
async function text3d(text, o = {}) {
  const f = await font(o.font, o.weight);
  const size = o.size || 1, g = new TextGeometry(String(text == null ? '' : text), { font: f, size, depth: o.depth ?? size * 0.28, curveSegments: 10, bevelEnabled: o.bevel !== false, bevelThickness: size * 0.03, bevelSize: size * 0.022, bevelSegments: 4 });
  g.computeBoundingBox(); const b = g.boundingBox; g.translate(-(b.max.x + b.min.x) / 2, -(b.max.y + b.min.y) / 2, -(b.max.z + b.min.z) / 2);
  const m = new THREE.Mesh(g, o.material || material(o.kind || 'gold', o.color));
  m.castShadow = m.receiveShadow = true; if (o.add !== false) scene.add(m); return m;
}
// A local picture as a texture: VS3.texture(VS.vars.image).
const textures = {};
function texture(p) {
  if (!p) return null;
  if (!textures[p]) { const t = new THREE.TextureLoader().load(window.__url(p)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; textures[p] = t; pending.push(new Promise((ok) => { const i = new Image(); i.onload = i.onerror = ok; i.src = window.__url(p); })); }
  return textures[p];
}
// A glTF/GLB model from a local file. Returns the model's scene graph (added to the scene unless add: false).
async function model(p, o = {}) {
  const g = await new GLTFLoader().loadAsync(window.__url(p));
  g.scene.traverse((x) => { if (x.isMesh) { x.castShadow = x.receiveShadow = true; } });
  // fit: largest side in scene units; the model is centred and stands on y = 0.
  if (o.fit) {
    const s = new THREE.Box3().setFromObject(g.scene).getSize(new THREE.Vector3()); g.scene.scale.setScalar(o.fit / Math.max(s.x, s.y, s.z, 1e-6));
    const b = new THREE.Box3().setFromObject(g.scene), c = b.getCenter(new THREE.Vector3());
    g.scene.position.x -= c.x; g.scene.position.z -= c.z; g.scene.position.y -= b.min.y;
  }
  if (o.add !== false) scene.add(g.scene); return g.scene;
}
// A local picture drawn into a size x size canvas (fitted, centred): for scenes that build shapes from a logo's pixels.
async function pixels(p, size = 320) {
  const cv = document.createElement('canvas'); cv.width = cv.height = size; const g = cv.getContext('2d', { willReadFrequently: true });
  if (p) { const im = await createImageBitmap(await (await fetch(window.__url(p))).blob()); const k = Math.min(size / im.width, size / im.height) * 0.92; g.drawImage(im, (size - im.width * k) / 2, (size - im.height * k) / 2, im.width * k, im.height * k); }
  return { canvas: cv, ctx: g };
}
// A floor that only shows shadows (and a soft reflection colour), so objects sit on something.
function floor(o = {}) {
  const m = new THREE.Mesh(new THREE.CircleGeometry(o.size || 30, 64), new THREE.ShadowMaterial({ opacity: o.shadow ?? (O.look === 'product' ? 0.18 : 0.45) }));
  m.rotation.x = -Math.PI / 2; m.position.y = o.y || 0; m.receiveShadow = true; scene.add(m); return m;
}
const frameFns = [], pending = [];
const VS3 = {
  THREE, renderer, scene, camera, composer, key, fill, rim, bloom, dof, settings: O, look: O.look,
  material, font, text3d, texture, model, floor, pixels, RoundedBoxGeometry,
  // Called every frame with the scene time in seconds, after the timeline moved. Use it for things a tween cannot drive.
  onFrame: (fn) => frameFns.push(fn),
  // Camera helper: VS3.lookAt(x, y, z) after moving the camera in a tween's onUpdate (or use onFrame).
  focusOn: (v) => { if (dof) dof.uniforms.focus.value = v; },
  render: (t) => { for (const fn of frameFns) fn(t || 0); composer.render(); renderer.getContext().finish(); },
};
window.VS3 = VS3; window.THREE = THREE;
window.__render = (t) => VS3.render(t);

// Load the scene script now that VS3 exists, then wait for fonts, models and textures it started.
window.__ready = new Promise((done) => {
  const s = document.createElement('script'); s.src = 'scene.js';
  s.onload = s.onerror = () => done();
  document.body.append(s);
}).then(async () => {
  if (window.__sceneReady) { try { await window.__sceneReady; } catch (e) { window.__errors.push('Scene setup failed: ' + (e && e.message || e)); } }
  await Promise.all(pending);
  composer.render();
});
