// The renderer: one WebGL 2 context, one canvas that travels with the page, no library.
//
// A flower stands on an element of the page (its box says where and how large) and draws exactly as many
// petals as it is given. Shadows are drawn first, all in one atlas, then everything in one pass, which is
// what a phone's GPU likes. Drawing stops when nothing is on screen and slows down when nothing happens.

import * as glsl from './glsl.js';
import { GROUNDS, linear, packed, sized, type Species } from './species.js';

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const MARGIN = 220;
export const PERSPECTIVE = 4.5;
const SOFT = 128;

type Mat3 = Float32Array;
type Numbers = Float32Array | readonly number[];

export const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const ease = (x: number) => 1 - (1 - clamp(x, 0, 1)) ** 2;
export const hash = (n: number) => {
  const x = Math.sin(n * 12.9898 + 4.1414) * 43758.5453;
  return x - Math.floor(x);
};

/** A turn about x, then y, then z, in the column order WebGL reads. */
export function turn(x: number, y: number, z: number): Mat3 {
  const [cx, sx, cy, sy, cz, sz] = [Math.cos(x), Math.sin(x), Math.cos(y), Math.sin(y), Math.cos(z), Math.sin(z)];
  return new Float32Array([
    cy * cz, sx * sy * cz + cx * sz, sx * sz - cx * sy * cz,
    -cy * sz, cx * cz - sx * sy * sz, cx * sy * sz + sx * cz,
    sy, -sx * cy, cx * cy,
  ]);
}

/** Looks along the light, so depth from here is what it can see. */
function lightFrame(l: readonly [number, number, number]): Mat3 {
  const n = Math.hypot(l[2], l[0]);
  const x = [l[2] / n, 0, -l[0] / n];
  const y = [l[1] * x[2], l[2] * x[0] - l[0] * x[2], -l[1] * x[0]];
  return new Float32Array([x[0], y[0], l[0], x[1], y[1], l[1], x[2], y[2], l[2]]);
}

export class Program {
  private readonly program: WebGLProgram;
  private readonly at = new Map<string, WebGLUniformLocation>();

  constructor(private readonly gl: WebGL2RenderingContext, vertex: string, fragment: string) {
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type);
      if (!shader) throw new Error('No shader');
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'Shader');
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'Program');
    this.program = program;
    const count: number = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i++) {
      const info = gl.getActiveUniform(program, i);
      const location = info && gl.getUniformLocation(program, info.name);
      if (info && location) this.at.set(info.name.replace('[0]', ''), location);
    }
  }

  use(): this { this.gl.useProgram(this.program); return this; }
  private where(name: string) { return this.at.get(name) ?? null; }
  int(name: string, value: number): this { this.gl.uniform1i(this.where(name), value); return this; }
  set(name: string, ...v: number[]): this {
    const at = this.where(name);
    if (v.length === 1) this.gl.uniform1f(at, v[0]);
    else if (v.length === 2) this.gl.uniform2f(at, v[0], v[1]);
    else if (v.length === 3) this.gl.uniform3f(at, v[0], v[1], v[2]);
    else this.gl.uniform4f(at, v[0], v[1], v[2], v[3]);
    return this;
  }
  list(name: string, size: 2 | 3 | 4, values: Numbers): this {
    const at = this.where(name);
    if (size === 2) this.gl.uniform2fv(at, values);
    else if (size === 3) this.gl.uniform3fv(at, values);
    else this.gl.uniform4fv(at, values);
    return this;
  }
  frame(name: string, value: Mat3): this { this.gl.uniformMatrix3fv(this.where(name), false, value); return this; }
}

interface Mesh { vertices: WebGLBuffer; indices: WebGLBuffer; count: number }
interface Range { first: number; count: number; vao: WebGLVertexArrayObject; mesh: Mesh }
export interface Point { x: number; y: number }

export interface BloomOptions {
  species: Species;
  /** How many petals it has. */
  petals: number;
  /** Room for more, so that adding a petal moves none of the others. */
  room?: number;
  ground: string;
  /** Milliseconds from the first petal to the last. */
  growth: number;
  /** Petals part under the pointer. */
  touch: boolean;
  /** Fully grown from the start. */
  grown: boolean;
  /** It stands over the seam between two grounds, and so does its shadow. */
  crosses: boolean;
}

/** One flower: its petals' state lives here, and its shape in the shader. */
export class Bloom {
  readonly room: number;
  /** Petals it should have. The flower keeps itself at this number. */
  petals: number;
  readonly state: Float32Array;
  readonly tints: Uint8Array;
  readonly species: Species;
  readonly numbers: Float32Array;
  readonly colours: Float32Array;
  readonly bounce: Numbers;
  private readonly fields: { element: Element; shadow: Numbers; depth: number }[] = [];
  touch: boolean;
  spin = 0;
  fold = 0;
  foldGoal = 0;
  growth: number;
  /** Set once the flower may start growing. */
  begun = false;
  /** Layout, refreshed every frame it is near the screen. */
  x = 0; y = 0; r = 0; near = false; page = 0;
  /** The grounds its shadow falls on: top and bottom in canvas pixels, colour, and how dark. */
  readonly floors: { top: number; bottom: number; shadow: Numbers; depth: number }[] = [];
  rotation: Mat3 = turn(0, 0, 0);
  atlas: [number, number, number] = [0, 0, 0];
  soft: WebGLTexture | null = null;
  softAge = 0;
  ranges: Range[] = [];
  rangesFor = 0;
  buffers: { state: WebGLBuffer; tint: WebGLBuffer } | null = null;
  dirty = true;
  tintDirty = true;
  growing = true;
  onCount: ((count: number) => void) | null = null;

  private readonly velocity: Float32Array;
  private readonly lift: Float32Array;
  private readonly middle: Float32Array;
  private readonly missing = new Map<number, number>();
  private clock = 0;
  private from = 0;
  private restless = 0;
  private tiltX = 0;
  private tiltY = 0;

