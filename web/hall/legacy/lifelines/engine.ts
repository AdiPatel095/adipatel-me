// Lifelines' view of the Citadel Ops engine: a sequence diagram that plays. Every command is a
// message that crosses to its lane, waits there as a bar, goes out on the socket and comes back.
import { isDisabled, must, setDisabled } from '../shared/dom.js';
import { ENGINE } from '../shared/engine/copy.js';
import { CALLER_ORDER, gapLeft, LANES, sendOrder, type Caller, type State } from '../shared/engine/rules.js';
import { engineMachine } from '../shared/machines.js';
import { createRunner } from '../shared/run.js';
import { frame } from './model.js';
import { Tape } from './tape.js';

const { labels } = ENGINE;

export function mountEngine(figure: HTMLElement): void {
  const tape = new Tape(must<HTMLElement>(figure, '[data-seq="engine"]'));
  const part = (selector: string) => must<HTMLElement>(figure, selector);
  const refuse = must<HTMLButtonElement>(figure, '[data-refuse]');
  const callers = new Map(CALLER_ORDER.map((caller) => [caller, must<HTMLButtonElement>(figure, `[data-caller="${caller}"]`)]));

  const runner = createRunner(figure, engineMachine, ({ state, previous, events, lines, shown, animate, action }) => {
    if (action.type === 'reset') {
      tape.clear();
      ui.reset();
      part('[data-plan]').textContent = labels.engineIdle;
    } else if (events.length || action.type === 'tick') {
      tape.begin();
    }
    for (const event of events) {
      if (event.type === 'queued') {
        part('[data-plan]').textContent = labels.enginePlan(event.op.intent, event.op.caller, event.op.plannedOn);
        tape.message('callers', 'engine', `${labels.callerShort[event.op.caller]}: ${event.op.intent}`, 'out', animate);
        tape.message('engine', event.op.lane, labels.priority(event.op.priority), 'out', animate);
      } else if (event.type === 'full') {
        tape.note(event.lane, labels.laneCount(event.lane, state.queues[event.lane].length));
      } else if (event.type === 'sent') {
        part('[data-plan]').textContent = labels.enginePlan(event.op.intent, event.op.caller, event.op.plannedOn);
        tape.message(event.op.lane, 'socket', labels.callerShort[event.op.caller], 'out', animate);
        tape.message('socket', 'game', labels.out, 'out', animate);
      } else if (event.type === 'committed') {
        tape.message('socket', 'engine', `${labels.revision} ${event.revision}`, 'back', animate);
        tape.message('engine', 'callers', `${labels.receipts} ${event.receipt}`, 'back', animate);
      } else if (event.type === 'refused') {
        tape.message('socket', 'callers', event.locked ? `${labels.callerShort[event.op.caller]}: ${labels.locked}` : labels.callerShort[event.op.caller], 'fail', animate);
      }
    }
    const flight = state.flight;
    if (flight && flight.phase === 'back' && previous.flight?.phase === 'out') {
      tape.message('game', 'socket', labels.back, flight.refused ? 'fail' : 'back', animate);
    }
    if (action.type !== 'reset') bars(state);
    render(state);
    ui.say(lines);
    ui.shown(ENGINE.statements, shown);
    ui.refresh(runner);
  });

  const ui = frame(figure, ENGINE.why.idle, () => runner.step(), () => runner.reset());

  function bars(state: State) {
    for (const lane of LANES) sendOrder(state, lane).forEach((_, index) => tape.bar(lane, index));
    if (gapLeft(state) > 0) tape.bar('attack', -2, 'gap');
    if (state.flight) tape.bar('socket', 0, state.flight.phase);
  }

  function render(state: State) {
    tape.head('command', state.queues.command.length ? labels.laneCount('command', state.queues.command.length).split(': ')[1] : '');
    tape.head('attack', gapLeft(state) > 0 ? labels.gapWaiting : labels.gapOpen, { alert: gapLeft(state) > 0 });
    tape.head('socket', state.flight ? (state.flight.phase === 'out' ? labels.out : labels.back) : labels.socketIdle);
    tape.head('game', state.refuse ? labels.gameRefusing : '', { alert: state.refuse });
    tape.head('callers', state.locked.length ? `${labels.locked}: ${state.locked.map((caller) => labels.callerShort[caller]).join(', ')}` : '', { alert: state.locked.length > 0 });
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
      if (!isDisabled(button)) runner.apply({ type: 'submit', caller: caller as Caller });
    });
  }
  refuse.disabled = false;
  refuse.addEventListener('click', () => runner.apply({ type: 'setRefuse', refuse: !runner.state.refuse }));
  render(runner.state);
  ui.refresh(runner);
}
