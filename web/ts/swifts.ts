// The coordinates are those of the Uptown drawing. Only the sky needs a drawing surface.
const LEFT = 600;
const WIDTH = 1000;
const HEIGHT = 520;
const COUNT = 820;
const TAU = Math.PI * 2;
const { sin, cos, min, max } = Math;
const clamp = (value: number) => min(1, max(0, value));
const smooth = (value: number) => clamp(value) ** 2 * (3 - 2 * clamp(value));

// Stratify points over five peaks and the curved lower band. Sorting the
// perches by longitude lets whole sections of the flock bank together.
function perches() {
  const points: { x: number; y: number }[] = [];
  // Distances from the central tip, then the height of each peak or valley.
  const peaks = [[0, -84], [52, 58], [87, -38], [123, 68], [190, -33]];
  for (let y = -84; y <= 160; y += 3) {
    for (let x = -190; x <= 190; x += 3) {
      const distance = Math.abs(x);
      const i = peaks.findIndex(([edge]) => distance <= edge);
      const [x0, y0] = peaks[max(0, i - 1)];
      const [x1, y1] = peaks[i];
      const top = y0 + (y1 - y0) * (distance - x0) / max(1, x1 - x0);
      const hem = 105 + 14 * (x / 155) ** 2;
      if (Math.abs(x) > 190 - (y + 34) * .23) continue;
      if ((y >= top && y < hem) || (y >= hem + 15 && y < hem + 36)) points.push({ x, y });
    }
  }
  points.sort((a, b) => a.x - b.x || a.y - b.y);
  return points;
}

function flock() {
  const targets = perches();
  // Fixed seed keeps the first flight and the spacing consistent on reloads.
  let seed = 37;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  return Array.from({ length: COUNT }, (_, i) => {
    const u = (i + random()) / COUNT;
    const target = targets[Math.floor(u * targets.length)];
    return {
      u, x: target.x * .91 + 1110 + random() * 3, y: target.y * .92 + 254 + random() * 3,
      angle: TAU * random(), phase: TAU * random(), rate: 13 + random() * 9,
      span: 4.2 + 5 * random() ** 2, radius: Math.sqrt(random()), depth: random() * 2 - 1,
      dx: 0, dy: 0, vx: 0, vy: 0,
    };
  });
}

type Bird = ReturnType<typeof flock>[number];
type Pointer = { x: number; y: number; strength: number };

