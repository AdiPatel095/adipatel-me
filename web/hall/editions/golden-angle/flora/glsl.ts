// The shaders. `PETAL` holds the one rule every flower follows: petal n turns n times 137.5 degrees
// from the first and sits where the square root of n puts it. Nothing else decides where it goes.

const HEAD = `#version 300 es
precision highp float;
precision highp int;
`;

/**
 * Petal shaping shared by the flowers and their shadows. `uS` is the species: head, zone, growth exponents,
 * disc x3, rays x3, edge, mix, extra. `petal` returns where petal n has its point (u along, v across).
 */
const PETAL = `
uniform vec4 uS[12];
uniform mat3 uRot;
uniform float uN, uTime, uSpin, uFold;
uniform int uFirst;
const float GOLDEN_ANGLE = 2.39996323;

float hash(float n) { return fract(sin(n * 12.9898 + 4.1414) * 43758.5453); }

float outline(float u, float a, float b) {
  float m = a / (a + b);
  return pow(max(u, 1e-4) / m, a) * pow(max(1.0 - u, 0.0) / (1.0 - m), b);
}

vec3 petal(vec2 uv, float n, float f, float grown, vec3 touch) {
  float ring = uS[11].z;
  float s = pow(f, uS[0].w), phi = s * uS[0].z;
  float th = ring > 0.0 ? 1.57079633 - n * 6.28318531 / ring : n * GOLDEN_ANGLE + uSpin;
  vec3 er = vec3(cos(th), sin(th), 0.0), S = vec3(-er.y, er.x, 0.0);
  vec3 P = er * (uS[0].x * sin(phi)) + vec3(0.0, 0.0, uS[0].y * cos(phi));
  vec3 T = normalize(er * (uS[0].x * cos(phi) + 1e-4) + vec3(0.0, 0.0, -uS[0].y * sin(phi)));
  vec3 N = normalize(vec3(er.xy * -T.z, dot(T.xy, er.xy)));
  bool ray = f >= uS[1].x;
  float k = ray ? (f - uS[1].x) / max(1.0 - uS[1].x, 1e-4) : f / max(uS[1].x, 1e-4);
  vec4 q0 = ray ? uS[6] : uS[3], q1 = ray ? uS[7] : uS[4], q2 = ray ? uS[8] : uS[5];
  vec4 e = pow(vec4(max(k, 1e-5)), uS[2]);
  float h = hash(n + uS[1].w), h2 = hash(n + 7.3 + uS[1].w);
  float open = mix(1.0, 0.16, uFold);
  float L = mix(q0.x, q0.y, e.x) * (1.0 + (h - 0.5) * uS[1].y) * grown * mix(1.0, 0.82, uFold);
  float W = mix(q0.z, q0.w, e.y) * mix(0.3, 1.0, grown);
  float al = mix(q1.x, q1.y, e.z) * mix(0.2, 1.0, grown) * open
    + uS[1].z * sin(uTime * 1.1 - f * 7.0 + h * 0.7) + touch.x + (h2 - 0.5) * uS[1].y * 0.55 * open;
  float ka = mix(q1.z, q1.w, e.w), cup = mix(q2.x, q2.y, k), u = uv.x, v = uv.y, a1 = al + ka * u, nn, tt;
  if (abs(ka) < 1e-3) { nn = cos(al) * u; tt = sin(al) * u; }
  else { nn = (sin(a1) - sin(al)) / ka; tt = (cos(al) - cos(a1)) / ka; }
  vec3 C = P + L * (nn * N + tt * T), up = sin(a1) * N - cos(a1) * T;
  float w = W * (outline(u, q2.z, q2.w) + 0.14 * (1.0 - u) * (1.0 - u));
  float tw = uS[9].w * (h - 0.5) * u;
  vec3 side = cos(tw) * S + sin(tw) * up, upp = cos(tw) * up - sin(tw) * S;
  float groove = ray ? uS[9].z * (cos(v * 7.5) * 0.5 + 0.5) * (1.0 - v * v) * 0.35 : 0.0;
  C += side * v * w * (1.0 - 0.18 * cup * v * v);
  C += upp * (w * (cup * v * v - groove) + L * uS[9].x * sin(u * uS[9].y + h * 20.0) * v * v * v * u);
  C.xy += touch.yz * u * u;
  return C;
}
`;