  constructor(readonly element: Element, options: BloomOptions) {
    this.petals = options.petals;
    this.room = Math.max(options.petals, options.room ?? options.petals, 1);
    const species = sized(options.species, this.room);
    this.species = species;
    this.numbers = packed(species);
    this.colours = new Float32Array(species.colours.flatMap(linear));
    this.bounce = linear((GROUNDS[options.ground] ?? GROUNDS.rose).bounce).map((c) => c * 0.9);
    this.touch = options.touch;
    const field = element.closest<HTMLElement>('.field');
    for (const on of options.crosses ? [field, field?.nextElementSibling] : [field]) {
      if (!on) continue;
      const { shadow, depth } = GROUNDS[on.getAttribute('data-ground') ?? ''] ?? GROUNDS.rose;
      this.fields.push({ element: on, shadow: linear(shadow).map((c) => c ** (1 / 2.2)), depth });
    }
    this.growth = options.growth;
    this.state = new Float32Array(this.room * 4);
    this.velocity = new Float32Array(this.room * 3);
    this.lift = new Float32Array(this.room);
    this.tints = new Uint8Array(this.room * 4);
    this.middle = new Float32Array(this.room * 3);
    for (let i = 0; i < this.room; i++) this.pointAt(i, 0.62, this.middle, i * 3);
    this.swell();
    if (options.grown) this.finish();
  }

  /** Finds the grounds it stands on, in canvas pixels. */
  land(shift: number) {
    this.floors.length = 0;
    for (const { element, shadow, depth } of this.fields) {
      const box = element.getBoundingClientRect();
      this.floors.push({ top: box.top + shift, bottom: box.bottom + shift, shadow, depth });
    }
  }

  /** Everything at rest: grown, nothing in the air. For reduced motion and for captures. */
  finish() {
    this.begun = true;
    this.missing.clear();
    this.clock = Infinity;
    this.fold = this.foldGoal;
    for (let i = 0; i < this.room; i++) {
      this.state[i * 4] = i < this.petals ? 1 : 0;
      this.state[i * 4 + 1] = this.lift[i];
      this.state[i * 4 + 2] = this.state[i * 4 + 3] = 0;
    }
    this.velocity.fill(0);
    this.swell();
    this.growing = false;
    this.restless = 0;
    this.dirty = true;
    this.softAge = 0;
  }

  /** The head of a flower with room to grow starts as a seed. */
  private swell(petals = this.petals) { this.numbers[47] = clamp(Math.sqrt(petals / this.room) * 1.15, 0.2, 1); }

  /** The petals now attached. */
  get count() { return this.petals - this.missing.size; }

  /** Asks for a number of petals. The difference grows or falls. Returns the ones that fell. */
  want(petals: number): number[] {
    const next = clamp(petals, 0, this.room);
    const fell: number[] = [];
    for (let i = next; i < this.petals; i++) fell.push(i);
    if (next > this.petals) { this.from = this.petals; this.clock = 0; }
    this.petals = next;
    for (const i of this.missing.keys()) if (i >= next) this.missing.delete(i);
    this.growing = true;
    this.swell();
    return fell;
  }

  tint(index: number, colour: string | null) {
    const at = index * 4;
    const n = colour ? parseInt(colour.slice(1), 16) : 0;
    this.tints.set([(n >> 16) & 255, (n >> 8) & 255, n & 255, colour ? 255 : 0], at);
    this.tintDirty = true;
  }

  /** Raises a petal towards the reader (positive) or lays it back. */
  raise(index: number, amount: number) {
    if (this.lift[index] === amount) return;
    this.lift[index] = amount;
    this.restless = 1;
  }

  /** Takes a petal off. It grows back after a while, because the flower knows how many it should have. */
  pick(index: number, regrowAfter = 900): boolean {
    if (this.missing.has(index) || index >= this.petals || this.state[index * 4] < 0.5) return false;
    this.missing.set(index, regrowAfter / 1000);
    this.state[index * 4] = 0;
    this.dirty = this.growing = true;
    this.onCount?.(this.count);
    return true;
  }

  /** The petal under a point in CSS pixels from the flower's middle, nearest to the reader first. */
  petalAt(dx: number, dy: number): number {
    const m = this.rotation, scale = this.r;
    let best = -1, score = Infinity;
    for (let i = 0; i < this.petals; i++) {
      if (this.state[i * 4] < 0.5) continue;
      const [x, y, z] = this.placed(i, m);
      const k = PERSPECTIVE / (PERSPECTIVE - z) * scale;
      const d = Math.hypot(x * k - dx, -y * k - dy) / scale - z * 0.12;
      if (d < score) { score = d; best = i; }
    }
    return best;
  }

  private placed(i: number, m: Mat3): [number, number, number] {
    const x = this.middle[i * 3], y = this.middle[i * 3 + 1], z = this.middle[i * 3 + 2];
    return [m[0] * x + m[3] * y + m[6] * z, m[1] * x + m[4] * y + m[7] * z, m[2] * x + m[5] * y + m[8] * z];
  }

  /** Where a petal starts and where it points, in CSS pixels from the middle of the flower. */
  petalLine(index: number): { from: [number, number, number]; to: [number, number, number]; size: number } {
    const ends = new Float32Array(6), m = this.rotation;
    this.pointAt(index, 0, ends, 0);
    this.pointAt(index, 1, ends, 3);
    const at = (o: number): [number, number, number] => {
      const [x, y, z] = [ends[o], ends[o + 1], ends[o + 2]];
      return [(m[0] * x + m[3] * y + m[6] * z) * this.r, -(m[1] * x + m[4] * y + m[7] * z) * this.r, (m[2] * x + m[5] * y + m[8] * z) * this.r];
    };
    return { from: at(0), to: at(3), size: Math.hypot(ends[3] - ends[0], ends[4] - ends[1], ends[5] - ends[2]) * this.r };
  }

  /** The rule of the shader in TypeScript: the point `u` of the way along petal n. */
  private pointAt(n: number, u: number, out: Float32Array, at: number) {
    const s = this.species, ring = s.ring ?? 0;
    const f = ring ? (n % 2 ? 1 : 0.97) : (n + 0.5) / this.room;
    const phi = f ** s.head[3] * s.head[2], th = ring ? Math.PI / 2 - n * 2 * Math.PI / ring : n * GOLDEN_ANGLE + this.spin;
    const ray = f >= s.zone[0], q = ray ? s.rays : s.disc;
    const k = Math.max(1e-5, ray ? (f - s.zone[0]) / Math.max(1 - s.zone[0], 1e-4) : f / Math.max(s.zone[0], 1e-4));
    const mix = (a: number, b: number, t: number) => a + (b - a) * t;
    const L = mix(q[0][0], q[0][1], k ** s.grow[0]);
    const al = mix(q[1][0], q[1][1], k ** s.grow[2]), ka = mix(q[1][2], q[1][3], k ** s.grow[3]), a1 = al + ka * u;
    const nn = Math.abs(ka) < 1e-3 ? Math.cos(al) * u : (Math.sin(a1) - Math.sin(al)) / ka;
    const tt = Math.abs(ka) < 1e-3 ? Math.sin(al) * u : (Math.cos(al) - Math.cos(a1)) / ka;
    // In the plane of the petal: `a` along the head, `b` away from it.
    const tr = s.head[0] * Math.cos(phi) + 1e-4, tz = -s.head[1] * Math.sin(phi), tn = Math.hypot(tr, tz);
    const [rr, rz] = [tr / tn, tz / tn];
    const radius = s.head[0] * Math.sin(phi) + L * (nn * -rz + tt * rr);
    out[at] = Math.cos(th) * radius;
    out[at + 1] = Math.sin(th) * radius;
    out[at + 2] = s.head[1] * Math.cos(phi) + L * (nn * rr + tt * rz);
  }

