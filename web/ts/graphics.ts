import { runtimes, capacities, type Hand } from './interaction.js';
export { interact } from './interaction.js';

type Pen = CanvasRenderingContext2D;
type Draw = (c: Pen, t: number, phase: number, hover: number, aspect: number, hand: Hand) => void;
type Dot = [number, number];
const { sin, cos, PI, abs, floor, round, min, max, hypot } = Math;
const tau = 2 * PI,
  ice = '#76ffdc',
  lilac = '#b7abff',
  dark = '#04070b',
  paper = '#f3f7f9',
  coral = '#ff947f';
const noise = (i: number) => (((sin(i * 157.77 + 311.1) * 9881.4) % 1) + 1) % 1;
const blend = (n: number) => max(0, min(1, n));
function disc(c: Pen, x: number, y: number, r: number, color: string) {
  c.fillStyle = color;
  c.beginPath();
  c.arc(x, y, r, 0, tau);
  c.fill();
}
function stroke(c: Pen, color: string | CanvasGradient, width = 1) {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke();
}
function edge(c: Pen, color: string, width: number, ...points: Dot[]) {
  c.beginPath();
  for (const p of points) c.lineTo(...p);
  stroke(c, color, width);
}
function block(c: Pen, color: string, x: number, y: number, w: number, h: number) {
  c.fillStyle = color;
  c.fillRect(x, y, w, h);
}
function label(c: Pen, text: string, x: number, y: number, color: string, size = 23) {
  c.fillStyle = color;
  c.font = '500 ' + size + 'px "IBM Plex Mono", monospace';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(text, x, y);
}
function ring(c: Pen, x: number, y: number, r: number, color: string, width = 1, start = 0, end = tau) {
  c.beginPath();
  c.arc(x, y, r, start, end);
  stroke(c, color, width);
}

// Each workload has a different topology. The slider and the playback clock
// address the same time, including the intermediate state between operations.
const work: Draw = (c, t, _, hover, aspect, h) => {
  const p = 3 * h.progress,
    mode = h.selection;
  const expand = 0.18 + 0.82 * h.reveal;
  const breathe = sin(t * 1.5) * 0.5 + 0.5;
  const span = max(1, aspect) * 242;
  c.scale(expand, 1);
  c.scale(h.blend < 1 ? 0.85 + 0.15 * h.blend : 1, 1);
  const counts = [20, 12, 7, 4],
    labels = [
      ['Input', 'Clean', 'Score', 'Review'],
      ['Queue', 'Read', 'Validate', 'Write'],
      ['Rule', 'Tests', 'Flag', 'Review'],
      ['Task', 'Context', 'Checks', 'Review'],
    ][mode];
  function lane(n: number, i: number) {
    if (mode === 0) return ((min(i, counts[n] - 1) - (counts[n] - 1) / 2) * 368) / counts[n];
    if (mode === 1) return n === 0 ? (i - 9.5) * 17 : n === 3 ? 0 : ((i % 4) - 1.5) * 103 + floor(i / 4) * 5;
    if (mode === 2) return n === 0 ? 0 : n === 1 ? (i - 9.5) * 18 : i % 5 === 0 ? (i - 8) * 9 : -205;
    return n === 1 ? ((i % 3) - 1) * 126 : n === 2 ? ((i % 5) - 2) * 82 : 0;
  }
  for (let j = 0; j < 3; j++)
    for (let i = 0; i < 20; i++) {
      if ((mode === 0 && i >= counts[j]) || (mode === 2 && j === 2 && i % 5)) continue;
      const x = span * (-1 + (j * 2) / 3),
        w = (span * 2) / 3,
        y = lane(j, i);
      const rejected = mode === 0 && i >= counts[j + 1];
      const end = rejected ? y * 0.8 : lane(j + 1, i);
      const f = blend(p - j),
        pulse = (t * 0.27 + noise(i)) % 1;
      const point = (u: number): Dot => [
        x + w * u * (rejected ? 0.66 : 1),
        y + (end - y) * u * u * (3 - 2 * u) + sin(PI * u) * sin(i + t * 0.8) * 6,
      ];
      const arc = (u: number, color: string) => {
        c.beginPath();
        for (let k = 0; k <= 20; k++) c.lineTo(...point((u * k) / 20));
        stroke(c, color, 2);
      };
      arc(1, '#35516a');
      if (j === floor(p)) {
        c.beginPath();
        for (let k = 0; k < 7; k++) c.lineTo(...point(max(0, pulse - k * 0.02)));
        stroke(c, lilac + '91', 2.4);
      }
      if (f > 0) arc(f, rejected ? '#714948' : ice + '8a');
      if (f < 1 && j === floor(p)) disc(c, ...point(pulse), 3.1, lilac);
      if (p >= j && p <= j + 1) disc(c, ...point(f), 6, rejected ? coral : ice);
    }
  for (let j = 0; j <= 3; j++) {
    const x = span * (-1 + (j * 2) / 3),
      color = p >= j ? ice : '#92a8b8';
    for (let i = 0; i < (mode === 0 ? counts[j] : 20); i++) {
      if (mode === 2 && j > 1 && i % 5) continue;
      const y = lane(j, i);
      block(c, dark, x - 8, y - 8, 16, 16);
      block(c, color, x - 5, y - 5, 10, 10);
    }
    if (j === floor(p)) {
      c.beginPath();
      c.moveTo(x, -231);
      c.lineTo(x, 202);
      stroke(c, ice + '22', 22 + 15 * breathe);
    }
    label(c, labels[j], x, 249, color, min(38, span / 11));
  }
};

