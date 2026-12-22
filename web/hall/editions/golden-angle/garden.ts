// Ties the renderer to the page: which element carries which flower, when it grows, and what each one
// does when it is touched. Without WebGL there is no garden, and everything here has a plain equivalent.

import { Bloom, Flora, type Point, type Stem } from './flora/flora.js';
import { isSpecies, SPECIES } from './flora/species.js';
import { all, groundOf, grouped, must, prefersStill, whenSeen } from './kit.js';

const GREEN = '#1f8a4c';
const GREENS: Record<string, string> = { leaf: '#4fae6a', ink: '#3f9a5c', poppy: '#0a5a34', sky: '#168a50' };

export interface Garden {
  flora: Flora;
  of(element: Element): Bloom | undefined;
  plant(element: HTMLElement): Bloom | undefined;
  pull(element: Element): void;
  stem(path: Stem['path'], options: { ground: string; width?: [number, number]; goal?: number }): Stem;
  /** The middle of an element in page pixels. */
  middle(element: Element): Point;
}

export function startGarden(): Garden | null {
  const root = document.documentElement;
  const host = document.createElement('div');
  host.className = 'stage';
  host.setAttribute('aria-hidden', 'true');
  document.body.append(host);
  const fail = () => { root.classList.add('no-flowers'); host.remove(); };
  const flora = Flora.create(host, { still: prefersStill(), force: root.hasAttribute('data-draw'), onLost: fail });
  if (!flora) { fail(); return null; }

  const planted = new Map<Element, Bloom>();
  const middle = (element: Element): Point => {
    const box = element.getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 + scrollY };
  };
  const garden: Garden = {
    flora,
    of: (element) => planted.get(element),
    plant(element) {
      const { flower = '', petals = '0', room, growth, touch, live, crosses } = element.dataset;
      if (!isSpecies(flower)) return undefined;
      const bloom = flora.add(element, {
        species: SPECIES[flower], petals: Number(petals), room: room ? Number(room) : undefined, ground: groundOf(element),
        growth: Number(growth ?? 600), touch: touch !== undefined, crosses: crosses !== undefined, grown: false,
      });
      planted.set(element, bloom);
      if (live !== undefined) bloom.begun = true;
      return bloom;
    },
    pull(element) {
      const bloom = planted.get(element);
      if (bloom) flora.remove(bloom);
      planted.delete(element);
    },
    stem: (path, { ground, width = [5, 3], goal = 1 }) => flora.stem({ path, width, colour: GREENS[ground] ?? GREEN, ground, goal }),
    middle,
  };

  for (const element of all<HTMLElement>(document, '[data-flower]')) {
    const bloom = garden.plant(element);
    if (!bloom || bloom.begun || element.dataset.shed !== undefined) continue;
    whenSeen(element, 0.12, () => { bloom.begun = true; flora.wake(); });
  }
  if (flora.still) for (const bloom of flora.blooms) bloom.finish();
  document.addEventListener('garden:settle', () => flora.settle());

  picking(garden);
  dandelion(garden);
  twins(garden);
  shedding(garden);
  bouquet(garden);
  return garden;
}

/** The first flower: take a petal and it grows back. */
function picking({ flora, of }: Garden) {
  const flower = document.querySelector<HTMLElement>('.hero__flower');
  const bloom = flower && of(flower);
  if (!flower || !bloom) return;
  const tally = must<HTMLElement>(document, '[data-tally]'), status = must<HTMLElement>(document, '[data-pick-status]');
  const button = must<HTMLButtonElement>(document, '[data-pick]');
  bloom.onCount = (count) => { tally.textContent = `${grouped(count)} petals`; };
  const take = (index: number) => {
    if (index < 0 || !flora.drop(bloom, index, { regrowAfter: 900 })) return;
    status.textContent = `${grouped(bloom.count)} petals. One is growing back.`;
  };
  button.hidden = false;
  button.addEventListener('click', () => {
    // A petal near the rim, where it can be seen to go.
    take(Math.floor(bloom.petals * (0.55 + Math.random() * 0.44)));
  });
  flower.addEventListener('click', (event) => {
    const box = flower.getBoundingClientRect();
    take(bloom.petalAt(event.clientX - box.left - box.width / 2, event.clientY - box.top - box.height / 2));
  });
}

