import type { ModelEnvironment } from '../../../../models/shared/env.js';

export { isControlDisabled, setControlDisabled } from '../../../../models/shared/controls.js';
export { motionPreference, type ModelEnvironment } from '../../../../models/shared/env.js';
export { appendModelLog } from '../../../../models/shared/log.js';

/** A spring as an easing: it overshoots once and settles. Browsers without `linear()` get a plain ease. */
const SPRING = 'linear(0, 0.009, 0.035 2.1%, 0.141, 0.281 6.7%, 0.723 12.9%, 0.938 16.7%, 1.017, 1.077, 1.121, 1.149 24.3%, 1.159, 1.163, 1.161, 1.154 29.9%, 1.129 32.8%, 1.051 39.6%, 1.017 43.1%, 0.991, 0.977 51%, 0.974 53.8%, 0.975 57.1%, 0.997 69.8%, 1.003 76.9%, 1.004 83.8%, 1)';
const springy = typeof CSS !== 'undefined' && CSS.supports('transition-timing-function', 'linear(0, 1)');
export const SPRING_EASING = springy ? SPRING : 'cubic-bezier(0.2, 0.9, 0.3, 1.2)';

export function canAnimate(env: ModelEnvironment) {
  return !env.reducedMotion && typeof Element.prototype.animate === 'function';
}

const carried = new WeakMap<Element, Animation>();

/**
 * Moves parts and lets them travel. Reads where every part is, runs `place`, then springs each part from where it
 * was to where it now lies. A part with nowhere to come from drops in from just above.
 */
export function carry(parts: readonly HTMLElement[], place: () => void, animate: boolean, options: { stagger?: number; ms?: number } = {}) {
  const from = new Map(animate ? parts.filter((part) => part.isConnected).map((part) => [part, part.getBoundingClientRect()] as const) : []);
  for (const part of parts) carried.get(part)?.cancel();
  place();
  if (!animate) return;
  let order = 0;
  for (const part of parts) {
    if (!part.isConnected) continue;
    const to = part.getBoundingClientRect();
    const was = from.get(part);
    const x = was ? was.left - to.left : 0;
    const y = was ? was.top - to.top : -18;
    if (was && !x && !y) continue;
    carried.set(part, part.animate([
      { transform: `translate(${x}px, ${y}px)`, opacity: was ? 1 : 0 },
      { transform: 'translate(0, 0)', opacity: 1 },
    ], { duration: options.ms ?? 620, delay: Math.min(order++ * (options.stagger ?? 0), 260), easing: SPRING_EASING, fill: 'backwards' }));
  }
}

/** Pops the peg of a statement once it has been demonstrated, and says so. */
export function showStatement(figure: HTMLElement, number: 1 | 2 | 3, statement: string, env: ModelEnvironment) {
  const proof = figure.parentElement?.querySelector<HTMLElement>(`[data-model-statement="${number}"]`);
  if (!proof || proof.hasAttribute('data-shown')) return;
  proof.setAttribute('data-shown', '');
  env.announceShown(statement);
  markNextStep(figure);
}

export function markNextStep(figure: HTMLElement) {
  const scope = figure.parentElement;
  if (!scope) return;
  const next = scope.querySelector<HTMLElement>('[data-model-statement]:not([data-shown])');
  scope.dataset.nextStep = next?.dataset.modelStatement ?? 'done';
}

export function setRocker(control: HTMLElement, checked: boolean, words: { on: string; off: string }) {
  control.setAttribute('aria-checked', String(checked));
  control.querySelector<HTMLElement>('[data-switch-value]')!.textContent = checked ? words.on : words.off;
}

/** A knock: the part jumps a little and settles, as if something landed on it. */
export function knock(node: HTMLElement, env: ModelEnvironment) {
  if (!canAnimate(env)) return;
  node.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(5px)', offset: 0.18 }, { transform: 'translateY(0)' }],
    { duration: 520, easing: SPRING_EASING });
}
