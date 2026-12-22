// The stem a model's work travels on. Routes are curves given in shares of the model's box, so the same
// numbers place the stems the renderer draws, the marks in the page, and the buds that ride along.

import type { Garden } from '../garden.js';
import { all, groundOf, prefersStill } from '../kit.js';

type Place = readonly [number, number];
export type Route = readonly [Place, Place, Place, Place];

interface Leg { route: string; from: number; to: number; ms: number }

/** A bud on the vine: one command, or one request. */
export interface Rider {
  element: HTMLElement;
  /** Where it is now. */
  route: string;
  t: number;
  legs: Leg[];
  since: number;
  done: (() => void) | null;
}

export class Vine {
  readonly riders = new Set<Rider>();
  private frame = 0;

  constructor(private readonly box: HTMLElement, private readonly garden: Garden | null, private readonly routes: () => Record<string, Route>, widths: Record<string, [number, number]>) {
    const ground = groundOf(box);
    for (const [name, width] of Object.entries(widths)) {
      garden?.stem(() => {
        const route = this.routes()[name], bounds = this.box.getBoundingClientRect();
        const at = ([x, y]: Place) => ({ x: bounds.left + bounds.width * x, y: bounds.top + scrollY + bounds.height * y });
        return [at(route[0]), at(route[1]), at(route[2]), at(route[3])];
      }, { ground, width, goal: 1 });
    }
    if (!garden) this.sketch(Object.keys(widths));
    // A knuckle wherever stems meet.
    const joints = document.createElement('ul');
    joints.className = 'knuckles';
    joints.setAttribute('aria-hidden', 'true');
    joints.append(...Object.keys(widths).map(() => document.createElement('li')));
    box.append(joints);
    all<HTMLElement>(joints, 'li').forEach((item, i) => this.keep(item, Object.keys(widths)[i], 0));
  }

  /** Without the renderer the stems are drawn as plain lines. */
  private sketch(names: string[]) {
    const space = 'http://www.w3.org/2000/svg', svg = document.createElementNS(space, 'svg');
    svg.setAttribute('class', 'vine__lines');
    svg.setAttribute('aria-hidden', 'true');
    const draw = () => {
      const { clientWidth: w, clientHeight: h } = this.box, routes = this.routes();
      svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
      svg.replaceChildren(...names.map((name) => {
        const path = document.createElementNS(space, 'path'), [a, b, c, d] = routes[name].map(([x, y]) => `${x * w} ${y * h}`);
        path.setAttribute('d', `M${a}C${b} ${c} ${d}`);
        return path;
      }));
    };
    this.box.prepend(svg);
    new ResizeObserver(draw).observe(this.box);
  }

  point(name: string, t: number): { x: number; y: number } {
    const [a, b, c, d] = this.routes()[name], m = 1 - t, w = [m * m * m, 3 * m * m * t, 3 * m * t * t, t * t * t];
    const sum = (i: 0 | 1) => w[0] * a[i] + w[1] * b[i] + w[2] * c[i] + w[3] * d[i];
    return { x: sum(0) * this.box.clientWidth, y: sum(1) * this.box.clientHeight };
  }

  /** Sets the marks of a list at places along a route, and keeps them there. */
  marks(list: Element, name: string, places: readonly number[]) {
    all<HTMLElement>(list, 'li').forEach((item, i) => this.keep(item, name, places[i]));
  }

  private keep(item: HTMLElement, name: string, t: number) {
    const set = () => {
      const { x, y } = this.point(name, t);
      item.style.translate = `${x}px ${y}px`;
    };
    new ResizeObserver(set).observe(this.box);
    set();
  }

  add(route: string, t: number, colour: string, label: string): Rider {
    const element = document.createElement('span');
    element.className = `rider rider--${label}`;
    element.dataset.flower = 'bud';
    element.dataset.petals = '5';
    element.dataset.live = '';
    element.setAttribute('aria-hidden', 'true');
    this.box.append(element);
    const rider: Rider = { element, route, t, legs: [], since: 0, done: null };
    this.riders.add(rider);
    this.put(rider);
    const bloom = this.garden?.plant(element);
    if (bloom) for (let i = 0; i < 5; i++) bloom.tint(i, colour);
    return rider;
  }

  /** Sends a bud along one or more legs. With reduced motion it is simply there. */
  go(rider: Rider, legs: Leg[], done: (() => void) | null = null) {
    rider.done?.();
    rider.done = done;
    if (prefersStill()) {
      const last = legs[legs.length - 1];
      if (last) { rider.route = last.route; rider.t = last.to; }
      rider.legs = [];
      this.put(rider);
      rider.done = null;
      done?.();
      return;
    }
    rider.legs = legs;
    rider.since = performance.now();
    this.frame ||= requestAnimationFrame(this.move);
  }

  remove(rider: Rider) {
    this.riders.delete(rider);
    this.garden?.pull(rider.element);
    rider.element.remove();
  }

  clear() { for (const rider of [...this.riders]) this.remove(rider); }

  private put(rider: Rider) {
    const { x, y } = this.point(rider.route, rider.t);
    rider.element.style.translate = `${x}px ${y}px`;
  }

  private readonly move = (now: number) => {
    this.frame = 0;
    let moving = false;
    for (const rider of [...this.riders]) {
      const leg = rider.legs[0];
      if (!leg) continue;
      const x = Math.min(1, Math.max(0, (now - rider.since) / leg.ms)), eased = rider.legs.length > 1 ? x : 1 - (1 - x) ** 2;
      rider.route = leg.route;
      rider.t = leg.from + (leg.to - leg.from) * eased;
      this.put(rider);
      if (x >= 1) {
        rider.legs.shift();
        rider.since = now;
        if (!rider.legs.length) { const { done } = rider; rider.done = null; done?.(); }
      }
      moving = true;
    }
    if (moving) this.frame = requestAnimationFrame(this.move);
  };
}

/** What both views do the same way: the line about what just happened, the statements, and the two buttons. */
export function narrator(root: HTMLElement, statements: readonly string[]) {
  const now = root.querySelector('[data-now]'), announce = root.querySelector('[data-announce]');
  const shows = all<HTMLElement>(root, '[data-shows]');
  return {
    say(lines: readonly string[], shown: readonly (1 | 2 | 3)[]) {
      if (lines.length && now) now.textContent = lines[lines.length - 1];
      for (const lamp of shown) shows.find((item) => item.dataset.shows === String(lamp))?.classList.add('is-shown');
      const words = [...lines, ...shown.map((lamp) => `Shown: ${statements[lamp - 1]}`)];
      if (words.length && announce) announce.textContent = words.join(' ');
    },
    reset(text: string) {
      if (now) now.textContent = text;
      if (announce) announce.textContent = text;
      for (const item of shows) item.classList.remove('is-shown');
    },
  };
}
