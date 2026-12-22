/**
 * The type as an instrument. Headlines are split into letters that trade width along the font's width axis: the
 * letters near the pointer take width and the rest of the line gives it up, so a line set to the measure stays
 * exactly on the measure. Scrolling sends the same swell along each line as it crosses the window.
 */
import table from '../fit-table.js';

const { widths: GRID, advances: ADVANCES } = table as { widths: number[]; advances: Record<string, number[]> };
const AXIS = { min: GRID[0], max: GRID[GRID.length - 1] };
const SWELL = 58;
const FONT = '900 40px "Roboto Serif Running Display"';

interface Letter {
  node: HTMLElement;
  glyph: number[];
  /** How far into the swell this letter is, 0 to 1, eased toward `goal` each frame. */
  level: number;
  goal: number;
  applied: number;
}

interface Row {
  letters: Letter[];
  /** Type size in px. */
  size: number;
  /** The width the row must keep, in em. */
  target: number;
  rest: number;
  /** Letter centres at rest, in px from the row's left edge. */
  centres: number[];
  width: number;
}

interface Line {
  host: HTMLElement;
  /** A fitted line keeps to the measure. A free line keeps whatever width it has at rest. */
  fitted: boolean;
  letters: Letter[];
  rows: Row[];
  visible: boolean;
  stale: boolean;
  /** Free lines hand the type back to CSS when nothing is touching them. */
  held: boolean;
}

function advanceOf(glyph: number[], wdth: number): number {
  const at = Math.min(Math.max(wdth, AXIS.min), AXIS.max);
  const upper = Math.max(1, GRID.findIndex((value) => value >= at));
  const share = (at - GRID[upper - 1]) / (GRID[upper] - GRID[upper - 1]);
  return glyph[upper - 1] + (glyph[upper] - glyph[upper - 1]) * share;
}

/** The base setting at which a row, with its swell applied, is exactly `target` em wide. */
function solve(row: Row, swell: number, floor: number, ceiling: number): number {
  const total = (base: number) => row.letters.reduce((sum, letter) =>
    sum + advanceOf(letter.glyph, Math.min(Math.max(base + swell * letter.level, floor), ceiling)), 0);
  let low = floor - Math.abs(swell);
  let high = ceiling + Math.abs(swell);
  for (let pass = 0; pass < 18; pass++) {
    const middle = (low + high) / 2;
    if (total(middle) < row.target) low = middle;
    else high = middle;
  }
  return low;
}

function split(host: HTMLElement): Letter[] | null {
  const text = host.textContent ?? '';
  if ([...text].some((char) => !ADVANCES[char])) return null;
  const letters: Letter[] = [];
  const holders = host.classList.contains('fit') ? [...host.querySelectorAll<HTMLElement>('.fit__w')] : [host];
  for (const holder of holders) {
    const nodes = [...(holder.textContent ?? '')].map((char) => {
      const node = document.createElement('i');
      node.textContent = char;
      letters.push({ node, glyph: ADVANCES[char], level: 0, goal: 0, applied: NaN });
      return node;
    });
    holder.replaceChildren(...nodes);
  }
  // The letters are for the eye. The heading keeps its words for everything else.
  host.setAttribute('aria-label', text.replace(/\s+/g, ' ').trim());
  return letters;
}

