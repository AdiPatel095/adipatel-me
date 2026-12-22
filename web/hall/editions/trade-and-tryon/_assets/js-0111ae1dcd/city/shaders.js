export const cityVertex = `#version 300 es
layout(location=0) in vec3 p;
layout(location=1) in vec4 n;
uniform mat4 view, light;
uniform vec4 place;
out vec3 at;
out vec3 lit;
flat out vec3 normal;
flat out int material;
void main() {
  at = p * place.w + place.xyz;
  normal = n.xyz;
  material = int(n.w + .5);
  lit = (light * vec4(at + n.xyz * .9, 1.)).xyz * .5 + .5;
  gl_Position = view * vec4(at, 1.);
}`;
export const cityFragment = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DShadow;
in vec3 at;
in vec3 lit;
flat in vec3 normal;
flat in int material;
uniform vec3 ink[64];
uniform vec3 sun, sky;
uniform float texel, veil;
uniform sampler2DShadow shade;
out vec4 color;

float integral(float x, float w) { return floor(x) * w + min(fract(x), w); }
float band(float x, float w) {
  float f = max(fwidth(x), 1e-4);
  return (integral(x + f * .5, w) - integral(x - f * .5, w)) / f;
}

float sunlight() {
  if (sun.y <= 0. || dot(normal, sun) <= .01) return 0.;
  if (any(greaterThan(abs(lit.xy - .5), vec2(.499))) || at.z > 6900.) return 1.;
  float sum = 0.;
  for (int i = 0; i < 4; i++) {
    vec2 d = vec2(float(i & 1) - .5, float(i >> 1) - .5) * texel;
    sum += texture(shade, vec3(lit.xy + d, lit.z - .0004));
  }
  return smoothstep(.25, .75, sum * .25);
}

void main() {
  float day = sunlight();
  int m = material * 4;
  float full = material == 11 ? 1. : .86 + .14 * smoothstep(.1, .5, dot(normal, sun));
  vec3 c = mix(ink[m + 1], ink[m], day * full);
  if (material == 11) {
    c = mix(c, sky, abs(normal.z) < .5 ? .5 + .2 * veil : veil);
  } else if (normal.y > .5 && material >= 4 && material <= 9) {
    c = mix(c, vec3(1.), .06 + .18 * day);
  }
  if (abs(normal.y) < .5 && material >= 4 && material <= 9) {
    float s = dot(at.xz, vec2(normal.z, -normal.x)), y = at.y, w;
    if (material == 6) w = band(y / 8., .16);
    else if (material == 7) w = band(s / 6., .12);
    else if (material == 8) w = band(s / 5.2, .5) * band(y / 7.8, .564);
    else if (material == 5) w = band(s / 6., .46) * band(y / 8., .6);
    else if (material == 9) w = band(s / 7., .42) * band(y / 8., .5);
    else w = band(s / 9., .4) * band((y + 1.) / 7.2, .417);
    c = mix(c, mix(ink[m + 3], ink[m + 2], day), w);
  }
  color = vec4(c, 1.);
}`;
export const depthVertex = `#version 300 es
layout(location=0) in vec3 p;
uniform mat4 light;
uniform vec4 place;
void main() { gl_Position = light * vec4(p * place.w + place.xyz, 1.); }`;
export const depthFragment = `#version 300 es
precision mediump float;
void main() {}`;
export const treeVertex = `#version 300 es
layout(location=0) in vec2 corner;
layout(location=1) in vec4 tree;
uniform mat4 view, light;
uniform vec3 right, up;
out vec2 disc;
out vec3 lit;
void main() {
  disc = corner * 1.06;
  vec3 top = tree.xyz + vec3(0., tree.w * 1.1, 0.);
  lit = (light * vec4(top, 1.)).xyz * .5 + .5;
  gl_Position = view * vec4(tree.xyz + (right * disc.x + up * disc.y) * tree.w, 1.);
}`;
export const treeFragment = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
in vec2 disc;
in vec3 lit;
uniform vec3 right, up, toward, sun, day, dusk;
uniform float casting;
uniform sampler2DShadow shade;
out vec4 color;
void main() {
  float r = dot(disc, disc);
  if (r > 1.) discard;
  color = vec4(1.);
  if (casting > .5) return;
  vec3 n = right * disc.x + up * disc.y + toward * sqrt(1. - r);
  float l = sun.y > 0. ? smoothstep(.02, .1, dot(n, sun)) : 0.;
  l *= texture(shade, vec3(lit.xy, lit.z - .0006));
  color = vec4(mix(dusk, day, l), 1.);
}`;
