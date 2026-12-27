import { webgl } from './field-gl.js';
import { software } from './field-2d.js';

const yieldTurn = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
// Midpoint integration of three continuous chaotic systems. Each tracer has a
// persistent address on all three orbits and in the five navigation shapes.
type V = [number, number, number];
const { cos, sin, PI, max, min, sqrt, exp, abs, floor } = Math;
const clamp = (v: number) => max(0, min(1, v));
const tau = 2 * PI,
  size = 65536;
type System = (x: number, y: number, z: number) => V;
async function integrate(orbit: Float32Array, rate: System, h: number, project: System) {
  let start = performance.now();
  let x = 0.57,
    y = -0.41,
    z = 0.8;
  for (let i = -3000; i < size; i++) {
    const [a, b, c] = rate(x, y, z);
    const [u, v, w] = rate(x + (a * h) / 2, y + (b * h) / 2, z + (c * h) / 2);
    x += u * h;
    y += v * h;
    z += w * h;
    if (i >= 0) {
      const p = project(x, y, z);
      orbit[i * 3] = p[0];
      orbit[i * 3 + 1] = p[1];
      orbit[i * 3 + 2] = p[2];
    }
    if (!(i & 4095) && performance.now() - start > 5) {
      await yieldTurn();
      start = performance.now();
    }
  }
}
const systems = [
  (orbit: Float32Array) =>
    integrate(
      orbit,
      (x, y, z) => [10 * (y - x), x * (28 - z) - y, x * y - (8 * z) / 3],
      0.0035,
      (x, y, z) => [(x + y) * 0.028, (25 - z) * 0.036, (y - x) * 0.06],
    ),
  (orbit: Float32Array) =>
    integrate(
      orbit,
      (x, y, z) => [
        (z - 0.7) * x - 3.5 * y,
        3.5 * x + (z - 0.7) * y,
        0.6 + 0.95 * z - z ** 3 / 3 - (x * x + y * y) * (1 + 0.25 * z) + 0.1 * z * x ** 3,
      ],
      0.018,
      (x, y, z) => [x * 0.94, (0.43 - z) * 0.74, y * 0.84],
    ),
  (orbit: Float32Array) =>
    integrate(
      orbit,
      (x, y, z) => [sin(y) - 0.208186 * x, sin(z) - 0.208186 * y, sin(x) - 0.208186 * z],
      0.08,
      (x, y, z) => [(x - y) * 0.22, (x + y - 2 * z) * 0.134, (x + y + z) * 0.18],
    ),
];
function node(i: number, u: number, v: number): V {
  const a = tau * u,
    b = tau * v;
  if (i === 0) return [cos(a) * (0.65 + 0.31 * cos(b)), sin(a) * (0.65 + 0.31 * cos(b)), sin(b) * 0.31];
  if (i === 1) return [cos(a) * sin(b), sin(a) * sin(b), cos(b)];
  if (i === 2) {
    const d = [0.65, u * 1.3 - 0.65, v * 1.3 - 0.65],
      j = (u * 6) | 0;
    d[0] *= j % 2 ? 1 : -1;
    d[1] = (u * 6 - j) * 1.3 - 0.65;
    return [d[j % 3], d[(j + 1) % 3], d[(j + 2) % 3]];
  }
  if (i === 3) return [0.6 * cos(a * 2) + 0.11 * cos(b), 2 * u - 1, 0.6 * sin(a * 2) + 0.11 * sin(b)];
  return [cos(a) * (0.25 + 0.7 * v), sin(a) * (0.25 + 0.7 * v), 0.6 * sin(3 * a)];
}

// Build all three paths before animation starts. Switching systems then costs
// three uniforms, even on the first swipe. Yield between chunks on slow CPUs.
async function prepare() {
  const orbits = new Float32Array(size * 3 * systems.length);
  for (const [i, system] of systems.entries()) await system(orbits.subarray(i * size * 3));
  let seed = 37;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const particles = new Float32Array(90000 * 8);
  let start = performance.now();
  for (let j = 0; j < particles.length; j += 8) {
    const u = random(),
      v = random(),
      a = random() * tau;
    const r = (0.0005 + 0.15 * random() ** 7) * sqrt(-2 * Math.log(max(0.0001, random())));
    const group = (j / 8) % 5;
    particles[j] = floor(u * size);
    particles[j + 1] = r * cos(a);
    particles[j + 2] = r * sin(a);
    particles[j + 3] = 0.36 + 1.7 * random() ** 2;
    particles.set(node(group, u, v), j + 4);
    particles[j + 7] = group;
    if (!(j & 32767) && performance.now() - start > 5) {
      await yieldTurn();
      start = performance.now();
    }
  }
  return { particles, orbits };
}

