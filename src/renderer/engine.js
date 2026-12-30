// WebGL2 compositor. Preview and export both use this, so they match.
import { valueAt, endOf, transitionAt, insideOf, BLENDS } from '../core/model.js';
import { bake, gradeFn, hasGrade } from '../core/grade.js';
import { effectById, transitionById, effectShader, transitionShader, transitionUniforms } from '../core/effects.js';
import { drawText, drawShape } from './draw.js';

const VS = `#version 300 es
in vec2 q;out vec2 uv;uniform float flip;void main(){uv=q*.5+.5;gl_Position=vec4(q.x,flip>.5?-q.y:q.y,0,1);}`;
// Export moves pictures as NV12, the encoder's own format, because it is far smaller than RGBA. Both shaders use BT.709, limited range.
const FROM_NV12 = `#version 300 es
precision highp float;in vec2 uv;out vec4 o;uniform sampler2D ya,ca;uniform vec2 size;
void main(){vec2 q=uv*size;float y=(texture(ya,uv).r*255.-16.)/219.;vec2 c=(texture(ca,vec2(q.x*.5+.25,q.y*.5)/(size*.5)).rg*255.-128.)/224.;o=vec4(clamp(vec3(y+1.5748*c.y,y-.18732*c.x-.46812*c.y,y+1.8556*c.x),0.,1.),1);}`;
const TO_NV12 = `#version 300 es
precision highp float;out vec4 o;uniform sampler2D tex;uniform vec2 res;const vec3 K=vec3(.2126,.7152,.0722);
vec2 C(int x,int y){vec2 p=vec2(x*2,y*2+1);vec3 c=.5*(texture(tex,p/res).rgb+texture(tex,(p+vec2(1,0))/res).rgb);float l=dot(c,K);return vec2((c.b-l)/1.8556,(c.r-l)/1.5748)*224./255.+128./255.;}
void main(){ivec2 g=ivec2(gl_FragCoord.xy);int H=int(res.y);if(g.y<H){vec4 v;for(int i=0;i<4;i++)v[i]=dot(texelFetch(tex,ivec2(g.x*4+i,g.y),0).rgb,K)*219./255.+16./255.;o=v;}else o=vec4(C(g.x*2,g.y-H),C(g.x*2+1,g.y-H));}`;
const PLACE = `#version 300 es
precision highp float;in vec2 uv;out vec4 o;uniform sampler2D tex;uniform vec2 res,src,pos,flipxy;uniform float scale,rot,opacity,tiltx,tilty,radius;uniform vec2 stretch,anchor;uniform vec4 crop,mk;uniform float mtype,feather,minv;
uniform float brightness,whites,blacks,exposure,contrast,saturation,vibrance,temperature,tint,hue,highlights,shadows,sharpen,vignette;
float L(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
void main(){vec2 base=src*min(res.x/src.x,res.y/src.y),size=base*max(scale*stretch,vec2(1e-4)),p=(uv-.5-pos)*res-anchor*base;float c=cos(rot),s=sin(rot);p=vec2(c*p.x+s*p.y,-s*p.x+c*p.y);
if(tiltx!=0.||tilty!=0.){float D=res.x*1.2,a=cos(tilty),b=sin(tilty),e=cos(tiltx),f=sin(tiltx);vec3 X=vec3(a,0,b),Y=vec3(-f*b,e,f*a);float A=D*X.x-p.x*X.z,B=D*Y.x-p.x*Y.z,C=D*X.y-p.y*X.z,E=D*Y.y-p.y*Y.z,k=A*E-B*C;if(abs(k)<1e-6){o=vec4(0);return;}p=vec2(p.x*D*E-B*p.y*D,A*p.y*D-C*p.x*D)/k;if(D+p.x*X.z+p.y*Y.z<=1.){o=vec4(0);return;}}
vec2 q=p/size+.5+anchor;
vec2 lo=(q-vec2(crop.x,crop.z))*size,hi=(vec2(1.-crop.y,1.-crop.w)-q)*size;float a=clamp(min(min(lo.x,lo.y),min(hi.x,hi.y))+.5,0.,1.);
if(radius>0.){vec2 h=size*vec2(1.-crop.x-crop.y,1.-crop.z-crop.w)*.5,v=abs((lo-hi)*.5);float r=radius*min(h.x,h.y);a=clamp(.5-(length(max(v-h+r,0.))+min(max(v.x-h.x+r,v.y-h.y+r),0.)-r),0.,1.);}
if(a<=0.){o=vec4(0);return;}
vec2 m=q;q=mix(q,1.-q,flipxy);vec4 t=texture(tex,clamp(q,0.,1.));
if(sharpen>0.){vec2 e=1./src;vec4 b=(texture(tex,q+vec2(e.x,0))+texture(tex,q-vec2(e.x,0))+texture(tex,q+vec2(0,e.y))+texture(tex,q-vec2(0,e.y)))*.25;t.rgb=clamp(t.rgb+(t.rgb-b.rgb)*sharpen*2.5,0.,t.a);}
vec3 r=t.a>0.?t.rgb/t.a:vec3(0);
r*=exp2(exposure*2.);r.r*=1.+temperature*.25;r.b*=1.-temperature*.25;r.g*=1.-tint*.2;
float l=L(r);r+=shadows*.35*(1.-smoothstep(0.,.55,l))*(l+.08);r+=highlights*.35*smoothstep(.45,1.,l)*(1.1-l*.3)+brightness*.35*(1.-pow(2.*clamp(l,0.,1.)-1.,2.)*.6)+whites*.3*smoothstep(.6,1.,l)+blacks*.25*(1.-smoothstep(0.,.35,l));
r=(r-.5)*(contrast>0.?1.+contrast*1.5:1.+contrast*.8)+.5;r=max(r,0.);l=L(r);
r=mix(vec3(l),r,1.+saturation);float mx=max(r.r,max(r.g,r.b)),mn=min(r.r,min(r.g,r.b));r=mix(vec3(l),r,1.+vibrance*(1.-clamp(mx-mn,0.,1.)));
if(hue!=0.){float h=radians(hue),C=cos(h),S=sin(h);vec3 k=vec3(.57735);r=r*C+cross(k,r)*S+k*dot(k,r)*(1.-C);}
r=clamp(r,0.,1.);r*=1.-vignette*smoothstep(.35,.85,length(m-.5)*1.15);
if(mtype>.5){float d;vec2 v=(m-mk.xy);if(mtype<1.5){vec2 g=abs(v)-mk.zw*.5;d=max(g.x,g.y);}else if(mtype<2.5){d=(length(v/max(mk.zw*.5,vec2(1e-3)))-1.)*min(mk.z,mk.w)*.5;}else d=v.y;float k=1.-smoothstep(-feather-.0005,feather+.0005,d);a*=minv>.5?1.-k:k;}
o=vec4(r*t.a,t.a)*a*opacity;}`;
const BLEND = `#version 300 es
precision highp float;in vec2 uv;out vec4 o;uniform sampler2D ta,tb;uniform int mode;uniform float mixv;
void main(){vec4 b=texture(ta,uv),s=texture(tb,uv);vec3 B=b.a>0.?b.rgb/b.a:vec3(0),S=s.a>0.?s.rgb/s.a:vec3(0),r=S;
if(mode==1)r=B*S;else if(mode==2)r=1.-(1.-B)*(1.-S);else if(mode==3)r=mix(2.*B*S,1.-2.*(1.-B)*(1.-S),step(.5,B));else if(mode==4)r=min(B+S,1.);else if(mode==5)r=min(B,S);else if(mode==6)r=max(B,S);else if(mode==7)r=abs(B-S);else if(mode==8)r=mix(B-(1.-2.*S)*B*(1.-B),B+(2.*S-1.)*(sqrt(B)-B),step(.5,S));else if(mode==9)r=max(B-S,0.);
if(mode==100){o=mix(b,s,mixv);return;}
vec3 c=mix(S,r,b.a);o=vec4(c*s.a+b.rgb*(1.-s.a),s.a+b.a*(1.-s.a));}`;
const SHADOW = `#version 300 es
precision highp float;in vec2 uv;out vec4 o;uniform sampler2D tex;uniform vec2 res;uniform float amount,size;
void main(){vec4 t=texture(tex,uv);vec2 px=res.y/res;float a=0.,d=size*.06;vec2 c=uv-vec2(d*.5,d*.7)*px;for(int i=0;i<40;i++){float r=sqrt((float(i)+.5)/40.),g=float(i)*2.39996;a+=texture(tex,c+vec2(cos(g),sin(g))*r*d*px).a;}a=a/40.*amount;o=vec4(t.rgb,t.a+a*(1.-t.a));}`;
const LUT = `#version 300 es
precision highp float;in vec2 uv;out vec4 o;uniform sampler2D tex,lut;uniform float n,amount;
vec3 at(vec3 c,float z){return texture(lut,vec2((c.r*(n-1.)+.5+z*n)/(n*n),(c.g*(n-1.)+.5)/n)).rgb;}
void main(){vec4 t=texture(tex,uv);vec3 c=t.a>0.?clamp(t.rgb/t.a,0.,1.):vec3(0);float z=c.b*(n-1.),f=floor(z);vec3 r=mix(at(c,f),at(c,min(f+1.,n-1.)),z-f);o=vec4(mix(c,r,amount)*t.a,t.a);}`;
// A baked grade limited to an area of the frame, one colour, or both.
const LAYER = `#version 300 es
precision highp float;in vec2 uv;out vec4 o;uniform sampler2D tex,lut;uniform float n,amount,mtype,feather,minv,keyon,hue,range,soft,minsat;uniform vec4 mk;
vec3 at(vec3 c,float z){return texture(lut,vec2((c.r*(n-1.)+.5+z*n)/(n*n),(c.g*(n-1.)+.5)/n)).rgb;}
void main(){vec4 t=texture(tex,uv);vec3 c=t.a>0.?clamp(t.rgb/t.a,0.,1.):vec3(0);float z=c.b*(n-1.),f=floor(z),w=amount;vec3 r=mix(at(c,f),at(c,min(f+1.,n-1.)),z-f);
if(mtype>.5){float d;vec2 v=uv-mk.xy;if(mtype<1.5){vec2 g=abs(v)-mk.zw*.5;d=max(g.x,g.y);}else if(mtype<2.5){d=(length(v/max(mk.zw*.5,vec2(1e-3)))-1.)*min(mk.z,mk.w)*.5;}else d=v.y;float k=1.-smoothstep(-feather-.0005,feather+.0005,d);w*=minv>.5?1.-k:k;}
if(keyon>.5){float x=max(c.r,max(c.g,c.b)),m=min(c.r,min(c.g,c.b)),d=x-m,h=d<1e-4?0.:x==c.r?mod((c.g-c.b)/d,6.):x==c.g?(c.b-c.r)/d+2.:(c.r-c.g)/d+4.;float a=abs(mod(h*60.-hue+180.,360.)-180.);w*=(1.-smoothstep(range*(1.-soft*.6),range*(1.+soft*.6)+.5,a))*smoothstep(minsat,minsat+.08,d/max(x,1e-3));}
o=vec4(mix(c,r,w)*t.a,t.a);}`;
const MATTE = `#version 300 es
precision highp float;in vec2 uv;out vec4 o;uniform sampler2D tex,by;uniform float luma,inv;void main(){vec4 m=texture(by,uv);float k=luma>.5?dot(m.rgb,vec3(.2126,.7152,.0722)):m.a;o=texture(tex,uv)*(inv>.5?1.-k:k);}`;
// Colour lookup tables, loaded once per file and shared by preview and export.
export const luts = new Map();
// An animated effect setting at a clip time: straight lines between keyframes, held before the first and after the last.
export function keyed(ks, t) { if (t <= ks[0].t) return ks[0].v; for (let i = 1; i < ks.length; i++) if (t <= ks[i].t) { const a = ks[i - 1], b = ks[i], k = b.t - a.t < 1e-6 ? 1 : (t - a.t) / (b.t - a.t); return a.v + (b.v - a.v) * k; } return ks[ks.length - 1].v; }
export function parseCube(text) {
  const n = +/LUT_3D_SIZE\s+(\d+)/.exec(text)?.[1]; if (!n || n > 65) throw new Error('This is not a 3D .cube LUT');
  const lo = (/DOMAIN_MIN\s+(.+)/.exec(text)?.[1] || '0 0 0').trim().split(/\s+/).map(Number), hi = (/DOMAIN_MAX\s+(.+)/.exec(text)?.[1] || '1 1 1').trim().split(/\s+/).map(Number); if (lo.some((x) => x !== 0) || hi.some((x) => x !== 1)) throw new Error('LUTs with a custom input range are not supported');
  const v = text.split(/\r?\n/).filter((l) => /^\s*-?[\d.]/.test(l)).map((l) => l.trim().split(/\s+/).map(Number)); if (v.length !== n ** 3) throw new Error('The LUT file is incomplete');
  const data = new Uint8Array(n * n * n * 4); v.forEach(([r, g, b], i) => { const x = (i % n) + Math.floor(i / (n * n)) * n, y = Math.floor(i / n) % n, k = (y * n * n + x) * 4; data[k] = Math.round(Math.min(1, Math.max(0, r)) * 255); data[k + 1] = Math.round(Math.min(1, Math.max(0, g)) * 255); data[k + 2] = Math.round(Math.min(1, Math.max(0, b)) * 255); data[k + 3] = 255; });
  return { n, data, width: n * n, height: n };
}
export function loadLuts(p) { return Promise.all([...new Set(p.clips.filter((c) => c.lut).map((c) => c.lut.path))].filter((f) => !luts.has(f)).map(async (f) => { luts.set(f, null); try { const r = await fetch('wvs://app/__media?path=' + encodeURIComponent(f)); if (!r.ok) throw new Error('A LUT file is missing: ' + f); luts.set(f, parseCube(await r.text())); } catch (e) { luts.delete(f); throw e; } })); }
const PLAIN = { stretch: [1, 1], anchor: [0, 0], tiltx: 0, tilty: 0, radius: 0 };
const COPY = `#version 300 es
precision highp float;in vec2 uv;out vec4 o;uniform sampler2D tex;void main(){o=texture(tex,uv);}`;
const GRADE = ['brightness', 'whites', 'blacks', 'exposure', 'contrast', 'saturation', 'vibrance', 'temperature', 'tint', 'hue', 'highlights', 'shadows', 'sharpen', 'vignette'];

