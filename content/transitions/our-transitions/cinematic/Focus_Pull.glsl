// Author: VideoScrive
// License: MIT
// Category: Cinematic
vec4 transition(vec2 uv){float k=sin(progress*3.14159265);k=k*k*(3.-2.*k);float m=smoothstep(.4,.6,progress);vec3 s=vec3(0.);float w=0.;for(int i=0;i<64;i++){float f=float(i)+.5,a=f*2.39996;vec2 q=clamp((uv-.5)*(1.-.04*k)+.5+vec2(cos(a)/ratio,sin(a))*sqrt(f/64.)*.055*k,0.,1.);vec3 c=mix(getFromColor(q).rgb,getToColor(q).rgb,m);float g=1.+5.*pow(dot(c,vec3(.33)),4.)*k;s+=c*g;w+=g;}return vec4(s/w,1.);}