export type Field = Awaited<ReturnType<typeof prepare>>;
export interface View {
  weights: Float32Array;
  offsets: Float32Array;
  centers: Float32Array;
  turns: Float32Array;
  camera: Float32Array;
  pointer: Float32Array;
  orbit: Float32Array;
  scale: number;
  zoom: number;
  morph: number;
  highlight: number;
  over: number;
  primary: number;
  exposure: number;
  trail: number;
  pixelRatio: number;
  count: number;
}
export type Render = (view: View) => void;

export async function mount(scene: HTMLElement, reduced: MediaQueryList) {
  let canvas = scene.querySelector('canvas')!;
  // Let the graphics driver compile while the orbit tables are being built.
  const setup = webgl(canvas).catch(() => undefined);
  const data = await prepare();
  const menu = document.querySelector<HTMLElement>('#nav-sheet')!;
  const links = [...menu.querySelectorAll<HTMLElement>('[data-section-link]')];
  const switcher = scene.querySelector<HTMLElement>('[data-fields]');
  const frameBox = scene.querySelector<HTMLElement>('.hero__orbit');
  // Center and half-extents in drawing-buffer pixels, shared by both renderers.
  const orbit = new Float32Array(4);
  const buttons = [...scene.querySelectorAll<HTMLButtonElement>('[data-fields] button')];
  let alive = false,
    dirty = true,
    last = 0,
    raf = 0,
    time = 0,
    map = 0;
  let over = -1,
    drag = 0,
    px = 0,
    py = 0,
    force = 0,
    inside = false;
  let start: { x: number; y: number; value: number } | undefined;
  const weights = new Float32Array([1, 0, 0]),
    offsets = new Float32Array(3);
  const centers = new Float32Array(15),
    radii = new Float32Array(5),
    turns = new Float32Array(10);
  const camera = new Float32Array(4),
    pointer = new Float32Array(4);
  let active = 0;
  const still = () => reduced.matches || document.documentElement.hasAttribute('data-paused');
  const show = (i: number) => {
    const next = (i + 3) % 3;
    if (next === active || !buttons.length) return;
    buttons[active].setAttribute('aria-pressed', 'false');
    buttons[next].setAttribute('aria-pressed', 'true');
    active = next;
    schedule();
  };

  // Read geometry only when it can change, never once per pointer event or
  // per rotating shape. A short viewport can scroll the menu independently.
  let bounds: DOMRect | undefined;
  let linksDirty = true;
  const surface = () => (bounds ??= canvas.getBoundingClientRect());
  function layout() {
    bounds = undefined;
    linksDirty = true;
    schedule();
  }
  function locateLinks(w: number, h: number) {
    linksDirty = false;
    const area = surface();
    const phone = innerWidth < 760;
    for (const [i, link] of links.entries()) {
      const r = link.getBoundingClientRect();
      centers[i * 3] = ((r.x - area.x + r.width * (phone ? 0.22 : 0.5)) * w) / area.width;
      centers[i * 3 + 1] = ((r.y - area.y + r.height * (phone ? 0.5 : 0.36)) * h) / area.height;
      radii[i] = (min(r.width, r.height) * w) / area.width;
    }
  }
  let pixelRatio = 1,
    quality = 1,
    misses = 0,
    windowStart = 0;
  const sizing = new ResizeObserver(() => {
    dirty = true;
    layout();
  });
  function observeSize() {
    sizing.observe(canvas);
    if (frameBox) sizing.observe(frameBox);
  }
  let render: Render | undefined;
  let accelerated = false;
  function fallback() {
    // A canvas that acquired WebGL cannot be reused for 2D. Keep the same
    // gesture handlers on the scene, including after losing a GPU context.
    sizing.disconnect();
    const next = canvas.cloneNode() as HTMLCanvasElement;
    canvas.replaceWith(next);
    canvas = next;
    start = undefined;
    inside = false;
    accelerated = false;
    render = software(canvas, data);
    quality = 1;
    scene.removeAttribute('data-painted');
    if (!render) {
      canvas.hidden = true;
      if (switcher) switcher.hidden = true;
      return;
    }
    dirty = true;
    observeSize();
    layout();
  }
  try {
    render = (await setup)?.(data);
  } catch {
    // A browser can support WebGL but reject a particular shader/target.
  }
  if (render) {
    accelerated = true;
    canvas.addEventListener('webglcontextlost', fallback, { once: true });
    observeSize();
  } else {
    fallback();
    if (!render) return;
  }

  buttons.forEach((button, i) => button.addEventListener('click', () => show(i)));
  links.forEach((el, i) => {
    for (const type of ['focus', 'pointerenter'])
      el.addEventListener(type, () => {
        over = i;
        schedule();
      });
    for (const type of ['blur', 'pointerleave'])
      el.addEventListener(type, () => {
        over = -1;
        schedule();
      });
  });
  function point(e: PointerEvent) {
    const r = surface();
    px = (e.clientX - r.left) / r.width;
    py = (e.clientY - r.top) / r.height;
    inside = true;
    if (start) drag = start.value + (px - start.x) * 5;
    schedule();
  }
  scene.addEventListener('pointermove', point);
  scene.addEventListener('pointerleave', () => {
    inside = false;
  });
  scene.addEventListener('pointerdown', (e) => {
    if (e.target !== canvas || e.button || !e.isPrimary) return;
    canvas.setPointerCapture(e.pointerId);
    point(e);
    start = { x: px, y: py, value: drag };
  });
  scene.addEventListener('pointerup', (e) => {
    if (!start) return;
    point(e);
    const distance = px - start.x;
    if (abs(distance) > 0.105) show(active - Math.sign(distance));
    else if (abs(distance) < 0.012 && abs(py - start.y) < 0.012)
      document.querySelector<HTMLButtonElement>('[data-menu-toggle]')!.click();
    start = undefined;
    inside = false;
  });
  scene.addEventListener('lostpointercapture', () => {
    start = undefined;
    inside = false;
    schedule();
  });
  function schedule() {
    if (!raf && (alive || !menu.hidden) && !document.hidden) raf = requestAnimationFrame(frame);
  }

  function frame(now: number) {
    raf = 0;
    if (!render || document.hidden || (!alive && menu.hidden)) return;
    const stop = still(),
      elapsed = now - last,
      dt = stop ? 0 : min(0.055, elapsed / 1000);
    last = now;
    // Reduce work only under sustained pressure. A late callback followed
    // by a short one is ordinary timer jitter on iOS, not a lost refresh.
    if (!dt || now - windowStart > 750) {
      misses = 0;
      windowStart = now;
    } else if (elapsed > 25 && quality > 0.5 && ++misses >= 3) {
      quality *= 0.7;
      dirty = true;
      misses = 0;
      windowStart = now;
    }
    const resized = dirty;
    if (dirty) {
      dirty = false;
      const width = canvas.clientWidth,
        height = canvas.clientHeight;
      if (!width || !height) return;
      // Retina phones have three or more device pixels per CSS pixel.
      // Keep the typography native and cap the particle surface independently.
      const phone = min(width, height) < 600;
      const cap = accelerated ? (phone ? 840000 : 1640000) : phone ? 320000 : 540000;
      const scale = min(2, devicePixelRatio, sqrt(cap / (width * height))) * sqrt(quality);
      const w = max(1, Math.round(width * scale)),
        h = max(1, Math.round(height * scale));
      // A quality change resizes only the drawing buffer. Keep the diagram
      // aligned without asking the browser to measure the same links again.
      if (!linksDirty) {
        const sx = w / canvas.width, sy = h / canvas.height;
        for (let i = 0; i < links.length; i++) {
          centers[i * 3] *= sx;
          centers[i * 3 + 1] *= sy;
          centers[i * 3 + 2] *= sx;
          radii[i] *= sx;
        }
      }
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
      pixelRatio = w / width;
      // While the menu is open the canvas is fixed, but the orbit's layout
      // stays with the page. Keep its resting position independent of scroll.
      const area = frameBox ? scene.getBoundingClientRect() : surface();
      const box = frameBox?.getBoundingClientRect() ?? area;
      orbit[0] = ((box.left + box.width / 2 - area.left) * w) / area.width;
      orbit[1] = ((box.top + box.height / 2 - area.top) * h) / area.height;
      orbit[2] = (box.width * w) / (2 * area.width);
      orbit[3] = (box.height * h) / (2 * area.height);
    }
    const w = canvas.width,
      h = canvas.height,
      m = min(w, h);
    const ease = stop ? 1 : 1 - exp(-dt * 7);
    time += dt;
    if (!start) drag *= stop ? 0 : 1 - ease * 0.7;
    map += ((menu.hidden ? 0 : 1) - map) * ease;
    force += ((inside && !stop ? (start ? 2 : 1) : 0) - force) * ease;
    const turn = drag + 0.1 * sin(time * 0.4);
    const tilt = -0.28 + 0.055 * sin(time * 0.31);
    camera[0] = cos(turn);
    camera[1] = sin(turn);
    camera[2] = cos(tilt);
    camera[3] = sin(tilt);
    const scroll = stop || !menu.hidden || !scrollY ? 0 : clamp(-surface().top / surface().height);
    const morph = map * map * (3 - 2 * map),
      zoom = (1 - morph) * (1 + scroll * 0.6);
    pointer[0] = px * w;
    pointer[1] = py * h;
    pointer[2] = force * (1 - map);
    pointer[3] = 1 / (m * m * 0.015);
    if (!menu.hidden) {
      if (linksDirty) locateLinks(w, h);
      const highlight = stop ? 1 : 1 - exp(-dt * 11);
      for (let i = 0; i < links.length; i++) {
        const a = time * 0.44 + i;
        centers[i * 3 + 2] += (radii[i] * (over === i ? 0.465 : 0.355) - centers[i * 3 + 2]) * highlight;
        turns[i * 2] = cos(a);
        turns[i * 2 + 1] = sin(a);
      }
    }
    let primary = 0;
    for (let i = 0; i < 3; i++) {
      weights[i] += ((i === active ? 1 : 0) - weights[i]) * ease;
      if (weights[i] > weights[primary]) primary = i;
    }
    // The Aizawa and Thomas paths reach farther than Lorenz. Use this
    // frame's weights since reduced motion paints a switch in one frame.
    const scale = min(orbit[2] * 0.8, orbit[3] * 1.08) * (1 - 0.17 * weights[1] - 0.14 * weights[2]);
    offsets[0] = (time * 64) % size;
    offsets[1] = (time * 24) % size;
    offsets[2] = (time * 7) % size;
    const count = accelerated ? min(90000, floor(26000 * quality + w * h * 0.045)) : floor(24000 * quality);
    // Normalize the glow to the projected area. On short screens the orbit
    // occupies only a fraction of the canvas, while the menu still uses it all.
    const glow = ((6 * scale * scale) / count) ** 0.82 * 14;
    const menuGlow = ((w * h) / count) ** 0.67 * 5.25;
    const exposure = (glow + (menuGlow - glow) * morph) * (1 - 0.84 * scroll);
    const view = {
      weights,
      offsets,
      centers,
      turns,
      camera,
      pointer,
      scale,
      zoom,
      orbit,
      morph,
      over,
      highlight: map,
      primary,
      exposure,
      trail: weights[primary] ** 4 * (1 - morph) * (1 - scroll),
      pixelRatio,
      count,
    };
    if (resized && accelerated) {
      try {
        render(view);
      } catch {
        fallback();
        return;
      }
    } else render(view);
    if (!scene.hasAttribute('data-painted')) scene.setAttribute('data-painted', '');
    if (!stop) schedule();
  }
  new IntersectionObserver(([e]) => {
    alive = e.isIntersecting;
    schedule();
  }).observe(scene);
  new MutationObserver(layout).observe(menu, { attributes: true, attributeFilter: ['hidden'] });
  const linkSizing = new ResizeObserver(layout);
  for (const link of links) linkSizing.observe(link);
  menu.addEventListener('scroll', layout, { passive: true });
  addEventListener('scroll', layout, { passive: true });
  addEventListener('resize', layout);
  document.addEventListener('visibilitychange', schedule);
  document.addEventListener('motionchange', schedule);
  reduced.addEventListener('change', schedule);
  if (switcher) switcher.hidden = false;
  canvas.hidden = false;
}
