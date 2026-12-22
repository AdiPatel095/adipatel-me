// Every flower as numbers. A species says how petals are shaped and coloured between the heart and the
// rim; how many there are comes from the page, because on this site the count is the point.

type V3 = readonly [number, number, number];
type V4 = readonly [number, number, number, number];

export interface Species {
  /** The head: radius, height, how far round the petals go, and how they crowd towards the middle. */
  head: V4;
  /** Where the long petals begin (0 to 1), unevenness, breathing, and a seed for the unevenness. */
  zone: V4;
  /** How length, width, opening and curl grow from the heart to the rim. */
  grow: V4;
  /** Inner petals: length and width at either end; opening and curl at either end; cup, cup, outline. */
  disc: readonly [V4, V4, V4];
  rays: readonly [V4, V4, V4];
  /** Ruffle, ruffles a petal, groove, twist. */
  edge: V4;
  /** Tip colour, veins, gloss, and how much light comes through. */
  mix: V4;
  /** Shade at the foot of a petal. */
  shade: number;
  /** Petals set in one even ring, for a flower whose petals carry words. */
  ring?: number;
  /** Turned towards the reader: about x, y, and in its own plane. */
  tilt: V3;
  /** Heart, middle, edge of the heart and foot of a petal, tip, back, then the long petals inner to outer. */
  colours: readonly [string, string, string, string, string, string, string];
  /** How much of its box the flower fills, and how far the wall is behind it. */
  size: number;
  wall: number;
  reach: number;
  /** The count its petal widths were drawn for. Another count makes them wider or narrower, so it still fills. */
  full?: number;
}

const NONE: readonly [V4, V4, V4] = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 1, 1]];

const base: Species = {
  head: [0.3, 0.16, 1.5, 0.6], zone: [0, 0.16, 0.015, 0], grow: [1, 1, 1, 1], disc: NONE,
  rays: [[0.2, 0.8, 0.05, 0.16], [0.2, 1.45, 0.3, 0.2], [0.6, 0.35, 0.8, 0.6]],
  edge: [0, 8, 0.35, 0.5], mix: [0.5, 0.08, 0.1, 0.7], shade: 0.28, tilt: [-0.5, 0, 0.2],
  colours: ['#ffe14a', '#d1001f', '#8a0020', '#ffb21a', '#ff8a3a', '#ff2a06', '#ff6a00'],
  size: 1, wall: -0.42, reach: 1.3,
};

const species = (over: Partial<Species>): Species => ({ ...base, ...over });

/** A broad, few-petalled flower, for small counts. */
const cup = (colours: Species['colours'], over: Partial<Species> = {}): Species => species({
  head: [0.13, 0.06, 1.4, 0.5], zone: [0, 0.1, 0.03, 0], grow: [0.8, 0.8, 1, 1],
  rays: [[0.55, 0.94, 0.17, 0.27], [0.3, 0.42, 0.35, 0.3], [0.5, 0.3, 0.9, 0.55]],
  edge: [0.012, 9, 0.15, 0.2], mix: [0.7, 0.1, 0.12, 0.8], tilt: [-0.55, 0, 0], colours, ...over,
});

