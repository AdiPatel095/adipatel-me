import type { ModelEnvironment } from '../../../../models/shared/env.js';

export { isControlDisabled, setControlDisabled } from '../../../../models/shared/controls.js';
export { motionPreference, type ModelEnvironment } from '../../../../models/shared/env.js';
export { appendModelLog } from '../../../../models/shared/log.js';

export function canAnimate(env: ModelEnvironment) {
  return !env.reducedMotion;
}

/** Ticks a statement's box once it has been demonstrated, and says so. */
export function showStatement(figure: HTMLElement, number: 1 | 2 | 3, statement: string, env: ModelEnvironment) {
  const item = figure.parentElement?.querySelector<HTMLElement>(`[data-model-statement="${number}"]`);
  if (!item || item.hasAttribute('data-shown')) return;
  item.setAttribute('data-shown', '');
  env.announceShown(statement);
  markNextStep(figure);
}

export function markNextStep(figure: HTMLElement) {
  const scope = figure.parentElement;
  if (!scope) return;
  const next = scope.querySelector<HTMLElement>('[data-model-statement]:not([data-shown])');
  scope.dataset.nextStep = next?.dataset.modelStatement ?? 'done';
}

export function setTick(control: HTMLElement, checked: boolean, words: { on: string; off: string }) {
  control.setAttribute('aria-checked', String(checked));
  control.querySelector<HTMLElement>('[data-switch-value]')!.textContent = checked ? words.on : words.off;
}

/** Writes one reading, and marks it if it is live, wrong or quiet. */
export function read(figure: HTMLElement, name: string, text: string, mark?: 'live' | 'wrong' | 'quiet') {
  const row = figure.querySelector<HTMLElement>(`[data-read="${name}"]`);
  if (!row) return;
  const value = row.querySelector('dd')!;
  if (value.textContent !== text) value.textContent = text;
  if (mark) row.dataset.mark = mark;
  else delete row.dataset.mark;
}
