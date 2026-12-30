// Author: VideoScrive
// License: MIT
// Category: Trending
vec4 transition(vec2 uv){float n=9.,i=floor(uv.x*n),f=fract(uv.x*n)-.5;float k=clamp(progress*1.7-i/n*.7,0.,1.);k=k*k*(3.-2.*k);float b=sin(k*3.14159265);float dir=mod(i,2.)*2.-1.;vec2 p=vec2(uv.x+f*b*.12,uv.y);float y=p.y+dir*k;vec4 c=(y>=0.&&y<=1.)?getFromColor(clamp(vec2(p.x,y),0.,1.)):getToColor(clamp(vec2(p.x,y-dir),0.,1.));c.rgb+=b*(.22*smoothstep(.15,0.,abs(f+.28))-.18*smoothstep(.3,.5,abs(f)));return c;}
