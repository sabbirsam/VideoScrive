// Author: VideoScrive
// License: MIT
// Category: Cinematic
vec4 transition(vec2 uv){float k=pow(sin(progress*3.14159265),2.);vec2 z=(uv-.5)*(1.-.08*k)+.5;vec3 c=mix(getFromColor(z).rgb,getToColor(z).rgb,smoothstep(.42,.58,progress));float s=0.;for(int i=0;i<40;i++){float d=(float(i)+.5)/40.*2.-1.;vec2 q=vec2(clamp(z.x+d*.35,0.,1.),z.y);vec3 v=mix(getFromColor(q).rgb,getToColor(q).rgb,step(.5,progress));s+=smoothstep(.45,1.,dot(v,vec3(.21,.72,.07)))*exp(-abs(d)*2.);}s/=14.;float y=abs(uv.y-.5);c+=vec3(.35,.6,1.)*(s*k*1.6+exp(-y*mix(60.,5.,k))*k*.9)+vec3(.9,.95,1.)*pow(k,5.)*.55;return vec4(c,1.);}
