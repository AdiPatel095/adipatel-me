// The essay's view of the Citadel Ops engine: sentences, with each command a word that moves from
// one sentence to the next as the rules move it.
import { element, isDisabled, must, setDisabled } from '../shared/dom.js';
import { ENGINE } from '../shared/engine/copy.js';
import { agedPriority, CALLER_ORDER, gapLeft, LANES, sendOrder, type Caller, type Op, type State } from '../shared/engine/rules.js';
import { engineMachine } from '../shared/machines.js';
import { createRunner } from '../shared/run.js';
import { fill, frame } from './model.js';
import { flip, retire } from './words.js';

const { labels } = ENGINE;

export function mountEngine(figure: HTMLElement): void {
  const part = (selector: string) => must<HTMLElement>(figure, selector);
  const queue = (name: string) => part(`[data-queue="${name}"]`);
  const refuse = must<HTMLButtonElement>(figure, '[data-refuse]');
  const callers = new Map(CALLER_ORDER.map((caller) => [caller, must<HTMLButtonElement>(figure, `[data-caller="${caller}"]`)]));
  const chips = new Map<number, HTMLElement>();
  let birth: DOMRect | undefined;

  const chip = (op: Op) => {
    let found = chips.get(op.id);
    if (!found) {
      found = element('span', { class: 'es-op', 'data-kind': 'command' });
      chips.set(op.id, found);
    }
    return found;
  };

  const runner = createRunner(figure, engineMachine, ({ state, events, lines, shown, animate, action }) => {
    if (action.type === 'reset') {
      chips.clear();
      ui.reset();
      part('[data-plan]').textContent = labels.engineIdle;
    }
    const settled: Op[] = [];
    for (const event of events) {
      if (event.type === 'queued' || event.type === 'sent') {
        part('[data-plan]').textContent = labels.enginePlan(event.op.intent, event.op.caller, event.op.plannedOn);
      } else if (event.type === 'committed' || event.type === 'refused') {
        chip(event.op).dataset.kind = event.type === 'refused' ? 'refused' : 'reply';
        settled.push(event.op);
      }
    }
    flip(figure, '.es-op', () => render(state, settled), animate, birth);
    birth = undefined;
    for (const op of settled) {
      const done = chip(op);
      chips.delete(op.id);
      retire(done, animate);
    }
    ui.say(lines, animate);
    ui.shown(ENGINE.statements, shown);
    ui.refresh(runner);
  });

  const ui = frame(figure, ENGINE.why.idle, () => runner.step(), () => runner.reset());

  function render(state: State, settled: Op[]) {
    for (const lane of LANES) {
      const order = sendOrder(state, lane);
      fill(queue(lane), order.map((op) => {
        const word = chip(op);
        word.dataset.kind = 'command';
        word.textContent = labels.chip(op.caller, agedPriority(op, state.tick));
        return word;
      }), labels.laneEmpty);
      queue(lane).setAttribute('aria-label', labels.laneCount(lane, order.length));
    }
    part('[data-gap]').textContent = gapLeft(state) > 0 ? `${labels.gapWaiting}.` : `${labels.gapOpen}.`;
    const flight = state.flight;
    part('[data-socket-phase]').textContent = flight ? `${flight.phase === 'out' ? labels.out : labels.back}:` : '';
    if (flight) {
      const word = chip(flight.op);
      word.dataset.kind = flight.phase === 'out' ? 'command' : (flight.refused ? 'refused' : 'reply');
      word.textContent = labels.chip(flight.op.caller, flight.op.priority);
      fill(queue('socket'), [word], '');
    } else {
      fill(queue('socket'), [], labels.socketIdle);
    }
    fill(queue('done'), settled.map(chip), '');
    part('[data-game]').textContent = state.refuse ? labels.gameRefusing : labels.gameAccepting;
    part('[data-revision]').textContent = String(state.revision);
    part('[data-receipts]').textContent = String(state.receipts);
    refuse.setAttribute('aria-checked', String(state.refuse));
    must<HTMLElement>(refuse, '[data-switch-value]').textContent = state.refuse ? 'On' : 'Off';
    for (const [caller, button] of callers) {
      const locked = state.locked.includes(caller);
      const reason = part(`#${figure.id}-locked-${caller}`);
      reason.textContent = locked ? labels.lockedReason(caller) : '';
      reason.hidden = !locked;
      setDisabled(button, locked ? reason.id : null);
    }
  }

  for (const [caller, button] of callers) {
    button.disabled = false;
    button.addEventListener('click', () => {
      if (isDisabled(button)) return;
      birth = button.getBoundingClientRect();
      runner.apply({ type: 'submit', caller: caller as Caller });
    });
  }
  refuse.disabled = false;
  refuse.addEventListener('click', () => runner.apply({ type: 'setRefuse', refuse: !runner.state.refuse }));
  render(runner.state, []);
  ui.refresh(runner);
}