const MOVING = ['x', 'y', 'scale', 'scaleX', 'scaleY', 'rotation', 'tiltX', 'tiltY'];

export class Engine {
  constructor(canvas, width, height) {
    this.canvas = canvas;
    const gl = (this.gl = canvas.getContext('webgl2', { alpha: false, preserveDrawingBuffer: true, antialias: false, powerPreference: 'high-performance' }));
    if (!gl) throw new Error('This PC does not offer WebGL2 graphics');
    this.programs = new Map(); this.textures = new Map(); this.free = []; this.errors = [];
    this.quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    this.resize(width, height);
  }
  resize(w, h) {
    w = Math.max(2, Math.round(w)); h = Math.max(2, Math.round(h));
    if (this.w === w && this.h === h) return;
    this.w = this.canvas.width = w; this.h = this.canvas.height = h;
    for (const f of this.free) { this.gl.deleteTexture(f.tex); this.gl.deleteFramebuffer(f.fb); }
    this.free = []; for (const t of this.textures.values()) t.key = null;
  }
  program(name, fs) {
    let p = this.programs.get(name); if (p) return p;
    const gl = this.gl, id = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`Shader ${name}: ${gl.getShaderInfoLog(s)}`); gl.attachShader(id, s); }
    gl.bindAttribLocation(id, 0, 'q'); gl.linkProgram(id);
    if (!gl.getProgramParameter(id, gl.LINK_STATUS)) throw new Error(`Shader ${name}: ${gl.getProgramInfoLog(id)}`);
    p = { id, loc: new Map() }; this.programs.set(name, p); return p;
  }
  newTexture() { const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; }
  take() {
    const f = this.free.pop(); if (f) return f;
    const gl = this.gl, tex = this.newTexture(), fb = gl.createFramebuffer();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, this.w, this.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { tex, fb };
  }
  give(f) { if (f) this.free.push(f); }
  // Runs a shader into `to` (or the screen). Numbers become floats, arrays vectors, {tex} samplers, {int} ints.
  pass(name, fs, uniforms, to) {
    const gl = this.gl, p = this.program(name, fs); let unit = 0;
    gl.useProgram(p.id); gl.bindFramebuffer(gl.FRAMEBUFFER, to ? to.fb : null); gl.viewport(0, 0, to?.w || this.w, to?.h || this.h);
    for (const [k, v] of Object.entries({ flip: to ? 0 : 1, ...uniforms })) {
      if (!p.loc.has(k)) p.loc.set(k, gl.getUniformLocation(p.id, k));
      const l = p.loc.get(k); if (!l) continue;
      if (typeof v === 'number') gl.uniform1f(l, v); else if (Array.isArray(v)) gl[`uniform${v.length}f`](l, ...v); else if (v.int != null) gl.uniform1i(l, v.int);
      else { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, v.tex); gl.uniform1i(l, unit++); }
    }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  clear(f, c = [0, 0, 0, 0]) { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, f.fb); gl.clearColor(...c); gl.clear(gl.COLOR_BUFFER_BIT); }
  // Uploads a source picture. `key` skips the upload when nothing changed.
  upload(id, src, key) {
    const gl = this.gl; let t = this.textures.get(id);
    if (!t) this.textures.set(id, (t = { tex: this.newTexture(), key: null }));
    t.used = true;
    if (key != null && t.key === key) return t;
    if (src.nv12) { this.fromNv12(t, src); t.key = key; return t; }
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t.tex);
    if (src.float) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, src.width, src.height, 0, gl.RGBA, gl.FLOAT, src.float);
    else if (src.data) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, src.width, src.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, src.data);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src.image);
    t.key = key; return t;
  }
  target(w, h) { const gl = this.gl, tex = this.newTexture(), fb = gl.createFramebuffer(); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); return { tex, fb, w, h }; }
  fromNv12(t, { nv12, width: w, height: h }) {
    const gl = this.gl; if (t.w !== w || t.h !== h) { gl.deleteTexture(t.tex); if (t.fb) gl.deleteFramebuffer(t.fb); Object.assign(t, this.target(w, h)); t.ya ||= this.newTexture(); t.ca ||= this.newTexture(); }
    gl.activeTexture(gl.TEXTURE0); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.bindTexture(gl.TEXTURE_2D, t.ya); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, w, h, 0, gl.RED, gl.UNSIGNED_BYTE, nv12.subarray(0, w * h)); gl.bindTexture(gl.TEXTURE_2D, t.ca); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, w / 2, h / 2, 0, gl.RG, gl.UNSIGNED_BYTE, nv12.subarray(w * h)); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    this.pass('fromnv12', FROM_NV12, { ya: { tex: t.ya }, ca: { tex: t.ca }, size: [w, h] }, t);
  }
  // Starts copying a finished frame off the graphics card as NV12. Calling the returned function waits for the bytes.
  nv12(p, t, source) {
    const gl = this.gl, f = this.compose(p, t, source), out = (this.packed ||= this.target(this.w / 4, this.h * 1.5)), size = this.w * this.h * 1.5; this.pass('tonv12', TO_NV12, { tex: f, res: [this.w, this.h] }, out); this.give(f);
    const b = (this.pbo ||= []).pop() || gl.createBuffer(); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, b); gl.bufferData(gl.PIXEL_PACK_BUFFER, size, gl.STREAM_READ); gl.bindFramebuffer(gl.FRAMEBUFFER, out.fb); gl.readPixels(0, 0, out.w, out.h, gl.RGBA, gl.UNSIGNED_BYTE, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); const s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush();
    return async (into) => { for (;;) { const r = gl.clientWaitSync(s, 0, 0); if (r === gl.WAIT_FAILED || gl.isContextLost()) throw new Error('The graphics card stopped answering'); if (r !== gl.TIMEOUT_EXPIRED) break; await new Promise((k) => setTimeout(k)); } gl.deleteSync(s); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, b); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, into); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); this.pbo.push(b); return into; };
  }
  // Uploads a baked grade, baking again only when its settings changed.
  baked(id, grade, props, off) { const key = JSON.stringify([grade, props, off]), t = this.textures.get(id); return t?.key === key ? t : this.upload(id, bake(gradeFn(grade, props, off)), key); }
  effects(c, f, time) {
    const table = !this.flat && !c.off?.includes('lut') && c.lut && luts.get(c.lut.path);
    if (table) { const to = this.take(); this.pass('lut', LUT, { tex: f, lut: this.upload('lut:' + c.lut.path, table, 'lut'), n: table.n, amount: c.lut.amount }, to); this.give(f); f = to; }
    if (!this.flat && hasGrade(c.grade, c.off)) { const to = this.take(); this.pass('lut', LUT, { tex: f, lut: this.baked(`grade:${c.id}`, c.grade, null, c.off), n: 33, amount: 1 }, to); this.give(f); f = to; }
    if (!this.flat) for (const l of c.layers || []) {
      if (!l.enabled) continue; const to = this.take(), m = l.mask, k = l.key;
      this.pass('layer', LAYER, { tex: f, lut: this.baked(`grade:${c.id}:${l.id}`, l.grade, l.props), n: 33, amount: l.strength, mtype: ['none', 'rect', 'ellipse', 'linear'].indexOf(m.type), mk: [m.x, m.y, m.w, m.h], feather: m.feather, minv: +m.invert, keyon: +k.on, hue: k.hue, range: k.range, soft: k.soft, minsat: k.minSat }, to); this.give(f); f = to;
    }
    for (const e of c.effects) {
      const d = effectById.get(e.type); if (!d || e.enabled === false) continue;
      const to = this.take(), u = { tex: f, res: [this.w, this.h], time };
      for (const k of d.params) { const ks = e.keys?.[k.key]; u['u_' + k.key] = ks?.length ? keyed(ks, time) : e.params[k.key] ?? k.def; }
      this.pass('fx:' + d.id, effectShader(d), u, to); this.give(f); f = to;
    }
    return f;
  }
  layer(p, c, t, source) {
    const lt = t - c.start; let tex, nest, sw = this.w, sh = this.h;
    if (c.type === 'compound') { const q = insideOf(p, c); tex = nest = this.compose(q, Math.max(0, Math.min(c.in + lt * c.speed, c.inner.duration - 1e-3)), source, true); }
    else if (c.type === 'text' || c.type === 'shape') {
      const s = c.text, still = c.type === 'shape' || (lt > s.animDuration && lt < c.duration - s.animDuration && !['wave', 'karaoke'].includes(s.animIn));
      const key = still ? JSON.stringify(c.text || c.shape) + c.duration : `${lt}`, old = this.textures.get(c.id);
      if (!old || old.key !== key) { this.pad ||= new OffscreenCanvas(this.w, this.h); if (this.pad.width !== this.w || this.pad.height !== this.h) { this.pad.width = this.w; this.pad.height = this.h; } const ctx = (this.padCtx ||= this.pad.getContext('2d')); (c.type === 'text' ? drawText : drawShape)(ctx, this.w, this.h, c, lt); }
      tex = this.upload(c.id, { image: this.pad }, key);
    } else {
      const m = p.media.find((x) => x.id === c.mediaId), src = m && source(c, m, c.in + lt * c.speed);
      // A frame that is not ready yet (for example while the player seeks) keeps the clip's last picture instead of going black.
      if (!src) { const old = this.textures.get(c.id) || this.textures.get(this.lastOf?.get(c.mediaId)); if (!old?.w) return null; old.used = true; sw = old.w; sh = old.h; tex = old; }
      else { sw = src.width; sh = src.height; tex = this.upload(src.id || c.id, src, src.key); tex.w = sw; tex.h = sh; (this.lastOf ||= new Map()).set(c.mediaId, src.id || c.id); }
    }
    let at = lt; const v = (k) => valueAt(c, k, at), fade = Math.min(1, c.fadeIn ? lt / c.fadeIn : 1, c.fadeOut ? (c.duration - lt) / c.fadeOut : 1), m = c.mask, rad = (k) => (v(k) * Math.PI) / 180; let f = this.take();
    const place = () => { const u = { tex, stretch: [v('scaleX'), v('scaleY')], anchor: [v('anchorX'), v('anchorY')], tiltx: rad('tiltX'), tilty: rad('tiltY'), radius: v('radius'), res: [this.w, this.h], src: [sw, sh], pos: [v('x'), v('y')], flipxy: [+c.flipH, +c.flipV], scale: v('scale'), rot: (v('rotation') * Math.PI) / 180, opacity: v('opacity') * Math.max(0, fade), crop: [v('cropL'), v('cropR'), v('cropT'), v('cropB')], mk: [m.x, m.y, m.w, m.h], mtype: ['none', 'rect', 'ellipse', 'linear'].indexOf(m.type), feather: m.feather, minv: +m.invert };
      for (const k of GRADE) u[k] = this.flat ? 0 : v(k); return u; };
    this.pass('place', PLACE, place(), f);
    // Motion blur: the average of the clip's positions while the shutter is open.
    if (c.motionBlur && MOVING.some((k) => c.keyframes[k]?.length > 1)) { const n = 12, open = c.motionBlur * 1.5 / p.fps, same = JSON.stringify(MOVING.map(v)); at = Math.max(0, lt - open); if (JSON.stringify(MOVING.map(v)) !== same) for (let i = 1; i < n; i++) { at = Math.max(0, lt - (open * i) / (n - 1)); const g = this.take(), to = this.take(); this.pass('place', PLACE, place(), g); this.pass('blend', BLEND, { ta: f, tb: g, mode: { int: 100 }, mixv: 1 / (i + 1) }, to); this.give(f); this.give(g); f = to; } at = lt; }
    this.give(nest); const out = this.effects(c, f, lt), dark = v('shadow'); if (!dark) return out;
    const g = this.take(); this.pass('shadow', SHADOW, { tex: out, res: [this.w, this.h], amount: dark, size: v('shadowSize') }, g); this.give(out); return g;
  }
  // source(clip, media, seconds) returns {image|data, width, height, key} or null when not ready.
  compose(p, t, source, clear) {
    const n = parseInt(p.background.slice(1), 16); let acc = this.take();
    if (clear) this.clear(acc); else this.clear(acc, [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, 1]);
    const now = (id) => { const c = p.clips.find((x) => x.trackId === id && !x.disabled && x.start <= t + 1e-6 && endOf(x) > t + 1e-6); return bare(c); };
    const bare = (c) => (c && p.tracks.find((k) => k.id === c.trackId)?.effectsOff ? { ...c, effects: [], grade: null, layers: null, lut: null } : c);
    // Inside a transition a title rests: its own entrance or exit would hide it at the same moment.
    const leaving = (c) => ({ ...c, fadeOut: 0, ...(c.text && { text: { ...c.text, animOut: 'none' } }) }), coming = (c) => ({ ...c, ...(t < c.start && { fadeIn: 0 }), ...(c.text && !['karaoke', 'wave'].includes(c.text.animIn) && { text: { ...c.text, animIn: 'none' } }) });
    const shown = p.tracks.filter((k) => k.type === 'video' && !k.hidden).map((k) => now(k.id)), stencils = new Set(shown.filter((c) => c?.matte).map((c) => c.matte.trackId));
    for (const tr of p.tracks) {
      if (tr.type !== 'video' || tr.hidden || stencils.has(tr.id)) continue;
      const c = now(tr.id); if (!c) continue;
      const out = this.take();
      if (c.type === 'adjust') {
        let f = this.take(); const v = (k) => valueAt(c, k, t - c.start), u = { ...PLAIN, tex: acc, res: [this.w, this.h], src: [this.w, this.h], pos: [0, 0], flipxy: [0, 0], scale: 1, rot: 0, opacity: 1, crop: [0, 0, 0, 0], mk: [0, 0, 1, 1], mtype: 0, feather: 0, minv: 0 };
        for (const k of GRADE) u[k] = this.flat ? 0 : v(k);
        this.pass('place', PLACE, u, f); f = this.effects(c, f, t - c.start);
        this.pass('blend', BLEND, { ta: acc, tb: f, mode: { int: 100 }, mixv: v('opacity') }, out); this.give(f); this.give(acc); acc = out; continue;
      }
      const q = transitionAt(p, c, t), tr2 = q && transitionById.get(q.type); let f;
      if (!tr2) f = this.layer(p, c, t, source);
      else {
        const empty = () => { const e = this.take(); this.clear(e); return e; };
        const a = (q.from && this.layer(p, leaving(bare(q.from)), t, source)) || empty(), b = (q.to && this.layer(p, coming(bare(q.to)), t, source)) || empty(); f = this.take();
        this.pass('tr:' + tr2.id, transitionShader(tr2), transitionUniforms(a, b, Math.min(1, Math.max(0, q.k)), [this.w, this.h], t), f); this.give(a); this.give(b);
      }
      if (f && c.matte) { const s = now(c.matte.trackId), by = (s && s.type !== 'adjust' && this.layer(p, s, t, source)) || this.take(), to = this.take(); if (!s || s.type === 'adjust') this.clear(by); this.pass('matte', MATTE, { tex: f, by, luma: +(c.matte.mode === 'luma'), inv: +c.matte.invert }, to); this.give(f); this.give(by); f = to; }
      if (!f) { this.give(out); continue; }
      this.pass('blend', BLEND, { ta: acc, tb: f, mode: { int: Math.max(0, c.off?.includes('compositing') ? 0 : BLENDS.indexOf(c.blend)) }, mixv: 1 }, out); this.give(f); this.give(acc); acc = out;
    }
    return acc;
  }
  render(p, t, source) { const f = this.compose(p, t, source); this.pass('copy', COPY, { tex: f }, null); this.give(f); }
  pixels(p, t, source, into) { const gl = this.gl, f = this.compose(p, t, source); gl.bindFramebuffer(gl.FRAMEBUFFER, f.fb); gl.readPixels(0, 0, this.w, this.h, gl.RGBA, gl.UNSIGNED_BYTE, into); this.give(f); return into; }
  // Frees pictures of clips that are gone.
  sweep(keep) { for (const [id, t] of this.textures) if (!keep.has(id.startsWith('grade:') ? id.split(':')[1] : id) && !id.startsWith('lut:')) { for (const x of [t.tex, t.ya, t.ca]) if (x) this.gl.deleteTexture(x); if (t.fb) this.gl.deleteFramebuffer(t.fb); this.textures.delete(id); } }
  destroy() { this.gl.getExtension('WEBGL_lose_context')?.loseContext(); }
}