/** A hundred seeds. Blow, and eighty go. */
function dandelion({ flora, stem, middle }: Garden) {
  const element = document.querySelector<HTMLElement>('[data-clock]');
  if (!element) return;
  const seeds = Number(element.dataset.clock), blown = Number(element.dataset.blow);
  // The stalk bends away and leaves by the edge of the page.
  const stalk = stem(() => {
    const top = middle(element), r = element.getBoundingClientRect().width / 2, wide = innerWidth > 700;
    const foot = wide ? { x: -70, y: top.y + r * 1.75 } : { x: innerWidth + 40, y: top.y + r * 1.3 };
    return [foot, { x: top.x - r * (wide ? 0.62 : -0.42), y: top.y + r * (wide ? 1.55 : 1.32) }, { x: top.x - r * 0.04, y: top.y + r * 0.85 }, top];
  }, { ground: groundOf(element), width: [8, 5], goal: 0 });
  whenSeen(element, 0, () => void import('./flora/dandelion.js').then(({ Dandelion }) => {
    const clock = new Dandelion(flora, element, seeds);
    whenSeen(element, 0.3, () => { clock.begun = true; stalk.goal = 1; flora.wake(); });
    const text = must<HTMLElement>(document, '[data-clock-text]'), button = must<HTMLButtonElement>(document, '[data-clock-button]');
    const [before, after] = [text.textContent ?? '', text.dataset.after ?? ''], [blow, regrow] = [button.textContent ?? '', button.dataset.after ?? ''];
    button.hidden = false;
    text.setAttribute('aria-live', 'polite');
    button.addEventListener('click', () => {
      const full = clock.gone.size === 0;
      if (full) clock.blow(blown);
      else clock.regrow();
      text.textContent = full ? after : before;
      button.textContent = full ? regrow : blow;
    });
  }).catch(() => element.classList.add('is-picture')), '700px');
}

/** The same flower twice: one opens over minutes, the other in seconds. */
function twins({ flora, of }: Garden) {
  const slow = document.querySelector('[data-slow]'), quick = document.querySelector('[data-quick]'), again = document.querySelector<HTMLButtonElement>('[data-again]');
  const pair = [slow, quick].map((element) => (element ? of(element) : undefined));
  if (!again || !pair[0] || !pair[1]) return;
  pair[0].growth = 180_000;
  pair[1].growth = 2_400;
  again.hidden = flora.still;
  again.addEventListener('click', () => {
    for (const bloom of pair) if (bloom) { const petals = bloom.petals; bloom.want(0); bloom.state.fill(0); bloom.want(petals); bloom.begun = true; }
    flora.wake();
  });
}

/** 404 petals, and none of them stay on. */
function shedding({ flora, of }: Garden) {
  const element = document.querySelector<HTMLElement>('[data-shed]');
  const bloom = element && of(element);
  if (!element || !bloom) return;
  bloom.finish();
  flora.wake();
  if (flora.still) return;
  const floor = () => (element.closest('.field')?.getBoundingClientRect().bottom ?? innerHeight) + scrollY - 10;
  let left = bloom.petals;
  const shed = () => {
    const ground = floor();
    for (let i = 0; i < 6 && left > 0; i++) {
      left -= 1;
      flora.drop(bloom, left, { floor: ground - Math.random() * 40, push: (Math.random() - 0.5) * innerWidth * 0.62 });
      bloom.want(left);
      bloom.state[left * 4] = 0;
    }
    if (left > 0) window.setTimeout(shed, 34);
  };
  window.setTimeout(shed, 900);
}

/** One of each flower, held together at the foot. */
function bouquet({ stem, middle, flora }: Garden) {
  const vase = document.querySelector<HTMLElement>('[data-bouquet]');
  if (!vase) return;
  for (const element of all<HTMLElement>(vase, '[data-stem]')) {
    const made = stem(() => {
      const top = middle(element), box = vase.getBoundingClientRect(), hold = { x: box.left + box.width / 2 + (top.x - box.left - box.width / 2) * 0.09, y: box.bottom + scrollY };
      const foot = { x: hold.x - (top.x - hold.x) * 0.1, y: hold.y + 60 };
      return [foot, { x: hold.x, y: hold.y - 60 }, { x: top.x * 0.72 + hold.x * 0.28, y: top.y + (hold.y - top.y) * 0.42 }, top];
    }, { ground: 'ink', width: [5, 3.5], goal: 0 });
    whenSeen(vase, 0.1, () => { made.goal = 1; flora.wake(); });
  }
}
