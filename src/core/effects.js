// Original effect and transition shaders. Each effect defines `vec4 fx(vec2 uv)`,
// each transition `vec4 tr(vec2 uv)`. uv (0,0) is the top-left of the frame.
// Parameters are [key, label, min, max, default] and become uniforms named u_<key>.
const E = (id, name, cat, params, glsl) => ({ id, name, cat, params: params.map(([key, label, min, max, def]) => ({ key, label, min, max, def })), glsl });
const amt = (d = 0.5) => ['amount', 'Amount', 0, 1, d];
const spd = (d = 1) => ['speed', 'Speed', 0, 5, d];

export const EFFECTS = [
  // Blur and focus
  E('blur', 'Soft Blur', 'Blur', [['radius', 'Radius', 0, 40, 10]], `vec4 fx(vec2 uv){vec4 s=vec4(0);float w=0.;for(int i=0;i<48;i++){float f=float(i)+.5;float r=sqrt(f/48.);float a=f*2.39996;float g=exp(-r*r*2.);s+=T(uv+vec2(cos(a),sin(a))*r*u_radius*S/res)*g;w+=g;}return s/w;}`),
  E('motion_blur', 'Directional Blur', 'Blur', [['radius', 'Length', 0, 120, 40], ['angle', 'Angle', 0, 360, 0]], `vec4 fx(vec2 uv){vec4 s=vec4(0);float a=radians(u_angle);for(int i=0;i<32;i++)s+=T(uv+vec2(cos(a),sin(a))*(float(i)/31.-.5)*u_radius*S/res);return s/32.;}`),
  E('zoom_blur', 'Zoom Blur', 'Blur', [amt(.3), ['cx', 'Center X', 0, 1, .5], ['cy', 'Center Y', 0, 1, .5]], `vec4 fx(vec2 uv){vec2 c=vec2(u_cx,u_cy);vec4 s=vec4(0);for(int i=0;i<32;i++)s+=T(mix(uv,c,float(i)/31.*u_amount*.5));return s/32.;}`),
  E('spin_blur', 'Spin Blur', 'Blur', [amt(.3)], `vec4 fx(vec2 uv){vec2 q=(uv-.5)*vec2(asp,1.);vec4 s=vec4(0);for(int i=0;i<32;i++){vec2 r=R((float(i)/31.-.5)*u_amount)*q;s+=T(r/vec2(asp,1.)+.5);}return s/32.;}`),
  E('tilt_shift', 'Miniature Focus', 'Blur', [['radius', 'Blur', 0, 30, 12], ['pos', 'Focus Y', 0, 1, .5], ['size', 'Focus Size', .02, .6, .18]], `vec4 fx(vec2 uv){float k=smoothstep(u_size,u_size+.25,abs(uv.y-u_pos));vec4 s=vec4(0);for(int i=0;i<32;i++){float f=float(i)+.5;float a=f*2.39996;s+=T(uv+vec2(cos(a),sin(a))*sqrt(f/32.)*u_radius*k*S/res);}return s/32.;}`),
  E('region_blur', 'Blur Region', 'Blur', [['x', 'X', 0, 1, .35], ['y', 'Y', 0, 1, .35], ['w', 'Width', 0, 1, .3], ['h', 'Height', 0, 1, .3], ['radius', 'Blur', 0, 60, 30]], `vec4 fx(vec2 uv){vec2 a=vec2(u_x,u_y),b=a+vec2(u_w,u_h);if(any(lessThan(uv,a))||any(greaterThan(uv,b)))return T(uv);vec4 s=vec4(0);for(int i=0;i<64;i++){float f=float(i)+.5;float t=f*2.39996;s+=T(clamp(uv+vec2(cos(t),sin(t))*sqrt(f/64.)*u_radius*S/res,0.,1.));}return s/64.;}`),
  E('region_mosaic', 'Mosaic Region', 'Blur', [['x', 'X', 0, 1, .35], ['y', 'Y', 0, 1, .35], ['w', 'Width', 0, 1, .3], ['h', 'Height', 0, 1, .3], ['size', 'Block Size', 4, 100, 30]], `vec4 fx(vec2 uv){vec2 a=vec2(u_x,u_y),b=a+vec2(u_w,u_h);if(any(lessThan(uv,a))||any(greaterThan(uv,b)))return T(uv);vec2 g=u_size*S/res;return T(clamp((floor(uv/g)+.5)*g,0.,1.));}`),
  E('spotlight', 'Spotlight Region', 'Blur', [['x', 'X', 0, 1, .3], ['y', 'Y', 0, 1, .3], ['w', 'Width', 0, 1, .4], ['h', 'Height', 0, 1, .4], ['dim', 'Dim', 0, 1, .65]], `vec4 fx(vec2 uv){vec2 c=vec2(u_x+u_w*.5,u_y+u_h*.5);vec2 d=(uv-c)/max(vec2(u_w,u_h)*.5,vec2(.001));float k=smoothstep(.9,1.15,length(d));vec4 t=T(uv);t.rgb*=1.-k*u_dim;return t;}`),
  // Light
  E('glow', 'Glow', 'Light', [amt(.6), ['threshold', 'Threshold', 0, 1, .5], ['radius', 'Radius', 1, 60, 24]], `vec4 fx(vec2 uv){vec4 b=T(uv);vec3 s=vec3(0);for(int i=0;i<48;i++){float f=float(i)+.5;float a=f*2.39996;vec3 c=T(uv+vec2(cos(a),sin(a))*sqrt(f/48.)*u_radius*S/res).rgb;s+=c*smoothstep(u_threshold,1.,L(c));}b.rgb+=s/48.*u_amount*2.5;return b;}`),
  E('dream', 'Dreamy Haze', 'Light', [amt(.5)], `vec4 fx(vec2 uv){vec4 b=T(uv);vec3 s=vec3(0);for(int i=0;i<40;i++){float f=float(i)+.5;float a=f*2.39996;s+=T(uv+vec2(cos(a),sin(a))*sqrt(f/40.)*30.*S/res).rgb;}s/=40.;vec3 k=1.-(1.-b.rgb)*(1.-s*.8);b.rgb=mix(b.rgb,k,u_amount);return b;}`),
  E('light_leak', 'Light Leak', 'Light', [amt(.6), spd(1)], `vec4 fx(vec2 uv){vec4 b=T(uv);float t=time*u_speed*.4;float m=smoothstep(.75,0.,distance(uv,vec2(.5+.6*sin(t),.2+.3*cos(t*1.3))))+.6*smoothstep(.6,0.,distance(uv,vec2(1.1-.3*sin(t*.7),.8)));vec3 c=mix(vec3(1.,.35,.1),vec3(1.,.75,.3),N(uv*2.+t));b.rgb+=c*m*u_amount*b.a;return b;}`),
  E('sun_rays', 'Light Rays', 'Light', [amt(.5), ['cx', 'Source X', 0, 1, .5], ['cy', 'Source Y', 0, 1, 0]], `vec4 fx(vec2 uv){vec4 b=T(uv);vec2 c=vec2(u_cx,u_cy),d=(c-uv)/32.;vec3 s=vec3(0);float w=1.;vec2 p=uv;for(int i=0;i<32;i++){p+=d*.9;vec3 q=T(p).rgb;s+=q*smoothstep(.55,1.,L(q))*w;w*=.95;}b.rgb+=s/32.*u_amount*4.;return b;}`),
  E('strobe', 'Strobe', 'Light', [amt(.8), ['rate', 'Flashes/s', .5, 3, 2]], `vec4 fx(vec2 uv){vec4 b=T(uv);b.rgb+=step(.5,fract(time*u_rate))*u_amount*.6*b.a;return b;}`),
  E('bokeh', 'Floating Bokeh', 'Light', [amt(.6), spd(1)], `vec4 fx(vec2 uv){vec4 b=T(uv);vec2 q=uv*vec2(asp,1.);vec3 s=vec3(0);for(int i=0;i<18;i++){float f=float(i);vec2 c=vec2(H(vec2(f,1.))*asp,fract(H(vec2(f,2.))-time*u_speed*.05*(.5+H(vec2(f,3.)))));float r=.03+.07*H(vec2(f,4.));s+=smoothstep(r,r*.75,distance(q,c))*mix(vec3(1.,.8,.5),vec3(.5,.7,1.),H(vec2(f,5.)))*(.15+.15*sin(time+f));}b.rgb+=s*u_amount*b.a;return b;}`),
  E('neon_edges', 'Neon Edges', 'Light', [amt(.8), ['hue', 'Hue', 0, 1, .55]], `vec4 fx(vec2 uv){vec2 e=1.5*S/res;float gx=L(T(uv+vec2(e.x,0)).rgb)-L(T(uv-vec2(e.x,0)).rgb),gy=L(T(uv+vec2(0,e.y)).rgb)-L(T(uv-vec2(0,e.y)).rgb);float g=smoothstep(.05,.4,length(vec2(gx,gy)));vec4 b=T(uv);vec3 c=.5+.5*cos(6.283*(u_hue+uv.y*.3+vec3(0,.33,.67)));b.rgb=mix(b.rgb,b.rgb*.15+c*g*1.6,u_amount);return b;}`),
  // Glitch and retro
  E('rgb_split', 'RGB Split', 'Glitch', [['shift', 'Shift', 0, 60, 12], ['angle', 'Angle', 0, 360, 0]], `vec4 fx(vec2 uv){float a=radians(u_angle);vec2 d=vec2(cos(a),sin(a))*u_shift*S/res;vec4 b=T(uv);return vec4(T(uv+d).r,b.g,T(uv-d).b,b.a);}`),
  E('glitch', 'Digital Glitch', 'Glitch', [amt(.5), spd(1)], `vec4 fx(vec2 uv){float t=floor(time*12.*u_speed);float l=floor(uv.y*24.);float on=step(1.-u_amount*.5,H(vec2(l,t)));float d=(H(vec2(l,t+7.))-.5)*.2*on*u_amount;vec4 b=T(uv+vec2(d,0));b.r=T(uv+vec2(d+.012*u_amount*on+.003,0)).r;b.b=T(uv+vec2(d-.012*u_amount*on-.003,0)).b;return b;}`),
  E('block_glitch', 'Block Glitch', 'Glitch', [amt(.5), spd(1)], `vec4 fx(vec2 uv){float t=floor(time*8.*u_speed);vec2 g=floor(uv*vec2(12.,8.));float on=step(1.-u_amount*.35,H(g+t));vec2 d=(vec2(H(g+t+3.),H(g+t+9.))-.5)*.25*on;return T(fract(uv+d));}`),
  E('vhs', 'Worn Tape', 'Glitch', [amt(.6)], `vec4 fx(vec2 uv){float w=(N(vec2(uv.y*60.,time*8.))-.5)*.008*u_amount;float band=smoothstep(.03,0.,abs(fract(uv.y+time*.13)-.5));vec2 p=uv+vec2(w+band*.02*u_amount,0);vec4 b=T(p);b.r=T(p+vec2(.004*u_amount,0)).r;b.b=T(p-vec2(.005*u_amount,0)).b;b.rgb+=(H(uv*res+time)-.5)*.16*u_amount*b.a;b.rgb*=1.-.12*u_amount*step(.5,fract(uv.y*res.y/4./S));return b;}`),
  E('crt', 'Old Monitor', 'Glitch', [amt(.6)], `vec4 fx(vec2 uv){vec2 c=uv-.5;vec2 p=uv+c*dot(c,c)*.35*u_amount;vec4 b=T(p);float s=.5+.5*sin(p.y*res.y/S*2.);b.rgb*=mix(1.,.65+.45*s,u_amount);b.rgb*=1.-dot(c,c)*u_amount;return b;}`),
  E('film_grain', 'Film Grain', 'Glitch', [amt(.4)], `vec4 fx(vec2 uv){vec4 b=T(uv);float g=H(floor(uv*res/S)+fract(time)*91.)-.5;b.rgb+=g*u_amount*.45*b.a;return b;}`),
  E('old_film', 'Silent Film', 'Glitch', [amt(.8)], `vec4 fx(vec2 uv){float t=floor(time*16.);vec2 p=uv+vec2(0,(H(vec2(t,1.))-.5)*.008*u_amount);vec4 b=T(p);vec3 s=L(b.rgb)*vec3(1.1,.95,.72);s*=.88+.14*H(vec2(t,2.));s-=smoothstep(.0015,0.,abs(uv.x-H(vec2(t,3.))))*.5*b.a*step(.5,H(vec2(t,4.)));s+=(H(uv*res+t)-.5)*.14*b.a;b.rgb=mix(b.rgb,s,u_amount);return b;}`),
  E('scanlines', 'Scanlines', 'Glitch', [amt(.4), ['size', 'Line Size', 1, 12, 3]], `vec4 fx(vec2 uv){vec4 b=T(uv);b.rgb*=1.-u_amount*step(.5,fract(uv.y*res.y/(u_size*2.*S)));return b;}`),
  // Distort
  E('pixelate', 'Pixelate', 'Distort', [['size', 'Block Size', 2, 120, 18]], `vec4 fx(vec2 uv){vec2 g=u_size*S/res;return T((floor(uv/g)+.5)*g);}`),
  E('hexagons', 'Honeycomb', 'Distort', [['size', 'Cell Size', 4, 120, 26]], `vec4 fx(vec2 uv){vec2 p=uv*res/(u_size*S);vec2 r=vec2(1.,1.732),h=r*.5;vec2 a=mod(p,r)-h,b=mod(p-h,r)-h;vec2 g=dot(a,a)<dot(b,b)?a:b;return T((p-g)*u_size*S/res);}`),
  E('wave', 'Wave', 'Distort', [amt(.3), ['freq', 'Frequency', 1, 40, 10], spd(1)], `vec4 fx(vec2 uv){return T(uv+vec2(sin(uv.y*u_freq+time*u_speed*3.),cos(uv.x*u_freq+time*u_speed*3.))*.05*u_amount);}`),
  E('ripple', 'Water Ripple', 'Distort', [amt(.4), spd(1)], `vec4 fx(vec2 uv){vec2 d=(uv-.5)*vec2(asp,1.);float l=length(d);return T(uv+d/max(l,.001)*sin(l*50.-time*u_speed*8.)*.02*u_amount);}`),
  E('swirl', 'Swirl', 'Distort', [['angle', 'Twist', -6, 6, 2], ['radius', 'Radius', .05, 1, .5]], `vec4 fx(vec2 uv){vec2 q=(uv-.5)*vec2(asp,1.);float k=max(0.,1.-length(q)/u_radius);q=R(u_angle*k*k)*q;return T(q/vec2(asp,1.)+.5);}`),
  E('bulge', 'Lens Bulge', 'Distort', [['strength', 'Strength', -1, 1, .5], ['radius', 'Radius', .05, 1, .5]], `vec4 fx(vec2 uv){vec2 q=(uv-.5)*vec2(asp,1.);float l=length(q)/u_radius;if(l<1.)q*=mix(1.,mix(1.-u_strength*.7,1.,l*l),1.);return T(q/vec2(asp,1.)+.5);}`),
  E('fisheye', 'Fisheye', 'Distort', [amt(.5)], `vec4 fx(vec2 uv){vec2 c=uv-.5;return T(.5+c*(1.+u_amount*2.*(dot(c,c)-.25)));}`),
  E('mirror', 'Mirror', 'Distort', [['vertical', 'Vertical', 0, 1, 0]], `vec4 fx(vec2 uv){if(u_vertical>.5)uv.y=uv.y>.5?1.-uv.y:uv.y;else uv.x=uv.x>.5?1.-uv.x:uv.x;return T(uv);}`),
  E('kaleido', 'Kaleidoscope', 'Distort', [['segments', 'Segments', 2, 16, 6], spd(.3)], `vec4 fx(vec2 uv){vec2 q=(uv-.5)*vec2(asp,1.);float a=atan(q.y,q.x)+time*u_speed,s=6.2832/floor(u_segments);a=abs(mod(a,s)-s*.5);vec2 p=vec2(cos(a),sin(a))*length(q);return texture(tex,abs(fract((p/vec2(asp,1.)+.5)*.5)*2.-1.));}`),
  E('tile', 'Tile Grid', 'Distort', [['count', 'Tiles', 1, 8, 2]], `vec4 fx(vec2 uv){return T(fract(uv*floor(u_count)));}`),
  E('shake', 'Camera Shake', 'Motion', [amt(.4), spd(1)], `vec4 fx(vec2 uv){float t=time*u_speed*9.;vec2 d=(vec2(N(vec2(t,1.)),N(vec2(t,9.)))-.5)*.07*u_amount;vec2 q=R((N(vec2(t,5.))-.5)*.05*u_amount)*((uv-.5)*vec2(asp,1.));return T((q/vec2(asp,1.))/(1.+.09*u_amount)+.5+d*.8);}`),
  E('pulse', 'Beat Pulse', 'Motion', [amt(.4), ['bpm', 'BPM', 40, 200, 120]], `vec4 fx(vec2 uv){float k=exp(-fract(time*u_bpm/60.)*5.);return T((uv-.5)/(1.+k*u_amount*.25)+.5);}`),
  E('slow_zoom', 'Slow Zoom', 'Motion', [amt(.3), ['length', 'Seconds', 1, 30, 8]], `vec4 fx(vec2 uv){return T((uv-.5)/(1.+u_amount*clamp(time/u_length,0.,1.))+.5);}`),
  E('sway', 'Sway', 'Motion', [amt(.3), spd(1)], `vec4 fx(vec2 uv){vec2 q=R(sin(time*u_speed*2.)*.12*u_amount)*((uv-.5)*vec2(asp,1.));return T(q/vec2(asp,1.)/(1.+.2*u_amount)+.5);}`),
  E('echo_zoom', 'Echo Layers', 'Motion', [amt(.4)], `vec4 fx(vec2 uv){vec4 s=T(uv);for(int i=1;i<5;i++){float f=float(i);s=max(s,T((uv-.5)/(1.+f*.1*u_amount)+.5)*(1.-f*.2));}return s;}`),
  // Stylize
  E('cartoon', 'Cartoon', 'Stylize', [['levels', 'Levels', 2, 12, 5], ['edge', 'Outline', 0, 1, .7]], `vec4 fx(vec2 uv){vec2 e=1.5*S/res;vec4 b=T(uv);float gx=L(T(uv+vec2(e.x,0)).rgb)-L(T(uv-vec2(e.x,0)).rgb),gy=L(T(uv+vec2(0,e.y)).rgb)-L(T(uv-vec2(0,e.y)).rgb);b.rgb=floor(b.rgb*u_levels+.5)/u_levels;b.rgb*=1.-u_edge*smoothstep(.1,.35,length(vec2(gx,gy)));return b;}`),
  E('sketch', 'Pencil Sketch', 'Stylize', [amt(1)], `vec4 fx(vec2 uv){vec2 e=1.2*S/res;vec4 b=T(uv);float gx=L(T(uv+vec2(e.x,0)).rgb)-L(T(uv-vec2(e.x,0)).rgb),gy=L(T(uv+vec2(0,e.y)).rgb)-L(T(uv-vec2(0,e.y)).rgb);float g=1.-clamp(length(vec2(gx,gy))*5.,0.,1.);g*=.92+.08*H(floor(uv*res/S));b.rgb=mix(b.rgb,vec3(g)*b.a,u_amount);return b;}`),
  E('oil', 'Oil Paint', 'Stylize', [['radius', 'Brush', 1, 12, 5]], `vec4 fx(vec2 uv){vec4 best=T(uv);float bv=9.;for(int k=0;k<8;k++){float a=float(k)*.7854;vec4 m=vec4(0);vec3 q=vec3(0);for(int i=1;i<5;i++){vec4 c=T(uv+vec2(cos(a+float(i%2)*.4),sin(a+float(i%2)*.4))*float(i)*.25*u_radius*S/res);m+=c;q+=c.rgb*c.rgb;}m/=4.;q=q/4.-m.rgb*m.rgb;float v=q.r+q.g+q.b;if(v<bv){bv=v;best=m;}}return best;}`),
  E('halftone', 'Halftone Dots', 'Stylize', [['size', 'Dot Size', 3, 40, 9], amt(1)], `vec4 fx(vec2 uv){vec2 p=R(.4)*(uv*res/(u_size*S));vec4 b=T(uv);float r=sqrt(1.-L(b.rgb))*.72;float d=smoothstep(r-.08,r+.08,length(fract(p)-.5));b.rgb=mix(b.rgb,vec3(d)*b.a,u_amount);return b;}`),
  E('posterize', 'Posterize', 'Stylize', [['levels', 'Levels', 2, 16, 4]], `vec4 fx(vec2 uv){vec4 b=T(uv);b.rgb=floor(b.rgb*u_levels+.5)/u_levels;return b;}`),
  E('emboss', 'Emboss', 'Stylize', [amt(1)], `vec4 fx(vec2 uv){vec2 e=1.5*S/res;vec4 b=T(uv);float g=L(T(uv-e).rgb)-L(T(uv+e).rgb);b.rgb=mix(b.rgb,vec3(.5+g*2.)*b.a,u_amount);return b;}`),
  E('stained', 'Stained Glass', 'Stylize', [['size', 'Cell Size', 8, 120, 40]], `vec4 fx(vec2 uv){vec2 p=uv*res/(u_size*S),g=floor(p);float d1=9.,d2=9.;vec2 c=p;for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){vec2 q=g+vec2(x,y);vec2 s=q+vec2(H(q),H(q+7.));float d=distance(p,s);if(d<d1){d2=d1;d1=d;c=s;}else if(d<d2)d2=d;}vec4 b=T(clamp(c*u_size*S/res,0.,1.));b.rgb*=smoothstep(.02,.1,d2-d1);return b;}`),
  E('ascii', 'Matrix Blocks', 'Stylize', [['size', 'Cell Size', 6, 40, 12]], `vec4 fx(vec2 uv){vec2 g=u_size*S/res;vec2 c=(floor(uv/g)+.5)*g;vec4 b=T(c);vec2 f=floor(fract(uv/g)*5.);float on=step(H(f+floor(uv/g)*3.+floor(time*4.)),L(b.rgb)*1.1);b.rgb=vec3(.15,1.,.4)*on*(.3+L(b.rgb))*b.a;return b;}`),
  // Colour
  E('mono', 'Monochrome', 'Color', [amt(1)], `vec4 fx(vec2 uv){vec4 b=T(uv);b.rgb=mix(b.rgb,vec3(L(b.rgb)),u_amount);return b;}`),
  E('sepia', 'Sepia', 'Color', [amt(.8)], `vec4 fx(vec2 uv){vec4 b=T(uv);b.rgb=mix(b.rgb,L(b.rgb)*vec3(1.18,.96,.7),u_amount);return b;}`),
  E('invert', 'Negative', 'Color', [amt(1)], `vec4 fx(vec2 uv){vec4 b=T(uv);b.rgb=mix(b.rgb,b.a-b.rgb,u_amount);return b;}`),
  E('duotone', 'Duotone', 'Color', [['hue1', 'Shadow Hue', 0, 1, .7], ['hue2', 'Highlight Hue', 0, 1, .1], amt(1)], `vec4 fx(vec2 uv){vec4 b=T(uv);vec3 a=.5+.5*cos(6.283*(u_hue1+vec3(0,.67,.33))),c=.5+.5*cos(6.283*(u_hue2+vec3(0,.67,.33)));b.rgb=mix(b.rgb,mix(a*.35,.35+c*.75,L(b.rgb))*b.a,u_amount);return b;}`),
  E('thermal', 'Heat Camera', 'Color', [amt(1)], `vec4 fx(vec2 uv){vec4 b=T(uv);float l=L(b.rgb);vec3 c=clamp(vec3(l*2.2-.4,sin(l*3.1416)*.9-.1*l,cos(l*3.4)*.8),0.,1.);b.rgb=mix(b.rgb,c*b.a,u_amount);return b;}`),
  E('rainbow', 'Rainbow Shift', 'Color', [amt(.5), spd(1)], `vec4 fx(vec2 uv){vec4 b=T(uv);vec3 c=.5+.5*cos(6.283*(uv.x+uv.y*.5+time*u_speed*.2+vec3(0,.33,.67)));b.rgb=mix(b.rgb,b.rgb*.5+c*L(b.rgb)*.9,u_amount);return b;}`),
  E('color_pop', 'Keep One Color', 'Color', [['hue', 'Hue', 0, 1, 0], ['range', 'Range', .01, .5, .08]], `vec4 fx(vec2 uv){vec4 b=T(uv);float mx=max(b.r,max(b.g,b.b)),mn=min(b.r,min(b.g,b.b)),d=mx-mn+1e-5;float h=mx==b.r?(b.g-b.b)/d:mx==b.g?2.+(b.b-b.r)/d:4.+(b.r-b.g)/d;h=fract(h/6.);float q=abs(h-u_hue);q=min(q,1.-q);float k=(1.-smoothstep(u_range,u_range*1.5,q))*smoothstep(.08,.2,d);b.rgb=mix(vec3(L(b.rgb)),b.rgb,k);return b;}`),
  E('color_mask', 'Color Range Adjust', 'Color', [['hue', 'Pick Hue', 0, 1, 0.33], ['range', 'Range', .01, .5, .1], ['shift', 'Hue Shift', -.5, .5, 0], ['sat', 'Saturation', -1, 1, .3], ['light', 'Lightness', -1, 1, 0]], `vec4 fx(vec2 uv){vec4 b=T(uv);float mx=max(b.r,max(b.g,b.b)),mn=min(b.r,min(b.g,b.b)),d=mx-mn+1e-5;float h=mx==b.r?(b.g-b.b)/d:mx==b.g?2.+(b.b-b.r)/d:4.+(b.r-b.g)/d;h=fract(h/6.);float q=abs(h-u_hue);q=min(q,1.-q);float k=(1.-smoothstep(u_range,u_range*1.6,q))*smoothstep(.05,.15,d);float s=clamp(d/max(mx,1e-4)*(1.+u_sat),0.,1.),v=clamp(mx*(1.+u_light),0.,1.);vec3 c=v*mix(vec3(1),clamp(abs(fract(h+u_shift+vec3(0,.6667,.3333))*6.-3.)-1.,0.,1.),s);b.rgb=mix(b.rgb,c,k);return b;}`),
  E('reframe_360', '360 Reframe', 'Distort', [['yaw', 'Look Left/Right', -180, 180, 0], ['pitch', 'Look Up/Down', -90, 90, 0], ['roll', 'Roll', -180, 180, 0], ['fov', 'View Angle', 30, 140, 90]], `vec4 fx(vec2 uv){vec2 q=R(radians(u_roll))*((uv-.5)*2.*vec2(asp,1.)*tan(radians(u_fov)*.5)/asp);vec3 d=normalize(vec3(q,1.));float p=radians(u_pitch);d.yz=vec2(cos(p)*d.y-sin(p)*d.z,sin(p)*d.y+cos(p)*d.z);float lon=atan(d.x,d.z)+radians(u_yaw);return texture(tex,vec2(fract(lon/6.28318+.5),.5+asin(clamp(d.y,-1.,1.))/3.14159*min(1.,asp*.5)));}`),
  // Keying and frames
  E('chroma_key', 'Chroma Key', 'Keying', [['r', 'Key R', 0, 1, 0], ['g', 'Key G', 0, 1, 1], ['b', 'Key B', 0, 1, 0], ['similarity', 'Similarity', 0, 1, .35], ['smooth', 'Smoothness', .001, .5, .08], ['spill', 'Spill Removal', 0, 1, .5]], `vec2 cc(vec3 c){return vec2(-.169*c.r-.331*c.g+.5*c.b,.5*c.r-.419*c.g-.081*c.b);}vec4 fx(vec2 uv){vec4 b=T(uv);vec3 k=vec3(u_r,u_g,u_b);float d=distance(cc(b.rgb),cc(k));float m=smoothstep(u_similarity,u_similarity+u_smooth,d*1.6);if(u_g>u_r&&u_g>u_b)b.g=mix(b.g,min(b.g,max(b.r,b.b)),u_spill);else if(u_b>u_r&&u_b>u_g)b.b=mix(b.b,min(b.b,max(b.r,b.g)),u_spill);return b*m;}`),
  E('luma_key', 'Luma Key', 'Keying', [['threshold', 'Threshold', 0, 1, .2], ['smooth', 'Smoothness', .001, .5, .1], ['invert', 'Key Out Bright', 0, 1, 0]], `vec4 fx(vec2 uv){vec4 b=T(uv);float m=smoothstep(u_threshold,u_threshold+u_smooth,L(b.rgb));return b*(u_invert>.5?1.-m:m);}`),
  E('letterbox', 'Cinema Bars', 'Frame', [['ratio', 'Ratio', 1, 3, 2.39]], `vec4 fx(vec2 uv){float h=min(1.,asp/u_ratio);return abs(uv.y-.5)>h*.5?vec4(0,0,0,1):T(uv);}`),
  E('round_frame', 'Rounded Frame', 'Frame', [['inset', 'Inset', 0, .3, .04], ['radius', 'Corner', 0, .5, .06]], `vec4 fx(vec2 uv){vec2 q=abs((uv-.5)*vec2(asp,1.))-vec2(asp,1.)*.5+u_inset+u_radius;float d=length(max(q,0.))+min(max(q.x,q.y),0.)-u_radius;return T(uv)*smoothstep(.002,-.002,d);}`),
  E('color_fill', 'Color Background', 'Frame', [['r', 'Red', 0, 1, 1], ['g', 'Green', 0, 1, 1], ['b', 'Blue', 0, 1, 1]], `vec4 fx(vec2 uv){vec4 t=T(uv);return vec4(t.rgb+vec3(u_r,u_g,u_b)*(1.-t.a),1);}`),
  E('relight', 'Relight', 'Light', [['x', 'Light X', 0, 1, .3], ['y', 'Light Y', 0, 1, .3], ['size', 'Size', .05, 1.5, .5], ['strength', 'Strength', 0, 2, .8], ['warmth', 'Warmth', -1, 1, .2], ['ambient', 'Dim the rest', 0, 1, .2]], `vec4 fx(vec2 uv){vec4 t=T(uv);vec2 d=(uv-vec2(u_x,u_y))*vec2(res.x/res.y,1.);float l=exp(-dot(d,d)/(u_size*u_size*.5));vec3 k=vec3(1.+u_warmth*.3,1.,1.-u_warmth*.3);vec3 c=t.a>0.?t.rgb/t.a:vec3(0);c=c*(1.-u_ambient*(1.-l))*(1.+k*l*u_strength*.9);c=c/(1.+max(c-.85,0.)*.7);return vec4(clamp(c,0.,1.)*t.a,t.a);}`),
  E('retouch', 'Skin Retouch', 'Beauty', [['smooth', 'Smooth', 0, 1, .5], ['bright', 'Brighten', 0, 1, .2], ['even', 'Even tone', 0, 1, .3]], `float K(vec3 c){float y=dot(c,vec3(.299,.587,.114)),cb=(c.b-y)*.564+.5,cr=(c.r-y)*.713+.5;vec2 d=(vec2(cb,cr)-vec2(.42,.59))/vec2(.07,.075);return exp(-dot(d,d))*smoothstep(.08,.25,y);}vec4 fx(vec2 uv){vec4 t=T(uv);vec3 c=t.rgb;float k=K(c);if(k<.02)return t;vec3 s=vec3(0);float w=0.;for(int i=0;i<40;i++){float f=float(i)+.5,r=sqrt(f/40.),a=f*2.39996;vec3 q=T(uv+vec2(cos(a),sin(a))*r*14.*S/res).rgb;vec3 e=q-c;float g=exp(-dot(e,e)*90.);s+=q*g;w+=g;}s/=max(w,.001);vec3 o=mix(c,s,u_smooth*k);float y=dot(o,vec3(.299,.587,.114));o=mix(o,vec3(y)*vec3(1.16,.96,.86),u_even*k*.45);o+=o*(1.-o)*u_bright*k*.6;return vec4(clamp(o,0.,1.),t.a);}`),
  E('blur_fill', 'Blurred Background', 'Frame', [['radius', 'Blur', 5, 80, 40], ['zoom', 'Zoom', 1, 4, 2]], `vec4 fx(vec2 uv){vec4 f=T(uv);vec4 s=vec4(0);for(int i=0;i<48;i++){float g=float(i)+.5;float a=g*2.39996;s+=T(clamp((uv-.5)/u_zoom+.5+vec2(cos(a),sin(a))*sqrt(g/48.)*u_radius*S/res,0.,1.));}s/=48.;s.rgb*=.75;return f+s*(1.-f.a);}`),
  // Weather and particles
  E('snow', 'Snowfall', 'Particles', [amt(.6), spd(1)], `vec4 fx(vec2 uv){vec4 b=T(uv);float s=0.;for(int i=1;i<6;i++){float f=float(i);vec2 p=uv*vec2(asp,1.)*(4.+f*3.);p.y-=time*u_speed*(1.+f*.3);p.x+=sin(time*.5+f)*.5;vec2 g=floor(p);vec2 c=vec2(H(g+f),H(g+f*3.))*.6+.2;s+=smoothstep(.12,.02,distance(fract(p),c))*step(.45,H(g+f*7.))/(1.+f*.2);}b.rgb+=s*u_amount*b.a;return b;}`),
  E('rain', 'Rain', 'Particles', [amt(.5), spd(1)], `vec4 fx(vec2 uv){vec4 b=T(uv);float s=0.;for(int i=1;i<4;i++){float f=float(i);vec2 p=uv*vec2(asp*(30.+f*20.),2.+f);p.x+=uv.y*4.;p.y-=time*u_speed*(8.+f*3.);vec2 g=floor(p);s+=step(.93,H(g+f))*smoothstep(.3,0.,abs(fract(p.x)-.5))*fract(p.y);}b.rgb=b.rgb*(1.-.2*u_amount)+s*.5*u_amount*b.a;return b;}`),
  E('confetti', 'Confetti', 'Particles', [amt(.8), spd(1)], `vec4 fx(vec2 uv){vec4 b=T(uv);for(int i=1;i<5;i++){float f=float(i);vec2 p=uv*vec2(asp,1.)*(7.+f*2.);p.y-=time*u_speed*(1.5+f*.4);vec2 g=floor(p);vec2 q=R(time*3.*H(g+f)+f)*(fract(p)-.5);if(H(g+f*5.)>.72&&abs(q.x)<.13&&abs(q.y)<.06){vec3 c=.55+.45*cos(6.283*(H(g+f*2.)+vec3(0,.33,.67)));b.rgb=mix(b.rgb,c*b.a,u_amount);}}return b;}`),
  E('fog', 'Drifting Fog', 'Particles', [amt(.5), spd(1)], `vec4 fx(vec2 uv){vec4 b=T(uv);vec2 p=uv*vec2(asp,1.)*2.5+vec2(time*u_speed*.15,0);float f=N(p)*.5+N(p*2.1)*.3+N(p*4.3)*.2;b.rgb=mix(b.rgb,vec3(.82,.86,.9)*b.a,f*u_amount*(.4+.6*uv.y));return b;}`),
  E('embers', 'Rising Embers', 'Particles', [amt(.8), spd(1)], `vec4 fx(vec2 uv){vec4 b=T(uv);for(int i=1;i<5;i++){float f=float(i);vec2 p=uv*vec2(asp,1.)*(5.+f*3.);p.y+=time*u_speed*(1.+f*.4);p.x+=sin(time+p.y*.7+f)*.3;vec2 g=floor(p);float k=smoothstep(.09,0.,distance(fract(p),vec2(.3+.4*H(g),.5)))*step(.7,H(g+f*3.))*(.5+.5*sin(time*6.+H(g)*20.));b.rgb+=vec3(1.,.45,.1)*k*u_amount*1.6*b.a;}return b;}`),
];