// A six-model voxel library. The same blocks relocate between assemblies.
type Block = [number, number, number];
function volume(index: number): Block[] {
  const points: Block[] = [];
  for (let x = -6; x <= 6; x++)
    for (let y = -6; y <= 6; y++)
      for (let z = -5; z <= 5; z++) {
        const r = hypot(x, z),
          a = abs(x),
          b = abs(z);
        let on = false;
        if (index === 0)
          on = r < 6 && (y <= -4 || (r < 4 && (y < 2 || (y < 5 && max(a, b) >= 2 && min(a, b) < 2))));
        if (index === 1) on = (y === -4 && r < 5) || (abs(y - 3 * sin(x * 0.65 + z * 0.7)) < 0.72 && b < 4);
        if (index === 2)
          on = z >= -3 && z <= 2 && a <= 5 && y >= -5 && y <= 1 + floor((x + 5) / 4) * 2 && a % 4 !== 2;
        if (index === 3)
          on = (abs(r - 4.25) < 0.55 && abs(y) <= 4) || (abs(y) === 5 && r < 4) || (y === 0 && r < 4);
        if (index === 4)
          on =
            b <= 1 && (((a === 6 || abs(y) === 4) && abs(y) <= 4) || y === 2 || (x === y - 1 && y < 2 && y > -5));
        if (index === 5)
          on =
            (abs(r - 3.3) < 0.6 && abs(y) <= 4) ||
            (abs(y) === 5 && r <= 3) ||
            (r <= 2 && abs(y) === 6) ||
            (b === 0 && a > 3 && abs(y) % 2 === 0 && abs(y) <= 4);
        if (on) points.push([x, y, z]);
      }
  return points;
}
const solids = Array.from({ length: 6 }, (_, i) => volume(i));
function poly(c: Pen, color: string, ...points: Dot[]) {
  c.beginPath();
  for (const p of points) c.lineTo(...p);
  c.fillStyle = color;
  c.fill();
}
const voxels: Draw = (c, t, _, hover, aspect, h) => {
  const move = h.held ? h.pressX * 1.3 : hover * 0.7;
  const theta = 0.56 + sin(0.42 * t) * 0.28 + move + sin(PI * h.blend) * 1.2;
  const a = cos(theta),
    b = sin(theta),
    tilt = 0.47 + h.y * h.strength * 0.2;
  const project = (x: number, y: number, z: number): Dot => [
    (x * a - z * b) * 29,
    (x * b + z * a) * tilt * 29 - 26 * y - 22,
  ];
  const lo = h.source,
    hi = h.selection,
    f = h.blend * h.blend * (3 - 2 * h.blend);
  const source = solids[lo],
    dest = solids[hi];
  const blocks: Block[] = [];
  for (let i = 0; i < max(source.length, dest.length); i++) {
    const start = source[i % source.length],
      end = dest[i % dest.length];
    if ((f === 0 && i >= source.length) || (f === 1 && i >= dest.length)) continue;
    blocks.push(
      start.map(
        (v, j) => v + (end[j] - v) * f + (noise(i + j) - 0.5) * (sin(f * PI) * 7 + 24 * (1 - h.reveal) ** 2),
      ) as Block,
    );
  }
  blocks.sort(([x, y, z], [u, v, w]) => (x - u) * b + (z - w) * a + (y - v) * tilt);
  for (const [x, y, z] of blocks) {
    const top = ice,
      side = h.selection % 2 ? '#5364c8' : '#0d7990';
    const u = (a < 0 ? -1 : 1) * 0.469,
      v = (b < 0 ? -1 : 1) * 0.469;
    const l = project(x - v, y + 0.48, z + u),
      r = project(x + v, y + 0.48, z - u),
      m = project(x + v, y + 0.48, z + u);
    const below = ([x, y]: Dot): Dot => [x, y + 25];
    poly(c, side, l, m, below(m), below(l));
    poly(c, '#224269', m, r, below(r), below(m));
    poly(c, noise(x * y + z) < 0.23 ? paper : top, l, m, r, project(x - v, y + 0.48, z - u));
  }
};

