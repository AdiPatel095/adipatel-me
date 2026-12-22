// Citadel Ops on one stem. Callers send intents; each becomes a bud on a branch, climbs the one stem alone
// and opens as a petal of the flower at its end: one petal for each receipt.

import type { Garden } from '../../garden.js';
import { all, isDisabled, must, setDisabled } from '../../kit.js';
import { engineLines } from '../narrate.js';
import { createRunner, TICK_MS, type Change, type Machine } from '../run.js';
import { narrator, Vine, type Rider, type Route } from '../vine.js';
import { ENGINE } from './copy.js';
import { busy, gapLeft, initial, LANES, reduce, sendOrder, type Action, type Caller, type Event, type Lane, type State } from './rules.js';

const COLOURS: Record<Caller, string> = { builder: '#ffc21a', raider: '#43102c', portal: '#ffffff', agent: '#7cc4ff' };
const WITHERED = '#8a5a3a';
/** Places on a branch, the next to leave first. */
const PLACES = [0.8, 0.6, 0.4, 0.2];

const TICK: Action = { type: 'tick' }, RESET: Action = { type: 'reset' };
const machine: Machine<State, Action, Event> = { initial, reduce, busy, tick: TICK, reset: RESET, lines: engineLines };

const wide = matchMedia('(min-width: 701px)');
/** The stems, in shares of their box. The one stem ends in the middle of the flower. */
const routes = (end: Route[3]): Record<string, Route> => (wide.matches ? {
  command: [[0.02, 0.5], [0.08, 0.02], [0.4, 0.02], [0.5, 0.5]],
  attack: [[0.02, 0.5], [0.08, 0.98], [0.4, 0.98], [0.5, 0.5]],
  socket: [[0.5, 0.5], [0.58, 0.42], [0.66, 0.6], end],
} : {
  command: [[0.5, 0.01], [-0.02, 0.05], [-0.02, 0.4], [0.5, 0.45]],
  attack: [[0.5, 0.01], [1.02, 0.05], [1.02, 0.4], [0.5, 0.45]],
  socket: [[0.5, 0.45], [0.42, 0.53], [0.58, 0.6], end],
});