/** `aState` is how far a petal has grown, how it is raised, and how it leans in x and y. */
const ATTRIBUTES = `
layout(location = 0) in vec2 aUv;
layout(location = 1) in vec4 aState;
layout(location = 2) in vec4 aTint;
`;

const VARYINGS_OUT = `
out vec3 vPos; out vec3 vNor; out vec2 vUv; out float vF; flat out float vId; flat out float vRay; flat out vec4 vTint;
`;

/** `uView` is the middle and the scale in clip space. */
export const PETAL_VS = `${HEAD}${ATTRIBUTES}${PETAL}${VARYINGS_OUT}
uniform vec4 uView;
uniform float uPersp;
void main() {
  float n = float(gl_InstanceID + uFirst), f = uS[11].z > 0.0 ? (mod(n, 2.0) < 0.5 ? 0.97 : 1.0) : (n + 0.5) / uN;
  float g = aState.x;
  vec2 uv = aUv;
  vec3 p = petal(uv, n, f, g, aState.yzw);
  vec2 d = vec2(uv.x > 0.5 ? -0.02 : 0.02, uv.y > 0.0 ? -0.08 : 0.08);
  vec3 pu = (petal(uv + vec2(d.x, 0.0), n, f, g, aState.yzw) - p) * sign(d.x);
  vec3 pv = (petal(uv + vec2(0.0, d.y), n, f, g, aState.yzw) - p) * sign(d.y);
  vec3 w = uRot * p;
  vPos = w; vNor = uRot * normalize(cross(pu, pv) + vec3(0.0, 0.0, 1e-7));
  vUv = uv; vF = f; vId = n; vRay = f >= uS[1].x ? 1.0 : 0.0; vTint = aTint;
  float k = uPersp / (uPersp - w.z);
  gl_Position = g < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : vec4(uView.xy + w.xy * k * uView.zw, -w.z * 0.22, 1.0);
}`;

export const PETAL_DEPTH_VS = `${HEAD}${ATTRIBUTES}${PETAL}
uniform mat3 uLightRot; uniform float uLightScale;
void main() {
  float n = float(gl_InstanceID + uFirst), f = uS[11].z > 0.0 ? (mod(n, 2.0) < 0.5 ? 0.97 : 1.0) : (n + 0.5) / uN;
  vec3 l = uLightRot * (uRot * petal(aUv, n, f, aState.x, aState.yzw));
  gl_Position = aState.x < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : vec4(l.xy * uLightScale, -l.z * uLightScale * 0.5, 1.0);
}`;

/** The head the petals grow from, so the middle of a flower is never see-through. */
export const CORE_VS = `${HEAD}
layout(location = 0) in vec2 aUv;
uniform vec4 uS[12]; uniform mat3 uRot; uniform vec4 uView; uniform float uPersp, uFold;
uniform mat3 uLightRot; uniform float uLightScale; uniform int uDepth;
${VARYINGS_OUT}
void main() {
  float phi = (aUv.x * 0.5 + 0.5) * uS[0].z, th = aUv.y * 3.14159265, r = 0.985 * uS[11].w;
  vec3 d = vec3(cos(th) * sin(phi), sin(th) * sin(phi), cos(phi));
  vec3 w = uRot * (vec3(uS[0].x * d.x, uS[0].x * d.y, uS[0].y * d.z) * r);
  vPos = w; vNor = uRot * normalize(vec3(d.x / uS[0].x, d.y / uS[0].x, d.z / uS[0].y));
  vUv = vec2(0.1, 0.0); vF = pow(phi / uS[0].z, 1.0 / uS[0].w) * 0.999; vId = 0.0; vRay = 0.0; vTint = vec4(0.0);
  if (uDepth == 1) { vec3 l = uLightRot * w; gl_Position = vec4(l.xy * uLightScale, -l.z * uLightScale * 0.5, 1.0); }
  else { float k = uPersp / (uPersp - w.z); gl_Position = vec4(uView.xy + w.xy * k * uView.zw, -w.z * 0.22, 1.0); }
}`;

