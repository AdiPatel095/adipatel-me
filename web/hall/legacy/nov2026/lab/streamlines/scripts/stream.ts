/*
 * The stream runs down the whole page. Type marked `data-flow-obstacle` is a solid body in it: each
 * glyph of a large heading, and each block of running text. Content marked `data-flow-obstacle="block"`
 * is not solid. The stream passes behind it, drawn faint, so it never competes with what is read there.
 *
 * The document is cut into horizontal bands. A band's flow field is solved once, in a worker, when
 * the band comes near the viewport (see solve.ts). Each visible band has two canvases that scroll
 * with the page: still streamlines underneath and moving streaks on top.
 */
import { solve, type Grid, type Velocity } from './solve.js';

const SPEED = 78;
const MAX_RATIO = 2.8;
const BAND = 600;
// Each band is solved with this much of its neighbours, and the two answers are blended across the seam.
const PAD = 150;
const BLEND = 72;
const POINTER_RADIUS = 86;
const GLYPH_MIN_PX = 56;
const TRAIL_SECONDS = 0.42;
// An 8-bit canvas cannot fade by less than this without leaving a residue.
const MIN_FADE = 0.075;

// Slow is dim smoke, fast is dye.
const BUCKETS = [
  { below: 0.6, style: 'rgba(120,124,128,0.24)' },
  { below: 1.05, style: 'rgba(176,179,182,0.32)' },
  { below: 1.6, style: 'rgba(243,243,238,0.44)' },
  { below: 2.3, style: 'rgba(255,178,132,0.6)' },
  { below: Infinity, style: 'rgba(255,106,42,0.86)' },
] as const;
// Behind content the stream is quieter and never orange, so text stays the brightest thing.
const FAINT = BUCKETS.length;
const STYLES = [...BUCKETS.map(({ style }) => style), 'rgba(176,179,182,0.26)'];

function bucketOf(ratio: number) {
  for (let index = 0; index < BUCKETS.length; index++) {
    if (ratio < BUCKETS[index].below) return index;
  }
  return BUCKETS.length - 1;
}

const STRETCH: Record<string, string> = {
  '50%': 'ultra-condensed', '62.5%': 'extra-condensed', '75%': 'condensed', '87.5%': 'semi-condensed',
  '100%': 'normal', '112.5%': 'semi-expanded', '125%': 'expanded', '150%': 'extra-expanded', '200%': 'ultra-expanded',
};

/** A solid thing in document coordinates: a set of rectangles, or one glyph. */
interface Body {
  top: number;
  bottom: number;
  psi: number;
  soft?: boolean;
  rects?: number[];
  glyph?: { font: string; text: string; x: number; baseline: number; width: number };
}

interface Field extends Grid, Velocity {
  y0: number;
  layout: number;
  /** 1 where content lies over the stream. */
  soft: Uint8Array;
}

interface Slot {
  band: number;
  under: HTMLCanvasElement;
  top: HTMLCanvasElement;
  underContext: CanvasRenderingContext2D;
  topContext: CanvasRenderingContext2D;
  drawn: Field | null;
  /** Whether the still streamlines carried on from the band above. */
  continued: boolean;
  segments: number[][];
}