const X = (id, name, glsl) => ({ id, name, glsl });
export const TRANSITIONS = [
  X('dissolve', 'Dissolve', `vec4 tr(vec2 uv){return mix(A(uv),B(uv),p);}`),
  X('fade_black', 'Dip to Black', `vec4 tr(vec2 uv){vec4 k=vec4(0,0,0,1);return p<.5?mix(A(uv),k,p*2.):mix(k,B(uv),p*2.-1.);}`),
  X('fade_white', 'Dip to White', `vec4 tr(vec2 uv){vec4 k=vec4(1);return p<.5?mix(A(uv),k,p*2.):mix(k,B(uv),p*2.-1.);}`),
  X('wipe_left', 'Wipe Left', `vec4 tr(vec2 uv){return mix(A(uv),B(uv),smoothstep(-.01,.01,uv.x-1.+p*1.02));}`),
  X('wipe_right', 'Wipe Right', `vec4 tr(vec2 uv){return mix(A(uv),B(uv),smoothstep(-.01,.01,p*1.02-uv.x));}`),
  X('wipe_up', 'Wipe Up', `vec4 tr(vec2 uv){return mix(A(uv),B(uv),smoothstep(-.01,.01,uv.y-1.+p*1.02));}`),
  X('wipe_down', 'Wipe Down', `vec4 tr(vec2 uv){return mix(A(uv),B(uv),smoothstep(-.01,.01,p*1.02-uv.y));}`),
  X('wipe_diagonal', 'Diagonal Wipe', `vec4 tr(vec2 uv){return mix(A(uv),B(uv),smoothstep(-.03,.03,p*1.06-.03-(uv.x+uv.y)*.5));}`),
  X('push_left', 'Push Left', `vec4 tr(vec2 uv){float x=uv.x+e;return x<1.?A(vec2(x,uv.y)):B(vec2(x-1.,uv.y));}`),
  X('push_right', 'Push Right', `vec4 tr(vec2 uv){float x=uv.x-e;return x>0.?A(vec2(x,uv.y)):B(vec2(x+1.,uv.y));}`),
  X('push_up', 'Push Up', `vec4 tr(vec2 uv){float y=uv.y+e;return y<1.?A(vec2(uv.x,y)):B(vec2(uv.x,y-1.));}`),
  X('push_down', 'Push Down', `vec4 tr(vec2 uv){float y=uv.y-e;return y>0.?A(vec2(uv.x,y)):B(vec2(uv.x,y+1.));}`),
  X('slide_over', 'Slide Over', `vec4 tr(vec2 uv){float x=uv.x-(1.-e);vec4 a=A(uv);a.rgb*=1.-.4*e;return x>0.?B(vec2(x,uv.y)):a;}`),
  X('reveal', 'Pull Away', `vec4 tr(vec2 uv){float x=uv.x+e;return x<1.?A(vec2(x,uv.y)):B(uv);}`),
  X('circle_open', 'Circle Open', `vec4 tr(vec2 uv){float d=length((uv-.5)*vec2(asp,1.))/length(vec2(asp,1.)*.5);return mix(A(uv),B(uv),smoothstep(-.02,.02,p*1.04-.02-d));}`),
  X('circle_close', 'Circle Close', `vec4 tr(vec2 uv){float d=length((uv-.5)*vec2(asp,1.))/length(vec2(asp,1.)*.5);return mix(A(uv),B(uv),smoothstep(-.02,.02,d-1.02+p*1.04));}`),
  X('diamond', 'Diamond', `vec4 tr(vec2 uv){float d=abs(uv.x-.5)+abs(uv.y-.5);return mix(A(uv),B(uv),smoothstep(-.02,.02,p*1.04-.02-d));}`),
  X('clock', 'Clock Sweep', `vec4 tr(vec2 uv){vec2 q=(uv-.5)*vec2(asp,1.);float a=fract(atan(q.x,-q.y)/6.28318);return a<p?B(uv):A(uv);}`),
  X('doors', 'Opening Doors', `vec4 tr(vec2 uv){float d=abs(uv.x-.5);if(d<e*.5)return B(uv);return A(vec2(uv.x<.5?uv.x+e*.5:uv.x-e*.5,uv.y));}`),
  X('blinds', 'Blinds', `vec4 tr(vec2 uv){return fract(uv.y*10.)<p?B(uv):A(uv);}`),
  X('stripes', 'Offset Strips', `vec4 tr(vec2 uv){float i=floor(uv.x*10.);float k=clamp(p*2.-i*.1,0.,1.);k=k*k*(3.-2.*k);float y=uv.y+k*(mod(i,2.)<.5?1.:-1.);return (y>=0.&&y<=1.&&k<1.)?A(vec2(uv.x,y)):B(uv);}`),
  X('checker', 'Checkerboard', `vec4 tr(vec2 uv){vec2 g=floor(uv*vec2(10.*asp,10.));float o=mod(g.x+g.y,2.)*.5;return fract(uv.x*10.*asp)<clamp(p*1.5-o,0.,1.)?B(uv):A(uv);}`),
  X('random_blocks', 'Random Blocks', `vec4 tr(vec2 uv){return H(floor(uv*vec2(16.*asp,16.)))<p?B(uv):A(uv);}`),
  X('zoom_in', 'Zoom Through', `vec4 tr(vec2 uv){vec2 c=uv-.5;return mix(A(c/(1.+e*3.)+.5),B(c/(.4+.6*e)+.5),smoothstep(.35,.75,p));}`),
  X('zoom_out', 'Zoom Out', `vec4 tr(vec2 uv){vec2 c=uv-.5;float s=max(1.-e,.001);vec2 q=c/s+.5;return (q.x>=0.&&q.x<=1.&&q.y>=0.&&q.y<=1.)?A(q):B(uv);}`),
  X('spin', 'Spin Zoom', `vec4 tr(vec2 uv){vec2 q=(uv-.5)*vec2(asp,1.);float k=p<.5?p*2.:2.-p*2.;q=R((p<.5?1.:-1.)*k*k*3.)*q*(1.+k*.6);vec2 r=abs(fract((q/vec2(asp,1.)+.5)*.5)*2.-1.);r=q/vec2(asp,1.)+.5;return p<.5?A(clamp(r,0.,1.)):B(clamp(r,0.,1.));}`),
  X('whip', 'Whip Pan', `vec4 tr(vec2 uv){float b=sin(p*3.1416)*.25;vec4 s=vec4(0);for(int i=0;i<16;i++){float x=uv.x+e+(float(i)/15.-.5)*b;s+=x<1.?A(vec2(max(x,0.),uv.y)):B(vec2(min(x-1.,1.),uv.y));}return s/16.;}`),
  X('blur_mix', 'Blur Through', `vec4 tr(vec2 uv){float r=sin(p*3.1416)*.06;vec4 s=vec4(0);for(int i=0;i<24;i++){float f=float(i)+.5,a=f*2.39996;vec2 q=clamp(uv+vec2(cos(a)/asp,sin(a))*sqrt(f/24.)*r,0.,1.);s+=mix(A(q),B(q),smoothstep(.3,.7,p));}return s/24.;}`),
  X('pixel_mix', 'Pixel Morph', `vec4 tr(vec2 uv){float n=mix(400.,14.,sin(p*3.1416));vec2 g=vec2(n*asp,n);vec2 q=(floor(uv*g)+.5)/g;return mix(A(q),B(q),smoothstep(.4,.6,p));}`),
  X('glitch_cut', 'Glitch Cut', `vec4 tr(vec2 uv){float k=sin(p*3.1416);float l=floor(uv.y*20.);float d=(H(vec2(l,floor(p*14.)))-.5)*.4*k;vec2 q=vec2(fract(uv.x+d),uv.y);vec4 c=H(vec2(l,floor(p*9.)+3.))<p?B(q):A(q);vec2 s=vec2(.02*k,0);c.r=(p<.5?A(q+s):B(q+s)).r;return c;}`),
  X('ripple_mix', 'Ripple Morph', `vec4 tr(vec2 uv){vec2 d=uv-.5;float l=length(d);vec2 q=clamp(uv+d/max(l,.001)*sin(l*40.-p*20.)*.03*sin(p*3.1416),0.,1.);return mix(A(q),B(q),p);}`),
  X('burn', 'Burn Through', `vec4 tr(vec2 uv){float n=N(uv*vec2(asp,1.)*5.)*.6+N(uv*vec2(asp,1.)*14.)*.4;float d=n-(p*1.3-.15);vec4 c=d<0.?B(uv):A(uv);float k=smoothstep(.09,0.,abs(d))*step(.001,p)*step(p,.999);c.rgb+=vec3(1.3,.5,.1)*k*c.a;return c;}`),
  X('ink', 'Ink Spread', `vec4 tr(vec2 uv){vec2 q=(uv-.5)*vec2(asp,1.);float d=length(q)*.75+N(uv*6.)*.35-.12;return mix(A(uv),B(uv),smoothstep(-.06,.06,p*1.35-.06-d));}`),
  X('flash', 'Camera Flash', `vec4 tr(vec2 uv){vec4 c=p<.4?A(uv):B(uv);float k=p<.4?smoothstep(.1,.4,p):1.-smoothstep(.4,1.,p);c.rgb+=k*c.a;return c;}`),
  X('luma_melt', 'Luma Melt', `vec4 tr(vec2 uv){vec4 a=A(uv);return mix(a,B(uv),smoothstep(-.15,.15,p*1.3-.15-L(a.rgb)));}`),
  X('flip', 'Card Flip', `vec4 tr(vec2 uv){float c=max(abs(cos(p*3.1416)),.001);float x=(uv.x-.5)/c+.5;if(x<0.||x>1.)return vec4(0,0,0,1);vec4 k=p<.5?A(vec2(x,uv.y)):B(vec2(x,uv.y));k.rgb*=.5+.5*c;return k;}`),
];