export const SPECIES = {
  /** 4,800 petals: the first flower on the site. */
  burst: species({
    head: [0.34, 0.18, 1.55, 0.6], zone: [0, 0.18, 0.015, 0], grow: [1.35, 1.5, 0.85, 1],
    rays: [[0.05, 0.82, 0.006, 0.06], [0.08, 1.62, 0.35, 0.12], [0.9, 0.45, 0.8, 0.62]],
    edge: [0, 8, 0.35, 0.7], mix: [0.35, 0.05, 0.1, 0.7], shade: 0.3, reach: 1.35, size: 1.25, wall: -0.32,
  }),
  /** The same flower in pale colours, for the red ground of its case study. */
  burst_pale: species({
    head: [0.34, 0.18, 1.55, 0.6], zone: [0, 0.18, 0.015, 0], grow: [1.35, 1.5, 0.85, 1],
    rays: [[0.05, 0.82, 0.006, 0.06], [0.08, 1.62, 0.35, 0.12], [0.9, 0.45, 0.8, 0.62]],
    edge: [0, 8, 0.35, 0.7], mix: [0.4, 0.05, 0.1, 0.7], shade: 0.34, reach: 1.35, size: 1.25,
    colours: ['#ffe14a', '#ffb400', '#ff8ac4', '#ffffff', '#ffd0e8', '#ffc0dc', '#ffe3f1'],
  }),
  /** One petal a month, one colour a role. */
  month_a: cup(['#ffd0c0', '#ff4a26', '#b80018', '#ff9a6a', '#ffb09a', '#ff3a1a', '#e81410']),
  month_b: cup(['#fff3a0', '#1f6bff', '#0a2a9a', '#8fc4ff', '#9bd7ff', '#2f7cff', '#1f55e8']),
  month_c: cup(['#ffe14a', '#ffffff', '#ffb8d8', '#ffffff', '#ffe3f1', '#ffffff', '#fff2f8']),
  month_d: cup(['#fff0a0', '#ff8ac4', '#d0246e', '#ffd0e8', '#ffb8dc', '#ff7ab8', '#ff5aa6']),
  month_e: cup(['#fff3a0', '#0f8a5a', '#04402c', '#7ae0a8', '#9af0c0', '#12a068', '#0a7a4e']),
  month_f: cup(['#ffe14a', '#ff6a00', '#b83000', '#ffd05a', '#ffb070', '#ff5a0a', '#ff3c00']),
  month_g: cup(['#ff8ac4', '#6a1a48', '#2b0a1e', '#ff8ac4', '#c05a90', '#5a1238', '#43102c']),
  /** 36 even petals that carry the names of the skills. */
  words: species({
    head: [0.3, 0.03, 1.5, 0.5], zone: [0, 0, 0.012, 0], ring: 36,
    rays: [[0.7, 0.7, 0.068, 0.068], [0.6, 0.6, 0.02, 0.02], [0.22, 0.22, 0.6, 0.34]],
    edge: [0, 8, 0, 0], mix: [0.25, 0.05, 0.05, 0.5], shade: 0.5, tilt: [0, 0, 0], size: 1, reach: 1.15, wall: -0.16,
    colours: ['#ffffff', '#ffffff', '#ffd0e8', '#ffffff', '#ffe3f1', '#ffffff', '#ffffff'],
  }),
  /** 14 petals: two weeks. */
  weeks: cup(['#ffe14a', '#ffb400', '#c85a00', '#fff0a0', '#ffd76a', '#ffc21a', '#ffa000'], { tilt: [-0.7, 0.12, 0] }),
  /** The same flower twice, and again wherever the rule is followed. */
  twin: species({
    head: [0.15, 0.1, 1.55, 0.5], zone: [0, 0.1, 0.03, 0], grow: [0.7, 0.8, 1, 1],
    rays: [[0.3, 0.92, 0.09, 0.21], [0.1, 0.62, 0.55, 0.3], [0.7, 0.36, 0.9, 0.5]], edge: [0.02, 10, 0.1, 0.3],
    colours: ['#fff3a0', '#ff8ac4', '#c81f62', '#ffe3f1', '#ffc0dc', '#ff7ab8', '#ff4f9e'], tilt: [-0.66, 0, 0],
  }),
  rule: species({
    head: [0.16, 0.06, 1.5, 0.5], zone: [0, 0.04, 0.03, 0], grow: [0.6, 0.6, 1, 1],
    rays: [[0.62, 0.9, 0.12, 0.18], [0.5, 0.45, 0.2, 0.25], [0.45, 0.3, 0.9, 0.45]],
    colours: ['#ffe14a', '#ffffff', '#ffc21a', '#ffffff', '#ffe3f1', '#ffffff', '#ffe3f1'], tilt: [-0.6, 0, 0],
  }),
  /** A command waiting on a stem, and the flower of receipts it joins. */
  bud: cup(['#ffffff', '#ffffff', '#ffd0a0', '#ffffff', '#ffffff', '#ffffff', '#ffffff'], {
    rays: [[0.8, 0.95, 0.3, 0.36], [0.05, 0.05, 0.5, 0.5], [0.8, 0.7, 0.9, 0.7]], tilt: [-0.95, 0, 0.3], size: 0.95,
  }),
  receipts: species({
    head: [0.14, 0.08, 1.5, 0.5], zone: [0, 0.06, 0.02, 0], grow: [0.5, 0.5, 0.7, 1],
    rays: [[0.6, 0.9, 0.17, 0.21], [0.35, 0.62, 0.4, 0.25], [0.55, 0.3, 0.9, 0.5]],
    colours: ['#ffe14a', '#ffc21a', '#a03000', '#ffffff', '#ffe3f1', '#ffc21a', '#ffc21a'], tilt: [-0.58, 0, 0],
  }),
  /** Things in the app, one flower each. */
  tile: cup(['#ffe14a', '#ffffff', '#ff8ac4', '#ffffff', '#ffe3f1', '#ffffff', '#ffe3f1'], { size: 1 }),
  /** The four companies: one petal for each dollar. */
  dollars: species({
    head: [0.3, 0.2, 1.6, 0.56], zone: [0, 0.16, 0.015, 0], grow: [0.9, 1, 0.9, 1],
    rays: [[0.1, 0.72, 0.02, 0.078], [0.08, 1.3, 0.4, 0.2], [0.8, 0.45, 0.8, 0.55]],
    colours: ['#fff3a0', '#ff8ac4', '#a0104a', '#ffd0e8', '#ffb0d4', '#ff5aa6', '#ff2f7d'], tilt: [-0.55, 0, 0], full: 279,
  }),
  /** 299 petals: the tests in Ledger. */
  ledger: species({
    head: [0.32, 0.2, 1.65, 0.58], zone: [0, 0.16, 0.015, 0], grow: [0.9, 1, 0.9, 1],
    rays: [[0.1, 0.74, 0.02, 0.078], [0.08, 1.35, 0.4, 0.2], [0.8, 0.45, 0.8, 0.55]],
    colours: ['#fff3a0', '#ff8ac4', '#a0104a', '#ffd0e8', '#ffb0d4', '#ff5aa6', '#ff2f7d'], tilt: [-0.55, 0, 0],
  }),
  /** Builds: one petal for each test. */
  learning: species({
    head: [0.36, 0.26, 1.7, 0.6], zone: [0, 0.18, 0.015, 0], grow: [1.1, 1.3, 0.9, 1],
    rays: [[0.08, 0.7, 0.012, 0.075], [0.06, 1.7, 0.5, 0.15], [1, 0.5, 0.75, 0.75]], edge: [0, 8, 0.2, 0.7],
    colours: ['#ffe14a', '#ff8a1a', '#a01000', '#ffe07a', '#ffb070', '#ff4a26', '#ff2410'], tilt: [-0.5, 0.1, 0], size: 1.05,
  }),
  atlas: species({
    head: [0.2, 0.1, 1.55, 0.5], zone: [0.32, 0.12, 0.02, 0],
    disc: [[0.05, 0.1, 0.024, 0.036], [0.1, 0.7, -0.2, 0.4], [0.5, 0.5, 0.5, 0.5]],
    rays: [[0.74, 0.86, 0.13, 0.17], [0.42, 0.62, 0.25, 0.1], [0.4, 0.22, 0.75, 0.38]], edge: [0, 8, 0.5, 0.3],
    colours: ['#7a3a00', '#ffb400', '#c86a00', '#ffffff', '#cfe4ff', '#2f7cff', '#1f55e8'], tilt: [-0.55, -0.1, 0],
  }),
  browser: species({
    head: [0.15, 0.1, 1.6, 0.5], zone: [0, 0.1, 0.03, 0], grow: [1.6, 1.4, 1.2, 1],
    rays: [[0.14, 0.92, 0.035, 0.25], [0.1, 0.62, 0.4, 0.4], [0.45, 0.36, 1, 0.45]], edge: [0.03, 13, 0, 0.3],
    colours: ['#2b0a1e', '#0f8a5a', '#04402c', '#a8f0c8', '#7ae0a8', '#12a068', '#0a7a4e'], tilt: [-0.55, 0.15, 0],
  }),
  skills: species({
    head: [0.24, 0.2, 1.7, 0.5], zone: [0, 0.08, 0.02, 0], grow: [1, 0.9, 1, 1],
    rays: [[0.18, 0.72, 0.07, 0.18], [0.25, 0.85, 0.3, 0.3], [0.5, 0.34, 0.8, 0.36]], edge: [0, 8, 0.3, 0.1],
    colours: ['#fff3a0', '#ffd21a', '#b86a00', '#fff6c0', '#ffe28a', '#ffc21a', '#ff9a00'], tilt: [-0.5, -0.15, 0],
  }),
  /** 6,000 florets: a sunflower, one floret for each location. */
  sunflower: species({
    head: [0.56, 0.12, 1.5, 0.5], zone: [0.985, 0.14, 0.012, 0],
    disc: [[0.03, 0.06, 0.007, 0.011], [0.1, 0.8, -0.3, 0.5], [0.5, 0.5, 0.5, 0.55]],
    rays: [[0.44, 0.52, 0.062, 0.085], [0.2, 0.55, 0.3, 0.05], [0.45, 0.28, 0.8, 0.7]], edge: [0, 8, 0.6, 0.6],
    colours: ['#8ab81a', '#5a2408', '#ff9a00', '#ffc21a', '#ffa000', '#ffb400', '#ff9a00'],
    mix: [0.35, 0.05, 0.08, 0.6], tilt: [-0.42, -0.12, 0], size: 1.02, reach: 1.25,
  }),
  /** Five sessions on a worker, then thirty. */
  density: cup(['#ffe14a', '#ffffff', '#ffb8d8', '#ffffff', '#ffe3f1', '#ffffff', '#ffe3f1'], { tilt: [-0.6, 0, 0] }),
  dense: species({
    head: [0.16, 0.12, 1.6, 0.5], zone: [0, 0.08, 0.02, 0], grow: [0.7, 0.8, 1, 1],
    rays: [[0.3, 0.9, 0.09, 0.2], [0.12, 0.75, 0.5, 0.3], [0.7, 0.36, 0.9, 0.5]],
    colours: ['#ffe14a', '#ffffff', '#ffb8d8', '#ffffff', '#ffe3f1', '#ffffff', '#ffe3f1'], tilt: [-0.55, 0, 0],
  }),
  /** Ten runs of a test. */
  tally: cup(['#ffe14a', '#ff8ac4', '#c81f62', '#ffe3f1', '#ffb8dc', '#ff6ab0', '#ff4f9e'], { tilt: [-0.5, 0, 0] }),
  /** 404 petals that do not stay on. */
  lost: species({
    head: [0.3, 0.2, 1.65, 0.6], zone: [0, 0.18, 0.015, 0], grow: [1.1, 1.2, 0.9, 1],
    rays: [[0.1, 0.78, 0.016, 0.08], [0.1, 1.6, 0.4, 0.15], [0.8, 0.45, 0.8, 0.6]],
    colours: ['#ffe14a', '#ffffff', '#ff8ac4', '#ffffff', '#ffe3f1', '#ffffff', '#ffe3f1'], size: 1.1,
  }),
} satisfies Record<string, Species>;