export const DEPTH_FS = `${HEAD}void main() {}`;

/** One light for the whole page, with the ground colour bouncing back into every flower. */
export const PETAL_FS = `${HEAD}precision highp sampler2DShadow;
in vec3 vPos; in vec3 vNor; in vec2 vUv; in float vF; flat in float vId; flat in float vRay; flat in vec4 vTint;
uniform vec4 uS[12]; uniform vec3 uC[7]; uniform vec3 uAmb, uSky, uLight, uL;
uniform mat3 uLightRot; uniform float uLightScale; uniform vec4 uAtlas; uniform sampler2DShadow uShadow; uniform float uLit;
out vec4 o;
float hash(float n) { return fract(sin(n * 12.9898 + 4.1414) * 43758.5453); }
float lit(vec3 p, vec3 n) {
  if (uLit < 0.5) return 1.0;
  vec3 q = uLightRot * (p + n * 0.012);
  vec2 c = (q.xy * uLightScale * 0.5 + 0.5) * uAtlas.x + uAtlas.yz;
  float z = -q.z * uLightScale * 0.25 + 0.5 - 0.0014, s = 0.0;
  for (int i = 0; i < 9; i++) {
    float a = float(i) * 2.4, d = sqrt(float(i) + 0.5) / 3.0;
    s += texture(uShadow, vec3(c + vec2(cos(a), sin(a)) * d * uAtlas.w, z));
  }
  return s / 9.0;
}
void main() {
  vec3 N = normalize(vNor);
  float back = N.z < 0.0 ? 1.0 : 0.0;
  if (back > 0.5) N = -N;
  float u = vUv.x, v = vUv.y, fd = uS[1].x, h = hash(vId + 3.0);
  vec3 base;
  if (vRay > 0.5) {
    float t = sqrt(clamp((vF - fd) / max(1.0 - fd, 1e-4), 0.0, 1.0)) * 3.0;
    base = fd > 0.0 ? mix(uC[5], uC[6], t / 3.0) : t < 1.0 ? mix(uC[0], uC[1], smoothstep(0.0, 1.0, t)) : t < 2.0 ? mix(uC[1], uC[5], smoothstep(1.0, 2.0, t)) : mix(uC[5], uC[6], smoothstep(2.0, 3.0, t));
  } else {
    float t = sqrt(clamp(vF / max(fd, 1e-4), 0.0, 1.0));
    base = t < 0.5 ? mix(uC[0], uC[1], t * 2.0) : mix(uC[1], uC[2], t * 2.0 - 1.0);
  }
  base = mix(base, vTint.rgb * vTint.rgb, vTint.a);
  vec3 tip = mix(uC[3], base * 1.25 + 0.04, vTint.a);
  vec3 alb = vRay > 0.5 ? mix(mix(mix(base, uC[2], 0.6 * (1.0 - vTint.a)), base, smoothstep(0.05, 0.55, u)), tip, uS[10].x * smoothstep(0.45, 1.0, u))
    : mix(base, tip, uS[10].x * smoothstep(0.35, 1.0, u));
  alb = mix(alb, mix(uC[4], base, vTint.a), back * 0.7);
  float q = v * 26.0 + sin(u * 5.0 + h * 6.0) * 0.6;
  alb *= 1.0 - uS[10].y * (sin(q) * 0.5 + 0.5) * (1.0 - u * 0.7) * (1.0 - abs(v) * 0.6) * (1.0 - smoothstep(0.8, 2.4, fwidth(q)));
  alb *= 0.94 + 0.12 * h;
  float nl = dot(N, uL), sh = lit(vPos, N), dif = clamp((nl + 0.18) / 1.18, 0.0, 1.0) * sh;
  float ao = mix(uS[11].x, 1.0, smoothstep(0.0, 0.75, u)) * mix(0.75, 1.0, smoothstep(0.0, 0.25, vF));
  vec3 H = normalize(uL + vec3(0.0, 0.0, 1.0));
  float sp = pow(max(dot(N, H), 0.0), 38.0) * uS[10].z * sh;
  float tr = clamp(-nl, 0.0, 1.0) * uS[10].w + 0.18 * uS[10].w * pow(1.0 - abs(N.z), 2.0);
  vec3 c = alb * (mix(uAmb, uSky, clamp(N.y * 0.5 + 0.5, 0.0, 1.0)) * ao + uLight * dif) + alb * alb * uLight * tr * mix(0.3, 1.0, sh) * ao + sp;
  c /= 1.0 + max(max(c.r, c.g), c.b) * 0.08;
  o = vec4(pow(clamp(c, 0.0, 1.0), vec3(0.4545)), 1.0);
}`;