const HEAD = `#version 300 es
precision highp float;in vec2 uv;out vec4 o;uniform vec2 res;uniform float time;
#define asp (res.x/res.y)
#define S (res.y/1080.)
float H(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float N(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(H(i),H(i+vec2(1,0)),f.x),mix(H(i+vec2(0,1)),H(i+vec2(1,1)),f.x),f.y);}
float L(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
mat2 R(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
`;
const BOX = (n, t) => `vec4 ${n}(vec2 q){return(q.x<0.||q.x>1.||q.y<0.||q.y>1.)?vec4(0):texture(${t},q);}\n`;
export const effectShader = (e) => HEAD + 'uniform sampler2D tex;\n' + e.params.map((k) => `uniform float u_${k.key};\n`).join('') + BOX('T', 'tex') + e.glsl + '\nvoid main(){o=fx(uv);o.a=clamp(o.a,0.,1.);o.rgb=clamp(o.rgb,0.,1.)*step(.0001,o.a);}';
export const transitionShader = (t) => HEAD + 'uniform sampler2D ta,tb;uniform float p;\n#define e (p*p*(3.-2.*p))\n' + BOX('A', 'ta') + BOX('B', 'tb') + t.glsl + '\nvoid main(){o=clamp(tr(uv),0.,1.);}';

