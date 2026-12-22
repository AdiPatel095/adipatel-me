// Ledger Assistant on one vine. A request rides the thread and passes its steps; a change to the app opens a
// new flower in it. Research agents visit four flowers that have one petal for each dollar of value.

import type { Garden } from '../../garden.js';
import { all, isDisabled, must, setDisabled } from '../../kit.js';
import { ledgerLines } from '../narrate.js';
import { createRunner, TICK_MS, type Change, type Machine } from '../run.js';
import { narrator, Vine, type Rider, type Route } from '../vine.js';
import { LEDGER } from './copy.js';
import { busy, FEATURES, initial, proposed, reduce, valueOf, weighted, type Action, type Company, type Event, type Job, type Phase, type State } from './rules.js';

const TICK: Action = { type: 'tick' }, RESET: Action = { type: 'reset' };
const machine: Machine<State, Action, Event> = { initial, reduce, busy, tick: TICK, reset: RESET, lines: ledgerLines };

const COLOURS = { data: '#ffffff', app: '#ff4a26' } as const;
const TILES: Record<string, string> = { savings: '#ff4a26', trip: '#ffc21a', year: '#ff8ac4' };

const wide = matchMedia('(min-width: 701px)');
const routes = (): Record<string, Route> => (wide.matches ? {
  queue: [[-0.04, 0.5], [0.03, 0.56], [0.1, 0.44], [0.2, 0.5]],
  data: [[0.2, 0.5], [0.32, 0.02], [0.7, 0.1], [0.98, 0.2]],
  app: [[0.2, 0.5], [0.32, 0.98], [0.7, 0.9], [0.98, 0.8]],
} : {
  queue: [[0.5, -0.02], [0.56, 0.04], [0.44, 0.1], [0.5, 0.2]],
  data: [[0.5, 0.2], [0.1, 0.34], [0.12, 0.7], [0.2, 0.97]],
  app: [[0.5, 0.2], [0.9, 0.34], [0.88, 0.7], [0.8, 0.97]],
});
/** How far along its route each step is. */
const STEPS: Record<Phase, number> = { queued: 0, thread: 1, tool: 0.42, check: 0.76, edit: 0.36, tests: 0.62, build: 0.86 };
const WAITING = [1, 0.5, 0.06];

