// A model on the editing bench: cues to press, a picture of the state, a caption, and its own
// transport. The rules are pure, so every state is kept and the visitor can drag back through them.
import { element, must, prefersReducedMotion } from '../shared/dom.js';
import { createRunner, type Machine, type Runner } from '../shared/run.js';

export interface Track {
  name: string;
  /** What the track shows at a state: a count from 0 to 4, or a word the stylesheet colours. */
  cell(state: never): string;
}

interface Moment<S> {
  state: S;
  lines: string[];
}

export interface Bench<S, A> {
  runner: Runner<S, A>;
  /** Runs an action from a cue. A visitor looking at the past is brought back to live first. */
  cue(action: A): void;
}

const KEEP = 60;

export function bench<S, A, E>(
  figure: HTMLElement,
  machine: Machine<S, A, E>,
  options: {
    idle: string;
    statements: readonly string[];
    tracks: { name: string; cell(state: S): string }[];
    render(state: S, live: boolean): void;
  },
): Bench<S, A> {
  const log = must<HTMLElement>(figure, '[data-log]');
  const play = must<HTMLButtonElement>(figure, '[data-model-play]');
  const step = must<HTMLButtonElement>(figure, '[data-step]');
  const live = must<HTMLButtonElement>(figure, '[data-live]');
  const reset = must<HTMLButtonElement>(figure, '[data-reset]');
  const scrub = must<HTMLInputElement>(figure, '[data-scrub]');
  const where = must<HTMLElement>(figure, '[data-scrub-at]');
  const history = must<HTMLElement>(figure, '[data-history]');
  const scope = figure.parentElement ?? figure;
  const statements = [...scope.querySelectorAll<HTMLElement>('[data-statement]')];
  const tries = [...figure.querySelectorAll<HTMLElement>('[data-try]')];
  const words = { pause: play.textContent ?? '', play: play.dataset.playLabel ?? '' };
  const done = new Set<number>();
  let moments: Moment<S>[] = [{ state: machine.initial(), lines: [options.idle] }];
  let cursor = 0;
  let paused = false;

  const rows = options.tracks.map((track) => {
    const cells = element('div', { class: 'rc-history__cells' });
    const row = element('div', { class: 'rc-history__row' });
    row.append(element('span', {}, track.name), cells);
    history.append(row);
    return cells;
  });

  function steps() {
    const next = tries.find((_, index) => !done.has(index + 1));
    tries.forEach((item, index) => {
      item.toggleAttribute('data-done', done.has(index + 1));
      item.toggleAttribute('data-current', item === next);
    });
  }

  function paint() {
    const atLive = cursor === moments.length - 1;
    const moment = moments[cursor];
    options.render(moment.state, atLive);
    // The caption: the line of this moment, with the two before it.
    const lines = moments.slice(Math.max(0, cursor - 6), cursor + 1).flatMap((item) => item.lines).slice(-3);
    const hidden = [...log.querySelectorAll('.visually-hidden')];
    log.replaceChildren(...hidden, ...lines.map((line) => element('p', {}, line)));
    scrub.max = String(moments.length - 1);
    scrub.value = String(cursor);
    where.textContent = `${cursor} / ${moments.length - 1}`;
    live.hidden = atLive;
    const stepping = prefersReducedMotion();
    play.disabled = stepping;
    // The key's label says what a press does, so it carries no pressed state of its own.
    play.textContent = paused || stepping ? words.play : words.pause;
    step.disabled = !atLive || !runner.busy;
    rows.forEach((cells, index) => {
      cells.replaceChildren(...moments.map((item, at) => {
        const cell = element('i', { 'data-v': options.tracks[index].cell(item.state) });
        cell.toggleAttribute('data-at', at === cursor);
        return cell;
      }));
    });
  }

  const runner: Runner<S, A> = createRunner(figure, machine, ({ state, lines, shown, action }) => {
    if (action === machine.reset) {
      moments = [{ state, lines: [options.idle] }];
      done.clear();
      for (const item of statements) {
        item.removeAttribute('data-shown');
        const mark = item.querySelector<HTMLElement>('.shows__done');
        if (mark) mark.hidden = true;
      }
      for (const stale of log.querySelectorAll('.visually-hidden')) stale.remove();
    } else {
      moments.push({ state, lines });
      if (moments.length > KEEP) moments.shift();
    }
    cursor = moments.length - 1;
    for (const lamp of shown) {
      done.add(lamp);
      const item = statements.find((candidate) => candidate.dataset.statement === String(lamp));
      if (item) {
        item.toggleAttribute('data-shown', true);
        const mark = item.querySelector<HTMLElement>('.shows__done');
        if (mark) mark.hidden = false;
      }
      log.prepend(element('p', { class: 'visually-hidden' }, `Shown: ${options.statements[lamp - 1]}`));
    }
    steps();
    paint();
  });

  function goLive() {
    cursor = moments.length - 1;
    runner.pause(paused);
    paint();
  }

  play.addEventListener('click', () => {
    paused = !paused;
    if (cursor === moments.length - 1) runner.pause(paused);
    paint();
  });
  step.addEventListener('click', () => runner.step());
  live.addEventListener('click', goLive);
  reset.addEventListener('click', () => {
    paused = false;
    runner.pause(false);
    runner.reset();
    reset.focus({ preventScroll: true });
  });
  scrub.addEventListener('input', () => {
    cursor = Number(scrub.value);
    // Looking at the past holds the present still.
    runner.pause(cursor < moments.length - 1 || paused);
    paint();
  });
  for (const control of [play, step, reset, scrub]) control.disabled = false;
  steps();
  paint();

  return {
    runner,
    cue(action) {
      if (cursor < moments.length - 1) goLive();
      runner.apply(action);
    },
  };
}

/** Fills a list with items, or with its resting word when there are none. */
export function items(list: HTMLElement, entries: { text: string; kind?: string; fresh?: boolean }[], resting: string): void {
  if (!entries.length) {
    list.replaceChildren(...(resting ? [element('li', { 'data-empty': '' }, resting)] : []));
    return;
  }
  list.replaceChildren(...entries.map((entry) => {
    const item = element('li', entry.kind ? { 'data-kind': entry.kind } : {}, entry.text);
    item.toggleAttribute('data-new', Boolean(entry.fresh));
    return item;
  }));
}
