// What both counters share: the log slip, the statements, the steps to try and the two plain buttons.
import { element, must } from '../shared/dom.js';
import type { Runner } from '../shared/run.js';

export interface Frame {
  say(lines: string[]): void;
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
  steps();

  return {
    say(lines) {
      for (const line of lines) log.append(element('p', {}, line));
      while (log.children.length > 4) log.firstElementChild?.remove();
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
        log.append(element('p', { class: 'visually-hidden' }, `Shown: ${texts[lamp - 1]}`));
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
      log.replaceChildren(element('p', {}, idle));
      steps();
    },
  };
}

/** Fills a pile with slips, or with its resting words when it is empty. */
export function pile(list: HTMLElement, slips: HTMLElement[], resting: string): void {
  if (slips.length) list.replaceChildren(...slips);
  else if (resting) list.replaceChildren(element('li', { class: 'pt-empty', 'data-empty': '' }, resting));
  else list.replaceChildren();
}
