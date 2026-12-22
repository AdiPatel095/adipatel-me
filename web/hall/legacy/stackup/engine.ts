// Stackup's view of the Citadel Ops engine: a netlist the visitor reads, and five plates the same
// state is drawn on. A command is a pulse that drops from the callers to the socket and comes back.
import { isDisabled, must, setDisabled } from '../shared/dom.js';
import { ENGINE } from '../shared/engine/copy.js';
import { agedPriority, CALLER_ORDER, gapLeft, LANES, sendOrder, type Caller, type Op, type State } from '../shared/engine/rules.js';
import { engineMachine } from '../shared/machines.js';
import { createRunner, TICK_MS } from '../shared/run.js';
import { Board } from './board.js';
import { chrome } from './model.js';

const { labels } = ENGINE;

export function mountEngine(figure: HTMLElement): void {
  const board = new Board(must<HTMLElement>(figure, '[data-plates]'));
  const plan = must<HTMLElement>(figure, '[data-plan]');
  const socket = must<HTMLElement>(figure, '[data-socket]');
  const game = must<HTMLElement>(figure, '[data-game]');
  const revision = must<HTMLElement>(figure, '[data-revision]');
  const receipts = must<HTMLElement>(figure, '[data-receipts]');
  const refuse = must<HTMLButtonElement>(figure, '[data-refuse]');
  const callers = new Map(CALLER_ORDER.map((caller) => [caller, must<HTMLButtonElement>(figure, `[data-caller="${caller}"]`)]));
  const token = (op: Op) => `op-${op.id}`;

  const runner = createRunner(figure, engineMachine, ({ state, previous, events, lines, shown, animate, action }) => {
    if (action.type === 'reset') {
      board.clear();
      ui.reset();
      plan.textContent = labels.engineIdle;
    }
    for (const event of events) {
      if (event.type === 'queued') {
        plan.textContent = labels.enginePlan(event.op.intent, event.op.caller, event.op.plannedOn);
        board.move(token(event.op), 'command', [`caller-${event.op.caller}`], 0, false);
        board.move(token(event.op), 'command', ['plan'], 240, animate);
      } else if (event.type === 'sent') {
        plan.textContent = labels.enginePlan(event.op.intent, event.op.caller, event.op.plannedOn);
        board.move(token(event.op), 'command', [`${event.op.lane}-exit`, 'near', 'far'], TICK_MS - 30, animate);
      } else if (event.type === 'committed') {
        board.move(token(event.op), 'reply', ['state', `caller-${event.op.caller}`], 420, animate);
        board.remove(token(event.op), animate ? 620 : 0);
      } else if (event.type === 'refused') {
        board.move(token(event.op), 'refused', [`caller-${event.op.caller}`], 420, animate);
        board.remove(token(event.op), animate ? 620 : 0);
      }
    }
    // The reply's trip back along the socket.
    const flight = state.flight;
    if (flight && flight.phase === 'back' && previous.flight?.phase === 'out') {
      board.move(token(flight.op), flight.refused ? 'refused' : 'reply', ['near'], TICK_MS - 30, animate);
    }
    render(state, animate);
    ui.say(lines);
    ui.shown(ENGINE.statements, shown);
    ui.refresh(runner);
  });

  const ui = chrome(figure, ENGINE.why.idle, () => runner.step(), () => runner.reset());

  function render(state: State, animate: boolean) {
    for (const lane of LANES) {
      const order = sendOrder(state, lane);
      const row = must<HTMLElement>(figure, `[data-lane="${lane}"]`);
      row.querySelector('ol')?.setAttribute('aria-label', labels.laneCount(lane, order.length));
      row.querySelectorAll<HTMLElement>('[data-slot]').forEach((slot, index) => {
        const op = order[index];
        slot.textContent = op ? labels.chip(op.caller, agedPriority(op, state.tick)) : labels.laneEmpty;
        slot.toggleAttribute('data-filled', Boolean(op));
        if (op) board.move(token(op), 'command', [`${lane}-${index}`], 260, animate);
      });
      const status = must<HTMLElement>(row, '[data-lane-status]');
      status.textContent = lane === 'attack' ? (gapLeft(state) > 0 ? labels.gapWaiting : labels.gapOpen) : '';
    }
    const flight = state.flight;
    socket.textContent = flight
      ? `${flight.phase === 'out' ? labels.out : labels.back}: ${labels.chip(flight.op.caller, flight.op.priority)}`
      : labels.socketIdle;
    game.textContent = state.refuse ? labels.gameRefusing : labels.gameAccepting;
    game.toggleAttribute('data-refused', state.refuse);
    revision.textContent = String(state.revision);
    receipts.textContent = String(state.receipts);
    refuse.setAttribute('aria-checked', String(state.refuse));
    must<HTMLElement>(refuse, '[data-switch-value]').textContent = state.refuse ? 'On' : 'Off';
    for (const [caller, button] of callers) {
      const locked = state.locked.includes(caller);
      const reason = must<HTMLElement>(figure, `#${figure.id}-locked-${caller}`);
      reason.textContent = locked ? labels.lockedReason(caller) : '';
      reason.hidden = !locked;
      setDisabled(button, locked ? reason.id : null);
      board.mark(`caller-${caller}`, 'data-locked', locked);
    }
  }

  for (const [caller, button] of callers) {
    button.disabled = false;
    button.addEventListener('click', () => {
      if (!isDisabled(button)) runner.apply({ type: 'submit', caller: caller as Caller });
    });
  }
  refuse.disabled = false;
  refuse.addEventListener('click', () => runner.apply({ type: 'setRefuse', refuse: !runner.state.refuse }));
  render(runner.state, false);
  ui.refresh(runner);
}
