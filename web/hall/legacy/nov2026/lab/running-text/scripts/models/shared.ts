import type { ModelEnvironment } from '../../../../models/shared/env.js';

export { isControlDisabled, setControlDisabled } from '../../../../models/shared/controls.js';
export { motionPreference, type ModelEnvironment } from '../../../../models/shared/env.js';
export { appendModelLog } from '../../../../models/shared/log.js';
export { flip, stopTravel } from '../../../../models/shared/motion.js';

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
}

export function setNode(node: HTMLElement, state: string, text: string) {
  node.dataset.state = state;
  node.querySelector<HTMLElement>('[data-state-text]')!.textContent = text;
}

/** Moves a word into a slot, travelling there when motion is allowed. */
export function moveWord(word: HTMLElement, slot: HTMLElement, animate: boolean) {
  if (word.parentElement === slot) return;
  const first = word.getBoundingClientRect();
  word.getAnimations?.().forEach((animation) => animation.cancel());
  slot.append(word);
  if (!animate) return;
  const last = word.getBoundingClientRect();
  word.animate([
    { transform: `translate(${first.left - last.left}px, ${first.top - last.top}px)` },
    { transform: 'none' },
  ], { duration: 460, easing: 'cubic-bezier(0.2, 0.7, 0.1, 1)' });
}

/** A brief highlighter mark behind something that just changed. */
export function flash(node: HTMLElement, colour: string, env: ModelEnvironment) {
  if (!canAnimate(env)) return;
  node.animate([{ backgroundColor: `color-mix(in srgb, ${colour} 22%, transparent)` }, { backgroundColor: 'transparent' }],
    { duration: 900, easing: 'ease-out' });
}