/**
 * Full-screen passes that turn a flower's depth into a soft shadow for the wall behind it. Only what stands
 * between the light and the wall counts: `uWall` is the wall's plane as the light sees it, and its depth.
 */
export const SOFT_VS = `${HEAD}
layout(location = 0) in vec2 aUv; out vec2 vT;
void main() { vT = aUv * 0.5 + 0.5; gl_Position = vec4(aUv, 0.0, 1.0); }`;

export const SOFT_FS = `${HEAD}
in vec2 vT; uniform highp sampler2D uTex; uniform vec4 uFrom, uWall; uniform vec2 uStep; uniform int uRaw; out vec4 o;
void main() {
  float s = 0.0, w = 0.0;
  for (int i = -7; i <= 7; i++) {
    float g = exp(-float(i * i) * 0.055);
    if (uRaw == 1) {
      for (int j = 0; j < 4; j++) {
        vec2 t = vT + uStep * (float(i) + float(j) * 0.25 - 0.375) + uStep.yx * (float(j) * 0.5 - 0.75);
        float wall = min(0.9999, 0.5 - (uWall.w * uFrom.w - dot(uWall.xy, t * 2.0 - 1.0)) / uWall.z * 0.25);
        s += g * 0.25 * (max(abs(t.x - 0.5), abs(t.y - 0.5)) < 0.5 && texture(uTex, t * uFrom.x + uFrom.yz).r < wall ? 1.0 : 0.0);
      }
    } else s += g * texture(uTex, vT + uStep * float(i)).r;
    w += g;
  }
  o = vec4(s / w);
}`;

export const WALL_VS = `${HEAD}
layout(location = 0) in vec2 aUv; uniform vec4 uView; uniform float uPlane, uPersp; uniform mat3 uLightRot; uniform float uLightScale, uReach;
out vec2 vT;
void main() {
  vec3 w = vec3(aUv * uReach, uPlane), l = uLightRot * w;
  vT = l.xy * uLightScale * 0.5 + 0.5;
  float k = uPersp / (uPersp - uPlane);
  gl_Position = vec4(uView.xy + w.xy * k * uView.zw, 0.999, 1.0);
}`;

export const WALL_FS = `${HEAD}
in vec2 vT; uniform sampler2D uTex; uniform vec4 uCol; out vec4 o;
void main() {
  vec2 e = smoothstep(vec2(0.0), vec2(0.06), vT) * smoothstep(vec2(0.0), vec2(0.06), 1.0 - vT);
  float a = texture(uTex, vT).r * e.x * e.y * uCol.a;
  o = vec4(uCol.rgb * a, a);
}`;