function collectBodies(): Body[] {
  const bodies: Body[] = [];
  const range = document.createRange();
  const probe = document.createElement('canvas').getContext('2d')!;
  const offsetX = scrollX;
  const offsetY = scrollY;

  function addRects(boxes: DOMRect[], padX: number, padY: number, soft = false) {
    const rects: number[] = [];
    let left = Infinity;
    let right = -Infinity;
    let top = Infinity;
    let bottom = -Infinity;
    for (const box of boxes) {
      if (!box.width || !box.height) continue;
      const x = box.left + offsetX - padX;
      const y = box.top + offsetY - padY;
      rects.push(x, y, box.width + 2 * padX, box.height + 2 * padY);
      left = Math.min(left, x);
      right = Math.max(right, x + box.width + 2 * padX);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y + box.height + 2 * padY);
    }
    // A body's psi is the free stream's psi at its centre, so the stream splits evenly around it.
    if (rects.length) bodies.push({ top, bottom, psi: -SPEED * (left + right) / 2, rects, soft });
  }

  for (const element of document.querySelectorAll<HTMLElement>('[data-flow-obstacle]')) {
    const mode = element.dataset.flowObstacle;
    if (mode === 'block') {
      // Tall enough to join blocks that are stacked with a small gap, so no bright sliver shows between them.
      addRects([element.getBoundingClientRect()], 6, 18, true);
      continue;
    }
    if (mode === 'box') {
      addRects([...element.children].map((child) => child.getBoundingClientRect()), 12, 10);
      continue;
    }

    const style = getComputedStyle(element);
    if (parseFloat(style.fontSize) < GLYPH_MIN_PX) {
      // Running text is one body: the union of its line boxes, with a little clearance.
      range.selectNodeContents(element);
      addRects([...range.getClientRects()], 10, 5);
      continue;
    }

    // Large type: every glyph is its own body, so the stream threads the letter gaps.
    const font = `${style.fontStyle} ${style.fontWeight} ${STRETCH[style.fontStretch] ?? 'normal'} ${style.fontSize} ${style.fontFamily}`;
    probe.font = font;
    const ascent = probe.measureText('H').fontBoundingBoxAscent;
    const upper = style.textTransform === 'uppercase';
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent ?? '';
      for (let offset = 0; offset < text.length; offset++) {
        if (!text[offset].trim()) continue;
        range.setStart(node, offset);
        range.setEnd(node, offset + 1);
        const box = range.getBoundingClientRect();
        if (!box.width) continue;
        bodies.push({
          top: box.top + offsetY,
          bottom: box.bottom + offsetY,
          psi: -SPEED * (box.left + offsetX + box.width / 2),
          glyph: {
            font, text: upper ? text[offset].toUpperCase() : text[offset],
            x: box.left + offsetX, baseline: box.top + offsetY + ascent, width: box.width,
          },
        });
      }
    }
  }
  return bodies;
}

const sample = { u: 0, v: 0 };

/** Bilinear velocity at a document point. With no field yet, the free stream. */
function velocityAt(field: Field | undefined, x: number, y: number) {
  if (!field) {
    sample.u = 0;
    sample.v = SPEED;
    return;
  }
  const gx = Math.min(Math.max(x / field.cell, 0), field.cols - 1.001);
  const gy = Math.min(Math.max((y - field.y0) / field.cell, 0), field.rows - 1.001);
  const col = gx | 0;
  const row = gy | 0;
  const fx = gx - col;
  const fy = gy - row;
  const index = row * field.cols + col;
  const a = (1 - fx) * (1 - fy);
  const b = fx * (1 - fy);
  const c = (1 - fx) * fy;
  const d = fx * fy;
  const { u, v, cols } = field;
  sample.u = u[index] * a + u[index + 1] * b + u[index + cols] * c + u[index + cols + 1] * d;
  sample.v = v[index] * a + v[index + 1] * b + v[index + cols] * c + v[index + cols + 1] * d;
}

/** Velocity from the band fields, eased from one band's answer to the next across each seam. */
function streamAt(fields: Map<number, Field>, x: number, y: number) {
  const band = Math.floor(y / BAND);
  const field = fields.get(band);
  velocityAt(field, x, y);
  if (!field) return field;
  const local = y - band * BAND;
  const other = local < BLEND ? fields.get(band - 1) : local > BAND - BLEND ? fields.get(band + 1) : undefined;
  if (!other) return field;
  const own = 0.5 + (local < BLEND ? local : BAND - local) / (2 * BLEND);
  const u = sample.u;
  const v = sample.v;
  velocityAt(other, x, y);
  sample.u = u * own + sample.u * (1 - own);
  sample.v = v * own + sample.v * (1 - own);
  return field;
}

