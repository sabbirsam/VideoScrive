// Author: VideoScrive
// License: MIT
// Category: 80s Retro
float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
vec4 transition(vec2 uv){float k=sin(progress*3.14159265),t=floor(progress*24.);float roll=fract(uv.y+k*progress*2.5);float ln=floor(uv.y*180.);float j=(h(vec2(ln,t))-.5)*.12*k+sin(uv.y*30.+progress*40.)*.02*k;vec2 p=clamp(vec2(uv.x+j,mix(uv.y,roll,step(.02,k))),0.,1.);vec2 o=vec2(.02*k,0.);vec4 a=vec4(getFromColor(clamp(p+o,0.,1.)).r,getFromColor(p).g,getFromColor(clamp(p-o,0.,1.)).b,1.),b=vec4(getToColor(clamp(p+o,0.,1.)).r,getToColor(p).g,getToColor(clamp(p-o,0.,1.)).b,1.);vec4 c=mix(a,b,step(h(vec2(floor(uv.y*14.),3.))*.5+.25,progress));c.rgb+=step(.93,h(vec2(floor(uv.x*160.),ln)+t))*k*.7;c.rgb*=1.-.15*k*step(.5,fract(uv.y*180.));return c;}