// Each bird has two articulated wings, both with a flexible outer joint.
// The same projected triangles also work on devices without WebGL 2.
const TRIANGLES = 6;
const STRIDE = 3;
const VERTICES = COUNT * TRIANGLES * 3;
function flight(vertices: Float32Array, birds: Bird[], time: number, dt: number, call: number, pointer: Pointer) {
  let offset = 0;
  const vertex = (x: number, y: number, light: number) => {
    vertices[offset++] = x;
    vertices[offset++] = y;
    vertices[offset++] = light;
  };
  for (const bird of birds) {
    const { u, angle, phase, radius, depth } = bird;
    const cycle = (time + .85 * u) % 16;
    const gather = smooth((cycle - .35) / 2.6) * smooth((7.7 - cycle) / 2.5);
    // The call sends a wave through the birds, then brings them back to the crown.
    const echo = call - .45 * u;
    const scatter = smooth(echo / .62) * smooth((2.35 - echo) / 1.5);
    const recall = smooth(echo / 1.8) * smooth((6.2 - echo) / 1.8);
    const form = max(gather, recall) * (1 - scatter);
    const along = u * 2 - 1 + .05 * sin(phase + time * .86);
    const wave = along * 3.35 + time * .86;
    const roll = angle + .78 * time + 1.8 * along;
    const width = 46 + 32 * sin(wave + time * .56);
    const z = depth * 110 + (1 - form) * (130 * cos(wave) + 75 * radius * sin(roll));
    const perspective = 850 / (850 - z);
    // An undulating stream of varying thickness with a rotating cross section.
    const pathX = 1115 + along * (277 + 53 * sin(time * .73)) + 44 * sin(wave) + 35 * depth;
    const pathY = 241 + 91 * cos(wave) + 33 * sin(along * 4 - time * .66)
      + radius * width * cos(roll);
    const drift = sin(phase + time * 1.6);
    const x = pathX + (bird.x - pathX) * form + drift * 3 + scatter * 78 * cos(phase);
    const floor = 421 - 142 * smooth((pathX - 1160) / 145) - 35 * smooth((920 - pathX) / 180);
    const altitude = 100 + (floor - 100) * (.5 + .49 * Math.tanh((pathY - 248) / 168));
    const y = altitude + (bird.y - altitude) * form + sin(time * 1.9 + u * 7) * 4
      + 3 * cos(roll) + scatter * 54 * sin(phase);

    // Local repulsion and a damped return. Keep forces in drawing units at every pixel ratio.
    const dx = x + bird.dx - pointer.x;
    const dy = y + bird.dy - pointer.y;
    const distance = Math.hypot(dx, dy) + 1;
    const force = pointer.strength * max(0, 1 - distance / 132) ** 2 / distance;
    bird.vx += (dx * force - 32 * bird.dx - 8 * bird.vx) * dt;
    bird.vy += (dy * force - 32 * bird.dy - 8 * bird.vy) * dt;
    bird.dx += bird.vx * dt;
    bird.dy += bird.vy * dt;

    // Leave clear air around the title, the crown of the Corporate Center and the roofline.
    const lateral = x + bird.dx - 1110;
    const cx = 1110 + lateral / (1 + (lateral / 410) ** 8) ** .125;
    const cy = y + bird.dy;
    const span = bird.span * perspective * (.83 + .18 * form + .26 * scatter) * smooth((time - .4 * u) / .9);
    const bank = -.55 * sin(wave) * (1 - form) + .36 * drift + .002 * bird.vy;
    const c = cos(bank) * span;
    const s = sin(bank) * span;
    const beat = time * bird.rate + phase;
    const rhythm = .55 + .45 * sin(time * 2 + phase);
    const hinge = -.32 + .45 * sin(beat) * rhythm;
    const tip = -.08 + .82 * sin(beat - .74) * rhythm;
    const shade = .15 + .28 * (depth + 1) + .11 * sin(beat);
    for (let side = -1; side <= 1; side += 2) {
      const light = shade + side * .1;
      const ax = cx + c * side * .49 - s * hinge;
      const ay = cy + s * side * .49 + c * hinge;
      const bx = ax - c * side * .12 - s * .28;
      const by = ay - s * side * .12 + c * .28;
      vertex(cx, cy - c * .13, light);
      vertex(ax, ay, light);
      vertex(bx, by, light);
      vertex(bx, by, light);
      vertex(cx, cy + c * .46, light);
      vertex(cx, cy - c * .13, light);
      vertex(ax, ay, light);
      vertex(cx + c * side - s * tip, cy + s * side + c * tip, light + .18);
      vertex(bx, by, light);
    }
  }
}

function gpu(canvas: HTMLCanvasElement, vertices: Float32Array) {
  const gl = canvas.getContext('webgl2', { antialias: true, depth: false });
  if (!gl) return null;
  const program = gl.createProgram();
  if (!program) return null;
  const shader = (kind: number, code: string) => {
    const stage = gl.createShader(kind);
    if (!stage) return false;
    gl.shaderSource(stage, '#version 300 es\n' + code);
    gl.compileShader(stage);
    gl.attachShader(program, stage);
    gl.deleteShader(stage);
    return true;
  };
  if (!shader(gl.VERTEX_SHADER, `
    layout(location=0) in vec3 wing;
    out float sun;
    void main() {
      gl_Position = vec4((wing.x - ${LEFT + WIDTH / 2}.0) / ${WIDTH / 2}.0, 1.0 - wing.y / ${HEIGHT / 2}.0, 0., 1.);
      sun = wing.z;
    }`) || !shader(gl.FRAGMENT_SHADER, `
    precision mediump float;
    uniform float dusk;
    in float sun;
    out vec4 color;
    void main() {
      vec3 ink = mix(vec3(.035, .08, .19), vec3(.68, .26, .13), sun * sun);
      vec3 gold = mix(vec3(1., .53, .16), vec3(1., .94, .72), sun);
      color = vec4(mix(ink, gold, dusk), 1.);
    }`)) return null;
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  const dusk = gl.getUniformLocation(program, 'dusk');
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, vertices.byteLength, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, STRIDE, gl.FLOAT, false, 0, 0);
  return (light: number) => {
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform1f(dusk, light);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, vertices);
    gl.drawArrays(gl.TRIANGLES, 0, VERTICES);
  };
}