function cellAt(field: Field, x: number, y: number) {
  const col = Math.min(Math.max(Math.round(x / field.cell), 0), field.cols - 1);
  const row = Math.min(Math.max(Math.round((y - field.y0) / field.cell), 0), field.rows - 1);
  return row * field.cols + col;
}

function isSolid(field: Field | undefined, x: number, y: number) {
  return field !== undefined && field.solid[cellAt(field, x, y)] !== 0;
}

function isSoft(field: Field | undefined, x: number, y: number) {
  return field !== undefined && field.soft[cellAt(field, x, y)] !== 0;
}

export function setupStream() {
  if (!document.querySelector('[data-flow-obstacle]')) return;
  const host = document.createElement('div');
  host.className = 'stream';
  host.setAttribute('aria-hidden', 'true');
  document.body.prepend(host);

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const pointer = { x: 0, y: 0, vx: 0, vy: 0, strength: 0, target: 0, seen: 0 };
  const fields = new Map<number, Field>();
  /** Where each band's still streamlines leave it, so the next band can carry them on. */
  const exits = new Map<number, { field: Field; at: number[] }>();
  const slots: Slot[] = [];
  let bodies: Body[] = [];
  let layout = 0;
  let width = 0;
  let pageHeight = 0;
  let cell = 5;
  let scale = 1;
  let particles = new Float32Array(0);
  let frame = 0;
  let last = 0;
  let clock = 0;
  let fadeDebt = 0;
  let firstBand = 0;
  let lastBand = 0;

  // --- Fields: one per band, solved off the main thread. ---
  const mask = document.createElement('canvas');
  const paint = mask.getContext('2d', { willReadFrequently: true })!;

  function buildGrid(band: number): Grid & { y0: number; soft: Uint8Array } {
    const y0 = band * BAND - PAD;
    const cols = Math.ceil(width / cell) + 1;
    const rows = Math.ceil((BAND + 2 * PAD) / cell) + 1;
    const size = cols * rows;
    const solid = new Uint16Array(size);
    const soft = new Uint8Array(size);
    const psi = [0];
    const yEnd = y0 + (rows - 1) * cell;

    for (const body of bodies) {
      if (body.bottom < y0 || body.top > yEnd || psi.length > 65_000) continue;
      const id = psi.length;
      let used = false;
      if (body.rects) {
        for (let index = 0; index < body.rects.length; index += 4) {
          const colStart = Math.max(0, Math.ceil(body.rects[index] / cell));
          const colEnd = Math.min(cols - 1, Math.floor((body.rects[index] + body.rects[index + 2]) / cell));
          const rowStart = Math.max(0, Math.ceil((body.rects[index + 1] - y0) / cell));
          const rowEnd = Math.min(rows - 1, Math.floor((body.rects[index + 1] + body.rects[index + 3] - y0) / cell));
          for (let row = rowStart; row <= rowEnd; row++) {
            if (body.soft) {
              soft.fill(1, row * cols + colStart, row * cols + colEnd + 1);
              continue;
            }
            for (let at = row * cols + colStart; at <= row * cols + colEnd; at++) {
              if (solid[at]) continue;
              solid[at] = id;
              used = true;
            }
          }
        }
      } else if (body.glyph) {
        const { font, text, x, baseline, width: advance } = body.glyph;
        if (mask.width !== cols || mask.height !== rows) {
          mask.width = cols;
          mask.height = rows;
        }
        paint.setTransform(1, 0, 0, 1, 0, 0);
        paint.clearRect(0, 0, cols, rows);
        paint.setTransform(1 / cell, 0, 0, 1 / cell, 0, 0);
        paint.font = font;
        paint.textBaseline = 'alphabetic';
        // Match the laid-out advance, whatever width axis the canvas resolved.
        paint.translate(x, baseline - y0);
        paint.scale(advance / (paint.measureText(text).width || advance), 1);
        paint.fillText(text, 0, 0);
        const { data } = paint.getImageData(0, 0, cols, rows);
        for (let at = 0; at < size; at++) {
          if (data[at * 4 + 3] < 84 || solid[at]) continue;
          solid[at] = id;
          used = true;
        }
      }
      if (used) psi.push(body.psi);
    }
    return { y0, soft, cols, rows, cell, solid, bodyPsi: Float32Array.from(psi) };
  }

  let worker: Worker | null = null;
  try {
    worker = new Worker(new URL('./stream-worker.js', import.meta.url), { type: 'module' });
  } catch {
    // Without a worker the bands are solved between frames instead.
  }
  let inFlight: { band: number; layout: number; y0: number; soft: Uint8Array } | null = null;

  function store(flight: NonNullable<typeof inFlight>, grid: Grid, velocity: Velocity) {
    if (flight.layout !== layout) return;
    fields.set(flight.band, { ...grid, ...velocity, y0: flight.y0, soft: flight.soft, layout });
  }

  function requestFields() {
    if (inFlight || !width) return;
    const centre = (firstBand + lastBand) / 2;
    const maxBand = Math.max(0, Math.ceil(pageHeight / BAND) - 1);
    let next = -1;
    for (let band = Math.max(0, firstBand - 1); band <= Math.min(maxBand, lastBand + 1); band++) {
      if (fields.get(band)?.layout === layout) continue;
      if (next < 0 || Math.abs(band - centre) < Math.abs(next - centre)) next = band;
    }
    if (next < 0) return;
    const { y0, soft, ...grid } = buildGrid(next);
    inFlight = { band: next, layout, y0, soft };
    if (worker) {
      worker.postMessage({ key: next, grid, speed: SPEED, limit: SPEED * MAX_RATIO }, [grid.solid.buffer, grid.bodyPsi.buffer]);
    } else {
      window.setTimeout(() => {
        const flight = inFlight!;
        inFlight = null;
        store(flight, grid, solve(grid, SPEED, SPEED * MAX_RATIO));
        afterField();
      }, 0);
    }
  }

  function afterField() {
    requestFields();
    if (reduced.matches || !frame) renderStill();
  }

  worker?.addEventListener('message', ({ data }: MessageEvent<{ grid: Grid } & Velocity>) => {
    const flight = inFlight;
    inFlight = null;
    if (flight) store(flight, data.grid, { u: data.u, v: data.v });
    afterField();
  });
  worker?.addEventListener('error', () => {
    worker = null;
    inFlight = null;
    requestFields();
  });

  // --- Canvases: a small pool, one pair per visible band. ---
  function makeCanvas() {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(BAND * scale);
    host.append(canvas);
    const context = canvas.getContext('2d')!;
    context.setTransform(scale, 0, 0, scale, 0, 0);
    return [canvas, context] as const;
  }

  function assignSlots() {
    const top = scrollY;
    firstBand = Math.max(0, Math.floor((top - 40) / BAND));
    lastBand = Math.max(firstBand, Math.min(Math.floor((top + innerHeight + 40) / BAND), Math.ceil(pageHeight / BAND) - 1));
    const needed = lastBand - firstBand + 1;
    while (slots.length < needed) {
      const [under, underContext] = makeCanvas();
      const [topCanvas, topContext] = makeCanvas();
      slots.push({ band: -1, under, top: topCanvas, underContext, topContext, drawn: null, continued: false, segments: STYLES.map(() => []) });
    }
    const free = slots.filter((slot) => slot.band < firstBand || slot.band > lastBand);
    for (let band = firstBand; band <= lastBand; band++) {
      if (slots.some((slot) => slot.band === band)) continue;
      const slot = free.pop()!;
      slot.band = band;
      slot.drawn = null;
      slot.under.style.top = slot.top.style.top = `${band * BAND}px`;
      slot.underContext.clearRect(0, 0, width, BAND);
      slot.topContext.clearRect(0, 0, width, BAND);
    }
    for (const slot of free) {
      if (slot.band < 0) continue;
      // Parked off the page until it is needed again.
      slot.band = -1;
      slot.under.style.top = slot.top.style.top = '-9999px';
    }
  }

  /** Still streamlines: one band of the field, drawn once. */
  function drawStreamlines(slot: Slot, field: Field) {
    const context = slot.underContext;
    const bandTop = slot.band * BAND;
    const step = 5;
    const spacing = width < 600 ? 11 : 13;
    const paths = STYLES.map(() => new Path2D());

    // Carry on the lines of the band above, thin them where they bunch, and fill where they part.
    const above = exits.get(slot.band - 1);
    const carried = above !== undefined && above.field === fields.get(slot.band - 1);
    const seeds: number[] = [];
    if (carried) {
      let previous = -spacing / 2;
      for (const at of [...above.at].sort((a, b) => a - b).concat(width + spacing / 2)) {
        for (let fill = previous + spacing; fill < at - spacing * 0.8; fill += spacing) seeds.push(fill);
        if (at < width && at - previous >= spacing * 0.4) {
          seeds.push(at);
          previous = at;
        } else if (at >= width) {
          previous = at;
        }
      }
    } else {
      for (let seed = spacing / 2; seed < width; seed += spacing) seeds.push(seed);
    }
    const leaving: number[] = [];

    for (const seed of seeds) {
      let x = seed;
      let y = bandTop;
      let previous = -1;
      for (let count = 0; count < 600 && y <= bandTop + BAND && y >= bandTop && x >= 0 && x <= width; count++) {
        streamAt(fields, x, y);
        const speed = Math.hypot(sample.u, sample.v);
        if (speed < SPEED * 0.04) break;
        const nextX = x + sample.u / speed * step;
        const nextY = y + sample.v / speed * step;
        const bucket = isSoft(field, x, y) ? FAINT : bucketOf(speed / SPEED);
        if (bucket !== previous) paths[bucket].moveTo(x, y - bandTop);
        paths[bucket].lineTo(nextX, nextY - bandTop);
        previous = bucket;
        x = nextX;
        y = nextY;
      }
      if (y > bandTop + BAND) leaving.push(x);
    }
    exits.set(slot.band, { field, at: leaving });
    slot.continued = carried;
    // The band below restarts its lines from these, if it was drawn before this one.
    const below = slots.find((other) => other.band === slot.band + 1);
    if (below) below.drawn = null;
    context.clearRect(0, 0, width, BAND);
    context.globalAlpha = reduced.matches ? 0.9 : 0.34;
    context.lineWidth = 1;
    context.lineJoin = 'round';
    paths.forEach((path, index) => {
      context.strokeStyle = STYLES[index];
      context.stroke(path);
    });
    slot.drawn = field;
  }

  function renderStill() {
    assignSlots();
    for (const slot of slots) {
      if (slot.band < 0) continue;
      const field = fields.get(slot.band);
      if (field && slot.drawn !== field) drawStreamlines(slot, field);
    }
    requestFields();
  }

  // --- Streaks. ---
  function spawn(index: number, top: number, height: number, atInlet: boolean) {
    let x = 0;
    let y = 0;
    for (let attempt = 0; attempt < 8; attempt++) {
      x = Math.random() * width;
      y = atInlet ? top - Math.random() * 12 : top + Math.random() * height;
      if (atInlet) break;
      if (isSolid(streamAt(fields, x, y), x, y)) continue;
      if (Math.hypot(sample.u, sample.v) > SPEED * 0.3) break;
    }
    particles[index] = x;
    particles[index + 1] = y;
    particles[index + 2] = 0;
    particles[index + 3] = 3.5 + Math.random() * 6;
    particles[index + 4] = 0.75 + Math.random() * 0.5;
  }

  function tick(now: number) {
    frame = 0;
    if (reduced.matches || document.hidden || !width) return;
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    clock += dt;

    assignSlots();
    const windowTop = scrollY - 30;
    const windowHeight = innerHeight + 60;
    const windowBottom = windowTop + windowHeight;

    pointer.strength += (pointer.target - pointer.strength) * Math.min(1, dt * 7);
    pointer.vx *= Math.exp(-dt * 5);
    pointer.vy *= Math.exp(-dt * 5);

    fadeDebt += dt;
    const fade = 1 - Math.exp(-fadeDebt / TRAIL_SECONDS);
    const fading = fade >= MIN_FADE;
    if (fading) fadeDebt = 0;
    const bySlot: (Slot | undefined)[] = [];
    for (const slot of slots) {
      if (slot.band < 0) continue;
      bySlot[slot.band - firstBand] = slot;
      for (const list of slot.segments) list.length = 0;
      const field = fields.get(slot.band);
      if (field && slot.drawn !== field) drawStreamlines(slot, field);
      if (fading) {
        slot.topContext.globalCompositeOperation = 'destination-out';
        slot.topContext.fillStyle = `rgba(0,0,0,${fade})`;
        slot.topContext.fillRect(0, 0, width, BAND);
      }
    }

    const radius2 = POINTER_RADIUS * POINTER_RADIUS;
    const limit = SPEED * MAX_RATIO;
    for (let index = 0; index < particles.length; index += 5) {
      const x = particles[index];
      const y = particles[index + 1];
      if (y > windowBottom) {
        spawn(index, windowTop, windowHeight, true);
        continue;
      }
      if (y < windowTop - 14) {
        spawn(index, windowTop, windowHeight, false);
        continue;
      }
      const band = Math.floor(y / BAND);
      const field = streamAt(fields, x, y);
      let u = sample.u;
      let v = sample.v;
      const flowing = Math.min(1, Math.hypot(u, v) / SPEED);

      // A slow meander, itself a curl, so it stays divergence-free.
      const phaseX = x * 0.011 + clock * 0.19;
      const phaseY = y * 0.006 + clock * 0.23;
      u += -5.4 * Math.cos(phaseX) * Math.cos(phaseY) * flowing;
      v += -9.9 * Math.sin(phaseX) * Math.sin(phaseY) * flowing;

      if (pointer.strength > 0.01) {
        const dx = x - pointer.x;
        const dy = y - pointer.y;
        const distance2 = dx * dx + dy * dy;
        if (distance2 < radius2 * 6) {
          const bump = pointer.strength * Math.exp(-distance2 / radius2);
          u += SPEED * bump * (-2 * dx * dy / radius2) + pointer.vx * bump * 0.5;
          v += -SPEED * bump * (1 - 2 * dx * dx / radius2) + pointer.vy * bump * 0.5;
        }
      }

      let speed = Math.hypot(u, v);
      if (speed > limit) {
        u *= limit / speed;
        v *= limit / speed;
        speed = limit;
      }
      const pace = particles[index + 4];
      const nextX = x + u * dt * pace;
      const nextY = y + v * dt * pace;
      const age = particles[index + 2] += dt;

      if (nextX < -4 || nextX > width + 4) {
        spawn(index, windowTop, windowHeight, true);
        continue;
      }
      if (age > particles[index + 3] || speed < SPEED * 0.05 || isSolid(field, nextX, nextY)) {
        spawn(index, windowTop, windowHeight, false);
        continue;
      }
      particles[index] = nextX;
      particles[index + 1] = nextY;
      if (age < 0.05) continue;
      const bucket = isSoft(field, nextX, nextY) ? FAINT : bucketOf(speed / SPEED);
      const slot = bySlot[band - firstBand];
      slot?.segments[bucket].push(x, y - band * BAND, nextX, nextY - band * BAND);
      // A streak that crosses a seam is drawn on both sides of it.
      const nextBand = Math.floor(nextY / BAND);
      if (nextBand !== band) bySlot[nextBand - firstBand]?.segments[bucket].push(x, y - nextBand * BAND, nextX, nextY - nextBand * BAND);
    }

    for (const slot of slots) {
      if (slot.band < 0) continue;
      const context = slot.topContext;
      context.globalCompositeOperation = 'lighter';
      context.lineWidth = 1.15;
      context.lineCap = 'butt';
      slot.segments.forEach((list, bucket) => {
        if (!list.length) return;
        context.strokeStyle = STYLES[bucket];
        context.beginPath();
        for (let index = 0; index < list.length; index += 4) {
          context.moveTo(list[index], list[index + 1]);
          context.lineTo(list[index + 2], list[index + 3]);
        }
        context.stroke();
      });
    }

    requestFields();
    frame = requestAnimationFrame(tick);
  }

  function run() {
    if (frame || document.hidden || !width) return;
    if (reduced.matches) {
      renderStill();
      return;
    }
    last = performance.now();
    frame = requestAnimationFrame(tick);
  }

  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
  }

  /** Read the page again: its size, its bodies, and so every field. */
  function measure() {
    const nextWidth = document.documentElement.clientWidth;
    const resized = nextWidth !== width;
    width = nextWidth;
    pageHeight = document.documentElement.scrollHeight;
    cell = width < 600 ? 4 : width < 1500 ? 5 : 6;
    scale = Math.min(window.devicePixelRatio || 1, width > 1500 ? 1.25 : 1.5);
    bodies = collectBodies();
    layout++;
    if (resized) {
      for (const slot of slots) {
        slot.under.remove();
        slot.top.remove();
      }
      slots.length = 0;
      fields.clear();
      exits.clear();
    }
    const coarse = matchMedia('(pointer: coarse)').matches;
    const count = reduced.matches ? 0 : Math.round(Math.min(Math.max(width * innerHeight / (coarse ? 1300 : 820), 260), 2200));
    if (count * 5 !== particles.length) {
      particles = new Float32Array(count * 5);
      for (let index = 0; index < particles.length; index += 5) spawn(index, scrollY - 30, innerHeight + 60, false);
    }
    run();
    if (reduced.matches) renderStill();
  }

  function track(event: PointerEvent) {
    const now = performance.now();
    const elapsed = Math.max(8, now - pointer.seen) / 1000;
    if (pointer.target) {
      pointer.vx = Math.max(-600, Math.min(600, (event.pageX - pointer.x) / elapsed));
      pointer.vy = Math.max(-600, Math.min(600, (event.pageY - pointer.y) / elapsed));
    }
    pointer.x = event.pageX;
    pointer.y = event.pageY;
    pointer.seen = now;
    pointer.target = 1;
  }

  addEventListener('pointermove', track, { passive: true });
  addEventListener('pointerdown', track, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => { pointer.target = 0; });
  addEventListener('pointercancel', () => { pointer.target = 0; });

  let scrollQueued = false;
  addEventListener('scroll', () => {
    // The pointer stays put on the screen while the page moves under it.
    pointer.target = 0;
    if (!reduced.matches || scrollQueued) return;
    scrollQueued = true;
    requestAnimationFrame(() => {
      scrollQueued = false;
      renderStill();
    });
  }, { passive: true });

  let measureTimer = 0;
  let measured = false;
  new ResizeObserver(() => {
    window.clearTimeout(measureTimer);
    measureTimer = window.setTimeout(measure, measured ? 220 : 0);
    measured = true;
  }).observe(document.body);

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop();
    else run();
  });
  reduced.addEventListener('change', () => {
    stop();
    for (const slot of slots) {
      slot.topContext.clearRect(0, 0, width, BAND);
      slot.drawn = null;
    }
    measure();
  });
  // The glyph bodies need the real font metrics.
  void document.fonts.ready.then(measure);
}
