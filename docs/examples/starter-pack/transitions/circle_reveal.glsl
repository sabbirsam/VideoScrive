// Author: VideoScrive
// License: MIT
// Tags: shape, circle
uniform float softness; // = 0.08
vec4 transition(vec2 uv) {
  vec2 p = (uv - 0.5) * vec2(ratio, 1.0);
  float r = progress * length(vec2(ratio, 1.0)) * 0.55;
  float m = smoothstep(r, r - softness, length(p));
  return mix(getFromColor(uv), getToColor(uv), m);
}
