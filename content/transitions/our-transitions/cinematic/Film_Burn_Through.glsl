// Author: VideoScrive
// License: MIT
// Category: Cinematic
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1.,0.)),f.x),mix(h(i+vec2(0.,1.)),h(i+vec2(1.,1.)),f.x),f.y);}
vec4 transition(vec2 uv){vec2 q=uv*vec2(ratio,1.);float f=n(q*3.)*.55+n(q*7.+4.)*.3+n(q*17.+9.)*.15;float d=length(q-vec2(ratio*.62,.45))*.45;float e=progress*1.75-.12-(f*.6+d);vec4 a=getFromColor(uv),b=getToColor(uv);vec4 c=mix(a,b,smoothstep(.06,.12,e));float hot=smoothstep(-.16,.03,e)*(1.-smoothstep(.05,.16,e));float dark=smoothstep(-.3,-.06,e)*(1.-smoothstep(-.02,.06,e));c.rgb*=1.-dark*.65*(1.-hot);c.rgb+=mix(vec3(1.,.25,.02),vec3(1.,.92,.6),smoothstep(-.02,.07,e))*hot*1.25;return c;}