export function setupInstrument() {
  const hosts = [...document.querySelectorAll<HTMLElement>('[data-instrument]')];
  if (!hosts.length) return;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const lines: Line[] = [];
  const pointer = { x: 0, y: 0, on: false };
  let energy = 0;
  let lastScroll = scrollY;
  let frame = 0;
  let lastTime = 0;

  function measure(line: Line) {
    line.stale = false;
    const frameBox = line.host.getBoundingClientRect();
    const byTop = new Map<number, Letter[]>();
    for (const letter of line.letters) {
      if (!letter.node.offsetParent) continue;
      const top = Math.round(letter.node.getBoundingClientRect().top - frameBox.top);
      byTop.set(top, [...(byTop.get(top) ?? []), letter]);
    }
    line.rows = [...byTop.values()].map((letters) => {
      const style = getComputedStyle(letters[0].node);
      const size = parseFloat(style.fontSize);
      const rest = parseFloat(style.fontStretch) || 100;
      const natural = letters.reduce((sum, letter) => sum + advanceOf(letter.glyph, rest), 0);
      const target = line.fitted ? (line.host.clientWidth - 2.5) / size : natural;
      const row: Row = { letters, size, target, rest, centres: [], width: target * size };
      let x = 0;
      const base = line.fitted ? solve({ ...row, letters: letters.map((letter) => ({ ...letter, level: 0 })) }, 0, AXIS.min, AXIS.max) : rest;
      row.rest = base;
      for (const letter of letters) {
        const width = advanceOf(letter.glyph, base) * size;
        row.centres.push(x + width / 2);
        x += width;
      }
      return row;
    });
  }

  function apply(line: Line, force = false) {
    const floor = Number(line.host.dataset.instrumentMin ?? AXIS.min);
    const ceiling = Number(line.host.dataset.instrumentMax ?? AXIS.max);
    for (const row of line.rows) {
      // A row resting wide has nowhere to swell to, so its letters pinch under the pointer instead.
      const swell = row.rest > 112 ? -SWELL : SWELL;
      const moving = row.letters.some((letter) => letter.level > 0.002);
      if (!line.fitted && !moving) {
        if (line.held || force) for (const letter of row.letters) letter.node.style.fontVariationSettings = '';
        for (const letter of row.letters) letter.applied = NaN;
        continue;
      }
      const base = solve(row, swell, Math.max(AXIS.min, floor), Math.min(AXIS.max, ceiling));
      for (const letter of row.letters) {
        const wdth = Math.round(Math.min(Math.max(base + swell * letter.level, AXIS.min), AXIS.max) * 100) / 100;
        if (wdth === letter.applied) continue;
        letter.applied = wdth;
        letter.node.style.fontVariationSettings = `"opsz" 144, "wdth" ${wdth}`;
      }
    }
    line.held = line.rows.some((row) => row.letters.some((letter) => letter.level > 0.002));
  }

  /** Sets every letter's goal from the pointer and the scroll swell. Returns whether anything is still moving. */
  function aim(line: Line, step: number): boolean {
    const box = line.host.getBoundingClientRect();
    let moving = false;
    let top = box.top;
    for (const row of line.rows) {
      const height = row.size * 0.94;
      const middle = top + height / 2;
      top += height;
      const spread = Math.max(row.size * 0.42, row.width * 0.09);
      const reach = pointer.on ? Math.max(0, 1 - ((pointer.y - middle) / (row.size * 0.8)) ** 2) : 0;
      // The swell from scrolling starts at the left as the row enters and leaves at the right.
      const progress = (innerHeight - middle) / innerHeight;
      const crest = row.width * (progress * 1.3 - 0.15);
      row.letters.forEach((letter, index) => {
        const centre = row.centres[index];
        const near = reach * Math.exp(-((pointer.x - box.left - centre) ** 2) / (2 * spread * spread));
        const wave = energy * Math.exp(-((crest - centre) ** 2) / (2 * (spread * 1.25) ** 2));
        letter.goal = Math.max(near, wave);
        letter.level += (letter.goal - letter.level) * step;
        if (Math.abs(letter.goal - letter.level) < 0.002) letter.level = letter.goal;
        else moving = true;
      });
    }
    return moving;
  }

  function tick(time: number) {
    frame = 0;
    const elapsed = Math.min(64, time - (lastTime || time - 16));
    lastTime = time;
    const step = 1 - Math.exp(-elapsed / 90);
    energy *= Math.exp(-elapsed / 420);
    if (energy < 0.004) energy = 0;
    let moving = energy > 0;
    for (const line of lines) {
      if (!line.visible) continue;
      if (line.stale) measure(line);
      if (aim(line, step)) moving = true;
      apply(line);
    }
    if (moving) wake();
    else lastTime = 0;
  }

  function wake() {
    if (!frame && !still.matches && !document.hidden) frame = requestAnimationFrame(tick);
  }

  function settle(line: Line) {
    measure(line);
    for (const letter of line.letters) letter.level = letter.goal = 0;
    apply(line, true);
  }

  const seen = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const line = lines.find((candidate) => candidate.host === entry.target);
      if (line) line.visible = entry.isIntersecting;
    }
    wake();
  }, { rootMargin: '120px 0px' });
  const resized = new ResizeObserver((entries) => {
    for (const entry of entries) {
      const line = lines.find((candidate) => candidate.host === entry.target);
      if (line) settle(line);
    }
  });

  void document.fonts.ready.then(async () => {
    try {
      await document.fonts.load(FONT);
    } catch {
      return;
    }
    if (!document.fonts.check(FONT)) return;
    for (const host of hosts) {
      const letters = split(host);
      if (!letters) continue;
      const line: Line = { host, fitted: host.classList.contains('fit'), letters, rows: [], visible: false, stale: true, held: false };
      lines.push(line);
      settle(line);
      seen.observe(host);
      resized.observe(host);
    }
    document.documentElement.dataset.instrument = 'ready';
  });

  addEventListener('pointermove', (event) => {
    if (event.pointerType === 'touch') return;
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    pointer.on = true;
    wake();
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => {
    pointer.on = false;
    wake();
  });
  addEventListener('scroll', () => {
    const moved = Math.abs(scrollY - lastScroll);
    lastScroll = scrollY;
    energy = Math.min(1, energy + moved / 260);
    // A free line's rest width is animated by CSS as it scrolls in, so it is read again each time.
    for (const line of lines) if (!line.fitted && line.visible) line.stale = true;
    wake();
  }, { passive: true });
  still.addEventListener('change', () => {
    energy = 0;
    pointer.on = false;
    for (const line of lines) settle(line);
  });
  document.addEventListener('visibilitychange', wake);
}