  /**
   * Moves the petals on by one frame. Springs take small steps (`dt`); growing keeps to the clock (`real`), so a
   * slow screen shows fewer frames and not a slower flower. Returns true while anything is still moving.
   */
  step(dt: number, pointer: Pointer, still: boolean, real = dt): boolean {
    if (!this.begun) return false;
    let moving = false;
    if (this.fold !== this.foldGoal) {
      this.fold = still ? this.foldGoal : this.fold + (this.foldGoal - this.fold) * (1 - Math.exp(-dt * 7));
      if (Math.abs(this.fold - this.foldGoal) < 0.002) this.fold = this.foldGoal;
      this.softAge = 0;
      moving = true;
    }
    if (this.missing.size) {
      for (const [index, left] of this.missing) {
        if (left - real > 0) this.missing.set(index, left - real);
        else { this.missing.delete(index); this.onCount?.(this.count); }
      }
      moving = this.growing = true;
    }
    if (this.growing) {
      this.clock += real * 1000;
      const spread = Math.max(this.growth, 1), front = this.from + (this.petals - this.from) * ease(this.clock / spread) + (this.clock >= spread ? 1 : 0);
      const speed = still ? 1 : 1 - Math.exp(-dt * 6.5);
      let done = this.clock >= spread && !this.missing.size;
      for (let i = 0; i < this.room; i++) {
        const goal = i < this.petals && (still || i < front) && !this.missing.has(i) ? 1 : 0, now = this.state[i * 4];
        if (now === goal) continue;
        const next = now + (goal - now) * speed;
        this.state[i * 4] = Math.abs(goal - next) < 0.004 ? goal : next;
        done = false;
      }
      this.growing = !done;
      this.swell(done ? this.petals : Math.min(front, this.petals));
      this.dirty = moving = true;
      this.softAge = 0;
    }
    if (this.settle(dt, pointer, still)) moving = true;
    return moving;
  }

  private settle(dt: number, pointer: Pointer, still: boolean): boolean {
    const m = this.rotation, reach = this.r * 0.2;
    const dx = pointer.x - this.x, dy = pointer.y - this.y;
    const stroked = this.touch && !still && pointer.live > 0 && Math.hypot(dx, dy) < this.r * 1.3;
    if (!stroked && this.restless <= 0) return false;
    const h = Math.min(dt, 0.033), damp = Math.exp(-h * 11), stiff = 90 * h;
    let energy = 0;
    for (let i = 0; i < this.petals; i++) {
      const o = i * 4, w = i * 3;
      let open = this.lift[i], lx = 0, ly = 0;
      if (stroked) {
        const [x, y, z] = this.placed(i, m);
        const k = PERSPECTIVE / (PERSPECTIVE - z) * this.r, ex = x * k - dx, ey = -y * k - dy, d2 = ex * ex + ey * ey;
        if (d2 < reach * reach * 6) {
          const a = Math.exp(-d2 / (reach * reach)), d = Math.sqrt(d2) + 1;
          // Away from the pointer, in the flower's own plane.
          const vx = ex / d * a * 0.13, vy = -ey / d * a * 0.13;
          lx = m[0] * vx + m[1] * vy;
          ly = m[3] * vx + m[4] * vy;
          open -= a * 0.5;
        }
      }
      const goal = [open, lx, ly];
      for (let j = 0; j < 3; j++) {
        const at = this.state[o + 1 + j];
        const v = still ? 0 : (this.velocity[w + j] + (goal[j] - at) * stiff) * damp;
        this.velocity[w + j] = v;
        this.state[o + 1 + j] = still ? goal[j] : at + v * h * 8;
        energy = Math.max(energy, Math.abs(v), Math.abs(goal[j] - at));
      }
    }
    this.restless = energy > 0.002 && !still ? 1 : 0;
    this.dirty = true;
    return true;
  }

  /** Turns the flower a little towards the pointer, as a flower does towards the sun. */
  face(dt: number, pointer: Pointer, time: number, still: boolean) {
    const [x, y, z] = this.species.tilt;
    const flat = this.species.ring ? 0.25 : 1;
    let gx = 0, gy = 0;
    if (!still) {
      const w = pointer.live > 0 ? 1 : 0.35;
      gx = clamp((pointer.y - this.y) / 900, -1, 1) * 0.16 * w * flat + Math.sin(time * 0.31 + this.page) * 0.018 * flat;
      gy = clamp((pointer.x - this.x) / 900, -1, 1) * 0.2 * w * flat + Math.cos(time * 0.27 + this.page) * 0.022 * flat;
    }
    const a = still ? 1 : 1 - Math.exp(-dt * 3.2);
    this.tiltX += (gx - this.tiltX) * a;
    this.tiltY += (gy - this.tiltY) * a;
    this.rotation = turn(x + this.tiltX, y + this.tiltY, z);
  }
}

/** The pointer in canvas pixels. `live` runs down to 0 after it stops. */
interface Pointer { x: number; y: number; live: number }

/** A petal that has come off. */
export interface Loose {
  x: number; y: number; z: number; size: number;
  q: [number, number, number, number];
  shape: [number, number, number, number];
  colour: string;
  vx: number; vy: number; spin: [number, number, number]; life: number;
  /** The page height it lands on, or Infinity. */
  floor: number;
}

export interface Stem {
  /** Curve in page pixels, asked for every frame. */
  path: () => readonly [Point, Point, Point, Point] | null;
  width: [number, number];
  colour: string;
  ground: string;
  grown: number;
  goal: number;
  /** Its curve on the canvas this frame, or null while it is out of sight. */
  line: number[] | null;
}

/** Something other than a flower that stands on the page and draws itself among them. */
export interface Guest {
  readonly element: Element;
  /** Set by the renderer every frame: where it stands on the canvas, and whether it is worth drawing. */
  x: number; y: number; r: number; near: boolean;
  step(dt: number): void;
  draw(): void;
  /** Everything at rest, for captures. */
  finish(): void;
}

const LOOSE_FLOATS = 20;
const LOOSE_ROOM = 640;

