// The feel of paper: a loose object lifts under the pointer, follows it on a spring, swings a
// little with its speed, and springs back to where it lies when let go. Tickets and slips move
// between piles the same way.
import { prefersReducedMotion } from '../shared/dom.js';

const STIFFNESS = 420;
const DAMPING = 34;

interface Body {
  element: HTMLElement;
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetX: number;
  targetY: number;
  held: boolean;
}

const bodies = new Set<Body>();
let running = false;
let last = 0;
// Every loose object on the desk, so one button can put them all back.
const desk = new Map<HTMLElement, () => void>();

function paint(body: Body) {
  const lean = Math.max(-6, Math.min(6, body.vx * 0.012));
  const lift = body.held ? 1.03 : 1;
  body.element.style.transform = Math.abs(body.x) < 0.05 && Math.abs(body.y) < 0.05 && !body.held
    ? ''
    : `translate(${body.x.toFixed(2)}px, ${body.y.toFixed(2)}px) rotate(${lean.toFixed(2)}deg) scale(${lift})`;
}

function step(now: number) {
  const dt = Math.min(0.032, (now - last) / 1000 || 0.016);
  last = now;
  for (const body of bodies) {
    const ax = STIFFNESS * (body.targetX - body.x) - DAMPING * body.vx;
    const ay = STIFFNESS * (body.targetY - body.y) - DAMPING * body.vy;
    body.vx += ax * dt;
    body.vy += ay * dt;
    body.x += body.vx * dt;
    body.y += body.vy * dt;
    const settled = !body.held && Math.abs(body.vx) + Math.abs(body.vy) < 4 && Math.abs(body.x - body.targetX) + Math.abs(body.y - body.targetY) < 0.4;
    if (settled) {
      body.x = body.targetX;
      body.y = body.targetY;
      body.vx = 0;
      body.vy = 0;
      if (body.targetX === 0 && body.targetY === 0) bodies.delete(body);
    }
    paint(body);
  }
  if (bodies.size) requestAnimationFrame(step);
  else running = false;
}

function wake() {
  if (running) return;
  running = true;
  last = performance.now();
  requestAnimationFrame(step);
}

/** Makes an object something you can pick up with a mouse or pen. Touch keeps scrolling the page. */
export function loose(element: HTMLElement): { home(): void } {
  const body: Body = { element, x: 0, y: 0, vx: 0, vy: 0, targetX: 0, targetY: 0, held: false };
  let pointer = -1;
  let start = { x: 0, y: 0 };
  let rest = { x: 0, y: 0 };
  // How far it may be carried left and right before it would leave the desk.
  let reach = { left: 0, right: 0 };

  element.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || event.pointerType === 'touch' || prefersReducedMotion()) return;
    if ((event.target as HTMLElement).closest('a, button, summary, input, [role="button"]')) return;
    pointer = event.pointerId;
    start = { x: event.clientX, y: event.clientY };
    rest = { x: body.targetX, y: body.targetY };
    const box = element.getBoundingClientRect();
    reach = { left: Math.min(0, 8 - box.left), right: Math.max(0, innerWidth - 8 - box.right) };
  });
  element.addEventListener('pointermove', (event) => {
    if (event.pointerId !== pointer) return;
    const dx = Math.max(reach.left, Math.min(reach.right, event.clientX - start.x));
    const dy = event.clientY - start.y;
    if (!body.held && Math.abs(dx) + Math.abs(dy) < 6) return;
    if (!body.held) {
      body.held = true;
      element.setPointerCapture(pointer);
      element.toggleAttribute('data-held', true);
      getSelection()?.removeAllRanges();
    }
    body.targetX = rest.x + dx;
    body.targetY = rest.y + dy;
    bodies.add(body);
    wake();
  });
  const release = (event: PointerEvent) => {
    if (event.pointerId !== pointer) return;
    pointer = -1;
    if (!body.held) return;
    body.held = false;
    element.removeAttribute('data-held');
    // It stays where it was put, as paper does. "Square up the desk" brings everything home.
    bodies.add(body);
    wake();
  };
  element.addEventListener('pointerup', release);
  element.addEventListener('pointercancel', release);
  const home = () => {
    body.targetX = 0;
    body.targetY = 0;
    bodies.add(body);
    wake();
  };
  desk.set(element, home);
  return { home };
}

/** Puts every loose object back where it lies. Objects that have left the page are forgotten. */
export function squareUp(): void {
  for (const [element, home] of desk) {
    if (element.isConnected) home();
    else desk.delete(element);
  }
}

/** Moves slips to wherever `mutate` puts them, on a spring. A new slip starts from `birth`. */
export function settle(scope: HTMLElement, selector: string, mutate: () => void, animate: boolean, birth?: DOMRect): void {
  const before = new Map([...scope.querySelectorAll<HTMLElement>(selector)].map((slip) => [slip, slip.getBoundingClientRect()]));
  mutate();
  if (!animate || prefersReducedMotion()) return;
  for (const slip of scope.querySelectorAll<HTMLElement>(selector)) {
    const old = before.get(slip) ?? birth;
    if (!old) continue;
    const now = slip.getBoundingClientRect();
    const dx = old.left - now.left;
    const dy = old.top - now.top;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
    const swing = Math.max(-5, Math.min(5, dx * 0.03));
    slip.animate([
      { transform: `translate(${dx}px, ${dy}px) rotate(${swing}deg)`, boxShadow: '0 16px 16px -8px rgb(30 4 8 / 0.7)' },
      { transform: 'none', boxShadow: '0 6px 8px -5px rgb(30 4 8 / 0.6)' },
    ], { duration: 420, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
  }
}

/** Lands a stamp: it comes down hard and the sheet under it gives. */
export function stamp(mark: HTMLElement, sheet: HTMLElement | null, animate: boolean): void {
  mark.removeAttribute('data-landed');
  if (!animate || prefersReducedMotion()) return;
  void mark.offsetWidth;
  mark.setAttribute('data-landed', '');
  sheet?.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(2px)' }, { transform: 'translateY(0)' }], { duration: 180, delay: 120, easing: 'ease-out' });
}