export function mount(root: HTMLElement, garden: Garden | null) {
  const { labels } = LEDGER;
  const box = must<HTMLElement>(root, '[data-vine]');
  const vine = new Vine(box, garden, routes, { queue: [6, 5], data: [5, 1], app: [5, 1] });
  const text = (selector: string) => {
    const element = must<HTMLElement>(root, selector);
    return (value: string) => { if (element.textContent !== value) element.textContent = value; };
  };
  const [turn, revision, build, runs, math] = ['[data-turn]', '[data-revision]', '[data-build]', '[data-runs]', '[data-math]'].map(text);
  const app = must<HTMLElement>(root, '[data-app]'), chat = must<HTMLElement>(root, '[data-chat]'), none = must<HTMLElement>(chat, 'li').cloneNode(true);
  const asks = all<HTMLButtonElement>(root, '[data-ask]'), close = must<HTMLButtonElement>(root, '[data-close]'), run = must<HTMLButtonElement>(root, '[data-run]');
  const step = must<HTMLButtonElement>(root, '[data-step]'), reset = must<HTMLButtonElement>(root, '[data-reset]');
  const tiles = all<HTMLElement>(root, '[data-tile]'), companies = all<HTMLElement>(root, '[data-company]');
  const phases = all<HTMLElement>(root, '[data-phase]');
  const flowerIn = (element: Element) => { const spot = element.querySelector('[data-flower]'); return spot ? garden?.of(spot) : undefined; };
  for (const [kind, steps] of [['data', ['tool', 'check']], ['app', ['edit', 'tests', 'build']]] as const) vine.marks(must(root, `.path--${kind} ol`), kind, steps.map((phase) => STEPS[phase]));
  vine.marks(must(root, '[data-queue]'), 'queue', WAITING);
  const voice = narrator(root, LEDGER.statements);
  const buds = new Map<number, Rider>();

  function ride(job: Job, place: number) {
    const bud = buds.get(job.id) ?? vine.add('queue', 0, COLOURS[job.kind], job.kind);
    buds.set(job.id, bud);
    const route = job.phase === 'queued' || job.phase === 'thread' ? 'queue' : job.kind, goal = job.phase === 'queued' ? WAITING[place] : STEPS[job.phase];
    if (bud.route === route && (bud.legs.at(-1)?.to ?? bud.t) === goal) return;
    const from = bud.route === route ? bud.t : 0;
    vine.go(bud, [{ route, from, to: goal, ms: TICK_MS * 0.8 }]);
  }

  function paint({ state, events, lines, shown, action }: Change<State, Action, Event>) {
    if (action === RESET) { vine.clear(); buds.clear(); voice.reset('Reset.'); }
    state.jobs.forEach((job, place) => ride(job, place));
    const open = new Set(state.jobs.map((job) => job.id));
    for (const [id, bud] of buds) {
      if (open.has(id)) continue;
      buds.delete(id);
      vine.go(bud, [{ route: bud.route, from: bud.t, to: 1, ms: 380 }], () => vine.remove(bud));
    }

    const head = state.jobs[0];
    for (const phase of phases) phase.classList.toggle('is-now', Boolean(head) && phase.dataset.phase === head.phase);
    turn(head && head.phase !== 'queued' ? `${labels.turn(head.turn)}. ${head.turn === 1 ? labels.sentFirst : labels.sentLater}` : state.turns ? labels.turn(state.turns) : labels.sentNothing);
    revision(String(state.revision));
    build(String(state.build));
    runs(String(state.runs));

    // The app: its flowers fold when it is closed, and the vine goes on without it.
    app.classList.toggle('is-closed', !state.appOpen);
    tiles.forEach((tile, i) => {
      const feature = i > 1 ? FEATURES[i - 2] : undefined, here = !feature || state.features.includes(feature);
      const name = must<HTMLElement>(tile, '[data-tile-name]'), bloom = flowerIn(tile);
      if (feature) name.textContent = here ? labels.feature[feature] : '';
      tile.classList.toggle('is-empty', !here);
      if (!bloom) return;
      bloom.foldGoal = state.appOpen ? 0 : 1;
      if (bloom.petals !== (here ? 8 : 0)) {
        if (feature) for (let p = 0; p < 8; p++) bloom.tint(p, TILES[feature]);
        bloom.want(here ? 8 : 0);
      }
    });
    if (state.appOpen) {
      const recent = state.history.slice(-3);
      if (!recent.length) chat.replaceChildren(none);
      else chat.replaceChildren(...recent.map((message) => {
        const line = document.createElement('li'), status = document.createElement('span');
        line.textContent = labels.message(message.kind, message.feature);
        status.textContent = message.status === 'done' ? labels.done : labels.working;
        line.append(' ', status);
        return line;
      }));
    } else {
      const line = document.createElement('li');
      line.className = 'chat__none';
      line.textContent = labels.closed;
      chat.replaceChildren(line);
    }
    close.textContent = state.appOpen ? labels.close : labels.open;
    for (const ask of asks) setDisabled(ask, !state.appOpen);
    setDisabled(run, state.running);

    for (const item of companies) {
      const key = item.dataset.company as Company, review = state.reviews.find((one) => one.company === key), bloom = flowerIn(item);
      const value = valueOf(state, key), verdict = state.holdings[key].verdict;
      must<HTMLElement>(item, '[data-value]').textContent = labels.money(value);
      const phase = state.running ? review?.phase : undefined;
      must<HTMLElement>(item, '[data-verdict]').textContent = phase === 'waiting' ? labels.waiting : phase === 'researching' ? labels.reading : phase === 'check' ? labels.serverHint
        : verdict ? labels.verdict[verdict] : labels.notReviewed;
      item.classList.toggle('is-now', phase === 'researching' || phase === 'check');
      if (!bloom) continue;
      bloom.foldGoal = phase === 'waiting' ? 0.75 : phase === 'researching' ? 0.45 : 0;
      const dollars = Math.round(value);
      if (bloom.petals !== dollars) for (const index of bloom.want(dollars)) garden?.flora.drop(bloom, index);
    }
    for (const event of events) if (event.type === 'reported') {
      const inputs = event.finding === 'unsourced' ? null : proposed(state, event.company);
      math(`${labels.company[event.company]}: ${inputs ? labels.math(inputs.values, inputs.chances, weighted(inputs)) : labels.mathUnsourced}`);
    }
    if (action === RESET) math(labels.mathIdle);
    voice.say(lines, shown);
    step.hidden = !runner.stepping || !runner.busy;
    garden?.flora.wake();
  }

  const runner = createRunner(root, machine, paint);
  for (const ask of asks) {
    ask.disabled = false;
    ask.addEventListener('click', () => { if (!isDisabled(ask)) runner.apply({ type: 'ask', kind: ask.dataset.ask === 'app' ? 'app' : 'data' }); });
  }
  close.disabled = run.disabled = false;
  close.addEventListener('click', () => runner.apply({ type: 'setApp', open: !runner.state.appOpen }));
  run.addEventListener('click', () => { if (!isDisabled(run)) runner.apply({ type: 'runResearch' }); });
  reset.hidden = false;
  reset.addEventListener('click', () => runner.reset());
  step.addEventListener('click', () => runner.step());
  must<HTMLElement>(root, '[data-model-note]').hidden = true;
  root.classList.add('is-live');
}