interface Kit {
  petal: Program; petalDepth: Program; core: Program; coreDepth: Program; soft: Program; wall: Program;
  loose: Program; stem: Program;
  quad: WebGLVertexArrayObject; quadBuffer: WebGLBuffer; dome: { vao: WebGLVertexArrayObject; count: number };
  ribbon: { vao: WebGLVertexArrayObject; count: number };
  looseVao: WebGLVertexArrayObject; looseBuffer: WebGLBuffer; looseMesh: Mesh;
  atlas: WebGLTexture; atlasTarget: WebGLFramebuffer; atlasSize: number; raw: WebGLSampler;
  half: WebGLTexture; softTarget: WebGLFramebuffer;
}

export class Flora {
  readonly blooms: Bloom[] = [];
  readonly stems: Stem[] = [];
  readonly guests: Guest[] = [];
  readonly loose: Loose[] = [];
  still: boolean;
  /** Called after every drawn frame, for what follows the flowers without being one. */
  onFrame: ((dt: number) => void) | null = null;

  private kit: Kit;
  private readonly meshes = new Map<string, Mesh>();
  private readonly pointer: Pointer = { x: 0, y: 0, live: 0 };
  private readonly mouse = { x: innerWidth * 0.3, y: innerHeight * 0.2, at: -1e9 };
  private light: [number, number, number] = [-0.42, 0.62, 0.66];
  time = 0;
  private last = 0;
  private scroll = -1;
  private top = 0;
  width = 0;
  height = 0;
  private scale = 1;
  private quality = 1;
  private best = 1;
  /** Stems are given in the page's own unit: 1 is a sixteenth of a rem. */
  private unit = 1;
  private frame = 0;
  private skip = false;
  private drawn = false;
  private slow = 0;
  private counted = 0;
  private busyUntil = 0;
  private readonly looseData = new Float32Array(LOOSE_ROOM * LOOSE_FLOATS);

