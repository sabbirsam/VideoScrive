// Author: VideoScrive
// License: MIT
// Category: Beauty
vec4 transition(vec2 uv){float k=sin(progress*3.14159265);vec3 g=vec3(0.);for(int i=0;i<32;i++){float f=float(i)+.5,a=f*2.39996;vec2 q=clamp(uv+vec2(cos(a)/ratio,sin(a))*sqrt(f/32.)*.05*k,0.,1.);g+=mix(getFromColor(q).rgb,getToColor(q).rgb,smoothstep(.25,.75,progress));}g/=32.;return vec4(1.-(1.-g)*(1.-g*.7*k)+vec3(.08,.05,.04)*k,1.);}
