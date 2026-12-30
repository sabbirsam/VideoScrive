// Author: VideoScrive
// License: MIT
// Category: 80s Retro
vec4 transition(vec2 uv){vec2 g=vec2(12.*ratio,12.);vec2 q=floor(uv*g),f=fract(uv*g);float d=(q.x/g.x+q.y/g.y)*.5;float k=clamp(progress*1.6-d*.6,0.,1.);float open=smoothstep(.35,.75,k);vec2 e=abs(f-.5);float box=step(max(e.x,e.y),open*.5+.001);vec4 c=mix(getFromColor(uv),getToColor(uv),box*step(.001,open));float line=smoothstep(.42,.5,max(e.x,e.y))*sin(clamp(k,0.,1.)*3.14159265);c.rgb+=mix(vec3(1.,.1,.7),vec3(.1,.85,1.),uv.y)*line*1.3;return c;}