// Treno and Citadel Ops covers.
const ribbons: Draw = (c, t, _, hover, aspect, h) => {
  const span = 300 * max(1, aspect);
  c.scale(1, 0.12 + 0.88 * h.reveal);
  for (let i = 0; i < 82; i++) {
    const u = i / 81,
      p = t * 0.9 + u * 2.5 + hover * 2;
    const wave = (x: number) =>
      sin(x * 5.7 + p) * (105 + 70 * sin(u * PI)) + sin(x * 2.5 - t + hover) * 60 + h.y * h.strength * 44;
    c.beginPath();
    for (let j = 0; j <= 120; j++) {
      const x = j / 60 - 1;
      c.lineTo(x * span, wave(x));
    }
    stroke(c, i % 7 === 0 ? '#09253a' : '#174e6166', 1.3);
    const x = ((t * 0.29 + noise(i)) % 1) * 2 - 1;
    disc(c, x * span, wave(x), i % 3 === 0 ? 6 : 2.5, dark);
  }
};
const cluster: Draw = (c, t, _, hover, aspect, h) => {
  const n = 35;
  for (let y = -9; y <= 9; y++)
    for (let x = -9; x <= 9; x++) {
      const d = hypot(x - hover * 6, y - h.y * h.strength * 5),
        height = 50 + 100 * cos(d * 0.8 - t * 1.3) + 40 * sin(x * 0.7 + t * 0.5);
      const px = (x - y) * n,
        py = (x + y) * n * 0.45 - height * 0.58 + 380 * (1 - h.reveal) ** 2 * (1 + sin(x * 0.37));
      const color = d < 2.7 ? ice : lilac;
      edge(c, '#635799', 1.35, [px, py], [px, py + 106]);
      disc(c, px, py, 8, dark);
      ring(c, px, py, 7, color, 2);
      if (sin(d - t) > 0) disc(c, px, py, 3, color);
    }
};

// The two sets of strands carry a project across the six example apps.
// Use the actual button centers so a wrapped row and its hit areas stay aligned.
const launch: Draw = (c, t, _, hover, aspect, h) => {
  const points = h.launch;
  const active = h.progress * (points.length - 1);
  for (let i = 0; i < points.length - 1; i++) {
    const [x, y] = points[i], [u, v] = points[i + 1];
    const vertical = abs(v - y) > abs(u - x);
    const magnitude = min(95, hypot(u - x, v - y) * .24);
    for (let j = -10; j <= 10; j++) {
      const path = (p: number): Dot => {
        const wave = sin(p * PI) * magnitude *
          (j * .085 + .38 * sin(t * 1.25 + p * tau + j * .09 + i + hover));
        return [x + (u - x) * p + (vertical ? wave : 0), y + (v - y) * p + (vertical ? 0 : wave)];
      };
      c.beginPath();
      for (let k = 0; k <= 32; k++) c.lineTo(...path(k / 32));
      stroke(c, j < 0 ? '#49388980' : '#08324388', 1.6);
      if (j % 5 === 0) {
        const p = (noise(j + 14) + t * .44) % 1;
        disc(c, ...path(p), 4, j < 0 ? '#493889' : dark);
      }
      if (j === 0 && active > i && active < i + 1) disc(c, ...path(active - i), 10, dark);
    }
  }
};

