/**
 * The model's plan, in board units. This file imports nothing, so the pages that draw the model and the scripts
 * that move it read the same numbers. East is +x and time runs east; south is +y; up is +h.
 */
export const BOARD = { w: 124, d: 66 } as const;

/** The timeline: thirty-six months, two units a month, in seven lanes. */
export const LANES = { x: 26, y: 4, month: 2, pitch: 4, depth: 3 } as const;

export function plot(lane: number, startMonth: number, endMonth: number) {
  return {
    x: LANES.x + (startMonth - 1) * LANES.month,
    y: LANES.y + lane * LANES.pitch,
    w: (endMonth - startMonth + 1) * LANES.month,
    d: LANES.depth,
  };
}

/** Where each machine stands, south of the timeline. */
export const SITES = {
  funnel: { x: 4, y: 38, w: 30, d: 24 },
  pipeline: { x: 38, y: 38, w: 24, d: 24 },
  lea: { x: 66, y: 38, w: 24, d: 24 },
  engine: { x: 94, y: 38, w: 26, d: 24 },
} as const;
export type Machine = keyof typeof SITES;

/** The matching machine: four bays side by side, and where the i-th block in a bay stands. */
export const BAYS = [4, 12, 20, 28] as const;
export function bayPlace(bay: number, index: number) {
  return { x: BAYS[bay] + (index % 2) * 3, y: 42 + Math.floor(index / 2) * 2.5 };
}
export const BLOCK = { w: 2.5, d: 2 } as const;
export const BLOCK_HEIGHT = { matched: 0.8, 'no-match': 0.4, wrong: 4, undecided: 3 } as const;

/** The pipeline machine: two pads for the instances, a pole for the lock, and five plinths in a line. */
export const PADS = { A: { x: 41, y: 41 }, B: { x: 53, y: 41 }, free: { x: 49, y: 42.5 } } as const;
export const PLINTH = { x: 39.5, y: 52, pitch: 4.5, size: 3.5, low: 0.3, high: 5 } as const;

/** The assistant's machine: the app is a building, the thread a tower, and each company a column. */
export const LEA_SITE = {
  app: { x: 68, y: 40, w: 7, d: 6, floor: 1.4 },
  thread: { x: 79, y: 40, w: 3, d: 3 },
  queue: { x: 84, y: 40, pitch: 2.5 },
  columns: { x: 68, y: 55, pitch: 5.5, size: 3.5, scale: 22 },
} as const;

/** The engine: four caller blocks, two beds, one bridge to the game, and a pile of receipts. */
export const ENGINE_SITE = {
  callers: { x: 95, y: 40, pitch: 6, w: 4.5, d: 3 },
  beds: { command: { x: 97 }, attack: { x: 109 }, y: 45, w: 5, d: 9.5, pitch: 2.5 },
  bridge: { x: 97, y: 55.5, w: 17, d: 2 },
  game: { x: 103, y: 58.5, w: 5, d: 3.5, h: 7 },
  out: { x: 104.5, y: 56 },
  receipts: { x: 114, y: 58.5, size: 3.5, step: 0.5 },
} as const;

export interface Station {
  /** The point on the board the camera looks at. */
  cx: number;
  cy: number;
  /** How much of the window the board fills: 1 shows all of it. */
  zoom: number;
  /** Degrees from straight down. 0 is a plan. */
  tilt: number;
  /** Degrees the board is turned about the vertical. */
  turn: number;
}

const site = (name: Machine, zoom = 3.1): Station => ({
  cx: SITES[name].x + SITES[name].w / 2, cy: SITES[name].y + SITES[name].d / 2 - 1, zoom, tilt: 56, turn: 24,
});

/** Where the camera stands for each part of the page. */
export const STATIONS: Record<string, Station> = {
  top: { cx: 62, cy: 34, zoom: 1, tilt: 58, turn: 30 },
  record: { cx: 62, cy: 17, zoom: 1.5, tilt: 46, turn: 14 },
  work: { cx: 34, cy: 46, zoom: 1.7, tilt: 58, turn: 30 },
  funnel: site('funnel'),
  pipeline: site('pipeline', 3.4),
  'rules-engine': { cx: 88, cy: 6, zoom: 2.4, tilt: 52, turn: 20 },
  'agent-instructions': { cx: 88, cy: 6, zoom: 2.4, tilt: 52, turn: 42 },
  projects: { cx: 92, cy: 46, zoom: 1.7, tilt: 58, turn: 30 },
  'ledger-assistant': site('lea', 3.4),
  'citadel-ops': site('engine', 3.2),
  builds: { cx: 88, cy: 28, zoom: 2.2, tilt: 54, turn: 34 },
  experience: { cx: 62, cy: 18, zoom: 1.3, tilt: 18, turn: 0 },
  education: { cx: 56, cy: 16, zoom: 1.9, tilt: 30, turn: 10 },
  contact: { cx: 62, cy: 34, zoom: 1.05, tilt: 66, turn: 48 },
  plan: { cx: 62, cy: 33, zoom: 1, tilt: 0, turn: 0 },
};

/** The class that carries one dimension of a volume, for markup that may not use a `style` attribute. */
export function dim(axis: 'x' | 'y' | 'w' | 'd' | 'h', value: number): string {
  const step = axis === 'h' ? 10 : 2;
  const snapped = Math.round(value * step) / step;
  return `${axis}-${String(snapped).replace('.', '_')}`;
}