export type SpeciesName = keyof typeof SPECIES;

export const isSpecies = (name: string): name is SpeciesName => Object.hasOwn(SPECIES, name);

/** What each ground colour does to a flower standing in front of it: light it throws back, shadow it takes. */
export const GROUNDS: Record<string, { bounce: string; shadow: string; depth: number }> = {
  rose: { bounce: '#e02a5e', shadow: '#8a0048', depth: 0.34 },
  sun: { bounce: '#d8701a', shadow: '#8a4300', depth: 0.3 },
  leaf: { bounce: '#1f7a55', shadow: '#01140d', depth: 0.5 },
  sky: { bounce: '#5a90c8', shadow: '#0a3f7a', depth: 0.26 },
  poppy: { bounce: '#e02a40', shadow: '#7a0a00', depth: 0.36 },
  blush: { bounce: '#d88ab0', shadow: '#8a2a5a', depth: 0.2 },
  ink: { bounce: '#7a3058', shadow: '#000000', depth: 0.55 },
};

/** A species with its petals sized for a count. */
export function sized(s: Species, count: number): Species {
  if (!s.full) return s;
  const by = Math.min(3.4, Math.sqrt(s.full / Math.max(count, 1))), [[l0, l1, w0, w1], bend, shape] = s.rays;
  return { ...s, rays: [[Math.min(l0 * by, l1 * 0.8), l1, w0 * by, w1 * by], bend, shape] };
}

/** The numbers in the order the shader reads them. */
export function packed(s: Species): Float32Array {
  return new Float32Array([
    ...s.head, ...s.zone, ...s.grow, ...s.disc.flat(), ...s.rays.flat(), ...s.edge, ...s.mix,
    s.shade, 0, s.ring ?? 0, 1,
  ]);
}

export function linear(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  const channel = (shift: number) => (((n >> shift) & 255) / 255) ** 2.2;
  return [channel(16), channel(8), channel(0)];
}