// Keep the same 60 dots throughout. Each stop fits the full workload into
// fewer cells, from twelve cells with five runtimes to one with sixty.
const capacity: Draw = (c, t, _, hover, aspect, h) => {
  const phase = h.progress * (capacities.length - 1);
  const n = floor(phase), mix = phase - n;
  function layout(per: number) {
    const count = runtimes / per;
    const columns = count === 12 ? 4 : count === 6 ? 3 : count === 4 && aspect < 2.3 ? 2 : count;
    const rows = count / columns;
    const dx = min(554 * max(1, aspect) / columns, 385);
    const dy = 534 / rows;
    const r = min(dx, dy) * .42;
    const x = (id: number) => (id % columns - (columns - 1) / 2) * dx;
    const y = (id: number) => (floor(id / columns) - (rows - 1) / 2) * dy;
    function paint(alpha: number) {
      if (!alpha) return;
      c.save();
      c.globalAlpha *= alpha;
      for (let i = 0; i < count; i++) {
        const u = x(i), v = y(i);
        if (i % columns) edge(c, '#53637e', 2, [u - dx + r, v], [u - r, v]);
        if (i >= columns) edge(c, '#53637e', 2, [u, v - dy + r], [u, v - r]);
        disc(c, u, v, r, '#090f1a');
        ring(c, u, v, r, lilac, 4);
        ring(c, u, v, r * .88, '#334450', 2);
        label(c, String(per), u, v, paper, min(48, max(30, r * .36)));
      }
      c.restore();
    }
    function point(i: number): Dot {
      const id = floor(i / per), k = i % per;
      const radius = r * (k < 30 ? .73 : .5);
      const a = ((k % 30) * tau) / min(per, 30) + t * .12 + hover * .16;
      return [x(id) + radius * cos(a), y(id) + radius * sin(a)];
    }
    return { paint, point, size: min(7, max(5, r * .055)) };
  }
  const from = layout(capacities[n]);
  const to = layout(capacities[min(n + 1, capacities.length - 1)]);
  from.paint(blend(1 - 2 * mix));
  to.paint(blend(2 * mix - 1));
  for (let i = 0; i < runtimes; i++) {
    const [x, y] = from.point(i), [u, v] = to.point(i);
    const p = blend(mix * 1.35 - .35 * i / runtimes);
    const q = p * p * (3 - 2 * p);
    const px = x + (u - x) * q, py = y + (v - y) * q;
    if (q > 0 && q < 1) edge(c, lilac + '5c', 1.2, [x, y], [px, py]);
    disc(c, px, py, from.size + (to.size - from.size) * q, ice);
  }
};

const placement: Draw = (c, t, _, hover, aspect, h) => {
  h.blocks.length = 0;
  const columns = 10, rows = runtimes / columns;
  for (let j = 0; j < columns + rows - 1; j++)
    for (let y = 0; y < rows; y++) {
      const x = j - y;
      if (x < 0 || x >= columns) continue;
      const px = 35 * (x - y - (columns - rows) / 2),
        py = 18 * (x + y - (columns + rows - 2) / 2) + 30;
      const id = x + y * columns,
        missing = h.interrupted === id;
      const H = missing ? 5 : (48 + 8 * sin(id + t)) * h.reveal;
      h.blocks.push([id, px, py - H, py]);
      const a: Dot = [px - 33, py - H],
        b: Dot = [px, py + 16.5 - H],
        d: Dot = [px + 33, py - H];
      poly(c, '#52409c', a, b, [px, py + 16.5], [px - 33, py]);
      poly(c, '#312c68', b, d, [px + 33, py], [px, py + 16.5]);
      poly(c, missing ? coral : lilac, a, b, d, [px, py - 16.5 - H]);
      disc(c, px, py - H, 4, missing ? dark : '#312c68');
      if (missing) ring(c, px, py - H, 15 + blend(h.age / 1.85) * 28, coral, 3);
    }
};
const workflow: Draw = (c, t, phase, hover, aspect, h) => {
  const active = h.progress * 3;
  const point = (x: number, n: number): Dot => [
    (x - .5) * 488,
    sin(x * tau + .45) * (94 + n * 4) + sin(t + x * 9 + n * .11) * 20,
  ];
  for (let i = -12; i <= 12; i++) {
    c.beginPath();
    for (let j = 0; j <= 90; j++) c.lineTo(...point(j / 90, i));
    stroke(c, i < 0 ? '#76ffdc55' : '#b7abff70', 2);
    disc(c, ...point((noise(i) + t * .14) % 1, i), 3, i < 0 ? ice : lilac);
  }
  for (let i = 0; i < 4; i++) {
    const [x, y] = point(i / 3, 0);
    const w = blend(1 - abs(i - active));
    disc(c, x, y, 34 + 9 * w, dark);
    ring(c, x, y, 34 + 9 * w, w > .5 ? ice : lilac, 3);
    label(c, String(i + 1), x, y, paper, 27);
  }
};

