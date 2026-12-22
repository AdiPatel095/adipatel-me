import { ON_OFF } from '../../../../content/models/shared.js';
import type { ModelEnvironment } from '../../../../models/shared/env.js';

export { isControlDisabled, setControlDisabled } from '../../../../models/shared/controls.js';
export { motionPreference, type ModelEnvironment } from '../../../../models/shared/env.js';
export { appendModelLog } from '../../../../models/shared/log.js';
export { flip, ROW_TRAVEL_MS, rowTravelDelay, stopTravel } from '../../../../models/shared/motion.js';

export function canAnimate(env: ModelEnvironment) {
  return !env.reducedMotion && typeof Element.prototype.animate === 'function';
}

/** Marks a "what it shows" statement as demonstrated, once, and announces it. */
export function showStatement(figure: HTMLElement, number: 1 | 2 | 3, statement: string, env: ModelEnvironment) {
  const item = figure.parentElement?.querySelector<HTMLElement>(`[data-model-statement="${number}"]`);
  if (!item || item.hasAttribute('data-shown')) return;
  item.setAttribute('data-shown', '');
  env.announceShown(statement);
  markNextStep(figure);
}

/** Points the guide, and any cue in the figure, at the first statement not shown yet. */
export function markNextStep(figure: HTMLElement) {
  const scope = figure.parentElement;
  if (!scope) return;
  const next = scope.querySelector<HTMLElement>('[data-model-statement]:not([data-shown])');
  scope.dataset.nextStep = next?.dataset.modelStatement ?? 'done';
}

export function setSwitch(control: HTMLElement, checked: boolean) {
  control.setAttribute('aria-checked', String(checked));
  control.querySelector<HTMLElement>('[data-switch-value]')!.textContent = checked ? ON_OFF.on : ON_OFF.off;
}

export function setNode(node: HTMLElement, state: string, text: string) {
  node.dataset.state = state;
  node.querySelector<HTMLElement>('[data-state-text]')!.textContent = text;
}

/** Runs light through a channel, for `ms` or until told otherwise. */
const pulses = new WeakMap<Element, number>();
export function setLive(pipe: Element | null, live: boolean, ms?: number) {
  if (!pipe) return;
  window.clearTimeout(pulses.get(pipe));
  pipe.toggleAttribute('data-live', live);
  if (live && ms !== undefined) pulses.set(pipe, window.setTimeout(() => pipe.removeAttribute('data-live'), ms));
}

/** Moves the one lock token into a slot, travelling there when motion is allowed. */
export function moveToken(token: HTMLElement, slot: HTMLElement, animate: boolean) {
  if (token.parentElement === slot) return;
  const first = token.getBoundingClientRect();
  token.getAnimations?.().forEach((animation) => animation.cancel());
  slot.append(token);
  if (!animate) return;
  const last = token.getBoundingClientRect();
  token.animate([
    { transform: `translate(${first.left - last.left}px, ${first.top - last.top}px)` },
    { transform: 'none' },
  ], { duration: 460, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' });
}
