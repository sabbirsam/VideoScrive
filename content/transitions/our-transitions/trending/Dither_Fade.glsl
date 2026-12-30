// Author: VideoScrive
// License: MIT
// Category: Trending
float b2(vec2 a){a=floor(a);return fract(a.x*.5+a.y*a.y*.75);}
vec4 transition(vec2 uv){float k=sin(progress*3.14159265);vec2 g=vec2(120.*ratio,120.);vec2 i=floor(uv*g);float d=b2(i*.25)*.0625+b2(i*.5)*.25+b2(i);vec2 p=mix(uv,(i+.5)/g,step(.12,k));return mix(getFromColor(p),getToColor(p),step(d*.98+.01,progress));}
