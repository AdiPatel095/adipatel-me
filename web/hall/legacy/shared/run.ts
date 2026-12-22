// The loop that drives a model: it applies actions to the pure rules, ticks while there is work,
// stops off screen and in hidden tabs, and hands every change to a design's view.
import { onMotionChange, prefersReducedMotion, watchVisible } from './dom.js';

export const TICK_MS = 620;

export interface Outcome<S, E> {
  state: S;
  events: readonly E[];
  lamps: readonly (1 | 2 | 3)[];
}

export interface Machine<S, A, E> {
  initial(): S;
  reduce(state: S, action: A): Outcome<S, E>;
  busy(state: S): boolean;
  tick: A;
  reset: A;
  lines(events: readonly E[]): string[];
}

export interface Change<S, A, E> {
  state: S;
  previous: S;
  action: A;
  events: readonly E[];
  /** Log lines this change adds, already free of repeats. */
  lines: string[];
  /** Statements this change demonstrated for the first time. */
  shown: (1 | 2 | 3)[];
  /** False when the view should jump to the new state: a reset, or reduced motion. */
  animate: boolean;
}

export interface Runner<S, A> {
  readonly state: S;
  /** True when ticks wait for the visitor: reduced motion is on. */
  readonly stepping: boolean;
  readonly paused: boolean;
  readonly busy: boolean;
  apply(action: A): void;
  step(): void;
  reset(): void;
  pause(paused: boolean): void;
}

export function createRunner<S, A, E>(
  root: Element,
  machine: Machine<S, A, E>,
  onChange: (change: Change<S, A, E>) => void,
  tickMs = TICK_MS,
): Runner<S, A> {
  let state = machine.initial();
  let timer = 0;
  let visible = false;
  let paused = false;
  let lastLine = '';
  const seen = new Set<number>();

  const stepping = () => prefersReducedMotion();

  function schedule() {
    window.clearTimeout(timer);
    timer = 0;
    if (stepping() || paused || !visible || !machine.busy(state)) return;
    timer = window.setTimeout(() => {
      timer = 0;
      apply(machine.tick);
    }, tickMs);
  }

  function apply(action: A) {
    const previous = state;
    const outcome = machine.reduce(state, action);
    state = outcome.state;
    const isReset = action === machine.reset;
    if (isReset) {
      lastLine = '';
      seen.clear();
    }
    const lines: string[] = [];
    for (const line of machine.lines(outcome.events)) {
      if (line === lastLine) continue;
      lastLine = line;
      lines.push(line);
    }
    const shown = outcome.lamps.filter((lamp) => !seen.has(lamp) && (seen.add(lamp), true));
    onChange({ state, previous, action, events: outcome.events, lines, shown, animate: !isReset && !stepping() });
    if (!timer) schedule();
  }

  watchVisible(root, (now) => {
    visible = now;
    schedule();
  });
  onMotionChange(schedule);

  return {
    get state() { return state; },
    get stepping() { return stepping(); },
    get paused() { return paused; },
    get busy() { return machine.busy(state); },
    apply,
    step: () => apply(machine.tick),
    reset() {
      window.clearTimeout(timer);
      timer = 0;
      apply(machine.reset);
    },
    pause(value: boolean) {
      paused = value;
      schedule();
    },
  };
}
