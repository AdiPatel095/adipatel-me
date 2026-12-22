// Turning a 3D object with the pointer, the arrow keys or buttons. It sets `--rx` and `--rz` on the
// object, so labels that face the viewer can undo the same angles.
import { clamp, prefersReducedMotion } from '../shared/dom.js';

export interface Orbit {
  turn(degrees: number): void;
  /** True right after a drag, so the press that ended it is not taken as a click. */
  readonly dragged: boolean;
}

export function orbit(scene: HTMLElement, object: HTMLElement, start: { rx: number; rz: number }): Orbit {
  let { rx, rz } = start;
  let velocity = 0;
  let frame = 0;
  let pointer = -1;
  let last = { x: 0, y: 0 };
  let travelled = 0;
  let dragged = false;

  const paint = () => {
    object.style.setProperty('--rx', `${rx.toFixed(2)}deg`);
    object.style.setProperty('--rz', `${rz.toFixed(2)}deg`);
  };

  function glide() {
    if (Math.abs(velocity) < 0.02 || prefersReducedMotion()) return;
    rz += velocity;
    velocity *= 0.93;
    paint();
    frame = requestAnimationFrame(glide);
  }

  scene.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    pointer = event.pointerId;
    last = { x: event.clientX, y: event.clientY };
    travelled = 0;
    velocity = 0;
    cancelAnimationFrame(frame);
  });
  scene.addEventListener('pointermove', (event) => {
    if (event.pointerId !== pointer) return;
    const dx = event.clientX - last.x;
    const dy = event.clientY - last.y;
    travelled += Math.abs(dx) + Math.abs(dy);
    if (travelled < 6) return;
    if (!scene.hasPointerCapture(pointer)) scene.setPointerCapture(pointer);
    scene.toggleAttribute('data-dragging', true);
    last = { x: event.clientX, y: event.clientY };
    rz += dx * 0.34;
    if (event.pointerType !== 'touch') rx = clamp(rx - dy * 0.22, 40, 74);
    velocity = dx * 0.34;
    paint();
  });
  const release = (event: PointerEvent) => {
    if (event.pointerId !== pointer) return;
    pointer = -1;
    dragged = travelled >= 6;
    scene.removeAttribute('data-dragging');
    if (dragged) glide();
    setTimeout(() => { dragged = false; }, 0);
  };
  scene.addEventListener('pointerup', release);
  scene.addEventListener('pointercancel', release);
  scene.addEventListener('click', (event) => {
    if (dragged) event.preventDefault();
  }, true);
  scene.addEventListener('keydown', (event) => {
    const step = { ArrowLeft: -12, ArrowRight: 12 }[event.key];
    const tilt = { ArrowUp: 6, ArrowDown: -6 }[event.key];
    if (step === undefined && tilt === undefined) return;
    event.preventDefault();
    rz += step ?? 0;
    rx = clamp(rx + (tilt ?? 0), 40, 74);
    paint();
  });

  paint();
  return {
    turn(degrees: number) {
      rz += degrees;
      paint();
    },
    get dragged() { return dragged; },
  };
}
