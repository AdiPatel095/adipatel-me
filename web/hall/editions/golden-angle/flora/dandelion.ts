// A dandelion: every seed is a stalk and a parasol of fine hairs. Its code arrives when the flower is near,
// because the rest of the page never needs it.

import { clamp, hash, PERSPECTIVE, Program, spun, turn, type Flora, type Guest } from './flora.js';

/** The stalk and the hairs of one seed. */
const HAIRS = 26;

/**
 * `aUv` runs along a hair and across it. `aMove` is where a seed has drifted and how open its parasol is, and
 * `aSpin` its turn; both advance once a seed. `uHair` is hairs a seed, their width in pixels, and pixels a unit.
 */
const VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aUv;
layout(location = 1) in vec4 aMove;
layout(location = 2) in vec4 aSpin;
uniform mat3 uRot; uniform vec4 uView; uniform float uPersp, uN, uTime; uniform vec3 uHair;
uniform vec2 uPx;
out float vA; out float vK; out float vS;
vec3 turn(vec4 q, vec3 p) { return p + 2.0 * cross(q.xyz, cross(q.xyz, p) + q.w * p); }
vec3 place(int hair, float n, float t) {
  float z = 1.0 - 2.0 * (n + 0.5) / uN, r = sqrt(max(1.0 - z * z, 0.0)), th = n * 2.39996323;
  vec3 d = vec3(cos(th) * r, sin(th) * r, z);
  vec3 a = normalize(abs(d.y) < 0.9 ? cross(d, vec3(0.0, 1.0, 0.0)) : cross(d, vec3(1.0, 0.0, 0.0))), b = cross(d, a);
  float open = aMove.w, sway = sin(uTime * 1.3 + n * 1.7) * 0.012;
  vec3 top = d * 0.66;
  vec3 p;
  if (hair == 0) p = d * mix(0.10, 0.66, t);
  else {
    float h = float(hair - 1), c = h * 6.28318531 / (uHair.x - 1.0) + n, s = 0.86 + 0.28 * fract(sin(h * 7.1 + n) * 91.7);
    vec3 o = cos(c) * a + sin(c) * b;
    float lean = mix(0.25, 1.05, open);
    p = top + (d * cos(lean) + o * sin(lean)) * (0.33 * s * t) + d * 0.05 * t * t;
  }
  return turn(aSpin, p - top) + top + aMove.xyz + vec3(sway, 0.0, 0.0);
}
void main() {
  int count = int(uHair.x), hair = gl_InstanceID % count;
  float n = float(gl_InstanceID / count), t = aUv.x * 0.5 + 0.5;
  vec3 A = uRot * place(hair, n, t), B = uRot * place(hair, n, t + (t > 0.5 ? -0.05 : 0.05));
  float ka = uPersp / (uPersp - A.z), kb = uPersp / (uPersp - B.z);
  vec2 pa = A.xy * ka, pb = B.xy * kb, g = normalize((pb - pa) * (t > 0.5 ? -1.0 : 1.0) + 1e-6);
  float wide = hair == 0 ? 1.5 : mix(1.0, 0.55, t);
  vec2 off = vec2(-g.y, g.x) * aUv.y * uHair.y * wide / uHair.z;
  vA = mix(0.42, 1.0, clamp(A.z * 0.55 + 0.6, 0.0, 1.0)); vK = hair == 0 ? 1.0 - smoothstep(0.1, 0.5, t) : 0.0; vS = aUv.y;
  gl_Position = aMove.w < 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : vec4(uView.xy + (pa + off) * uView.zw, -A.z * 0.22, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
in float vA; in float vK; in float vS; uniform vec3 uCol, uSeed; out vec4 o;
void main() { float a = vA * (1.0 - smoothstep(0.55, 1.0, abs(vS))); o = vec4(mix(uCol, uSeed, vK) * a, a); }`;

export class Dandelion implements Guest {
  x = 0; y = 0; r = 0; near = false;
  /** Set once it may start to open. */
  begun = false;
  /** Seeds that have let go. */
  readonly gone = new Set<number>();

  private readonly move: Float32Array;
  private readonly spin: Float32Array;
  private readonly velocity: Float32Array;
  private readonly program: Program;
  private readonly vao: WebGLVertexArrayObject;
  private readonly buffers: readonly [WebGLBuffer, WebGLBuffer];
  private readonly faces: number;
  private grown = 0;

  constructor(private readonly flora: Flora, readonly element: Element, readonly seeds: number) {
    const gl = flora.gl, vao = gl.createVertexArray(), [strip, order, move, spin] = Array.from({ length: 4 }, () => gl.createBuffer());
    if (!vao || !strip || !order || !move || !spin) throw new Error('WebGL ran out of room');
    this.move = new Float32Array(seeds * 4);
    this.spin = new Float32Array(seeds * 4);
    this.velocity = new Float32Array(seeds * 6);
    this.program = new Program(gl, VERTEX, FRAGMENT);
    this.vao = vao;
    this.buffers = [move, spin];
    // A hair is a strip five steps long.
    const points = Array.from({ length: 6 }, (_, i) => [-1 + 2 * i / 5, -1, -1 + 2 * i / 5, 1]).flat();
    const faces = Array.from({ length: 5 }, (_, i) => [0, 2, 1, 1, 2, 3].map((n) => n + i * 2)).flat();
    this.faces = faces.length;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, strip);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(points), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, order);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(faces), gl.STATIC_DRAW);
    this.buffers.forEach((buffer, i) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, this.move.byteLength, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(i + 1);
      gl.vertexAttribPointer(i + 1, 4, gl.FLOAT, false, 0, 0);
      gl.vertexAttribDivisor(i + 1, HAIRS);
    });
    gl.bindVertexArray(null);
    this.regrow();
    if (flora.still) this.finish();
    flora.invite(this);
  }

  finish() {
    this.begun = true;
    this.grown = 1;
    for (let i = 0; i < this.seeds; i++) if (!this.gone.has(i)) this.move[i * 4 + 3] = 1;
  }

  /** Lets some seeds go. The wind carries them off; the rest stay. */
  blow(count: number) {
    const order = Array.from({ length: this.seeds }, (_, i) => i).filter((i) => !this.gone.has(i));
    order.sort((a, b) => hash(a + 11) - hash(b + 11));
    for (const i of order.slice(0, count)) {
      this.gone.add(i);
      const a = hash(i + 31), b = hash(i + 57);
      if (this.flora.still) this.move[i * 4 + 3] = -1;
      else this.velocity.set([0.5 + a * 1.1, 0.25 + b * 0.8, (a - 0.5) * 0.8, (b - 0.5) * 2, (a - 0.5) * 2, b * 0.45], i * 6);
    }
    this.flora.busy(6000);
  }

  regrow() {
    const { still } = this.flora;
    this.gone.clear();
    for (let i = 0; i < this.seeds; i++) {
      this.move.set([0, 0, 0, still ? 1 : 0], i * 4);
      this.spin.set([0, 0, 0, 1], i * 4);
    }
    this.grown = still ? 1 : 0;
    this.flora.wake();
  }

  step(dt: number) {
    if (!this.begun) return;
    const { move, velocity, seeds, flora } = this;
    this.grown = Math.min(1, this.grown + dt / 1.6);
    for (let i = 0; i < seeds; i++) {
      const m = i * 4, v = i * 6;
      if (!this.gone.has(i)) {
        move[m + 3] = clamp((this.grown * (seeds + 30) - i) / 30, 0, 1);
        continue;
      }
      if (move[m + 3] < 0) continue;
      // Not all at once: each seed waits a moment of its own.
      if (velocity[v + 5] > 0) { velocity[v + 5] -= dt; continue; }
      const t = flora.time * 1.4 + i;
      velocity[v] += dt * 1.7;
      move[m] += (velocity[v] + Math.sin(t) * 0.25) * dt;
      move[m + 1] += (velocity[v + 1] + Math.cos(t * 0.8) * 0.4) * dt;
      move[m + 2] += velocity[v + 2] * dt;
      spun(this.spin, m, velocity[v + 3] * dt, velocity[v + 4] * dt, 0);
      if (move[m] * this.r > flora.width + this.r) move[m + 3] = -1;
    }
  }

  draw() {
    if (!this.begun) return;
    const { flora, buffers, x, y, r } = this, { gl, width, height, still, time } = flora;
    [this.move, this.spin].forEach((data, i) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffers[i]);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
    });
    const view = [x / width * 2 - 1, 1 - y / height * 2, r / width * 2, r / height * 2], sway = still ? 0 : Math.sin(time * 0.5) * 0.06;
    this.program.use().frame('uRot', turn(-0.2, 0.3 + sway, 0)).list('uView', 4, view).set('uPersp', PERSPECTIVE).set('uN', this.seeds)
      .set('uTime', still ? 0 : time).set('uHair', HAIRS, clamp(r / 260, 0.75, 2.2), r).set('uPx', width, height)
      .set('uCol', 1, 1, 1).set('uSeed', 0.86, 0.72, 0.42);
    gl.enable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(this.vao);
    gl.drawElementsInstanced(gl.TRIANGLES, this.faces, gl.UNSIGNED_SHORT, 0, HAIRS * this.seeds);
    gl.disable(gl.BLEND);
  }
}