  static create(host: HTMLElement, options: { still: boolean; force: boolean; onLost: () => void }): Flora | null {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2', {
      alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'high-performance',
      failIfMajorPerformanceCaveat: !options.force,
    });
    if (!gl) return null;
    try {
      const flora = new Flora(canvas, gl, options.still);
      canvas.addEventListener('webglcontextlost', (event) => {
        event.preventDefault();
        flora.stop();
        canvas.remove();
        options.onLost();
      });
      host.append(canvas);
      return flora;
    } catch (error) {
      console.warn('The flowers could not be drawn, so the page shows pictures of them.', error);
      return null;
    }
  }

  private constructor(readonly canvas: HTMLCanvasElement, readonly gl: WebGL2RenderingContext, still: boolean) {
    this.still = still;
    this.kit = this.build();
    this.resize();
    addEventListener('resize', () => { this.resize(); this.wake(); });
    addEventListener('scroll', () => this.wake(), { passive: true });
    addEventListener('pointermove', (event) => {
      this.mouse.x = event.clientX;
      this.mouse.y = event.clientY;
      if (event.pointerType !== 'touch') this.mouse.at = performance.now();
      this.wake();
    }, { passive: true });
    document.addEventListener('visibilitychange', () => this.wake());
    new ResizeObserver(() => { this.scroll = -1; this.wake(); }).observe(document.body);
  }

  // Setting up --------------------------------------------------------------------------------

  private build(): Kit {
    const gl = this.gl;
    const make = <T>(value: T | null): T => {
      if (value === null) throw new Error('WebGL ran out of room');
      return value;
    };
    const buffer = (type: number, data: AllowSharedBufferSource) => {
      const made = make(gl.createBuffer());
      gl.bindBuffer(type, made);
      gl.bufferData(type, data, gl.STATIC_DRAW);
      return made;
    };
    const quad = make(gl.createVertexArray());
    gl.bindVertexArray(quad);
    const quadBuffer = buffer(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]));
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    const sheet = (a: number, b: number) => {
      const points: number[] = [], faces: number[] = [];
      for (let i = 0; i <= a; i++) for (let j = 0; j <= b; j++) points.push(-1 + 2 * i / a, -1 + 2 * j / b);
      for (let i = 0; i < a; i++) for (let j = 0; j < b; j++) {
        const p = i * (b + 1) + j;
        faces.push(p, p + b + 1, p + 1, p + 1, p + b + 1, p + b + 2);
      }
      return { points: new Float32Array(points), faces: new Uint16Array(faces) };
    };
    const surface = (a: number, b: number) => {
      const { points, faces } = sheet(a, b);
      const vao = make(gl.createVertexArray());
      gl.bindVertexArray(vao);
      buffer(gl.ARRAY_BUFFER, points);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      buffer(gl.ELEMENT_ARRAY_BUFFER, faces);
      return { vao, count: faces.length };
    };
    const dome = surface(18, 44), ribbon = surface(40, 6);
    gl.bindVertexArray(null);

    const atlasSize = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE) as number, matchMedia('(min-width: 1024px)').matches ? 4096 : 2048);
    const texture = () => {
      const made = make(gl.createTexture());
      gl.bindTexture(gl.TEXTURE_2D, made);
      for (const axis of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, axis, gl.CLAMP_TO_EDGE);
      for (const way of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, way, gl.LINEAR);
      return made;
    };
    const atlas = texture();
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, atlasSize, atlasSize);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    const atlasTarget = make(gl.createFramebuffer());
    gl.bindFramebuffer(gl.FRAMEBUFFER, atlasTarget);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, atlas, 0);
    gl.drawBuffers([gl.NONE]);
    const raw = make(gl.createSampler());
    gl.samplerParameteri(raw, gl.TEXTURE_COMPARE_MODE, gl.NONE);
    gl.samplerParameteri(raw, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.samplerParameteri(raw, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    const half = texture();
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, SOFT, SOFT);
    const softTarget = make(gl.createFramebuffer());
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    const looseMesh = this.mesh(8, 4);
    const looseVao = make(gl.createVertexArray());
    gl.bindVertexArray(looseVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, looseMesh.vertices);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, looseMesh.indices);
    const looseBuffer = make(gl.createBuffer());
    gl.bindBuffer(gl.ARRAY_BUFFER, looseBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.looseData.byteLength, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 4; i++) {
      gl.enableVertexAttribArray(i + 1);
      gl.vertexAttribPointer(i + 1, 4, gl.FLOAT, false, LOOSE_FLOATS * 4, i * 16);
      gl.vertexAttribDivisor(i + 1, 1);
    }
    gl.bindVertexArray(null);

    const P = (vertex: string, fragment: string) => new Program(gl, vertex, fragment);
    return {
      petal: P(glsl.PETAL_VS, glsl.PETAL_FS), petalDepth: P(glsl.PETAL_DEPTH_VS, glsl.DEPTH_FS),
      core: P(glsl.CORE_VS, glsl.PETAL_FS), coreDepth: P(glsl.CORE_VS, glsl.DEPTH_FS),
      soft: P(glsl.SOFT_VS, glsl.SOFT_FS), wall: P(glsl.WALL_VS, glsl.WALL_FS), loose: P(glsl.LOOSE_VS, glsl.PETAL_FS),
      stem: P(glsl.STEM_VS, glsl.STEM_FS),
      quad, quadBuffer, dome, ribbon, looseVao, looseBuffer, looseMesh, atlas, atlasTarget, atlasSize, raw, half, softTarget,
    };
  }

  /** A petal's own grid: closer rows towards the foot and the tip, where it bends most. */
  private mesh(along: number, across: number): Mesh {
    const key = `${along}/${across}`, known = this.meshes.get(key);
    if (known) return known;
    const gl = this.gl, points: number[] = [], faces: number[] = [];
    for (let i = 0; i <= along; i++) {
      const u = (1 - Math.cos(Math.PI * i / along)) * 0.45 + 0.1 * i / along;
      for (let j = 0; j <= across; j++) points.push(u, -1 + 2 * j / across);
    }
    for (let i = 0; i < along; i++) for (let j = 0; j < across; j++) {
      const p = i * (across + 1) + j;
      faces.push(p, p + across + 1, p + 1, p + 1, p + across + 1, p + across + 2);
    }
    gl.bindVertexArray(null);
    const vertices = gl.createBuffer(), indices = gl.createBuffer();
    if (!vertices || !indices) throw new Error('WebGL ran out of room');
    gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(points), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(faces), gl.STATIC_DRAW);
    const made = { vertices, indices, count: faces.length };
    this.meshes.set(key, made);
    return made;
  }

  /** Splits a flower into runs of petals by their size on screen, so small ones cost little. */
  private split(bloom: Bloom) {
    const gl = this.gl, size = bloom.r * this.scale;
    if (bloom.ranges.length && Math.abs(size - bloom.rangesFor) < bloom.rangesFor * 0.2) return;
    for (const range of bloom.ranges) gl.deleteVertexArray(range.vao);
    bloom.ranges = [];
    bloom.rangesFor = size;
    if (!bloom.buffers) {
      const state = gl.createBuffer(), tint = gl.createBuffer();
      if (!state || !tint) return;
      gl.bindBuffer(gl.ARRAY_BUFFER, state);
      gl.bufferData(gl.ARRAY_BUFFER, bloom.state, gl.DYNAMIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, tint);
      gl.bufferData(gl.ARRAY_BUFFER, bloom.tints, gl.DYNAMIC_DRAW);
      bloom.buffers = { state, tint };
    }
    const s = bloom.species, n = bloom.room, fd = s.zone[0];
    const long = (i: number) => {
      const f = s.ring ? 1 : (i + 0.5) / n, ray = f >= fd;
      const k = ray ? (f - fd) / Math.max(1 - fd, 1e-4) : f / Math.max(fd, 1e-4), q = ray ? s.rays[0] : s.disc[0];
      return (q[0] + (q[1] - q[0]) * k ** s.grow[0]) * size;
    };
    const level = (i: number) => { const l = long(i); return l < 18 ? 0 : l < 56 ? 1 : l < 170 ? 2 : 3; };
    const grids = [[3, 2], [6, 2], [10, 4], [22, 8]] as const;
    let first = 0;
    for (let i = 1; i <= n; i++) {
      if (i < n && level(i) === level(first)) continue;
      const [rows, columns] = grids[level(first)], mesh = this.mesh(rows, columns), vao = gl.createVertexArray();
      if (!vao) return;
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vertices);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.indices);
      gl.bindBuffer(gl.ARRAY_BUFFER, bloom.buffers.state);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, first * 16);
      gl.vertexAttribDivisor(1, 1);
      gl.bindBuffer(gl.ARRAY_BUFFER, bloom.buffers.tint);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 0, first * 4);
      gl.vertexAttribDivisor(2, 1);
      bloom.ranges.push({ first, count: i - first, vao, mesh });
      first = i;
    }
    gl.bindVertexArray(null);
  }

  private resize() {
    const width = document.documentElement.clientWidth;
    this.unit = parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 || 1;
    // A phone's toolbar changes the height while scrolling. Only grow for it.
    const height = width === this.width ? Math.max(this.height, innerHeight + MARGIN * 2) : innerHeight + MARGIN * 2;
    this.scale = Math.min(devicePixelRatio || 1, 3) * this.quality;
    const w = Math.round(width * this.scale), h = Math.round(height * this.scale);
    if (w === this.canvas.width && h === this.canvas.height && height === this.height) return;
    this.width = width;
    this.height = height;
    this.canvas.width = w;
    this.canvas.height = h;
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    this.scroll = -1;
  }

  // Adding and removing ------------------------------------------------------------------------

  add(element: Element, options: BloomOptions): Bloom {
    const bloom = new Bloom(element, { ...options, grown: options.grown || this.still });
    this.blooms.push(bloom);
    this.wake();
    return bloom;
  }

  remove(bloom: Bloom) {
    const at = this.blooms.indexOf(bloom), gl = this.gl;
    if (at < 0) return;
    this.blooms.splice(at, 1);
    for (const range of bloom.ranges) gl.deleteVertexArray(range.vao);
    if (bloom.buffers) { gl.deleteBuffer(bloom.buffers.state); gl.deleteBuffer(bloom.buffers.tint); }
    gl.deleteTexture(bloom.soft);
    this.wake();
  }

  stem(stem: Omit<Stem, 'grown' | 'line'>): Stem {
    const made = { ...stem, grown: this.still ? stem.goal : 0, line: null };
    this.stems.push(made);
    this.wake();
    return made;
  }

  /** Lets something else draw itself with the flowers. */
  invite(guest: Guest) {
    this.guests.push(guest);
    this.wake();
  }

  /** Keeps drawing every frame for a while. */
  busy(ms: number) {
    this.busyUntil = performance.now() + ms;
    this.wake();
  }

  /** Takes a petal off a flower and lets it fall. */
  drop(bloom: Bloom, index: number, options: { regrowAfter?: number; floor?: number; push?: number } = {}): boolean {
    const line = bloom.petalLine(index);
    if (options.regrowAfter !== undefined && !bloom.pick(index, options.regrowAfter)) return false;
    this.wake();
    if (this.still || this.loose.length >= LOOSE_ROOM - 80 || !bloom.near) return true;
    const [fx, fy, fz] = line.from, [tx, ty, tz] = line.to, l = Math.hypot(tx - fx, ty - fy, tz - fz) || 1;
    const dir: [number, number, number] = [(tx - fx) / l, -(ty - fy) / l, (tz - fz) / l];
    const f = (index + 0.5) / bloom.room, s = bloom.species, at = index * 4;
    const own = bloom.tints[at + 3] ? `#${[0, 1, 2].map((i) => bloom.tints[at + i].toString(16).padStart(2, '0')).join('')}` : s.colours[f > 0.6 ? 6 : 5];
    const width = s.rays[0][2] + (s.rays[0][3] - s.rays[0][2]) * f ** s.grow[1], size = Math.max(line.size * 0.86, 7);
    this.loose.push({
      x: bloom.x + fx, y: bloom.y + this.top + fy, z: fz + 40, size, q: facing(dir),
      shape: [clamp(width * bloom.r / size, 0.12, 0.6), 0.5, 0.45, s.rays[2][3]], colour: own,
      vx: dir[0] * 60 + (hash(index) - 0.5) * 120 + (options.push ?? 0), vy: -80 - hash(index + 5) * 120,
      spin: [(hash(index + 1) - 0.5) * 7, (hash(index + 2) - 0.5) * 7, (hash(index + 3) - 0.5) * 4], life: 7, floor: options.floor ?? Infinity,
    });
    return true;
  }

  /** Everything finished growing and nothing in the air, at full resolution. For captures. */
  settle() {
    this.quality = 1;
    this.slow = -1e9;
    this.resize();
    for (const bloom of this.blooms) bloom.finish();
    for (const stem of this.stems) stem.grown = stem.goal;
    for (const guest of this.guests) guest.finish();
    this.loose.length = 0;
    this.wake();
  }

  /** Draws at once instead of on the next frame, so a picture can be taken. */
  paint() {
    this.follow();
    this.measure();
    this.advance(0.016, false);
    this.draw();
  }

  // The loop ----------------------------------------------------------------------------------

  wake() {
    if (!this.frame && document.visibilityState === 'visible') this.frame = requestAnimationFrame(this.tick);
  }

  stop() {
    cancelAnimationFrame(this.frame);
    this.frame = -1;
  }

  private readonly tick = (now: number) => {
    this.frame = 0;
    if (document.visibilityState !== 'visible') { this.last = 0; return; }
    const real = this.last ? clamp((now - this.last) / 1000, 0.001, 1) : 0.016, dt = Math.min(real, 0.05);
    const scrolled = this.follow();
    const touched = now - this.mouse.at < 1400;
    const active = scrolled || touched || now < this.busyUntil || this.blooms.some((b) => b.near && (b.growing || b.fold !== b.foldGoal)) || this.loose.length > 0;
    // At rest the petals only breathe: every other frame is enough.
    this.skip = !active && !this.skip;
    const near = this.measure();
    if (near && !this.skip) {
      this.pace(now, active);
      this.advance(dt, touched, real);
      this.draw();
      this.onFrame?.(dt);
    } else if (!near && this.drawn) {
      // The canvas has moved on, so what it shows is no longer where it belongs.
      this.clear();
    }
    if (!this.skip) this.last = now;
    // With reduced motion there is nothing to breathe, only a petal to grow back.
    if (near && (!this.still || this.blooms.some((bloom) => bloom.near && bloom.growing))) this.wake();
    else this.last = 0;
  };

  /** Keeps the canvas over the part of the page on screen. It scrolls with the page in between. */
  private follow(): boolean {
    const y = scrollY;
    if (y === this.scroll) return false;
    this.scroll = y;
    const page = document.documentElement.scrollHeight;
    this.top = Math.round(clamp(y - (this.height - innerHeight) / 2, 0, Math.max(0, page - this.height)));
    this.canvas.style.transform = `translate3d(0, ${this.top}px, 0)`;
    return true;
  }

  private measure(): boolean {
    let busy = this.loose.length > 0;
    const shift = this.scroll - this.top;
    const place = (thing: { element: Element; x: number; y: number; r: number; near: boolean }, size: number) => {
      const box = thing.element.getBoundingClientRect();
      thing.r = Math.min(box.width, box.height) / 2 * size;
      thing.x = box.left + box.width / 2;
      thing.y = box.top + box.height / 2 + shift;
      thing.near = thing.r > 1 && thing.y > -thing.r * 1.5 && thing.y < this.height + thing.r * 1.5;
      busy ||= thing.near;
    };
    for (const bloom of this.blooms) { place(bloom, bloom.species.size); bloom.page = (bloom.x + bloom.y + this.top) * 0.01; if (bloom.near) bloom.land(shift); }
    for (const guest of this.guests) place(guest, 1);
    for (const stem of this.stems) {
      const path = stem.goal > 0 || stem.grown > 0.01 ? stem.path() : null, ys = path?.map((p) => p.y - this.top) ?? [];
      stem.line = path && Math.max(...ys) > -60 && Math.min(...ys) < this.height + 60 ? path.flatMap((p, i) => [p.x, ys[i]]) : null;
      busy ||= stem.line !== null;
    }
    return busy;
  }

  /**
   * Fits the resolution to the machine, never the number of petals. It goes down while frames come too slowly and
   * back up once they do not, but no higher than what was too slow before. A single hitch counts for nothing.
   */
  private pace(now: number, active: boolean) {
    const took = now - this.last;
    if (!active || !this.last || this.slow < 0 || took > 120) return;
    this.slow += took;
    if (++this.counted < 45) return;
    const mean = this.slow / this.counted;
    this.slow = this.counted = 0;
    const least = Math.max(0.5, 0.8 * Math.min(1, 1920 / this.width) / Math.min(devicePixelRatio || 1, 3));
    if (mean > 23 && this.quality > least) {
      this.best = this.quality * 0.9;
      this.quality = Math.max(least, this.quality * 0.8);
    } else if (mean < 17.5 && this.quality < this.best) this.quality = Math.min(this.best, this.quality * 1.15);
    else return;
    this.resize();
  }

  private advance(dt: number, touched: boolean, real = dt) {
    this.time += dt;
    const shift = this.scroll - this.top;
    this.pointer.x = this.mouse.x;
    this.pointer.y = this.mouse.y + shift;
    this.pointer.live = touched ? 1 : 0;
    const px = this.mouse.x / innerWidth * 2 - 1, py = this.mouse.y / innerHeight * 2 - 1, w = this.still ? 0 : 1;
    const goal = [-0.42 + px * 0.26 * w, 0.62 - py * 0.2 * w, 0.66], a = 1 - Math.exp(-dt * 2.5);
    const l = this.light.map((v, i) => v + (goal[i] - v) * a), n = Math.hypot(l[0], l[1], l[2]);
    this.light = [l[0] / n, l[1] / n, l[2] / n];
    for (const bloom of this.blooms) {
      if (!bloom.near) continue;
      bloom.face(dt, this.pointer, this.time, this.still);
      bloom.step(dt, this.pointer, this.still, real);
    }
    for (const stem of this.stems) stem.grown += (stem.goal - stem.grown) * (this.still ? 1 : 1 - Math.exp(-dt * 3.4));
    for (const guest of this.guests) if (guest.near) guest.step(dt);
    this.fall(dt);
  }

  private fall(dt: number) {
    for (let i = this.loose.length - 1; i >= 0; i--) {
      const p = this.loose[i];
      p.life -= dt;
      const down = p.y >= p.floor;
      if (p.life <= 0 && p.floor === Infinity || p.y - this.top > this.height + 200) { this.loose.splice(i, 1); continue; }
      if (down) continue;
      const t = this.time * 3.1 + i * 1.3;
      p.vy += (620 - p.vy * 2.6) * dt;
      p.vx += (Math.sin(t) * 260 - p.vx * 1.6) * dt;
      p.x += p.vx * dt;
      p.y = Math.min(p.floor, p.y + p.vy * dt);
      const q = new Float32Array(p.q);
      spun(q, 0, p.spin[0] * dt, p.spin[1] * dt, p.spin[2] * dt);
      p.q = [q[0], q[1], q[2], q[3]];
    }
  }

  // Drawing -----------------------------------------------------------------------------------

  private draw() {
    const gl = this.gl, kit = this.kit;
    const seen = this.blooms.filter((bloom) => bloom.near && bloom.begun);
    for (const bloom of seen) {
      this.split(bloom);
      if (!bloom.buffers) continue;
      if (bloom.dirty) { gl.bindBuffer(gl.ARRAY_BUFFER, bloom.buffers.state); gl.bufferSubData(gl.ARRAY_BUFFER, 0, bloom.state); bloom.dirty = false; }
      if (bloom.tintDirty) { gl.bindBuffer(gl.ARRAY_BUFFER, bloom.buffers.tint); gl.bufferSubData(gl.ARRAY_BUFFER, 0, bloom.tints); bloom.tintDirty = false; }
    }
    const frame = lightFrame(this.light);
    this.shadows(seen, frame);
    this.clear();
    this.drawn = true;
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.drawStems();
    for (const guest of this.guests) if (guest.near) guest.draw();
    gl.activeTexture(gl.TEXTURE0);
    seen.forEach((bloom, i) => this.drawBloom(bloom, frame, 1 - (i + 1) / (seen.length + 1), 1 - i / (seen.length + 1)));
    this.drawLoose(frame);
    gl.bindVertexArray(null);
  }

  private clear() {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.depthMask(true);
    gl.depthRange(0, 1);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    this.drawn = false;
  }

  private shape(program: Program, bloom: Bloom) {
    return program.list('uS', 4, bloom.numbers).frame('uRot', bloom.rotation).set('uN', bloom.room).set('uTime', this.still ? 0 : this.time)
      .set('uSpin', bloom.spin).set('uFold', bloom.fold);
  }

  private petals(program: Program, bloom: Bloom) {
    const gl = this.gl;
    for (const range of bloom.ranges) {
      if (range.first >= bloom.petals && !bloom.growing) break;
      program.int('uFirst', range.first);
      gl.bindVertexArray(range.vao);
      gl.drawElementsInstanced(gl.TRIANGLES, range.mesh.count, gl.UNSIGNED_SHORT, 0, range.count);
    }
  }

  /** What the light sees of every flower, side by side in one texture, then a soft copy for the wall. */
  private shadows(seen: readonly Bloom[], frame: Mat3) {
    const gl = this.gl, { petalDepth, coreDepth, soft, dome, atlasSize } = this.kit;
    const sizes = seen.map((bloom) => clamp(2 ** Math.ceil(Math.log2(bloom.r * this.scale * 2)), 128, atlasSize / 2));
    const order = seen.map((_, i) => i).sort((a, b) => sizes[b] - sizes[a]);
    for (let shrink = 1; ; shrink /= 2) {
      let x = 0, y = 0, row = 0, fits = true;
      for (const i of order) {
        const s = Math.max(64, sizes[i] * shrink);
        if (x + s > atlasSize) { x = 0; y += row; row = 0; }
        if (y + s > atlasSize) { fits = false; break; }
        seen[i].atlas = [x, y, s];
        x += s;
        row = Math.max(row, s);
      }
      if (fits || shrink < 0.05) break;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.kit.atlasTarget);
    gl.viewport(0, 0, atlasSize, atlasSize);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.depthRange(0, 1);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1.5, 2);
    for (const bloom of seen) {
      gl.viewport(bloom.atlas[0], bloom.atlas[1], bloom.atlas[2], bloom.atlas[2]);
      const scale = 1 / bloom.species.reach;
      this.shape(petalDepth.use(), bloom).frame('uLightRot', frame).set('uLightScale', scale);
      this.petals(petalDepth, bloom);
      coreDepth.use().list('uS', 4, bloom.numbers).frame('uRot', bloom.rotation).frame('uLightRot', frame).set('uLightScale', scale).int('uDepth', 1);
      gl.bindVertexArray(dome.vao);
      gl.drawElements(gl.TRIANGLES, dome.count, gl.UNSIGNED_SHORT, 0);
    }
    gl.disable(gl.POLYGON_OFFSET_FILL);

    gl.disable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.kit.softTarget);
    gl.viewport(0, 0, SOFT, SOFT);
    gl.bindVertexArray(this.kit.quad);
    gl.activeTexture(gl.TEXTURE0);
    for (const bloom of seen) {
      if (bloom.soft && bloom.softAge++ % 6 !== 0) continue;
      if (!bloom.soft) {
        bloom.soft = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, bloom.soft);
        gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, SOFT, SOFT);
        for (const [key, value] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]] as const) gl.texParameteri(gl.TEXTURE_2D, key, value);
      }
      const [x, y, s] = bloom.atlas, spread = 0.55 / SOFT;
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.kit.half, 0);
      gl.bindTexture(gl.TEXTURE_2D, this.kit.atlas);
      gl.bindSampler(0, this.kit.raw);
      soft.use().int('uTex', 0).int('uRaw', 1).set('uFrom', s / atlasSize, x / atlasSize, y / atlasSize, 1 / bloom.species.reach)
        .set('uWall', frame[6], frame[7], frame[8], bloom.species.wall).set('uStep', spread, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.bindSampler(0, null);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, bloom.soft, 0);
      gl.bindTexture(gl.TEXTURE_2D, this.kit.half);
      soft.int('uRaw', 0).set('uStep', 0, spread);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  }

  private drawBloom(bloom: Bloom, frame: Mat3, near: number, far: number) {
    const gl = this.gl, { wall, core, petal, dome, atlasSize } = this.kit;
    const view = [bloom.x / this.width * 2 - 1, 1 - bloom.y / this.height * 2, bloom.r / this.width * 2, bloom.r / this.height * 2];
    const s = bloom.species, scale = 1 / s.reach, [ax, ay, as] = bloom.atlas;
    gl.enable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.bindTexture(gl.TEXTURE_2D, bloom.soft);
    wall.use().list('uView', 4, view).set('uPlane', s.wall).set('uPersp', PERSPECTIVE).set('uReach', 2.4).frame('uLightRot', frame)
      .set('uLightScale', scale).int('uTex', 0);
    gl.enable(gl.SCISSOR_TEST);
    gl.bindVertexArray(this.kit.quad);
    for (const { shadow, depth, ...floor } of bloom.floors) {
      const top = clamp(floor.top, 0, this.height), bottom = clamp(floor.bottom, 0, this.height);
      if (bottom <= top) continue;
      const low = Math.round((this.height - bottom) * this.scale), high = Math.round((this.height - top) * this.scale);
      gl.scissor(0, low, this.canvas.width, high - low);
      wall.set('uCol', shadow[0], shadow[1], shadow[2], depth);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.depthRange(near, far);
    gl.bindTexture(gl.TEXTURE_2D, this.kit.atlas);
    for (const program of [core, petal]) {
      program.use().list('uS', 4, bloom.numbers).list('uView', 4, view).set('uPersp', PERSPECTIVE).list('uC', 3, bloom.colours)
        .list('uAmb', 3, bloom.bounce).set('uSky', 0.55, 0.55, 0.55).set('uLight', 1.05, 1, 0.94).list('uL', 3, this.light)
        .frame('uLightRot', frame).set('uLightScale', scale).set('uAtlas', as / atlasSize, ax / atlasSize, ay / atlasSize, 3.5 / atlasSize)
        .int('uShadow', 0).set('uLit', 1);
      if (program === petal) { this.shape(petal, bloom); this.petals(petal, bloom); continue; }
      core.frame('uRot', bloom.rotation).int('uDepth', 0);
      gl.bindVertexArray(dome.vao);
      gl.drawElements(gl.TRIANGLES, dome.count, gl.UNSIGNED_SHORT, 0);
    }
    gl.depthRange(0, 1);
  }

  private drawStems() {
    const gl = this.gl, { stem: program, ribbon } = this.kit;
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.bindVertexArray(ribbon.vao);
    for (const stem of this.stems) {
      if (stem.grown < 0.01 || !stem.line) continue;
      const ground = GROUNDS[stem.ground] ?? GROUNDS.rose;
      const dark = linear(ground.shadow).map((c) => c ** (1 / 2.2));
      program.use().list('uP', 2, stem.line).set('uPx', this.width, this.height).set('uCol', ...linear(stem.colour)).list('uAmb', 3, linear(ground.bounce))
        .list('uL', 3, this.light);
      for (const pass of [0, 1]) {
        const [a, b] = stem.width.map((w) => w * this.unit);
        program.set('uW', a, b, stem.grown, pass ? 0 : a * 1.6).set('uOff', pass ? 0 : a * 1.5 + 4, pass ? 0 : a * 2 + 7)
          .set('uShade', dark[0], dark[1], dark[2], ground.depth * 0.75);
        gl.drawElements(gl.TRIANGLES, ribbon.count, gl.UNSIGNED_SHORT, 0);
      }
    }
    gl.disable(gl.BLEND);
  }

  private drawLoose(frame: Mat3) {
    const all = this.loose.slice(0, LOOSE_ROOM);
    if (!all.length) return;
    const gl = this.gl, { loose: program } = this.kit, data = this.looseData;
    all.forEach((p, i) => {
      const n = parseInt(p.colour.slice(1), 16);
      const shrink = p.floor === Infinity ? clamp(p.life, 0, 1) : 1;
      data.set([p.x, p.y - this.top, p.z, p.size * shrink, ...p.q, ...p.shape, ((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, 1], i * LOOSE_FLOATS);
    });
    gl.bindBuffer(gl.ARRAY_BUFFER, this.kit.looseBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, all.length * LOOSE_FLOATS);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.depthRange(0, 0.001);
    const plain = new Float32Array(48);
    plain.set([0.35, 0.05, 0.1, 0.7], 40);
    plain[44] = 0.38;
    program.use().set('uPx', this.width, this.height).list('uS', 4, plain).list('uC', 3, new Float32Array(21).fill(1)).set('uAmb', 0.42, 0.24, 0.3)
      .set('uSky', 0.48, 0.44, 0.46).set('uLight', 0.86, 0.82, 0.78).list('uL', 3, this.light).frame('uLightRot', frame).set('uLit', 0).int('uShadow', 0);
    gl.bindVertexArray(this.kit.looseVao);
    gl.drawElementsInstanced(gl.TRIANGLES, this.kit.looseMesh.count, gl.UNSIGNED_SHORT, 0, all.length);
    gl.depthRange(0, 1);
  }
}

/** The turn that points a petal along a direction, its face to the reader. */
function facing(d: readonly [number, number, number]): [number, number, number, number] {
  const angle = Math.atan2(d[1], d[0]), lean = Math.asin(clamp(d[2], -1, 1));
  const [c, s, k, l] = [Math.cos(angle / 2), Math.sin(angle / 2), Math.cos(-lean / 2), Math.sin(-lean / 2)];
  return [-s * l, c * l, s * k, c * k];
}

/** Turns a quaternion in place by small angles. */
export function spun(q: Float32Array, at: number, x: number, y: number, z: number) {
  const [a, b, c, w] = [q[at], q[at + 1], q[at + 2], q[at + 3]];
  const n = [a + (x * w + y * c - z * b) / 2, b + (y * w + z * a - x * c) / 2, c + (z * w + x * b - y * a) / 2, w - (x * a + y * b + z * c) / 2];
  const length = Math.hypot(n[0], n[1], n[2], n[3]);
  for (let i = 0; i < 4; i++) q[at + i] = n[i] / length;
}