export const effectById = new Map(EFFECTS.map((e) => [e.id, e]));
export const transitionById = new Map(TRANSITIONS.map((t) => [t.id, t]));

// One-click colour looks: values for the colour properties of a clip.
export const LOOKS = {
  none: {}, crisp: { contrast: 0.12, sharpen: 0.35, vibrance: 0.15 }, warm_sun: { temperature: 0.3, exposure: 0.08, vibrance: 0.2 },
  cool_steel: { temperature: -0.3, contrast: 0.15, saturation: -0.15 }, teal_amber: { temperature: 0.12, tint: -0.08, contrast: 0.18, vibrance: 0.3, shadows: -0.1 },
  faded_print: { contrast: -0.2, shadows: 0.25, saturation: -0.2, temperature: 0.08 }, night: { exposure: -0.3, temperature: -0.35, contrast: 0.15 },
  golden_hour: { temperature: 0.45, tint: 0.06, exposure: 0.05, highlights: -0.15 }, bleach: { saturation: -0.5, contrast: 0.35 },
  candy: { saturation: 0.35, exposure: 0.1, tint: 0.12 }, forest: { tint: -0.2, vibrance: 0.25, shadows: -0.1 }, noir: { saturation: -1, contrast: 0.4, vignette: 0.45 },
  soft_portrait: { contrast: -0.08, highlights: -0.15, shadows: 0.12, temperature: 0.1 }, punchy: { contrast: 0.28, saturation: 0.22, sharpen: 0.2 },
  dusk: { temperature: -0.12, tint: 0.2, exposure: -0.1, vibrance: 0.2 }, matte: { shadows: 0.2, contrast: -0.12, vignette: 0.15 },
};