const career: Draw = (c, t, _, hover, aspect, h) => {
  const span = max(1, aspect) * 250;
  for (let j = 0; j < 3; j++) {
    const y = j * 174 - 174,
      target = h.progress * 174 - 174;
    const point = (u: number): Dot => [
      span * (2 * u - 1),
      y + (target - y) * u * u * (3 - 2 * u) + sin(PI * u) * sin(9 * u + t + j) * 20,
    ];
    c.beginPath();
    for (let i = 0; i <= 60; i++) c.lineTo(...point(i / 60));
    stroke(c, j === h.selection ? ice : '#4d6574', 6);
    disc(c, -span, y, 15, j === h.selection ? ice : paper);
    disc(c, ...point((t * 0.23 + j * 0.3) % 1), 10, lilac);
    disc(c, span, target, 20, ice);
  }
};
const logic: Draw = (c, t, _, hover, aspect, h) => {
  const w = max(1, aspect) * 300,
    p = h.progress;
  for (let j = 0; j < 4; j++) {
    c.beginPath();
    for (let i = 0; i <= 256; i++) {
      const u = i / 128 - 1,
        a = u * PI * (j + 2) + t * 0.6;
      const y = (j - 1.5) * 113 + 40 * ((1 - p) * Math.sign(sin(a)) + p * sin(a * 2));
      c.lineTo(u * w, y);
    }
    stroke(c, j % 2 ? ice : lilac, 4);
  }
};
const process: Draw = (c, t, _, hover, aspect, h) => {
  const w = max(1, aspect) * 250;
  for (let j = 0; j < 6; j++) {
    const x = (j / 2.5 - 1) * w;
    const color = j <= round(h.progress) ? ice : '#476371';
    for (let i = -14; i <= 14; i++) {
      const y = i * 13 * h.reveal;
      const v = expDistance(j - h.progress);
      const f = sin(y * 0.017 + t * 1.6 + hover);
      block(c, color, x - (w / 7) * (0.45 + v * 0.55) + f * 24 * v, y, ((0.45 + v * 0.55) * w) / 3.5, 7);
    }
  }
};
const expDistance = (d: number) => Math.exp(-4 * d * d);
const contact: Draw = (c, t, _, hover, aspect, h) => {
  for (let i = 0; i < 340; i++) {
    const x = ((i % 34) - 16.5) * 14,
      y = (floor(i / 34) - 4.5) * 22;
    const a = noise(i) * 2 - 1,
      f = noise(i + 127),
      p = h.progress;
    const u = f < 0.35 ? -158 + (98 * f) / 0.35 : -60 + (218 * (f - 0.35)) / 0.65;
    const v = f < 0.35 ? (112 * f) / 0.35 : 112 - (245 * (f - 0.35)) / 0.65;
    const w = 1 - h.strength * 0.36;
    const q = x * w + sin(i + t) * 10 + hover * 45;
    block(
      c,
      i % 4 === 0 ? lilac : ice,
      q * (1 - p) + (u + 18 * a) * p,
      (y + (abs(x) - 112) * w + 14 * cos(i + t)) * (1 - p) + v * p - 50,
      10,
      11,
    );
  }
};
const missing: Draw = (c, t, _, hover) => {
  for (let i = 0; i < 48; i++) {
    const a = (i * tau) / 48 + t * 0.2;
    ring(c, 0, 0, 202 + 42 * cos(5 * a + hover), i % 4 ? ice : lilac, 24, a, a + 0.098);
  }
};
export const graphics: Record<string, Draw> = {
  work,
  voxels,
  treno: ribbons,
  'citadel-ops': cluster,
  career,
  logic,
  process,
  contact,
  missing,
  launch,
  capacity,
  workflow,
  placement,
};