/** A petal that has come off. `aPos` is x, y, z and size in CSS pixels; `aShape` is width, curl, cup and how sharp the tip is. */
export const LOOSE_VS = `${HEAD}
layout(location = 0) in vec2 aUv;
layout(location = 1) in vec4 aPos;
layout(location = 2) in vec4 aQuat;
layout(location = 3) in vec4 aShape;
layout(location = 4) in vec4 aTint;
uniform vec2 uPx;
${VARYINGS_OUT}
vec3 turn(vec4 q, vec3 p) { return p + 2.0 * cross(q.xyz, cross(q.xyz, p) + q.w * p); }
vec3 blade(vec2 uv) {
  float u = uv.x, v = uv.y, k = aShape.y, a = k * u, m = 0.8 / (0.8 + aShape.w);
  float w = aShape.x * (pow(max(u, 1e-4) / m, 0.8) * pow(max(1.0 - u, 0.0) / (1.0 - m), aShape.w) + 0.12 * (1.0 - u) * (1.0 - u));
  float x = abs(k) < 1e-3 ? u : sin(a) / k, z = abs(k) < 1e-3 ? 0.0 : (1.0 - cos(a)) / k;
  return vec3(x, v * w, z + aShape.z * w * v * v);
}
void main() {
  vec3 p = blade(aUv);
  vec2 d = vec2(aUv.x > 0.5 ? -0.02 : 0.02, aUv.y > 0.0 ? -0.08 : 0.08);
  vec3 nor = cross((blade(aUv + vec2(d.x, 0.0)) - p) * sign(d.x), (blade(aUv + vec2(0.0, d.y)) - p) * sign(d.y));
  vec3 w = turn(aQuat, p) * aPos.w + vec3(aPos.x, -aPos.y, aPos.z);
  vPos = w * 0.01; vNor = turn(aQuat, normalize(nor + vec3(0.0, 0.0, 1e-7)));
  vUv = aUv; vF = 1.0; vId = float(gl_InstanceID); vRay = 1.0; vTint = aTint;
  gl_Position = vec4(w.x / uPx.x * 2.0 - 1.0, 1.0 + w.y / uPx.y * 2.0, -w.z * 0.0004, 1.0);
}`;

/** A stem: a ribbon along a curve, lit as a round tube. `uW` is the radius at each end, how much has grown, and how soft its shadow is. */
export const STEM_VS = `${HEAD}
layout(location = 0) in vec2 aUv;
uniform vec2 uP[4]; uniform vec2 uPx; uniform vec4 uW;
uniform vec2 uOff;
out vec2 vN; out float vV; out float vT;
void main() {
  float t = (aUv.x * 0.5 + 0.5) * uW.z, m = 1.0 - t;
  vec2 p = m * m * m * uP[0] + 3.0 * m * m * t * uP[1] + 3.0 * m * t * t * uP[2] + t * t * t * uP[3];
  vec2 g = normalize(m * m * (uP[1] - uP[0]) + 2.0 * m * t * (uP[2] - uP[1]) + t * t * (uP[3] - uP[2]) + 1e-5);
  vec2 n = vec2(-g.y, g.x);
  p += n * aUv.y * (mix(uW.x, uW.y, t) + uW.w) + uOff;
  vN = vec2(n.x, -n.y); vV = aUv.y; vT = t;
  gl_Position = vec4(p.x / uPx.x * 2.0 - 1.0, 1.0 - p.y / uPx.y * 2.0, 0.0, 1.0);
}`;

export const STEM_FS = `${HEAD}
in vec2 vN; in float vV; in float vT; uniform vec3 uCol, uAmb, uL; uniform vec4 uShade; uniform vec4 uW; out vec4 o;
void main() {
  if (uW.w > 0.0) { float a = uShade.a * (1.0 - smoothstep(0.1, 1.0, abs(vV))); o = vec4(uShade.rgb * a, a); return; }
  vec3 N = vec3(vN * vV, sqrt(max(1.0 - vV * vV, 0.0)));
  float d = clamp((dot(N, uL) + 0.2) / 1.2, 0.0, 1.0);
  vec3 c = uCol * (uAmb * 0.7 + d * 1.05) + pow(max(dot(N, normalize(uL + vec3(0.0, 0.0, 1.0))), 0.0), 30.0) * 0.12;
  o = vec4(pow(clamp(c, 0.0, 1.0), vec3(0.4545)), 1.0);
}`;
