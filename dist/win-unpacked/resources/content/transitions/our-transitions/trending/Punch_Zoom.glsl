// Author: VideoScrive
// License: MIT
// Category: Trending
vec4 transition(vec2 uv){float a=step(.5,progress);float t=a<.5?progress*2.:(1.-progress)*2.;t=t*t*t;float z=a<.5?1.-.65*t:1.+.55*t;vec3 s=vec3(0.);for(int i=0;i<24;i++){float k=float(i)/23.;vec2 q=(uv-.5)*(z-k*.22*t);vec2 o=(uv-.5)*.03*t;vec2 p=clamp(q+.5,0.,1.);s+=a<.5?vec3(getFromColor(clamp(p+o,0.,1.)).r,getFromColor(p).g,getFromColor(clamp(p-o,0.,1.)).b):vec3(getToColor(clamp(p+o,0.,1.)).r,getToColor(p).g,getToColor(clamp(p-o,0.,1.)).b);}return vec4(s/24.+.12*t,1.);}