export function mount(root: HTMLElement, garden: Garden | null) {
  const { labels } = ENGINE;
  const stalk = must<HTMLElement>(root, '[data-stalk]');
  const spot = must<HTMLElement>(root, '[data-flower="receipts"]'), flower = garden?.of(spot);
  const end = (): Route[3] => {
    const box = stalk.getBoundingClientRect(), at = spot.getBoundingClientRect();
    return at.width ? [(at.left + at.width / 2 - box.left) / box.width, (at.top + at.height / 2 - box.top) / box.height] : [wide.matches ? 0.83 : 0.5, wide.matches ? 0.5 : 0.79];
  };
  const vine = new Vine(stalk, garden, () => routes(end()), { command: [4, 5], attack: [4, 5], socket: [6, 7] });
  const callers = all<HTMLButtonElement>(root, '[data-caller]');
  const refuse = must<HTMLInputElement>(root, '[data-refuse]');
  const step = must<HTMLButtonElement>(root, '[data-step]'), reset = must<HTMLButtonElement>(root, '[data-reset]');
  const text = (selector: string) => {
    const element = must<HTMLElement>(root, selector);
    return (value: string) => { if (element.textContent !== value) element.textContent = value; };
  };
  const [plan, wire, game, revision, receipts] = ['[data-plan]', '[data-wire]', '[data-game]', '[data-revision]', '[data-receipts]'].map(text);
  const lanes = Object.fromEntries(LANES.map((lane) => [lane, must<HTMLElement>(root, `[data-lane="${lane}"]`)])) as Record<Lane, HTMLElement>;
  for (const lane of LANES) vine.marks(must(lanes[lane], 'ol'), lane, PLACES);
  const voice = narrator(root, ENGINE.statements);
  const buds = new Map<number, Rider>();
  const priorities = new Map(callers.map((button) => [button, must<HTMLElement>(button, 'small').textContent ?? '']));

  const callerOf = (button: HTMLElement) => button.dataset.caller as Caller;

  function paint({ state, events, lines, shown, action }: Change<State, Action, Event>) {
    if (action === RESET) {
      vine.clear();
      buds.clear();
      flower?.want(0);
      voice.reset('Reset.');
    }
    for (const event of events) if (event.type === 'queued') {
      const { op } = event;
      buds.set(op.id, vine.add(op.lane, 0, COLOURS[op.caller], op.caller));
    }
    // Where each waiting command stands: the next to leave is nearest the stem.
    for (const lane of LANES) sendOrder(state, lane).forEach((op, i) => {
      const bud = buds.get(op.id), goal = PLACES[i];
      if (bud && (bud.legs.at(-1)?.to ?? bud.t) !== goal) vine.go(bud, [{ route: lane, from: bud.t, to: goal, ms: 520 }]);
    });
    for (const event of events) {
      if (event.type === 'sent') {
        const bud = buds.get(event.op.id);
        if (bud) vine.go(bud, [{ route: event.op.lane, from: bud.t, to: 1, ms: TICK_MS * 0.35 }, { route: 'socket', from: 0, to: 1, ms: TICK_MS * 1.35 }]);
      } else if (event.type === 'committed' || event.type === 'refused') {
        const bud = buds.get(event.op.id), index = event.receipt - 1;
        if (bud) vine.remove(bud);
        buds.delete(event.op.id);
        if (flower && index < flower.room) {
          flower.tint(index, event.type === 'refused' ? WITHERED : COLOURS[event.op.caller]);
          flower.want(index + 1);
          flower.raise(index, event.type === 'refused' ? -0.75 : 0);
        }
      }
    }
    // A refusal drops what its automation still had waiting.
    const waiting = new Set([...state.queues.command, ...state.queues.attack].map((op) => op.id));
    for (const [id, bud] of buds) if (!waiting.has(id) && state.flight?.op.id !== id) { vine.remove(bud); buds.delete(id); }

    const flight = state.flight;
    wire(flight ? `${flight.phase === 'out' ? labels.out : labels.back}: ${flight.op.intent}, ${labels.caller[flight.op.caller]}` : labels.socketIdle);
    const newest = [...events].reverse().find((event) => event.type === 'queued');
    if (newest?.type === 'queued') plan(labels.enginePlan(newest.op.intent, newest.op.caller, newest.op.plannedOn));
    else if (action === RESET) plan(labels.engineIdle);
    game(state.refuse ? labels.gameRefusing : labels.gameAccepting);
    revision(String(state.revision));
    receipts(String(state.receipts));
    for (const lane of LANES) {
      const count = state.queues[lane].length, gap = lane === 'attack' && gapLeft(state) > 0;
      const words = `${gap ? labels.gapWaiting : labels.laneHint[lane]}${count ? `, ${count} waiting` : ''}`;
      must<HTMLElement>(lanes[lane], '[data-lane-state]').textContent = words;
      all<HTMLElement>(lanes[lane], 'li').forEach((item, i) => item.classList.toggle('is-taken', i < count));
    }
    for (const button of callers) {
      const locked = state.locked.includes(callerOf(button));
      setDisabled(button, locked);
      must<HTMLElement>(button, 'small').textContent = locked ? labels.locked : priorities.get(button) ?? '';
    }
    refuse.checked = state.refuse;
    refuse.setAttribute('aria-checked', String(state.refuse));
    voice.say(lines, shown);
    step.hidden = !runner.stepping || !runner.busy;
    garden?.flora.wake();
  }

  const runner = createRunner(root, machine, paint);
  for (const button of callers) {
    button.disabled = false;
    button.addEventListener('click', () => { if (!isDisabled(button)) runner.apply({ type: 'submit', caller: callerOf(button) }); });
  }
  refuse.disabled = false;
  refuse.addEventListener('change', () => runner.apply({ type: 'setRefuse', refuse: refuse.checked }));
  reset.hidden = false;
  reset.addEventListener('click', () => runner.reset());
  step.addEventListener('click', () => runner.step());
  must<HTMLElement>(root, '[data-model-note]').hidden = true;
  root.classList.add('is-live');
}
