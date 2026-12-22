import type { ModelEnvironment } from '../../../../models/shared/env.js';

export { isControlDisabled, setControlDisabled } from '../../../../models/shared/controls.js';
export { motionPreference, type ModelEnvironment } from '../../../../models/shared/env.js';
export { appendModelLog } from '../../../../models/shared/log.js';

export function canAnimate(env: ModelEnvironment) {
  return !env.reducedMotion && typeof Element.prototype.animate === 'function';
}

/** Lights a cue card once its statement has been demonstrated, and says so. */
export function showStatement(figure: HTMLElement, number: 1 | 2 | 3, statement: string, env: ModelEnvironment) {
  const card = figure.parentElement?.querySelector<HTMLElement>(`[data-model-statement="${number}"]`);
  if (!card || card.hasAttribute('data-shown')) return;
  card.setAttribute('data-shown', '');
  env.announceShown(statement);
  markNextStep(figure);
}

/** Points the guide at the first card not lit yet. */
export function markNextStep(figure: HTMLElement) {
  const scope = figure.parentElement;
  if (!scope) return;
  const next = scope.querySelector<HTMLElement>('[data-model-statement]:not([data-shown])');
  scope.dataset.nextStep = next?.dataset.modelStatement ?? 'done';
}

export function setToggle(control: HTMLElement, checked: boolean, words: { on: string; off: string }) {
  control.setAttribute('aria-checked', String(checked));
  control.querySelector<HTMLElement>('[data-switch-value]')!.textContent = checked ? words.on : words.off;
}

/** A pulse of light on something that just changed. */
export function flare(node: HTMLElement, colour: string, env: ModelEnvironment) {
  if (!canAnimate(env)) return;
  node.animate([{ boxShadow: `0 0 0 2px ${colour}, 0 0 48px ${colour}` }, { boxShadow: '0 0 0 0 transparent, 0 0 0 transparent' }],
    { duration: 900, easing: 'ease-out' });
}
