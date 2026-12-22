// Rough cut's view of the Citadel Ops engine: cues, a picture of the state now, and a strip of what
// each lane and the socket were doing at every tick so far.
import { isDisabled, must, setDisabled } from '../shared/dom.js';
import { ENGINE } from '../shared/engine/copy.js';
import { agedPriority, CALLER_ORDER, gapLeft, LANES, sendOrder, type Action, type Caller, type Event, type State } from '../shared/engine/rules.js';
import { engineMachine } from '../shared/machines.js';
import type { Machine } from '../shared/run.js';
import { bench, items } from './model.js';

const { labels } = ENGINE;

export function mountEngine(figure: HTMLElement): void {
  const part = (selector: string) => must<HTMLElement>(figure, selector);
  const bay = (name: string) => part(`[data-bay="${name}"]`);
  const refuse = must<HTMLButtonElement>(figure, '[data-refuse]');
  const callers = new Map(CALLER_ORDER.map((caller) => [caller, must<HTMLButtonElement>(figure, `[data-caller="${caller}"]`)]));
  let plan: string = labels.engineIdle;

  function render(state: State, live: boolean) {
    for (const lane of LANES) {
      const order = sendOrder(state, lane);
      items(must<HTMLElement>(bay(lane), '[data-items]'), order.map((op) => ({ text: labels.chip(op.caller, agedPriority(op, state.tick)), kind: op.intent })), labels.laneEmpty);
      must<HTMLElement>(bay(lane), '[data-items]').setAttribute('aria-label', labels.laneCount(lane, order.length));
    }
    must<HTMLElement>(bay('attack'), '[data-bay-note]').textContent = gapLeft(state) > 0 ? labels.gapWaiting : labels.gapOpen;
    const flight = state.flight;
    must<HTMLElement>(bay('socket'), '[data-bay-note]').textContent = flight ? (flight.phase === 'out' ? labels.out : labels.back) : '';
    items(must<HTMLElement>(bay('socket'), '[data-items]'), flight
      ? [{ text: labels.chip(flight.op.caller, flight.op.priority), kind: flight.phase === 'out' ? flight.op.intent : (flight.refused ? 'fail' : 'back') }]
      : [], labels.socketIdle);
    part('[data-plan]').textContent = live ? plan : labels.engineIdle;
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

  // The plan line follows the last intent the engine planned.
  const machine: Machine<State, Action, Event> = {
    ...engineMachine,
    lines(events) {
      for (const event of events) {
        if (event.type === 'queued' || event.type === 'sent') plan = labels.enginePlan(event.op.intent, event.op.caller, event.op.plannedOn);
      }
      return engineMachine.lines(events);
    },
    reduce(state, action) {
      if (action.type === 'reset') plan = labels.engineIdle;
      return engineMachine.reduce(state, action);
    },
  };
  const table = bench(figure, machine, {
    idle: ENGINE.why.idle,
    statements: ENGINE.statements,
    tracks: [
      { name: labels.lane.command, cell: (state) => String(state.queues.command.length) },
      { name: labels.lane.attack, cell: (state) => (state.queues.attack.length ? String(state.queues.attack.length) : (gapLeft(state) > 0 ? 'hold' : '0')) },
      { name: labels.socket, cell: (state) => (state.flight ? (state.flight.refused && state.flight.phase === 'back' ? 'fail' : state.flight.phase) : '0') },
    ],
    render,
  });

  for (const [caller, button] of callers) {
    button.disabled = false;
    button.addEventListener('click', () => {
      if (!isDisabled(button)) table.cue({ type: 'submit', caller: caller as Caller });
    });
  }
  refuse.disabled = false;
  refuse.addEventListener('click', () => table.cue({ type: 'setRefuse', refuse: !table.runner.state.refuse }));
}
