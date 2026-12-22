// What both of the essay's model views share: the paragraph that narrates, the statements, the
// steps to try and the two plain buttons.
import { element, must } from '../shared/dom.js';
import type { Runner } from '../shared/run.js';
import { resetText } from './words.js';

export interface Frame {
  say(lines: string[], animate: boolean): void;
  shown(statements: readonly string[], lamps: number[]): void;
  refresh(runner: Runner<unknown, unknown>): void;
  reset(): void;
}

export function frame(figure: HTMLElement, idle: string, onStep: () => void, onReset: () => void): Frame {
  const log = must<HTMLElement>(figure, '[data-log]');
  const step = must<HTMLButtonElement>(figure, '[data-step]');
  const reset = must<HTMLButtonElement>(figure, '[data-reset]');
  const scope = figure.closest('article, section') ?? figure.parentElement ?? figure;
  const statements = [...scope.querySelectorAll<HTMLElement>('[data-statement]')];
  const tries = [...figure.querySelectorAll<HTMLElement>('[data-try]')];
  const done = new Set<number>();
  let current = must<HTMLElement>(log, 'p');
  let text = current.textContent ?? '';

  function steps() {
    const next = tries.find((_, index) => !done.has(index + 1));
    tries.forEach((item, index) => {
      item.toggleAttribute('data-done', done.has(index + 1));
      item.toggleAttribute('data-current', item === next);
    });
  }

  step.addEventListener('click', onStep);
  reset.addEventListener('click', () => {
    onReset();
    reset.focus({ preventScroll: true });
  });
  reset.disabled = false;
  resetText(current, [text], false);
  steps();

  return {
    say(lines, animate) {
      for (const line of lines) {
        // The sentence that was current steps back, and the current one re-sets into the new line.
        current.before(element('p', {}, text));
        while (log.querySelectorAll('p:not(.visually-hidden)').length > 3) log.querySelector('p:not(.visually-hidden)')?.remove();
        text = line;
        resetText(current, [line], animate);
      }
    },
    shown(texts, lamps) {
      for (const lamp of lamps) {
        done.add(lamp);
        const item = statements.find((candidate) => candidate.dataset.statement === String(lamp));
        if (item) {
          item.toggleAttribute('data-shown', true);
          const mark = item.querySelector<HTMLElement>('.shows__done');
          if (mark) mark.hidden = false;
        }
        current.before(element('p', { class: 'visually-hidden' }, `Shown: ${texts[lamp - 1]}`));
      }
      steps();
    },
    refresh(runner) {
      step.hidden = !(runner.stepping && runner.busy);
    },
    reset() {
      done.clear();
      for (const item of statements) {
        item.removeAttribute('data-shown');
        const mark = item.querySelector<HTMLElement>('.shows__done');
        if (mark) mark.hidden = true;
      }
      current = element('p');
      text = idle;
      log.replaceChildren(current);
      resetText(current, [idle], false);
      steps();
    },
  };
}

/** Fills a queue with chips, or with its resting word when there are none. */
export function fill(queue: HTMLElement, chips: HTMLElement[], resting: string): void {
  if (chips.length) queue.replaceChildren(...chips);
  else if (resting) queue.replaceChildren(element('span', { 'data-empty': '' }, resting));
  else queue.replaceChildren();
}