function flat(canvas: HTMLCanvasElement, vertices: Float32Array) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  return (light: number) => {
    ctx.setTransform(canvas.width / WIDTH, 0, 0, canvas.height / HEIGHT, -LEFT * canvas.width / WIDTH, 0);
    ctx.clearRect(LEFT, 0, WIDTH, HEIGHT);
    for (let i = 0; i < vertices.length;) {
      const tint = vertices[i + 2] > .55;
      ctx.fillStyle = light < .5 ? (tint ? '#863e33' : '#182441') : (tint ? '#fff2d6' : '#ffbf36');
      ctx.beginPath();
      for (let j = 0; j < TRIANGLES; j++, i += 9) {
        ctx.moveTo(vertices[i], vertices[i + 1]);
        ctx.lineTo(vertices[i + 3], vertices[i + 4]);
        ctx.lineTo(vertices[i + 6], vertices[i + 7]);
        ctx.closePath();
      }
      ctx.fill();
    }
  };
}

export function startFlight(hero: HTMLElement, sky: HTMLElement, callButton: HTMLButtonElement) {
  const root = document.documentElement;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const birds = flock();
  const vertices = new Float32Array(VERTICES * STRIDE);
  const pointer: Pointer = { x: 0, y: 0, strength: 0 };
  let canvas = document.createElement('canvas');
  let draw = gpu(canvas, vertices);
  if (!draw) {
    canvas = document.createElement('canvas');
    draw = flat(canvas, vertices);
    if (!draw) return;
  }
  sky.append(canvas);

  let live = false;
  let frame = 0;
  let last = 0;
  let time = 0;
  let called = -10;
  let light = Number(root.hasAttribute('data-night'));
  const still = () => reduced.matches || root.hasAttribute('data-paused');
  function render(now: number) {
    frame = 0;
    const dt = last ? min(.05, (now - last) / 1000) : 0;
    last = now;
    time += dt;
    light += (Number(root.hasAttribute('data-night')) - light) * min(1, dt * 6);
    flight(vertices, birds, time, dt, time - called, pointer);
    if (!draw) return;
    draw(light);
    frame = requestAnimationFrame(render);
  }

  function update() {
    cancelAnimationFrame(frame);
    frame = last = 0;
    const showing = !!draw && !reduced.matches;
    sky.hidden = !showing;
    callButton.hidden = !showing;
    callButton.disabled = still();
    hero.toggleAttribute('data-flight', showing);
    if (showing && still()) {
      light = Number(root.hasAttribute('data-night'));
      draw?.(light);
    }
    if (showing && live && !document.hidden && !still()) frame = requestAnimationFrame(render);
  }

  function measure() {
    // Keep the wings sharp at phone sizes and bound the buffer on large monitors.
    const ratio = min(3, max(1.5, devicePixelRatio));
    const width = min(2450, Math.round(sky.clientWidth * ratio));
    if (width && canvas.width !== width) {
      canvas.width = width;
      canvas.height = Math.round(width * HEIGHT / WIDTH);
      if (still()) draw?.(light);
    }
  }

  const observer = new IntersectionObserver(([entry]) => {
    live = entry.isIntersecting;
    update();
  });
  observer.observe(sky);
  new ResizeObserver(measure).observe(sky);
  document.addEventListener('visibilitychange', update);
  document.addEventListener('motionchange', update);
  hero.querySelector('.light-switch')?.addEventListener('click', () => { if (still()) update(); });
  reduced.addEventListener('change', update);
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    draw = null;
    update();
  });
  canvas.addEventListener('webglcontextrestored', () => {
    draw = gpu(canvas, vertices);
    update();
  });

  function call() {
    called = time;
    pointer.strength = 0;
  }

  callButton.addEventListener('click', call);
  sky.addEventListener('click', call);
  sky.addEventListener('pointermove', (event) => {
    if (still()) return;
    const box = sky.getBoundingClientRect();
    pointer.x = LEFT + (event.clientX - box.left) / box.width * WIDTH;
    pointer.y = (event.clientY - box.top) / box.height * HEIGHT;
    pointer.strength = 14500;
  });
  sky.addEventListener('pointerleave', () => { pointer.strength = 0; });
  sky.addEventListener('pointercancel', () => { pointer.strength = 0; });
  update();
  measure();
}
