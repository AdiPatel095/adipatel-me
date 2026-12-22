// The board view of a model: plates stacked in 3D and a pulse for each record. A pulse drops
// through a via to the plate below, then runs along it. Nothing here knows the rules.
import { prefersReducedMotion } from '../shared/dom.js';
import { orbit } from './orbit.js';

type Point = [number, number, number];

/** Something else that shows the same records: the 3D world, when it is running. */
export interface Mirror {
  mark(name: string, attribute: string, on: boolean): void;
  move(id: string, kind: string, path: string[], duration: number, animate: boolean): void;
  remove(id: string, after?: number): void;
}
let mirror: Mirror | null = null;
export function setMirror(next: Mirror | null): void {
  mirror = next;
}

const GAP = 74;
const at = ([x, y, z]: Point) => `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, ${(z + 5).toFixed(1)}px)`;

export class Board {
  private readonly space: HTMLElement;
  private readonly layer: HTMLElement;
  private readonly tokens = new Map<string, { element: HTMLElement; point: Point }>();

  constructor(root: HTMLElement) {
    this.space = root.querySelector<HTMLElement>('[data-space]')!;
    this.layer = root.querySelector<HTMLElement>('[data-tokens]')!;
    orbit(root, this.space, { rx: 60, rz: -34 });
  }

  private point(name: string): Point {
    const anchor = this.space.querySelector<HTMLElement>(`[data-anchor="${name}"]`);
    const plate = anchor?.closest<HTMLElement>('.st-plate');
    if (!anchor || !plate) return [0, 0, 0];
    // Offsets are layout positions inside the plate, so the 3D turn does not disturb them.
    let x = anchor.offsetWidth / 2;
    let y = anchor.offsetHeight / 2;
    for (let node: HTMLElement | null = anchor; node && node !== plate; node = node.offsetParent as HTMLElement | null) {
      x += node.offsetLeft;
      y += node.offsetTop;
    }
    const level = Number(getComputedStyle(plate).getPropertyValue('--z')) || 0;
    return [x, y, level * GAP];
  }

  has(id: string): boolean {
    return this.tokens.has(id);
  }

  /** Marks an anchor, for a locked caller or the like. */
  mark(name: string, attribute: string, on: boolean): void {
    this.space.querySelector(`[data-anchor="${name}"]`)?.toggleAttribute(attribute, on);
    mirror?.mark(name, attribute, on);
  }

  /** Puts a pulse at an anchor, or moves the one with this id there by way of `via`. */
  move(id: string, kind: string, path: string[], duration: number, animate: boolean): void {
    mirror?.move(id, kind, path, duration, animate);
    const points = path.map((name) => this.point(name));
    const end = points[points.length - 1];
    let token = this.tokens.get(id);
    if (!token) {
      const element = document.createElement('span');
      element.className = 'st-token';
      this.layer.append(element);
      token = { element, point: points[0] };
      this.tokens.set(id, token);
    }
    token.element.dataset.kind = kind;
    const stops: Point[] = [token.point];
    for (const point of points) {
      const previous = stops[stops.length - 1];
      // Change plate first, straight down or up, then travel along the new plate.
      if (previous[2] !== point[2]) stops.push([previous[0], previous[1], point[2]]);
      stops.push(point);
    }
    token.point = end;
    for (const running of token.element.getAnimations()) running.cancel();
    token.element.style.transform = at(end);
    if (!animate || prefersReducedMotion() || stops.length < 2) return;
    token.element.animate(stops.map((stop) => ({ transform: at(stop) })), { duration, easing: 'linear' });
  }

  remove(id: string, after = 0): void {
    const token = this.tokens.get(id);
    if (!token) return;
    mirror?.remove(id, after);
    this.tokens.delete(id);
    if (!after || prefersReducedMotion()) {
      token.element.remove();
      return;
    }
    const fade = token.element.animate({ opacity: [1, 1, 0] }, { duration: after, easing: 'linear' });
    fade.finished.then(() => token.element.remove(), () => token.element.remove());
  }

  clear(): void {
    for (const id of [...this.tokens.keys()]) this.remove(id);
  }
}
